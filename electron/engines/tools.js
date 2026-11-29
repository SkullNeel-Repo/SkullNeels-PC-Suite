const { execFile } = require('child_process');
const { runPowerShell, createTtlCache, safeStr } = require('./system-info');
const uninstaller = require('./uninstaller');
const fs = require('fs');
const path = require('path');
const os = require('os');
const crypto = require('crypto');

const wifiCache = createTtlCache(10000);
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
    if (depth > 5 || emptyDirs.length >= limit) return;
    let entries;
    try {
      entries = await fs.promises.readdir(dir, { withFileTypes: true });
    } catch {
      return;
    }
    if (depth > 0 && entries.length === 0) {
      emptyDirs.push(dir);
      return;
    }
    for (const ent of entries) {
      if (emptyDirs.length >= limit) break;
      if (ent.isDirectory() && !ent.isSymbolicLink()) {
        await walkDir(path.join(dir, ent.name), depth + 1);
      }
    }
  }
  await Promise.all(roots.filter(r => r && fs.existsSync(r)).map(r => walkDir(r, 0)));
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
async function scanEmptyDirsAndBrokenShortcuts() {
  const tempRoots = Array.from(new Set([
    process.env.TEMP,
    process.env.LOCALAPPDATA ? path.join(process.env.LOCALAPPDATA, 'Temp') : ''
  ].filter(Boolean).map(p => path.resolve(p))));

  const userProfile = process.env.USERPROFILE || os.homedir();
  const appData = process.env.APPDATA || path.join(userProfile, 'AppData', 'Roaming');
  const programData = process.env.ProgramData || 'C:\\ProgramData';
  const shortcutRoots = Array.from(new Set([
    path.join(userProfile, 'Desktop'),
    process.env.PUBLIC ? path.join(process.env.PUBLIC, 'Desktop') : '',
    path.join(appData, 'Microsoft', 'Windows', 'Start Menu'),
    path.join(programData, 'Microsoft', 'Windows', 'Start Menu')
  ].filter(Boolean)));

  const [emptyDirs, lnkFiles] = await Promise.all([
    collectEmptyDirsAsync(tempRoots, 50),
    collectLnkFilesAsync(shortcutRoots)
  ]);

  if (lnkFiles.length === 0) {
    return { emptyDirs, brokenLinks: [] };
  }

  const escapedLnks = lnkFiles.slice(0, 300).map(p => `'${p.replace(/'/g, "''")}'`).join(', ');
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

  const res = await runPowerShell(script);
  let brokenLinks = [];
  if (res.stdout) {
    try {
      const parsed = JSON.parse(res.stdout);
      if (parsed) brokenLinks = Array.isArray(parsed) ? parsed : [parsed];
    } catch {}
  }

  return { emptyDirs, brokenLinks };
}

