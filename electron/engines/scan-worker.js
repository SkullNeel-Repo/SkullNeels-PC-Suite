'use strict';

/**
 * Reusable Node worker_threads pool for heavy disk walks, duplicate hashing,
 * space-tree analysis, and rig benchmarks.
 *
 * - Idle-terminates worker threads after 15 seconds (unref()'d timer -> 0 MB idle RAM).
 * - Falls back cleanly to inline execution if worker_threads fails (e.g. packaging edge cases).
 * - Never follows symlinks or NTFS junctions (uses lstat / isSymbolicLink).
 */

const fs = require('fs');
const path = require('path');
const os = require('os');
const crypto = require('crypto');
const { Worker, isMainThread, parentPort } = require('worker_threads');

const IDLE_TIMEOUT_MS = 15000;
const MAX_POOL_WORKERS = 2;

// ---------------------------------------------------------------------------
// Shared Task Implementations (used in both worker thread and inline fallback)
// ---------------------------------------------------------------------------

async function runPool(items, concurrency, worker, shouldAbort) {
  if (!Array.isArray(items) || items.length === 0) return;
  let idx = 0;
  const count = Math.min(Math.max(1, concurrency), items.length);
  await Promise.all(Array.from({ length: count }, async () => {
    while (idx < items.length) {
      if (typeof shouldAbort === 'function' && shouldAbort()) return;
      const cur = items[idx++];
      await worker(cur);
    }
  }));
}

async function taskDirSize(payload = {}, ctx = {}) {
  const { dirPath, maxDepth = 25, emitProgress = false } = payload;
  const isAborted = () => Boolean(ctx.isAborted && ctx.isAborted());
  let scanned = 0;
  let bytes = 0;
  let lastEmit = 0;

  async function walk(curPath, depth) {
    let totalSize = 0;
    let fileCount = 0;
    if (depth > maxDepth || !curPath || isAborted()) {
      return { size: 0, count: 0, aborted: isAborted() };
    }
    try {
      const stat = await fs.promises.lstat(curPath);
      if (stat.isSymbolicLink()) return { size: 0, count: 0, aborted: false };
      if (!stat.isDirectory()) {
        return { size: stat.size, count: 1, aborted: false };
      }
      const entries = await fs.promises.readdir(curPath, { withFileTypes: true });
      const dirConcurrency = depth === 0 ? 6 : depth === 1 ? 3 : 1;
      await runPool(entries, dirConcurrency, async (ent) => {
        if (isAborted()) return;
        const fullPath = path.join(curPath, ent.name);
        try {
          if (ent.isSymbolicLink()) return;
          if (ent.isDirectory()) {
            const sub = await walk(fullPath, depth + 1);
            totalSize += sub.size;
            fileCount += sub.count;
          } else {
            const fileStat = await fs.promises.lstat(fullPath);
            if (fileStat.isSymbolicLink()) return;
            if (fileStat.isDirectory()) {
              const sub = await walk(fullPath, depth + 1);
              totalSize += sub.size;
              fileCount += sub.count;
            } else {
              totalSize += fileStat.size;
              fileCount++;
              if (emitProgress && ctx.onProgress) {
                scanned += 1;
                bytes += fileStat.size;
                const now = Date.now();
                if (now - lastEmit >= 120) {
                  lastEmit = now;
                  ctx.onProgress({
                    phase: 'analyze',
                    scannedFiles: scanned,
                    bytesFound: bytes,
                    currentPath: curPath
                  });
                }
              }
            }
          }
        } catch {
          // Skip unreadable files
        }
      }, isAborted);
    } catch {
      // Skip unreadable directories
    }
    return { size: totalSize, count: fileCount, aborted: isAborted() };
  }

  return await walk(dirPath, 0);
}

