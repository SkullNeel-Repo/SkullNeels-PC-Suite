const fs = require('fs');
const path = require('path');
const { runPowerShell, createTtlCache, safeStr } = require('./system-info');
const { parseLastJsonPayload } = require('./engine-utils');
const scanWorker = require('./scan-worker');

const smartCache = createTtlCache(60000);
let activeTreeAbortController = null;

function abortDiskTreeScan() {
  if (activeTreeAbortController) {
    try { activeTreeAbortController.abort(); } catch {}
    activeTreeAbortController = null;
  }
  return { aborted: true };
}

/**
 * Pure evaluator converting raw WMI/CIM PhysicalDisk + StorageReliabilityCounter fields
 * into structured SMART health status, wear %, temperature, and plain-English guidance.
 */
function evaluateDiskHealth(raw) {
  const name = safeStr(raw?.FriendlyName || raw?.Model, 'Storage Drive');
  const mediaType = safeStr(raw?.MediaType, 'Unknown');
  const busType = safeStr(raw?.BusType, '');
  const sizeBytes = Math.max(0, Number(raw?.Size) || 0);
  const sizeGB = Math.round(sizeBytes / (1024 ** 3));
  const healthStatus = safeStr(raw?.HealthStatus, 'Unknown');
  const operationalStatus = safeStr(raw?.OperationalStatus, 'OK');
  const temperatureC = raw?.Temperature != null && Number.isFinite(Number(raw.Temperature)) && Number(raw.Temperature) > 0
    ? Math.round(Number(raw.Temperature))
    : null;
  const wearPercent = raw?.Wear != null && Number.isFinite(Number(raw.Wear)) && Number(raw.Wear) >= 0
    ? Math.min(100, Math.max(0, Math.round(Number(raw.Wear))))
    : null;
  const remainingLifePercent = wearPercent !== null ? Math.max(0, 100 - wearPercent) : null;
  const readErrorsTotal = Math.max(0, Number(raw?.ReadErrorsTotal) || 0);
  const writeErrorsTotal = Math.max(0, Number(raw?.WriteErrorsTotal) || 0);
  const powerOnHours = raw?.PowerOnHours != null && Number.isFinite(Number(raw.PowerOnHours))
    ? Math.max(0, Math.round(Number(raw.PowerOnHours)))
    : null;

  const warnings = [];
  let grade = 'Healthy';

  if (/unhealthy|failed|degraded/i.test(healthStatus)) {
    grade = 'Critical';
    warnings.push(`Windows Storage reports "${healthStatus}" status — back up important data immediately.`);
  } else if (/warning/i.test(healthStatus)) {
    grade = 'Warning';
    warnings.push('Windows Storage flagged a SMART health warning on this drive.');
  }

  if (wearPercent !== null) {
    if (wearPercent >= 90) {
      grade = 'Critical';
      warnings.push(`Flash wear reached ${wearPercent}% (${remainingLifePercent}% life remaining). Plan drive replacement soon.`);
    } else if (wearPercent >= 75) {
      if (grade === 'Healthy') grade = 'Warning';
      warnings.push(`Flash wear is elevated at ${wearPercent}% (${remainingLifePercent}% estimated life remaining).`);
    }
  }

  if (temperatureC !== null) {
    if (temperatureC >= 70) {
      if (grade === 'Healthy') grade = 'Warning';
      warnings.push(`Drive temperature is high (${temperatureC}°C). Check case airflow or NVMe heatsink.`);
    } else if (temperatureC >= 60) {
      warnings.push(`Drive running warm (${temperatureC}°C) under load.`);
    }
  }

  if (readErrorsTotal > 0 || writeErrorsTotal > 0) {
    if (grade === 'Healthy') grade = 'Warning';
    warnings.push(`SMART recorded ${readErrorsTotal} read and ${writeErrorsTotal} write errors.`);
  }

  const normalizedMedia = /nvme/i.test(busType) ? 'NVMe' : (mediaType === 'Unspecified' ? (busType || 'Disk') : mediaType);

  return {
    deviceId: safeStr(raw?.DeviceId || raw?.SerialNumber || name),
    friendlyName: name,
    mediaType: normalizedMedia,
    busType: busType || normalizedMedia,
    sizeGB,
    healthStatus,
    operationalStatus,
    temperatureC,
    wearPercent,
    remainingLifePercent,
    readErrorsTotal,
    writeErrorsTotal,
    powerOnHours,
    grade,
    advisory: warnings.length > 0
      ? warnings.join(' ')
      : 'Drive SMART telemetry looks healthy with no media errors detected.'
  };
}

