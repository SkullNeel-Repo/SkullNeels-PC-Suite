const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFile } = require('child_process');
const { runPowerShell, createTtlCache } = require('./system-info');
const { buildSafeMemoryTrimPs } = require('./optimizer');
const { PS_PROTECTED_PATH_PATTERN } = require('./anticheat-guard');

const taskStatusCache = createTtlCache(15000);

const TASK_NAME = 'SkullNeelMaintenance';
const AUTOSTART_TASK_NAME = 'SkullNeelPCSuiteAutoStart';

// Active anti-cheat engines & protected competitive games (always skip scheduled RAM trim if running)
const PS_ACTIVE_GAMING_OR_AC_PROC_PATTERN =
  '^(?:vgc|vgtray|vanguard.*|faceit.*|easyanticheat.*|eac.*|beservice.*|bedaisy.*|beclient.*|battleye.*|ricochet.*|randgrid.*|pnkbstr.*|punkbuster.*|nprotect.*|gameguard.*|npgg.*|gamemon.*|xhunter.*|wellbia.*|xigncode.*|hoyokprotect.*|mhyprot.*|sguard.*|tenprotect.*|ace-guard.*|anti-cheat-expert.*|equ8.*|neac.*|akros.*|esportal.*|challengermode.*|fairfight.*|anticheat.*|anti-cheat.*|valorant.*|leagueclient.*|league of legends.*)$';

// Game install library subdirectories (matches active games, not idle desktop OS utilities)
const PS_ACTIVE_GAME_LIBRARY_PATH_PATTERN =
  '(?:[\\\\/](?:steamapps[\\\\/]common|riot\\s*games[\\\\/](?!riot\\s*client)|epic\\s*games[\\\\/](?!launcher)|ea\\s*games|origin\\s*games|ubisoft\\s*game\\s*launcher[\\\\/]games|gog\\s*galaxy[\\\\/]games|xboxgames)[\\\\/])';

