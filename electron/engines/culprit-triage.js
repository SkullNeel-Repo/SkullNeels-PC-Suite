const path = require('path');
const fs = require('fs');
const { execFile } = require('child_process');
const { promisify } = require('util');
const { resolveSystemBinary, parseLastJsonPayload } = require('./engine-utils');
const anticheatGuard = require('./anticheat-guard');

const execFileAsync = promisify(execFile);

const FRIENDLY_PROCESS_LABELS = Object.freeze({
  tiworker: 'Windows Update Installer',
  trustedinstaller: 'Windows Modules Installer',
  mousocoreworker: 'Windows Update Orchestrator',
  searchindexer: 'Windows Search Indexing',
  searchhost: 'Windows Search UI',
  msmpeng: 'Windows Defender Antivirus',
  nissrv: 'Windows Defender Network Inspection',
  dwm: 'Desktop Window Manager',
  explorer: 'Windows File Explorer',
  onedrive: 'Microsoft OneDrive Sync',
  dropbox: 'Dropbox Sync',
  googledrivefs: 'Google Drive Sync',
  chrome: 'Google Chrome',
  msedge: 'Microsoft Edge',
  firefox: 'Mozilla Firefox',
  brave: 'Brave Browser',
  opera: 'Opera Browser',
  vivaldi: 'Vivaldi Browser',
  discord: 'Discord',
  slack: 'Slack',
  teams: 'Microsoft Teams',
  'ms-teams': 'Microsoft Teams',
  zoom: 'Zoom Workplace',
  code: 'Visual Studio Code',
  steam: 'Steam Client',
  steamwebhelper: 'Steam Web Helper',
  epicgameslauncher: 'Epic Games Launcher',
  'battle.net': 'Battle.net Client',
  obs64: 'OBS Studio'
});

const BROWSER_PROCESS_MAP = Object.freeze({
  chrome: 'Google Chrome',
  msedge: 'Microsoft Edge',
  firefox: 'Mozilla Firefox',
  brave: 'Brave Browser',
  opera: 'Opera Browser',
  vivaldi: 'Vivaldi Browser'
});

const CONFLICT_RULES = Object.freeze([
  { id: 'windows-update', match: /^(tiworker|trustedinstaller|mousocoreworker)$/i, label: 'Windows Update Servicing', severity: 'warning', advice: 'Windows is installing updates in the background — avoid running DISM or restarting until it finishes.' },
  { id: 'defender-scan', match: /^(msmpeng|nissrv)$/i, label: 'Windows Defender Scan', severity: 'info', advice: 'Active antivirus scanning can briefly raise CPU or disk load. Never disable Defender.' },
  { id: 'steam-download', match: /^steam(?:service)?$/i, label: 'Steam Client Active', severity: 'info', advice: 'Pause active Steam downloads if you notice latency spikes or disk thrashing.' },
  { id: 'epic-download', match: /^epicgameslauncher$/i, label: 'Epic Games Launcher Active', severity: 'info', advice: 'Check Epic Games for background patch downloads during gaming or calls.' },
  { id: 'battlenet-download', match: /^(?:battle\.net|agent)$/i, label: 'Battle.net Update Agent', severity: 'info', advice: 'Pause Battle.net downloads if game frame pacing or ping fluctuates.' }
]);

let lastTriageActive = false;

function normalizeBaseName(name) {
  return String(name || '').trim().replace(/\.exe$/i, '').toLowerCase();
}

function getFriendlyProcessLabel(name) {
  const base = normalizeBaseName(name);
  if (FRIENDLY_PROCESS_LABELS[base]) return FRIENDLY_PROCESS_LABELS[base];
  const raw = String(name || '').trim().replace(/\.exe$/i, '');
  return raw || 'Unknown Process';
}

function isUncPath(targetPath) {
  const p = String(targetPath || '').trim();
  return p.startsWith('\\\\') || p.startsWith('//') || /^\\\\\?\\UNC\\/i.test(p);
}

/**
 * Pure demand-only culprit analyzer. Ranks top-5 processes per category (CPU, RAM, Disk, Network),
 * summarizes browser memory pressure (read-only), and detects warn-only background conflicts.
 */