/**
 * Queries 100% user-mode Windows WMI/CIM Storage SMART & NVMe wear telemetry.
 */
async function getDiskSmartHealth(options = {}) {
  const runPs = typeof options.runPowerShellFn === 'function' ? options.runPowerShellFn : runPowerShell;
  const loader = async () => {
    const script = `
      $ErrorActionPreference = 'SilentlyContinue'
      $disks = Get-PhysicalDisk
      $out = @()
      foreach ($d in $disks) {
        $rel = $null
        try { $rel = Get-StorageReliabilityCounter -PhysicalDisk $d -ErrorAction SilentlyContinue } catch {}
        $out += [PSCustomObject]@{
          DeviceId = [string]$d.DeviceId
          FriendlyName = [string]$d.FriendlyName
          MediaType = [string]$d.MediaType
          BusType = [string]$d.BusType
          Size = [double]$d.Size
          HealthStatus = [string]$d.HealthStatus
          OperationalStatus = [string]($d.OperationalStatus -join ', ')
          Temperature = if ($rel -and $null -ne $rel.Temperature) { [int]$rel.Temperature } else { $null }
          Wear = if ($rel -and $null -ne $rel.Wear) { [int]$rel.Wear } else { $null }
          ReadErrorsTotal = if ($rel -and $null -ne $rel.ReadErrorsTotal) { [long]$rel.ReadErrorsTotal } else { 0 }
          WriteErrorsTotal = if ($rel -and $null -ne $rel.WriteErrorsTotal) { [long]$rel.WriteErrorsTotal } else { 0 }
          PowerOnHours = if ($rel -and $null -ne $rel.PowerOnHours) { [long]$rel.PowerOnHours } else { $null }
        }
      }
      $out | ConvertTo-Json -Compress -Depth 3
    `;
    const res = await runPs(script);
    if (!res || !res.stdout) return { drives: [], capturedAt: new Date().toISOString() };
    const parsed = parseLastJsonPayload(res.stdout, []);
    const list = (Array.isArray(parsed) ? parsed : (parsed ? [parsed] : [])).filter(Boolean);
    return {
      drives: list.map(evaluateDiskHealth),
      capturedAt: new Date().toISOString()
    };
  };

  if (typeof options.runPowerShellFn === 'function' || options.forceRefresh) {
    if (options.forceRefresh) smartCache.invalidate();
    return await loader();
  }
  return await smartCache.getOrLoad(loader);
}

/**
 * WizTree-lite hierarchical folder space analyzer (symlink-safe, AbortSignal-aware).
 * Returns a clean tree suitable for Sunburst / Treemap drill-down visualization.
 */