function isProtectedFileSystemPath(filePath) {
  if (!filePath || typeof filePath !== 'string') return true;
  const resolved = path.resolve(filePath);
  const lower = resolved.toLowerCase();
  const sysRoot = (process.env.SystemRoot || 'C:\\Windows').toLowerCase();
  const sysDrive = (process.env.SystemDrive || sysRoot.slice(0, 2) || 'C:').toLowerCase();
  const blockedPrefixes = [
    sysRoot,
    (process.env.ProgramFiles || `${sysDrive}\\Program Files`).toLowerCase(),
    (process.env['ProgramFiles(x86)'] || `${sysDrive}\\Program Files (x86)`).toLowerCase(),
    path.join(process.env.ProgramData || `${sysDrive}\\ProgramData`, 'microsoft').toLowerCase()
  ];
  const isProtectedVolumeFolder = /^[a-z]:\\(\$recycle\.bin|system volume information)(\\|$)/.test(lower);
  const protectedNames = ['pagefile.sys', 'hiberfil.sys', 'swapfile.sys', 'bootmgr', 'ntldr'];

  return (
    isProtectedVolumeFolder ||
    blockedPrefixes.some(prefix => lower === prefix || lower.startsWith(prefix + '\\')) ||
    protectedNames.includes(path.basename(lower)) ||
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
      if (isProtectedFileSystemPath(resolved) || !fs.existsSync(resolved)) {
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
 * Scans user folders asynchronously for large files (default: > 500 MB).
 */
async function getLargeFiles(minSizeMB = 500) {
  const safeMinMB = Math.max(1, Number(minSizeMB) || 500);
  const minBytes = safeMinMB * 1024 * 1024;
  const userProfile = process.env.USERPROFILE || 'C:\\Users\\Default';
  const targetFolders = [
    path.join(userProfile, 'Downloads'),
    path.join(userProfile, 'Videos'),
    path.join(userProfile, 'Documents'),
    path.join(userProfile, 'Desktop')
  ];

  const results = [];

  async function scanDir(dir, depth = 0) {
    if (depth > 4) return;
    try {
      const entries = await fs.promises.readdir(dir, { withFileTypes: true });
      for (const ent of entries) {
        const full = path.join(dir, ent.name);
        try {
          if (ent.isSymbolicLink()) continue;
          if (ent.isDirectory()) {
            if (!ent.name.startsWith('.') && ent.name !== 'node_modules' && ent.name !== '$RECYCLE.BIN') {
              await scanDir(full, depth + 1);
            }
          } else if (ent.isFile()) {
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
          }
        } catch {}
      }
    } catch {}
  }

  for (const f of targetFolders) {
    await scanDir(f, 0);
  }

  return results.sort((a, b) => b.sizeBytes - a.sizeBytes);
}

function computePartialHash(filePath, size) {
  return new Promise((resolve) => {
    const sampleSize = 65536;
    fs.open(filePath, 'r', (openErr, fd) => {
      if (openErr) return resolve('');
      const headLen = Math.min(size, sampleSize);
      const headBuf = Buffer.allocUnsafe(headLen);
      fs.read(fd, headBuf, 0, headLen, 0, (rErr1) => {
        if (rErr1) {
          fs.close(fd, () => resolve(''));
          return;
        }
        const hash = crypto.createHash('md5');
        hash.update(headBuf);
        if (size <= sampleSize * 2) {
          fs.close(fd, () => resolve(hash.digest('hex')));
          return;
        }
        const tailBuf = Buffer.allocUnsafe(sampleSize);
        fs.read(fd, tailBuf, 0, sampleSize, size - sampleSize, (rErr2) => {
          fs.close(fd, () => {
            if (rErr2) return resolve('');
            hash.update(tailBuf);
            resolve(hash.digest('hex'));
          });
        });
      });
    });
  });
}

function computeFullStreamHash(filePath) {
  return new Promise((resolve) => {
    const hash = crypto.createHash('md5');
    const stream = fs.createReadStream(filePath);
    stream.on('data', (chunk) => hash.update(chunk));
    stream.on('end', () => resolve(hash.digest('hex')));
    stream.on('error', () => resolve(''));
  });
}

/**
 * Finds duplicate files by streaming partial + full MD5 hash in user Downloads or Documents (non-blocking & O(1) memory).
 */
async function findDuplicateFiles(targetFolderName = 'Downloads') {
  const allowedFolders = new Set(['Downloads', 'Documents', 'Pictures', 'Videos', 'Desktop']);
  const safeFolder = allowedFolders.has(targetFolderName) ? targetFolderName : 'Downloads';
  const userProfile = process.env.USERPROFILE || '';
  const targetDir = path.join(userProfile, safeFolder);
  if (!fs.existsSync(targetDir)) return [];

  const sizeMap = new Map();
  const duplicates = [];

  try {
    const entries = await fs.promises.readdir(targetDir, { withFileTypes: true });
    for (const ent of entries) {
      if (ent.isSymbolicLink() || !ent.isFile()) continue;
      const full = path.join(targetDir, ent.name);
      try {
        const stat = await fs.promises.lstat(full);
        if (!stat.isSymbolicLink() && stat.isFile() && stat.size > 1024) {
          if (!sizeMap.has(stat.size)) sizeMap.set(stat.size, []);
          sizeMap.get(stat.size).push({ name: ent.name, path: full, size: stat.size });
        }
      } catch {}
    }

    for (const [size, list] of sizeMap.entries()) {
      if (list.length < 2) continue;
      // Pass 1: Fast 64KB head+tail pre-hash avoids reading multi-GB unique files
      const preMap = new Map();
      for (const item of list) {
        const pre = await computePartialHash(item.path, size);
        if (!pre) continue;
        if (!preMap.has(pre)) preMap.set(pre, []);
        preMap.get(pre).push(item);
      }

      // Pass 2: Full streaming MD5 hash only on partial-hash collisions
      for (const preList of preMap.values()) {
        if (preList.length < 2) continue;
        const hashMap = new Map();
        for (const item of preList) {
          const fullHash = await computeFullStreamHash(item.path);
          if (!fullHash) continue;
          if (!hashMap.has(fullHash)) hashMap.set(fullHash, []);
          hashMap.get(fullHash).push(item);
        }
        for (const [hash, matchingFiles] of hashMap.entries()) {
          if (matchingFiles.length > 1) {
            duplicates.push({
              hash,
              sizeBytes: size,
              sizeMB: (size / (1024 * 1024)).toFixed(2),
              files: matchingFiles
            });
          }
        }
      }
    }
  } catch {}

  return duplicates;
}

function execNetsh(args) {
  return new Promise((resolve) => {
    execFile('netsh.exe', args, { windowsHide: true, timeout: 6000 }, (err, stdout) => {
      resolve(stdout ? String(stdout) : '');
    });
  });
}

/**
 * Queries connected Wi-Fi interfaces, signal quality, and extracts all saved Wi-Fi security keys
 * in parallel natively via netsh.exe (zero PowerShell spawn) with 10s TTL caching.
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

      const savedNetworks = await Promise.all(
        profileNames.map(async (pName) => {
          const details = await execNetsh(['wlan', 'show', 'profile', `name=${pName}`, 'key=clear']);
          return {
            ssid: safeStr(pName),
            auth: safeStr(matchField(details, /^\s*Authentication\s*:\s*(.+)$/im, 'WPA2/WPA3'), 'WPA2'),
            cipher: safeStr(matchField(details, /^\s*Cipher\s*:\s*(.+)$/im, 'AES'), 'AES'),
            password: safeStr(matchField(details, /^\s*Key Content\s*:\s*(.+)$/im, 'None / Open'), 'None / Open'),
            isCurrent: pName === ssid
          };
        })
      );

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
 * Permanently deletes an individual file (bypasses Recycle Bin) with OS path safety guards.
 */
async function deleteFilePermanently(filePath) {
  if (!filePath || typeof filePath !== 'string') {
    return { success: false, error: 'Invalid file path.' };
  }

  const resolved = path.resolve(filePath);
  if (isProtectedFileSystemPath(resolved)) {
    return { success: false, error: 'Refused: System-protected file or path cannot be permanently deleted here.' };
  }

  try {
    if (!fs.existsSync(resolved)) {
      return { success: false, error: 'File no longer exists on disk.' };
    }
    const stat = fs.lstatSync(resolved);
    if (stat.isSymbolicLink() || !stat.isFile()) {
      return { success: false, error: 'Target is not a regular file.' };
    }

    const sizeBytes = stat.size;
    fs.unlinkSync(resolved);

    return {
      success: true,
      path: resolved,
      name: path.basename(resolved),
      freedBytes: sizeBytes,
      freedMB: Math.round(sizeBytes / (1024 * 1024))
    };
  } catch (e) {
    return {
      success: false,
      error: e.code === 'EBUSY' || e.code === 'EPERM'
        ? 'File is locked or requires elevated Administrator rights.'
        : e.message
    };
  }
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
  getLargeFiles,
  deleteFilePermanently,
  findDuplicateFiles,
  getWifiProfilesAndKey
};
