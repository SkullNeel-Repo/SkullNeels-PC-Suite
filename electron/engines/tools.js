const { execFile } = require('child_process');
const { runPowerShell, createTtlCache, safeStr, escapePsSingle } = require('./system-info');
const { resolveSystemBinary, parseLastJsonPayload } = require('./engine-utils');
const { isProtectedPath } = require('./anticheat-guard');
const uninstaller = require('./uninstaller');
const scanWorker = require('./scan-worker');
const fs = require('fs');
const path = require('path');
const os = require('os');
const crypto = require('crypto');

const wifiCache = createTtlCache(10000);
let activeLargeFilesController = null;
let activeDuplicatesController = null;

function abortActiveStorageScan(scanType) {
  if ((!scanType || scanType === 'large_files') && activeLargeFilesController) {
    try { activeLargeFilesController.abort(); } catch {}
    activeLargeFilesController = null;
  }
  if ((!scanType || scanType === 'duplicates') && activeDuplicatesController) {
    try { activeDuplicatesController.abort(); } catch {}
    activeDuplicatesController = null;
  }
  return { aborted: true };
}

async function runBoundedPool(items, concurrency, worker, isAborted) {
  if (!Array.isArray(items) || items.length === 0) return;
  let idx = 0;
  const count = Math.max(1, Math.min(concurrency, items.length));
  await Promise.all(Array.from({ length: count }, async () => {
    while (idx < items.length) {
      if (typeof isAborted === 'function' && isAborted()) return;
      const cur = items[idx++];
      await worker(cur);
    }
  }));
}
const getInstalledApplications = (forceRefresh = false) => uninstaller.getInstalledApplications(forceRefresh);
const getApplicationIcons = uninstaller.getApplicationIcons;
const uninstallApplication = uninstaller.uninstallApplication;
const inspectApplicationPreUninstall = uninstaller.inspectApplicationPreUninstall;
const closeApplicationProcesses = uninstaller.closeApplicationProcesses;
const runNativeUninstaller = uninstaller.runNativeUninstaller;
const skipWaitingNativeUninstaller = uninstaller.skipWaitingNativeUninstaller;
const scanApplicationLeftovers = uninstaller.scanApplicationLeftovers;
const deleteApplicationLeftovers = uninstaller.deleteApplicationLeftovers;
const verifyApplicationRemoved = uninstaller.verifyApplicationRemoved;

async function collectEmptyDirsAsync(roots, limit = 50) {
  const emptyDirs = [];
  async function walkDir(dir, depth) {
    if (depth > 5) return false;
    let dirStat;
    try {
      dirStat = await fs.promises.lstat(dir);
    } catch {
      return false;
    }
    if (dirStat.isSymbolicLink() || !dirStat.isDirectory()) return false;

    let entries;
    try {
      entries = await fs.promises.readdir(dir, { withFileTypes: true });
    } catch {
      return false;
    }

    if (entries.length === 0) {
      if (depth > 0 && emptyDirs.length < limit) {
        emptyDirs.push(dir);
        return true;
      }
      return false;
    }

    let allChildrenRemoved = true;
    for (const ent of entries) {
      if (ent.isSymbolicLink() || !ent.isDirectory()) {
        allChildrenRemoved = false;
        continue;
      }
      const childEmpty = await walkDir(path.join(dir, ent.name), depth + 1);
      if (!childEmpty) {
        allChildrenRemoved = false;
      }
    }

    if (depth > 0 && allChildrenRemoved && emptyDirs.length < limit) {
      emptyDirs.push(dir);
      return true;
    }
    return false;
  }

  const validRoots = (Array.isArray(roots) ? roots : []).filter(r => r && fs.existsSync(r));
  for (const r of validRoots) {
    if (emptyDirs.length >= limit) break;
    await walkDir(r, 0);
  }
  return emptyDirs.slice(0, limit);
}

