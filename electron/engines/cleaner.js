const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFile, spawn } = require('child_process');
const { runPowerShell, checkIsAdmin, escapePsSingle } = require('./system-info');
const { isProtectedProcessName, isProtectedPath, PS_PROTECTED_PATH_PATTERN } = require('./anticheat-guard');
const { getSafetyMetadata } = require('./safety-metadata');
const { parseLastJsonPayload, resolveSystemBinary } = require('./engine-utils');
const scanWorker = require('./scan-worker');
const {
  KNOWN_CONFLICTING_APPS,
  discoverChromiumProfiles,
  buildCandidateBrowsers,
  getGeckoCacheDirs
} = require('./cleaner-browsers');

function buildReparseSafeWalkPs({
  rootExpr,
  extRegex = '',
  skipProtected = true,
  skipClause = '',
  pruneEmptyDirs = false,
  clearContentOnFail = false,
  mode = 'delete',
  countVar = '$count',
  freedVar = '$freed',
  lockedVar = '$locked',
  lockedBytesVar = '$lockedBytes',
  samplesVar = '$samples',
  sizeVar = '$size'
}) {
  const safeExtCheck = extRegex ? `if ($item.Name -notmatch '${extRegex}') { continue }` : '';
  const protectedCheck = skipProtected
    ? `if ($item.FullName -match $acProtectedPathPattern -or $item.Name -match $acProtectedPathPattern) { continue }`
    : '';
  const extraSkip = skipClause ? `if (${skipClause}) { continue }` : '';

  if (mode === 'scan') {
    return `
      $rootItem = Get-Item -LiteralPath ${rootExpr} -Force -ErrorAction SilentlyContinue
      if ($rootItem -and -not ($rootItem.Attributes -band [System.IO.FileAttributes]::ReparsePoint)) {
        $stack = New-Object System.Collections.Generic.Stack[string]
        $stack.Push($rootItem.FullName)
        while ($stack.Count -gt 0) {
          $curDir = $stack.Pop()
          foreach ($item in (Get-ChildItem -LiteralPath $curDir -Force -ErrorAction SilentlyContinue)) {
            if ($item.Attributes -band [System.IO.FileAttributes]::ReparsePoint) { continue }
            if ($item.PSIsContainer) {
              $stack.Push($item.FullName)
            } else {
              ${safeExtCheck}
              ${sizeVar} += [int64]$item.Length
              ${countVar}++
            }
          }
        }
      }
    `;
  }

  const clearFallback = `
                  ${lockedVar}++
                  ${lockedBytesVar} += $len
                  if (${samplesVar}.Count -lt 4) { ${samplesVar} += $fileName }
      `;

  const pruneBlock = pruneEmptyDirs
    ? `
        for ($di = $dirsToPrune.Count - 1; $di -ge 0; $di--) {
          try {
            $dPath = $dirsToPrune[$di]
            $dItem = Get-Item -LiteralPath $dPath -Force -ErrorAction SilentlyContinue
            if ($dItem -and -not ($dItem.Attributes -band [System.IO.FileAttributes]::ReparsePoint)) {
              $left = Get-ChildItem -LiteralPath $dPath -Force -ErrorAction SilentlyContinue | Select-Object -First 1
              if (-not $left) {
                Remove-Item -LiteralPath $dPath -Force -ErrorAction Stop
              }
            }
          } catch {}
        }
      `
    : '';

  return `
      $rootItem = Get-Item -LiteralPath ${rootExpr} -Force -ErrorAction SilentlyContinue
      if ($rootItem -and -not ($rootItem.Attributes -band [System.IO.FileAttributes]::ReparsePoint)) {
        $stack = New-Object System.Collections.Generic.Stack[string]
        $dirsToPrune = New-Object System.Collections.Generic.List[string]
        $stack.Push($rootItem.FullName)
        while ($stack.Count -gt 0) {
          $curDir = $stack.Pop()
          foreach ($item in (Get-ChildItem -LiteralPath $curDir -Force -ErrorAction SilentlyContinue)) {
            if ($item.Attributes -band [System.IO.FileAttributes]::ReparsePoint) { continue }
            ${protectedCheck}
            ${extraSkip}
            if ($item.PSIsContainer) {
              $stack.Push($item.FullName)
              ${pruneEmptyDirs ? '$dirsToPrune.Add($item.FullName)' : ''}
            } else {
              ${safeExtCheck}
              $fileFull = $item.FullName
              $fileName = $item.Name
              $len = [int64]$item.Length
              try {
                [System.IO.File]::SetAttributes($fileFull, [System.IO.FileAttributes]::Normal)
                Remove-Item -LiteralPath $fileFull -Force -ErrorAction Stop
                ${countVar}++
                ${freedVar} += $len
              } catch {
                ${clearFallback}
              }
            }
          }
        }
        ${pruneBlock}
      }
  `;
}

function attachSafetyMetadata(target, categoryHint = '') {
  const safety = getSafetyMetadata(target.id, categoryHint || target.category);
  if (!safety) return target;
  const defaultSelected = safety.tier === 'safe_recommended' ? Boolean(safety.defaultSelected) : false;
  return {
    ...target,
    tier: safety.tier,
    defaultSelected,
    enabledDefault: defaultSelected,
    chips: [...safety.chips],
    safety
  };
}

let activeDismProc = null;
let activeCleanController = null;

function beginCleanRunController() {
  const controller = new AbortController();
  activeCleanController = controller;
  return controller;
}

function endCleanRunController(controller) {
  if (activeCleanController === controller) {
    activeCleanController = null;
  }
}

function abortActiveClean() {
  if (activeCleanController && !activeCleanController.signal.aborted) {
    try { activeCleanController.abort(); } catch {}
  }
  if (activeDismProc && activeDismProc.pid) {
    try {
      execFile(resolveSystemBinary('taskkill.exe'), ['/T', '/F', '/PID', String(activeDismProc.pid)], { windowsHide: true, timeout: 5000 }, () => {});
    } catch {}
    try { activeDismProc.kill(); } catch {}
    activeDismProc = null;
  }
  return { aborted: true };
}

function safeUnlinkWithChmod(filePath) {
  try {
    fs.chmodSync(filePath, 0o666);
  } catch {}
  fs.unlinkSync(filePath);
}

/**
 * Detects currently running conflicting applications.
 */
async function getRunningConflictingApps() {
  const script = `
    $ErrorActionPreference = 'SilentlyContinue'
    $names = @('msedge', 'brave', 'chrome', 'firefox', 'vivaldi', 'Arc', 'zen', 'librewolf', 'opera', 'discord', 'spotify', 'slack', 'ms-teams', 'teams', 'code')
    $found = Get-Process -Name $names -ErrorAction SilentlyContinue | Group-Object -Property ProcessName
    $results = @()
    foreach ($g in $found) {
      $results += [PSCustomObject]@{
        Name = $g.Name
        Count = $g.Count
      }
    }
    $results | ConvertTo-Json
  `;

  const res = await runPowerShell(script);
  if (!res.stdout) return [];

  try {
    const raw = parseLastJsonPayload(res.stdout, null);
    if (!raw) return [];
    const items = (Array.isArray(raw) ? raw : [raw]).filter(
      item => item && typeof item.Name === 'string' && item.Name.trim() && !isProtectedProcessName(item.Name)
    );
    return items.map(item => {
      const match = KNOWN_CONFLICTING_APPS.find(k =>
        k.processName.toLowerCase().startsWith(item.Name.toLowerCase()) ||
        item.Name.toLowerCase().startsWith(k.id)
      );
      return {
        id: match ? match.id : item.Name.toLowerCase(),
        name: match ? match.name : item.Name,
        processName: item.Name.endsWith('.exe') ? item.Name : `${item.Name}.exe`,
        category: match ? match.category : 'app',
        count: item.Count || 1,
        processCount: item.Count || 1
      };
    });
  } catch {
    return [];
  }
}

/**
 * Closes selected conflicting applications safely so files can be cleaned completely.
 */
async function closeConflictingApps(processNames = []) {
  if (!Array.isArray(processNames) || processNames.length === 0) return { success: true, closed: [] };

  const valid = processNames
    .filter(p => typeof p === 'string')
    .map(p => ({ orig: p, base: p.replace(/\.exe$/i, '').trim() }))
    .filter(x => /^[a-zA-Z0-9._\-\s]{1,100}$/.test(x.base) && /[a-zA-Z]/.test(x.base));
  if (valid.length === 0) return { success: true, closed: [] };

  const blocked = valid.filter(x => isProtectedProcessName(x.base));
  const allowed = valid.filter(x => !isProtectedProcessName(x.base));
  if (allowed.length === 0) {
    return {
      success: false,
      closed: [],
      blocked: blocked.map(x => x.orig),
      error: 'Refused: Protected OS core, security, anti-cheat, or game launcher process cannot be terminated.'
    };
  }

  const psList = allowed.map(x => `'${escapePsSingle(x.base)}'`).join(', ');
  try {
    await runPowerShell(`Stop-Process -Name @(${psList}) -Force -ErrorAction SilentlyContinue`);
  } catch {}

  await new Promise(r => setTimeout(r, 700));
  return {
    success: true,
    closed: allowed.map(x => x.orig),
    ...(blocked.length > 0 ? { blocked: blocked.map(x => x.orig) } : {})
  };
}

async function runPool(items, concurrency, worker, shouldAbort) {
  if (!Array.isArray(items) || items.length === 0) return;
  let idx = 0;
  const count = Math.min(concurrency, items.length);
  await Promise.all(Array.from({ length: count }, async () => {
    while (idx < items.length) {
      if (typeof shouldAbort === 'function' && shouldAbort()) return;
      const cur = items[idx++];
      await worker(cur);
    }
  }));
}

/**
 * Calculates size of a folder or file asynchronously without traversing NTFS junctions/symlinks
 * or blocking Electron's Main Process event loop. Supports AbortSignal & progress callbacks.
 */
