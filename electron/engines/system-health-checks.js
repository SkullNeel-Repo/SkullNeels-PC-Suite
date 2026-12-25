const { execFile } = require('child_process');
const { promisify } = require('util');
const { resolveSystemBinary, parseLastJsonPayload } = require('./engine-utils');
const configLedger = require('./config-ledger');

const execFileAsync = promisify(execFile);

const OFFICIAL_VENDOR_PORTALS = Object.freeze([
  { vendor: 'NVIDIA', label: 'NVIDIA Official Drivers', url: 'https://www.nvidia.com/drivers/' },
  { vendor: 'AMD', label: 'AMD Official Drivers & Support', url: 'https://www.amd.com/en/support' },
  { vendor: 'Intel', label: 'Intel Driver & Support Assistant', url: 'https://www.intel.com/content/www/us/en/support/detect.html' },
  { vendor: 'Microsoft', label: 'Windows Update & Surface Support', url: 'https://support.microsoft.com/windows' }
]);

const ALLOWED_VENDOR_HOSTS = new Set([
  'www.nvidia.com',
  'www.amd.com',
  'www.intel.com',
  'support.microsoft.com',
  'www.dell.com',
  'support.hp.com',
  'support.lenovo.com',
  'www.asus.com',
  'www.msi.com',
  'www.gigabyte.com',
  'www.asrock.com'
]);

function isAllowedVendorUrl(rawUrl) {
  try {
    const parsed = new URL(String(rawUrl || ''));
    return parsed.protocol === 'https:' && ALLOWED_VENDOR_HOSTS.has(parsed.hostname.toLowerCase());
  } catch {
    return false;
  }
}

/**
 * Pure parser for read-only DISM /CheckHealth, /ScanHealth, and `sfc /verifyonly` output.
 */
function parseComponentHealthOutput({ dismCheckOut = '', dismScanOut = '', sfcOut = '' } = {}) {
  const combinedDism = `${dismCheckOut}\n${dismScanOut}`;
  const sfcClean = String(sfcOut || '');

  let dismStatus = 'unknown';
  if (/no component store corruption detected/i.test(combinedDism)) dismStatus = 'healthy';
  else if (/component store is repairable/i.test(combinedDism)) dismStatus = 'repairable';
  else if (/corruption detected|corrupt/i.test(combinedDism)) dismStatus = 'corrupted';

  let sfcStatus = 'unknown';
  if (/did not find any integrity violations/i.test(sfcClean)) sfcStatus = 'healthy';
  else if (/found integrity violations/i.test(sfcClean)) sfcStatus = 'violations_found';
  else if (/could not perform the requested operation/i.test(sfcClean)) sfcStatus = 'unavailable';

  const overall = (dismStatus === 'corrupted' || sfcStatus === 'violations_found')
    ? 'issues_detected'
    : (dismStatus === 'repairable' ? 'repairable' : (dismStatus === 'healthy' && sfcStatus === 'healthy' ? 'healthy' : 'partial'));

  const verdict = overall === 'healthy'
    ? 'Windows system files and component store look healthy. No repair needed.'
    : overall === 'repairable'
      ? 'DISM reported a repairable component store. Consider creating a Restore Point before running manual repair.'
      : overall === 'issues_detected'
        ? 'Integrity issues were detected in read-only mode. Review results before running any Windows repair commands.'
        : 'Read-only health check returned partial information (requires Administrator elevation on Windows).';

  return {
    dismStatus,
    sfcStatus,
    overall,
    verdict,
    readOnly: true
  };
}

/**
 * Demand-only read-only component health runner (`DISM /CheckHealth`, `/ScanHealth`, `sfc /verifyonly`).
 * NEVER modifies Windows files automatically.
 */
