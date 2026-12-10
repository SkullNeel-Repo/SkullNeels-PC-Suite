const { runPowerShell, createTtlCache, safeStr, escapePsSingle } = require('./system-info');
const { parseLastJsonPayload } = require('./engine-utils');
const telemetryService = require('./telemetry-service');
const configLedger = require('./config-ledger');
const { getRigProfile } = require('./rig-profile');
const { getSafetyMetadata, adaptMetadataForRig, ADVISORY_CHIPS } = require('./safety-metadata');
const {
  PS_PROTECTED_PROCESS_PATTERN,
  PS_PROTECTED_PATH_PATTERN,
  isProtectedProcessName,
  isProtectedPath,
  isProtectedService,
  isProtectedRegistryPath
} = require('./anticheat-guard');
const fs = require('fs');
const os = require('os');
const path = require('path');

const startupCache = createTtlCache(20000);
const servicesCache = createTtlCache(20000);
const debloatCache = createTtlCache(30000);
const gamingCache = createTtlCache(15000);

/**
 * Decodes Windows Explorer StartupApproved 12-byte REG_BINARY state.
 * Even first byte (0x00, 0x02, 0x06) => Enabled; odd first byte (0x03, 0x07, etc.) => Disabled.
 */
function parseStartupApprovedBytes(rawBytes) {
  if (!rawBytes || (Array.isArray(rawBytes) && rawBytes.length === 0)) return true;
  const first = Array.isArray(rawBytes) ? Number(rawBytes[0]) : Number(rawBytes);
  if (!Number.isFinite(first)) return true;
  return (first & 1) === 0;
}

/**
 * Resolves the StartupApproved registry path & value name corresponding to a startup entry.
 */
function resolveStartupApprovedTarget(name, locationPath) {
  const trimmed = String(locationPath || '').trim();
  const safeName = String(name || '').trim();
  if (/^HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Run$/i.test(trimmed)) {
    return {
      approvedKey: 'HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Explorer\\StartupApproved\\Run',
      valueName: safeName
    };
  }
  if (/^HKLM:\\Software\\Microsoft\\Windows\\CurrentVersion\\Run$/i.test(trimmed)) {
    return {
      approvedKey: 'HKLM:\\Software\\Microsoft\\Windows\\CurrentVersion\\Explorer\\StartupApproved\\Run',
      valueName: safeName
    };
  }
  if (/^HKLM:\\Software\\WOW6432Node\\Microsoft\\Windows\\CurrentVersion\\Run$/i.test(trimmed)) {
    return {
      approvedKey: 'HKLM:\\Software\\Microsoft\\Windows\\CurrentVersion\\Explorer\\StartupApproved\\Run32',
      valueName: safeName
    };
  }
  const low = trimmed.toLowerCase();
  const fileName = path.basename(trimmed) || safeName;
  if (low.includes('programdata') && low.includes('startup')) {
    return {
      approvedKey: 'HKLM:\\Software\\Microsoft\\Windows\\CurrentVersion\\Explorer\\StartupApproved\\StartupFolder',
      valueName: fileName
    };
  }
  if (low.includes('startup')) {
    return {
      approvedKey: 'HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Explorer\\StartupApproved\\StartupFolder',
      valueName: fileName
    };
  }
  return null;
}

/**
 * Lists startup applications configured in Windows Registry (64-bit, 32-bit WOW6432Node) and User/Common Startup Folders,
 * accurately inspecting Windows Explorer StartupApproved binary state.
 */
async function getStartupPrograms(options = {}) {
  const runPs = typeof options.runPowerShellFn === 'function' ? options.runPowerShellFn : runPowerShell;
  const loader = async () => {
    const script = `
    $results = @()

    function Get-ApprovedEnabled([string]$approvedPath, [string]$valName) {
      try {
        $item = Get-ItemProperty -LiteralPath $approvedPath -Name $valName -ErrorAction SilentlyContinue
        if ($null -eq $item) { return $true }
        $bytes = $item.$valName
        if ($bytes -is [byte[]] -and $bytes.Length -gt 0) {
          return (($bytes[0] -band 1) -eq 0)
        }
      } catch {}
      return $true
    }

    # HKCU Run
    $hkcuApproved = "HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Explorer\\StartupApproved\\Run"
    $hkcu = Get-ItemProperty -Path "HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Run" -ErrorAction SilentlyContinue
    if ($hkcu) {
      $hkcu.PSObject.Properties | Where-Object { $_.Name -notmatch "^PS.*" } | ForEach-Object {
        $results += [PSCustomObject]@{
          Name = $_.Name
          Command = $_.Value
          Location = "HKCU (Current User)"
          Path = "HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Run"
          ApprovedKey = $hkcuApproved
          ApprovedValueName = $_.Name
          Enabled = (Get-ApprovedEnabled $hkcuApproved $_.Name)
        }
      }
    }

    # HKLM Run (64-bit)
    $hklmApproved = "HKLM:\\Software\\Microsoft\\Windows\\CurrentVersion\\Explorer\\StartupApproved\\Run"
    $hklm = Get-ItemProperty -Path "HKLM:\\Software\\Microsoft\\Windows\\CurrentVersion\\Run" -ErrorAction SilentlyContinue
    if ($hklm) {
      $hklm.PSObject.Properties | Where-Object { $_.Name -notmatch "^PS.*" } | ForEach-Object {
        $results += [PSCustomObject]@{
          Name = $_.Name
          Command = $_.Value
          Location = "HKLM (All Users)"
          Path = "HKLM:\\Software\\Microsoft\\Windows\\CurrentVersion\\Run"
          ApprovedKey = $hklmApproved
          ApprovedValueName = $_.Name
          Enabled = (Get-ApprovedEnabled $hklmApproved $_.Name)
        }
      }
    }

    # HKLM Run (32-bit WOW6432Node)
    $hklm32Approved = "HKLM:\\Software\\Microsoft\\Windows\\CurrentVersion\\Explorer\\StartupApproved\\Run32"
    $hklm32 = Get-ItemProperty -Path "HKLM:\\Software\\WOW6432Node\\Microsoft\\Windows\\CurrentVersion\\Run" -ErrorAction SilentlyContinue
    if ($hklm32) {
      $hklm32.PSObject.Properties | Where-Object { $_.Name -notmatch "^PS.*" } | ForEach-Object {
        $results += [PSCustomObject]@{
          Name = $_.Name
          Command = $_.Value
          Location = "HKLM (32-bit All Users)"
          Path = "HKLM:\\Software\\WOW6432Node\\Microsoft\\Windows\\CurrentVersion\\Run"
          ApprovedKey = $hklm32Approved
          ApprovedValueName = $_.Name
          Enabled = (Get-ApprovedEnabled $hklm32Approved $_.Name)
        }
      }
    }

    # Startup Folders (Current User + Common ProgramData)
    $userStartup = [Environment]::GetFolderPath('Startup')
    $commonStartup = [Environment]::GetFolderPath('CommonStartup')
    if (-not $commonStartup -and $env:ProgramData) {
      $commonStartup = Join-Path $env:ProgramData "Microsoft\\Windows\\Start Menu\\Programs\\Startup"
    }
    $startupTargets = @()
    if ($userStartup) {
      $startupTargets += [PSCustomObject]@{
        Dir = $userStartup
        Label = "Startup Folder"
        ApprovedKey = "HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Explorer\\StartupApproved\\StartupFolder"
      }
    }
    if ($commonStartup -and ($commonStartup.TrimEnd('\\') -ine [string]$userStartup.TrimEnd('\\'))) {
      $startupTargets += [PSCustomObject]@{
        Dir = $commonStartup
        Label = "ProgramData Startup Folder"
        ApprovedKey = "HKLM:\\Software\\Microsoft\\Windows\\CurrentVersion\\Explorer\\StartupApproved\\StartupFolder"
      }
    }
    foreach ($st in $startupTargets) {
      if (Test-Path -LiteralPath $st.Dir) {
        Get-ChildItem -LiteralPath $st.Dir -File -ErrorAction SilentlyContinue | Where-Object { $_.Name -ne 'desktop.ini' } | ForEach-Object {
          $results += [PSCustomObject]@{
            Name = $_.BaseName
            Command = $_.FullName
            Location = $st.Label
            Path = $_.FullName
            ApprovedKey = $st.ApprovedKey
            ApprovedValueName = $_.Name
            Enabled = (Get-ApprovedEnabled $st.ApprovedKey $_.Name)
          }
        }
      }
    }

    $results | ConvertTo-Json -Compress
  `;

    const res = await runPs(script);
    if (!res || !res.stdout) return [];
    try {
      const data = parseLastJsonPayload(res.stdout, null);
      if (!data) return [];
      const arr = (Array.isArray(data) ? data : [data]).filter(item => item && typeof item === 'object');
      return arr.map(item => {
        const base = {
          Name: safeStr(item.Name, 'Startup Item'),
          Command: safeStr(item.Command),
          Location: safeStr(item.Location, 'Registry'),
          Path: safeStr(item.Path),
          ApprovedKey: safeStr(item.ApprovedKey),
          ApprovedValueName: safeStr(item.ApprovedValueName, safeStr(item.Name)),
          Enabled: item.Enabled === undefined ? true : Boolean(item.Enabled)
        };
        const impact = classifyStartupBootImpact(base);
        return {
          ...base,
          BootImpact: impact.level,
          BootImpactReason: impact.reason,
          DelayedSeconds: Number(item.DelayedSeconds) || 0
        };
      });
    } catch {
      return [];
    }
  };
  if (typeof options.runPowerShellFn === 'function') {
    return await loader();
  }
  return await startupCache.getOrLoad(loader);
}

/**
 * Classifies a Windows Startup entry's expected boot impact using deterministic user-mode heuristics.
 */
function classifyStartupBootImpact(item) {
  const name = safeStr(item?.Name, '').toLowerCase();
  const cmd = safeStr(item?.Command, '').toLowerCase();
  const loc = safeStr(item?.Location, '').toLowerCase();
  const combined = `${name} ${cmd}`;

  if (item && item.Enabled === false) {
    return { level: 'None', reason: 'Disabled via StartupApproved' };
  }

  const highRe = /\b(steam|epicgameslauncher|discord|spotify|teams|ms-teams|slack|adobe|creative\s*cloud|onedrive|dropbox|googledrive|icloud|docker|battle\.net|eadesktop|origin|ubisoft|riotclient|corsair|icue|armourycrate|razer|synapse|ghub|lghub|overwolf|wallpaper32|wallpaper64)\b/i;
  if (highRe.test(combined)) {
    return { level: 'High', reason: 'Heavy launcher, cloud sync, or multi-process desktop suite' };
  }

  const mediumRe = /\b(update|updater|helper|agent|tray|launcher|electron|java|python|node|nvidia|amd|intel|realtek|nahimic|steelseries|logi|bluetooth)\b/i;
  if (mediumRe.test(combined) || loc.includes('hklm')) {
    return { level: 'Medium', reason: 'Background agent, updater, or machine-wide startup entry' };
  }

  return { level: 'Low', reason: 'Lightweight user-level utility' };
}

/**
 * Builds a deterministic, safe Scheduled Task name for a delayed startup app.
 */
function buildDelayedTaskName(name) {
  const clean = safeStr(name, 'app').replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 36);
  const crypto = require('crypto');
  const hash = crypto.createHash('sha256').update(safeStr(name, '')).digest('hex').slice(0, 8);
  return `SkullNeel_DelayedStartup_${clean}_${hash}`;
}

/**
 * Splits a Windows startup command line into executable path and optional arguments safely.
 */
function parseStartupCommand(rawCommand) {
  const cmd = safeStr(rawCommand, '').trim();
  if (!cmd) return { exe: '', args: '' };
  if (cmd.startsWith('"')) {
    const closeIdx = cmd.indexOf('"', 1);
    if (closeIdx > 1) {
      return {
        exe: cmd.slice(1, closeIdx).trim(),
        args: cmd.slice(closeIdx + 1).trim()
      };
    }
  }
  const exeMatch = cmd.match(/^(.+?\.(?:exe|bat|cmd|lnk|vbs|msc))(?:\s+(.*))?$/i);
  if (exeMatch) {
    return { exe: exeMatch[1].trim(), args: (exeMatch[2] || '').trim() };
  }
  const spaceIdx = cmd.indexOf(' ');
  if (spaceIdx > 0) {
    return { exe: cmd.slice(0, spaceIdx).trim(), args: cmd.slice(spaceIdx + 1).trim() };
  }
  return { exe: cmd, args: '' };
}