async function collectLnkFilesAsync(roots) {
  const lnks = [];
  async function walkLnk(dir, depth) {
    if (depth > 5) return;
    let entries;
    try {
      entries = await fs.promises.readdir(dir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const ent of entries) {
      const full = path.join(dir, ent.name);
      if (ent.isDirectory() && !ent.isSymbolicLink()) {
        await walkLnk(full, depth + 1);
      } else if (ent.isFile() && ent.name.toLowerCase().endsWith('.lnk')) {
        lnks.push(full);
      }
    }
  }
  await Promise.all(roots.filter(r => r && fs.existsSync(r)).map(r => walkLnk(r, 0)));
  return lnks;
}

/**
 * Scans for empty directories and broken .lnk shortcuts asynchronously via Node + minimal COM target resolution.
 */
async function scanEmptyDirsAndBrokenShortcuts(options = {}) {
  const tempRoots = Array.isArray(options.tempRoots)
    ? options.tempRoots.filter(Boolean).map(p => path.resolve(p))
    : Array.from(new Set([
        process.env.TEMP,
        process.env.LOCALAPPDATA ? path.join(process.env.LOCALAPPDATA, 'Temp') : ''
      ].filter(Boolean).map(p => path.resolve(p))));

  const userProfile = process.env.USERPROFILE || os.homedir();
  const appData = process.env.APPDATA || path.join(userProfile, 'AppData', 'Roaming');
  const programData = process.env.ProgramData || 'C:\\ProgramData';
  const shortcutRoots = Array.isArray(options.shortcutRoots)
    ? options.shortcutRoots.filter(Boolean)
    : Array.from(new Set([
        path.join(userProfile, 'Desktop'),
        process.env.PUBLIC ? path.join(process.env.PUBLIC, 'Desktop') : '',
        path.join(appData, 'Microsoft', 'Windows', 'Start Menu'),
        path.join(programData, 'Microsoft', 'Windows', 'Start Menu')
      ].filter(Boolean)));

  const maxEmptyDirs = Math.max(1, Number(options.maxEmptyDirs) || 50);
  const maxShortcuts = Math.max(1, Number(options.maxShortcuts) || 300);

  const [emptyDirs, lnkFiles] = await Promise.all([
    collectEmptyDirsAsync(tempRoots, maxEmptyDirs),
    collectLnkFilesAsync(shortcutRoots)
  ]);

  const totalShortcuts = lnkFiles.length;
  if (totalShortcuts === 0) {
    return {
      emptyDirs,
      brokenLinks: [],
      scannedShortcuts: 0,
      totalShortcuts: 0,
      truncated: false
    };
  }

  const toScan = lnkFiles.slice(0, maxShortcuts);
  const scannedShortcuts = toScan.length;
  const truncated = totalShortcuts > scannedShortcuts;

  const escapedLnks = toScan.map(p => `'${escapePsSingle(p)}'`).join(', ');
  const script = `
    $ErrorActionPreference = 'SilentlyContinue'
    $wsh = New-Object -ComObject WScript.Shell
    $brokenLinks = @()
    foreach ($lnkPath in @(${escapedLnks})) {
      try {
        $sc = $wsh.CreateShortcut($lnkPath)
        $target = $sc.TargetPath
        if ($target -and -not (Test-Path -LiteralPath $target) -and -not ($target -match "^http") -and -not ($target -match "^shell:")) {
          $brokenLinks += [PSCustomObject]@{
            Path = $lnkPath
            Target = $target
            Name = [System.IO.Path]::GetFileName($lnkPath)
          }
        }
      } catch {}
    }
    $brokenLinks | ConvertTo-Json -Compress -Depth 2
  `;

  const runPs = typeof options.runPowerShellFn === 'function' ? options.runPowerShellFn : runPowerShell;
  const res = await runPs(script);
  let brokenLinks = [];
  if (res && res.stdout) {
    const parsed = parseLastJsonPayload(res.stdout, null);
    if (parsed) brokenLinks = Array.isArray(parsed) ? parsed : [parsed];
  }

  return {
    emptyDirs,
    brokenLinks,
    scannedShortcuts,
    totalShortcuts,
    truncated
  };
}

function isProtectedFileSystemPath(filePath) {
  if (!filePath || typeof filePath !== 'string') return true;
  const trimmed = filePath.trim();
  if (!trimmed) return true;
  const isWinDrivePath = /^[a-zA-Z]:[\\/]/.test(trimmed);
  const resolved = isWinDrivePath
    ? path.win32.resolve(trimmed.replace(/\//g, '\\'))
    : path.resolve(trimmed);
  const lower = resolved.toLowerCase();
  const sysRoot = path.win32.normalize(process.env.SystemRoot || 'C:\\Windows').toLowerCase();
  const sysDrive = (process.env.SystemDrive || sysRoot.slice(0, 2) || 'c:').toLowerCase();
  const blockedPrefixes = [
    sysRoot,
    path.win32.normalize(process.env.ProgramFiles || `${sysDrive}\\Program Files`).toLowerCase(),
    path.win32.normalize(process.env['ProgramFiles(x86)'] || `${sysDrive}\\Program Files (x86)`).toLowerCase(),
    path.win32.join(process.env.ProgramData || `${sysDrive}\\ProgramData`, 'microsoft').toLowerCase()
  ];
  const isProtectedVolumeFolder = /^[a-z]:\\(\$recycle\.bin|system volume information)(\\|$)/.test(lower);
  const protectedNames = ['pagefile.sys', 'hiberfil.sys', 'swapfile.sys', 'bootmgr', 'ntldr'];
  const baseName = isWinDrivePath ? path.win32.basename(lower) : path.basename(lower);

  return (
    isProtectedVolumeFolder ||
    blockedPrefixes.some(prefix => lower === prefix || lower.startsWith(prefix + '\\')) ||
    protectedNames.includes(baseName) ||
    resolved.length <= 4
  );
}

/**
 * Cleans the specified empty directories and broken shortcuts.
 */
async function cleanEmptyDirsAndBrokenShortcuts(paths = []) {
  if (!Array.isArray(paths) || paths.length === 0) {
    return { success: true, cleanedCount: 0, skippedCount: 0 };
  }
  let cleanedCount = 0;
  let skippedCount = 0;
  for (const p of paths) {
    if (!p || typeof p !== 'string') {
      skippedCount++;
      continue;
    }
    try {
      const resolved = path.resolve(p);
      if (isProtectedFileSystemPath(resolved) || isProtectedPath(resolved) || !fs.existsSync(resolved)) {
        skippedCount++;
        continue;
      }
      const stat = fs.lstatSync(resolved);
      if (stat.isSymbolicLink()) {
        skippedCount++;
        continue;
      }
      if (stat.isDirectory()) {
        fs.rmdirSync(resolved);
        cleanedCount++;
      } else if (stat.isFile() && resolved.toLowerCase().endsWith('.lnk')) {
        fs.unlinkSync(resolved);
        cleanedCount++;
      } else {
        skippedCount++;
      }
    } catch {
      skippedCount++;
    }
  }
  return { success: true, cleanedCount, skippedCount };
}

/**
 * Scans user folders or a custom drive/root path asynchronously for large files (default: > 500 MB).
 * Supports multi-drive rootPath, configurable maxDepth, AbortSignal cancellation, and progress streaming.
 */
async function getLargeFiles(minSizeMB = 500, options = {}) {
  const safeMinMB = Math.max(1, Number(minSizeMB) || 500);
  const minBytes = safeMinMB * 1024 * 1024;
  const maxDepth = Math.max(1, Math.min(10, Number(options.maxDepth) || 5));
  const userProfile = options.userProfile || process.env.USERPROFILE || 'C:\\Users\\Default';
  const customRoot = typeof options.rootPath === 'string' && options.rootPath.trim()
    ? path.resolve(options.rootPath.trim())
    : '';
  const targetFolders = customRoot
    ? [customRoot]
    : [
        path.join(userProfile, 'Downloads'),
        path.join(userProfile, 'Videos'),
        path.join(userProfile, 'Documents'),
        path.join(userProfile, 'Desktop')
      ];

  const controller = options.signal ? null : new AbortController();
  if (controller) {
    if (activeLargeFilesController) {
      try { activeLargeFilesController.abort(); } catch {}
    }
    activeLargeFilesController = controller;
  }
  const signal = options.signal || controller.signal;
  const isAborted = () => Boolean(signal && signal.aborted);

  const results = [];
  let scannedFiles = 0;
  let lastEmit = 0;
  const SKIP_DIRS = new Set(['NODE_MODULES', '$RECYCLE.BIN', 'SYSTEM VOLUME INFORMATION', 'WINSXS', 'WINDOWS']);

  async function scanDir(dir, depth = 0) {
    if (depth > maxDepth || isAborted()) return;
    try {
      const entries = await fs.promises.readdir(dir, { withFileTypes: true });
      for (const ent of entries) {
        if (isAborted()) return;
        const full = path.join(dir, ent.name);
        try {
          if (ent.isSymbolicLink()) continue;
          if (ent.isDirectory()) {
            const up = ent.name.toUpperCase();
            if (!ent.name.startsWith('.') && !SKIP_DIRS.has(up)) {
              await scanDir(full, depth + 1);
            }
          } else if (ent.isFile()) {
            scannedFiles++;
            const stat = await fs.promises.lstat(full);
            if (!stat.isSymbolicLink() && stat.isFile() && stat.size >= minBytes) {
              results.push({
                name: ent.name,
                path: full,
                sizeBytes: stat.size,
                sizeMB: Math.round(stat.size / (1024 * 1024)),
                ext: path.extname(ent.name).toLowerCase(),
                modified: stat.mtime ? stat.mtime.toISOString() : ''
              });
            }
            if (typeof options.onProgress === 'function') {
              const now = Date.now();
              if (now - lastEmit >= 120) {
                lastEmit = now;
                try { options.onProgress({ scanType: 'large_files', scannedFiles, matchesFound: results.length, currentPath: dir }); } catch {}
              }
            }
          }
        } catch {}
      }
    } catch {}
  }

  try {
    for (const f of targetFolders) {
      if (isAborted()) break;
      await scanDir(f, 0);
    }
  } finally {
    if (controller && activeLargeFilesController === controller) {
      activeLargeFilesController = null;
    }
  }

  return results.sort((a, b) => b.sizeBytes - a.sizeBytes);
}

function readExactBytes(fd, length, position) {
  return new Promise((resolve) => {
    const buf = Buffer.alloc(length);
    let offset = 0;
    const step = () => {
      if (offset >= length) return resolve(buf);
      fs.read(fd, buf, offset, length - offset, position + offset, (err, bytesRead) => {
        if (err || !bytesRead || bytesRead <= 0) return resolve(null);
        offset += bytesRead;
        step();
      });
    };
    step();
  });
}

function computePartialHash(filePath, size) {
  return new Promise((resolve) => {
    const sampleSize = 65536;
    fs.open(filePath, 'r', async (openErr, fd) => {
      if (openErr) return resolve('');
      try {
        const headLen = Math.min(size, sampleSize);
        const headBuf = await readExactBytes(fd, headLen, 0);
        if (!headBuf) return resolve('');
        const hash = crypto.createHash('sha256');
        hash.update(headBuf);
        if (size <= sampleSize * 2) {
          return resolve(hash.digest('hex'));
        }
        const tailBuf = await readExactBytes(fd, sampleSize, size - sampleSize);
        if (!tailBuf) return resolve('');
        hash.update(tailBuf);
        return resolve(hash.digest('hex'));
      } catch {
        return resolve('');
      } finally {
        fs.close(fd, () => {});
      }
    });
  });
}

function computeFullStreamHash(filePath, signal) {
  return new Promise((resolve) => {
    if (signal && signal.aborted) return resolve('');
    const hash = crypto.createHash('sha256');
    const stream = fs.createReadStream(filePath);
    const onAbort = () => {
      try { stream.destroy(); } catch {}
      resolve('');
    };
    if (signal) signal.addEventListener('abort', onAbort, { once: true });
    const cleanup = () => {
      if (signal) signal.removeEventListener('abort', onAbort);
    };
    stream.on('data', (chunk) => hash.update(chunk));
    stream.on('end', () => { cleanup(); resolve(hash.digest('hex')); });
    stream.on('error', () => { cleanup(); resolve(''); });
  });
}

/**
 * Finds duplicate files recursively (configurable maxDepth, multi-drive/custom rootPath, symlink-safe)
 * using streaming partial + full SHA-256 hashing with bounded concurrency and AbortSignal support.
 */
async function findDuplicateFiles(targetFolderName = 'Downloads', options = {}) {
  const allowedFolders = new Set(['Downloads', 'Documents', 'Pictures', 'Videos', 'Desktop']);
  const userProfile = options.userProfile || process.env.USERPROFILE || '';
  const explicitRoot = (typeof options.rootDir === 'string' && options.rootDir.trim())
    ? options.rootDir.trim()
    : (typeof options.rootPath === 'string' && options.rootPath.trim())
      ? options.rootPath.trim()
      : (/^[a-zA-Z]:[\\/]/.test(String(targetFolderName || '').trim()) || String(targetFolderName || '').startsWith('/'))
        ? String(targetFolderName).trim()
        : '';
  const safeFolder = allowedFolders.has(targetFolderName) ? targetFolderName : 'Downloads';
  const targetDir = explicitRoot ? path.resolve(explicitRoot) : path.join(userProfile, safeFolder);
  const minBytes = typeof options.minBytes === 'number' && options.minBytes >= 0 ? options.minBytes : 1024;
  const maxDepth = Math.max(1, Math.min(10, Number(options.maxDepth) || 4));
  const concurrency = Math.max(1, Math.min(8, Number(options.concurrency) || 4));
  if (!targetDir || !fs.existsSync(targetDir)) return [];

  const controller = options.signal ? null : new AbortController();
  if (controller) {
    if (activeDuplicatesController) {
      try { activeDuplicatesController.abort(); } catch {}
    }
    activeDuplicatesController = controller;
  }
  const signal = options.signal || controller.signal;
  const isAborted = () => Boolean(signal && signal.aborted);

  const sizeMap = new Map();
  const seenInodes = new Set();
  const duplicates = [];
  let scannedFiles = 0;
  let hashedFiles = 0;
  let lastEmit = 0;
  const SKIP_DIRS = new Set(['NODE_MODULES', '$RECYCLE.BIN', 'SYSTEM VOLUME INFORMATION', 'WINSXS', 'WINDOWS']);

  function emitProgress(phase, currentPath = '') {
    if (typeof options.onProgress !== 'function') return;
    const now = Date.now();
    if (now - lastEmit >= 120) {
      lastEmit = now;
      try {
        options.onProgress({
          scanType: 'duplicates',
          phase,
          scannedFiles,
          hashedFiles,
          groupsFound: duplicates.length,
          currentPath
        });
      } catch {}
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
      const upperName = ent.name.toUpperCase();
      if (SKIP_DIRS.has(upperName)) continue;
      if (ent.isSymbolicLink()) continue;

      const full = path.join(dir, ent.name);
      try {
        const stat = await fs.promises.lstat(full);
        if (stat.isSymbolicLink()) continue;
        if (stat.isDirectory()) {
          if (depth < maxDepth) {
            await walkFiles(full, depth + 1);
          }
        } else if (stat.isFile() && stat.size > minBytes) {
          if (stat.ino > 0 && stat.nlink > 1) {
            const inodeKey = `${stat.dev}:${stat.ino}`;
            if (seenInodes.has(inodeKey)) continue;
            seenInodes.add(inodeKey);
          }
          scannedFiles++;
          if (!sizeMap.has(stat.size)) sizeMap.set(stat.size, []);
          sizeMap.get(stat.size).push({ name: ent.name, path: full, size: stat.size });
          emitProgress('walk', dir);
        }
      } catch {}
    }
  }

  try {
    if (options.useWorker !== false) {
      return await scanWorker.runWorkerTask(
        'findDuplicates',
        { targetDir, minBytes, maxDepth, concurrency },
        { signal, onProgress: options.onProgress }
      );
    }

    await walkFiles(targetDir, 0);

    const candidateBuckets = [];
    for (const [size, list] of sizeMap.entries()) {
      if (list.length >= 2) candidateBuckets.push([size, list]);
    }

    for (const [size, list] of candidateBuckets) {
      if (isAborted()) break;
      // Pass 1: Concurrent 64KB head+tail SHA-256 pre-hash avoids reading multi-GB unique files
      const preMap = new Map();
      await runBoundedPool(list, concurrency, async (item) => {
        const pre = await computePartialHash(item.path, size);
        hashedFiles++;
        if (!pre) return;
        if (!preMap.has(pre)) preMap.set(pre, []);
        preMap.get(pre).push(item);
        emitProgress('prehash', item.path);
      }, isAborted);

      // Pass 2: Full streaming SHA-256 hash only on partial-hash collisions
      for (const preList of preMap.values()) {
        if (isAborted()) break;
        if (preList.length < 2) continue;
        const hashMap = new Map();
        await runBoundedPool(preList, concurrency, async (item) => {
          const fullHash = await computeFullStreamHash(item.path, signal);
          hashedFiles++;
          if (!fullHash) return;
          if (!hashMap.has(fullHash)) hashMap.set(fullHash, []);
          hashMap.get(fullHash).push(item);
          emitProgress('fullhash', item.path);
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
  } catch {} finally {
    if (controller && activeDuplicatesController === controller) {
      activeDuplicatesController = null;
    }
  }

  return duplicates;
}

function execNetsh(args) {
  return new Promise((resolve) => {
    execFile(resolveSystemBinary('netsh.exe'), args, { windowsHide: true, timeout: 6000 }, (err, stdout) => {
      resolve(stdout ? String(stdout) : '');
    });
  });
}

function execNetshDetailed(args) {
  return new Promise((resolve) => {
    execFile(resolveSystemBinary('netsh.exe'), args, { windowsHide: true, timeout: 6000 }, (err, stdout, stderr) => {
      resolve({
        ok: !err,
        stdout: stdout ? String(stdout) : '',
        stderr: stderr ? String(stderr) : ''
      });
    });
  });
}

function validateWifiSsid(ssid) {
  if (typeof ssid !== 'string') {
    return { valid: false, error: 'SSID must be a string.' };
  }
  if (!ssid || !ssid.trim()) {
    return { valid: false, error: 'SSID cannot be empty.' };
  }
  if (ssid.length > 64 || Buffer.byteLength(ssid, 'utf8') > 64) {
    return { valid: false, error: 'SSID exceeds maximum length.' };
  }
  if (/[\x00-\x1f\x7f]/.test(ssid)) {
    return { valid: false, error: 'SSID contains invalid control characters.' };
  }
  if (/["`$;|<>\\/*?%]/.test(ssid) || ssid.includes('..')) {
    return { valid: false, error: 'SSID contains disallowed characters.' };
  }
  return { valid: true, ssid };
}

function decodeXmlEntities(text) {
  return String(text || '')
    .replace(/&#(\d+);/g, (_m, dec) => {
      const cp = Number(dec);
      return cp >= 0 && cp <= 0x10FFFF ? String.fromCodePoint(cp) : _m;
    })
    .replace(/&#x([0-9a-fA-F]+);/g, (_m, hex) => {
      const cp = parseInt(hex, 16);
      return cp >= 0 && cp <= 0x10FFFF ? String.fromCodePoint(cp) : _m;
    })
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, '&');
}

function extractKeyFromWlanXml(xmlText) {
  const xml = String(xmlText || '');
  if (!xml.trim()) {
    return { success: false, password: '', error: 'Exported Wi-Fi XML profile is empty.' };
  }
  const sharedKeyMatch = xml.match(/<sharedKey>([\s\S]*?)<\/sharedKey>/i);
  if (sharedKeyMatch) {
    const block = sharedKeyMatch[1];
    const protectedMatch = block.match(/<protected>\s*([^<\s]+)\s*<\/protected>/i);
    if (protectedMatch && protectedMatch[1].toLowerCase() === 'true') {
      return { success: false, password: '', error: 'Wi-Fi key remains encrypted (requires user/admin permission).' };
    }
    const keyMatch = block.match(/<keyMaterial>([\s\S]*?)<\/keyMaterial>/i);
    if (keyMatch) {
      return { success: true, password: decodeXmlEntities(keyMatch[1]), isOpen: false };
    }
  }
  const fallbackKeyMatch = xml.match(/<keyMaterial>([\s\S]*?)<\/keyMaterial>/i);
  if (fallbackKeyMatch) {
    return { success: true, password: decodeXmlEntities(fallbackKeyMatch[1]), isOpen: false };
  }
  const authMatch = xml.match(/<authentication>\s*([^<\s]+)\s*<\/authentication>/i);
  const authVal = authMatch ? authMatch[1].toLowerCase() : '';
  if (authVal === 'open') {
    return { success: true, password: 'None / Open', isOpen: true };
  }
  if (!sharedKeyMatch && (authVal === 'wpa2' || authVal === 'wpa3sae' || authVal === 'wpa' || /enterprise|8021x|eap/i.test(authVal))) {
    return {
      success: false,
      password: '',
      isEnterprise: true,
      error: 'Enterprise / 802.1X profile does not store a shared Wi-Fi key.'
    };
  }
  return { success: false, password: '', error: 'No key material found in profile XML.' };
}

function restrictTempDirToCurrentUser(dirPath) {
  return new Promise((resolve) => {
    try { fs.chmodSync(dirPath, 0o700); } catch {
      if (process.platform !== 'win32') return resolve(false);
    }
    if (process.platform !== 'win32') return resolve(true);
    execFile(
      resolveSystemBinary('powershell.exe'),
      ['-NoProfile', '-NonInteractive', '-Command', '[System.Security.Principal.WindowsIdentity]::GetCurrent().User.Value'],
      { windowsHide: true, timeout: 4000 },
      (err, stdout) => {
        const sid = !err && stdout ? String(stdout).trim() : '';
        if (!/^S-1-[\d-]+$/i.test(sid)) return resolve(false);
        execFile(
          resolveSystemBinary('icacls.exe'),
          [dirPath, '/inheritance:r', '/grant:r', `*${sid}:(OI)(CI)F`],
          { windowsHide: true, timeout: 4000 },
          (icaclsErr) => resolve(!icaclsErr)
        );
      }
    );
  });
}

/**
 * Queries connected Wi-Fi interfaces, signal quality, and saved profile metadata
 * natively via netsh.exe WITHOUT extracting plaintext keys in bulk.
 */
async function getWifiProfilesAndKey(forceRefresh = false) {
  if (forceRefresh) wifiCache.invalidate();
  return await wifiCache.getOrLoad(async () => {
    try {
      const [ifaceOut, profilesOut] = await Promise.all([
        execNetsh(['wlan', 'show', 'interfaces']),
        execNetsh(['wlan', 'show', 'profiles'])
      ]);

      const matchField = (txt, re, fb) => {
        const m = String(txt || '').match(re);
        return m ? m[1].trim() : fb;
      };

      const ssid = matchField(ifaceOut, /^\s*SSID\s*:\s*(.+)$/im, 'Disconnected');
      const signal = matchField(ifaceOut, /^\s*Signal\s*:\s*(.+)$/im, 'N/A');
      const radio = matchField(ifaceOut, /^\s*Radio type\s*:\s*(.+)$/im, 'Wi-Fi');
      const bssid = matchField(ifaceOut, /^\s*BSSID\s*:\s*(.+)$/im, '');

      const profileNames = [];
      for (const line of String(profilesOut || '').split(/\r?\n/)) {
        const m = line.match(/All User Profile\s*:\s*(.+)/i);
        if (m && m[1].trim()) {
          profileNames.push(m[1].trim());
        }
      }

      const savedNetworks = [];
      await runBoundedPool(profileNames, 4, async (pName) => {
        const details = await execNetsh(['wlan', 'show', 'profile', `name=${pName}`]);
        const isCurrent = pName === ssid;
        savedNetworks.push({
          ssid: safeStr(pName),
          auth: safeStr(matchField(details, /^\s*Authentication\s*:\s*(.+)$/im, 'WPA2/WPA3'), 'WPA2'),
          cipher: safeStr(matchField(details, /^\s*Cipher\s*:\s*(.+)$/im, 'AES'), 'AES'),
          signal: isCurrent ? safeStr(signal, 'N/A') : 'N/A',
          isCurrent
        });
      });

      return {
        currentSsid: ssid || 'Disconnected',
        signalQuality: signal || 'N/A',
        radioType: radio || 'Wi-Fi',
        bssid,
        savedNetworks
      };
    } catch {
      return {
        currentSsid: 'Disconnected',
        signalQuality: 'N/A',
        radioType: 'Wi-Fi',
        bssid: '',
        savedNetworks: []
      };
    }
  });
}

/**
 * Explicitly reveals ONE user-selected Wi-Fi profile key on demand using locale-independent
 * XML export into a private owner-scoped temp directory that is deleted unconditionally in `finally`.
 */
async function revealWifiKey(ssid, options = {}) {
  const validation = validateWifiSsid(ssid);
  if (!validation.valid) {
    return { success: false, ssid: '', password: '', error: validation.error };
  }

  const execNetshFn = typeof options.execNetshFn === 'function' ? options.execNetshFn : execNetshDetailed;
  let tmpDir = null;
  try {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'sn-wifi-'));
    if (!options.skipAclHardening) {
      const aclOk = await restrictTempDirToCurrentUser(tmpDir);
      if (!aclOk) {
        return {
          success: false,
          ssid: validation.ssid,
          password: '',
          error: 'Failed to lock down temporary Wi-Fi export directory ACLs.'
        };
      }
    }

    const exportRes = await execNetshFn([
      'wlan',
      'export',
      'profile',
      `name=${validation.ssid}`,
      `folder=${tmpDir}`,
      'key=clear'
    ]);

    const xmlFiles = fs.readdirSync(tmpDir).filter(f => f.toLowerCase().endsWith('.xml'));
    if (xmlFiles.length === 0) {
      return {
        success: false,
        ssid: validation.ssid,
        password: '',
        error: (exportRes && (exportRes.stderr || exportRes.stdout)) || 'Wi-Fi profile not found or access denied.'
      };
    }

    let matchedXml = '';
    for (const fileName of xmlFiles) {
      const content = fs.readFileSync(path.join(tmpDir, fileName), 'utf8');
      const nameMatch = content.match(/<name>([\s\S]*?)<\/name>/i);
      if (nameMatch && decodeXmlEntities(nameMatch[1].trim()) === validation.ssid) {
        matchedXml = content;
        break;
      }
    }
    if (!matchedXml) {
      return {
        success: false,
        ssid: validation.ssid,
        password: '',
        error: 'Exported Wi-Fi profile did not match the requested SSID.'
      };
    }

    const extracted = extractKeyFromWlanXml(matchedXml);
    if (!extracted.success) {
      return {
        success: false,
        ssid: validation.ssid,
        password: '',
        error: extracted.error || 'Unable to extract Wi-Fi security key.'
      };
    }

    return {
      success: true,
      ssid: validation.ssid,
      password: extracted.password,
      isOpen: Boolean(extracted.isOpen)
    };
  } catch (e) {
    return {
      success: false,
      ssid: validation.ssid,
      password: '',
      error: e?.message || 'Failed to reveal Wi-Fi key.'
    };
  } finally {
    if (tmpDir) {
      try {
        for (const f of fs.readdirSync(tmpDir)) {
          if (!f.toLowerCase().endsWith('.xml')) continue;
          const xmlPath = path.join(tmpDir, f);
          try {
            const st = fs.lstatSync(xmlPath);
            if (!st.isSymbolicLink() && st.isFile() && st.size > 0) {
              const fd = fs.openSync(xmlPath, 'r+');
              try {
                fs.writeSync(fd, Buffer.alloc(st.size, 0), 0, st.size, 0);
                fs.fsyncSync(fd);
              } finally {
                fs.closeSync(fd);
              }
            }
          } catch {}
          try { fs.unlinkSync(xmlPath); } catch {}
        }
      } catch {}
      try {
        fs.rmSync(tmpDir, { recursive: true, force: true });
      } catch {}
    }
  }
}

const WIN_DRIVE_PREFIX_RE = /^[A-Za-z]:[\\/]/;
const RECYCLE_PATH_PARSE_ERR_RE = /failed to parse path|enametoolong|exceed|206|0x800700ce|invalid arg|shcreateitem|cannot find the path/i;

/**
 * Normalizes a file path for Windows Shell / Node fs operations:
 * - Strips outer whitespace and accidental surrounding quotes
 * - Strips leading `\\?\` extended-length prefix for Shell APIs
 * - Resolves clean native separators (`\` for Windows drive paths) so SHCreateItemFromParsingName never fails on mixed slashes
 */
function normalizeWinDeletePath(rawPath, platform = process.platform) {
  if (!rawPath || typeof rawPath !== 'string') return '';
  let cleaned = rawPath.trim();
  if ((cleaned.startsWith('"') && cleaned.endsWith('"')) || (cleaned.startsWith("'") && cleaned.endsWith("'"))) {
    cleaned = cleaned.slice(1, -1).trim();
  }
  if (!cleaned) return '';

  // Strip extended-length prefix for canonical comparison & Shell APIs
  if (cleaned.startsWith('\\\\?\\UNC\\')) {
    cleaned = '\\\\' + cleaned.slice(8);
  } else if (cleaned.startsWith('\\\\?\\')) {
    cleaned = cleaned.slice(4);
  }

  const isWinDrive = WIN_DRIVE_PREFIX_RE.test(cleaned);
  if (platform === 'win32' || isWinDrive) {
    return path.win32.resolve(cleaned.replace(/\//g, '\\'));
  }
  return path.resolve(cleaned);
}

/**
 * Returns an extended-length `\\?\` path for Node `fs` calls on Windows when path length >= 248 chars.
 */
function toFsLongPath(resolvedPath, platform = process.platform) {
  if (platform !== 'win32' || !resolvedPath) return resolvedPath;
  if (resolvedPath.startsWith('\\\\?\\')) return resolvedPath;
  if (resolvedPath.length >= 248 && WIN_DRIVE_PREFIX_RE.test(resolvedPath)) {
    return `\\\\?\\${resolvedPath}`;
  }
  return resolvedPath;
}

/**
 * Resolves a Windows 8.3 short path via 100% user-mode Scripting.FileSystemObject COM
 * (avoids per-fallback Add-Type C# compilation), passing the path strictly via env var.
 */
function resolveWindowsShortPath(resolvedPath) {
  if (process.platform !== 'win32' || !resolvedPath) return Promise.resolve('');
  const extended = toFsLongPath(resolvedPath, 'win32');
  const psScript = [
    "$ErrorActionPreference = 'Stop'",
    '$fso = New-Object -ComObject Scripting.FileSystemObject',
    '$target = $env:SN_LONG_PATH',
    'if ($fso.FileExists($target)) {',
    '  [Console]::Out.Write($fso.GetFile($target).ShortPath)',
    '} elseif ($fso.FolderExists($target)) {',
    '  [Console]::Out.Write($fso.GetFolder($target).ShortPath)',
    '}'
  ].join('\n');

  return new Promise((resolve) => {
    execFile(
      resolveSystemBinary('powershell.exe'),
      ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command', psScript],
      {
        windowsHide: true,
        timeout: 8000,
        env: { ...process.env, SN_LONG_PATH: extended }
      },
      (err, stdout) => {
        if (err || !stdout) return resolve('');
        let shortOut = String(stdout).trim();
        if (shortOut.startsWith('\\\\?\\')) shortOut = shortOut.slice(4);
        resolve(shortOut);
      }
    );
  });
}

/**
 * User-mode Windows Recycle Bin fallback via Microsoft.VisualBasic.FileIO.FileSystem::DeleteFile.
 * Passes target strictly via environment variable (no shell interpolation, 100% user-mode).
 */
function recycleViaDotNetFallback(targetPath) {
  if (process.platform !== 'win32' || !targetPath) {
    return Promise.reject(new Error('Windows Recycle Bin fallback is only available on Windows.'));
  }
  const psScript = [
    "$ErrorActionPreference = 'Stop'",
    'Add-Type -AssemblyName Microsoft.VisualBasic',
    "[Microsoft.VisualBasic.FileIO.FileSystem]::DeleteFile($env:SN_TRASH_PATH, 'OnlyErrorDialogs', 'SendToRecycleBin')"
  ].join('\n');

  return new Promise((resolve, reject) => {
    execFile(
      resolveSystemBinary('powershell.exe'),
      ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command', psScript],
      {
        windowsHide: true,
        timeout: 15000,
        env: { ...process.env, SN_TRASH_PATH: targetPath }
      },
      (err, _stdout, stderr) => {
        if (err) {
          return reject(new Error(String(stderr || err.message || 'Recycle Bin fallback failed.').trim()));
        }
        resolve();
      }
    );
  });
}

/**
 * Safely deletes a user file by moving it to the OS Recycle Bin by default (`mode: 'recycle'`),
 * or permanently unlinking only when explicitly requested (`mode: 'permanent'`).
 * Enforces both OS protected path checks and anti-cheat path guards, and recovers cleanly from
 * Windows SHFileOperation / SHCreateItemFromParsingName "Failed to parse path" and >259 char paths.
 */
async function deleteFileSafely(filePath, options = {}) {
  if (!filePath || typeof filePath !== 'string') {
    return { success: false, error: 'Invalid file path.' };
  }

  const mode = options?.mode === 'permanent' ? 'permanent' : 'recycle';
  const platform = options?.platform || process.platform;
  const resolved = normalizeWinDeletePath(filePath, platform);
  if (!resolved) {
    return { success: false, error: 'Invalid file path.' };
  }

  const { isProtectedPath } = require('./anticheat-guard');
  const { suiteLogger } = require('./engine-utils');

  if (isProtectedFileSystemPath(resolved) || isProtectedPath(resolved)) {
    suiteLogger.warn('storage-delete', `Blocked protected deletion target: ${resolved}`);
    return { success: false, error: 'Refused: System-protected or anti-cheat file cannot be deleted here.' };
  }

  const fsPath = toFsLongPath(resolved, platform);

  try {
    if (!fs.existsSync(fsPath)) {
      return { success: false, error: 'File no longer exists on disk.' };
    }
    const stat = fs.lstatSync(fsPath);
    if (stat.isSymbolicLink() || !stat.isFile()) {
      return { success: false, error: 'Target is not a regular file.' };
    }

    const sizeBytes = stat.size;
    const baseName = WIN_DRIVE_PREFIX_RE.test(resolved) ? path.win32.basename(resolved) : path.basename(resolved);

    if (mode === 'recycle') {
      let trashFn = typeof options?.trashItemFn === 'function' ? options.trashItemFn : null;
      if (!trashFn) {
        try {
          const electron = require('electron');
          if (electron && electron.shell && typeof electron.shell.trashItem === 'function') {
            trashFn = (target) => electron.shell.trashItem(target);
          }
        } catch {}
      }
      if (!trashFn) {
        return {
          success: false,
          error: 'Recycle Bin API is unavailable outside Electron desktop runtime. Switch to Permanent Delete only if intended.'
        };
      }

      const shortPathResolver = typeof options?.resolveShortPathFn === 'function'
        ? options.resolveShortPathFn
        : resolveWindowsShortPath;
      const dotNetTrashFn = typeof options?.dotNetTrashFn === 'function'
        ? options.dotNetTrashFn
        : recycleViaDotNetFallback;

      let recycled = false;
      let primaryErr = null;
      try {
        await trashFn(resolved);
        recycled = true;
      } catch (err) {
        primaryErr = err;
      }

      if (!recycled && (platform === 'win32' || RECYCLE_PATH_PARSE_ERR_RE.test(String(primaryErr?.message || '')))) {
        // Attempt 1: Resolve 8.3 short path (fixes Windows MAX_PATH >259 chars & special path parsing in SHCreateItemFromParsingName)
        let candidateShort = '';
        try {
          candidateShort = await shortPathResolver(resolved);
        } catch {}

        if (candidateShort && candidateShort !== resolved && !isProtectedFileSystemPath(candidateShort) && !isProtectedPath(candidateShort)) {
          try {
            await trashFn(candidateShort);
            recycled = true;
          } catch {}
        }

        // Attempt 2: User-mode .NET Microsoft.VisualBasic FileSystem.DeleteFile(..., SendToRecycleBin)
        if (!recycled && platform === 'win32') {
          const fallbackTarget = (candidateShort && candidateShort.length < resolved.length) ? candidateShort : resolved;
          if (fallbackTarget.length < 260) {
            try {
              await dotNetTrashFn(fallbackTarget);
              recycled = true;
            } catch {}
          }
        }
      }

      if (!recycled) {
        const errMsg = String(primaryErr?.message || 'Failed to move file to Recycle Bin.');
        const isLongPath = resolved.length >= 255 || RECYCLE_PATH_PARSE_ERR_RE.test(errMsg);
        if (isLongPath) {
          return {
            success: false,
            code: 'RECYCLE_LONG_PATH',
            pathLength: resolved.length,
            error: `Windows Recycle Bin could not parse this file path (${resolved.length} chars — Windows Shell Recycle Bin enforces a 259-character path limit when 8.3 short names are disabled). Switch Delete Mode to "Permanent Delete" to remove it directly, or shorten a parent folder name.`
          };
        }
        throw primaryErr;
      }

      suiteLogger.info('storage-delete', `Moved file to Recycle Bin: ${baseName} (${sizeBytes} bytes).`);
    } else {
      fs.unlinkSync(fsPath);
      suiteLogger.info('storage-delete', `Permanently deleted file: ${baseName} (${sizeBytes} bytes).`);
    }

    return {
      success: true,
      mode,
      recycled: mode === 'recycle',
      path: resolved,
      name: baseName,
      freedBytes: sizeBytes,
      freedMB: Math.round(sizeBytes / (1024 * 1024))
    };
  } catch (e) {
    return {
      success: false,
      error: e.code === 'EBUSY' || e.code === 'EPERM' || e.code === 'EACCES'
        ? 'File is locked by a running application or requires elevated Administrator rights.'
        : e.code === 'ENAMETOOLONG'
          ? 'File path exceeds Windows path limits. Use Permanent Delete or shorten the parent folder name.'
          : (e.message || 'File deletion failed.')
    };
  }
}

/**
 * Permanently deletes an individual file (bypasses Recycle Bin) with OS path safety guards.
 */
async function deleteFilePermanently(filePath) {
  return await deleteFileSafely(filePath, { mode: 'permanent' });
}

module.exports = {
  getInstalledApplications,
  getApplicationIcons,
  uninstallApplication,
  inspectApplicationPreUninstall,
  closeApplicationProcesses,
  runNativeUninstaller,
  skipWaitingNativeUninstaller,
  scanApplicationLeftovers,
  deleteApplicationLeftovers,
  verifyApplicationRemoved,
  scanEmptyDirsAndBrokenShortcuts,
  cleanEmptyDirsAndBrokenShortcuts,
  collectEmptyDirsAsync,
  isProtectedFileSystemPath,
  normalizeWinDeletePath,
  toFsLongPath,
  getLargeFiles,
  deleteFileSafely,
  deleteFilePermanently,
  findDuplicateFiles,
  abortActiveStorageScan,
  getWifiProfilesAndKey,
  revealWifiKey,
  validateWifiSsid,
  extractKeyFromWlanXml
};