function analyzeCulpritSnapshot(rawProcesses = [], options = {}) {
  const list = Array.isArray(rawProcesses) ? rawProcesses : [];
  const rows = list
    .map((p) => {
      const pid = Number(p?.pid);
      const name = String(p?.name || '').trim();
      if (!Number.isInteger(pid) || pid <= 0 || !name) return null;
      const base = normalizeBaseName(name);
      const protectedProc = anticheatGuard.isProtectedProcessName(base);
      const filePath = String(p?.path || '').trim();
      const cpuPercent = Number.isFinite(Number(p?.cpuPercent)) ? Math.max(0, Math.round(Number(p.cpuPercent) * 10) / 10) : null;
      const ramMB = Number.isFinite(Number(p?.ramMB)) ? Math.max(0, Math.round(Number(p.ramMB) * 10) / 10) : null;
      const diskMBps = Number.isFinite(Number(p?.diskMBps)) ? Math.max(0, Math.round(Number(p.diskMBps) * 100) / 100) : null;
      const netMBps = Number.isFinite(Number(p?.netMBps)) ? Math.max(0, Math.round(Number(p.netMBps) * 100) / 100) : null;
      return {
        pid,
        name: `${name.replace(/\.exe$/i, '')}.exe`,
        friendlyName: getFriendlyProcessLabel(name),
        path: filePath && !isUncPath(filePath) ? filePath : '',
        hasUncPath: Boolean(filePath && isUncPath(filePath)),
        cpuPercent,
        ramMB,
        diskMBps,
        netMBps,
        protected: protectedProc,
        canRestart: !protectedProc && pid !== process.pid && !/^(system|idle|registry|memory compression|tiworker|trustedinstaller|mousocoreworker|wuauclt)$/i.test(base),
        canOpenLocation: Boolean(filePath && !isUncPath(filePath))
      };
    })
    .filter(Boolean);

  const topBy = (field) => rows
    .filter((r) => typeof r[field] === 'number' && r[field] > 0)
    .sort((a, b) => (b[field] || 0) - (a[field] || 0))
    .slice(0, 5);

  // Browser memory pressure (read-only grouping — zero cookie/password access)
  const browserMap = new Map();
  for (const r of rows) {
    const base = normalizeBaseName(r.name);
    const label = BROWSER_PROCESS_MAP[base];
    if (!label || typeof r.ramMB !== 'number') continue;
    const prev = browserMap.get(label) || { browser: label, processCount: 0, totalRamMB: 0 };
    prev.processCount += 1;
    prev.totalRamMB = Math.round((prev.totalRamMB + r.ramMB) * 10) / 10;
    browserMap.set(label, prev);
  }
  const browsers = Array.from(browserMap.values()).sort((a, b) => b.totalRamMB - a.totalRamMB);

  // Warn-only background conflict detection (NEVER force-kills anything)
  const conflicts = [];
  const seenConflicts = new Set();
  for (const r of rows) {
    const base = normalizeBaseName(r.name);
    for (const rule of CONFLICT_RULES) {
      if (seenConflicts.has(rule.id)) continue;
      if (rule.match.test(base)) {
        // For launchers, flag only when using notable CPU/Disk/Net or always informatively if high load
        const isUpdater = rule.id === 'windows-update' || rule.id === 'defender-scan';
        const hasActivity = isUpdater || (r.cpuPercent || 0) >= 3 || (r.diskMBps || 0) >= 2 || (r.netMBps || 0) >= 1;
        if (hasActivity) {
          seenConflicts.add(rule.id);
          conflicts.push({
            id: rule.id,
            label: rule.label,
            severity: rule.severity,
            processName: r.name,
            pid: r.pid,
            advice: rule.advice,
            warnOnly: true
          });
        }
      }
    }
  }

  return {
    ok: true,
    capturedAt: new Date().toISOString(),
    demandOnly: true,
    totalSampled: rows.length,
    topCpu: topBy('cpuPercent'),
    topRam: topBy('ramMB'),
    topDisk: topBy('diskMBps'),
    topNet: topBy('netMBps'),
    networkMetricAvailable: rows.some((r) => typeof r.netMBps === 'number'),
    browsers,
    conflicts,
    source: options.source || 'user-mode-cim'
  };
}