async function getDirSizeAsync(dirPath, depth = 0, options = {}) {
  const isAborted = () => Boolean(options.signal?.aborted);
  if (depth > 25 || !dirPath || isAborted()) return { size: 0, count: 0, aborted: isAborted() };

  if (depth === 0 && !options._inWorker && options.useWorker !== false) {
    try {
      return await scanWorker.runWorkerTask(
        'dirSize',
        { dirPath, maxDepth: 25 },
        { signal: options.signal, onProgress: options.onProgress }
      );
    } catch {
      // Fall through to inline execution below
    }
  }

  let totalSize = 0;
  let fileCount = 0;

  const progress = options._progress || (typeof options.onProgress === 'function'
    ? { cb: options.onProgress, scanned: 0, bytes: 0, lastEmit: 0 }
    : null);
  const nextOpts = progress && !options._progress ? { ...options, _progress: progress } : options;

  try {
    const stat = await fs.promises.lstat(dirPath);
    if (stat.isSymbolicLink()) return { size: 0, count: 0, aborted: false };
    if (!stat.isDirectory()) {
      return { size: stat.size, count: 1, aborted: false };
    }

    const entries = await fs.promises.readdir(dirPath, { withFileTypes: true });
    const dirConcurrency = depth === 0 ? 6 : depth === 1 ? 3 : 1;
    await runPool(entries, dirConcurrency, async (ent) => {
      if (isAborted()) return;
      const fullPath = path.join(dirPath, ent.name);
      try {
        if (ent.isSymbolicLink()) return;
        if (ent.isDirectory()) {
          const sub = await getDirSizeAsync(fullPath, depth + 1, nextOpts);
          totalSize += sub.size;
          fileCount += sub.count;
        } else {
          const fileStat = await fs.promises.lstat(fullPath);
          if (fileStat.isSymbolicLink()) return;
          if (fileStat.isDirectory()) {
            const sub = await getDirSizeAsync(fullPath, depth + 1, nextOpts);
            totalSize += sub.size;
            fileCount += sub.count;
          } else {
            totalSize += fileStat.size;
            fileCount++;
            if (progress) {
              progress.scanned += 1;
              progress.bytes += fileStat.size;
              const now = Date.now();
              if (now - progress.lastEmit >= 120) {
                progress.lastEmit = now;
                try { progress.cb({ phase: 'analyze', scannedFiles: progress.scanned, bytesFound: progress.bytes, currentPath: dirPath }); } catch {}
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

/**
 * Safely removes contents of a directory asynchronously without deleting the root directory itself.
 * Skips NTFS junctions/symlinks, protected anti-cheat/game paths, supports mid-walk AbortSignal cancellation & progress streaming.
 */
async function cleanDirectoryContentsAsync(dirPath, depth = 0, options = {}) {
  let freedSize = 0;
  let deletedCount = 0;
  let lockedCount = 0;
  let lockedSize = 0;
  const sampleLocked = [];
  const isAborted = () => Boolean(options.signal?.aborted || (options.honorGlobalAbort !== false && activeCleanController?.signal?.aborted));
  if (depth > 25 || !dirPath || isProtectedPath(dirPath) || isAborted()) {
    return { freedSize: 0, deletedCount: 0, lockedCount: 0, lockedSize: 0, sampleLocked, aborted: isAborted() };
  }

  const progress = options._progress || (typeof options.onProgress === 'function'
    ? { cb: options.onProgress, deleted: 0, freed: 0, lastEmit: 0 }
    : null);
  const nextOpts = progress && !options._progress ? { ...options, _progress: progress } : options;

  try {
    const rootStat = await fs.promises.lstat(dirPath);
    if (rootStat.isSymbolicLink() || !rootStat.isDirectory()) {
      return { freedSize: 0, deletedCount: 0, lockedCount: 0, lockedSize: 0, sampleLocked, aborted: false };
    }

    const entries = await fs.promises.readdir(dirPath, { withFileTypes: true });
    const cleanConcurrency = depth === 0 ? 8 : depth === 1 ? 4 : 1;
    await runPool(entries, cleanConcurrency, async (ent) => {
      if (isAborted()) return;
      const file = ent.name;
      if (depth === 0 && options.skipSelfTemp && file === 'pccleaner_scripts') return;
      const fullPath = path.join(dirPath, file);
      if (isProtectedPath(file) || isProtectedPath(fullPath)) return;
      try {
        if (ent.isSymbolicLink()) return;
        const stat = await fs.promises.lstat(fullPath);
        if (stat.isSymbolicLink()) return;
        if (stat.isDirectory()) {
          const sub = await cleanDirectoryContentsAsync(fullPath, depth + 1, nextOpts);
          freedSize += sub.freedSize;
          deletedCount += sub.deletedCount;
          lockedCount += sub.lockedCount;
          lockedSize += sub.lockedSize;
          for (const s of sub.sampleLocked) {
            if (sampleLocked.length < 4 && !sampleLocked.includes(s)) sampleLocked.push(s);
          }
          if (!isAborted()) {
            try {
              await fs.promises.rmdir(fullPath);
            } catch {
              if (sub.lockedCount === 0) lockedCount++;
            }
          }
        } else {
          const fileSize = stat.size;
          try {
            await fs.promises.chmod(fullPath, 0o666).catch(() => {});
            await fs.promises.unlink(fullPath);
            freedSize += fileSize;
            deletedCount++;
            if (progress) {
              progress.deleted += 1;
              progress.freed += fileSize;
              const now = Date.now();
              if (now - progress.lastEmit >= 120) {
                progress.lastEmit = now;
                try { progress.cb({ phase: 'clean', deletedCount: progress.deleted, freedSize: progress.freed, currentPath: dirPath }); } catch {}
              }
            }
          } catch {
            lockedCount++;
            lockedSize += fileSize;
            if (sampleLocked.length < 4) sampleLocked.push(file);
          }
        }
      } catch {
        lockedCount++;
        if (sampleLocked.length < 4) sampleLocked.push(file);
      }
    }, isAborted);
  } catch {}

  return { freedSize, deletedCount, lockedCount, lockedSize, sampleLocked, aborted: isAborted() };
}

/**
 * Definition of General Cleaning Targets
 */
function getGeneralTargets() {
  const localAppData = process.env.LOCALAPPDATA || '';
  const appData = process.env.APPDATA || '';
  const winDir = process.env.WINDIR || 'C:\\Windows';

  const targets = [
    {
      id: 'user_temp',
      category: 'general',
      name: 'User Temporary Files',
      description: 'Temporary files created by user applications (%TEMP%). Active files in use by running apps are protected.',
      path: path.join(localAppData, 'Temp'),
      type: 'directory',
      enabledDefault: true
    },
    {
      id: 'windows_temp',
      category: 'general',
      name: 'Windows System Temp',
      description: 'OS temporary files generated by system background tasks (C:\\Windows\\Temp).',
      path: path.join(winDir, 'Temp'),
      type: 'directory',
      requiresAdmin: true,
      enabledDefault: true
    },
    {
      id: 'recycle_bin',
      category: 'general',
      name: 'Recycle Bin',
      description: 'Permanently empties deleted files stored in the Windows Recycle Bin (irreversible).',
      type: 'special_recycle_bin',
      enabledDefault: false
    },
    {
      id: 'thumbnails',
      category: 'general',
      name: 'Thumbnail Cache',
      description: 'Image and folder preview database files (thumbcache_*.db).',
      path: path.join(localAppData, 'Microsoft', 'Windows', 'Explorer'),
      pattern: /^thumbcache_.*\.db$/i,
      type: 'pattern_directory',
      enabledDefault: false
    },
    {
      id: 'recent_items',
      category: 'general',
      name: 'Recent Documents & JumpLists',
      description: 'Recently accessed file shortcuts and taskbar JumpList history.',
      path: path.join(appData, 'Microsoft', 'Windows', 'Recent'),
      type: 'directory',
      enabledDefault: false
    },
    {
      id: 'crash_dumps',
      category: 'general',
      name: 'Crash Dumps & Minidumps',
      description: 'Application crash reports and Windows BSOD minidumps (needed if debugging crashes).',
      paths: [
        path.join(winDir, 'Minidump'),
        path.join(localAppData, 'CrashDumps'),
        path.join(winDir, 'MEMORY.DMP')
      ],
      type: 'multi_path',
      requiresAdmin: true,
      enabledDefault: false
    },
    {
      id: 'windows_logs',
      category: 'general',
      name: 'Windows Log Files',
      description: 'System log files accumulated in C:\\Windows\\Logs.',
      path: path.join(winDir, 'Logs'),
      type: 'special_windows_logs',
      requiresAdmin: true,
      enabledDefault: true
    },
    {
      id: 'error_reporting',
      category: 'general',
      name: 'Windows Error Reporting (WER)',
      description: 'Queued crash diagnostic telemetry and WER reports.',
      paths: [
        path.join(localAppData, 'Microsoft', 'Windows', 'WER'),
        path.join(process.env.PROGRAMDATA || 'C:\\ProgramData', 'Microsoft', 'Windows', 'WER')
      ],
      type: 'multi_path',
      enabledDefault: true
    },
    {
      id: 'clipboard',
      category: 'general',
      name: 'Windows Clipboard',
      description: 'Clears text, images, and binary clips from memory clipboard.',
      type: 'special_clipboard',
      enabledDefault: false
    },
    {
      id: 'webview2_cache',
      category: 'general',
      name: 'Microsoft Edge WebView2 App Caches',
      description: 'Embedded WebView2 disk/GPU/code caches used by Microsoft apps, widgets, and utilities.',
      paths: [
        path.join(localAppData, 'Microsoft', 'EdgeWebView', 'User Data', 'Default', 'Cache'),
        path.join(localAppData, 'Microsoft', 'EdgeWebView', 'User Data', 'Default', 'Code Cache'),
        path.join(localAppData, 'Microsoft', 'EdgeWebView', 'User Data', 'Default', 'GPUCache')
      ],
      type: 'multi_path',
      enabledDefault: true
    },
    {
      id: 'directx_shader_cache',
      category: 'general',
      name: 'DirectX Shader Cache (D3DSCache)',
      description: 'Compiled Direct3D shader caches (%LOCALAPPDATA%\\D3DSCache); regenerated cleanly by apps & games.',
      path: path.join(localAppData, 'D3DSCache'),
      type: 'directory',
      enabledDefault: false
    },
    {
      id: 'gpu_driver_packages',
      category: 'general',
      name: 'Unpacked GPU Driver Installers (NVIDIA / AMD)',
      description: 'Old unpacked setup folders (C:\\NVIDIA, C:\\AMD, NVIDIA Downloader) left behind after driver installs.',
      paths: [
        'C:\\NVIDIA',
        'C:\\AMD',
        path.join(process.env.PROGRAMDATA || 'C:\\ProgramData', 'NVIDIA Corporation', 'Downloader')
      ],
      type: 'multi_path',
      requiresAdmin: true,
      enabledDefault: false
    },
    {
      id: 'wininet_cache',
      category: 'general',
      name: 'Windows INetCache (Legacy & Office Web Cache)',
      description: 'Windows legacy WinINet HTTP cache files in %LOCALAPPDATA%\\Microsoft\\Windows\\INetCache.',
      path: path.join(localAppData, 'Microsoft', 'Windows', 'INetCache'),
      type: 'directory',
      enabledDefault: false
    }
  ];

  return targets.map(t => attachSafetyMetadata(t, 'general'));
}

/**
 * Definition of System-Only Windows Targets
 */
function getSystemTargets() {
  const winDir = process.env.WINDIR || 'C:\\Windows';
  const progData = process.env.PROGRAMDATA || 'C:\\ProgramData';

  const targets = [
    {
      id: 'software_distribution',
      category: 'system',
      name: 'Windows Update Cache',
      description: 'Downloaded Windows updates installation files (SoftwareDistribution\\Download). Automatically paused if Windows Update is active.',
      path: path.join(winDir, 'SoftwareDistribution', 'Download'),
      type: 'directory',
      requiresAdmin: true,
      enabledDefault: true
    },
    {
      id: 'delivery_optimization',
      category: 'system',
      name: 'Delivery Optimization Cache',
      description: 'P2P cached update parts used by Windows Update sharing.',
      path: path.join(winDir, 'SoftwareDistribution', 'DeliveryOptimization'),
      type: 'directory',
      requiresAdmin: true,
      enabledDefault: true
    },
    {
      id: 'dns_resolver_cache',
      category: 'system',
      name: 'DNS Resolver Cache',
      description: 'Flushes stale Windows DNS lookup cache (ipconfig /flushdns).',
      type: 'special_dns_cache',
      enabledDefault: false
    },
    {
      id: 'windows_panther_logs',
      category: 'system',
      name: 'Windows Setup & Panther Upgrade Logs',
      description: 'Historical *.log and *.etl setup logs in C:\\Windows\\Panther (preserves unattend configs).',
      path: path.join(winDir, 'Panther'),
      type: 'special_panther_logs',
      requiresAdmin: true,
      enabledDefault: false
    },
    {
      id: 'prefetch',
      category: 'system',
      name: 'Windows Prefetch',
      description: 'Cached application launch traces (*.pf files). Windows automatically manages Prefetch on SSDs — clearing gives minimal space savings.',
      path: path.join(winDir, 'Prefetch'),
      type: 'special_prefetch',
      requiresAdmin: true,
      enabledDefault: false
    },
    {
      id: 'defender_scans',
      category: 'system',
      name: 'Windows Defender Scan History',
      description: 'Antivirus scan logs and detection caches.',
      path: path.join(progData, 'Microsoft', 'Windows Defender', 'Scans', 'History'),
      type: 'special_defender',
      requiresAdmin: true,
      enabledDefault: false
    },
    {
      id: 'event_logs',
      category: 'system',
      name: 'Windows Event Logs',
      description: 'Clears Application, System, and Security event logs permanently (erases crash and troubleshooting history).',
      type: 'special_event_logs',
      requiresAdmin: true,
      enabledDefault: false
    },
    {
      id: 'dism_cleanup',
      category: 'system',
      name: 'DISM Component Store (WinSxS)',
      description: 'Runs /StartComponentCleanup to prune superseded Windows backups safely without removing update uninstallability.',
      type: 'special_dism',
      requiresAdmin: true,
      enabledDefault: false
    },
    {
      id: 'dism_reset_base',
      category: 'system',
      name: 'DISM Component Store Deep Reset (/ResetBase)',
      description: 'Runs /StartComponentCleanup /ResetBase to permanently purge superseded backups. Existing Windows updates can no longer be uninstalled.',
      type: 'special_dism_reset_base',
      requiresAdmin: true,
      enabledDefault: false
    }
  ];

  return targets.map(t => attachSafetyMetadata(t, 'system'));
}

/**
 * Definition of Browser Targets - AUTO-DETECTS INSTALLED BROWSERS ONLY!
 */
function getBrowserTargets(env = process.env) {
  const candidateBrowsers = buildCandidateBrowsers(env);

  const installedBrowsers = candidateBrowsers.filter(b => {
    const hasExe = b.executables.some(exe => fs.existsSync(exe));
    const hasProfile = b.isFirefox
      ? (fs.existsSync(b.profilesDir) || (b.localProfilesDir && fs.existsSync(b.localProfilesDir)))
      : b.profiles.some(p => fs.existsSync(p));
    return hasExe || hasProfile;
  });

  const targets = [];

  for (const b of installedBrowsers) {
    targets.push({
      id: `${b.id}_cache`,
      category: 'browser',
      name: `${b.name} - Cache`,
      description: `Temporary web page caches and image buffers from ${b.name}.`,
      browserMeta: b,
      itemType: 'cache',
      enabledDefault: true
    });

    targets.push({
      id: `${b.id}_history`,
      category: 'browser',
      name: `${b.name} - Browsing History`,
      description: `Visited URLs and search queries stored by ${b.name}.`,
      browserMeta: b,
      itemType: 'history',
      enabledDefault: false
    });

    targets.push({
      id: `${b.id}_cookies`,
      category: 'browser',
      name: `${b.name} - Cookies & Sessions`,
      description: `Web cookies and saved website session tokens from ${b.name}.`,
      browserMeta: b,
      itemType: 'cookies',
      enabledDefault: false
    });
  }

  return targets.map(t => attachSafetyMetadata(t, 'browser'));
}

/**
 * Checks if a specific process is running using lightweight tasklist.exe.
 */
async function isProcessRunning(processName) {
  if (!processName || typeof processName !== 'string') return false;
  const cleanName = path.basename(processName).trim();
  const exeName = cleanName.toLowerCase().endsWith('.exe') ? cleanName : `${cleanName}.exe`;
  if (!/^[a-zA-Z0-9._\-\s]{1,100}$/.test(exeName)) return false;

  return new Promise((resolve) => {
    execFile(resolveSystemBinary('tasklist.exe'), ['/FI', `IMAGENAME eq ${exeName}`, '/FO', 'CSV', '/NH'], { windowsHide: true, timeout: 4000 }, (err, stdout) => {
      if (err || !stdout) return resolve(false);
      resolve(stdout.toLowerCase().includes(`"${exeName.toLowerCase()}"`));
    });
  });
}

/**
 * Scans an individual target dynamically and returns real sizes and file counts.
 */
async function analyzeTarget(target, options = {}) {
  if (!target || typeof target !== 'object') {
    return { size: 0, count: 0, exists: false, sizeFormatted: '0 B' };
  }
  const runPs = typeof options.runPowerShellFn === 'function' ? options.runPowerShellFn : runPowerShell;
  let size = 0;
  let count = 0;
  let exists = false;
  const extraFields = {};

  try {
    if (target.type === 'directory') {
      if (fs.existsSync(target.path)) {
        exists = true;
        const res = await getDirSizeAsync(target.path);
        size = res.size;
        count = res.count;
      }
    } else if (target.type === 'pattern_directory') {
      if (target.path && fs.existsSync(target.path) && target.pattern instanceof RegExp) {
        exists = true;
        const files = await fs.promises.readdir(target.path);
        for (const f of files) {
          if (target.pattern.test(f)) {
            const p = path.join(target.path, f);
            try {
              const s = await fs.promises.stat(p);
              size += s.size;
              count++;
            } catch {}
          }
        }
      }
    } else if (target.type === 'multi_path') {
      const paths = Array.isArray(target.paths) ? target.paths : [];
      await Promise.all(paths.map(async (p) => {
        if (p && fs.existsSync(p)) {
          exists = true;
          const res = await getDirSizeAsync(p);
          size += res.size;
          count += res.count;
        }
      }));
    } else if (target.type === 'special_recycle_bin') {
      const script = `
        $shell = New-Object -ComObject Shell.Application
        $rb = $shell.Namespace(0xa)
        $size = 0
        $count = $rb.Items().Count
        foreach ($item in $rb.Items()) {
          $size += $item.Size
        }
        [PSCustomObject]@{ Size = $size; Count = $count } | ConvertTo-Json
      `;
      const res = await runPs(script);
      if (res.stdout) {
        const parsed = parseLastJsonPayload(res.stdout, null);
        if (parsed && typeof parsed === 'object') {
          size = parsed.Size || 0;
          count = parsed.Count || 0;
          exists = count > 0;
        }
      }
    } else if (target.type === 'special_windows_logs') {
      const logsDir = target.path || path.join(process.env.SystemRoot || 'C:\\Windows', 'Logs');
      if (typeof options.runPowerShellFn === 'function') {
        const script = `
          $size = [int64]0; $count = 0
          ${buildReparseSafeWalkPs({ rootExpr: '"$env:SystemRoot\\Logs"', skipProtected: false, mode: 'scan', sizeVar: '$size', countVar: '$count' })}
          [PSCustomObject]@{ Size = $size; Count = $count } | ConvertTo-Json
        `;
        const res = await runPs(script);
        if (res.stdout) {
          const p = parseLastJsonPayload(res.stdout, null);
          if (p && typeof p === 'object') {
            size = p.Size || 0;
            count = p.Count || 0;
            exists = count > 0;
          }
        }
      } else if (logsDir && fs.existsSync(logsDir)) {
        const res = await getDirSizeAsync(logsDir);
        size = res.size;
        count = res.count;
        exists = count > 0;
      }
    } else if (target.type === 'special_prefetch') {
      const prefetchDir = target.path || path.join(process.env.SystemRoot || 'C:\\Windows', 'Prefetch');
      if (typeof options.runPowerShellFn === 'function') {
        const script = `
          $size = [int64]0; $count = 0
          $pfRoot = Get-Item -LiteralPath "$env:SystemRoot\\Prefetch" -Force -ErrorAction SilentlyContinue
          if ($pfRoot -and -not ($pfRoot.Attributes -band [System.IO.FileAttributes]::ReparsePoint)) {
            foreach ($item in (Get-ChildItem -LiteralPath $pfRoot.FullName -Force -ErrorAction SilentlyContinue)) {
              if ($item.Attributes -band [System.IO.FileAttributes]::ReparsePoint) { continue }
              if (-not $item.PSIsContainer -and $item.Name -match '\\.pf$') {
                $size += [int64]$item.Length
                $count++
              }
            }
          }
          [PSCustomObject]@{ Size = $size; Count = $count } | ConvertTo-Json
        `;
        const res = await runPs(script);
        if (res.stdout) {
          const p = parseLastJsonPayload(res.stdout, null);
          if (p && typeof p === 'object') {
            size = p.Size || 0;
            count = p.Count || 0;
            exists = count > 0;
          }
        }
      } else if (prefetchDir && fs.existsSync(prefetchDir)) {
        try {
          const entries = await fs.promises.readdir(prefetchDir);
          for (const f of entries) {
            if (!/\.pf$/i.test(f)) continue;
            try {
              const s = await fs.promises.lstat(path.join(prefetchDir, f));
              if (!s.isSymbolicLink() && s.isFile()) {
                size += s.size;
                count += 1;
              }
            } catch {}
          }
          exists = count > 0;
        } catch {}
      }
    } else if (target.type === 'special_event_logs') {
      // Check actual event log records rather than empty .evtx shell file size
      const script = `
        $ErrorActionPreference = 'SilentlyContinue'
        $app = (Get-WinEvent -ListLog Application -ErrorAction SilentlyContinue).RecordCount
        $sys = (Get-WinEvent -ListLog System -ErrorAction SilentlyContinue).RecordCount
        $sec = (Get-WinEvent -ListLog Security -ErrorAction SilentlyContinue).RecordCount
        $tot = 0
        if ($app) { $tot += $app }
        if ($sys) { $tot += $sys }
        if ($sec) { $tot += $sec }
        $s = if ($tot -gt 0) { $tot * 512 } else { 0 }
        [PSCustomObject]@{ Size = $s; Count = $tot } | ConvertTo-Json
      `;
      const res = await runPs(script);
      if (res.stdout) {
        const p = parseLastJsonPayload(res.stdout, null);
        if (p && typeof p === 'object') {
          size = p.Size || 0;
          count = p.Count || 0;
          exists = count > 0;
        }
      }
    } else if (target.type === 'special_defender') {
      const p = target.path || path.join(process.env.PROGRAMDATA || 'C:\\ProgramData', 'Microsoft', 'Windows Defender', 'Scans', 'History');
      if (fs.existsSync(p)) {
        const res = await getDirSizeAsync(p);
        size = res.size;
        count = res.count;
        exists = count > 0;
      }
    } else if (target.type === 'special_dism' || target.type === 'special_dism_reset_base') {
      const dism = await analyzeDismComponentStore(options);
      size = dism.estimatedReclaimableBytes || 0;
      count = dism.reclaimablePackages || 0;
      exists = size > 0;
      extraFields.dismBreakdown = dism;
    } else if (target.type === 'special_panther_logs') {
      const pantherDir = target.path || path.join(process.env.SystemRoot || 'C:\\Windows', 'Panther');
      if (typeof options.runPowerShellFn === 'function') {
        const script = `
          $size = [int64]0; $count = 0
          ${buildReparseSafeWalkPs({ rootExpr: '"$env:SystemRoot\\Panther"', extRegex: '\\.(log|etl)$', skipProtected: false, mode: 'scan', sizeVar: '$size', countVar: '$count' })}
          [PSCustomObject]@{ Size = $size; Count = $count } | ConvertTo-Json
        `;
        const res = await runPs(script);
        if (res.stdout) {
          const p = parseLastJsonPayload(res.stdout, null);
          if (p && typeof p === 'object') {
            size = p.Size || 0;
            count = p.Count || 0;
            exists = count > 0;
          }
        }
      } else if (pantherDir && fs.existsSync(pantherDir)) {
        const scanPanther = async (dir, depth = 0) => {
          if (depth > 8) return;
          let ents = [];
          try { ents = await fs.promises.readdir(dir, { withFileTypes: true }); } catch { return; }
          for (const ent of ents) {
            if (ent.isSymbolicLink()) continue;
            const full = path.join(dir, ent.name);
            if (ent.isDirectory()) {
              await scanPanther(full, depth + 1);
            } else if (/\.(log|etl)$/i.test(ent.name)) {
              try {
                const st = await fs.promises.lstat(full);
                if (!st.isSymbolicLink() && st.isFile()) {
                  size += st.size;
                  count += 1;
                }
              } catch {}
            }
          }
        };
        await scanPanther(pantherDir);
        exists = count > 0;
      }
    } else if (target.type === 'special_dns_cache') {
      const res = await runPs(`
        $c = @(Get-DnsClientCache -ErrorAction SilentlyContinue).Count
        [PSCustomObject]@{ Count = $c; Size = $c * 512 } | ConvertTo-Json
      `);
      const p = res.stdout ? parseLastJsonPayload(res.stdout, null) : null;
      if (p && typeof p === 'object') {
        count = Math.max(1, Number(p.Count) || 0);
        size = Math.max(1024, Number(p.Size) || 0);
        exists = true;
      } else {
        exists = true;
        count = 1;
        size = 1024;
      }
    } else if (target.type === 'special_clipboard') {
      exists = true;
      count = 1;
      size = 1024;
    } else if (target.browserMeta) {
      const b = target.browserMeta;
      if (b.isFirefox) {
        if (target.itemType === 'cache') {
          const cacheDirs = getGeckoCacheDirs(b);
          if (cacheDirs.length > 0 || fs.existsSync(b.profilesDir)) exists = true;
          for (const cPath of cacheDirs) {
            const res = await getDirSizeAsync(cPath, 0, options);
            size += res.size;
            count += res.count;
          }
        } else if (fs.existsSync(b.profilesDir)) {
          exists = true;
          try {
            const entries = fs.readdirSync(b.profilesDir, { withFileTypes: true });
            for (const ent of entries) {
              if (!ent.isDirectory()) continue;
              const profile = path.join(b.profilesDir, ent.name);
              if (target.itemType === 'history') {
                const hFile = path.join(profile, 'places.sqlite');
                if (fs.existsSync(hFile)) {
                  size += (await fs.promises.stat(hFile)).size;
                  count += 1;
                }
              } else if (target.itemType === 'cookies') {
                const cFile = path.join(profile, 'cookies.sqlite');
                if (fs.existsSync(cFile)) {
                  size += (await fs.promises.stat(cFile)).size;
                  count += 1;
                }
              }
            }
          } catch {}
        }
      } else if (b.profiles) {
        for (const p of b.profiles) {
          if (fs.existsSync(p)) {
            exists = true;
            if (target.itemType === 'cache') {
              const cacheParts = await Promise.all(['Cache', 'Code Cache', 'GPUCache'].map(c => getDirSizeAsync(path.join(p, c))));
              for (const res of cacheParts) {
                size += res.size;
                count += res.count;
              }
            } else if (target.itemType === 'history') {
              for (const h of ['History', 'Visited Links']) {
                const full = path.join(p, h);
                if (fs.existsSync(full)) {
                  size += (await fs.promises.stat(full)).size;
                  count++;
                }
              }
            } else if (target.itemType === 'cookies') {
              const cFiles = [
                path.join(p, 'Cookies'),
                path.join(p, 'Network', 'Cookies'),
                path.join(p, 'Current Session'),
                path.join(p, 'Current Tabs')
              ];
              for (const c of cFiles) {
                if (fs.existsSync(c)) {
                  size += (await fs.promises.stat(c)).size;
                  count++;
                }
              }
            }
          }
        }
      }
    }
  } catch (err) {
    console.error('Analyze error for target:', target?.id, err);
  }

  return {
    ...target,
    ...extraFields,
    size,
    count,
    exists,
    sizeFormatted: formatBytes(size)
  };
}

/**
 * Cleans an individual target with elevated force, ownership acquisition, and locked file tracking.
 */
function isProtectedCleanPath(rawPath) {
  if (!rawPath || typeof rawPath !== 'string') return true;
  const norm = path.resolve(rawPath).toLowerCase().replace(/\\+$/, '');
  if (/^[a-z]:$/.test(norm)) return true;
  const winDir = (process.env.WINDIR || process.env.SystemRoot || 'C:\\Windows').toLowerCase().replace(/\\+$/, '');
  const progFiles = (process.env.ProgramFiles || 'C:\\Program Files').toLowerCase().replace(/\\+$/, '');
  const progX86 = (process.env['ProgramFiles(x86)'] || 'C:\\Program Files (x86)').toLowerCase().replace(/\\+$/, '');
  const userProf = (process.env.USERPROFILE || '').toLowerCase().replace(/\\+$/, '');
  const exactBlocked = new Set([
    winDir, `${winDir}\\system32`, `${winDir}\\syswow64`, `${winDir}\\winsxs`,
    progFiles, progX86, 'c:\\users', userProf,
    userProf ? `${userProf}\\desktop` : '', userProf ? `${userProf}\\documents` : ''
  ].filter(Boolean));
  if (exactBlocked.has(norm)) return true;
  if (norm.startsWith(`${winDir}\\system32\\`) || norm.startsWith(`${winDir}\\syswow64\\`) || norm.startsWith(`${winDir}\\winsxs\\`)) return true;
  if (isProtectedPath(rawPath)) return true;
  return false;
}

function parseDismSize(rawValue) {
  const s = String(rawValue || '').trim();
  if (!s) return { bytes: 0, formatted: '0 B' };
  const m = s.match(/([\d.,\s]+)\s*(TB|To|ТБ|GB|Go|ГБ|MB|Mo|МБ|KB|Ko|КБ|Bytes?|Octets?|B)\b/i);
  if (!m) {
    return { bytes: 0, formatted: s };
  }
  let numStr = m[1].replace(/\s+/g, '');
  const hasComma = numStr.includes(',');
  const hasDot = numStr.includes('.');
  if (hasComma && hasDot) {
    // Whichever separator appears last is the decimal mark (handles both US 1,234.56 and EU 1.234,56)
    if (numStr.lastIndexOf(',') > numStr.lastIndexOf('.')) {
      numStr = numStr.replace(/\./g, '').replace(/,/g, '.');
    } else {
      numStr = numStr.replace(/,/g, '');
    }
  } else if (hasComma && !hasDot) {
    const parts = numStr.split(',');
    if (parts.length > 2 || (parts.length === 2 && parts[1].length === 3 && Number(parts[0]) >= 1)) {
      numStr = numStr.replace(/,/g, '');
    } else {
      numStr = numStr.replace(/,/g, '.');
    }
  } else if (hasDot && !hasComma) {
    const parts = numStr.split('.');
    if (parts.length > 2) {
      numStr = numStr.replace(/\./g, '');
    }
  }
  const val = Number(numStr);
  if (!Number.isFinite(val) || val <= 0) {
    return { bytes: 0, formatted: '0 B' };
  }
  const unit = m[2].toUpperCase();
  let mult = 1;
  if (unit.startsWith('K') || unit.startsWith('К')) mult = 1024;
  else if (unit.startsWith('M') || unit.startsWith('М')) mult = 1024 ** 2;
  else if (unit.startsWith('G') || unit.startsWith('Г')) mult = 1024 ** 3;
  else if (unit.startsWith('T') || unit.startsWith('Т')) mult = 1024 ** 4;
  const bytes = Math.round(val * mult);
  return { bytes, formatted: formatBytes(bytes, 2) };
}

function parseDismYesNo(rawVal) {
  const v = String(rawVal || '').trim().toLowerCase();
  if (!v) return null;
  if (/^(yes|ja|oui|sí|si|sim|sì|да|はい|是|예|true|1)$/i.test(v)) return true;
  if (/^(no|nein|non|não|нет|いいえ|否|아니오|false|0)$/i.test(v)) return false;
  return null;
}

/**
 * Locale-resilient parser for `dism.exe /online /Cleanup-Image /AnalyzeComponentStore`.
 * Extracts all 7 Microsoft Component Store metrics + Cleanup Recommended and computes
 * `estimatedReclaimableBytes = backupsAndDisabledFeaturesBytes + cacheAndTempDataBytes`
 * (never counting Explorer-reported size or Shared with Windows hardlinks).
 */
function parseDismAnalyzeOutput(stdout) {
  const cleanText = String(stdout || '').replace(/\x1b\[[0-9;?]*[a-zA-Z]/g, '');
  const lines = cleanText.split(/\r?\n/).map(l => l.trim()).filter(Boolean);

  const pairs = [];
  for (const line of lines) {
    if (/^\[=+\s*\d/.test(line)) continue;
    if (/^(Deployment Image|Version\s*:|Image Version\s*:|The operation completed)/i.test(line)) continue;
    const colonIdx = line.indexOf(':');
    if (colonIdx <= 0) continue;
    const key = line.slice(0, colonIdx).trim();
    const val = line.slice(colonIdx + 1).trim();
    if (/^(Version|Image Version|Abbildversion|Version de l'image|Versión de imagen)$/i.test(key)) continue;
    // Skip section heading line like "Component Store (WinSxS) information:" (no value and no space before colon)
    if (!val && line[colonIdx - 1] !== ' ' && pairs.length === 0) continue;
    pairs.push({ key, val, hasSpaceBeforeColon: line[colonIdx - 1] === ' ' });
  }

  let explorerRaw = null;
  let actualRaw = null;
  let sharedRaw = null;
  let backupsRaw = null;
  let cacheRaw = null;
  let dateRaw = null;
  let packagesRaw = null;
  let recommendedRaw = null;

  for (const p of pairs) {
    const k = p.key.toLowerCase();
    if (/explorer\s+reported\s+size/i.test(k)) explorerRaw = p.val;
    else if (/actual\s+size\s+of\s+component\s+store/i.test(k)) actualRaw = p.val;
    else if (/shared\s+with\s+windows/i.test(k)) sharedRaw = p.val;
    else if (/backups?\s+and\s+disabled\s+features/i.test(k)) backupsRaw = p.val;
    else if (/cache\s+and\s+temporary\s+data/i.test(k)) cacheRaw = p.val;
    else if (/date\s+of\s+last\s+cleanup/i.test(k)) dateRaw = p.val;
    else if (/reclaimable\s+packages/i.test(k)) packagesRaw = p.val;
    else if (/cleanup\s+recommended/i.test(k)) recommendedRaw = p.val;
  }

  // Positional fallback for non-English Windows locales
  const dataPairs = pairs.filter((p, idx) => !(idx === 0 && !p.val && !p.hasSpaceBeforeColon));
  if (explorerRaw === null && actualRaw === null && dataPairs.length >= 7) {
    const firstSizeIdx = dataPairs.findIndex(p => /\d/.test(p.val));
    if (firstSizeIdx >= 0 && dataPairs.length - firstSizeIdx >= 7) {
      explorerRaw = dataPairs[firstSizeIdx].val;
      actualRaw = dataPairs[firstSizeIdx + 1].val;
      sharedRaw = dataPairs[firstSizeIdx + 2].val;
      backupsRaw = dataPairs[firstSizeIdx + 3].val;
      cacheRaw = dataPairs[firstSizeIdx + 4].val;
      dateRaw = dataPairs[firstSizeIdx + 5].val;
      packagesRaw = dataPairs[firstSizeIdx + 6].val;
      recommendedRaw = dataPairs[firstSizeIdx + 7]?.val ?? null;
    }
  }

  const explorer = parseDismSize(explorerRaw);
  const actual = parseDismSize(actualRaw);
  const shared = parseDismSize(sharedRaw);
  const backups = parseDismSize(backupsRaw);
  const cache = parseDismSize(cacheRaw);

  const normalizedDate = dateRaw && !/^(none|n\/a|keine|aucun|ninguno|—|-)$/i.test(dateRaw.trim())
    ? dateRaw.trim()
    : null;

  const pkgNumMatch = String(packagesRaw || '').match(/\d+/);
  const reclaimablePackages = pkgNumMatch ? parseInt(pkgNumMatch[0], 10) : 0;
  const cleanupRecommended = parseDismYesNo(recommendedRaw);
  const estimatedReclaimableBytes = backups.bytes + cache.bytes;

  return {
    explorerReportedSize: explorerRaw !== null ? explorer.formatted : null,
    explorerReportedBytes: explorer.bytes,
    actualSize: actualRaw !== null ? actual.formatted : null,
    actualBytes: actual.bytes,
    sharedWithWindows: sharedRaw !== null ? shared.formatted : null,
    sharedWithWindowsBytes: shared.bytes,
    backupsAndDisabledFeatures: backupsRaw !== null ? backups.formatted : null,
    backupsAndDisabledFeaturesBytes: backups.bytes,
    cacheAndTempData: cacheRaw !== null ? cache.formatted : null,
    cacheAndTempDataBytes: cache.bytes,
    lastCleanupDate: normalizedDate,
    reclaimablePackages,
    cleanupRecommended,
    estimatedReclaimableBytes,
    estimatedReclaimableSize: formatBytes(estimatedReclaimableBytes, 2)
  };
}

const DEFAULT_DISM_TIMEOUT_MS = 300000;

/**
 * Parses DISM stdout/stderr/err into a clear human-readable error without raw "Command failed: dism.exe ..." strings.
 */
function parseDismError(err, stdout = '', stderr = '') {
  const out = String(stdout || '');
  const errOut = String(stderr || '');
  const errMsg = String(err?.message || '');
  const combined = `${out}\n${errOut}\n${errMsg}`;

  if (/\bError:\s*740\b/i.test(combined) || /elevated permissions|requires elevation|run as administrator/i.test(combined)) {
    return {
      requiresAdmin: true,
      code: 740,
      message: 'DISM Error 740: Elevated Administrator privileges are required. Click Elevate Admin and retry.'
    };
  }

  if (
    (err?.killed && (err?.signal === 'SIGTERM' || err?.signal === 'SIGKILL' || /timed?\s*out/i.test(errMsg))) ||
    err?.code === 'ETIMEDOUT' ||
    /ETIMEDOUT|timed?\s*out/i.test(combined)
  ) {
    return {
      requiresAdmin: false,
      timedOut: true,
      code: typeof err?.code === 'number' ? err.code : null,
      message: 'DISM WinSxS servicing timed out after 5 minutes while Windows servicing was busy. Wait a moment and retry.'
    };
  }

  if (/(0x800f081f|0x80070020|0x800f0906|0x800f0831|another servicing|servicing stack|trustedinstaller|pending reboot|restart is required|in use by another process)/i.test(combined)) {
    return {
      requiresAdmin: false,
      code: typeof err?.code === 'number' ? err.code : null,
      message: 'Windows Component Store (CBS/TrustedInstaller) is busy or locked by a pending update. Wait for Windows Update to finish or reboot, then retry.'
    };
  }

  // Extract meaningful DISM error lines from stdout/stderr, stripping Node's "Command failed: dism.exe ..." wrapper
  const lines = `${out}\n${errOut}`
    .split(/\r?\n/)
    .map(l => l.trim())
    .filter(l => l && !/^Deployment Image Servicing/i.test(l) && !/^Version:/i.test(l) && !/^Image Version:/i.test(l) && !/^\[=+\s*[\d.]+%?\s*=*\]$/i.test(l));

  const explicitErrLine = lines.find(l => /^(Error:|0x[0-9a-f]+)/i.test(l)) || lines[lines.length - 1];
  if (explicitErrLine) {
    return {
      requiresAdmin: false,
      code: typeof err?.code === 'number' ? err.code : null,
      message: `DISM WinSxS analysis failed: ${explicitErrLine}`
    };
  }

  const cleanedErrMsg = errMsg.replace(/^Command failed:\s*dism(?:\.exe)?[^\r\n]*/i, '').trim();
  return {
    requiresAdmin: false,
    code: typeof err?.code === 'number' ? err.code : null,
    message: cleanedErrMsg || 'DISM WinSxS analysis failed. Wait for Windows servicing to settle or retry as Administrator.'
  };
}

const DISM_ANALYZE_CACHE_TTL_MS = 45000;
let dismAnalyzeInFlight = null;
let dismAnalyzeCached = { value: null, at: 0 };

/**
 * Analyzes the Windows WinSxS Component Store via `dism.exe /online /Cleanup-Image /AnalyzeComponentStore`.
 * Deduplicates concurrent in-flight runs and briefly caches successful snapshots so scanning both
 * `dism_cleanup` and `dism_reset_base` never spawns competing DISM processes against CBS/TrustedInstaller.
 */
async function analyzeDismComponentStore(options = {}) {
  const isAdmin = typeof options.isAdmin === 'boolean' ? options.isAdmin : await checkIsAdmin();
  if (!isAdmin) {
    return {
      success: false,
      requiresAdmin: true,
      ...parseDismAnalyzeOutput(''),
      error: 'DISM Component Store analysis requires Administrator privileges.'
    };
  }

  const isCustomTestExec = typeof options.execFileFn === 'function';
  const forceRefresh = Boolean(options.forceRefresh);
  const useCache = !isCustomTestExec && !forceRefresh;
  const now = Date.now();
  if (useCache && dismAnalyzeCached.value && (now - dismAnalyzeCached.at) < DISM_ANALYZE_CACHE_TTL_MS) {
    return { ...dismAnalyzeCached.value, cached: true };
  }
  if (!forceRefresh && !isCustomTestExec && dismAnalyzeInFlight) {
    return await dismAnalyzeInFlight;
  }

  const execFileFn = isCustomTestExec ? options.execFileFn : execFile;
  const timeoutMs = Number.isFinite(Number(options.timeoutMs)) && Number(options.timeoutMs) > 0
    ? Number(options.timeoutMs)
    : DEFAULT_DISM_TIMEOUT_MS;

  const runDism = () => new Promise((resolve) => {
    try {
      execFileFn(
        isCustomTestExec ? 'dism.exe' : resolveSystemBinary('dism.exe'),
        ['/online', '/Cleanup-Image', '/AnalyzeComponentStore'],
        {
          windowsHide: true,
          timeout: timeoutMs,
          maxBuffer: 4 * 1024 * 1024
        },
        (err, stdout, stderr) => {
          const parsed = parseDismAnalyzeOutput(stdout);
          const hasData = parsed.actualSize !== null || parsed.explorerReportedSize !== null;
          if (err && !hasData) {
            const parsedErr = parseDismError(err, stdout, stderr);
            return resolve({
              success: false,
              requiresAdmin: parsedErr.requiresAdmin,
              ...parsed,
              error: parsedErr.message
            });
          }
          resolve({
            success: !err || hasData,
            requiresAdmin: false,
            ...parsed,
            error: err && !hasData ? parseDismError(err, stdout, stderr).message : null
          });
        }
      );
    } catch (err) {
      const parsedErr = parseDismError(err, '', '');
      resolve({
        success: false,
        requiresAdmin: parsedErr.requiresAdmin,
        ...parseDismAnalyzeOutput(''),
        error: parsedErr.message
      });
    }
  });

  if (isCustomTestExec) {
    return await runDism();
  }

  const promise = runDism().then((result) => {
    if (result?.success) {
      dismAnalyzeCached = { value: result, at: Date.now() };
    }
    return result;
  }).finally(() => {
    if (dismAnalyzeInFlight === promise) {
      dismAnalyzeInFlight = null;
    }
  });

  if (!forceRefresh) {
    dismAnalyzeInFlight = promise;
  }
  return await promise;
}

function buildWuLockResult(activeServices, activeProcesses, rebootPending) {
  const svcs = Array.isArray(activeServices) ? activeServices.filter(Boolean) : [];
  const procs = Array.isArray(activeProcesses) ? activeProcesses.filter(Boolean) : [];
  const pending = Boolean(rebootPending);
  const locked = procs.length > 0 || svcs.length > 0 || pending;
  const reasons = [];
  if (procs.length > 0) reasons.push(`active Windows Update installer process(es): ${procs.join(', ')}`);
  if (svcs.length > 0) reasons.push(`active Windows Update service(s): ${svcs.join(', ')}`);
  if (pending) reasons.push('pending Windows Update reboot');
  return {
    locked,
    activeServices: svcs,
    activeProcesses: procs,
    rebootPending: pending,
    reason: reasons.join(' and ')
  };
}

async function checkWindowsUpdateLock(options = {}) {
  // Fast native read-only path (zero PowerShell spawn) when no mock runner is injected
  if (typeof options.runPowerShellFn !== 'function' && process.platform === 'win32' && options.useNative !== false) {
    try {
      const telemetryService = require('./telemetry-service');
      if (telemetryService && typeof telemetryService.checkWindowsUpdateLockNative === 'function') {
        const nativeRes = await telemetryService.checkWindowsUpdateLockNative({ timeoutMs: 4000 });
        if (nativeRes && nativeRes.ok) {
          return buildWuLockResult(nativeRes.activeServices, nativeRes.activeProcesses, nativeRes.rebootPending);
        }
      }
    } catch {
      // Fall back gracefully to PowerShell below
    }
  }

  const runPs = typeof options.runPowerShellFn === 'function' ? options.runPowerShellFn : runPowerShell;
  const script = `
    $ErrorActionPreference = 'SilentlyContinue'
    $activeSvcs = @(Get-Service -Name @('wuauserv', 'UsoSvc', 'BITS', 'DoSvc') -ErrorAction SilentlyContinue |
      Where-Object { $_.Status -eq 'Running' } |
      Select-Object -ExpandProperty Name)
    $activeProcs = @(Get-Process -Name @('TiWorker', 'TrustedInstaller', 'MoUsoCoreWorker') -ErrorAction SilentlyContinue |
      Select-Object -ExpandProperty ProcessName -Unique)
    $wuReboot = Test-Path 'HKLM:\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\WindowsUpdate\\Auto Update\\RebootRequired'
    $cbsReboot = Test-Path 'HKLM:\\SYSTEM\\CurrentControlSet\\Control\\Component Based Servicing\\RebootPending'
    [PSCustomObject]@{
      ActiveServices = $activeSvcs
      ActiveProcesses = $activeProcs
      RebootPending = [bool]($wuReboot -or $cbsReboot)
    } | ConvertTo-Json -Compress
  `;
  try {
    const res = await runPs(script, { timeoutMs: 8000 });
    if (res && res.stdout) {
      const parsed = parseLastJsonPayload(res.stdout, null);
      if (parsed && typeof parsed === 'object') {
        const activeServices = Array.isArray(parsed.ActiveServices)
          ? parsed.ActiveServices.filter(Boolean)
          : (parsed.ActiveServices ? [String(parsed.ActiveServices)] : []);
        const activeProcesses = Array.isArray(parsed.ActiveProcesses)
          ? parsed.ActiveProcesses.filter(Boolean)
          : (parsed.ActiveProcesses ? [String(parsed.ActiveProcesses)] : []);
        return buildWuLockResult(activeServices, activeProcesses, Boolean(parsed.RebootPending));
      }
    }
  } catch {}
  return { locked: false, activeServices: [], activeProcesses: [], rebootPending: false, reason: '' };
}

function unlinkBrowserFileSafe(filePath) {
  const st = fs.lstatSync(filePath);
  if (st.isSymbolicLink() || !st.isFile()) return 0;
  const size = st.size;
  safeUnlinkWithChmod(filePath);
  return size;
}

async function runDismCommand(args, timeoutMs = 120000, options = {}) {
  const signal = options.signal || null;
  return await new Promise((resolve) => {
    let finished = false;
    let proc = null;
    const onAbort = () => {
      if (proc && proc.pid) {
        try {
          execFile(resolveSystemBinary('taskkill.exe'), ['/T', '/F', '/PID', String(proc.pid)], { windowsHide: true, timeout: 5000 }, () => {});
        } catch {}
        try { proc.kill(); } catch {}
      }
      finish({ timedOut: false, aborted: true, code: 1 });
    };
    const finish = (payload) => {
      if (finished) return;
      finished = true;
      clearTimeout(timer);
      if (signal) signal.removeEventListener('abort', onAbort);
      if (activeDismProc === proc) activeDismProc = null;
      resolve(payload);
    };
    if (signal?.aborted) {
      return finish({ timedOut: false, aborted: true, code: 1 });
    }
    if (signal) signal.addEventListener('abort', onAbort, { once: true });
    try {
      proc = spawn(resolveSystemBinary('dism.exe'), args, {
        windowsHide: true,
        stdio: 'ignore'
      });
      activeDismProc = proc;
      proc.on('exit', (code) => finish({ timedOut: false, aborted: Boolean(signal?.aborted), code: code ?? 0 }));
      proc.on('error', () => finish({ timedOut: false, aborted: Boolean(signal?.aborted), code: 1 }));
    } catch {
      finish({ timedOut: false, aborted: false, code: 1 });
    }
    const timer = setTimeout(() => {
      if (proc && proc.pid) {
        try {
          execFile(resolveSystemBinary('taskkill.exe'), ['/T', '/F', '/PID', String(proc.pid)], { windowsHide: true, timeout: 5000 }, () => {});
        } catch {}
        try { proc.kill(); } catch {}
      }
      finish({ timedOut: true, aborted: false, code: 1 });
    }, timeoutMs);
  });
}

async function cleanTarget(target, options = {}) {
  const runPs = typeof options.runPowerShellFn === 'function' ? options.runPowerShellFn : runPowerShell;
  const resolveIsAdmin = async () => (typeof options.isAdmin === 'boolean' ? options.isAdmin : await checkIsAdmin());

  if (!target || typeof target !== 'object') {
    return {
      id: '',
      name: 'Unknown Target',
      freedSize: 0,
      freedBytes: 0,
      freedSizeFormatted: '0 B',
      deletedCount: 0,
      lockedCount: 0,
      lockedSize: 0,
      lockedSizeFormatted: '0 B',
      sampleLocked: [],
      status: 'error',
      actionStatus: 'INVALID TARGET',
      message: 'Invalid clean target.'
    };
  }
  const pathsToCheck = [];
  if (typeof target.path === 'string' && target.path.trim()) pathsToCheck.push(target.path);
  if (Array.isArray(target.paths)) {
    for (const tp of target.paths) {
      if (typeof tp === 'string' && tp.trim()) pathsToCheck.push(tp);
    }
  }
  if (pathsToCheck.some(p => isProtectedCleanPath(p))) {
    return {
      id: target.id || '',
      name: target.name || 'Protected Path',
      freedSize: 0,
      freedBytes: 0,
      freedSizeFormatted: '0 B',
      deletedCount: 0,
      lockedCount: 0,
      lockedSize: 0,
      lockedSizeFormatted: '0 B',
      sampleLocked: [],
      status: 'error',
      actionStatus: 'PROTECTED PATH',
      message: 'Blocked cleanup request targeting a protected Windows or user root directory.'
    };
  }
  let freedSize = 0;
  let deletedCount = 0;
  let lockedCount = 0;
  let lockedSize = 0;
  let sampleLocked = [];
  let status = 'success';
  let actionStatus = '';
  let message = '';

  const applyOutcomeClassification = async (emptyMsg) => {
    if (deletedCount > 0 && lockedCount === 0) {
      status = 'success';
      actionStatus = 'CLEANED';
      if (!message) message = `Cleaned ${deletedCount.toLocaleString()} item(s) (${formatBytes(freedSize)}).`;
    } else if (deletedCount > 0 && lockedCount > 0) {
      status = 'partial';
      actionStatus = 'PARTIAL';
      if (!message) {
        message = `Cleaned ${deletedCount.toLocaleString()} item(s) (${formatBytes(freedSize)}). ${lockedCount.toLocaleString()} active item(s) (${formatBytes(lockedSize)}) are locked by running processes.`;
      }
    } else if (deletedCount === 0 && lockedCount > 0) {
      const needsElevation = target.requiresAdmin ? !(await resolveIsAdmin()) : false;
      if (needsElevation) {
        status = 'error';
        actionStatus = 'ADMIN REQUIRED';
        message = `Requires Administrator elevation to clean protected items (${lockedCount.toLocaleString()} item(s), ${formatBytes(lockedSize)}).`;
      } else {
        status = 'locked';
        actionStatus = 'IN USE / LOCKED';
        const sampleHint = sampleLocked.length > 0 ? ` (${sampleLocked.slice(0, 3).join(', ')})` : '';
        message = `0 B removed — ${lockedCount.toLocaleString()} file(s) (${formatBytes(lockedSize)}) are actively held open by running software or Windows services${sampleHint}.`;
      }
    } else {
      status = 'skipped';
      actionStatus = 'ALREADY CLEAN';
      message = emptyMsg || 'Already clean — 0 files found to remove.';
    }
  };

  try {
    if (target.type === 'directory') {
      if (target.id === 'software_distribution' || target.id === 'delivery_optimization') {
        const isAdmin = await resolveIsAdmin();
        if (!isAdmin) {
          return {
            id: target.id,
            name: target.name,
            freedSize: 0,
            freedBytes: 0,
            freedSizeFormatted: '0 B',
            deletedCount: 0,
            lockedCount: 0,
            lockedSize: 0,
            lockedSizeFormatted: '0 B',
            sampleLocked: [],
            status: 'error',
            actionStatus: 'ADMIN REQUIRED',
            message: `Requires Administrator elevation to purge "${target.name}".`
          };
        }

        if (target.id === 'software_distribution') {
          const wuLock = await checkWindowsUpdateLock(options);
          if (wuLock.locked) {
            return {
              id: target.id,
              name: target.name,
              freedSize: 0,
              freedBytes: 0,
              freedSizeFormatted: '0 B',
              deletedCount: 0,
              lockedCount: 0,
              lockedSize: 0,
              lockedSizeFormatted: '0 B',
              sampleLocked: wuLock.activeServices,
              updateLocked: true,
              status: 'locked',
              actionStatus: 'IN USE / LOCKED',
              message: `Skipped SoftwareDistribution\\Download due to ${wuLock.reason}. Finish or reboot Windows Update first.`
            };
          }
        }

        const svcName = target.id === 'software_distribution' ? 'wuauserv' : 'DoSvc';
        const subFolder = target.id === 'software_distribution'
          ? '$env:SystemRoot\\SoftwareDistribution\\Download'
          : '$env:SystemRoot\\SoftwareDistribution\\DeliveryOptimization';
        const script = `
          $ErrorActionPreference = 'SilentlyContinue'
          $acProtectedPathPattern = '${PS_PROTECTED_PATH_PATTERN}'
          $wasRunning = $false
          $count = 0; $freed = [int64]0; $locked = 0; $lockedBytes = [int64]0; $samples = @()
          $targetPath = "${subFolder}"
          try {
            $svc = Get-Service -Name "${svcName}" -ErrorAction SilentlyContinue
            if ($svc -and $svc.Status -eq 'Running') {
              $wasRunning = $true
              Stop-Service -Name "${svcName}" -Force -ErrorAction SilentlyContinue
            }
            ${buildReparseSafeWalkPs({ rootExpr: '$targetPath', skipProtected: true, pruneEmptyDirs: true, mode: 'delete' })}
          } finally {
            if ($wasRunning) {
              Start-Service -Name "${svcName}" -ErrorAction SilentlyContinue
            }
          }
          [PSCustomObject]@{ Count = $count; Freed = $freed; Locked = $locked; LockedSize = $lockedBytes; Samples = $samples } | ConvertTo-Json
        `;
        const psRes = await runPs(script, { timeoutMs: 45000 });
        if (psRes.timedOut) {
          status = 'info';
          actionStatus = 'PARTIAL';
          message = `${target.name} cleanup hit the 45s safety limit cleanly.`;
        } else {
          if (psRes.stdout) {
            const p = parseLastJsonPayload(psRes.stdout, null);
            if (p && typeof p === 'object') {
              deletedCount = p.Count || 0;
              freedSize = p.Freed || 0;
              lockedCount = p.Locked || 0;
              lockedSize = p.LockedSize || 0;
              if (Array.isArray(p.Samples)) sampleLocked = p.Samples;
              else if (typeof p.Samples === 'string' && p.Samples) sampleLocked = [p.Samples];
            }
          }
          await applyOutcomeClassification(`"${target.name}" is already empty (0 B).`);
        }
      } else {
        // 1. Initial pass with async Node fs (safe against NTFS junctions & non-blocking)
        const skipSelfTemp = target.id === 'user_temp';
        const res = await cleanDirectoryContentsAsync(target.path, 0, { skipSelfTemp });
        freedSize = res.freedSize;
        deletedCount = res.deletedCount;
        lockedCount = res.lockedCount;
        lockedSize = res.lockedSize;
        sampleLocked = [...res.sampleLocked];

        // 2. Deep PowerShell force sweep if locked/protected items remain in Temp folders
        if ((target.id === 'user_temp' || target.id === 'windows_temp') && lockedCount > 0) {
          const psRoot = target.id === 'user_temp' ? '$env:LOCALAPPDATA\\Temp' : '$env:SystemRoot\\Temp';
          const skipClause = target.id === 'user_temp' ? '$item.FullName -like "$env:LOCALAPPDATA\\Temp\\pccleaner_scripts*"' : '';
          const script = `
            $ErrorActionPreference = 'SilentlyContinue'
            $root = "${psRoot}"
            $acProtectedPathPattern = '${PS_PROTECTED_PATH_PATTERN}'
            $count = 0; $freed = [int64]0; $rem = 0; $remSize = [int64]0; $samples = @()
            ${buildReparseSafeWalkPs({ rootExpr: '$root', skipProtected: true, skipClause, mode: 'delete', lockedVar: '$rem', lockedBytesVar: '$remSize' })}
            [PSCustomObject]@{ Count = $count; Freed = $freed; Remaining = $rem; RemainingSize = $remSize; Samples = $samples } | ConvertTo-Json
          `;
          const psRes = await runPs(script, { timeoutMs: 30000 });
          if (psRes.stdout) {
            const p = parseLastJsonPayload(psRes.stdout, null);
            if (p && typeof p === 'object') {
              deletedCount += (p.Count || 0);
              freedSize += (p.Freed || 0);
              if (typeof p.Remaining === 'number') lockedCount = p.Remaining;
              if (typeof p.RemainingSize === 'number') lockedSize = p.RemainingSize;
              if (Array.isArray(p.Samples)) sampleLocked = p.Samples;
              else if (typeof p.Samples === 'string' && p.Samples) sampleLocked = [p.Samples];
            }
          }
        }

        await applyOutcomeClassification(`"${target.name}" is already clean (0 B).`);
      }
    } else if (target.type === 'pattern_directory') {
      if (target.path && target.pattern instanceof RegExp) {
        const files = await fs.promises.readdir(target.path).catch(() => []);
        for (const f of files) {
          if (target.pattern.test(f)) {
            const p = path.join(target.path, f);
            try {
              const s = await fs.promises.lstat(p);
              if (s.isSymbolicLink() || s.isDirectory()) continue;
              try {
                await fs.promises.chmod(p, 0o666).catch(() => {});
                await fs.promises.unlink(p);
                freedSize += s.size;
                deletedCount++;
              } catch {
                lockedCount++;
                lockedSize += s.size;
                if (sampleLocked.length < 4) sampleLocked.push(f);
              }
            } catch {}
          }
        }
      }
      await applyOutcomeClassification('No stale thumbnail cache databases found to purge.');
    } else if (target.type === 'multi_path') {
      for (const p of (Array.isArray(target.paths) ? target.paths : [])) {
        if (!p || isProtectedCleanPath(p)) continue;
        let st = null;
        try {
          st = await fs.promises.lstat(p);
        } catch {
          continue;
        }
        if (st.isSymbolicLink()) continue;
        if (st.isFile()) {
          try {
            await fs.promises.chmod(p, 0o666).catch(() => {});
            await fs.promises.unlink(p);
            freedSize += st.size;
            deletedCount++;
          } catch {
            lockedCount++;
            lockedSize += st.size;
            const bn = path.basename(p);
            if (sampleLocked.length < 4 && !sampleLocked.includes(bn)) sampleLocked.push(bn);
          }
          continue;
        }
        if (!st.isDirectory()) continue;
        const res = await cleanDirectoryContentsAsync(p, 0, { signal: options.signal, honorGlobalAbort: options.honorGlobalAbort });
        freedSize += res.freedSize;
        deletedCount += res.deletedCount;
        lockedCount += res.lockedCount;
        lockedSize += res.lockedSize;
        for (const s of res.sampleLocked) {
          if (sampleLocked.length < 4 && !sampleLocked.includes(s)) sampleLocked.push(s);
        }
      }
      const multiEmptyMsg = target.id === 'crash_dumps'
        ? `No crash dumps or diagnostic files present in "${target.name}".`
        : `"${target.name}" is already clean (0 B).`;
      await applyOutcomeClassification(multiEmptyMsg);
    } else if (target.type === 'special_recycle_bin') {
      const script = `
        $ErrorActionPreference = 'SilentlyContinue'
        $shell = New-Object -ComObject Shell.Application
        $rb = $shell.Namespace(0xa)
        $preCount = 0; $preSize = 0
        if ($rb) {
          foreach ($item in $rb.Items()) {
            $preCount++
            $preSize += [int64]$item.Size
          }
        }
        if ($preCount -eq 0) {
          [PSCustomObject]@{ BeforeCount = 0; BeforeSize = 0; AfterCount = 0; AfterSize = 0 } | ConvertTo-Json
        } else {
          Clear-RecycleBin -Force -ErrorAction SilentlyContinue
          $afterCount = 0; $afterSize = 0
          $rb2 = (New-Object -ComObject Shell.Application).Namespace(0xa)
          if ($rb2) {
            foreach ($item in $rb2.Items()) {
              $afterCount++
              $afterSize += [int64]$item.Size
            }
          }
          [PSCustomObject]@{ BeforeCount = $preCount; BeforeSize = $preSize; AfterCount = $afterCount; AfterSize = $afterSize } | ConvertTo-Json
        }
      `;
      const res = await runPs(script, { timeoutMs: 25000 });
      if (res.stdout) {
        const p = parseLastJsonPayload(res.stdout, null);
        if (p && typeof p === 'object') {
          const preCount = p.BeforeCount || 0;
          const preSize = p.BeforeSize || 0;
          const afterCount = p.AfterCount || 0;
          const afterSize = p.AfterSize || 0;
          deletedCount = Math.max(0, preCount - afterCount);
          freedSize = Math.max(0, preSize - afterSize);
          lockedCount = afterCount;
          lockedSize = afterSize;
        }
      }
      await applyOutcomeClassification('Recycle Bin is already empty (0 B).');
    } else if (target.type === 'special_clipboard') {
      const res = await runPs('Set-Clipboard -Value $null', { timeoutMs: 10000 });
      if (res.code === 0) {
        deletedCount = 1;
        status = 'success';
        actionStatus = 'CLEANED';
        message = 'Windows Clipboard memory flushed cleanly.';
      } else {
        status = 'error';
        actionStatus = 'FAILED';
        message = res.stderr || 'Failed to flush clipboard.';
      }
    } else if (target.type === 'special_dns_cache') {
      await new Promise((resolve) => {
        execFile(resolveSystemBinary('ipconfig.exe'), ['/flushdns'], { windowsHide: true, timeout: 10000 }, (err, stdout, stderr) => {
          if (!err) {
            deletedCount = target.count || 1;
            freedSize = target.size || 1024;
            status = 'success';
            actionStatus = 'CLEANED';
            message = 'Windows DNS Resolver cache flushed via ipconfig /flushdns.';
          } else {
            status = 'error';
            actionStatus = 'FAILED';
            message = (stderr || err.message || 'Failed to flush DNS resolver cache.').trim();
          }
          resolve();
        });
      });
    } else if (target.type === 'special_panther_logs') {
      const isAdmin = await resolveIsAdmin();
      if (!isAdmin) {
        status = 'error';
        actionStatus = 'ADMIN REQUIRED';
        message = 'Requires Administrator elevation to clean Windows Setup & Panther logs.';
      } else {
        const script = `
          $ErrorActionPreference = 'SilentlyContinue'
          $pantherDir = "$env:SystemRoot\\Panther"
          $acProtectedPathPattern = '${PS_PROTECTED_PATH_PATTERN}'
          $count = 0; $freed = [int64]0; $locked = 0; $lockedBytes = [int64]0; $samples = @()
          ${buildReparseSafeWalkPs({ rootExpr: '$pantherDir', extRegex: '\\.(log|etl)$', skipProtected: true, mode: 'delete' })}
          [PSCustomObject]@{ Count = $count; Freed = $freed; Locked = $locked; LockedSize = $lockedBytes; Samples = $samples } | ConvertTo-Json
        `;
        const res = await runPs(script, { timeoutMs: 25000 });
        if (res.stdout) {
          const p = parseLastJsonPayload(res.stdout, null);
          if (p && typeof p === 'object') {
            deletedCount = p.Count || 0;
            freedSize = p.Freed || 0;
            lockedCount = p.Locked || 0;
            lockedSize = p.LockedSize || 0;
            if (Array.isArray(p.Samples)) sampleLocked = p.Samples;
            else if (typeof p.Samples === 'string' && p.Samples) sampleLocked = [p.Samples];
          }
        }
        await applyOutcomeClassification('Windows Panther setup logs are already clean (0 B).');
      }
    } else if (target.type === 'special_windows_logs') {
      const isAdmin = await resolveIsAdmin();
      const before = await getDirSizeAsync(target.path);
      if (!isAdmin) {
        lockedCount = before.count;
        lockedSize = before.size;
        status = lockedCount > 0 ? 'error' : 'skipped';
        actionStatus = lockedCount > 0 ? 'ADMIN REQUIRED' : 'ALREADY CLEAN';
        message = lockedCount > 0
          ? `Requires Administrator elevation to purge Windows log files (${lockedCount.toLocaleString()} file(s), ${formatBytes(lockedSize)}).`
          : 'Windows Logs directory is already clean (0 B).';
      } else {
        const script = `
          $ErrorActionPreference = 'SilentlyContinue'
          $logsDir = "$env:SystemRoot\\Logs"
          $acProtectedPathPattern = '${PS_PROTECTED_PATH_PATTERN}'
          $count = 0; $freed = [int64]0; $locked = 0; $lockedBytes = [int64]0; $samples = @()
          ${buildReparseSafeWalkPs({ rootExpr: '$logsDir', skipProtected: true, mode: 'delete' })}
          [PSCustomObject]@{ Count = $count; Freed = $freed; Locked = $locked; LockedSize = $lockedBytes; Samples = $samples } | ConvertTo-Json
        `;
        const res = await runPs(script, { timeoutMs: 25000 });
        if (res.stdout) {
          const p = parseLastJsonPayload(res.stdout, null);
          if (p && typeof p === 'object') {
            deletedCount = p.Count || 0;
            freedSize = p.Freed || 0;
            lockedCount = p.Locked || 0;
            lockedSize = p.LockedSize || 0;
            if (Array.isArray(p.Samples)) sampleLocked = p.Samples;
            else if (typeof p.Samples === 'string' && p.Samples) sampleLocked = [p.Samples];
          }
        }
        await applyOutcomeClassification('Windows Logs directory is already clean (0 B).');
      }
    } else if (target.type === 'special_prefetch') {
      const script = `
        $count = 0; $freed = [int64]0; $locked = 0; $lockedBytes = [int64]0; $samples = @()
        $pDir = "$env:SystemRoot\\Prefetch"
        $pfRoot = Get-Item -LiteralPath $pDir -Force -ErrorAction SilentlyContinue
        if ($pfRoot -and -not ($pfRoot.Attributes -band [System.IO.FileAttributes]::ReparsePoint)) {
          foreach ($item in (Get-ChildItem -LiteralPath $pfRoot.FullName -Force -ErrorAction SilentlyContinue)) {
            if ($item.Attributes -band [System.IO.FileAttributes]::ReparsePoint) { continue }
            if ($item.PSIsContainer -or $item.Name -notmatch '\\.pf$') { continue }
            $fileFull = $item.FullName
            $fileName = $item.Name
            $len = [int64]$item.Length
            try {
              Remove-Item -LiteralPath $fileFull -Force -ErrorAction Stop
              $count++
              $freed += $len
            } catch {
              $locked++
              $lockedBytes += $len
              if ($samples.Count -lt 4) { $samples += $fileName }
            }
          }
        }
        [PSCustomObject]@{ Count = $count; Freed = $freed; Locked = $locked; LockedSize = $lockedBytes; Samples = $samples } | ConvertTo-Json
      `;
      const res = await runPs(script, { timeoutMs: 20000 });
      if (res.stdout) {
        const p = parseLastJsonPayload(res.stdout, null);
        if (p && typeof p === 'object') {
          deletedCount = p.Count || 0;
          freedSize = p.Freed || 0;
          lockedCount = p.Locked || 0;
        }
      }
      if (deletedCount === 0 && lockedCount > 0) {
        status = 'error';
        message = 'Requires Administrator elevation to purge Windows Prefetch files.';
      } else {
        message = lockedCount > 0
          ? `Purged ${deletedCount} prefetch trace files (${formatBytes(freedSize)}). ${lockedCount} protected files skipped.`
          : `Purged ${deletedCount} prefetch trace files (${formatBytes(freedSize)}).`;
      }
    } else if (target.type === 'special_event_logs') {
      const res = await runPs(`
        $cleared = 0; $denied = 0
        foreach ($log in @('Application', 'System', 'Security', 'Setup')) {
          wevtutil cl $log 2>$null | Out-Null
          if ($LASTEXITCODE -eq 0) { $cleared++ } else { $denied++ }
        }
        [PSCustomObject]@{ Cleared = $cleared; Denied = $denied } | ConvertTo-Json
      `, { timeoutMs: 25000 });
      let cleared = 0;
      let denied = 0;
      if (res.stdout) {
        const p = parseLastJsonPayload(res.stdout, null);
        if (p && typeof p === 'object') {
          cleared = p.Cleared || 0;
          denied = p.Denied || 0;
        }
      }
      if (cleared > 0) {
        freedSize = target.size || 0;
        deletedCount = target.count || cleared;
        message = denied > 0
          ? `Cleared ${cleared} Windows event logs (${denied} restricted log channel(s) skipped).`
          : 'Application, System, Security & Setup event logs cleared.';
      } else {
        status = 'error';
        message = 'Requires Administrator elevation to clear Windows Event Logs.';
      }
    } else if (target.type === 'special_defender') {
      const res = await runPs(`
        $p = "$env:ProgramData\\Microsoft\\Windows Defender\\Scans\\History\\Service"
        $count = 0; $freed = [int64]0; $locked = 0; $lockedBytes = [int64]0; $samples = @()
        ${buildReparseSafeWalkPs({ rootExpr: '$p', skipProtected: false, mode: 'delete' })}
        [PSCustomObject]@{ Count = $count; Freed = $freed; Locked = $locked; LockedSize = $lockedBytes; Samples = $samples } | ConvertTo-Json
      `, { timeoutMs: 25000 });
      if (res.stdout) {
        const p = parseLastJsonPayload(res.stdout, null);
        if (p && typeof p === 'object') {
          deletedCount = p.Count || 0;
          freedSize = p.Freed || 0;
          lockedCount = p.Locked || 0;
        }
      }
      message = `Windows Defender scan history processed (${deletedCount} files purged, ${formatBytes(freedSize)}). Active shield files remain protected by Tamper Protection.`;
    } else if (target.type === 'special_dism' || target.type === 'special_dism_reset_base') {
      dismAnalyzeCached = { value: null, at: 0 };
      const isResetBase = target.type === 'special_dism_reset_base';
      const isAdmin = await resolveIsAdmin();
      if (!isAdmin) {
        return {
          id: target.id,
          name: target.name,
          freedSize: 0,
          freedBytes: 0,
          freedSizeFormatted: '0 B',
          deletedCount: 0,
          lockedCount: 0,
          status: 'error',
          actionStatus: 'ADMIN REQUIRED',
          message: `DISM Component Store ${isResetBase ? 'ResetBase' : 'cleanup'} requires Administrator privileges.`
        };
      }
      const wuLock = await checkWindowsUpdateLock(options);
      if (wuLock.locked) {
        return {
          id: target.id,
          name: target.name,
          freedSize: 0,
          freedBytes: 0,
          freedSizeFormatted: '0 B',
          deletedCount: 0,
          lockedCount: 0,
          lockedSize: 0,
          lockedSizeFormatted: '0 B',
          sampleLocked: wuLock.activeServices,
          updateLocked: true,
          status: 'locked',
          actionStatus: 'IN USE / LOCKED',
          message: `Skipped WinSxS cleanup due to ${wuLock.reason}. Finish or reboot Windows Update first.`
        };
      }
      const winsxsTemp = typeof options.winsxsTempPath === 'string'
        ? options.winsxsTempPath
        : path.join(process.env.SystemRoot || 'C:\\Windows', 'WinSxS', 'Temp');
      if (winsxsTemp) {
        const tmpExists = await fs.promises.lstat(winsxsTemp).then(st => st.isDirectory() && !st.isSymbolicLink()).catch(() => false);
        if (tmpExists) {
          const tmpRes = await cleanDirectoryContentsAsync(winsxsTemp, 0, { signal: options.signal, honorGlobalAbort: options.honorGlobalAbort });
          deletedCount += tmpRes.deletedCount;
          freedSize += tmpRes.freedSize;
        }
      }

      const dismArgs = isResetBase
        ? ['/online', '/Cleanup-Image', '/StartComponentCleanup', '/ResetBase', '/Quiet']
        : ['/online', '/Cleanup-Image', '/StartComponentCleanup', '/Quiet'];
      const runSignal = options.signal || activeCleanController?.signal || null;
      const dismOutcome = typeof options.runDismFn === 'function'
        ? await options.runDismFn(dismArgs, DEFAULT_DISM_TIMEOUT_MS)
        : await runDismCommand(dismArgs, DEFAULT_DISM_TIMEOUT_MS, { signal: runSignal });

      if (dismOutcome.aborted) {
        status = 'info';
        actionStatus = 'SKIPPED';
        message = `DISM ${isResetBase ? 'ResetBase' : 'cleanup'} cancelled by user (${deletedCount} WinSxS Temp items cleared).`;
      } else if (dismOutcome.timedOut) {
        status = 'info';
        message = `DISM servicing exceeded timeout and terminated cleanly (${deletedCount} WinSxS Temp items cleared).`;
      } else if (dismOutcome.code === 0) {
        message = isResetBase
          ? `DISM /StartComponentCleanup /ResetBase completed (${deletedCount} staging items purged; installed updates are now permanent).`
          : `DISM /StartComponentCleanup completed successfully (${deletedCount} staging items purged).`;
      } else {
        status = 'error';
        message = `DISM cleanup exited with code ${dismOutcome.code}. Ensure no Windows Update restart is pending.`;
      }
    } else if (target.browserMeta) {
      const b = target.browserMeta;
      const isRunning = await isProcessRunning(b.processName);
      if (isRunning) {
        status = 'locked';
        message = `${b.name} is currently running. Please close it to allow full cleaning.`;
      } else {
        if (b.isFirefox) {
          if (target.itemType === 'cache') {
            const cacheDirs = getGeckoCacheDirs(b);
            for (const cDir of cacheDirs) {
              const res = await cleanDirectoryContentsAsync(cDir);
              freedSize += res.freedSize;
              deletedCount += res.deletedCount;
              lockedCount += res.lockedCount;
            }
          } else if (fs.existsSync(b.profilesDir)) {
            const dirs = await fs.promises.readdir(b.profilesDir, { withFileTypes: true });
            for (const ent of dirs) {
              if (!ent.isDirectory()) continue;
              const profile = path.join(b.profilesDir, ent.name);
              if (target.itemType === 'history') {
                for (const hf of ['places.sqlite', 'places.sqlite-wal', 'places.sqlite-shm']) {
                  const hFile = path.join(profile, hf);
                  if (fs.existsSync(hFile)) {
                    try {
                      const s = unlinkBrowserFileSafe(hFile);
                      if (s > 0) { freedSize += s; deletedCount++; }
                    } catch { lockedCount++; }
                  }
                }
              } else if (target.itemType === 'cookies') {
                for (const cf of ['cookies.sqlite', 'cookies.sqlite-wal', 'cookies.sqlite-shm']) {
                  const cFile = path.join(profile, cf);
                  if (fs.existsSync(cFile)) {
                    try {
                      const s = unlinkBrowserFileSafe(cFile);
                      if (s > 0) { freedSize += s; deletedCount++; }
                    } catch { lockedCount++; }
                  }
                }
              }
            }
          }
        } else if (b.profiles) {
          for (const p of b.profiles) {
            if (fs.existsSync(p)) {
              if (target.itemType === 'cache') {
                for (const c of ['Cache', 'Code Cache', 'GPUCache']) {
                  const res = await cleanDirectoryContentsAsync(path.join(p, c));
                  freedSize += res.freedSize;
                  deletedCount += res.deletedCount;
                  lockedCount += res.lockedCount;
                }
              } else if (target.itemType === 'history') {
                for (const h of ['History', 'History-journal', 'Visited Links']) {
                  const full = path.join(p, h);
                  if (fs.existsSync(full)) {
                    try {
                      const s = unlinkBrowserFileSafe(full);
                      if (s > 0) { freedSize += s; deletedCount++; }
                    } catch { lockedCount++; }
                  }
                }
              } else if (target.itemType === 'cookies') {
                for (const c of ['Cookies', 'Cookies-journal', path.join('Network', 'Cookies'), path.join('Network', 'Cookies-journal'), 'Current Session', 'Current Tabs']) {
                  const full = path.join(p, c);
                  if (fs.existsSync(full)) {
                    try {
                      const s = unlinkBrowserFileSafe(full);
                      if (s > 0) { freedSize += s; deletedCount++; }
                    } catch { lockedCount++; }
                  }
                }
              }
            }
          }
        }
        message = `Cleaned ${deletedCount} files (${formatBytes(freedSize)}).`;
      }
    }
  } catch (err) {
    status = 'error';
    actionStatus = 'FAILED';
    message = err.message;
  }

  const resolvedActionStatus = actionStatus || (
    status === 'error' ? 'FAILED'
      : status === 'locked' ? 'IN USE / LOCKED'
      : status === 'partial' ? 'PARTIAL'
      : status === 'skipped' ? 'ALREADY CLEAN'
      : deletedCount > 0 ? 'CLEANED' : 'ALREADY CLEAN'
  );

  return {
    id: target.id,
    name: target.name,
    freedSize,
    freedBytes: freedSize,
    freedSizeFormatted: formatBytes(freedSize),
    deletedCount,
    lockedCount,
    lockedSize,
    lockedSizeFormatted: formatBytes(lockedSize),
    sampleLocked,
    status,
    actionStatus: resolvedActionStatus,
    message
  };
}

function formatBytes(bytes, decimals = 1) {
  const num = Number(bytes);
  if (!Number.isFinite(num) || num <= 0) return '0 B';
  if (num < 1024) return `${Math.round(num)} B`;
  const k = 1024;
  const dm = decimals < 0 ? 0 : decimals;
  const sizes = ['B', 'KB', 'MB', 'GB', 'TB', 'PB'];
  const i = Math.min(sizes.length - 1, Math.floor(Math.log(num) / Math.log(k)));
  return parseFloat((num / Math.pow(k, i)).toFixed(dm)) + ' ' + sizes[i];
}

/**
 * Master One-Click Quick Clean Cache.
 * Sweeps only safe_recommended default-selected targets (respects safety-metadata.js; thumbnails are opt-in).
 */
async function quickCleanCache(options = {}) {
  const controller = beginCleanRunController();
  try {
    const general = getGeneralTargets();
    const allowIds = new Set(['user_temp', 'windows_temp', 'windows_logs', 'error_reporting']);
    if (options.includeThumbnails === true) allowIds.add('thumbnails');
    const safeTargets = general.filter(t => allowIds.has(t.id) && (options.includeThumbnails === true || t.defaultSelected !== false || t.id !== 'thumbnails'));

    let totalFreed = 0;
    let totalFiles = 0;
    const results = [];

    for (const t of safeTargets) {
      if (controller.signal.aborted) break;
      const res = await cleanTarget(t, { ...options, signal: controller.signal, honorGlobalAbort: false });
      totalFreed += res.freedSize || 0;
      totalFiles += res.deletedCount || 0;
      results.push(res);
    }

    return {
      success: true,
      aborted: controller.signal.aborted,
      totalFreed,
      freedFormatted: formatBytes(totalFreed),
      totalFiles,
      details: results
    };
  } finally {
    endCleanRunController(controller);
  }
}

/**
 * Milestone 3.5 Opt-In Analyzers & Dry-Run Previews (defaultSelected: false; NEVER deletes silently).
 */
const INSTALLER_EXTS = new Set(['.exe', '.msi', '.iso', '.zip', '.7z', '.rar']);

async function scanOldInstallersInDownloads(options = {}) {
  const minAgeDays = Math.max(1, Math.min(365, Number(options.minAgeDays) || 30));
  const downloadsDir = typeof options.downloadsDir === 'string' && options.downloadsDir.trim()
    ? options.downloadsDir.trim()
    : path.join(os.homedir(), 'Downloads');
  const maxItems = Math.max(10, Math.min(500, Number(options.maxItems) || 200));
  const nowMs = Number.isFinite(Number(options.nowMs)) ? Number(options.nowMs) : Date.now();
  const cutoffMs = nowMs - (minAgeDays * 24 * 60 * 60 * 1000);
  const items = [];
  let totalBytes = 0;

  try {
    const entries = await fs.promises.readdir(downloadsDir, { withFileTypes: true });
    for (const ent of entries) {
      if (items.length >= maxItems) break;
      if (ent.isSymbolicLink() || !ent.isFile()) continue;
      const ext = path.extname(ent.name).toLowerCase();
      if (!INSTALLER_EXTS.has(ext)) continue;
      const fullPath = path.join(downloadsDir, ent.name);
      if (isProtectedCleanPath(fullPath)) continue;
      try {
        const st = await fs.promises.lstat(fullPath);
        if (st.isSymbolicLink() || !st.isFile()) continue;
        if (st.mtimeMs > cutoffMs) continue;
        totalBytes += st.size;
        items.push({
          name: ent.name,
          path: fullPath,
          ext: ext.replace('.', '').toUpperCase(),
          sizeBytes: st.size,
          sizeFormatted: formatBytes(st.size),
          ageDays: Math.floor((nowMs - st.mtimeMs) / (24 * 60 * 60 * 1000)),
          modifiedAt: st.mtime.toISOString(),
          defaultSelected: false
        });
      } catch {}
    }
  } catch {}

  items.sort((a, b) => b.sizeBytes - a.sizeBytes);
  return {
    ok: true,
    id: 'old_installers_downloads',
    defaultSelected: false,
    tier: 'caution',
    recycleFirstRecommended: true,
    minAgeDays,
    downloadsDir,
    totalCount: items.length,
    totalBytes,
    totalFormatted: formatBytes(totalBytes),
    items
  };
}

async function scanDevCachesAndGuides(options = {}) {
  const home = os.homedir();
  const localAppData = process.env.LOCALAPPDATA || path.join(home, 'AppData', 'Local');
  const appData = process.env.APPDATA || path.join(home, 'AppData', 'Roaming');

  const candidates = options.candidates || [
    { id: 'npm', label: 'npm Cache', path: path.join(localAppData, 'npm-cache') },
    { id: 'pip', label: 'pip Cache', path: path.join(localAppData, 'pip', 'Cache') },
    { id: 'cargo', label: 'Cargo Registry Cache', path: path.join(home, '.cargo', 'registry', 'cache') },
    { id: 'nuget', label: 'NuGet HTTP Cache', path: path.join(localAppData, 'NuGet', 'v3-cache') },
    { id: 'vscode', label: 'VS Code Cached Data', path: path.join(appData, 'Code', 'CachedData') }
  ];

  const caches = [];
  let totalBytes = 0;
  for (const c of candidates) {
    if (!c?.path) continue;
    const exists = fs.existsSync(c.path);
    if (!exists) {
      caches.push({ ...c, exists: false, sizeBytes: 0, sizeFormatted: '0 B', count: 0, defaultSelected: false });
      continue;
    }
    const info = await getDirSizeAsync(c.path);
    totalBytes += info.size || 0;
    caches.push({
      ...c,
      exists: true,
      sizeBytes: info.size || 0,
      sizeFormatted: formatBytes(info.size || 0),
      count: info.count || 0,
      defaultSelected: false
    });
  }

  return {
    ok: true,
    id: 'dev_caches_npm_pip',
    defaultSelected: false,
    tier: 'optional',
    totalBytes,
    totalFormatted: formatBytes(totalBytes),
    caches,
    wslDockerGuide: {
      readOnly: true,
      title: 'Docker / WSL2 Virtual Disk (.vhdx) Compaction Guide',
      steps: [
        'Close Docker Desktop and run: wsl --shutdown',
        'Run diskpart in an elevated prompt: select vdisk file="<path-to-ext4.vhdx>"',
        'Run: compact vdisk  (then exit)',
        'This suite never compacts or modifies .vhdx disks automatically.'
      ]
    },
    shaderRebuildInfo: {
      id: 'shader_cache_rebuild',
      defaultSelected: false,
      note: 'Clearing DirectX, NVIDIA, or AMD shader caches is safe, but games will briefly compile shaders again on first launch.'
    },
    iconThumbRebuildInfo: {
      id: 'icon_thumb_rebuild',
      defaultSelected: false,
      note: 'Rebuilding Windows icon and thumbnail caches refreshes corrupted previews; File Explorer may briefly blink.'
    }
  };
}

function buildDryRunPreview(files = [], registryKeys = [], options = {}) {
  const largeThresholdBytes = Number(options.largeThresholdBytes) || (50 * 1024 * 1024);
  const safeFiles = Array.isArray(files) ? files : [];
  const safeReg = Array.isArray(registryKeys) ? registryKeys : [];
  const largeFiles = safeFiles.filter((f) => (Number(f?.sizeBytes) || 0) >= largeThresholdBytes);
  return {
    ok: true,
    dryRun: true,
    totalFiles: safeFiles.length,
    totalBytes: safeFiles.reduce((acc, f) => acc + (Number(f?.sizeBytes) || 0), 0),
    largeThresholdBytes,
    largeFiles,
    registryKeysPreview: safeReg.slice(0, 100)
  };
}

function buildUninstallerLeftoverReport({ appName = 'Application', files = [], registryKeys = [] } = {}) {
  const lines = [
    `SkullNeel's PC Suite — Uninstaller Leftover Report`,
    `App: ${String(appName || 'Application')}`,
    `Generated: ${new Date().toISOString()}`,
    `--- Files (${Array.isArray(files) ? files.length : 0}) ---`
  ];
  for (const f of (Array.isArray(files) ? files : []).slice(0, 200)) {
    lines.push(`- ${typeof f === 'string' ? f : (f?.path || '')}`);
  }
  lines.push(`--- Registry Keys (${Array.isArray(registryKeys) ? registryKeys.length : 0}) ---`);
  for (const k of (Array.isArray(registryKeys) ? registryKeys : []).slice(0, 200)) {
    lines.push(`- ${typeof k === 'string' ? k : (k?.path || '')}`);
  }
  return lines.join('\n');
}

module.exports = {
  getGeneralTargets,
  getSystemTargets,
  getBrowserTargets,
  getDirSizeAsync,
  analyzeTarget,
  DEFAULT_DISM_TIMEOUT_MS,
  parseDismAnalyzeOutput,
  parseDismError,
  analyzeDismComponentStore,
  checkWindowsUpdateLock,
  cleanDirectoryContentsAsync,
  cleanTarget,
  abortActiveClean,
  formatBytes,
  isProcessRunning,
  getRunningConflictingApps,
  closeConflictingApps,
  quickCleanCache,
  scanOldInstallersInDownloads,
  scanDevCachesAndGuides,
  buildDryRunPreview,
  buildUninstallerLeftoverReport
};