async function computePartialHash(filePath, fileSize) {
  const CHUNK = 65536;
  let fd;
  try {
    fd = await fs.promises.open(filePath, 'r');
    const hash = crypto.createHash('sha256');
    const headSize = Math.min(CHUNK, fileSize);
    const headBuf = Buffer.allocUnsafe(headSize);
    const { bytesRead: headRead } = await fd.read(headBuf, 0, headSize, 0);
    hash.update(headBuf.subarray(0, headRead));
    if (fileSize > CHUNK) {
      const tailOffset = Math.max(headRead, fileSize - CHUNK);
      const tailLen = fileSize - tailOffset;
      if (tailLen > 0) {
        const tailBuf = Buffer.allocUnsafe(tailLen);
        const { bytesRead: tailRead } = await fd.read(tailBuf, 0, tailLen, tailOffset);
        hash.update(tailBuf.subarray(0, tailRead));
      }
    }
    return hash.digest('hex');
  } catch {
    return '';
  } finally {
    if (fd) {
      try { await fd.close(); } catch {}
    }
  }
}

function computeFullStreamHash(filePath, isAborted) {
  return new Promise((resolve) => {
    if (isAborted && isAborted()) return resolve('');
    const hash = crypto.createHash('sha256');
    const stream = fs.createReadStream(filePath);
    let settled = false;
    const checkTimer = setInterval(() => {
      if (isAborted && isAborted()) {
        clearInterval(checkTimer);
        if (!settled) {
          settled = true;
          try { stream.destroy(); } catch {}
          resolve('');
        }
      }
    }, 100);
    if (typeof checkTimer.unref === 'function') checkTimer.unref();
    const finish = (val) => {
      clearInterval(checkTimer);
      if (!settled) {
        settled = true;
        resolve(val);
      }
    };
    stream.on('data', (chunk) => hash.update(chunk));
    stream.on('end', () => finish(hash.digest('hex')));
    stream.on('error', () => finish(''));
  });
}