function escapePsSingle(value) {
  return String(value ?? '').replace(/[\r\n\0]/g, ' ').replace(/'/g, "''");
}

function getMaintenanceDir() {
  return path.join(
    process.env.LOCALAPPDATA || path.join(os.homedir(), 'AppData', 'Local'),
    'SkullNeelsPCSuite'
  );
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
    execFile('icacls.exe', args, { windowsHide: true, timeout: 10000 }, (error, stdout, stderr) => {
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

function readLastMaintenanceSummary() {
  try {
    const p = path.join(getMaintenanceDir(), 'last_maintenance.json');
    if (!fs.existsSync(p)) return null;
    const raw = fs.readFileSync(p, 'utf8').replace(/^\uFEFF/, '').trim();
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

async function registerInteractiveTaskPs({
  taskName,
  triggerPs,
  execute,
  argumentsStr = '',
  workingDir = '',
  runLevel = 'Limited',
  fallbackToLimited = false
}) {
  const normalizedLevel = runLevel === 'Highest' ? 'Highest' : 'Limited';
  const safeName = escapePsSingle(taskName);
  const safeExe = escapePsSingle(execute);
  const safeArgs = escapePsSingle(argumentsStr);
  const safeDir = workingDir ? escapePsSingle(workingDir) : '';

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
      if (!scriptTarget || !isPathInsideDir(scriptTarget, elevatedDir)) {
        return {
          code: 1,
          stdout: '',
          stderr: 'Security policy violation: elevated maintenance script must reside in ProgramData scripts directory.'
        };
      }
      const dirAclOk = await verifyProtectedAcl(elevatedDir);
      const fileAclOk = await verifyProtectedAcl(scriptTarget);
      if (!dirAclOk || !fileAclOk) {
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
    $settings = New-ScheduledTaskSettingsSet -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -StartWhenAvailable -ExecutionTimeLimit ([TimeSpan]::Zero) -MultipleInstances IgnoreNew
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
    execFile('schtasks.exe', args, { windowsHide: true, timeout: 15000 }, (error, stdout, stderr) => {
      resolve({
        code: error ? (typeof error.code === 'number' ? error.code : 1) : 0,
        stdout: String(stdout || '').trim(),
        stderr: String(stderr || '').trim()
      });
    });
  });
}

function buildMaintenanceScriptBody() {
  const logPath = path.join(getMaintenanceDir(), 'last_maintenance.json');
  const safeLogPath = escapePsSingle(logPath);
  const trimBlock = buildSafeMemoryTrimPs({ countVar: '$trimCnt' });
  return `# SkullNeel's PC Suite - Silent Maintenance Script
$ErrorActionPreference = 'SilentlyContinue'
[System.GC]::Collect()
$trimCnt = 0
$tempCnt = 0
$skipTrim = $false
try {
  $scheme = (powercfg /getactivescheme | Out-String)
  $isUltPower = $scheme -match 'e9a42b02-d5df-448d-aa00-03f14749eb61|8c5e7fda-e8bf-4a96-9a85-a6e23a8c635c|Ultimate Performance|High performance'
  $guMarker = Get-ItemProperty -Path 'HKCU:\\Software\\SkullNeelsPCSuite' -Name 'GamingUltraFallback' -ErrorAction SilentlyContinue
  $hasPowerFallback = $guMarker -and $guMarker.GamingUltraFallback -eq 1
  $netProp = Get-ItemProperty -Path 'HKLM:\\SOFTWARE\\Microsoft\\Windows NT\\CurrentVersion\\Multimedia\\SystemProfile' -Name 'NetworkThrottlingIndex' -ErrorAction SilentlyContinue
  $isNetThrottled = $netProp -and ($netProp.NetworkThrottlingIndex -eq [uint32]::MaxValue -or $netProp.NetworkThrottlingIndex -eq 4294967295 -or $netProp.NetworkThrottlingIndex -eq -1)
  if (($isUltPower -or $hasPowerFallback) -and $isNetThrottled) { $skipTrim = $true }
} catch {}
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
"@ -ErrorAction SilentlyContinue
    }
    if ([SnFullscreenGuard]::IsFullscreenAppActive()) { $skipTrim = $true }
  } catch {}
}
if (-not $skipTrim) {
  try {
    $acGamingProcPattern = '${PS_ACTIVE_GAMING_OR_AC_PROC_PATTERN}'
    $acGameLibPattern = '${PS_ACTIVE_GAME_LIBRARY_PATH_PATTERN}'
    $acProtectedPathPattern = '${PS_PROTECTED_PATH_PATTERN}'
    $runningAc = Get-Process -ErrorAction SilentlyContinue | Where-Object { $_.ProcessName -match $acGamingProcPattern } | Select-Object -First 1
    if ($runningAc) {
      $skipTrim = $true
    } else {
      $fgPid = [SnFullscreenGuard]::GetForegroundPidSafe()
      $procs = Get-CimInstance Win32_Process -Property ProcessId,Name,ExecutablePath -ErrorAction SilentlyContinue
      foreach ($p in $procs) {
        $exePath = [string]$p.ExecutablePath
        $pName = [string]($p.Name -replace '\\.exe$', '')
        if ($pName -match $acGamingProcPattern) { $skipTrim = $true; break }
        if (-not [string]::IsNullOrWhiteSpace($exePath)) {
          if ($exePath -match $acGameLibPattern) { $skipTrim = $true; break }
          if ($fgPid -gt 0 -and [int]$p.ProcessId -eq $fgPid -and $exePath -match $acProtectedPathPattern -and $exePath -notmatch 'windows[\\\\/](?:system32|syswow64)(?:[\\\\/]|$)') {
            $skipTrim = $true; break
          }
        }
      }
    }
  } catch {}
}
if (-not $skipTrim) {
  try {
${trimBlock}
  } catch {}
}
$acProtectedPathPattern = '${PS_PROTECTED_PATH_PATTERN}'
if ($env:TEMP -and (Test-Path -LiteralPath $env:TEMP)) {
  Get-ChildItem -LiteralPath $env:TEMP -Force -ErrorAction SilentlyContinue | Where-Object {
    $_.Name -ne 'pccleaner_scripts' -and
    $_.Name -notlike 'sn-ps-*' -and
    -not ($_.Attributes -band [System.IO.FileAttributes]::ReparsePoint) -and
    $_.Name -notmatch $acProtectedPathPattern -and
    $_.FullName -notmatch $acProtectedPathPattern
  } | ForEach-Object {
    try {
      Remove-Item -LiteralPath $_.FullName -Recurse -Force -ErrorAction Stop
      $tempCnt++
    } catch {}
  }
}
try {
  $logTarget = '${safeLogPath}'
  $logDir = Split-Path -Parent $logTarget
  if ($logDir -and -not (Test-Path -LiteralPath $logDir)) {
    New-Item -ItemType Directory -Path $logDir -Force | Out-Null
  }
  $existingLog = Get-Item -LiteralPath $logTarget -Force -ErrorAction SilentlyContinue
  if (-not ($existingLog -and ($existingLog.Attributes -band [System.IO.FileAttributes]::ReparsePoint))) {
    [PSCustomObject]@{
      ranAt = (Get-Date).ToString('o')
      trimmedProcs = $trimCnt
      tempSweptItems = $tempCnt
      skippedTrim = $skipTrim
    } | ConvertTo-Json -Compress | Set-Content -LiteralPath $logTarget -Encoding UTF8
  }
} catch {}
`;
}

async function ensureMaintenanceScript({ elevated = false } = {}) {
  const scriptBody = buildMaintenanceScriptBody();
  if (!elevated) {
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
  fs.mkdirSync(scriptsDir, { recursive: true });
  const dirAclOk = await applyProtectedAcl(scriptsDir, true);
  if (!dirAclOk) {
    throw new Error('Failed to enforce protected ACLs (SYSTEM:F, Administrators:F, Users:RX) on ProgramData scripts directory.');
  }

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

/**
 * Checks if the automated maintenance scheduled task is registered using fast Schedule.Service COM (~35ms)
 * with Get-ScheduledTask fallback and 15s TTL cache invalidated on writes.
 */
async function getScheduledTaskStatus(taskName = TASK_NAME) {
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

    const res = await runPowerShell(script, { timeoutMs: 12000 });
    const lastSummary = readLastMaintenanceSummary();
    if (!res.stdout) return { exists: false, lastSummary };
    try {
      const data = JSON.parse(res.stdout);
      return {
        exists: Boolean(data.Exists),
        state: String(data.State || 'Unknown'),
        taskName,
        frequency: String(data.Frequency || 'daily'),
        time: String(data.Time || ''),
        runLevel: String(data.RunLevel || ''),
        actionExecute: String(data.ActionExecute || ''),
        actionArguments: String(data.ActionArguments || ''),
        lastRunTime: data.LastRunTime || null,
        nextRunTime: data.NextRunTime || null,
        lastTaskResult: typeof data.LastTaskResult === 'number' ? data.LastTaskResult : null,
        lastSummary
      };
    } catch {
      return { exists: false, lastSummary };
    }
  };
  return taskName === TASK_NAME ? await taskStatusCache.getOrLoad(loader) : await loader();
}

/**
 * Registers or updates a Windows Scheduled Task for silent maintenance (RAM flush & temp sweep).
 * Defaults to RunLevel Limited; elevated tasks strictly store scripts in Admin-owned ProgramData with verified ACLs.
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
    execute: 'powershell.exe',
    argumentsStr: `-NoProfile -WindowStyle Hidden -ExecutionPolicy Bypass -File "${scriptPath}"`,
    workingDir: path.dirname(scriptPath),
    runLevel: useElevated ? 'Highest' : 'Limited',
    fallbackToLimited: false
  });

  taskStatusCache.invalidate();
  const status = await getScheduledTaskStatus(safeTaskName);
  const success = res.code === 0 && res.stdout.includes('TASK_REG_OK') && Boolean(status?.exists);

  return {
    success,
    taskName: safeTaskName,
    frequency: normFreq,
    time: safeTime,
    runLevel: useElevated ? 'Highest' : 'Limited',
    scriptPath,
    status,
    error: success ? null : (res.stderr || res.stdout || 'Failed to register scheduled task')
  };
}

/**
 * Executes the registered maintenance scheduled task immediately and returns refreshed status.
 */
async function runScheduledTaskNow(taskName = TASK_NAME) {
  const preStatus = await getScheduledTaskStatus(taskName);
  if (!preStatus?.exists) {
    return { success: false, error: 'Scheduled task is not registered yet. Register a schedule first.' };
  }
  if (preStatus.runLevel === 'Highest') {
    const argScript = extractScriptPathFromArgs(preStatus.actionArguments);
    const unsafeTarget =
      isUserWritableStagePath(preStatus.actionExecute) ||
      isUserWritableStagePath(argScript) ||
      (taskName === TASK_NAME && !isPathInsideDir(argScript, getElevatedMaintenanceScriptsDir()));
    if (unsafeTarget) {
      return {
        success: false,
        status: preStatus,
        error: 'Security policy violation: refusing to run elevated task pointing to a user-writable path. Re-save the schedule to migrate it safely.'
      };
    }
  }
  const safeName = escapePsSingle(taskName);
  const res = await runPowerShell(`
    $ErrorActionPreference = 'Stop'
    Start-ScheduledTask -TaskName '${safeName}'
    for ($i = 0; $i -lt 10; $i++) {
      Start-Sleep -Milliseconds 300
      $t = Get-ScheduledTask -TaskName '${safeName}' -ErrorAction SilentlyContinue
      if ($t -and $t.State.ToString() -ne 'Running') { break }
    }
    Write-Output 'TASK_STARTED_OK'
  `, { timeoutMs: 12000 });
  taskStatusCache.invalidate();
  const status = await getScheduledTaskStatus(taskName);
  const success = res.code === 0 && res.stdout.includes('TASK_STARTED_OK');
  return {
    success,
    status,
    error: success ? null : (res.stderr || 'Failed to trigger scheduled task.')
  };
}

/**
 * Deletes the scheduled maintenance task.
 */
async function removeScheduledTask(taskName = TASK_NAME) {
  const res = await unregisterTaskCleanly(taskName);
  taskStatusCache.invalidate();
  const combined = `${res.stdout} ${res.stderr}`;
  const notFound = /cannot find the file|does not exist|cannot find the path|specified task/i.test(combined);
  const status = await getScheduledTaskStatus(taskName);
  const success = !status?.exists && (res.code === 0 || notFound || Boolean(status));

  return {
    success,
    error: success ? null : (res.stderr || res.stdout || 'Failed to delete scheduled task')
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
    const parsed = JSON.parse(res.stdout);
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
    // Always remove HKCU Run keys that trigger silent UAC failure or Task Manager duplicates
    await runPowerShell(
      "Remove-ItemProperty -Path 'HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Run' -Name 'com.skullneel.pcsuite','Electron' -ErrorAction SilentlyContinue",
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
    fallbackToLimited: !isPackaged && !forceLimited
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
  AUTOSTART_TASK_NAME,
  getMaintenanceDir,
  getElevatedMaintenanceScriptsDir,
  isUserWritableStagePath,
  verifyProtectedAcl,
  buildMaintenanceScriptBody,
  ensureMaintenanceScript,
  registerInteractiveTaskPs,
  getScheduledTaskStatus,
  createScheduledTask,
  runScheduledTaskNow,
  removeScheduledTask,
  getAppAutostartStatus,
  syncAppAutostartTask
};