async function runReadOnlyComponentHealthCheck(options = {}) {
  if (typeof options.execFn === 'function') {
    const dismCheck = await options.execFn('dism', ['/Online', '/Cleanup-Image', '/CheckHealth']);
    const dismScan = await options.execFn('dism', ['/Online', '/Cleanup-Image', '/ScanHealth']);
    const sfc = await options.execFn('sfc', ['/verifyonly']);
    return {
      ok: true,
      checkedAt: new Date().toISOString(),
      ...parseComponentHealthOutput({
        dismCheckOut: dismCheck?.stdout || '',
        dismScanOut: dismScan?.stdout || '',
        sfcOut: sfc?.stdout || ''
      })
    };
  }

  if (process.platform !== 'win32') {
    return {
      ok: true,
      checkedAt: new Date().toISOString(),
      dismStatus: 'unavailable',
      sfcStatus: 'unavailable',
      overall: 'unavailable',
      verdict: 'DISM and SFC read-only checks run on Windows x64 hosts (Administrator required).',
      readOnly: true
    };
  }

  try {
    // Fast native read-only servicing lock check: avoid spinning DISM/SFC while Windows Update (TiWorker/TrustedInstaller) is active.
    try {
      const telemetryService = require('./telemetry-service');
      const lockRes = await telemetryService.checkWindowsUpdateLockNative?.({ timeoutMs: 2500 });
      const activeProcs = Array.isArray(lockRes?.activeProcesses) ? lockRes.activeProcesses : [];
      if (lockRes?.ok && activeProcs.length > 0) {
        return {
          ok: true,
          checkedAt: new Date().toISOString(),
          dismStatus: 'busy',
          sfcStatus: 'busy',
          overall: 'busy',
          verdict: `Skipped while Windows Update servicing is active (${activeProcs.join(', ')}). Re-run after the update finishes.`,
          readOnly: true
        };
      }
    } catch {}
    const dismBin = resolveSystemBinary('dism.exe');
    const sfcBin = resolveSystemBinary('sfc.exe');
    // Run sequentially: Windows CBS/TrustedInstaller takes an exclusive servicing lock.
    const checkRes = await execFileAsync(dismBin, ['/Online', '/Cleanup-Image', '/CheckHealth'], { timeout: 60000, windowsHide: true }).catch((e) => ({ stdout: e.stdout || '' }));
    const scanRes = await execFileAsync(dismBin, ['/Online', '/Cleanup-Image', '/ScanHealth'], { timeout: 180000, windowsHide: true }).catch((e) => ({ stdout: e.stdout || '' }));
    const sfcRes = await execFileAsync(sfcBin, ['/verifyonly'], { timeout: 180000, windowsHide: true }).catch((e) => ({ stdout: e.stdout || '' }));
    return {
      ok: true,
      checkedAt: new Date().toISOString(),
      ...parseComponentHealthOutput({
        dismCheckOut: String(checkRes.stdout || ''),
        dismScanOut: String(scanRes.stdout || ''),
        sfcOut: String(sfcRes.stdout || '')
      })
    };
  } catch (err) {
    return {
      ok: false,
      error: err?.message || 'Read-only health check failed (ensure Administrator privileges).',
      readOnly: true
    };
  }
}

function evaluateDriverBiosAge(raw = {}, nowMs = Date.now()) {
  const NINE_MONTHS_MS = 274 * 24 * 60 * 60 * 1000;
  const checkDate = (isoOrDate) => {
    const ms = Date.parse(String(isoOrDate || ''));
    if (!Number.isFinite(ms)) return { ageMonths: null, isOlderThan9Months: null };
    const ageMs = Math.max(0, nowMs - ms);
    return {
      ageMonths: Math.floor(ageMs / (30.4 * 24 * 60 * 60 * 1000)),
      isOlderThan9Months: ageMs >= NINE_MONTHS_MS
    };
  };

  const gpu = checkDate(raw.gpuDriverDate);
  const bios = checkDate(raw.biosReleaseDate);

  return {
    gpuDriverDate: raw.gpuDriverDate || null,
    gpuDriverAgeMonths: gpu.ageMonths,
    gpuDriverOld: gpu.isOlderThan9Months,
    biosReleaseDate: raw.biosReleaseDate || null,
    biosAgeMonths: bios.ageMonths,
    biosOld: bios.isOlderThan9Months,
    portals: OFFICIAL_VENDOR_PORTALS
  };
}