async function analyzeDiskSpaceTree(rootPath, options = {}) {
  const defaultRoot = process.env.USERPROFILE || process.cwd();
  const targetRoot = (typeof rootPath === 'string' && rootPath.trim()) ? path.resolve(rootPath.trim()) : defaultRoot;
  let rootStat;
  try {
    rootStat = await fs.promises.lstat(targetRoot);
  } catch {
    return { success: false, error: 'Selected path does not exist.', root: null };
  }
  if (rootStat.isSymbolicLink() || !rootStat.isDirectory()) {
    return { success: false, error: 'Selected path must be a directory.', root: null };
  }

  const maxDepth = Math.max(1, Math.min(6, Number(options.maxDepth) || 3));
  const maxChildrenPerNode = Math.max(4, Math.min(24, Number(options.maxChildren) || 12));
  const maxEntriesBudget = Math.max(500, Math.min(250000, Number(options.maxEntries) || 80000));
  const controller = options.signal ? null : new AbortController();
  if (controller) {
    if (activeTreeAbortController) {
      try { activeTreeAbortController.abort(); } catch {}
    }
    activeTreeAbortController = controller;
  }
  const signal = options.signal || controller.signal;
  const isAborted = () => Boolean(signal && signal.aborted);

  const SKIP_DIRS = new Set(['$RECYCLE.BIN', 'SYSTEM VOLUME INFORMATION']);
  let scannedEntries = 0;
  let truncated = false;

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
      const upper = ent.name.toUpperCase();
      if (SKIP_DIRS.has(upper)) continue;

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
            // Shallow size aggregation one level deeper without expanding tree nodes
            const agg = await aggregateFlatBytes(full, 2, isAborted, () => {
              scannedEntries++;
              if (scannedEntries >= maxEntriesBudget) {
                truncated = true;
                return true;
              }
              return false;
            });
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

  async function aggregateFlatBytes(dirPath, remDepth, checkAbort, tickBudget) {
    let bytes = 0;
    let files = 0;
    if (remDepth < 0 || checkAbort() || tickBudget()) return { bytes, files };
    try {
      const list = await fs.promises.readdir(dirPath, { withFileTypes: true });
      const fileItems = [];
      for (const ent of list) {
        if (checkAbort() || tickBudget()) break;
        if (ent.isSymbolicLink()) continue;
        if (SKIP_DIRS.has(ent.name.toUpperCase())) continue;
        const full = path.join(dirPath, ent.name);
        try {
          if (ent.isFile()) {
            fileItems.push(full);
          } else if (ent.isDirectory() && remDepth > 0) {
            const sub = await aggregateFlatBytes(full, remDepth - 1, checkAbort, tickBudget);
            bytes += sub.bytes;
            files += sub.files;
          }
        } catch {}
      }
      if (fileItems.length > 0 && !checkAbort()) {
        let idx = 0;
        const concurrency = Math.min(16, fileItems.length);
        await Promise.all(Array.from({ length: concurrency }, async () => {
          while (idx < fileItems.length && !checkAbort()) {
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

  function attachShares(node, rootBytes, parentBytes, isPartialScan) {
    const shareOfRoot = rootBytes > 0 ? Number(((node.sizeBytes / rootBytes) * 100).toFixed(1)) : 0;
    const shareOfParent = parentBytes > 0 ? Number(((node.sizeBytes / parentBytes) * 100).toFixed(1)) : 0;
    return {
      ...node,
      shareOfRoot,
      shareOfParent,
      shareBasis: isPartialScan ? 'partial_scan' : 'full_scan',
      children: Array.isArray(node.children)
        ? node.children.map(c => attachShares(c, rootBytes, node.sizeBytes, isPartialScan))
        : []
    };
  }

  async function readVolumeStats(p) {
    try {
      if (typeof fs.promises.statfs !== 'function') return null;
      const st = await fs.promises.statfs(p);
      const bsize = Number(st.bsize) || 4096;
      const totalBytes = Math.max(0, Number(st.blocks) * bsize);
      const freeBytes = Math.max(0, Number(st.bavail ?? st.bfree) * bsize);
      const usedBytes = Math.max(0, totalBytes - freeBytes);
      const usedPercent = totalBytes > 0 ? Number(((usedBytes / totalBytes) * 100).toFixed(1)) : 0;
      const freePercent = totalBytes > 0 ? Number(((freeBytes / totalBytes) * 100).toFixed(1)) : 0;
      return {
        root: path.parse(p).root || p,
        totalBytes,
        usedBytes,
        freeBytes,
        usedPercent,
        freePercent
      };
    } catch {
      return null;
    }
  }

  try {
    const [scanRes, volumeStats] = await Promise.all([
      options.useWorker === false
        ? walk(targetRoot, 0).then((rawTree) => ({ rawTree, scannedEntries, truncated, aborted: isAborted() }))
        : scanWorker.runWorkerTask(
          'diskSpaceTree',
          { targetRoot, maxDepth, maxChildrenPerNode, maxEntriesBudget },
          { signal }
        ),
      readVolumeStats(targetRoot)
    ]);
    const rawTree = scanRes.rawTree;
    scannedEntries = scanRes.scannedEntries;
    truncated = Boolean(scanRes.truncated);
    const rootNode = attachShares(rawTree, rawTree.sizeBytes || 1, rawTree.sizeBytes || 1, truncated);
    return {
      success: true,
      aborted: Boolean(scanRes.aborted || isAborted()),
      truncated,
      shareBasis: truncated ? 'partial_scan' : 'full_scan',
      scannedEntries,
      volumeStats,
      root: rootNode,
      capturedAt: new Date().toISOString()
    };
  } finally {
    if (controller && activeTreeAbortController === controller) {
      activeTreeAbortController = null;
    }
  }
}

module.exports = {
  evaluateDiskHealth,
  getDiskSmartHealth,
  analyzeDiskSpaceTree,
  abortDiskTreeScan
};
