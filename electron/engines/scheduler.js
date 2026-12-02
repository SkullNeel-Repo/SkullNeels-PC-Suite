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

function escapePsSingle(value) {
  return String(value ?? '').replace(/[\r\n\0]/g, ' ').replace(/'/g, "''");
}

function getMaintenanceDir() {
  return path.join(
    process.env.LOCALAPPDATA || path.join(os.homedir(), 'AppData', 'Local'),
    'SkullNeelsPCSuite'
  );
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
  fallbackToLimited = true
}) {
  const safeName = escapePsSingle(taskName);
  const safeExe = escapePsSingle(execute);
  const safeArgs = escapePsSingle(argumentsStr);
  const safeDir = workingDir ? escapePsSingle(workingDir) : '';

  const buildScript = (runLevel) => `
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
    $principal = New-ScheduledTaskPrincipal -UserId $userId -LogonType Interactive -RunLevel ${runLevel}
    $settings = New-ScheduledTaskSettingsSet -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -StartWhenAvailable -ExecutionTimeLimit ([TimeSpan]::Zero) -MultipleInstances IgnoreNew
    Register-ScheduledTask -TaskName '${safeName}' -Action $action -Trigger $trigger -Principal $principal -Settings $settings -Force | Out-Null
    Write-Output 'TASK_REG_OK'
  `;

  let res = await runPowerShell(buildScript('Highest'), { timeoutMs: 15000 });
  if ((res.code !== 0 || !res.stdout.includes('TASK_REG_OK')) && fallbackToLimited) {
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

function ensureMaintenanceScript() {
  const baseDir = getMaintenanceDir();
  fs.mkdirSync(baseDir, { recursive: true });
  const scriptPath = path.join(baseDir, 'silent_maintenance.ps1');
  const logPath = path.join(baseDir, 'last_maintenance.json');
  const safeLogPath = escapePsSingle(logPath);
  const trimBlock = buildSafeMemoryTrimPs({ countVar: '$trimCnt' });
  const scriptBody = `# SkullNeel's PC Suite - Silent Maintenance Script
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
${trimBlock}
  } catch {}
}
$acProtectedPathPattern = '${PS_PROTECTED_PATH_PATTERN}'
if ($env:TEMP -and (Test-Path -LiteralPath $env:TEMP)) {
  Get-ChildItem -LiteralPath $env:TEMP -Force -ErrorAction SilentlyContinue | Where-Object {
    $_.Name -ne 'pccleaner_scripts' -and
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
  [PSCustomObject]@{
    ranAt = (Get-Date).ToString('o')
    trimmedProcs = $trimCnt
    tempSweptItems = $tempCnt
  } | ConvertTo-Json -Compress | Set-Content -LiteralPath '${safeLogPath}' -Encoding UTF8
} catch {}
`;
  fs.writeFileSync(scriptPath, scriptBody, 'utf8');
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
 * @param {string} frequency - 'daily', 'weekly', or 'onlogon'
 * @param {string} time - '09:00' (24-hr format)
 */
async function createScheduledTask(frequency = 'daily', time = '09:00', taskName = TASK_NAME) {
  const safeTime = /^([01]\d|2[0-3]):([0-5]\d)$/.test(String(time || '').trim()) ? String(time).trim() : '09:00';
  const normFreq = ['daily', 'weekly', 'onlogon'].includes(frequency) ? frequency : 'daily';
  const safeTaskName = (typeof taskName === 'string' && taskName.trim()) ? taskName.trim() : TASK_NAME;

  let scriptPath;
  try {
    scriptPath = ensureMaintenanceScript();
  } catch (e) {
    return {
      success: false,
      taskName,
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
    fallbackToLimited: true
  });

  taskStatusCache.invalidate();
  const status = await getScheduledTaskStatus(safeTaskName);
  const success = res.code === 0 && res.stdout.includes('TASK_REG_OK') && Boolean(status?.exists);

  return {
    success,
    taskName: safeTaskName,
    frequency: normFreq,
    time: safeTime,
    scriptPath,
    status,
    error: success ? null : (res.stderr || res.stdout || 'Requires Administrator privileges')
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

  const res = await registerInteractiveTaskPs({
    taskName,
    triggerPs: '$trigger = New-ScheduledTaskTrigger -AtLogOn -User $userId',
    execute: executablePath,
    argumentsStr,
    workingDir: workingDir || path.dirname(executablePath),
    fallbackToLimited: !isPackaged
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
  AUTOSTART_TASK_NAME,
  getScheduledTaskStatus,
  createScheduledTask,
  runScheduledTaskNow,
  removeScheduledTask,
  getAppAutostartStatus,
  syncAppAutostartTask
};