function evaluateBackupConfidence(raw = {}, userDataPath) {
  const ledger = configLedger.getSuiteConfigLedger(userDataPath);
  const systemProtectionEnabled = typeof raw.systemProtectionEnabled === 'boolean' ? raw.systemProtectionEnabled : null;
  const maxShadowPercent = Number.isFinite(Number(raw.maxShadowPercent)) ? Number(raw.maxShadowPercent) : null;
  const fileHistoryEnabled = typeof raw.fileHistoryEnabled === 'boolean' ? raw.fileHistoryEnabled : null;
  const oneDriveConfigured = typeof raw.oneDriveConfigured === 'boolean' ? raw.oneDriveConfigured : null;
  const lastRestorePointDaysAgo = Number.isFinite(Number(raw.lastRestorePointDaysAgo)) ? Number(raw.lastRestorePointDaysAgo) : null;

  let score = 0;
  if (systemProtectionEnabled) score += 35;
  if (lastRestorePointDaysAgo !== null && lastRestorePointDaysAgo <= 14) score += 25;
  if (fileHistoryEnabled || oneDriveConfigured) score += 20;
  if (!ledger.recoveredFromBackup) score += 20;

  return {
    ok: true,
    checkedAt: new Date().toISOString(),
    score: systemProtectionEnabled === null ? null : Math.min(100, score),
    label: systemProtectionEnabled === null ? 'Unavailable' : (score >= 80 ? 'Strong' : (score >= 50 ? 'Fair' : 'At Risk')),
    systemProtectionEnabled,
    maxShadowPercent,
    lastRestorePointDaysAgo,
    fileHistoryEnabled,
    oneDriveConfigured,
    ledgerHealthy: !ledger.recoveredFromBackup,
    ledgerActiveCount: ledger.activeCount,
    ledgerReversibleCount: ledger.reversibleActiveCount,
    msSettingsUri: 'ms-settings:backup'
  };
}

async function runBackupAndDriverConfidenceCheck(options = {}) {
  const userDataPath = options.userDataPath;
  if (options.rawSnapshot && typeof options.rawSnapshot === 'object') {
    return {
      ok: true,
      backup: evaluateBackupConfidence(options.rawSnapshot.backup || {}, userDataPath),
      drivers: evaluateDriverBiosAge(options.rawSnapshot.drivers || {})
    };
  }
  if (process.platform !== 'win32') {
    return {
      ok: true,
      backup: evaluateBackupConfidence({}, userDataPath),
      drivers: evaluateDriverBiosAge({})
    };
  }

  const psScript = `
$ErrorActionPreference = 'SilentlyContinue'
$bios = Get-CimInstance Win32_BIOS | Select-Object -First 1
$gpu = Get-CimInstance Win32_VideoController | Where-Object { $_.Name -and $_.Name -notmatch 'Microsoft Basic' } | Select-Object -First 1
$isAdmin = ([Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)
$srReg = Get-ItemProperty 'HKLM:\\SOFTWARE\\Microsoft\\Windows NT\\CurrentVersion\\SystemRestore' -ErrorAction SilentlyContinue
$rp = if ($isAdmin) { Get-ComputerRestorePoint -ErrorAction SilentlyContinue | Sort-Object CreationTime -Descending | Select-Object -First 1 } else { $null }
$spEnabled = if ($null -ne $rp) {
  $true
} elseif ($srReg -and $srReg.DisableSR -eq 1) {
  $false
} elseif ($srReg -and $srReg.RPSessionInterval -eq 1) {
  $true
} elseif ($isAdmin) {
  $false
} else {
  $null
}
$daysAgo = $null
if ($rp -and $rp.CreationTime) {
  try {
    $dt = [System.Management.ManagementDateTimeConverter]::ToDateTime($rp.CreationTime)
    $daysAgo = [math]::Floor(((Get-Date) - $dt).TotalDays)
  } catch {}
}
$od = Test-Path 'HKCU:\\Software\\Microsoft\\OneDrive\\Accounts\\Personal'
[PSCustomObject]@{
  backup = @{
    systemProtectionEnabled = $spEnabled
    maxShadowPercent = $null
    lastRestorePointDaysAgo = $daysAgo
    fileHistoryEnabled = $null
    oneDriveConfigured = [bool]$od
  }
  drivers = @{
    gpuDriverDate = if ($gpu -and $gpu.DriverDate) { ([datetime]$gpu.DriverDate).ToString('o') } else { $null }
    biosReleaseDate = if ($bios -and $bios.ReleaseDate) { ([datetime]$bios.ReleaseDate).ToString('o') } else { $null }
  }
} | ConvertTo-Json -Depth 4 -Compress
`;
  try {
    const encoded = Buffer.from(psScript, 'utf16le').toString('base64');
    const { stdout } = await execFileAsync(
      resolveSystemBinary('powershell.exe'),
      ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-EncodedCommand', encoded],
      { timeout: 10000, maxBuffer: 2 * 1024 * 1024, windowsHide: true }
    );
    const parsed = parseLastJsonPayload(String(stdout || ''), {});
    return {
      ok: true,
      backup: evaluateBackupConfidence(parsed?.backup || {}, userDataPath),
      drivers: evaluateDriverBiosAge(parsed?.drivers || {})
    };
  } catch (err) {
    return {
      ok: true,
      backup: evaluateBackupConfidence({}, userDataPath),
      drivers: evaluateDriverBiosAge({}),
      collectorWarning: err?.message || 'Unable to inspect backup/driver confidence.'
    };
  }
}

