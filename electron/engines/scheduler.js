const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFile } = require('child_process');
const { runPowerShell, createTtlCache, escapePsSingle } = require('./system-info');
const { buildSafeMemoryTrimPs } = require('./optimizer');
const { PS_PROTECTED_PATH_PATTERN, PS_PROTECTED_PROCESS_PATTERN } = require('./anticheat-guard');
const { resolveSystemBinary, parseLastJsonPayload } = require('./engine-utils');
const appPaths = require('./app-paths');

const taskStatusCache = createTtlCache(15000);

const TASK_NAME = 'SkullNeelMaintenance';
const LEGACY_TASK_NAMES = ['SkullNeelSuiteMaintenance', 'PCCleanerMaintenance'];
const AUTOSTART_TASK_NAME = 'SkullNeelPCSuiteAutoStart';
const MAX_MAINTENANCE_HISTORY = 20;

// Game install library subdirectories (matches active games, not idle desktop OS utilities)
const PS_ACTIVE_GAME_LIBRARY_PATH_PATTERN =
  '(?:[\\\\/](?:steamapps[\\\\/]common|riot\\s*games[\\\\/](?!riot\\s*client)|epic\\s*games[\\\\/](?!launcher)|ea\\s*games|origin\\s*games|ubisoft\\s*game\\s*launcher[\\\\/]games|gog\\s*galaxy[\\\\/]games|xboxgames)[\\\\/])';

function getMaintenanceDir() {
  return appPaths.getMaintenanceDir();
}

function getElevatedMaintenanceScriptsDir() {
  return path.join(
    process.env.ProgramData || process.env.ALLUSERSPROFILE || 'C:\\ProgramData',
    'SkullNeelsPCSuite',
    'scripts'
  );
}

function normalizePathForCompare(p) {
  return path.resolve(String(p || '')).replace(/[\\/]+$/, '').toLowerCase();
}

function isPathInsideDir(targetPath, dirPath) {
  if (!targetPath || !dirPath) return false;
  const resolvedTarget = normalizePathForCompare(targetPath);
  const resolvedDir = normalizePathForCompare(dirPath);
  return resolvedTarget === resolvedDir || resolvedTarget.startsWith(resolvedDir + path.sep);
}

function isUserWritableStagePath(candidatePath) {
  const raw = String(candidatePath || '').trim();
  if (!raw) return false;
  if (/%(?:localappdata|appdata|temp|tmp|userprofile)%/i.test(raw)) return true;

  const userDirs = [
    process.env.LOCALAPPDATA,
    process.env.APPDATA,
    process.env.TEMP,
    process.env.TMP,
    process.env.USERPROFILE,
    os.homedir(),
    os.tmpdir()
  ].filter(Boolean);

  try {
    return userDirs.some((dir) => isPathInsideDir(raw, dir));
  } catch {
    return false;
  }
}

function extractScriptPathFromArgs(argumentsStr) {
  const raw = String(argumentsStr || '');
  const match = /-File\s+(?:"([^"]+)"|'([^']+)'|(\S+))/i.exec(raw);
  return match ? (match[1] || match[2] || match[3] || '') : '';
}

function execIcacls(args) {
  return new Promise((resolve) => {
    execFile(resolveSystemBinary('icacls.exe'), args, { windowsHide: true, timeout: 10000 }, (error, stdout, stderr) => {
      resolve({
        code: error ? (typeof error.code === 'number' ? error.code : 1) : 0,
        stdout: String(stdout || '').trim(),
        stderr: String(stderr || '').trim()
      });
    });
  });
}

/**
 * Verifies that `targetPath` exists, is not a reparse point, has inheritance disabled,
 * is owned by SYSTEM or Administrators, and grants access only to SYSTEM:F, Administrators:F, Users:RX.
 */
async function verifyProtectedAcl(targetPath) {
  if (!targetPath || !fs.existsSync(targetPath)) return false;
  try {
    if (fs.lstatSync(targetPath).isSymbolicLink()) return false;
  } catch {
    return false;
  }

  const safePath = escapePsSingle(path.resolve(targetPath));
  const checkPs = `
    $ErrorActionPreference = 'Stop'
    $p = '${safePath}'
    $item = Get-Item -LiteralPath $p -Force
    if ($item.Attributes -band [System.IO.FileAttributes]::ReparsePoint) {
      Write-Output 'ACL_FAIL:REPARSE'
      exit 0
    }
    $acl = Get-Acl -LiteralPath $p
    if (-not $acl.AreAccessRulesProtected) {
      Write-Output 'ACL_FAIL:INHERITANCE_ENABLED'
      exit 0
    }
    $ownerSid = $acl.GetOwner([System.Security.Principal.SecurityIdentifier]).Value
    if ($ownerSid -notin @('S-1-5-18', 'S-1-5-32-544')) {
      Write-Output "ACL_FAIL:OWNER_$ownerSid"
      exit 0
    }
    $hasSystem = $false
    $hasAdmins = $false
    $hasUsersRx = $false
    $allowedWriteMask = [System.Security.AccessControl.FileSystemRights]::FullControl
    $readExecAllowed = [System.Security.AccessControl.FileSystemRights]::ReadAndExecute -bor [System.Security.AccessControl.FileSystemRights]::Synchronize
    foreach ($rule in $acl.GetAccessRules($true, $true, [System.Security.Principal.SecurityIdentifier])) {
      $sid = $rule.IdentityReference.Value
      if ($rule.AccessControlType -eq [System.Security.AccessControl.AccessControlType]::Deny) {
        Write-Output "ACL_FAIL:DENY_$sid"
        exit 0
      }
      if ($sid -eq 'S-1-5-18') {
        if (($rule.FileSystemRights -band $allowedWriteMask) -eq $allowedWriteMask) { $hasSystem = $true }
      } elseif ($sid -eq 'S-1-5-32-544') {
        if (($rule.FileSystemRights -band $allowedWriteMask) -eq $allowedWriteMask) { $hasAdmins = $true }
      } elseif ($sid -eq 'S-1-5-32-545') {
        $extraBits = $rule.FileSystemRights -band (-bnot $readExecAllowed)
        if ($extraBits -ne 0) {
          Write-Output "ACL_FAIL:USERS_EXTRA_RIGHTS_$($rule.FileSystemRights)"
          exit 0
        }
        if (($rule.FileSystemRights -band [System.Security.AccessControl.FileSystemRights]::ReadAndExecute) -eq [System.Security.AccessControl.FileSystemRights]::ReadAndExecute) {
          $hasUsersRx = $true
        }
      } else {
        Write-Output "ACL_FAIL:UNEXPECTED_SID_$sid"
        exit 0
      }
    }
    if ($hasSystem -and $hasAdmins -and $hasUsersRx) {
      Write-Output 'ACL_OK'
    } else {
      Write-Output "ACL_FAIL:MISSING_REQUIRED_ACES($hasSystem,$hasAdmins,$hasUsersRx)"
    }
  `;

  const res = await runPowerShell(checkPs, { isolated: true, timeoutMs: 10000 });
  return res.code === 0 && res.stdout.trim() === 'ACL_OK';
}

async function applyProtectedAcl(targetPath, isDirectory) {
  const resolved = path.resolve(targetPath);
  const ownerRes = await execIcacls([resolved, '/setowner', '*S-1-5-32-544']);
  if (ownerRes.code !== 0) return false;
  const grantSuffix = isDirectory ? '(OI)(CI)' : '';
  const aclRes = await execIcacls([
    resolved,
    '/inheritance:r',
    '/grant:r', `*S-1-5-18:${grantSuffix}F`,
    '/grant:r', `*S-1-5-32-544:${grantSuffix}F`,
    '/grant:r', `*S-1-5-32-545:${grantSuffix}RX`
  ]);
  if (aclRes.code !== 0) return false;
  return await verifyProtectedAcl(resolved);
}

function getSchedulerConfigPath(userDataPath) {
  return path.join(appPaths.getCanonicalUserDataDir(userDataPath), 'scheduler_config.json');
}

function getLastMaintenancePath(userDataPath) {
  const dir = userDataPath ? path.resolve(userDataPath) : getMaintenanceDir();
  return path.join(dir, 'last_maintenance.json');
}

function getMaintenanceHistoryPath(userDataPath) {
  const dir = userDataPath ? path.resolve(userDataPath) : getMaintenanceDir();
  return path.join(dir, 'maintenance_history.json');
}