/**
 * Schedules a 100% user-mode delayed logon task (15s-180s) for a startup app and disables its
 * instant StartupApproved entry so Windows boot finishes faster without losing the app.
 */
async function scheduleDelayedStartupLaunch(name, locationPath, command, delaySeconds = 45, options = {}) {
  const safeName = safeStr(name).trim();
  const safeLoc = safeStr(locationPath).trim();
  const delay = Math.max(15, Math.min(180, Math.round(Number(delaySeconds) || 45)));

  if (!safeName || !isAllowedStartupTarget(safeLoc)) {
    return { success: false, error: 'Refused: Target is not a valid Windows startup location.' };
  }
  if (isProtectedProcessName(safeName) || isProtectedPath(safeLoc) || isProtectedRegistryPath(safeLoc)) {
    return { success: false, error: 'Refused: Protected OS, security, or anti-cheat startup item cannot be delayed.' };
  }

  const parsed = parseStartupCommand(command);
  if (!parsed.exe || isProtectedPath(parsed.exe)) {
    return { success: false, error: 'Unable to safely parse a non-protected executable path for delayed launch.' };
  }

  // First disable the instant StartupApproved entry non-destructively
  const disableRes = await setStartupProgramEnabled(safeName, safeLoc, false, {
    ...options,
    skipLedger: true
  });
  if (!disableRes || !disableRes.success) {
    return { success: false, error: disableRes?.error || 'Could not disable instant startup entry before scheduling delay.' };
  }

  const runPs = typeof options.runPowerShellFn === 'function' ? options.runPowerShellFn : runPowerShell;
  const taskName = buildDelayedTaskName(safeName);
  const safeTask = escapePsSingle(taskName);
  const safeExe = escapePsSingle(parsed.exe);
  const safeArgs = escapePsSingle(parsed.args);

  const script = `
    $ErrorActionPreference = 'Stop'
    try {
      $taskName = '${safeTask}'
      $exe = '${safeExe}'
      $argStr = '${safeArgs}'
      if ($argStr) {
        $action = New-ScheduledTaskAction -Execute $exe -Argument $argStr
      } else {
        $action = New-ScheduledTaskAction -Execute $exe
      }
      $trigger = New-ScheduledTaskTrigger -AtLogOn
      $trigger.Delay = 'PT${delay}S'
      $settings = New-ScheduledTaskSettingsSet -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -StartWhenAvailable
      Register-ScheduledTask -TaskName $taskName -Action $action -Trigger $trigger -Settings $settings -Description "SkullNeel PC Suite delayed logon startup (${delay}s) for ${escapePsSingle(safeName)}" -Force | Out-Null
      "SUCCESS"
    } catch {
      Write-Error $_.Exception.Message
    }
  `;

  const res = await runPs(script);
  startupCache.invalidate();
  const success = Boolean(res && typeof res.stdout === 'string' && res.stdout.includes('SUCCESS'));

  if (!success) {
    // Roll back instant entry so user doesn't lose their app
    await setStartupProgramEnabled(safeName, safeLoc, true, { ...options, skipLedger: true }).catch(() => {});
    return { success: false, error: res?.stderr || 'Failed to register delayed logon task.' };
  }

  const { suiteLogger } = require('./engine-utils');
  suiteLogger.info('optimizer', `Scheduled ${delay}s delayed startup for "${safeName}" (${taskName}).`);

  if (!options.skipLedger) {
    await configLedger.recordSuiteChange({
      id: `startup_delay:${taskName}`,
      kind: 'startup_delay',
      target: safeName,
      label: `Delayed Startup (${safeName}, +${delay}s)`,
      category: 'Startup Apps',
      originalState: { enabled: true, delayedSeconds: 0, locationPath: safeLoc },
      currentState: { enabled: false, delayedSeconds: delay, taskName, locationPath: safeLoc },
      reversible: true
    }, options.userDataPath).catch(() => {});
  }

  return {
    success: true,
    name: safeName,
    taskName,
    delayedSeconds: delay,
    message: `${safeName} will now launch ${delay} seconds after logon.`
  };
}

/**
 * Cancels a delayed startup task and restores normal instant startup via StartupApproved.
 */
async function cancelDelayedStartupLaunch(name, locationPath, options = {}) {
  const safeName = safeStr(name).trim();
  const safeLoc = safeStr(locationPath).trim();
  if (!safeName || !isAllowedStartupTarget(safeLoc)) {
    return { success: false, error: 'Refused: Target is not a valid Windows startup location.' };
  }
  const runPs = typeof options.runPowerShellFn === 'function' ? options.runPowerShellFn : runPowerShell;
  const taskName = buildDelayedTaskName(safeName);
  const safeTask = escapePsSingle(taskName);

  await runPs(`Unregister-ScheduledTask -TaskName '${safeTask}' -Confirm:$false -ErrorAction SilentlyContinue; "OK"`).catch(() => {});
  const restoreRes = await setStartupProgramEnabled(safeName, safeLoc, true, options);
  return {
    success: Boolean(restoreRes?.success),
    name: safeName,
    taskName,
    delayedSeconds: 0,
    error: restoreRes?.error || null
  };
}

/**
 * Non-destructively toggles a Windows Startup item via Explorer's StartupApproved REG_BINARY key
 * (same mechanism used by Task Manager's Startup Apps tab).
 */
async function setStartupProgramEnabled(name, locationPath, enabled, options = {}) {
  const safeName = safeStr(name).trim();
  const safeLoc = safeStr(locationPath).trim();
  if (!safeName || !isAllowedStartupTarget(safeLoc)) {
    return { success: false, error: 'Refused: Target is not a valid Windows startup location.' };
  }
  if (isProtectedProcessName(safeName) || isProtectedPath(safeLoc) || isProtectedRegistryPath(safeLoc)) {
    return { success: false, error: 'Refused: Protected OS, security, or anti-cheat startup item cannot be modified.' };
  }

  const target = resolveStartupApprovedTarget(safeName, safeLoc);
  if (!target) {
    return { success: false, error: 'Unable to map StartupApproved registry location for this item.' };
  }

  const runPs = typeof options.runPowerShellFn === 'function' ? options.runPowerShellFn : runPowerShell;
  const enableFlag = Boolean(enabled);
  const firstByte = enableFlag ? 2 : 3;
  const safeKey = escapePsSingle(target.approvedKey);
  const safeVal = escapePsSingle(target.valueName);

  const script = `
    $ErrorActionPreference = 'Stop'
    try {
      $key = '${safeKey}'
      $valName = '${safeVal}'
      if (!(Test-Path -LiteralPath $key)) {
        New-Item -Path $key -Force | Out-Null
      }
      $bytes = New-Object byte[] 12
      $bytes[0] = [byte]${firstByte}
      if (${enableFlag ? '$false' : '$true'}) {
        $ft = [BitConverter]::GetBytes([DateTime]::UtcNow.ToFileTimeUtc())
        [Array]::Copy($ft, 0, $bytes, 4, 8)
      }
      New-ItemProperty -LiteralPath $key -Name $valName -Value $bytes -PropertyType Binary -Force | Out-Null
      "SUCCESS"
    } catch {
      Write-Error $_.Exception.Message
    }
  `;

  const res = await runPs(script);
  startupCache.invalidate();
  const success = Boolean(res && typeof res.stdout === 'string' && res.stdout.includes('SUCCESS'));

  if (success && !options.skipLedger) {
    await configLedger.recordSuiteChange({
      id: `startup_toggle:${target.approvedKey}:${target.valueName}`,
      kind: 'startup_toggle',
      target: safeName,
      label: `Startup Toggle (${safeName})`,
      category: 'Startup Apps',
      originalState: { enabled: !enableFlag, locationPath: safeLoc },
      currentState: { enabled: enableFlag, locationPath: safeLoc },
      reversible: true
    }, options.userDataPath).catch(() => {});
  }

  return {
    success,
    name: safeName,
    enabled: enableFlag,
    approvedKey: target.approvedKey,
    error: success ? null : (res?.stderr || 'Failed to update StartupApproved state. Administrator privileges may be required for All-Users entries.')
  };
}

/**
 * Batched cold-start overview snapshot reducing renderer IPC / PowerShell round-trips.
 */
async function getOverviewSnapshot(options = {}) {
  const [drives, startups, gaming] = await Promise.all([
    getDriveSpace().catch(() => []),
    getStartupPrograms(options).catch(() => []),
    getGamingUltraModeStatus().catch(() => ({ active: false }))
  ]);
  return {
    drives: Array.isArray(drives) ? drives : [],
    startups: Array.isArray(startups) ? startups : [],
    gaming: gaming || { active: false },
    capturedAt: new Date().toISOString()
  };
}