function formatCulpritDetailsText(entry) {
  if (!entry || typeof entry !== 'object') return '';
  return [
    `Process: ${entry.friendlyName || entry.name} (${entry.name || 'unknown'})`,
    `PID: ${entry.pid ?? 'Unavailable'}`,
    `CPU: ${typeof entry.cpuPercent === 'number' ? `${entry.cpuPercent}%` : 'Unavailable'}`,
    `RAM: ${typeof entry.ramMB === 'number' ? `${entry.ramMB} MB` : 'Unavailable'}`,
    `Disk: ${typeof entry.diskMBps === 'number' ? `${entry.diskMBps} MB/s` : 'Unavailable'}`,
    `Network: ${typeof entry.netMBps === 'number' ? `${entry.netMBps} MB/s` : 'Unavailable'}`,
    `Path: ${entry.path || 'Unavailable'}`
  ].join('\n');
}

async function getLiveCulpritSnapshot(options = {}) {
  lastTriageActive = true;
  if (Array.isArray(options.mockProcesses)) {
    return analyzeCulpritSnapshot(options.mockProcesses, { source: 'mock' });
  }
  if (process.platform !== 'win32') {
    return {
      ...analyzeCulpritSnapshot([], { source: 'unsupported-platform' }),
      unavailableReason: 'Live Windows process triage runs on Windows x64 hosts.'
    };
  }

  const psScript = `
$ErrorActionPreference = 'SilentlyContinue'
$perf = @{}
Get-CimInstance Win32_PerfFormattedData_PerfProc_Process | ForEach-Object {
  if ($_.IDProcess -gt 0 -and $_.Name -notmatch '^(_Total|Idle)$') {
    $perf[[int]$_.IDProcess] = @{
      cpu = [double]$_.PercentProcessorTime
      io = [double]$_.IODataBytesPersec
    }
  }
}
$rows = @()
Get-Process | ForEach-Object {
  $p = $perf[[int]$_.Id]
  $pPath = ''
  try { $pPath = [string]$_.Path } catch {}
  $rows += [PSCustomObject]@{
    pid = [int]$_.Id
    name = [string]$_.ProcessName
    path = $pPath
    cpuPercent = if ($p) { [math]::Round($p.cpu / [math]::Max(1, [Environment]::ProcessorCount), 1) } else { $null }
    ramMB = [math]::Round($_.WorkingSet64 / 1MB, 1)
    diskMBps = if ($p) { [math]::Round($p.io / 1MB, 2) } else { $null }
    netMBps = $null
  }
}
$rows | Sort-Object ramMB -Descending | Select-Object -First 80 | ConvertTo-Json -Depth 3 -Compress
`;
  try {
    const encoded = Buffer.from(psScript, 'utf16le').toString('base64');
    const { stdout } = await execFileAsync(
      resolveSystemBinary('powershell.exe'),
      ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-EncodedCommand', encoded],
      { timeout: 8000, maxBuffer: 4 * 1024 * 1024, windowsHide: true }
    );
    const parsed = parseLastJsonPayload(String(stdout || ''), []);
    const arr = Array.isArray(parsed) ? parsed : (parsed ? [parsed] : []);
    return analyzeCulpritSnapshot(arr, { source: 'windows-perf-cim' });
  } catch (err) {
    return {
      ...analyzeCulpritSnapshot([], { source: 'error' }),
      error: err?.message || 'Unable to sample live processes.'
    };
  }
}

function stopCulpritTriage() {
  lastTriageActive = false;
  return { ok: true, active: lastTriageActive };
}

function validateCulpritRevealPath(targetPath) {
  const clean = String(targetPath || '').trim();
  if (!clean) return { ok: false, error: 'Missing file path.' };
  if (isUncPath(clean)) return { ok: false, error: 'Refused: network UNC paths are blocked.' };
  if (clean.includes('\0')) return { ok: false, error: 'Refused: invalid characters in path.' };
  if (anticheatGuard.isProtectedPath(clean)) {
    return { ok: false, error: 'Refused: protected OS or anti-cheat path.' };
  }
  return { ok: true, path: clean };
}