function writeJsonAtomicSafe(filePath, data) {
  try {
    const dir = path.dirname(filePath);
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
    if (fs.existsSync(filePath) && fs.lstatSync(filePath).isSymbolicLink()) return false;
    const payload = JSON.stringify(data, null, 2);
    const tmp = `${filePath}.tmp`;
    try {
      fs.writeFileSync(tmp, payload, 'utf8');
      fs.renameSync(tmp, filePath);
    } catch {
      fs.writeFileSync(filePath, payload, 'utf8');
      try { if (fs.existsSync(tmp)) fs.unlinkSync(tmp); } catch {}
    }
    return true;
  } catch {
    return false;
  }
}

function loadSchedulerConfig(userDataPath) {
  try {
    const p = getSchedulerConfigPath(userDataPath);
    if (!fs.existsSync(p)) return null;
    const raw = fs.readFileSync(p, 'utf8').replace(/^\uFEFF/, '').trim();
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return null;
    return {
      enabled: Boolean(parsed.enabled),
      frequency: ['daily', 'weekly', 'onlogon'].includes(parsed.frequency) ? parsed.frequency : 'daily',
      time: /^([01]\d|2[0-3]):([0-5]\d)$/.test(String(parsed.time || '')) ? String(parsed.time) : '09:00',
      elevated: Boolean(parsed.elevated),
      taskName: typeof parsed.taskName === 'string' && parsed.taskName.trim() ? parsed.taskName.trim() : TASK_NAME,
      updatedAt: typeof parsed.updatedAt === 'string' ? parsed.updatedAt : '',
      restoredAt: typeof parsed.restoredAt === 'string' ? parsed.restoredAt : '',
      restoredFromUpdate: Boolean(parsed.restoredFromUpdate)
    };
  } catch {
    return null;
  }
}

function saveSchedulerConfig(partial = {}, userDataPath) {
  const existing = loadSchedulerConfig(userDataPath) || {
    enabled: false,
    frequency: 'daily',
    time: '09:00',
    elevated: false,
    taskName: TASK_NAME,
    updatedAt: '',
    restoredAt: '',
    restoredFromUpdate: false
  };
  const next = {
    ...existing,
    ...(typeof partial.enabled === 'boolean' ? { enabled: partial.enabled } : {}),
    ...(partial.frequency && ['daily', 'weekly', 'onlogon'].includes(partial.frequency) ? { frequency: partial.frequency } : {}),
    ...(partial.time && /^([01]\d|2[0-3]):([0-5]\d)$/.test(String(partial.time)) ? { time: String(partial.time) } : {}),
    ...(typeof partial.elevated === 'boolean' ? { elevated: partial.elevated } : {}),
    ...(typeof partial.taskName === 'string' && partial.taskName.trim() ? { taskName: partial.taskName.trim() } : {}),
    ...(typeof partial.restoredAt === 'string' ? { restoredAt: partial.restoredAt } : {}),
    ...(typeof partial.restoredFromUpdate === 'boolean' ? { restoredFromUpdate: partial.restoredFromUpdate } : {}),
    updatedAt: partial.updatedAt || new Date().toISOString()
  };
  writeJsonAtomicSafe(getSchedulerConfigPath(userDataPath), next);
  return next;
}

function formatBytesCompact(bytes) {
  const b = Math.max(0, Number(bytes) || 0);
  if (b >= 1024 ** 3) return `${(b / (1024 ** 3)).toFixed(2)} GB`;
  if (b >= 1024 ** 2) return `${(b / (1024 ** 2)).toFixed(1)} MB`;
  if (b >= 1024) return `${(b / 1024).toFixed(1)} KB`;
  return `${Math.round(b)} B`;
}

function normalizeMaintenanceRunEntry(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const ranAt = typeof raw.ranAt === 'string' ? raw.ranAt.trim() : '';
  if (!ranAt) return null;
  const skippedTrim = Boolean(raw.skippedTrim);
  const skipReason = typeof raw.skipReason === 'string' && raw.skipReason.trim()
    ? raw.skipReason.trim()
    : (skippedTrim ? 'game_or_fullscreen_active' : 'none');
  const status = typeof raw.status === 'string' && raw.status.trim()
    ? raw.status.trim()
    : (skippedTrim ? 'completed_trim_skipped' : 'completed');
  return {
    ranAt,
    startedAt: typeof raw.startedAt === 'string' ? raw.startedAt.trim() : ranAt,
    durationMs: Math.max(0, Number(raw.durationMs) || 0),
    trimmedProcs: Math.max(0, Number(raw.trimmedProcs) || 0),
    tempSweptItems: Math.max(0, Number(raw.tempSweptItems) || 0),
    freedBytes: Math.max(0, Number(raw.freedBytes) || 0),
    tempErrors: Math.max(0, Number(raw.tempErrors) || 0),
    skippedTrim,
    skipReason,
    status
  };
}