function isAllowedStartupTarget(locationPath) {
  if (!locationPath || typeof locationPath !== 'string') return false;
  const trimmed = locationPath.trim();
  if (/^(?:HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Run|HKLM:\\Software\\(?:WOW6432Node\\)?Microsoft\\Windows\\CurrentVersion\\Run)$/i.test(trimmed)) {
    return true;
  }
  if (/^(?:HKCU|HKLM|HKCR|HKU|HKCC):/i.test(trimmed)) {
    return false;
  }
  const isWinDrivePath = /^[a-zA-Z]:[\\/]/.test(trimmed);
  const low = isWinDrivePath
    ? path.win32.resolve(trimmed.replace(/\//g, '\\')).toLowerCase()
    : path.resolve(trimmed).toLowerCase();
  const appDataRoot = process.env.APPDATA || path.join(os.homedir(), 'AppData', 'Roaming');
  const programDataRoot = process.env.ProgramData || 'C:\\ProgramData';
  const startupCandidates = [
    path.join(appDataRoot, 'Microsoft', 'Windows', 'Start Menu', 'Programs', 'Startup'),
    path.join(programDataRoot, 'Microsoft', 'Windows', 'Start Menu', 'Programs', 'Startup')
  ];
  const startupDirs = startupCandidates.map((d) => {
    if (/^[a-zA-Z]:[\\/]/.test(d)) {
      return path.win32.resolve(d.replace(/\//g, '\\')).toLowerCase() + '\\';
    }
    return path.resolve(d).toLowerCase() + path.sep;
  });
  return startupDirs.some(dir => low.startsWith(dir) && low.length > dir.length);
}

/**
 * Removes a startup program safely with single-quoted literals and records baseline in Config Ledger.
 */
async function removeStartupProgram(name, locationPath, options = {}) {
  if (!name || typeof name !== 'string' || !locationPath || typeof locationPath !== 'string') {
    return { success: false, error: 'Missing startup entry name or path.' };
  }
  const trimmedPath = locationPath.trim();
  if (isProtectedProcessName(name) || isProtectedPath(name) || (!/^(HKCU|HKLM):/i.test(trimmedPath) && isProtectedPath(trimmedPath))) {
    return { success: false, error: 'Refused: Protected OS core, security, anti-cheat, or game launcher startup item cannot be removed.' };
  }
  if (!isAllowedStartupTarget(trimmedPath)) {
    return { success: false, error: 'Protected path: only Registry Run keys or Startup folder items can be removed.' };
  }
  const runPs = typeof options.runPowerShellFn === 'function' ? options.runPowerShellFn : runPowerShell;
  const safePath = escapePsSingle(trimmedPath);
  const safeName = escapePsSingle(name);
  const isRegistry = /^(HKCU|HKLM):/i.test(trimmedPath);
  let script = '';
  if (isRegistry) {
    script = `
      $ErrorActionPreference = 'Stop'
      $p = '${safePath}'
      $n = '${safeName}'
      $prevCmd = $null
      $prevKind = 'String'
      try {
        $regKey = Get-Item -LiteralPath $p -ErrorAction Stop
        $prevCmd = [string]$regKey.GetValue($n, $null, 'DoNotExpandEnvironmentNames')
        $prevKind = $regKey.GetValueKind($n).ToString()
      } catch {}
      Remove-ItemProperty -LiteralPath $p -Name $n -ErrorAction Stop
      [PSCustomObject]@{
        Status = "REMOVED"
        Command = $prevCmd
        ValueKind = $prevKind
      } | ConvertTo-Json -Compress
    `;
  } else {
    script = `
      $ErrorActionPreference = 'Stop'
      Remove-Item -LiteralPath '${safePath}' -Force -ErrorAction Stop
      [PSCustomObject]@{
        Status = "REMOVED"
        Command = '${safePath}'
        ValueKind = 'Shortcut'
      } | ConvertTo-Json -Compress
    `;
  }

  const res = await runPs(script);
  startupCache.invalidate();
  const stdout = String(res?.stdout || '');
  let parsed = null;
  if (stdout) {
    const m = stdout.match(/\{[\s\S]*\}/);
    if (m) {
      try { parsed = JSON.parse(m[0]); } catch {}
    }
  }
  const success = parsed ? parsed.Status === 'REMOVED' : stdout.includes('REMOVED');

  if (success && !options.skipLedger) {
    if (isRegistry) {
      const prevCommand = parsed?.Command ?? null;
      const valueKind = parsed?.ValueKind || 'String';
      await configLedger.recordSuiteChange({
        id: `startup_item:${trimmedPath}::${name}`,
        kind: 'startup_item',
        target: name,
        label: `Startup: ${name}`,
        category: 'Startup Registry',
        originalState: {
          exists: true,
          storage: 'registry',
          path: trimmedPath,
          name,
          command: prevCommand,
          valueKind
        },
        currentState: {
          exists: false,
          storage: 'registry',
          path: trimmedPath,
          name
        },
        reversible: typeof prevCommand === 'string' && prevCommand.length > 0,
        revertReason: typeof prevCommand === 'string' && prevCommand.length > 0
          ? ''
          : 'Original command string was unavailable during removal.'
      }, options.userDataPath).catch(() => {});
    } else {
      const resolvedShortcut = path.resolve(trimmedPath);
      await configLedger.recordSuiteChange({
        id: `startup_item:${resolvedShortcut}`,
        kind: 'startup_item',
        target: name,
        label: `Startup Shortcut: ${name}`,
        category: 'Startup Folder',
        originalState: {
          exists: true,
          storage: 'folder',
          path: resolvedShortcut,
          name
        },
        currentState: {
          exists: false,
          storage: 'folder',
          path: resolvedShortcut,
          name
        },
        reversible: false,
        revertReason: 'Deleted Startup folder shortcut (.lnk) files cannot be recreated automatically.'
      }, options.userDataPath).catch(() => {});
    }
  }

  return {
    success,
    error: success ? null : (res?.stderr || 'Failed to remove startup entry.')
  };
}

/**
 * Restores a previously removed Registry Run startup entry captured in the Config Ledger.
 */
async function restoreStartupProgram(originalState, options = {}) {
  if (!originalState || typeof originalState !== 'object' || originalState.storage !== 'registry') {
    return { success: false, error: 'Only Registry Run startup items can be restored automatically.' };
  }
  const { name, path: regPath, command, valueKind } = originalState;
  if (!name || typeof name !== 'string' || !regPath || typeof regPath !== 'string' || typeof command !== 'string' || !command) {
    return { success: false, error: 'Missing original startup command metadata.' };
  }
  if (isProtectedProcessName(name) || isProtectedPath(name) || isProtectedRegistryPath(regPath)) {
    return { success: false, error: 'Refused: Protected startup target.' };
  }
  if (!isAllowedStartupTarget(regPath) || !/^(HKCU|HKLM):/i.test(regPath.trim())) {
    return { success: false, error: 'Protected path: only Registry Run keys can be restored.' };
  }
  const allowedKinds = new Set(['String', 'ExpandString']);
  const safeKind = allowedKinds.has(valueKind) ? valueKind : 'String';
  const safePath = escapePsSingle(regPath.trim());
  const safeName = escapePsSingle(name);
  const safeCmd = escapePsSingle(command);
  const runPs = typeof options.runPowerShellFn === 'function' ? options.runPowerShellFn : runPowerShell;
  const script = `
    $ErrorActionPreference = 'Stop'
    $p = '${safePath}'
    if (!(Test-Path -LiteralPath $p)) {
      New-Item -Path $p -Force | Out-Null
    }
    Set-ItemProperty -LiteralPath $p -Name '${safeName}' -Value '${safeCmd}' -Type '${safeKind}' -Force -ErrorAction Stop
    "RESTORED"
  `;
  const res = await runPs(script);
  startupCache.invalidate();
  const success = Boolean(res && typeof res.stdout === 'string' && res.stdout.includes('RESTORED'));
  return {
    success,
    error: success ? null : (res?.stderr || 'Failed to restore startup registry entry.')
  };
}

/**
 * Curated list of non-essential Windows telemetry / optional background services.
 */
const OPTIMIZABLE_SERVICES = [
  {
    name: 'DiagTrack',
    displayName: 'Connected User Experiences & Telemetry',
    description: 'Collects and transmits telemetry data to Microsoft servers.',
    recommendation: 'Safe to Disable'
  },
  {
    name: 'dmwappushservice',
    displayName: 'WAP Push Message Routing Service',
    description: 'Device management telemetry and wireless message routing.',
    recommendation: 'Safe to Disable'
  },
  {
    name: 'RetailDemo',
    displayName: 'Retail Demo Service',
    description: 'Used by stores to demonstrate Windows features to consumers.',
    recommendation: 'Safe to Disable'
  },
  {
    name: 'Fax',
    displayName: 'Windows Fax Service',
    description: 'Enables sending and receiving analog faxes.',
    recommendation: 'Safe to Disable'
  },
  {
    name: 'XblAuthManager',
    displayName: 'Xbox Live Auth Manager',
    description: 'Provides authentication services for Xbox apps (can disable if non-gamer).',
    recommendation: 'Optional'
  },
  {
    name: 'XboxGipSvc',
    displayName: 'Xbox Accessory Management Service',
    description: 'Manages connected Xbox gaming accessories and controllers.',
    recommendation: 'Optional'
  },
  {
    name: 'SysMain',
    displayName: 'SysMain (Superfetch)',
    description: 'Preloads apps into RAM. Can cause high disk/CPU activity on SSDs.',
    recommendation: 'Optional for SSDs'
  }
];

/**
 * Checks status of optimizable services in a single batched Get-Service call (~30ms instead of serial WMI queries).
 */
async function getServicesStatus(options = {}) {
  const hasCustomOpts = Boolean(options.rigProfile || options.runPowerShellFn || options.forceRefresh);
  const loader = async () => {
    const runPs = typeof options.runPowerShellFn === 'function' ? options.runPowerShellFn : runPowerShell;
    const serviceNames = OPTIMIZABLE_SERVICES.map(s => `'${s.name}'`).join(',');
    const script = `
    $results = @(Get-Service -Name @(${serviceNames}) -ErrorAction SilentlyContinue | ForEach-Object {
      $st = "Unknown"
      try { if ($_.StartType) { $st = $_.StartType.ToString() } } catch {}
      [PSCustomObject]@{
        Name = $_.Name
        DisplayName = $_.DisplayName
        Status = $_.Status.ToString()
        StartType = $st
      }
    })
    $results | ConvertTo-Json -Compress
  `;

    const [res, rigProfile] = await Promise.all([
      runPs(script),
      options.rigProfile !== undefined ? Promise.resolve(options.rigProfile) : getRigProfile().catch(() => null)
    ]);

    let liveData = [];
    if (res && res.stdout) {
      try {
        const parsed = JSON.parse(res.stdout);
        liveData = Array.isArray(parsed) ? parsed : [parsed];
      } catch {}
    }

    return OPTIMIZABLE_SERVICES.map(meta => {
      const live = liveData.find(l => l.Name.toLowerCase() === meta.name.toLowerCase());
      const baseSafety = getSafetyMetadata(meta.name, 'optimizer');
      const adapted = adaptMetadataForRig(baseSafety, rigProfile, 'optimizer');
      let recommendation = meta.recommendation;
      if (meta.name === 'SysMain') {
        if (rigProfile?.hasHdd) {
          recommendation = ADVISORY_CHIPS.HDD_DETECTED_KEEP_ENABLED;
        } else if (rigProfile?.hasSsd || rigProfile?.hasNvme) {
          recommendation = 'Optional for SSD/NVMe';
        }
      }
      return {
        ...meta,
        recommendation,
        status: live ? live.Status : 'Not Installed',
        startType: live ? live.StartType : 'Unknown',
        isOptimized: live ? (live.StartType === 'Disabled' || live.Status === 'Stopped') : true,
        tier: adapted ? adapted.tier : 'optional',
        defaultSelected: false,
        chips: adapted ? adapted.chips : [],
        rigAdvisory: adapted ? adapted.rigAdvisory : null,
        safety: adapted
      };
    });
  };

  if (hasCustomOpts) {
    return await loader();
  }
  return await servicesCache.getOrLoad(loader);
}

/**
 * Sets service startup mode and stops/starts it safely (validates service name & startup type).
 */
async function setServiceMode(serviceName, startupType = 'Disabled', options = {}) {
  const allowedModes = new Set(['Disabled', 'Manual', 'Automatic']);
  const safeMode = allowedModes.has(startupType) ? startupType : null;
  if (!safeMode || !serviceName || !/^[a-zA-Z0-9_.\- ]{1,128}$/.test(serviceName)) {
    return { success: false, error: 'Invalid service name or startup mode.' };
  }
  if (isProtectedService(serviceName)) {
    return { success: false, error: 'Refused: Protected OS core, security, anti-cheat, or game launcher service cannot be modified.' };
  }
  const runPs = typeof options.runPowerShellFn === 'function' ? options.runPowerShellFn : runPowerShell;
  const safeSvc = escapePsSingle(serviceName);
  const startIfRunningManual = options.restoreStatus === 'Running' && safeMode === 'Manual';
  const script = `
    $svcName = '${safeSvc}'
    $mode = '${safeMode}'
    $svc = Get-Service -Name $svcName -ErrorAction SilentlyContinue
    if ($svc) {
      $prevStartType = "Manual"
      try { if ($svc.StartType) { $prevStartType = $svc.StartType.ToString() } } catch {}
      $prevStatus = "Stopped"
      try { if ($svc.Status) { $prevStatus = $svc.Status.ToString() } } catch {}

      Set-Service -Name $svcName -StartupType $mode -ErrorAction Stop
      if ($mode -eq 'Disabled') {
        Stop-Service -Name $svcName -Force -ErrorAction SilentlyContinue
      } elseif ($mode -eq 'Automatic'${startIfRunningManual ? " -or $mode -eq 'Manual'" : ''}) {
        Start-Service -Name $svcName -ErrorAction SilentlyContinue
      }
      $afterSvc = Get-Service -Name $svcName -ErrorAction SilentlyContinue
      $afterStart = if ($afterSvc -and $afterSvc.StartType) { $afterSvc.StartType.ToString() } else { $mode }
      $afterStatus = if ($afterSvc -and $afterSvc.Status) { $afterSvc.Status.ToString() } else { "Unknown" }
      [PSCustomObject]@{
        Result = "SUCCESS"
        PrevStartType = $prevStartType
        PrevStatus = $prevStatus
        AfterStartType = $afterStart
        AfterStatus = $afterStatus
      } | ConvertTo-Json -Compress
    } else {
      [PSCustomObject]@{ Result = "NOT_FOUND" } | ConvertTo-Json -Compress
    }
  `;

  const res = await runPs(script);
  servicesCache.invalidate();
  const stdout = String(res?.stdout || '');
  let parsed = null;
  if (stdout) {
    const m = stdout.match(/\{[\s\S]*\}/);
    if (m) {
      try { parsed = JSON.parse(m[0]); } catch {}
    }
  }
  const success = parsed ? parsed.Result === 'SUCCESS' : stdout.includes('SUCCESS');

  if (success && !options.skipLedger) {
    const meta = OPTIMIZABLE_SERVICES.find(s => s.name.toLowerCase() === serviceName.toLowerCase());
    const prevStart = parsed?.PrevStartType || (safeMode === 'Disabled' ? 'Manual' : 'Disabled');
    await configLedger.recordSuiteChange({
      id: `service_mode:${serviceName}`,
      kind: 'service_mode',
      target: serviceName,
      label: meta ? `${meta.displayName} (${serviceName})` : `Service: ${serviceName}`,
      category: 'Background Services',
      originalState: {
        startType: prevStart,
        status: parsed?.PrevStatus || 'Stopped'
      },
      currentState: {
        startType: parsed?.AfterStartType || safeMode,
        status: parsed?.AfterStatus || (safeMode === 'Disabled' ? 'Stopped' : 'Running')
      },
      reversible: true
    }, options.userDataPath).catch(() => {});
  }

  return {
    success,
    error: success ? null : (res?.stderr || (stdout.includes('NOT_FOUND') ? 'Service not found' : 'Failed to configure service startup mode.'))
  };
}

/**
 * Trims standby working sets across idle non-critical Windows processes while protecting OS kernel, audio, DWM & game responsiveness.
 */
function buildSafeMemoryTrimPs({ countVar = '$trimCnt' } = {}) {
  return `
    Add-Type -TypeDefinition @"
    using System;
    using System.Runtime.InteropServices;

    public class MemoryOptimizer {
        const uint PROCESS_SET_QUOTA = 0x0100;
        const uint PROCESS_QUERY_LIMITED_INFORMATION = 0x1000;

        [DllImport("kernel32.dll", SetLastError = true)]
        public static extern IntPtr OpenProcess(uint dwDesiredAccess, bool bInheritHandle, int dwProcessId);
        [DllImport("kernel32.dll", SetLastError = true)]
        public static extern bool CloseHandle(IntPtr hObject);
        [DllImport("psapi.dll")]
        public static extern int EmptyWorkingSet(IntPtr hwProc);
        [DllImport("user32.dll")]
        public static extern IntPtr GetForegroundWindow();
        [DllImport("user32.dll")]
        public static extern uint GetWindowThreadProcessId(IntPtr hWnd, out uint pid);

        public static uint GetForegroundPid() {
            uint fgPid = 0;
            IntPtr fg = GetForegroundWindow();
            if (fg != IntPtr.Zero) GetWindowThreadProcessId(fg, out fgPid);
            return fgPid;
        }

        public static bool TrimPid(int pid, int selfPid, uint fgPid) {
            if (pid <= 4 || pid == selfPid || (fgPid != 0 && pid == (int)fgPid)) return false;
            IntPtr h = OpenProcess(PROCESS_SET_QUOTA | PROCESS_QUERY_LIMITED_INFORMATION, false, pid);
            if (h == IntPtr.Zero) return false;
            try {
                return EmptyWorkingSet(h) != 0;
            } finally {
                CloseHandle(h);
            }
        }
    }
"@ -ErrorAction SilentlyContinue

    $selfPid = $PID
    $fgPid = [MemoryOptimizer]::GetForegroundPid()
    $acProtectedNames = '${PS_PROTECTED_PROCESS_PATTERN}'
    $trimExtraNames = '^(explorer|sihost|ctfmon|runtimebroker|searchhost|startmenuexperiencehost|shellexperiencehost|powershell|pwsh|conhost|windowsterminal|overwolf.*|obs64|obs32|streamlabs.*|discord.*|rtss.*|msiafterburner|nvcontainer|nvdisplay.*|amdrsserv|radeonsoftware|steelseries.*|razer.*|lghub.*|icue.*)$'
    $acProtectedPaths = '${PS_PROTECTED_PATH_PATTERN}'
    ${countVar} = 0
    Get-CimInstance Win32_Process -Property ProcessId,Name,ExecutablePath -ErrorAction SilentlyContinue | ForEach-Object {
        $pId = [int]$_.ProcessId
        $pName = [string]($_.Name -replace '\\.exe$','')
        $pPath = [string]$_.ExecutablePath
        if ($pId -le 4 -or $pId -eq $selfPid -or ($fgPid -ne 0 -and $pId -eq [int]$fgPid)) { return }
        if ([string]::IsNullOrWhiteSpace($pName) -or [string]::IsNullOrWhiteSpace($pPath)) { return }
        if ($pName -match $acProtectedNames -or $pName -match $trimExtraNames) { return }
        if ($pPath -match $acProtectedPaths) { return }
        if ([MemoryOptimizer]::TrimPid($pId, $selfPid, $fgPid)) { ${countVar}++ }
    }
  `;
}

/**
 * Triggers non-destructive OS Working Set memory flush on non-game/non-AC background processes
 * via the SHA-256-verified native helper (`sn_telemetry.exe --trim-ram`), avoiding PowerShell `Add-Type`.
 */
/**
 * Generates rig-tailored guidance for manual working-set RAM trimming based on installed physical memory.
 */
function getRamTrimGuidance(rigProfile = null) {
  const totalGB = Number(rigProfile?.ram?.totalGB) || 0;
  const baseSafety = getSafetyMetadata('ram_trim', 'optimizer');
  const adapted = adaptMetadataForRig(baseSafety, rigProfile, 'optimizer');
  const gamingNote = 'Never run RAM trimming while gaming — Gaming Ultra Mode intentionally avoids automatic working-set flushes to prevent page-fault micro-stutters.';

  if (totalGB <= 0) {
    return {
      totalGB: 0,
      level: 'optional',
      recommendation: 'Optional Manual Trim',
      headline: 'Manual Working-Set Trim (User-Mode Safe)',
      detail: 'Pages idle background app working sets to standby using sn_telemetry.exe while skipping foreground, OS core, and anti-cheat processes.',
      gamingNote,
      safety: adapted
    };
  }
  if (totalGB <= 8) {
    return {
      totalGB,
      level: 'helpful_when_busy',
      recommendation: 'Helpful Before Heavy Apps',
      headline: `${totalGB} GB RAM detected — trim before launching memory-heavy apps`,
      detail: 'With 8 GB or less, trimming idle background browser/app working sets before launching a heavy app or game can reduce paging pressure.',
      gamingNote,
      safety: adapted
    };
  }
  if (totalGB <= 16) {
    return {
      totalGB,
      level: 'optional',
      recommendation: 'Optional',
      headline: `${totalGB} GB RAM detected — Windows manages standby memory well`,
      detail: 'Trimming is optional on 16 GB rigs; use only when long-running background apps hold large idle working sets.',
      gamingNote,
      safety: adapted
    };
  }
  return {
    totalGB,
    level: 'rarely_needed',
    recommendation: 'Rarely Needed',
    headline: `${totalGB} GB RAM detected — trimming is rarely needed`,
    detail: `With ${totalGB} GB installed, keeping Windows Standby List file caches in RAM speeds up app launches and level loads better than flushing.`,
    gamingNote,
    safety: adapted
  };
}

async function measureHiberfilSize(hiberfilPath = 'C:\\hiberfil.sys') {
  if (!hiberfilPath || typeof hiberfilPath !== 'string') return 0;
  try {
    const st = await fs.promises.lstat(hiberfilPath);
    if (st && !st.isSymbolicLink() && st.isFile() && Number.isFinite(st.size) && st.size > 0) {
      return st.size;
    }
  } catch {}
  return 0;
}

async function flushRamWorkingSet() {
  const initialMem = os.freemem();
  const res = await telemetryService.runOneShot(['--trim-ram'], { timeoutMs: 20000 });
  if (!res.ok) {
    return {
      success: false,
      freedBytes: 0,
      freedFormatted: formatBytes(0),
      initialFreeGB: (initialMem / (1024 ** 3)).toFixed(2),
      newFreeGB: (initialMem / (1024 ** 3)).toFixed(2),
      trimmedCount: 0,
      skippedCount: 0,
      error: res.stderr || 'Verified native helper unavailable or failed integrity check.'
    };
  }

  let parsed = {};
  try {
    parsed = JSON.parse(res.stdout || '{}');
  } catch {}

  // Wait brief moment for memory manager to update
  await new Promise(r => setTimeout(r, 400));
  const postMem = os.freemem();
  const freedBytes = Math.max(0, postMem - initialMem);

  return {
    success: true,
    freedBytes,
    freedFormatted: formatBytes(freedBytes),
    initialFreeGB: (initialMem / (1024 ** 3)).toFixed(2),
    newFreeGB: (postMem / (1024 ** 3)).toFixed(2),
    trimmedCount: Number(parsed.trimmedCount) || 0,
    skippedCount: Number(parsed.skippedCount) || 0
  };
}

/**
 * Gets storage drive statistics natively via fs.promises.statfs (~2ms, zero PowerShell boot),
 * falling back to Get-PSDrive only on older runtimes without statfs.
 */
async function getDriveSpace() {
  if (typeof fs.promises?.statfs === 'function') {
    try {
      const letters = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split('');
      const found = [];
      await Promise.all(letters.map(async (letter) => {
        const root = `${letter}:\\`;
        try {
          const st = await fs.promises.statfs(root);
          const bsize = Number(st?.bsize) || 0;
          const blocks = Number(st?.blocks) || 0;
          const bfree = Number(st?.bfree) || 0;
          if (bsize > 0 && blocks > 0) {
            const total = bsize * blocks;
            const free = Math.max(0, bsize * bfree);
            const used = Math.max(0, total - free);
            found.push({
              root,
              total,
              used,
              free,
              totalFormatted: formatBytes(total),
              usedFormatted: formatBytes(used),
              freeFormatted: formatBytes(free),
              usedPercent: total > 0 ? Math.min(100, Math.max(0, Math.round((used / total) * 100))) : 0
            });
          }
        } catch {}
      }));
      if (found.length > 0) {
        found.sort((a, b) => a.root.localeCompare(b.root));
        return found;
      }
    } catch {}
  }

  const script = `
    Get-PSDrive -PSProvider FileSystem | Where-Object { $_.Used -gt 0 -or $_.Free -gt 0 } | Select-Object Root, @{Name="Total"; Expression={$_.Used + $_.Free}}, Used, Free | ConvertTo-Json -Compress
  `;

  const res = await runPowerShell(script);
  if (!res.stdout) return [];
  try {
    const data = JSON.parse(res.stdout);
    if (!data) return [];
    const list = (Array.isArray(data) ? data : [data]).filter(d => d && typeof d === 'object');
    return list.map(d => {
      const total = Math.max(0, Number(d.Total) || 0);
      const used = Math.max(0, Number(d.Used) || 0);
      const free = Math.max(0, Number(d.Free) || 0);
      return {
        root: safeStr(d.Root, 'C:\\'),
        total,
        used,
        free,
        totalFormatted: formatBytes(total),
        usedFormatted: formatBytes(used),
        freeFormatted: formatBytes(free),
        usedPercent: total > 0 ? Math.min(100, Math.max(0, Math.round((used / total) * 100))) : 0
      };
    });
  } catch {
    return [];
  }
}

function formatBytes(bytes, decimals = 1) {
  const n = Number(bytes);
  if (!Number.isFinite(n) || n <= 0) return '0 B';
  const dm = decimals < 0 ? 0 : decimals;
  if (n < 1024) return `${parseFloat(n.toFixed(dm))} B`;
  const k = 1024;
  const sizes = ['B', 'KB', 'MB', 'GB', 'TB', 'PB'];
  const i = Math.min(Math.floor(Math.log(n) / Math.log(k)), sizes.length - 1);
  return parseFloat((n / Math.pow(k, i)).toFixed(dm)) + ' ' + sizes[i];
}

/**
 * Curated Windows debloater tweaks to optimize privacy, latency, and storage.
 */
const DEBLOATER_DEFINITIONS = [
  {
    id: 'telemetry',
    name: 'Windows Diagnostic Telemetry & DiagTrack',
    category: 'Privacy & Telemetry',
    description: 'Disables DiagTrack and dmwappushservice background services and telemetry data harvesting.',
    reclaimImpact: 'Zero Background Data Harvesting',
    safe: true,
    check: `
      $dt = Get-Service -Name "DiagTrack" -ErrorAction SilentlyContinue
      $dm = Get-Service -Name "dmwappushservice" -ErrorAction SilentlyContinue
      ($dt -and $dt.StartType -eq 'Disabled') -and ((-not $dm) -or $dm.StartType -eq 'Disabled')
    `,
    apply: `
      Stop-Service -Name "DiagTrack" -Force -ErrorAction SilentlyContinue
      Set-Service -Name "DiagTrack" -StartupType Disabled -ErrorAction Stop
      if (Get-Service -Name "dmwappushservice" -ErrorAction SilentlyContinue) {
        Stop-Service -Name "dmwappushservice" -Force -ErrorAction SilentlyContinue
        Set-Service -Name "dmwappushservice" -StartupType Disabled -ErrorAction SilentlyContinue
      }
      "OK"
    `,
    revert: `
      Set-Service -Name "DiagTrack" -StartupType Automatic -ErrorAction Stop
      Start-Service -Name "DiagTrack" -ErrorAction SilentlyContinue
      if (Get-Service -Name "dmwappushservice" -ErrorAction SilentlyContinue) {
        Set-Service -Name "dmwappushservice" -StartupType Manual -ErrorAction SilentlyContinue
      }
      "OK"
    `
  },
  {
    id: 'bing_search',
    name: 'Start Menu Bing Web Search & Advertisements',
    category: 'System & Search',
    description: 'Disables cloud Bing search cards and suggestions in the Start menu for instant local file and app indexing.',
    reclaimImpact: 'Instant Start Menu Response',
    safe: true,
    check: `
      $p = Get-ItemProperty -Path "HKCU:\\Software\\Policies\\Microsoft\\Windows\\Explorer" -Name "DisableSearchBoxSuggestions" -ErrorAction SilentlyContinue
      $b = Get-ItemProperty -Path "HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Search" -Name "BingSearchEnabled" -ErrorAction SilentlyContinue
      ($p -and $p.DisableSearchBoxSuggestions -eq 1) -or ($b -and $b.BingSearchEnabled -eq 0)
    `,
    apply: `
      if (!(Test-Path "HKCU:\\Software\\Policies\\Microsoft\\Windows\\Explorer")) {
        New-Item -Path "HKCU:\\Software\\Policies\\Microsoft\\Windows\\Explorer" -Force | Out-Null
      }
      Set-ItemProperty -Path "HKCU:\\Software\\Policies\\Microsoft\\Windows\\Explorer" -Name "DisableSearchBoxSuggestions" -Value 1 -Type DWord -Force
      if (!(Test-Path "HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Search")) {
        New-Item -Path "HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Search" -Force | Out-Null
      }
      Set-ItemProperty -Path "HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Search" -Name "BingSearchEnabled" -Value 0 -Type DWord -Force
      "OK"
    `,
    revert: `
      Remove-ItemProperty -Path "HKCU:\\Software\\Policies\\Microsoft\\Windows\\Explorer" -Name "DisableSearchBoxSuggestions" -ErrorAction SilentlyContinue
      Set-ItemProperty -Path "HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Search" -Name "BingSearchEnabled" -Value 1 -Type DWord -Force -ErrorAction SilentlyContinue
      "OK"
    `
  },
  {
    id: 'game_dvr',
    name: 'Game DVR Background Screen Recording',
    category: 'Gaming & Latency',
    description: 'Disables background gameplay capture buffering to prevent GPU micro-stuttering and input lag.',
    reclaimImpact: 'Lower Frame Time Jitter',
    safe: true,
    check: `
      $g = Get-ItemProperty -Path "HKCU:\\System\\GameConfigStore" -Name "GameDVR_Enabled" -ErrorAction SilentlyContinue
      $g -and $g.GameDVR_Enabled -eq 0
    `,
    apply: `
      if (!(Test-Path "HKCU:\\System\\GameConfigStore")) {
        New-Item -Path "HKCU:\\System\\GameConfigStore" -Force | Out-Null
      }
      Set-ItemProperty -Path "HKCU:\\System\\GameConfigStore" -Name "GameDVR_Enabled" -Value 0 -Type DWord -Force
      if (!(Test-Path "HKLM:\\SOFTWARE\\Policies\\Microsoft\\Windows\\GameDVR")) {
        New-Item -Path "HKLM:\\SOFTWARE\\Policies\\Microsoft\\Windows\\GameDVR" -Force | Out-Null
      }
      Set-ItemProperty -Path "HKLM:\\SOFTWARE\\Policies\\Microsoft\\Windows\\GameDVR" -Name "AllowGameDVR" -Value 0 -Type DWord -Force -ErrorAction SilentlyContinue
      "OK"
    `,
    revert: `
      if (Test-Path "HKCU:\\System\\GameConfigStore") {
        Set-ItemProperty -Path "HKCU:\\System\\GameConfigStore" -Name "GameDVR_Enabled" -Value 1 -Type DWord -Force -ErrorAction SilentlyContinue
      }
      if (Test-Path "HKLM:\\SOFTWARE\\Policies\\Microsoft\\Windows\\GameDVR") {
        Remove-ItemProperty -Path "HKLM:\\SOFTWARE\\Policies\\Microsoft\\Windows\\GameDVR" -Name "AllowGameDVR" -ErrorAction SilentlyContinue
      }
      "OK"
    `
  },
  {
    id: 'delivery_optimization',
    name: 'Delivery Optimization P2P Internet Uploads',
    category: 'Network & Bandwidth',
    description: 'Restricts Windows Update from uploading update files to external PCs across the public internet.',
    reclaimImpact: 'Conserves Upload Bandwidth',
    safe: true,
    check: `
      $d = Get-ItemProperty -Path "HKLM:\\SOFTWARE\\Policies\\Microsoft\\Windows\\DeliveryOptimization" -Name "DODownloadMode" -ErrorAction SilentlyContinue
      $d -and ($d.DODownloadMode -eq 99 -or $d.DODownloadMode -eq 0)
    `,
    apply: `
      if (!(Test-Path "HKLM:\\SOFTWARE\\Policies\\Microsoft\\Windows\\DeliveryOptimization")) {
        New-Item -Path "HKLM:\\SOFTWARE\\Policies\\Microsoft\\Windows\\DeliveryOptimization" -Force -ErrorAction Stop | Out-Null
      }
      Set-ItemProperty -Path "HKLM:\\SOFTWARE\\Policies\\Microsoft\\Windows\\DeliveryOptimization" -Name "DODownloadMode" -Value 99 -Type DWord -Force -ErrorAction Stop
      "OK"
    `,
    revert: `
      if (Get-ItemProperty -Path "HKLM:\\SOFTWARE\\Policies\\Microsoft\\Windows\\DeliveryOptimization" -Name "DODownloadMode" -ErrorAction SilentlyContinue) {
        Remove-ItemProperty -Path "HKLM:\\SOFTWARE\\Policies\\Microsoft\\Windows\\DeliveryOptimization" -Name "DODownloadMode" -ErrorAction Stop
      }
      "OK"
    `
  },
  {
    id: 'consumer_features',
    name: 'Automatic Suggested Apps & Cloud Bloatware',
    category: 'System & Bloatware',
    description: 'Stops Windows from auto-installing suggested promotional apps and sponsored third-party store packages.',
    reclaimImpact: 'Zero Unsolicited Appx Installs',
    safe: true,
    check: `
      $c = Get-ItemProperty -Path "HKLM:\\SOFTWARE\\Policies\\Microsoft\\Windows\\CloudContent" -Name "DisableWindowsConsumerFeatures" -ErrorAction SilentlyContinue
      $c -and $c.DisableWindowsConsumerFeatures -eq 1
    `,
    apply: `
      if (!(Test-Path "HKLM:\\SOFTWARE\\Policies\\Microsoft\\Windows\\CloudContent")) {
        New-Item -Path "HKLM:\\SOFTWARE\\Policies\\Microsoft\\Windows\\CloudContent" -Force -ErrorAction Stop | Out-Null
      }
      Set-ItemProperty -Path "HKLM:\\SOFTWARE\\Policies\\Microsoft\\Windows\\CloudContent" -Name "DisableWindowsConsumerFeatures" -Value 1 -Type DWord -Force -ErrorAction Stop
      if (Test-Path "HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\ContentDeliveryManager") {
        Set-ItemProperty -Path "HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\ContentDeliveryManager" -Name "SilentInstalledAppsEnabled" -Value 0 -Type DWord -Force -ErrorAction SilentlyContinue
        Set-ItemProperty -Path "HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\ContentDeliveryManager" -Name "SystemPaneSuggestionsEnabled" -Value 0 -Type DWord -Force -ErrorAction SilentlyContinue
      }
      "OK"
    `,
    revert: `
      if (Get-ItemProperty -Path "HKLM:\\SOFTWARE\\Policies\\Microsoft\\Windows\\CloudContent" -Name "DisableWindowsConsumerFeatures" -ErrorAction SilentlyContinue) {
        Remove-ItemProperty -Path "HKLM:\\SOFTWARE\\Policies\\Microsoft\\Windows\\CloudContent" -Name "DisableWindowsConsumerFeatures" -ErrorAction Stop
      }
      if (Test-Path "HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\ContentDeliveryManager") {
        Set-ItemProperty -Path "HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\ContentDeliveryManager" -Name "SilentInstalledAppsEnabled" -Value 1 -Type DWord -Force -ErrorAction SilentlyContinue
        Set-ItemProperty -Path "HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\ContentDeliveryManager" -Name "SystemPaneSuggestionsEnabled" -Value 1 -Type DWord -Force -ErrorAction SilentlyContinue
      }
      "OK"
    `
  },
  {
    id: 'hibernation',
    name: 'Hibernation Storage Reclamation (hiberfil.sys)',
    category: 'Storage Reclaim',
    description: 'Disables hibernation to immediately delete C:\\hiberfil.sys and reclaim actual on-disk hibernation space.',
    reclaimImpact: 'Reclaims C:\\hiberfil.sys space',
    safe: true,
    check: `
      $hp = Get-ItemProperty -Path "HKLM:\\SYSTEM\\CurrentControlSet\\Control\\Power" -Name "HibernateEnabled" -ErrorAction SilentlyContinue
      $hp -and ($hp.HibernateEnabled -eq 0)
    `,
    apply: `
      $out = (powercfg /hibernate off 2>&1 | Out-String).Trim()
      if ($LASTEXITCODE -ne 0) { throw ($out -replace '\\s+', ' ') }
      "OK"
    `,
    revert: `
      $out = (powercfg /hibernate on 2>&1 | Out-String).Trim()
      if ($LASTEXITCODE -ne 0) { throw ($out -replace '\\s+', ' ') }
      "OK"
    `
  },
  {
    id: 'ultimate_power',
    name: 'Ultimate Performance Power Plan',
    category: 'Power & Performance',
    description: 'Unlocks and activates the hidden Windows Ultimate Performance power profile with 0% CPU core parking.',
    reclaimImpact: 'Maximum Clock Frequency',
    safe: true,
    check: `
      $scheme = (powercfg /getactivescheme | Out-String)
      $scheme -match "e9a42b02-d5df-448d-aa00-03f14749eb61|Ultimate Performance|High performance"
    `,
    apply: `
      if (!(Test-Path "HKCU:\\Software\\SkullNeelsPCSuite")) { New-Item -Path "HKCU:\\Software\\SkullNeelsPCSuite" -Force | Out-Null }
      $cur = (powercfg /getactivescheme | Out-String)
      if ($cur -match '([0-9a-fA-F-]{36})' -and $Matches[1] -ne 'e9a42b02-d5df-448d-aa00-03f14749eb61') {
        Set-ItemProperty -Path "HKCU:\\Software\\SkullNeelsPCSuite" -Name "PrevDebloatPowerGuid" -Value $Matches[1] -Force -ErrorAction SilentlyContinue
      }
      $existing = (powercfg /list | Select-String -Pattern "Ultimate Performance" | Select-Object -First 1)
      $guid = $null
      if ($existing -and $existing.Line -match '([0-9a-fA-F-]{36})') {
        $guid = $Matches[1]
      } else {
        $dupOut = (powercfg -duplicatescheme e9a42b02-d5df-448d-aa00-03f14749eb61 2>&1 | Out-String)
        if ($dupOut -match '([0-9a-fA-F-]{36})') {
          $guid = $Matches[1]
        }
      }
      if ($guid) {
        $actOut = (powercfg /setactive $guid 2>&1 | Out-String).Trim()
      } else {
        $actOut = (powercfg /setactive 8c5e7fda-e8bf-4a96-9a85-a6e23a8c635c 2>&1 | Out-String).Trim()
      }
      if ($LASTEXITCODE -ne 0) { throw ($actOut -replace '\\s+', ' ') }
      "OK"
    `,
    revert: `
      $saved = Get-ItemProperty -Path "HKCU:\\Software\\SkullNeelsPCSuite" -Name "PrevDebloatPowerGuid" -ErrorAction SilentlyContinue
      $targetGuid = if ($saved -and $saved.PrevDebloatPowerGuid -match '^[0-9a-fA-F-]{36}$') { $saved.PrevDebloatPowerGuid } else { '381b4222-f694-41f0-9685-ff5bb260df2e' }
      $revOut = (powercfg /setactive $targetGuid 2>&1 | Out-String).Trim()
      if ($LASTEXITCODE -ne 0) {
        $revOut = (powercfg /setactive 381b4222-f694-41f0-9685-ff5bb260df2e 2>&1 | Out-String).Trim()
      }
      if ($LASTEXITCODE -ne 0) { throw ($revOut -replace '\\s+', ' ') }
      "OK"
    `
  },
  {
    id: 'visual_fx',
    name: 'UI Desktop & Window Animation Snappiness',
    category: 'UI & Response Speed',
    description: 'Reduces menu and window pop delay from 400ms to 10ms for instant snapping desktop UI responsiveness.',
    reclaimImpact: 'Instant UI Snapping',
    safe: true,
    check: `
      $m = Get-ItemProperty -Path "HKCU:\\Control Panel\\Desktop" -Name "MenuShowDelay" -ErrorAction SilentlyContinue
      $m -and $m.MenuShowDelay -eq '10'
    `,
    apply: `
      Set-ItemProperty -Path "HKCU:\\Control Panel\\Desktop" -Name "MenuShowDelay" -Value "10" -Force
      "OK"
    `,
    revert: `
      Set-ItemProperty -Path "HKCU:\\Control Panel\\Desktop" -Name "MenuShowDelay" -Value "400" -Force
      "OK"
    `
  },
  {
    id: 'ntfs_speed',
    name: 'NTFS 8.3 Name Generation & Timestamp Debloat',
    category: 'Disk & I/O Throughput',
    description: 'Disables legacy 16-bit 8.3 filename generation and last access timestamp writes on SSDs for maximum file throughput.',
    reclaimImpact: 'Boosts SSD Read/Write Speed',
    safe: true,
    check: `
      $n = Get-ItemProperty -Path "HKLM:\\SYSTEM\\CurrentControlSet\\Control\\FileSystem" -ErrorAction SilentlyContinue
      $n -and ($n.NtfsDisable8dot3NameCreation -eq 1) -and ($n.NtfsDisableLastAccessUpdate -eq 1)
    `,
    apply: `
      $fsPath = "HKLM:\\SYSTEM\\CurrentControlSet\\Control\\FileSystem"
      $suiteKey = "HKCU:\\Software\\SkullNeelsPCSuite"
      if (!(Test-Path $suiteKey)) { New-Item -Path $suiteKey -Force | Out-Null }
      $curFs = Get-ItemProperty -Path $fsPath -ErrorAction SilentlyContinue
      $saved = Get-ItemProperty -Path $suiteKey -ErrorAction SilentlyContinue
      function ConvertTo-UInt32Safe($raw, $fallback) {
        if ($null -eq $raw) { return [uint32]$fallback }
        $n = [int64]$raw
        if ($n -lt 0) { return [BitConverter]::ToUInt32([BitConverter]::GetBytes([int]$n), 0) }
        return [uint32]$n
      }
      if ($curFs -and $null -ne $curFs.NtfsDisable8dot3NameCreation -and ($null -eq $saved -or $null -eq $saved.PrevNtfsDisable8dot3NameCreation)) {
        $v8 = ConvertTo-UInt32Safe $curFs.NtfsDisable8dot3NameCreation 2
        if ($v8 -ne 1) {
          Set-ItemProperty -Path $suiteKey -Name "PrevNtfsDisable8dot3NameCreation" -Value $v8 -Type DWord -Force -ErrorAction SilentlyContinue
        }
      }
      if ($curFs -and $null -ne $curFs.NtfsDisableLastAccessUpdate -and ($null -eq $saved -or $null -eq $saved.PrevNtfsDisableLastAccessUpdate)) {
        $vLa = ConvertTo-UInt32Safe $curFs.NtfsDisableLastAccessUpdate 0x80000002
        if ($vLa -ne 1) {
          Set-ItemProperty -Path $suiteKey -Name "PrevNtfsDisableLastAccessUpdate" -Value $vLa -Type DWord -Force -ErrorAction SilentlyContinue
        }
      }
      Set-ItemProperty -Path $fsPath -Name "NtfsDisable8dot3NameCreation" -Value 1 -Type DWord -Force -ErrorAction Stop
      Set-ItemProperty -Path $fsPath -Name "NtfsDisableLastAccessUpdate" -Value 1 -Type DWord -Force -ErrorAction Stop
      "OK"
    `,
    revert: `
      $fsPath = "HKLM:\\SYSTEM\\CurrentControlSet\\Control\\FileSystem"
      $saved = Get-ItemProperty -Path "HKCU:\\Software\\SkullNeelsPCSuite" -ErrorAction SilentlyContinue
      function ConvertTo-UInt32Safe($raw, $fallback) {
        if ($null -eq $raw) { return [uint32]$fallback }
        $n = [int64]$raw
        if ($n -lt 0) { return [BitConverter]::ToUInt32([BitConverter]::GetBytes([int]$n), 0) }
        return [uint32]$n
      }
      $target8dot3 = if ($saved -and $null -ne $saved.PrevNtfsDisable8dot3NameCreation) { ConvertTo-UInt32Safe $saved.PrevNtfsDisable8dot3NameCreation 2 } else { [uint32]2 }
      $targetLastAccess = if ($saved -and $null -ne $saved.PrevNtfsDisableLastAccessUpdate) { ConvertTo-UInt32Safe $saved.PrevNtfsDisableLastAccessUpdate 0x80000002 } else { [uint32]0x80000002 }
      Set-ItemProperty -Path $fsPath -Name "NtfsDisable8dot3NameCreation" -Value $target8dot3 -Type DWord -Force -ErrorAction Stop
      Set-ItemProperty -Path $fsPath -Name "NtfsDisableLastAccessUpdate" -Value $targetLastAccess -Type DWord -Force -ErrorAction Stop
      "OK"
    `
  },
  {
    id: 'network_throttling',
    name: 'Windows Network Gaming Throttling Index',
    category: 'Gaming & Latency',
    description: 'Disables Windows background network packet throttling completely for minimum in-game ping and zero jitter.',
    reclaimImpact: 'Zero Network Packet Throttling',
    safe: true,
    check: `
      $t = Get-ItemProperty -Path "HKLM:\\SOFTWARE\\Microsoft\\Windows NT\\CurrentVersion\\Multimedia\\SystemProfile" -Name "NetworkThrottlingIndex" -ErrorAction SilentlyContinue
      $t -and ($t.NetworkThrottlingIndex -eq [uint32]::MaxValue -or $t.NetworkThrottlingIndex -eq 4294967295 -or $t.NetworkThrottlingIndex -eq -1)
    `,
    apply: `
      if (!(Test-Path "HKLM:\\SOFTWARE\\Microsoft\\Windows NT\\CurrentVersion\\Multimedia\\SystemProfile")) {
        New-Item -Path "HKLM:\\SOFTWARE\\Microsoft\\Windows NT\\CurrentVersion\\Multimedia\\SystemProfile" -Force -ErrorAction Stop | Out-Null
      }
      Set-ItemProperty -Path "HKLM:\\SOFTWARE\\Microsoft\\Windows NT\\CurrentVersion\\Multimedia\\SystemProfile" -Name "NetworkThrottlingIndex" -Value ([uint32]4294967295) -Type DWord -Force -ErrorAction Stop
      Set-ItemProperty -Path "HKLM:\\SOFTWARE\\Microsoft\\Windows NT\\CurrentVersion\\Multimedia\\SystemProfile" -Name "SystemResponsiveness" -Value 0 -Type DWord -Force -ErrorAction Stop
      "OK"
    `,
    revert: `
      Set-ItemProperty -Path "HKLM:\\SOFTWARE\\Microsoft\\Windows NT\\CurrentVersion\\Multimedia\\SystemProfile" -Name "NetworkThrottlingIndex" -Value 10 -Type DWord -Force -ErrorAction Stop
      Set-ItemProperty -Path "HKLM:\\SOFTWARE\\Microsoft\\Windows NT\\CurrentVersion\\Multimedia\\SystemProfile" -Name "SystemResponsiveness" -Value 20 -Type DWord -Force -ErrorAction Stop
      "OK"
    `
  }
];

/**
 * Gets the current status of all debloater tweaks.
 */
async function getDebloaterTweaks(options = {}) {
  const hasCustomOpts = Boolean(options.hiberfilPath || options.rigProfile || options.runPowerShellFn || options.forceRefresh);
  const loader = async () => {
    const runPs = typeof options.runPowerShellFn === 'function' ? options.runPowerShellFn : runPowerShell;
    const checkBlocks = DEBLOATER_DEFINITIONS.map(d => `
    $c_${d.id} = try {
      [bool](& {
        ${d.check.trim()}
      })
    } catch { $false }
  `).join('\n');

    const jsonBlock = `
    [PSCustomObject]@{
      ${DEBLOATER_DEFINITIONS.map(d => `${d.id} = [bool]$c_${d.id}`).join('\n')}
    } | ConvertTo-Json -Compress
  `;

    const script = `$ErrorActionPreference = 'SilentlyContinue'\n${checkBlocks}\n${jsonBlock}`;
    const [res, rigProfile, hiberfilBytes] = await Promise.all([
      runPs(script),
      options.rigProfile !== undefined ? Promise.resolve(options.rigProfile) : getRigProfile().catch(() => null),
      measureHiberfilSize(options.hiberfilPath || 'C:\\hiberfil.sys')
    ]);

    let states = {};
    if (res && res.stdout) {
      try {
        const parsed = JSON.parse(res.stdout);
        if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
          states = parsed;
        }
      } catch {}
    }

    const isLaptopOrBattery = Boolean(rigProfile?.chassis?.isLaptop || rigProfile?.power?.hasBattery);

    return DEBLOATER_DEFINITIONS.map(def => {
      const isApplied = Boolean(states[def.id]);
      const baseSafety = getSafetyMetadata(def.id, 'debloater');
      const adapted = adaptMetadataForRig(baseSafety, rigProfile, 'debloater');
      let description = def.description;
      let reclaimImpact = def.reclaimImpact;
      let rigWarning = null;
      const extraFields = {};

      if (def.id === 'hibernation') {
        extraFields.hiberfilBytes = hiberfilBytes;
        if (hiberfilBytes > 0) {
          const formatted = formatBytes(hiberfilBytes);
          reclaimImpact = `Reclaims ${formatted}`;
          description = `Disables hibernation to remove C:\\hiberfil.sys (${formatted} currently on disk).`;
        } else {
          reclaimImpact = isApplied ? 'Hibernation Off (0 B hiberfil.sys)' : '0 B on disk (hiberfil.sys inactive)';
          description = 'Disables Windows hibernation and deletes C:\\hiberfil.sys when present (currently 0 B on disk).';
        }
        if (isLaptopOrBattery) {
          rigWarning = adapted?.rigAdvisory || 'Laptop detected: disabling hibernation disables Fast Startup and sleep-to-disk battery protection.';
        }
      } else if (def.id === 'ultimate_power' && isLaptopOrBattery) {
        rigWarning = adapted?.rigAdvisory || 'Laptop detected: Ultimate Performance prevents CPU downclocking and increases battery drain and heat.';
      }

      return {
        id: def.id,
        name: def.name,
        category: def.category,
        description,
        reclaimImpact,
        safe: def.safe,
        isApplied,
        tier: adapted ? adapted.tier : 'optional',
        defaultSelected: false,
        chips: adapted ? adapted.chips : [],
        rigAdvisory: adapted ? adapted.rigAdvisory : null,
        rigWarning,
        safety: adapted,
        ...extraFields
      };
    });
  };

  if (hasCustomOpts) {
    return await loader();
  }
  return await debloatCache.getOrLoad(loader);
}

/**
 * Applies or reverts a debloater tweak and records baseline state in the Config Ledger.
 */
async function setDebloaterTweak(tweakId, enable = true, options = {}) {
  const tweak = DEBLOATER_DEFINITIONS.find(t => t.id === tweakId);
  if (!tweak) {
    return { success: false, error: `Unknown debloater tweak: ${tweakId}` };
  }

  const runPs = typeof options.runPowerShellFn === 'function' ? options.runPowerShellFn : runPowerShell;
  let actionScript = enable ? tweak.apply : tweak.revert;
  if (tweakId === 'ntfs_speed' && !enable && options.restoreValues && typeof options.restoreValues === 'object') {
    const raw8 = options.restoreValues.ntfsDisable8dot3NameCreation;
    const rawLa = options.restoreValues.ntfsDisableLastAccessUpdate;
    const safe8 = Number.isFinite(Number(raw8)) && Number(raw8) >= 0 && Number(raw8) <= 3 ? Math.trunc(Number(raw8)) : 2;
    const safeLa = Number.isFinite(Number(rawLa)) && Number(rawLa) >= 0 && Number(rawLa) <= 0xFFFFFFFF ? Math.trunc(Number(rawLa)) : 0x80000002;
    actionScript = `
      $fsPath = "HKLM:\\SYSTEM\\CurrentControlSet\\Control\\FileSystem"
      Set-ItemProperty -Path $fsPath -Name "NtfsDisable8dot3NameCreation" -Value ([uint32]${safe8}) -Type DWord -Force -ErrorAction Stop
      Set-ItemProperty -Path $fsPath -Name "NtfsDisableLastAccessUpdate" -Value ([uint32]${safeLa}) -Type DWord -Force -ErrorAction Stop
      "OK"
    `;
  }

  const ntfsBeforeCapture = tweakId === 'ntfs_speed' ? `
    $fsBefore = Get-ItemProperty -Path "HKLM:\\SYSTEM\\CurrentControlSet\\Control\\FileSystem" -ErrorAction SilentlyContinue
    $before8 = if ($fsBefore -and $null -ne $fsBefore.NtfsDisable8dot3NameCreation) {
      if ([int64]$fsBefore.NtfsDisable8dot3NameCreation -lt 0) { [BitConverter]::ToUInt32([BitConverter]::GetBytes([int]$fsBefore.NtfsDisable8dot3NameCreation), 0) } else { [uint32]$fsBefore.NtfsDisable8dot3NameCreation }
    } else { $null }
    $beforeLa = if ($fsBefore -and $null -ne $fsBefore.NtfsDisableLastAccessUpdate) {
      if ([int64]$fsBefore.NtfsDisableLastAccessUpdate -lt 0) { [BitConverter]::ToUInt32([BitConverter]::GetBytes([int]$fsBefore.NtfsDisableLastAccessUpdate), 0) } else { [uint32]$fsBefore.NtfsDisableLastAccessUpdate }
    } else { $null }
  ` : '';
  const ntfsAfterCapture = tweakId === 'ntfs_speed' ? `
    $fsAfter = Get-ItemProperty -Path "HKLM:\\SYSTEM\\CurrentControlSet\\Control\\FileSystem" -ErrorAction SilentlyContinue
    $after8 = if ($fsAfter -and $null -ne $fsAfter.NtfsDisable8dot3NameCreation) {
      if ([int64]$fsAfter.NtfsDisable8dot3NameCreation -lt 0) { [BitConverter]::ToUInt32([BitConverter]::GetBytes([int]$fsAfter.NtfsDisable8dot3NameCreation), 0) } else { [uint32]$fsAfter.NtfsDisable8dot3NameCreation }
    } else { $null }
    $afterLa = if ($fsAfter -and $null -ne $fsAfter.NtfsDisableLastAccessUpdate) {
      if ([int64]$fsAfter.NtfsDisableLastAccessUpdate -lt 0) { [BitConverter]::ToUInt32([BitConverter]::GetBytes([int]$fsAfter.NtfsDisableLastAccessUpdate), 0) } else { [uint32]$fsAfter.NtfsDisableLastAccessUpdate }
    } else { $null }
  ` : '';

  const fullScript = `
    $before = try {
      [bool](& {
        ${tweak.check.trim()}
      })
    } catch { $false }
    ${ntfsBeforeCapture}
    $errActionMsg = $null
    try {
      ${actionScript}
    } catch {
      $errActionMsg = $_.Exception.Message
    }
    $after = try {
      [bool](& {
        ${tweak.check.trim()}
      })
    } catch { $false }
    ${ntfsAfterCapture}
    [PSCustomObject]@{
      BeforeState = $before
      AfterState = $after
      ${tweakId === 'ntfs_speed' ? 'Before8dot3 = $before8\n      BeforeLastAccess = $beforeLa\n      After8dot3 = $after8\n      AfterLastAccess = $afterLa' : ''}
      Error = $errActionMsg
    } | ConvertTo-Json -Compress
  `;
  const res = await runPs(fullScript);
  debloatCache.invalidate();
  gamingCache.invalidate();

  let beforeState = null;
  let afterState = null;
  let psError = null;
  let parsed = null;
  if (res && res.stdout) {
    const jsonMatch = res.stdout.match(/\{[\s\S]*\}/);
    if (jsonMatch) {
      try {
        parsed = JSON.parse(jsonMatch[0]);
        if (parsed && typeof parsed === 'object') {
          if (typeof parsed.BeforeState === 'boolean') beforeState = parsed.BeforeState;
          if (typeof parsed.AfterState === 'boolean') afterState = parsed.AfterState;
          psError = parsed.Error || null;
        }
      } catch {}
    }
  }

  const stateMatchesTarget = afterState === null
    ? (Boolean(res?.stdout?.includes('OK')) && !res?.stderr && res?.code === 0)
    : (afterState === Boolean(enable));

  if (stateMatchesTarget && !options.skipLedger) {
    const origState = {
      isApplied: beforeState !== null ? beforeState : !Boolean(enable)
    };
    const currState = {
      isApplied: afterState !== null ? afterState : Boolean(enable)
    };
    if (tweakId === 'ntfs_speed' && parsed) {
      if (parsed.Before8dot3 !== null && parsed.Before8dot3 !== undefined) {
        origState.ntfsDisable8dot3NameCreation = Number(parsed.Before8dot3);
      }
      if (parsed.BeforeLastAccess !== null && parsed.BeforeLastAccess !== undefined) {
        origState.ntfsDisableLastAccessUpdate = Number(parsed.BeforeLastAccess);
      }
      if (parsed.After8dot3 !== null && parsed.After8dot3 !== undefined) {
        currState.ntfsDisable8dot3NameCreation = Number(parsed.After8dot3);
      }
      if (parsed.AfterLastAccess !== null && parsed.AfterLastAccess !== undefined) {
        currState.ntfsDisableLastAccessUpdate = Number(parsed.AfterLastAccess);
      }
    }
    await configLedger.recordSuiteChange({
      id: `debloat_tweak:${tweakId}`,
      kind: 'debloat_tweak',
      target: tweakId,
      label: tweak.name,
      category: tweak.category,
      originalState: origState,
      currentState: currState,
      reversible: true
    }, options.userDataPath).catch(() => {});
  }

  return {
    success: stateMatchesTarget,
    tweakId,
    enabled: enable,
    isApplied: afterState !== null ? afterState : Boolean(enable),
    error: stateMatchesTarget
      ? null
      : (psError || res?.stderr || `Change did not persist — run SkullNeel's PC Suite as Administrator to ${enable ? 'apply' : 'revert'} "${tweak.name}".`)
  };
}

/**
 * Checks whether Gaming Ultra Mode is currently active.
 */
async function getGamingUltraModeStatus(options = {}) {
  const hasCustomOpts = Boolean(options.rigProfile || options.runPowerShellFn || options.forceRefresh);
  const loader = async () => {
    const runPs = typeof options.runPowerShellFn === 'function' ? options.runPowerShellFn : runPowerShell;
    const script = `
    $scheme = (powercfg /getactivescheme | Out-String)
    $isUltPower = $scheme -match "e9a42b02-d5df-448d-aa00-03f14749eb61|8c5e7fda-e8bf-4a96-9a85-a6e23a8c635c|Ultimate Performance|High performance"
    $marker = Get-ItemProperty -Path "HKCU:\\Software\\SkullNeelsPCSuite" -Name "GamingUltraFallback" -ErrorAction SilentlyContinue
    $hasPowerFallback = $marker -and $marker.GamingUltraFallback -eq 1
    $t = Get-ItemProperty -Path "HKLM:\\SOFTWARE\\Microsoft\\Windows NT\\CurrentVersion\\Multimedia\\SystemProfile" -Name "NetworkThrottlingIndex" -ErrorAction SilentlyContinue
    $isNetThrottled = $t -and ($t.NetworkThrottlingIndex -eq [uint32]::MaxValue -or $t.NetworkThrottlingIndex -eq 4294967295 -or $t.NetworkThrottlingIndex -eq -1)
    [PSCustomObject]@{
      Active = [bool](($isUltPower -or $hasPowerFallback) -and $isNetThrottled)
      PowerScheme = "$scheme".Trim()
    } | ConvertTo-Json -Compress
  `;
    const [res, rigProfile] = await Promise.all([
      runPs(script),
      options.rigProfile !== undefined ? Promise.resolve(options.rigProfile) : getRigProfile().catch(() => null)
    ]);

    const baseSafety = getSafetyMetadata('gaming_ultra', 'debloater');
    const adapted = adaptMetadataForRig(baseSafety, rigProfile, 'debloater');
    const rigFields = {
      tier: adapted ? adapted.tier : 'caution',
      defaultSelected: false,
      chips: adapted ? adapted.chips : [],
      rigAdvisory: adapted ? adapted.rigAdvisory : null,
      safety: adapted,
      isLaptop: Boolean(rigProfile?.chassis?.isLaptop || rigProfile?.power?.hasBattery),
      onBattery: Boolean(rigProfile?.power?.onBattery)
    };

    if (!res || !res.stdout) return { active: false, ...rigFields };
    try {
      const d = JSON.parse(res.stdout);
      return { active: Boolean(d.Active), powerScheme: String(d.PowerScheme || ''), ...rigFields };
    } catch {
      return { active: false, ...rigFields };
    }
  };

  if (hasCustomOpts) {
    return await loader();
  }
  return await gamingCache.getOrLoad(loader);
}

/**
 * Activates or deactivates Gaming Ultra Mode and captures baseline in Config Ledger.
 */
async function setGamingUltraMode(enable = true, options = {}) {
  const runPs = typeof options.runPowerShellFn === 'function' ? options.runPowerShellFn : runPowerShell;
  const restore = (options.restoreValues && typeof options.restoreValues === 'object') ? options.restoreValues : null;
  let script = '';
  if (enable) {
    script = `
      $errors = @()
      if (!(Test-Path "HKCU:\\Software\\SkullNeelsPCSuite")) {
        New-Item -Path "HKCU:\\Software\\SkullNeelsPCSuite" -Force | Out-Null
      }

      # Capture pre-change snapshot BEFORE applying Gaming Ultra
      $curScheme = (powercfg /getactivescheme | Out-String)
      $beforeGuid = if ($curScheme -match '([0-9a-fA-F-]{36})') { $Matches[1] } else { '' }
      $isUltBefore = $curScheme -match "e9a42b02-d5df-448d-aa00-03f14749eb61|8c5e7fda-e8bf-4a96-9a85-a6e23a8c635c|Ultimate Performance|High performance"
      $markerBefore = Get-ItemProperty -Path "HKCU:\\Software\\SkullNeelsPCSuite" -Name "GamingUltraFallback" -ErrorAction SilentlyContinue
      $hasFallbackBefore = $markerBefore -and $markerBefore.GamingUltraFallback -eq 1
      $sysProfBefore = Get-ItemProperty -Path "HKLM:\\SOFTWARE\\Microsoft\\Windows NT\\CurrentVersion\\Multimedia\\SystemProfile" -ErrorAction SilentlyContinue
      $beforeThrottle = if ($sysProfBefore -and $null -ne $sysProfBefore.NetworkThrottlingIndex) { [string]$sysProfBefore.NetworkThrottlingIndex } else { $null }
      $beforeResp = if ($sysProfBefore -and $null -ne $sysProfBefore.SystemResponsiveness) { [int]$sysProfBefore.SystemResponsiveness } else { $null }
      $isNetThrottledBefore = $sysProfBefore -and ($sysProfBefore.NetworkThrottlingIndex -eq [uint32]::MaxValue -or $sysProfBefore.NetworkThrottlingIndex -eq 4294967295 -or $sysProfBefore.NetworkThrottlingIndex -eq -1)
      $beforeActive = [bool](($isUltBefore -or $hasFallbackBefore) -and $isNetThrottledBefore)
      $gdvrBefore = Get-ItemProperty -Path "HKCU:\\System\\GameConfigStore" -Name "GameDVR_Enabled" -ErrorAction SilentlyContinue
      $beforeGameDvr = if ($gdvrBefore -and $null -ne $gdvrBefore.GameDVR_Enabled) { [int]$gdvrBefore.GameDVR_Enabled } else { $null }

      # Save prior active power scheme and WSearch state for clean restore
      if ($beforeGuid -and $beforeGuid -ne 'e9a42b02-d5df-448d-aa00-03f14749eb61') {
        Set-ItemProperty -Path "HKCU:\\Software\\SkullNeelsPCSuite" -Name "PrevPowerSchemeGuid" -Value $beforeGuid -Force -ErrorAction SilentlyContinue
      }
      $wsSvc = Get-Service -Name "WSearch" -ErrorAction SilentlyContinue
      $wsWasRunning = if ($wsSvc -and $wsSvc.Status -eq 'Running') { 1 } else { 0 }
      Set-ItemProperty -Path "HKCU:\\Software\\SkullNeelsPCSuite" -Name "PrevWSearchRunning" -Value $wsWasRunning -Type DWord -Force -ErrorAction SilentlyContinue

      # 1. Unlock & Set Ultimate Performance (or High Performance, or Modern Standby fallback)
      $powerApplied = $false
      $usedFallback = 0
      $existing = (powercfg /list | Select-String -Pattern "Ultimate Performance" | Select-Object -First 1)
      $guid = $null
      if ($existing -and $existing.Line -match '([0-9a-fA-F-]{36})') {
        $guid = $Matches[1]
      } else {
        $dupOut = (powercfg -duplicatescheme e9a42b02-d5df-448d-aa00-03f14749eb61 2>&1 | Out-String)
        if ($dupOut -match '([0-9a-fA-F-]{36})') { $guid = $Matches[1] }
      }
      if ($guid) {
        powercfg /setactive $guid 2>&1 | Out-Null
        if ($LASTEXITCODE -eq 0) { $powerApplied = $true }
      }
      if (-not $powerApplied) {
        powercfg /setactive 8c5e7fda-e8bf-4a96-9a85-a6e23a8c635c 2>&1 | Out-Null
        if ($LASTEXITCODE -eq 0) { $powerApplied = $true }
      }
      if (-not $powerApplied) {
        powercfg /setacvalueindex SCHEME_CURRENT SUB_PROCESSOR PROCTHROTTLEMIN 100 2>&1 | Out-Null
        powercfg /setacvalueindex SCHEME_CURRENT SUB_PROCESSOR CPMINCORES 100 2>&1 | Out-Null
        powercfg /setactive SCHEME_CURRENT 2>&1 | Out-Null
        if ($LASTEXITCODE -eq 0) {
          $powerApplied = $true
          $usedFallback = 1
        } else {
          $errors += "Could not activate high-performance power scheme"
        }
      }
      Set-ItemProperty -Path "HKCU:\\Software\\SkullNeelsPCSuite" -Name "GamingUltraFallback" -Value $usedFallback -Type DWord -Force -ErrorAction SilentlyContinue

      # 2. Network Gaming Priority & Responsiveness
      try {
        if (!(Test-Path "HKLM:\\SOFTWARE\\Microsoft\\Windows NT\\CurrentVersion\\Multimedia\\SystemProfile")) {
          New-Item -Path "HKLM:\\SOFTWARE\\Microsoft\\Windows NT\\CurrentVersion\\Multimedia\\SystemProfile" -Force -ErrorAction Stop | Out-Null
        }
        Set-ItemProperty -Path "HKLM:\\SOFTWARE\\Microsoft\\Windows NT\\CurrentVersion\\Multimedia\\SystemProfile" -Name "NetworkThrottlingIndex" -Value ([uint32]4294967295) -Type DWord -Force -ErrorAction Stop
        Set-ItemProperty -Path "HKLM:\\SOFTWARE\\Microsoft\\Windows NT\\CurrentVersion\\Multimedia\\SystemProfile" -Name "SystemResponsiveness" -Value 0 -Type DWord -Force -ErrorAction Stop
      } catch {
        $errors += ("Administrator permission required for HKLM tuning: " + $_.Exception.Message)
      }

      # 3. Disable Game DVR buffering micro-stutter
      try {
        if (!(Test-Path "HKCU:\\System\\GameConfigStore")) {
          New-Item -Path "HKCU:\\System\\GameConfigStore" -Force -ErrorAction Stop | Out-Null
        }
        Set-ItemProperty -Path "HKCU:\\System\\GameConfigStore" -Name "GameDVR_Enabled" -Value 0 -Type DWord -Force -ErrorAction Stop
      } catch {}

      # 4. Temporarily stop disk-heavy indexing service
      Stop-Service -Name "WSearch" -Force -ErrorAction SilentlyContinue

      [PSCustomObject]@{
        Status = if ($errors.Count -eq 0) { "ACTIVATED" } else { "FAILED" }
        Errors = ($errors -join "; ")
        BeforeState = [PSCustomObject]@{
          active = $beforeActive
          powerSchemeGuid = $beforeGuid
          wsearchRunning = ($wsWasRunning -eq 1)
          networkThrottlingIndex = $beforeThrottle
          systemResponsiveness = $beforeResp
          gameDvrEnabled = $beforeGameDvr
        }
      } | ConvertTo-Json -Compress -Depth 3
    `;
  } else {
    const restoreGuid = (restore?.powerSchemeGuid && /^[0-9a-fA-F-]{36}$/.test(restore.powerSchemeGuid))
      ? escapePsSingle(restore.powerSchemeGuid)
      : '';
    const restoreThrottle = (restore && Number.isFinite(Number(restore.networkThrottlingIndex)) && Number(restore.networkThrottlingIndex) >= 0)
      ? Math.trunc(Number(restore.networkThrottlingIndex))
      : 10;
    const restoreResp = (restore && Number.isFinite(Number(restore.systemResponsiveness)) && Number(restore.systemResponsiveness) >= 0 && Number(restore.systemResponsiveness) <= 100)
      ? Math.trunc(Number(restore.systemResponsiveness))
      : 20;
    const restoreGameDvr = (restore && typeof restore.gameDvrEnabled === 'number' && (restore.gameDvrEnabled === 0 || restore.gameDvrEnabled === 1))
      ? restore.gameDvrEnabled
      : null;

    script = `
      $errors = @()
      $curScheme = (powercfg /getactivescheme | Out-String)
      $beforeGuid = if ($curScheme -match '([0-9a-fA-F-]{36})') { $Matches[1] } else { '' }
      $marker = Get-ItemProperty -Path "HKCU:\\Software\\SkullNeelsPCSuite" -ErrorAction SilentlyContinue
      if ($marker -and $marker.GamingUltraFallback -eq 1) {
        powercfg /setacvalueindex SCHEME_CURRENT SUB_PROCESSOR PROCTHROTTLEMIN 5 2>&1 | Out-Null
        powercfg /setacvalueindex SCHEME_CURRENT SUB_PROCESSOR CPMINCORES 5 2>&1 | Out-Null
      }
      $explicitGuid = '${restoreGuid}'
      $prevGuid = if ($explicitGuid -match '^[0-9a-fA-F-]{36}$') { $explicitGuid } elseif ($marker -and $marker.PrevPowerSchemeGuid -match '^[0-9a-fA-F-]{36}$') { $marker.PrevPowerSchemeGuid } else { '381b4222-f694-41f0-9685-ff5bb260df2e' }
      powercfg /setactive $prevGuid 2>&1 | Out-Null
      if ($LASTEXITCODE -ne 0) {
        powercfg /setactive 381b4222-f694-41f0-9685-ff5bb260df2e 2>&1 | Out-Null
      }
      if (Test-Path "HKCU:\\Software\\SkullNeelsPCSuite") {
        Set-ItemProperty -Path "HKCU:\\Software\\SkullNeelsPCSuite" -Name "GamingUltraFallback" -Value 0 -Type DWord -Force -ErrorAction SilentlyContinue
      }

      try {
        Set-ItemProperty -Path "HKLM:\\SOFTWARE\\Microsoft\\Windows NT\\CurrentVersion\\Multimedia\\SystemProfile" -Name "NetworkThrottlingIndex" -Value ([uint32]${restoreThrottle}) -Type DWord -Force -ErrorAction Stop
        Set-ItemProperty -Path "HKLM:\\SOFTWARE\\Microsoft\\Windows NT\\CurrentVersion\\Multimedia\\SystemProfile" -Name "SystemResponsiveness" -Value ([uint32]${restoreResp}) -Type DWord -Force -ErrorAction Stop
      } catch {
        $errors += ("Administrator permission required for HKLM restore: " + $_.Exception.Message)
      }

      ${restoreGameDvr !== null ? `
      try {
        if (Test-Path "HKCU:\\System\\GameConfigStore") {
          Set-ItemProperty -Path "HKCU:\\System\\GameConfigStore" -Name "GameDVR_Enabled" -Value ${restoreGameDvr} -Type DWord -Force -ErrorAction SilentlyContinue
        }
      } catch {}
      ` : ''}

      if (${restore && typeof restore.wsearchRunning === 'boolean' ? (restore.wsearchRunning ? '$true' : '$false') : '(-not $marker -or $marker.PrevWSearchRunning -eq 1)'}) {
        Start-Service -Name "WSearch" -ErrorAction SilentlyContinue
      }
      [PSCustomObject]@{
        Status = if ($errors.Count -eq 0) { "RESTORED" } else { "FAILED" }
        Errors = ($errors -join "; ")
        BeforeState = [PSCustomObject]@{
          active = $true
          powerSchemeGuid = $beforeGuid
        }
      } | ConvertTo-Json -Compress -Depth 3
    `;
  }

  const res = await runPs(script);
  // Note: Do NOT auto-flush working sets on Gaming Ultra activation — forced EmptyWorkingSet causes in-game page-fault stutter!
  gamingCache.invalidate();
  debloatCache.invalidate();
  servicesCache.invalidate();

  let psErrors = '';
  let beforeState = null;
  if (res && res.stdout) {
    const match = res.stdout.match(/\{[\s\S]*\}/);
    if (match) {
      try {
        const parsed = JSON.parse(match[0]);
        psErrors = String(parsed.Errors || '');
        if (parsed.BeforeState && typeof parsed.BeforeState === 'object') {
          beforeState = parsed.BeforeState;
        }
      } catch {}
    }
  }

  const after = typeof options.getStatusFn === 'function'
    ? await options.getStatusFn()
    : await getGamingUltraModeStatus();
  const success = after.active === Boolean(enable) && !psErrors;

  if (success && !options.skipLedger) {
    await configLedger.recordSuiteChange({
      id: 'gaming_ultra:global',
      kind: 'gaming_ultra',
      target: 'gaming_ultra',
      label: 'Gaming Ultra Mode',
      category: 'Gaming & Latency',
      originalState: beforeState || { active: !Boolean(enable) },
      currentState: { active: after.active },
      reversible: true
    }, options.userDataPath).catch(() => {});
  }

  return {
    success,
    active: after.active,
    powerScheme: after.powerScheme || '',
    error: success ? null : (psErrors || res?.stderr || "Change could not be applied — run SkullNeel's PC Suite as Administrator.")
  };
}

module.exports = {
  buildSafeMemoryTrimPs,
  parseStartupApprovedBytes,
  resolveStartupApprovedTarget,
  classifyStartupBootImpact,
  parseStartupCommand,
  buildDelayedTaskName,
  getStartupPrograms,
  setStartupProgramEnabled,
  scheduleDelayedStartupLaunch,
  cancelDelayedStartupLaunch,
  getOverviewSnapshot,
  isAllowedStartupTarget,
  removeStartupProgram,
  restoreStartupProgram,
  getServicesStatus,
  setServiceMode,
  getRamTrimGuidance,
  measureHiberfilSize,
  flushRamWorkingSet,
  getDriveSpace,
  getDebloaterTweaks,
  setDebloaterTweak,
  getGamingUltraModeStatus,
  setGamingUltraMode
};