async function taskFindDuplicates(payload = {}, ctx = {}) {
  const {
    targetDir,
    minBytes = 1024,
    maxDepth = 4,
    concurrency = 4,
    emitProgress = false
  } = payload;
  const isAborted = () => Boolean(ctx.isAborted && ctx.isAborted());
  if (!targetDir || !fs.existsSync(targetDir)) return [];

  const sizeMap = new Map();
  const seenInodes = new Set();
  const duplicates = [];
  let scannedFiles = 0;
  let hashedFiles = 0;
  let lastEmit = 0;
  const SKIP_DIRS = new Set(['NODE_MODULES', '$RECYCLE.BIN', 'SYSTEM VOLUME INFORMATION', 'WINSXS', 'WINDOWS']);

  function reportProgress(phase, currentPath = '') {
    if (!emitProgress || !ctx.onProgress) return;
    const now = Date.now();
    if (now - lastEmit >= 120) {
      lastEmit = now;
      ctx.onProgress({
        scanType: 'duplicates',
        phase,
        scannedFiles,
        hashedFiles,
        groupsFound: duplicates.length,
        currentPath
      });
    }
  }

  async function walkFiles(dir, depth) {
    if (depth > maxDepth || isAborted()) return;
    let dirStat;
    try {
      dirStat = await fs.promises.lstat(dir);
    } catch {
      return;
    }
    if (dirStat.isSymbolicLink() || !dirStat.isDirectory()) return;
    let entries;
    try {
      entries = await fs.promises.readdir(dir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const ent of entries) {
      if (isAborted()) return;
      if (!ent.name || ent.name.startsWith('.')) continue;
      if (SKIP_DIRS.has(ent.name.toUpperCase())) continue;
      if (ent.isSymbolicLink()) continue;
      const full = path.join(dir, ent.name);
      try {
        const stat = await fs.promises.lstat(full);
        if (stat.isSymbolicLink()) continue;
        if (stat.isDirectory()) {
          if (depth < maxDepth) await walkFiles(full, depth + 1);
        } else if (stat.isFile() && stat.size > minBytes) {
          if (stat.ino > 0 && stat.nlink > 1) {
            const inodeKey = `${stat.dev}:${stat.ino}`;
            if (seenInodes.has(inodeKey)) continue;
            seenInodes.add(inodeKey);
          }
          scannedFiles++;
          if (!sizeMap.has(stat.size)) sizeMap.set(stat.size, []);
          sizeMap.get(stat.size).push({ name: ent.name, path: full, size: stat.size });
          reportProgress('walk', dir);
        }
      } catch {}
    }
  }

  await walkFiles(targetDir, 0);

  const candidateBuckets = [];
  for (const [size, list] of sizeMap.entries()) {
    if (list.length >= 2) candidateBuckets.push([size, list]);
  }

  for (const [size, list] of candidateBuckets) {
    if (isAborted()) break;
    const preMap = new Map();
    await runPool(list, concurrency, async (item) => {
      const pre = await computePartialHash(item.path, size);
      hashedFiles++;
      if (!pre) return;
      if (!preMap.has(pre)) preMap.set(pre, []);
      preMap.get(pre).push(item);
      reportProgress('prehash', item.path);
    }, isAborted);

    for (const preList of preMap.values()) {
      if (isAborted()) break;
      if (preList.length < 2) continue;
      const hashMap = new Map();
      await runPool(preList, concurrency, async (item) => {
        const fullHash = await computeFullStreamHash(item.path, isAborted);
        hashedFiles++;
        if (!fullHash) return;
        if (!hashMap.has(fullHash)) hashMap.set(fullHash, []);
        hashMap.get(fullHash).push(item);
        reportProgress('fullhash', item.path);
      }, isAborted);

      for (const [hash, matchingFiles] of hashMap.entries()) {
        if (matchingFiles.length > 1) {
          duplicates.push({
            hash,
            algorithm: 'sha256',
            sizeBytes: size,
            sizeMB: (size / (1024 * 1024)).toFixed(2),
            files: matchingFiles
          });
        }
      }
    }
  }

  return duplicates;
}

async function taskDiskSpaceTree(payload = {}, ctx = {}) {
  const {
    targetRoot,
    maxDepth = 3,
    maxChildrenPerNode = 12,
    maxEntriesBudget = 80000
  } = payload;
  const isAborted = () => Boolean(ctx.isAborted && ctx.isAborted());
  const SKIP_DIRS = new Set(['$RECYCLE.BIN', 'SYSTEM VOLUME INFORMATION']);
  let scannedEntries = 0;
  let truncated = false;

  async function aggregateFlatBytes(dirPath, remDepth) {
    let bytes = 0;
    let files = 0;
    if (remDepth < 0 || isAborted() || scannedEntries >= maxEntriesBudget) {
      if (scannedEntries >= maxEntriesBudget) truncated = true;
      return { bytes, files };
    }
    try {
      const list = await fs.promises.readdir(dirPath, { withFileTypes: true });
      const fileItems = [];
      for (const ent of list) {
        if (isAborted()) break;
        if (scannedEntries >= maxEntriesBudget) {
          truncated = true;
          break;
        }
        scannedEntries++;
        if (ent.isSymbolicLink()) continue;
        if (SKIP_DIRS.has(ent.name.toUpperCase())) continue;
        const full = path.join(dirPath, ent.name);
        try {
          if (ent.isFile()) {
            fileItems.push(full);
          } else if (ent.isDirectory() && remDepth > 0) {
            const sub = await aggregateFlatBytes(full, remDepth - 1);
            bytes += sub.bytes;
            files += sub.files;
          }
        } catch {}
      }
      if (fileItems.length > 0 && !isAborted()) {
        let idx = 0;
        const concurrency = Math.min(16, fileItems.length);
        await Promise.all(Array.from({ length: concurrency }, async () => {
          while (idx < fileItems.length && !isAborted()) {
            const full = fileItems[idx++];
            try {
              const st = await fs.promises.lstat(full);
              if (!st.isSymbolicLink() && st.isFile()) {
                bytes += st.size;
                files += 1;
              }
            } catch {}
          }
        }));
      }
    } catch {}
    return { bytes, files };
  }

  async function walk(dirPath, depth) {
    if (isAborted() || scannedEntries >= maxEntriesBudget) {
      if (scannedEntries >= maxEntriesBudget) truncated = true;
      return {
        name: path.basename(dirPath) || dirPath,
        path: dirPath,
        sizeBytes: 0,
        fileCount: 0,
        type: 'dir',
        children: []
      };
    }
    let entries = [];
    try {
      entries = await fs.promises.readdir(dirPath, { withFileTypes: true });
    } catch {
      return {
        name: path.basename(dirPath) || dirPath,
        path: dirPath,
        sizeBytes: 0,
        fileCount: 0,
        type: 'dir',
        children: []
      };
    }
    let totalBytes = 0;
    let totalFiles = 0;
    const childDirs = [];
    const directFiles = [];
    const fileBatch = [];
    for (const ent of entries) {
      if (isAborted()) break;
      if (scannedEntries >= maxEntriesBudget) {
        truncated = true;
        break;
      }
      if (ent.isSymbolicLink()) continue;
      if (SKIP_DIRS.has(ent.name.toUpperCase())) continue;
      const full = path.join(dirPath, ent.name);
      scannedEntries++;
      try {
        if (ent.isDirectory()) {
          if (depth < maxDepth) {
            const sub = await walk(full, depth + 1);
            totalBytes += sub.sizeBytes;
            totalFiles += sub.fileCount;
            if (sub.sizeBytes > 0) childDirs.push(sub);
          } else {
            const agg = await aggregateFlatBytes(full, 2);
            totalBytes += agg.bytes;
            totalFiles += agg.files;
            if (agg.bytes > 0) {
              childDirs.push({
                name: ent.name,
                path: full,
                sizeBytes: agg.bytes,
                fileCount: agg.files,
                type: 'dir',
                children: []
              });
            }
          }
        } else if (ent.isFile()) {
          fileBatch.push({ name: ent.name, full });
        }
      } catch {}
    }
    if (fileBatch.length > 0 && !isAborted()) {
      let idx = 0;
      const concurrency = Math.min(16, fileBatch.length);
      await Promise.all(Array.from({ length: concurrency }, async () => {
        while (idx < fileBatch.length && !isAborted()) {
          const item = fileBatch[idx++];
          try {
            const st = await fs.promises.lstat(item.full);
            if (!st.isSymbolicLink() && st.isFile()) {
              totalBytes += st.size;
              totalFiles += 1;
              directFiles.push({
                name: item.name,
                path: item.full,
                sizeBytes: st.size,
                fileCount: 1,
                type: 'file',
                children: []
              });
            }
          } catch {}
        }
      }));
    }
    const combined = [...childDirs, ...directFiles].sort((a, b) => b.sizeBytes - a.sizeBytes);
    const top = combined.slice(0, maxChildrenPerNode);
    const rest = combined.slice(maxChildrenPerNode);
    if (rest.length > 0) {
      const otherBytes = rest.reduce((acc, item) => acc + item.sizeBytes, 0);
      const otherFiles = rest.reduce((acc, item) => acc + item.fileCount, 0);
      if (otherBytes > 0) {
        top.push({
          name: `Other (${rest.length} items)`,
          path: dirPath,
          sizeBytes: otherBytes,
          fileCount: otherFiles,
          type: 'other',
          children: []
        });
      }
    }
    return {
      name: path.basename(dirPath) || dirPath,
      path: dirPath,
      sizeBytes: totalBytes,
      fileCount: totalFiles,
      type: 'dir',
      children: top
    };
  }

  const rawTree = await walk(targetRoot, 0);
  return { rawTree, scannedEntries, truncated, aborted: isAborted() };
}

function medianValue(samples) {
  const valid = samples.filter((n) => Number.isFinite(n) && n > 0).sort((a, b) => a - b);
  if (valid.length === 0) return 0;
  const mid = Math.floor(valid.length / 2);
  return valid.length % 2 === 1 ? valid[mid] : (valid[mid - 1] + valid[mid]) / 2;
}

function taskRigBenchmark(payload = {}) {
  const tmpDir = payload.tmpDir || os.tmpdir();
  const nonce = payload.nonce || crypto.randomBytes(8).toString('hex');

  // ── 1) CPU Compute (warmup + median of 5 fixed-work rounds) ──
  let digestBuf = Buffer.from('skullneel-pc-suite-rig-benchmark-seed-v3');
  const warmupEnd = Date.now() + 120;
  let warmupCount = 0;
  while (Date.now() < warmupEnd) {
    for (let i = 0; i < 600; i++) {
      digestBuf = crypto.createHash('sha256').update(digestBuf).digest();
    }
    warmupCount += 600;
  }
  const cpuRoundIters = Math.max(12000, Math.min(200000, Math.round(warmupCount * 1.4)));
  const cpuSamples = [];
  for (let r = 0; r < 5; r++) {
    const rStart = process.hrtime.bigint();
    for (let i = 0; i < cpuRoundIters; i++) {
      digestBuf = crypto.createHash('sha256').update(digestBuf).digest();
    }
    const rSec = Math.max(1e-6, Number(process.hrtime.bigint() - rStart) / 1e9);
    cpuSamples.push(cpuRoundIters / rSec);
  }
  const cpuOpsPerSec = Math.round(medianValue(cpuSamples));
  const cpuScore = Math.max(100, Math.round((cpuOpsPerSec / 180) * Math.max(1, Math.min(32, os.cpus()?.length || 4)) * 0.25));

  // ── 2) RAM Bandwidth (128 MB working set exceeds L3/V-Cache; warmup + median of 5 rounds) ──
  const chunkBytes = os.totalmem() >= 8 * 1024 * 1024 * 1024
    ? 64 * 1024 * 1024
    : 16 * 1024 * 1024;
  const srcBuf = Buffer.allocUnsafe(chunkBytes);
  const dstBuf = Buffer.allocUnsafe(chunkBytes);
  srcBuf.fill(0x5a);
  // Warmup pass so pages are faulted in before timing
  srcBuf.copy(dstBuf, 0, 0, chunkBytes);
  const ramSamples = [];
  const passesPerRound = chunkBytes >= 64 * 1024 * 1024 ? 8 : 16;
  for (let r = 0; r < 5; r++) {
    const rStart = process.hrtime.bigint();
    for (let p = 0; p < passesPerRound; p++) {
      srcBuf.copy(dstBuf, 0, 0, chunkBytes);
    }
    const rSec = Math.max(1e-6, Number(process.hrtime.bigint() - rStart) / 1e9);
    ramSamples.push(((passesPerRound * chunkBytes * 2) / (1024 * 1024)) / rSec);
  }
  const ramBandwidthMBs = Math.round(medianValue(ramSamples));
  const ramScore = Math.max(100, Math.round(ramBandwidthMBs / 8));

  // ── 3) SSD Fallback (buffered; bypassed automatically on Windows when native --bench-disk-unbuffered runs) ──
  const benchFile = path.join(tmpDir, `sn_rig_bench_${nonce}.tmp`);
  const ioBlock = Buffer.alloc(4 * 1024 * 1024, 0x3c);
  const totalBlocks = 16;
  let seqWriteMBs = 0;
  let seqReadMBs = 0;
  let random4kIops = 0;

  try {
    const wStart = process.hrtime.bigint();
    const wFd = fs.openSync(benchFile, 'wx', 0o600);
    try {
      for (let i = 0; i < totalBlocks; i++) {
        fs.writeSync(wFd, ioBlock, 0, ioBlock.length, i * ioBlock.length);
      }
      fs.fsyncSync(wFd);
    } finally {
      fs.closeSync(wFd);
    }
    const wSec = Math.max(1e-6, Number(process.hrtime.bigint() - wStart) / 1e9);
    seqWriteMBs = Math.round(((totalBlocks * ioBlock.length) / (1024 * 1024)) / wSec);

    const readBuf = Buffer.allocUnsafe(ioBlock.length);
    const rFd = fs.openSync(benchFile, 'r');
    try {
      // Measure sequential read ALONE (do not include random 4K reads inside rStart..rEnd)
      const rStart = process.hrtime.bigint();
      for (let i = 0; i < totalBlocks; i++) {
        fs.readSync(rFd, readBuf, 0, readBuf.length, i * readBuf.length);
      }
      const rSec = Math.max(1e-6, Number(process.hrtime.bigint() - rStart) / 1e9);
      seqReadMBs = Math.round(((totalBlocks * ioBlock.length) / (1024 * 1024)) / rSec);

      const smallBuf = Buffer.allocUnsafe(4096);
      const maxOffset = (totalBlocks * ioBlock.length) - 4096;
      const randStart = process.hrtime.bigint();
      const randOps = 2048;
      for (let i = 0; i < randOps; i++) {
        const pos = ((i * 7919 * 4096) % maxOffset);
        fs.readSync(rFd, smallBuf, 0, 4096, pos);
      }
      const randSec = Math.max(1e-6, Number(process.hrtime.bigint() - randStart) / 1e9);
      random4kIops = Math.round(randOps / randSec);
    } finally {
      fs.closeSync(rFd);
    }
  } finally {
    try { if (fs.existsSync(benchFile)) fs.unlinkSync(benchFile); } catch {}
  }

  return { cpuScore, cpuOpsPerSec, ramScore, ramBandwidthMBs, seqWriteMBs, seqReadMBs, random4kIops };
}

const TASKS = {
  dirSize: taskDirSize,
  findDuplicates: taskFindDuplicates,
  diskSpaceTree: taskDiskSpaceTree,
  rigBenchmark: taskRigBenchmark
};

// ---------------------------------------------------------------------------
// Worker Thread Entry Point
// ---------------------------------------------------------------------------

if (!isMainThread && parentPort) {
  const abortedIds = new Set();

  parentPort.on('message', async (msg) => {
    if (!msg || typeof msg !== 'object') return;
    if (msg.type === 'cancel') {
      if (msg.id != null) abortedIds.add(msg.id);
      return;
    }
    if (msg.type !== 'run') return;

    const { id, task, payload } = msg;
    const fn = TASKS[task];
    if (typeof fn !== 'function') {
      parentPort.postMessage({ type: 'error', id, error: `Unknown worker task: ${task}` });
      return;
    }

    try {
      const result = await fn(payload, {
        isAborted: () => abortedIds.has(id),
        onProgress: (data) => {
          try { parentPort.postMessage({ type: 'progress', id, data }); } catch {}
        }
      });
      parentPort.postMessage({ type: 'result', id, result });
    } catch (err) {
      parentPort.postMessage({ type: 'error', id, error: err?.message || String(err) });
    } finally {
      abortedIds.delete(id);
    }
  });
} else {
  // -------------------------------------------------------------------------
  // Main Thread Pool Manager
  // -------------------------------------------------------------------------
  let nextTaskId = 1;
  const pool = []; // Array<{ worker, busy, idleTimer, activeTask }>
  let workerUnavailable = false;

  function clearIdleTimer(slot) {
    if (slot.idleTimer) {
      clearTimeout(slot.idleTimer);
      slot.idleTimer = null;
    }
  }

  function removeSlot(slot) {
    clearIdleTimer(slot);
    const idx = pool.indexOf(slot);
    if (idx !== -1) pool.splice(idx, 1);
  }

  function scheduleIdleTerminate(slot, idleMs = IDLE_TIMEOUT_MS) {
    clearIdleTimer(slot);
    slot.idleTimer = setTimeout(() => {
      slot.idleTimer = null;
      if (!slot.busy) {
        removeSlot(slot);
        try { slot.worker.terminate(); } catch {}
      }
    }, idleMs);
    if (typeof slot.idleTimer.unref === 'function') {
      slot.idleTimer.unref();
    }
  }

  function createWorkerSlot() {
    const worker = new Worker(__filename);
    if (typeof worker.unref === 'function') {
      worker.unref();
    }
    const slot = { worker, busy: false, idleTimer: null, activeTask: null };

    worker.on('message', (msg) => {
      if (!msg || !slot.activeTask || msg.id !== slot.activeTask.id) return;
      if (msg.type === 'progress') {
        if (typeof slot.activeTask.onProgress === 'function') {
          try { slot.activeTask.onProgress(msg.data); } catch {}
        }
        return;
      }
      const active = slot.activeTask;
      slot.activeTask = null;
      slot.busy = false;
      active.cleanup();
      scheduleIdleTerminate(slot);
      if (msg.type === 'result') {
        active.resolve(msg.result);
      } else {
        active.reject(new Error(msg.error || 'Worker task failed'));
      }
    });

    worker.on('error', (err) => {
      const active = slot.activeTask;
      slot.activeTask = null;
      slot.busy = false;
      removeSlot(slot);
      if (active) {
        active.cleanup();
        active.reject(err);
      }
    });

    worker.on('exit', (code) => {
      const active = slot.activeTask;
      slot.activeTask = null;
      slot.busy = false;
      removeSlot(slot);
      if (active) {
        active.cleanup();
        active.reject(new Error(`Scan worker exited unexpectedly (code ${code})`));
      }
    });

    pool.push(slot);
    return slot;
  }

  function getIdleSlot() {
    for (const slot of pool) {
      if (!slot.busy) {
        clearIdleTimer(slot);
        return slot;
      }
    }
    if (pool.length < MAX_POOL_WORKERS) {
      return createWorkerSlot();
    }
    return null;
  }

  async function runInline(task, payload, options = {}) {
    const fn = TASKS[task];
    if (typeof fn !== 'function') {
      throw new Error(`Unknown worker task: ${task}`);
    }
    return await fn(payload, {
      isAborted: () => Boolean(options.signal && options.signal.aborted),
      onProgress: typeof options.onProgress === 'function' ? options.onProgress : null
    });
  }

  /**
   * Runs a registered CPU/IO task on the reusable idle-terminating worker pool.
   * Automatically falls back to inline execution if worker_threads fails.
   */
  async function runWorkerTask(task, payload = {}, options = {}) {
    if (!TASKS[task]) {
      throw new Error(`Unknown worker task: ${task}`);
    }
    const signal = options.signal || null;
    if (options.inline === true || workerUnavailable) {
      return await runInline(task, payload, options);
    }

    let slot;
    try {
      slot = getIdleSlot();
    } catch {
      workerUnavailable = true;
      return await runInline(task, payload, options);
    }

    // If pool is saturated, run inline instead of queueing unboundedly
    if (!slot) {
      return await runInline(task, payload, options);
    }

    const id = nextTaskId++;
    const workerPayload = {
      ...payload,
      emitProgress: typeof options.onProgress === 'function'
    };

    try {
      return await new Promise((resolve, reject) => {
        const onAbort = () => {
          try { slot.worker.postMessage({ type: 'cancel', id }); } catch {}
        };
        const cleanup = () => {
          if (signal && typeof signal.removeEventListener === 'function') {
            signal.removeEventListener('abort', onAbort);
          }
          if (typeof slot.worker.unref === 'function') {
            try { slot.worker.unref(); } catch {}
          }
        };

        if (typeof slot.worker.ref === 'function') {
          try { slot.worker.ref(); } catch {}
        }
        slot.busy = true;
        slot.activeTask = {
          id,
          onProgress: options.onProgress,
          resolve,
          reject,
          cleanup
        };

        if (signal && typeof signal.addEventListener === 'function') {
          if (signal.aborted) {
            onAbort();
          } else {
            signal.addEventListener('abort', onAbort, { once: true });
          }
        }

        try {
          slot.worker.postMessage({ type: 'run', id, task, payload: workerPayload });
        } catch (err) {
          slot.activeTask = null;
          slot.busy = false;
          cleanup();
          removeSlot(slot);
          reject(err);
        }
      });
    } catch (err) {
      if (options.fallbackInline !== false) {
        return await runInline(task, payload, options);
      }
      throw err;
    }
  }

  async function shutdownScanWorkerPool() {
    const slots = pool.splice(0, pool.length);
    await Promise.all(slots.map(async (slot) => {
      clearIdleTimer(slot);
      slot.activeTask = null;
      slot.busy = false;
      try {
        await slot.worker.terminate();
      } catch {}
    }));
  }

  function getScanWorkerPoolStats() {
    return {
      activeWorkers: pool.length,
      busyWorkers: pool.filter((s) => s.busy).length,
      idleTimeoutMs: IDLE_TIMEOUT_MS,
      maxPoolWorkers: MAX_POOL_WORKERS
    };
  }

  module.exports = {
    runWorkerTask,
    shutdownScanWorkerPool,
    getScanWorkerPoolStats,
    IDLE_TIMEOUT_MS,
    MAX_POOL_WORKERS
  };
}