async function openCulpritFileLocation(targetPath, options = {}) {
  const check = validateCulpritRevealPath(targetPath);
  if (!check.ok) return check;
  try {
    const st = fs.lstatSync(check.path);
    if (st.isSymbolicLink()) return { ok: false, error: 'Refused: symbolic links cannot be opened.' };
    const realPath = fs.realpathSync(check.path);
    if (isUncPath(realPath) || anticheatGuard.isProtectedPath(realPath)) {
      return { ok: false, error: 'Refused: resolved target path is UNC or protected.' };
    }
    check.path = realPath;
  } catch {
    return { ok: false, error: 'File no longer exists on disk.' };
  }
  const showFn = options.showItemInFolder || (() => {
    try {
      const { shell } = require('electron');
      if (shell && typeof shell.showItemInFolder === 'function') {
        shell.showItemInFolder(check.path);
        return true;
      }
    } catch {}
    return false;
  });
  const ok = Boolean(showFn(check.path));
  return ok ? { ok: true, path: check.path } : { ok: false, error: 'Unable to open File Explorer here.' };
}

async function restartUserProcess({ pid, name, executablePath }, options = {}) {
  const numPid = Number(pid);
  if (!Number.isInteger(numPid) || numPid <= 0) {
    return { ok: false, error: 'Valid numeric PID is required.' };
  }
  if (numPid === process.pid) {
    return { ok: false, error: 'Refused: cannot restart SkullNeel\'s PC Suite itself.' };
  }
  const cleanName = normalizeBaseName(name);
  if (
    !cleanName ||
    anticheatGuard.isProtectedProcessName(cleanName) ||
    /^(tiworker|trustedinstaller|mousocoreworker|wuauclt)$/i.test(cleanName)
  ) {
    return { ok: false, error: 'Refused: OS core, servicing, security, launcher, and anti-cheat processes cannot be restarted.' };
  }
  if (executablePath && (isUncPath(executablePath) || anticheatGuard.isProtectedPath(executablePath))) {
    return { ok: false, error: 'Refused: executable path is UNC or protected.' };
  }
  if (typeof options.restartFn === 'function') {
    return await options.restartFn({ pid: numPid, name: cleanName, executablePath: executablePath || '' });
  }
  if (process.platform !== 'win32') {
    return { ok: false, error: 'Process restart is only supported on Windows.' };
  }
  try {
    const psCheck = `$p = Get-Process -Id ${numPid} -ErrorAction Stop; $pth = ''; try { $pth = [string]$p.Path } catch {}; @{ name = [string]$p.ProcessName; path = $pth } | ConvertTo-Json -Compress`;
    const enc = Buffer.from(psCheck, 'utf16le').toString('base64');
    const { stdout } = await execFileAsync(
      resolveSystemBinary('powershell.exe'),
      ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-EncodedCommand', enc],
      { timeout: 5000, windowsHide: true }
    );
    const live = parseLastJsonPayload(String(stdout || ''), null);
    if (!live || !live.name) {
      return { ok: false, error: 'Process is no longer running or could not be verified.' };
    }
    const liveBase = normalizeBaseName(live.name);
    if (anticheatGuard.isProtectedProcessName(liveBase)) {
      return { ok: false, error: 'Refused: live PID belongs to a protected OS, security, launcher, or anti-cheat process.' };
    }
    if (liveBase !== cleanName) {
      return { ok: false, error: 'Refused: live process name no longer matches the selected PID.' };
    }
    if (live.path && (isUncPath(live.path) || anticheatGuard.isProtectedPath(live.path))) {
      return { ok: false, error: 'Refused: live executable path is UNC or protected.' };
    }
    await execFileAsync(resolveSystemBinary('taskkill.exe'), ['/PID', String(numPid), '/T'], { timeout: 6000, windowsHide: true });
    return {
      ok: true,
      restartedPid: numPid,
      name: cleanName,
      note: 'Close request sent safely. Re-launch the app from Start Menu or its shortcut if it does not auto-restart.'
    };
  } catch (err) {
    return { ok: false, error: err?.message || 'Unable to close the requested process.' };
  }
}

module.exports = {
  FRIENDLY_PROCESS_LABELS,
  getFriendlyProcessLabel,
  isUncPath,
  analyzeCulpritSnapshot,
  formatCulpritDetailsText,
  getLiveCulpritSnapshot,
  stopCulpritTriage,
  validateCulpritRevealPath,
  openCulpritFileLocation,
  restartUserProcess
};