/**
 * Pure non-nagging maintenance alerts generator.
 * Surfaces actionable items without popup spam.
 */
function generateMaintenanceAlerts(snapshot = {}) {
  const alerts = [];
  const s = snapshot && typeof snapshot === 'object' ? snapshot : {};

  if (typeof s.lastRestorePointDaysAgo === 'number' && s.lastRestorePointDaysAgo > 14) {
    alerts.push({
      id: 'restore-point-stale',
      severity: 'warning',
      title: `Last System Restore Point is ${s.lastRestorePointDaysAgo} days old`,
      detail: 'Creating a fresh restore checkpoint before updates or driver installs keeps rollbacks safe.',
      actionLabel: 'Checkpoints',
      target: { tab: 'checkpoints' }
    });
  }

  if (Array.isArray(s.drives)) {
    for (const d of s.drives) {
      if (typeof d?.freePct === 'number' && d.freePct < 15) {
        alerts.push({
          id: `low-ssd-${String(d.letter || 'drive').toLowerCase().replace(/[^a-z0-9]+/g, '')}`,
          severity: d.freePct < 8 ? 'critical' : 'warning',
          title: `${d.letter || 'Drive'} is low on free space (${d.freePct}% free)`,
          detail: 'Keeping SSDs above 15% free helps maintain write speed and long-term drive health.',
          actionLabel: 'Open Cleaner',
          target: { tab: 'cleaner', subTab: 'quick' }
        });
      }
    }
  }

  if (typeof s.gpuDriverAgeMonths === 'number' && s.gpuDriverAgeMonths >= 9) {
    alerts.push({
      id: 'gpu-driver-age',
      severity: 'info',
      title: `GPU driver is ${s.gpuDriverAgeMonths} months old`,
      detail: 'Check your official GPU vendor portal (NVIDIA, AMD, or Intel) for stable driver updates.',
      actionLabel: 'Review Health',
      target: { tab: 'overview', subTab: 'hardware' }
    });
  }

  if (typeof s.biosAgeMonths === 'number' && s.biosAgeMonths >= 9) {
    alerts.push({
      id: 'bios-age',
      severity: 'info',
      title: `System BIOS is ${s.biosAgeMonths} months old`,
      detail: 'Only update BIOS from your official motherboard/OEM support site when needed for security or stability.',
      actionLabel: 'Review Health',
      target: { tab: 'overview', subTab: 'hardware' }
    });
  }

  if (Number(s.newStartupAppsCount) > 0) {
    alerts.push({
      id: 'startup-new-entries',
      severity: 'warning',
      title: `${s.newStartupAppsCount} new startup item(s) detected`,
      detail: 'Review the Startup Timeline to verify whether recently installed apps should launch at boot.',
      actionLabel: 'View Timeline',
      target: { tab: 'tools', subTab: 'startup' }
    });
  }

  if (s.dnsRevertedToIsp === true) {
    alerts.push({
      id: 'dns-reverted-isp',
      severity: 'info',
      title: 'DNS appears reverted to ISP default',
      detail: 'Your adapter is using automatic ISP DNS instead of your preferred encrypted DoH profile.',
      actionLabel: 'DNS Changer',
      target: { tab: 'dns' }
    });
  }

  const clipsSizeGB = Number(s.gameClipsSizeGB);
  const clipsOldCount = Number(s.gameClipsOlderThan30DaysCount);
  if ((Number.isFinite(clipsSizeGB) && clipsSizeGB >= 10) || (Number.isFinite(clipsOldCount) && clipsOldCount > 0)) {
    alerts.push({
      id: 'game-clips-review',
      severity: 'info',
      title: 'Game captures ready for review',
      detail: Number.isFinite(clipsSizeGB) && clipsSizeGB >= 10
        ? `Captures folder uses ${clipsSizeGB.toFixed(1)} GB — review older clips to free SSD space.`
        : `${clipsOldCount} game clip(s) are older than 30 days.`,
      actionLabel: 'Review Clips',
      target: { tab: 'tools', subTab: 'captures' }
    });
  }

  return alerts;
}

module.exports = {
  OFFICIAL_VENDOR_PORTALS,
  isAllowedVendorUrl,
  parseComponentHealthOutput,
  runReadOnlyComponentHealthCheck,
  evaluateDriverBiosAge,
  evaluateBackupConfidence,
  runBackupAndDriverConfidenceCheck,
  generateMaintenanceAlerts
};