function readJsonEntryFile(filePath) {
  try {
    if (!filePath || !fs.existsSync(filePath)) return null;
    if (fs.lstatSync(filePath).isSymbolicLink()) return null;
    const raw = fs.readFileSync(filePath, 'utf8').replace(/^\uFEFF/, '').trim();
    if (!raw) return null;
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

function getElevatedMaintenanceParentDir() {
  return path.dirname(getElevatedMaintenanceScriptsDir());
}

function readLastMaintenanceSummary(userDataPath) {
  const candidates = [getLastMaintenancePath(userDataPath)];
  if (!userDataPath) {
    candidates.push(path.join(getElevatedMaintenanceParentDir(), 'last_maintenance.json'));
  }
  const normalized = [];
  for (const p of candidates) {
    const parsed = readJsonEntryFile(p);
    const norm = parsed ? normalizeMaintenanceRunEntry(parsed) : null;
    if (norm) normalized.push(norm);
  }
  if (normalized.length === 0) return null;
  normalized.sort((a, b) => Date.parse(b.ranAt || 0) - Date.parse(a.ranAt || 0));
  return normalized[0];
}

function readMaintenanceHistory(userDataPath) {
  const entries = [];
  const seen = new Set();
  const histCandidates = [getMaintenanceHistoryPath(userDataPath)];
  if (!userDataPath) {
    histCandidates.push(path.join(getElevatedMaintenanceParentDir(), 'maintenance_history.json'));
  }
  for (const histPath of histCandidates) {
    const parsed = readJsonEntryFile(histPath);
    if (!parsed) continue;
    const arr = Array.isArray(parsed) ? parsed : [parsed];
    for (const item of arr) {
      const norm = normalizeMaintenanceRunEntry(item);
      if (norm && !seen.has(norm.ranAt)) {
        seen.add(norm.ranAt);
        entries.push(norm);
      }
    }
  }

  const latest = readLastMaintenanceSummary(userDataPath);
  if (latest && !seen.has(latest.ranAt)) {
    entries.unshift(latest);
  }

  return entries
    .sort((a, b) => Date.parse(b.ranAt || 0) - Date.parse(a.ranAt || 0))
    .slice(0, MAX_MAINTENANCE_HISTORY);
}

function formatSkipReasonLabel(skipReason) {
  switch (String(skipReason || '').toLowerCase()) {
    case 'gaming_ultra_mode':
      return 'Gaming Ultra Mode active';
    case 'fullscreen_app':
      return 'Fullscreen app/game active';
    case 'anticheat_or_game_running':
      return 'Protected game or anti-cheat active';
    case 'game_or_fullscreen_active':
      return 'Game or fullscreen app active';
    default:
      return '';
  }
}

function formatMaintenanceRunNotification(summary) {
  const norm = normalizeMaintenanceRunEntry(summary);
  if (!norm) return null;
  const freedText = formatBytesCompact(norm.freedBytes);
  const skipLabel = formatSkipReasonLabel(norm.skipReason);
  const isError = norm.status === 'error';
  const title = isError
    ? 'Scheduled Maintenance Completed With Warnings'
    : 'Scheduled Maintenance Completed';

  const parts = [];
  if (norm.tempSweptItems > 0) {
    parts.push(`Swept ${norm.tempSweptItems} temp item${norm.tempSweptItems === 1 ? '' : 's'}${norm.freedBytes > 0 ? ` (${freedText} freed)` : ''}`);
  } else {
    parts.push('Temp folder already clean');
  }
  if (norm.skippedTrim) {
    parts.push(`RAM trim skipped (${skipLabel || 'game/fullscreen guard active'})`);
  } else {
    parts.push(`trimmed ${norm.trimmedProcs} idle process${norm.trimmedProcs === 1 ? '' : 'es'}`);
  }
  const body = `${parts.join(' • ')}.`;

  return {
    ...norm,
    title,
    body,
    freedText,
    skipReasonLabel: skipLabel,
    statusLabel: isError ? 'WARNING' : (norm.skippedTrim ? 'TRIM SKIPPED' : 'COMPLETED')
  };
}

async function registerInteractiveTaskPs({
  taskName,
  triggerPs,
  execute,
  argumentsStr = '',
  workingDir = '',
  runLevel = 'Limited',
  fallbackToLimited = false,
  executionTimeLimitPs = '([TimeSpan]::FromMinutes(10))'
}) {
  const normalizedLevel = runLevel === 'Highest' ? 'Highest' : 'Limited';
  const safeName = escapePsSingle(taskName);
  const safeExe = escapePsSingle(execute);
  const safeArgs = escapePsSingle(argumentsStr);
  const safeDir = workingDir ? escapePsSingle(workingDir) : '';
  const safeTimeLimit = typeof executionTimeLimitPs === 'string' && executionTimeLimitPs.trim()
    ? executionTimeLimitPs.trim()
    : '([TimeSpan]::FromMinutes(10))';

  if (normalizedLevel === 'Highest') {
    const scriptTarget = extractScriptPathFromArgs(argumentsStr);
    const hasUserWritableTarget =
      isUserWritableStagePath(execute) ||
      isUserWritableStagePath(scriptTarget) ||
      isUserWritableStagePath(workingDir);

    if (hasUserWritableTarget) {
      return {
        code: 1,
        stdout: '',
        stderr: 'Security policy violation: refusing RunLevel Highest pointing to user-writable path.'
      };
    }

    if (taskName === TASK_NAME) {
      const elevatedDir = getElevatedMaintenanceScriptsDir();
      const parentDir = path.dirname(elevatedDir);
      if (!scriptTarget || !isPathInsideDir(scriptTarget, elevatedDir)) {
        return {
          code: 1,
          stdout: '',
          stderr: 'Security policy violation: elevated maintenance script must reside in ProgramData scripts directory.'
        };
      }
      const parentAclOk = await verifyProtectedAcl(parentDir);
      const dirAclOk = await verifyProtectedAcl(elevatedDir);
      const fileAclOk = await verifyProtectedAcl(scriptTarget);
      if (!parentAclOk || !dirAclOk || !fileAclOk) {
        return {
          code: 1,
          stdout: '',
          stderr: 'Security policy violation: elevated maintenance script ACL verification failed.'
        };
      }
    }
  }

  const buildScript = (effectiveLevel) => `
    $ErrorActionPreference = 'Stop'
    $userId = [System.Security.Principal.WindowsIdentity]::GetCurrent().Name
    $actionArgs = '${safeArgs}'
    $workDir = '${safeDir}'
    if ([string]::IsNullOrWhiteSpace($actionArgs)) {
      if ([string]::IsNullOrWhiteSpace($workDir)) {
        $action = New-ScheduledTaskAction -Execute '${safeExe}'
      } else {
        $action = New-ScheduledTaskAction -Execute '${safeExe}' -WorkingDirectory $workDir
      }
    } else {
      if ([string]::IsNullOrWhiteSpace($workDir)) {
        $action = New-ScheduledTaskAction -Execute '${safeExe}' -Argument $actionArgs
      } else {
        $action = New-ScheduledTaskAction -Execute '${safeExe}' -Argument $actionArgs -WorkingDirectory $workDir
      }
    }
    ${triggerPs}
    $principal = New-ScheduledTaskPrincipal -UserId $userId -LogonType Interactive -RunLevel ${effectiveLevel}
    $settings = New-ScheduledTaskSettingsSet -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -StartWhenAvailable -ExecutionTimeLimit ${safeTimeLimit} -MultipleInstances IgnoreNew
    Register-ScheduledTask -TaskName '${safeName}' -Action $action -Trigger $trigger -Principal $principal -Settings $settings -Force | Out-Null
    Write-Output 'TASK_REG_OK'
  `;

  let res = await runPowerShell(buildScript(normalizedLevel), { timeoutMs: 15000 });
  if (normalizedLevel === 'Highest' && (res.code !== 0 || !res.stdout.includes('TASK_REG_OK')) && fallbackToLimited) {
    res = await runPowerShell(buildScript('Limited'), { timeoutMs: 15000 });
  }
  return res;
}

async function unregisterTaskCleanly(taskName) {
  const safeName = escapePsSingle(taskName);
  await runPowerShell(
    `Unregister-ScheduledTask -TaskName '${safeName}' -Confirm:$false -ErrorAction SilentlyContinue`,
    { timeoutMs: 8000 }
  ).catch(() => {});
  return await execSchtasks(['/delete', '/tn', taskName, '/f']);
}

function execSchtasks(args) {
  return new Promise((resolve) => {
    execFile(resolveSystemBinary('schtasks.exe'), args, { windowsHide: true, timeout: 15000 }, (error, stdout, stderr) => {
      resolve({
        code: error ? (typeof error.code === 'number' ? error.code : 1) : 0,
        stdout: String(stdout || '').trim(),
        stderr: String(stderr || '').trim()
      });
    });
  });
}

function buildMaintenanceScriptBody(options = {}) {
  const baseDir = options.maintenanceDir ? path.resolve(options.maintenanceDir) : getMaintenanceDir();
  const logPath = path.join(baseDir, 'last_maintenance.json');
  const historyPath = path.join(baseDir, 'maintenance_history.json');
  const safeLogPath = escapePsSingle(logPath);
  const safeHistoryPath = escapePsSingle(historyPath);
  const safePowercfg = escapePsSingle(resolveSystemBinary('powercfg.exe'));
  const trimExePath = options.trimExePath
    ? path.resolve(options.trimExePath)
    : path.join(__dirname, '..', 'native', 'sn_telemetry.exe');
  const trimExeSha256 = options.trimExeSha256 || (() => {
    try {
      const shaFile = path.join(__dirname, '..', 'native', 'sn_telemetry.sha256');
      if (fs.existsSync(shaFile)) {
        const digest = fs.readFileSync(shaFile, 'utf8').trim().toLowerCase();
        if (/^[a-f0-9]{64}$/.test(digest)) return digest;
      }
    } catch {}
    return '';
  })();
  const safeTrimExe = escapePsSingle(trimExePath);
  const safeTrimSha = escapePsSingle(trimExeSha256);
  const trimBlock = buildSafeMemoryTrimPs({ countVar: '$trimCnt' });
  return `# SkullNeel's PC Suite - Silent Maintenance Script
$ErrorActionPreference = 'SilentlyContinue'
$runStarted = Get-Date
[System.GC]::Collect()
$trimCnt = 0
$tempCnt = 0
$tempErrCnt = 0
$freedBytes = [int64]0
$skipTrim = $false
$skipReason = 'none'
try {
  $scheme = (& '${safePowercfg}' /getactivescheme | Out-String)
  $isUltPower = $scheme -match 'e9a42b02-d5df-448d-aa00-03f14749eb61|8c5e7fda-e8bf-4a96-9a85-a6e23a8c635c'
  $guMarker = Get-ItemProperty -Path 'HKCU:\\Software\\SkullNeelsPCSuite' -Name 'GamingUltraFallback' -ErrorAction SilentlyContinue
  $hasPowerFallback = $guMarker -and $guMarker.GamingUltraFallback -eq 1
  $netProp = Get-ItemProperty -Path 'HKLM:\\SOFTWARE\\Microsoft\\Windows NT\\CurrentVersion\\Multimedia\\SystemProfile' -Name 'NetworkThrottlingIndex' -ErrorAction SilentlyContinue
  $isNetThrottled = $netProp -and ($netProp.NetworkThrottlingIndex -eq [uint32]::MaxValue -or $netProp.NetworkThrottlingIndex -eq 4294967295 -or $netProp.NetworkThrottlingIndex -eq -1)
  if (($isUltPower -or $hasPowerFallback) -and $isNetThrottled) { $skipTrim = $true; $skipReason = 'gaming_ultra_mode' }
} catch {
  $skipTrim = $true
  $skipReason = 'fullscreen_guard_failed'
}
if (-not $skipTrim) {
  try {
    if (-not ([System.Management.Automation.PSTypeName]'SnFullscreenGuard').Type) {
      Add-Type -TypeDefinition @"
using System;
using System.Runtime.InteropServices;
using System.Text;

public class SnFullscreenGuard {
    [StructLayout(LayoutKind.Sequential)]
    public struct RECT { public int Left, Top, Right, Bottom; }

    [StructLayout(LayoutKind.Sequential)]
    public struct MONITORINFO {
        public int cbSize;
        public RECT rcMonitor;
        public RECT rcWork;
        public uint dwFlags;
    }

    [DllImport("shell32.dll")]
    public static extern int SHQueryUserNotificationState(out int pquns);
    [DllImport("user32.dll")]
    public static extern IntPtr GetForegroundWindow();
    [DllImport("user32.dll")]
    public static extern bool IsWindowVisible(IntPtr hWnd);
    [DllImport("user32.dll")]
    public static extern bool IsIconic(IntPtr hWnd);
    [DllImport("user32.dll", CharSet = CharSet.Unicode)]
    public static extern int GetClassNameW(IntPtr hWnd, StringBuilder lpClassName, int nMaxCount);
    [DllImport("user32.dll")]
    public static extern bool GetWindowRect(IntPtr hWnd, out RECT lpRect);
    [DllImport("user32.dll")]
    public static extern IntPtr MonitorFromWindow(IntPtr hwnd, uint dwFlags);
    [DllImport("user32.dll", CharSet = CharSet.Unicode)]
    public static extern bool GetMonitorInfoW(IntPtr hMonitor, ref MONITORINFO lpmi);
    [DllImport("user32.dll")]
    public static extern uint GetWindowThreadProcessId(IntPtr hWnd, out uint pid);

    public static bool IsFullscreenAppActive() {
        int qstate = 0;
        if (SHQueryUserNotificationState(out qstate) == 0) {
            if (qstate == 2 || qstate == 3 || qstate == 4) return true;
        }
        IntPtr fg = GetForegroundWindow();
        if (fg == IntPtr.Zero || !IsWindowVisible(fg) || IsIconic(fg)) return false;
        StringBuilder cls = new StringBuilder(64);
        if (GetClassNameW(fg, cls, cls.Capacity) > 0) {
            string cn = cls.ToString();
            if (cn == "Progman" || cn == "WorkerW" || cn == "Shell_TrayWnd" || cn == "Shell_SecondaryTrayWnd") return false;
        }
        RECT wr;
        if (!GetWindowRect(fg, out wr)) return false;
        IntPtr mon = MonitorFromWindow(fg, 2);
        if (mon == IntPtr.Zero) return false;
        MONITORINFO mi = new MONITORINFO();
        mi.cbSize = Marshal.SizeOf(typeof(MONITORINFO));
        if (!GetMonitorInfoW(mon, ref mi)) return false;
        return wr.Left <= mi.rcMonitor.Left + 2 &&
               wr.Top <= mi.rcMonitor.Top + 2 &&
               wr.Right >= mi.rcMonitor.Right - 2 &&
               wr.Bottom >= mi.rcMonitor.Bottom - 2;
    }

    public static int GetForegroundPidSafe() {
        IntPtr fg = GetForegroundWindow();
        if (fg == IntPtr.Zero) return 0;
        uint pid = 0;
        GetWindowThreadProcessId(fg, out pid);
        return (int)pid;
    }
}
"@ -ErrorAction Stop
    }
    if ([SnFullscreenGuard]::IsFullscreenAppActive()) { $skipTrim = $true; $skipReason = 'fullscreen_app' }
  } catch {
    $skipTrim = $true
    $skipReason = 'fullscreen_guard_failed'
  }
}
if (-not $skipTrim) {
  try {
    $acGamingProcPattern = '${PS_PROTECTED_PROCESS_PATTERN}'
    $acGameLibPattern = '${PS_ACTIVE_GAME_LIBRARY_PATH_PATTERN}'
    $acProtectedPathPattern = '${PS_PROTECTED_PATH_PATTERN}'
    $runningAc = Get-Process -ErrorAction SilentlyContinue | Where-Object { $_.ProcessName -match $acGamingProcPattern } | Select-Object -First 1
    if ($runningAc) {
      $skipTrim = $true
      $skipReason = 'anticheat_or_game_running'
    } else {
      $fgPid = [SnFullscreenGuard]::GetForegroundPidSafe()
      $procs = Get-CimInstance Win32_Process -Property ProcessId,Name,ExecutablePath -ErrorAction SilentlyContinue
      foreach ($p in $procs) {
        $exePath = [string]$p.ExecutablePath
        $pName = [string]($p.Name -replace '\\.exe$', '')
        if ($pName -match $acGamingProcPattern) { $skipTrim = $true; $skipReason = 'anticheat_or_game_running'; break }
        if (-not [string]::IsNullOrWhiteSpace($exePath)) {
          if ($exePath -match $acGameLibPattern) { $skipTrim = $true; $skipReason = 'anticheat_or_game_running'; break }
          if ($fgPid -gt 0 -and [int]$p.ProcessId -eq $fgPid -and $exePath -match $acProtectedPathPattern -and $exePath -notmatch 'windows[\\\\/](?:system32|syswow64)(?:[\\\\/]|$)') {
            $skipTrim = $true; $skipReason = 'anticheat_or_game_running'; break
          }
        }
      }
    }
  } catch {
    $skipTrim = $true
    $skipReason = 'fullscreen_guard_failed'
  }
}
if (-not $skipTrim) {
  try {
    $trimmedWithNative = $false
    $trimExe = '${safeTrimExe}'
    $expectedSha = '${safeTrimSha}'
    if ($trimExe -and $expectedSha -and (Test-Path -LiteralPath $trimExe)) {
      $actualSha = (Get-FileHash -LiteralPath $trimExe -Algorithm SHA256 -ErrorAction Stop).Hash.ToLowerInvariant()
      if ($actualSha -eq $expectedSha) {
        $trimOut = (& $trimExe --trim-ram 2>$null | Out-String)
        $trimMatch = [regex]::Match($trimOut, '"trimmed"\s*:\s*(\d+)')
        if ($trimMatch.Success) {
          $trimCnt = [int]$trimMatch.Groups[1].Value
          $trimmedWithNative = $true
        }
      }
    }
    if (-not $trimmedWithNative) {
${trimBlock}
    }
  } catch {}
}
$acProtectedPathPattern = '${PS_PROTECTED_PATH_PATTERN}'
if ($env:TEMP -and (Test-Path -LiteralPath $env:TEMP)) {
  $tempRootItem = Get-Item -LiteralPath $env:TEMP -Force -ErrorAction SilentlyContinue
  if ($tempRootItem -and -not ($tempRootItem.Attributes -band [System.IO.FileAttributes]::ReparsePoint)) {
    $stack = New-Object System.Collections.Generic.Stack[string]
    $dirsToPrune = New-Object System.Collections.Generic.List[string]
    $stack.Push($tempRootItem.FullName)
    $isRootPass = $true
    while ($stack.Count -gt 0) {
      $curDir = $stack.Pop()
      $children = Get-ChildItem -LiteralPath $curDir -Force -ErrorAction SilentlyContinue
      foreach ($child in $children) {
        if ($isRootPass -and ($child.Name -eq 'pccleaner_scripts' -or $child.Name -like 'sn-ps-*')) { continue }
        if ($child.Attributes -band [System.IO.FileAttributes]::ReparsePoint) { continue }
        if ($child.Name -match $acProtectedPathPattern -or $child.FullName -match $acProtectedPathPattern) { continue }
        if ($child.PSIsContainer) {
          $stack.Push($child.FullName)
          $dirsToPrune.Add($child.FullName)
        } else {
          try {
            $itemSize = [int64]$child.Length
            [System.IO.File]::SetAttributes($child.FullName, [System.IO.FileAttributes]::Normal)
            Remove-Item -LiteralPath $child.FullName -Force -ErrorAction Stop
            $tempCnt++
            $freedBytes += $itemSize
          } catch {
            $tempErrCnt++
          }
        }
      }
      $isRootPass = $false
    }
    for ($di = $dirsToPrune.Count - 1; $di -ge 0; $di--) {
      try {
        $dirPath = $dirsToPrune[$di]
        $dItem = Get-Item -LiteralPath $dirPath -Force -ErrorAction SilentlyContinue
        if ($dItem -and -not ($dItem.Attributes -band [System.IO.FileAttributes]::ReparsePoint)) {
          $remaining = Get-ChildItem -LiteralPath $dirPath -Force -ErrorAction SilentlyContinue | Select-Object -First 1
          if (-not $remaining) {
            Remove-Item -LiteralPath $dirPath -Force -ErrorAction Stop
          }
        }
      } catch {}
    }
  }
}
try {
  $logTarget = '${safeLogPath}'
  $histTarget = '${safeHistoryPath}'
  $logDir = Split-Path -Parent $logTarget
  if ($logDir -and -not (Test-Path -LiteralPath $logDir)) {
    New-Item -ItemType Directory -Path $logDir -Force | Out-Null
  }
  $runFinished = Get-Date
  $durationMs = [int][Math]::Max(0, ($runFinished - $runStarted).TotalMilliseconds)
  $statusStr = if ($skipTrim) { 'completed_trim_skipped' } else { 'completed' }
  $entry = [PSCustomObject]@{
    startedAt = $runStarted.ToString('o')
    ranAt = $runFinished.ToString('o')
    durationMs = $durationMs
    trimmedProcs = $trimCnt
    tempSweptItems = $tempCnt
    freedBytes = $freedBytes
    tempErrors = $tempErrCnt
    skippedTrim = $skipTrim
    skipReason = $skipReason
    status = $statusStr
  }
  $existingLog = Get-Item -LiteralPath $logTarget -Force -ErrorAction SilentlyContinue
  if (-not ($existingLog -and ($existingLog.Attributes -band [System.IO.FileAttributes]::ReparsePoint))) {
    $tmpLog = "$logTarget.tmp"
    $entry | ConvertTo-Json -Compress | Set-Content -LiteralPath $tmpLog -Encoding UTF8
    Move-Item -LiteralPath $tmpLog -Destination $logTarget -Force
  }
  $existingHist = Get-Item -LiteralPath $histTarget -Force -ErrorAction SilentlyContinue
  if (-not ($existingHist -and ($existingHist.Attributes -band [System.IO.FileAttributes]::ReparsePoint))) {
    $histList = @()
    if (Test-Path -LiteralPath $histTarget) {
      try {
        $prev = Get-Content -LiteralPath $histTarget -Raw -ErrorAction SilentlyContinue | ConvertFrom-Json
        if ($prev -is [System.Array]) { $histList = @($prev) } elseif ($prev) { $histList = @($prev) }
      } catch { $histList = @() }
    }
    $merged = @($entry) + @($histList | Select-Object -First ${MAX_MAINTENANCE_HISTORY - 1})
    $tmpHist = "$histTarget.tmp"
    ConvertTo-Json -InputObject $merged -Compress | Set-Content -LiteralPath $tmpHist -Encoding UTF8
    Move-Item -LiteralPath $tmpHist -Destination $histTarget -Force
  }
} catch {}
`;
}

async function ensureMaintenanceScript({ elevated = false } = {}) {
  if (!elevated) {
    const scriptBody = buildMaintenanceScriptBody({ elevated: false });
    const baseDir = getMaintenanceDir();
    fs.mkdirSync(baseDir, { recursive: true });
    const scriptPath = path.join(baseDir, 'silent_maintenance.ps1');
    fs.writeFileSync(scriptPath, scriptBody, 'utf8');
    return scriptPath;
  }

  const scriptsDir = getElevatedMaintenanceScriptsDir();
  const parentDir = path.dirname(scriptsDir);
  if (fs.existsSync(parentDir) && fs.lstatSync(parentDir).isSymbolicLink()) {
    throw new Error('Refusing elevated script directory: parent directory is a symlink/reparse point.');
  }
  fs.mkdirSync(parentDir, { recursive: true });
  const parentAclOk = await applyProtectedAcl(parentDir, true);
  if (!parentAclOk) {
    throw new Error('Failed to enforce protected ACLs (SYSTEM:F, Administrators:F, Users:RX) on ProgramData parent directory.');
  }

  if (fs.existsSync(scriptsDir) && fs.lstatSync(scriptsDir).isSymbolicLink()) {
    throw new Error('Refusing elevated script directory: scripts directory is a symlink/reparse point.');
  }
  fs.mkdirSync(scriptsDir, { recursive: true });
  const dirAclOk = await applyProtectedAcl(scriptsDir, true);
  if (!dirAclOk) {
    throw new Error('Failed to enforce protected ACLs (SYSTEM:F, Administrators:F, Users:RX) on ProgramData scripts directory.');
  }

  const scriptBody = buildMaintenanceScriptBody({ elevated: true, maintenanceDir: parentDir });
  const scriptPath = path.join(scriptsDir, 'silent_maintenance.ps1');
  if (fs.existsSync(scriptPath) && fs.lstatSync(scriptPath).isSymbolicLink()) {
    throw new Error('Refusing elevated script file: target is a symlink/reparse point.');
  }
  fs.writeFileSync(scriptPath, scriptBody, 'utf8');
  const fileAclOk = await applyProtectedAcl(scriptPath, false);
  if (!fileAclOk) {
    try { fs.unlinkSync(scriptPath); } catch {}
    throw new Error('Failed to enforce protected ACLs on elevated maintenance script.');
  }
  return scriptPath;
}

function parseSchtasksListOutput(stdout, taskName = TASK_NAME) {
  const text = String(stdout || '').trim();
  if (!text || /ERROR:\s*The system cannot find/i.test(text)) return null;
  const fields = {};
  for (const rawLine of text.split(/\r?\n/)) {
    const idx = rawLine.indexOf(':');
    if (idx <= 0) continue;
    const key = rawLine.slice(0, idx).trim().toLowerCase();
    const val = rawLine.slice(idx + 1).trim();
    if (key && !(key in fields)) fields[key] = val;
  }
  if (!fields['taskname'] && !fields['status'] && !fields['task to run']) {
    return null;
  }
  const schedType = String(fields['schedule type'] || '').toLowerCase();
  const freq = schedType.includes('logon')
    ? 'onlogon'
    : (schedType.includes('week') ? 'weekly' : 'daily');
  const startTimeRaw = String(fields['start time'] || '');
  let timeStr = '';
  const m24 = startTimeRaw.match(/^(\d{1,2}):(\d{2})(?::\d{2})?(?:\s*(AM|PM))?$/i);
  if (m24) {
    let hh = Number(m24[1]);
    const mm = m24[2];
    const ampm = (m24[3] || '').toUpperCase();
    if (ampm === 'PM' && hh < 12) hh += 12;
    if (ampm === 'AM' && hh === 12) hh = 0;
    if (hh >= 0 && hh <= 23) {
      timeStr = `${String(hh).padStart(2, '0')}:${mm}`;
    }
  }
  const taskToRun = String(fields['task to run'] || '');
  const lastResultNum = Number(fields['last result']);
  const runAs = String(fields['run level'] || '').toLowerCase();
  return {
    exists: true,
    state: String(fields['status'] || 'Ready'),
    taskName: String(fields['taskname'] || taskName).replace(/^\\+/, ''),
    frequency: freq,
    time: timeStr,
    runLevel: runAs.includes('highest') ? 'Highest' : 'Limited',
    actionExecute: taskToRun.split(/\s+/)[0] || '',
    actionArguments: taskToRun,
    lastRunTime: fields['last run time'] && fields['last run time'] !== 'N/A' ? fields['last run time'] : null,
    nextRunTime: fields['next run time'] && fields['next run time'] !== 'N/A' ? fields['next run time'] : null,
    lastTaskResult: Number.isFinite(lastResultNum) ? lastResultNum : null
  };
}

/**
 * Checks if the automated maintenance scheduled task is registered using fast Schedule.Service COM (~35ms)
 * with Get-ScheduledTask + schtasks.exe fallbacks and 15s TTL cache invalidated on writes.
 */
async function getScheduledTaskStatus(taskName = TASK_NAME, options = {}) {
  const userDataPath = options.userDataPath;
  const loader = async () => {
    const safeName = escapePsSingle(taskName);
    const script = `
      $ErrorActionPreference = 'SilentlyContinue'
      $usedCom = $false
      try {
        $ss = New-Object -ComObject Schedule.Service
        $ss.Connect()
        $usedCom = $true
        $task = $null
        try { $task = $ss.GetFolder('\\').GetTask('${safeName}') } catch {}
        if ($task) {
          $stateMap = @{ 1 = 'Disabled'; 2 = 'Queued'; 3 = 'Ready'; 4 = 'Running' }
          $stateStr = if ($stateMap.ContainsKey([int]$task.State)) { $stateMap[[int]$task.State] } else { 'Unknown' }
          $def = $task.Definition
          $freq = 'daily'
          $timeStr = ''
          if ($def -and $def.Triggers.Count -gt 0) {
            $tr = $def.Triggers.Item(1)
            $tt = [int]$tr.Type
            if ($tt -eq 9) { $freq = 'onlogon' }
            elseif ($tt -eq 3) { $freq = 'weekly' }
            if ($tr.StartBoundary -match 'T(\\d{2}:\\d{2})') { $timeStr = $Matches[1] }
          }
          $actExec = ''
          $actArgs = ''
          if ($def -and $def.Actions.Count -gt 0) {
            try {
              $act = $def.Actions.Item(1)
              $actExec = [string]$act.Path
              $actArgs = [string]$act.Arguments
            } catch {}
          }
          $rl = 'Limited'
          if ($def -and $def.Principal -and [int]$def.Principal.RunLevel -eq 1) { $rl = 'Highest' }
          $lastRun = if ($task.LastRunTime -and $task.LastRunTime.Year -ge 2000) { $task.LastRunTime.ToString('o') } else { '' }
          $nextRun = if ($task.NextRunTime -and $task.NextRunTime.Year -ge 2000) { $task.NextRunTime.ToString('o') } else { '' }
          [PSCustomObject]@{
            Exists = $true
            State = $stateStr
            TaskName = $task.Name
            Frequency = $freq
            Time = $timeStr
            RunLevel = $rl
            ActionExecute = $actExec
            ActionArguments = $actArgs
            LastRunTime = $lastRun
            NextRunTime = $nextRun
            LastTaskResult = [int]$task.LastTaskResult
          } | ConvertTo-Json -Compress
        } else {
          '{"Exists":false}'
        }
      } catch {}
      if (-not $usedCom) {
        $task = Get-ScheduledTask -TaskName '${safeName}' -ErrorAction SilentlyContinue
        if ($task) {
          $info = $task | Get-ScheduledTaskInfo -ErrorAction SilentlyContinue
          $tr = $task.Triggers | Select-Object -First 1
          $trClass = if ($tr) { $tr.CimClass.CimClassName } else { '' }
          $freq = if ($trClass -match 'Logon') { 'onlogon' } elseif ($trClass -match 'Weekly') { 'weekly' } else { 'daily' }
          $timeStr = ''
          if ($tr -and $tr.StartBoundary -match 'T(\\d{2}:\\d{2})') { $timeStr = $Matches[1] }
          $act = $task.Actions | Select-Object -First 1
          $actExec = if ($act) { [string]$act.Execute } else { '' }
          $actArgs = if ($act) { [string]$act.Arguments } else { '' }
          $lastRun = if ($info -and $info.LastRunTime -and $info.LastRunTime.Year -ge 2000) { $info.LastRunTime.ToString('o') } else { '' }
          $nextRun = if ($info -and $info.NextRunTime -and $info.NextRunTime.Year -ge 2000) { $info.NextRunTime.ToString('o') } else { '' }
          $lastRes = if ($info) { [int]$info.LastTaskResult } else { 0 }
          [PSCustomObject]@{
            Exists = $true
            State = $task.State.ToString()
            TaskName = $task.TaskName
            Frequency = $freq
            Time = $timeStr
            RunLevel = $task.Principal.RunLevel.ToString()
            ActionExecute = $actExec
            ActionArguments = $actArgs
            LastRunTime = $lastRun
            NextRunTime = $nextRun
            LastTaskResult = $lastRes
          } | ConvertTo-Json -Compress
        } else {
          '{"Exists":false}'
        }
      }
    `;

    const lastSummary = readLastMaintenanceSummary(userDataPath);
    const history = readMaintenanceHistory(userDataPath);
    const savedConfig = loadSchedulerConfig(userDataPath);
    const baseMeta = {
      lastSummary,
      history,
      savedConfig,
      restoredAfterUpdate: Boolean(savedConfig?.restoredFromUpdate)
    };

    const res = await runPowerShell(script, { timeoutMs: 12000 });
    if (res.stdout) {
      try {
        const data = parseLastJsonPayload(res.stdout, null);
        if (data && data.Exists) {
          return {
            exists: true,
            state: String(data.State || 'Unknown'),
            taskName: String(data.TaskName || taskName),
            frequency: String(data.Frequency || savedConfig?.frequency || 'daily'),
            time: String(data.Time || savedConfig?.time || ''),
            runLevel: String(data.RunLevel || ''),
            actionExecute: String(data.ActionExecute || ''),
            actionArguments: String(data.ActionArguments || ''),
            lastRunTime: data.LastRunTime || null,
            nextRunTime: data.NextRunTime || null,
            lastTaskResult: typeof data.LastTaskResult === 'number' ? data.LastTaskResult : null,
            ...baseMeta
          };
        }
      } catch {}
    }

    // Fallback: query via schtasks.exe in case COM / ScheduledTasks cmdlets are restricted on this PC
    try {
      const schRes = await execSchtasks(['/Query', '/TN', taskName, '/FO', 'LIST', '/V']);
      if (schRes.code === 0 && schRes.stdout) {
        const parsed = parseSchtasksListOutput(schRes.stdout, taskName);
        if (parsed && parsed.exists) {
          return {
            ...parsed,
            frequency: parsed.frequency || savedConfig?.frequency || 'daily',
            time: parsed.time || savedConfig?.time || '',
            ...baseMeta
          };
        }
      }
    } catch {}

    return {
      exists: false,
      taskName,
      frequency: savedConfig?.frequency || 'daily',
      time: savedConfig?.time || '09:00',
      ...baseMeta
    };
  };
  return (taskName === TASK_NAME && !userDataPath) ? await taskStatusCache.getOrLoad(loader) : await loader();
}

/**
 * Registers or updates a Windows Scheduled Task for silent maintenance (RAM flush & temp sweep).
 * Defaults to RunLevel Limited; elevated tasks strictly store scripts in Admin-owned ProgramData with verified ACLs.
 * Persists schedule configuration in canonical scheduler_config.json so updates never lose schedules.
 * @param {string} frequency - 'daily', 'weekly', or 'onlogon'
 * @param {string} time - '09:00' (24-hr format)
 */
async function createScheduledTask(frequency = 'daily', time = '09:00', taskName = TASK_NAME, options = {}) {
  const safeTime = /^([01]\d|2[0-3]):([0-5]\d)$/.test(String(time || '').trim()) ? String(time).trim() : '09:00';
  const normFreq = ['daily', 'weekly', 'onlogon'].includes(frequency) ? frequency : 'daily';
  const safeTaskName = (typeof taskName === 'string' && taskName.trim()) ? taskName.trim() : TASK_NAME;
  const useElevated = Boolean(options && options.elevated);

  let scriptPath;
  try {
    scriptPath = await ensureMaintenanceScript({ elevated: useElevated });
  } catch (e) {
    return {
      success: false,
      taskName: safeTaskName,
      frequency: normFreq,
      time: safeTime,
      error: `Failed to create maintenance script: ${e.message}`
    };
  }

  const triggerPs = normFreq === 'onlogon'
    ? `$trigger = New-ScheduledTaskTrigger -AtLogOn -User $userId`
    : normFreq === 'weekly'
      ? `$trigger = New-ScheduledTaskTrigger -Weekly -DaysOfWeek Sunday -At '${safeTime}'`
      : `$trigger = New-ScheduledTaskTrigger -Daily -At '${safeTime}'`;

  const res = await registerInteractiveTaskPs({
    taskName: safeTaskName,
    triggerPs,
    execute: resolveSystemBinary('powershell.exe'),
    argumentsStr: `-NoProfile -WindowStyle Hidden -ExecutionPolicy Bypass -File "${scriptPath}"`,
    workingDir: path.dirname(scriptPath),
    runLevel: useElevated ? 'Highest' : 'Limited',
    fallbackToLimited: false,
    executionTimeLimitPs: '([TimeSpan]::FromMinutes(10))'
  });

  taskStatusCache.invalidate();
  const status = await getScheduledTaskStatus(safeTaskName, { userDataPath: options.userDataPath });
  const success = res.code === 0 && res.stdout.includes('TASK_REG_OK') && Boolean(status?.exists);

  if (success && safeTaskName === TASK_NAME) {
    saveSchedulerConfig({
      enabled: true,
      frequency: normFreq,
      time: safeTime,
      elevated: useElevated,
      taskName: safeTaskName,
      restoredFromUpdate: Boolean(options.restoredFromUpdate),
      ...(options.restoredFromUpdate ? { restoredAt: new Date().toISOString() } : {})
    }, options.userDataPath);
  }

  const refreshedStatus = success ? await getScheduledTaskStatus(safeTaskName, { userDataPath: options.userDataPath }) : status;

  return {
    success,
    taskName: safeTaskName,
    frequency: normFreq,
    time: safeTime,
    runLevel: useElevated ? 'Highest' : 'Limited',
    scriptPath,
    status: refreshedStatus,
    error: success ? null : (res.stderr || res.stdout || 'Failed to register scheduled task')
  };
}

/**
 * Executes the registered maintenance scheduled task immediately and returns refreshed status + latest run summary.
 */
async function runScheduledTaskNow(taskName = TASK_NAME, options = {}) {
  const preStatus = await getScheduledTaskStatus(taskName, { userDataPath: options.userDataPath });
  if (!preStatus?.exists) {
    return { success: false, error: 'Scheduled task is not registered yet. Register a schedule first.' };
  }
  if (preStatus.runLevel === 'Highest') {
    const argScript = extractScriptPathFromArgs(preStatus.actionArguments);
    const elevatedDir = getElevatedMaintenanceScriptsDir();
    const unsafeTarget =
      isUserWritableStagePath(preStatus.actionExecute) ||
      isUserWritableStagePath(argScript) ||
      (taskName === TASK_NAME && !isPathInsideDir(argScript, elevatedDir));
    if (unsafeTarget) {
      return {
        success: false,
        status: preStatus,
        error: 'Security policy violation: refusing to run elevated task pointing to a user-writable path. Re-save the schedule to migrate it safely.'
      };
    }
    if (taskName === TASK_NAME) {
      const parentAclOk = await verifyProtectedAcl(path.dirname(elevatedDir));
      const dirAclOk = await verifyProtectedAcl(elevatedDir);
      const fileAclOk = await verifyProtectedAcl(argScript);
      if (!parentAclOk || !dirAclOk || !fileAclOk) {
        return {
          success: false,
          status: preStatus,
          error: 'Security policy violation: elevated maintenance script ACL verification failed.'
        };
      }
    }
  }
  // Ensure the on-disk script is up to date before running, then re-verify ACLs for elevated tasks
  try {
    await ensureMaintenanceScript({ elevated: preStatus.runLevel === 'Highest' });
  } catch {}
  if (preStatus.runLevel === 'Highest' && taskName === TASK_NAME) {
    const elevatedDir = getElevatedMaintenanceScriptsDir();
    const argScript = extractScriptPathFromArgs(preStatus.actionArguments);
    const parentAclOk = await verifyProtectedAcl(path.dirname(elevatedDir));
    const dirAclOk = await verifyProtectedAcl(elevatedDir);
    const fileAclOk = await verifyProtectedAcl(argScript);
    if (!parentAclOk || !dirAclOk || !fileAclOk) {
      return {
        success: false,
        status: preStatus,
        error: 'Security policy violation: elevated maintenance script ACL verification failed after refresh.'
      };
    }
  }
  const prevRanAt = preStatus.lastSummary?.ranAt || '';
  const safeName = escapePsSingle(taskName);
  const res = await runPowerShell(`
    $ErrorActionPreference = 'Stop'
    Start-ScheduledTask -TaskName '${safeName}'
    for ($i = 0; $i -lt 24; $i++) {
      Start-Sleep -Milliseconds 350
      $t = Get-ScheduledTask -TaskName '${safeName}' -ErrorAction SilentlyContinue
      if ($t -and $t.State.ToString() -ne 'Running') { break }
    }
    Write-Output 'TASK_STARTED_OK'
  `, { timeoutMs: 16000 });
  taskStatusCache.invalidate();
  const status = await getScheduledTaskStatus(taskName, { userDataPath: options.userDataPath });
  const success = res.code === 0 && res.stdout.includes('TASK_STARTED_OK');
  const lastSummary = status?.lastSummary || readLastMaintenanceSummary(options.userDataPath);
  const runUpdated = Boolean(lastSummary?.ranAt && lastSummary.ranAt !== prevRanAt);
  return {
    success,
    status,
    lastSummary,
    runUpdated,
    formattedResult: lastSummary ? formatMaintenanceRunNotification(lastSummary) : null,
    error: success ? null : (res.stderr || 'Failed to trigger scheduled task.')
  };
}

/**
 * Deletes the scheduled maintenance task and marks saved config as disabled.
 */
async function removeScheduledTask(taskName = TASK_NAME, options = {}) {
  const res = await unregisterTaskCleanly(taskName);
  taskStatusCache.invalidate();
  const combined = `${res.stdout} ${res.stderr}`;
  const notFound = /cannot find the file|does not exist|cannot find the path|specified task/i.test(combined);
  const status = await getScheduledTaskStatus(taskName, { userDataPath: options.userDataPath });
  const success = !status?.exists && (res.code === 0 || notFound || Boolean(status));

  if (success && taskName === TASK_NAME) {
    saveSchedulerConfig({
      enabled: false,
      taskName,
      restoredFromUpdate: false
    }, options.userDataPath);
  }

  return {
    success,
    error: success ? null : (res.stderr || res.stdout || 'Failed to delete scheduled task')
  };
}

/**
 * Runs once on app startup (including immediately after every self-update):
 * 1. If the Windows scheduled task exists: adopts its settings into scheduler_config.json if missing,
 *    refreshes silent_maintenance.ps1 with the latest script, and repairs stale legacy paths.
 * 2. If a legacy task name exists (e.g. SkullNeelSuiteMaintenance): migrates it cleanly to SkullNeelMaintenance.
 * 3. If the task is missing from Windows Task Scheduler but scheduler_config.json has enabled: true:
 *    automatically restores the schedule with the exact saved frequency/time so updates never wipe schedules.
 */
async function reconcileScheduledTaskOnStartup(options = {}) {
  const userDataPath = options.userDataPath;
  const getStatusFn = typeof options.getStatusFn === 'function'
    ? options.getStatusFn
    : (name) => getScheduledTaskStatus(name, { userDataPath });
  const createTaskFn = typeof options.createTaskFn === 'function'
    ? options.createTaskFn
    : (freq, time, name, opts) => createScheduledTask(freq, time, name, { ...opts, userDataPath });
  const ensureScriptFn = typeof options.ensureScriptFn === 'function'
    ? options.ensureScriptFn
    : (opts) => ensureMaintenanceScript(opts);
  const unregisterFn = typeof options.unregisterTaskFn === 'function'
    ? options.unregisterTaskFn
    : (name) => unregisterTaskCleanly(name);

  const savedConfig = loadSchedulerConfig(userDataPath);
  const liveStatus = await getStatusFn(TASK_NAME).catch(() => ({ exists: false }));

  if (liveStatus && liveStatus.exists) {
    const elevated = liveStatus.runLevel === 'Highest';
    const freq = ['daily', 'weekly', 'onlogon'].includes(liveStatus.frequency) ? liveStatus.frequency : (savedConfig?.frequency || 'daily');
    const time = /^([01]\d|2[0-3]):([0-5]\d)$/.test(String(liveStatus.time || '')) ? String(liveStatus.time) : (savedConfig?.time || '09:00');

    // Adopt existing Windows task into canonical scheduler_config.json so future updates always remember it
    if (!savedConfig || !savedConfig.enabled || savedConfig.frequency !== freq || savedConfig.time !== time) {
      saveSchedulerConfig({
        enabled: true,
        frequency: freq,
        time,
        elevated,
        taskName: TASK_NAME
      }, userDataPath);
    }

    // Refresh maintenance script body and repair stale/legacy script path if needed
    const argScript = extractScriptPathFromArgs(liveStatus.actionArguments);
    const expectedDir = elevated ? getElevatedMaintenanceScriptsDir() : getMaintenanceDir();
    const expectedScript = path.join(expectedDir, 'silent_maintenance.ps1');
    const pointsElsewhere = Boolean(argScript && normalizePathForCompare(argScript) !== normalizePathForCompare(expectedScript));
    const scriptMissing = Boolean(argScript && !fs.existsSync(argScript));

    try {
      await ensureScriptFn({ elevated });
    } catch {}

    if (pointsElsewhere || scriptMissing) {
      const repairRes = await createTaskFn(freq, time, TASK_NAME, { elevated, restoredFromUpdate: true });
      return {
        action: repairRes?.success ? 'repaired' : 'adopted',
        restored: Boolean(repairRes?.success),
        frequency: freq,
        time,
        status: repairRes?.status || liveStatus
      };
    }

    return {
      action: 'synced',
      restored: false,
      frequency: freq,
      time,
      status: liveStatus
    };
  }

  // Check for legacy task names if primary task doesn't exist
  for (const legacyName of LEGACY_TASK_NAMES) {
    const legacyStatus = await getStatusFn(legacyName).catch(() => ({ exists: false }));
    if (legacyStatus && legacyStatus.exists) {
      const freq = ['daily', 'weekly', 'onlogon'].includes(legacyStatus.frequency) ? legacyStatus.frequency : 'daily';
      const time = /^([01]\d|2[0-3]):([0-5]\d)$/.test(String(legacyStatus.time || '')) ? String(legacyStatus.time) : '09:00';
      const elevated = legacyStatus.runLevel === 'Highest';
      const migrated = await createTaskFn(freq, time, TASK_NAME, { elevated, restoredFromUpdate: true });
      if (migrated?.success) {
        await unregisterFn(legacyName).catch(() => {});
        return {
          action: 'migrated_legacy_task',
          restored: true,
          legacyTaskName: legacyName,
          frequency: freq,
          time,
          status: migrated.status
        };
      }
    }
  }

  // Task missing in Windows Task Scheduler, but user had an enabled schedule saved -> auto-restore it!
  if (savedConfig && savedConfig.enabled) {
    const restoreRes = await createTaskFn(savedConfig.frequency, savedConfig.time, TASK_NAME, {
      elevated: Boolean(savedConfig.elevated),
      restoredFromUpdate: true
    });
    return {
      action: restoreRes?.success ? 'restored' : 'restore_failed',
      restored: Boolean(restoreRes?.success),
      frequency: savedConfig.frequency,
      time: savedConfig.time,
      error: restoreRes?.error || null,
      status: restoreRes?.status || null
    };
  }

  return { action: 'none', restored: false };
}

/**
 * Coordinates desktop + in-app notifications whenever a scheduled maintenance task finishes
 * (whether in the background while the app is open/in tray, or while the app was closed).
 * Guarantees strictly ONE notification per run timestamp (ranAt) and defers desktop toasts
 * while a fullscreen Direct3D game is active.
 */
function createMaintenanceRunNotifier({
  readLastSummary,
  getSettings,
  saveSettings,
  getHardwareLatest,
  notifyUser,
  onRunDetected
} = {}) {
  let pendingSummary = null;

  const tryNotify = (summary, opts = {}) => {
    const formattedBase = formatMaintenanceRunNotification(summary);
    if (!formattedBase || !formattedBase.ranAt) {
      return { notified: false, deferred: false, reason: 'no_summary' };
    }
    const formatted = opts && opts.manual ? { ...formattedBase, manual: true } : formattedBase;
    const settings = typeof getSettings === 'function' ? (getSettings() || {}) : {};
    if (settings.lastNotifiedMaintenanceRunAt === formatted.ranAt) {
      if (pendingSummary?.ranAt === formatted.ranAt) pendingSummary = null;
      return { notified: false, deferred: false, deduplicated: true, reason: 'already_notified' };
    }

    const hw = typeof getHardwareLatest === 'function' ? (getHardwareLatest() || {}) : {};
    if (hw.d3dFullscreen === true) {
      pendingSummary = formatted;
      return { notified: false, deferred: true, reason: 'd3d_fullscreen', summary: formatted };
    }

    if (typeof notifyUser === 'function') {
      try { notifyUser(formatted.title, formatted.body, formatted); } catch {}
    }
    if (typeof onRunDetected === 'function') {
      try { onRunDetected(formatted); } catch {}
    }
    if (typeof saveSettings === 'function') {
      try { saveSettings({ lastNotifiedMaintenanceRunAt: formatted.ranAt }); } catch {}
    }
    pendingSummary = null;
    return { notified: true, deferred: false, summary: formatted };
  };

  const checkForNewRun = () => {
    const latest = typeof readLastSummary === 'function' ? readLastSummary() : readLastMaintenanceSummary();
    if (!latest || !latest.ranAt) {
      return { notified: false, deferred: false, reason: 'no_summary' };
    }
    return tryNotify(latest);
  };

  const handleHardwareTelemetry = (hwSample) => {
    if (!pendingSummary) {
      return { notified: false, deferred: false, reason: 'none_pending' };
    }
    if (hwSample && hwSample.d3dFullscreen === false) {
      return tryNotify(pendingSummary);
    }
    return { notified: false, deferred: true, reason: 'still_fullscreen' };
  };

  return {
    checkForNewRun,
    notifySummary: tryNotify,
    handleHardwareTelemetry,
    getPendingSummary: () => pendingSummary,
    clearPending: () => { pendingSummary = null; }
  };
}

/**
 * Queries whether the Windows logon autostart scheduled task is present and enabled.
 */
async function getAppAutostartStatus(taskName = AUTOSTART_TASK_NAME) {
  const safeName = escapePsSingle(taskName);
  const script = `
    $t = Get-ScheduledTask -TaskName '${safeName}' -ErrorAction SilentlyContinue
    if ($t) {
      $act = $t.Actions | Select-Object -First 1
      [PSCustomObject]@{
        Exists = $true
        Enabled = [bool]$t.Settings.Enabled
        State = $t.State.ToString()
        Execute = [string]$act.Execute
        Arguments = [string]$act.Arguments
        RunLevel = $t.Principal.RunLevel.ToString()
      } | ConvertTo-Json -Compress
    } else {
      '{"Exists":false}'
    }
  `;
  const res = await runPowerShell(script, { timeoutMs: 12000 });
  if (!res.stdout) return { exists: false, enabled: false };
  try {
    const parsed = parseLastJsonPayload(res.stdout, null);
    if (!parsed) return { exists: false, enabled: false };
    return {
      exists: Boolean(parsed.Exists),
      enabled: Boolean(parsed.Exists && parsed.Enabled !== false),
      state: String(parsed.State || ''),
      execute: String(parsed.Execute || ''),
      arguments: String(parsed.Arguments || ''),
      runLevel: String(parsed.RunLevel || '')
    };
  } catch {
    return { exists: false, enabled: false };
  }
}

/**
 * Registers or removes the Windows logon startup Scheduled Task.
 * Required on Windows UAC when the executable requests highestAvailable privileges,
 * because HKCU\...\Run skips elevated apps at logon with ERROR_ELEVATION_REQUIRED.
 */
async function syncAppAutostartTask({
  enabled,
  executablePath,
  argumentsStr = '',
  workingDir = '',
  isPackaged = false,
  taskName = AUTOSTART_TASK_NAME,
  cleanLegacyRunKeys = true
} = {}) {
  if (cleanLegacyRunKeys) {
    // Only remove our own legacy HKCU Run key; never delete generic third-party 'Electron' keys
    await runPowerShell(
      "Remove-ItemProperty -Path 'HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Run' -Name 'com.skullneel.pcsuite' -ErrorAction SilentlyContinue",
      { timeoutMs: 8000 }
    ).catch(() => {});
  }

  const safeName = escapePsSingle(taskName);
  if (!enabled) {
    const delRes = await unregisterTaskCleanly(taskName);
    const combined = `${delRes.stdout} ${delRes.stderr}`;
    const notFound = /cannot find the file|does not exist|cannot find the path|specified task/i.test(combined);
    const status = await getAppAutostartStatus(taskName);
    const success = !status.exists && (delRes.code === 0 || notFound || Boolean(status));
    return {
      success,
      enabled: false,
      exists: status.exists,
      requiresAdmin: !success && /access is denied/i.test(combined),
      error: success ? null : (delRes.stderr || delRes.stdout || 'Failed to remove startup task.')
    };
  }

  if (!executablePath || !fs.existsSync(executablePath)) {
    return {
      success: false,
      enabled: false,
      exists: false,
      requiresAdmin: false,
      error: `Startup target executable not found: ${executablePath || 'unknown'}`
    };
  }

  const forceLimited = isUserWritableStagePath(executablePath);
  const res = await registerInteractiveTaskPs({
    taskName,
    triggerPs: '$trigger = New-ScheduledTaskTrigger -AtLogOn -User $userId',
    execute: executablePath,
    argumentsStr,
    workingDir: workingDir || path.dirname(executablePath),
    runLevel: forceLimited ? 'Limited' : 'Highest',
    fallbackToLimited: !isPackaged && !forceLimited,
    executionTimeLimitPs: '([TimeSpan]::Zero)'
  });

  const status = await getAppAutostartStatus(taskName);
  const success = status.exists && status.enabled;
  const errTxt = `${res.stderr || ''} ${res.stdout || ''}`.trim();
  const needsAdmin = !success && /access is denied|0x80070005|permission/i.test(errTxt);

  return {
    success,
    enabled: success,
    exists: status.exists,
    runLevel: status.runLevel || '',
    requiresAdmin: needsAdmin,
    error: success
      ? null
      : (needsAdmin
        ? 'Administrator privileges required to register elevated Windows logon startup task.'
        : (res.stderr || 'Failed to register Windows startup task.'))
  };
}

module.exports = {
  TASK_NAME,
  LEGACY_TASK_NAMES,
  AUTOSTART_TASK_NAME,
  MAX_MAINTENANCE_HISTORY,
  getMaintenanceDir,
  getElevatedMaintenanceScriptsDir,
  getSchedulerConfigPath,
  getLastMaintenancePath,
  getMaintenanceHistoryPath,
  loadSchedulerConfig,
  saveSchedulerConfig,
  readLastMaintenanceSummary,
  readMaintenanceHistory,
  formatBytesCompact,
  formatSkipReasonLabel,
  formatMaintenanceRunNotification,
  parseSchtasksListOutput,
  isUserWritableStagePath,
  verifyProtectedAcl,
  buildMaintenanceScriptBody,
  ensureMaintenanceScript,
  registerInteractiveTaskPs,
  getScheduledTaskStatus,
  createScheduledTask,
  runScheduledTaskNow,
  removeScheduledTask,
  reconcileScheduledTaskOnStartup,
  createMaintenanceRunNotifier,
  getAppAutostartStatus,
  syncAppAutostartTask
};
