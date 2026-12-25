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

// In-process async mutex so concurrent manual UI toggles and auto-switch watcher calls
// never collide on powercfg or HKLM registry writes.
let gamingTransitionChain = Promise.resolve();
function runGamingTransitionSerialized(task) {
  const next = gamingTransitionChain.then(() => task(), () => task());
  gamingTransitionChain = next.then(() => undefined, () => undefined);
  return next;
}

// In-memory cache of unlocked Ultimate / High Performance scheme GUIDs to avoid
// re-running `powercfg /list` on every profile activation. Invalidated on setactive failure.
const cachedSchemeGuids = {
  ultimate: null,
  high: null
};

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

    # Also inspect active SkullNeel delayed startup scheduled tasks so delayed items never misreport as paused
    $delayedMap = @{}
    try {
      $dTasks = Get-ScheduledTask -TaskName 'SkullNeel_DelayedStartup_*' -ErrorAction SilentlyContinue
      foreach ($dt in $dTasks) {
        if ($dt -and $dt.State -ne 'Disabled') {
          $dSec = 45
          try {
            $rawDelay = [string]($dt.Triggers | Select-Object -First 1 -ExpandProperty Delay)
            if ($rawDelay -match '^PT(?:(\d+)M)?(?:(\d+)S)?$') {
              $mins = if ($Matches[1]) { [int]$Matches[1] } else { 0 }
              $secs = if ($Matches[2]) { [int]$Matches[2] } else { 0 }
              $calc = ($mins * 60) + $secs
              if ($calc -gt 0) { $dSec = $calc }
            }
          } catch {}
          $delayedMap[$dt.TaskName.ToLowerInvariant()] = $dSec
        }
      }
    } catch {}

    [PSCustomObject]@{
      Items = $results
      DelayedTasks = $delayedMap
    } | ConvertTo-Json -Compress -Depth 4
  `;

    const res = await runPs(script);
    if (!res || !res.stdout) return [];
    try {
      const data = parseLastJsonPayload(res.stdout, null);
      if (!data) return [];
      const rawItems = Array.isArray(data)
        ? data
        : (Array.isArray(data.Items) ? data.Items : (data.Items ? [data.Items] : [data]));
      const delayedTasksRaw = (!Array.isArray(data) && data.DelayedTasks && typeof data.DelayedTasks === 'object')
        ? data.DelayedTasks
        : {};
      const delayedLookup = new Map();
      for (const [tName, sec] of Object.entries(delayedTasksRaw)) {
        const s = Number(sec) || 0;
        if (tName && s > 0) delayedLookup.set(String(tName).toLowerCase(), s);
      }

      const arr = rawItems.filter(item => item && typeof item === 'object' && item.Name !== undefined);
      return arr.map(item => {
        const name = safeStr(item.Name, 'Startup Item');
        const itemPath = safeStr(item.Path);
        const expectedTask = buildDelayedTaskName(name, itemPath).toLowerCase();
        const legacyTask = buildDelayedTaskName(name).toLowerCase();
        const delayedSeconds = Number(item.DelayedSeconds) || delayedLookup.get(expectedTask) || delayedLookup.get(legacyTask) || 0;
        const enabled = item.Enabled === undefined ? true : Boolean(item.Enabled);
        const status = delayedSeconds > 0 ? 'delayed' : (enabled ? 'active' : 'paused');
        const base = {
          Name: name,
          Command: safeStr(item.Command),
          Location: safeStr(item.Location, 'Registry'),
          Path: itemPath,
          ApprovedKey: safeStr(item.ApprovedKey),
          ApprovedValueName: safeStr(item.ApprovedValueName, name),
          Enabled: enabled
        };
        const impact = classifyStartupBootImpact(base);
        const protection = classifyStartupProtection(base);
        return {
          ...base,
          BootImpact: impact.level,
          BootImpactReason: impact.reason,
          DelayedSeconds: delayedSeconds,
          DelayedTaskName: delayedSeconds > 0 ? (delayedLookup.has(expectedTask) ? buildDelayedTaskName(name, itemPath) : buildDelayedTaskName(name)) : '',
          Status: status,
          Protected: protection.protected,
          ProtectedCategory: protection.category,
          ProtectedReason: protection.reason,
          CanModify: !protection.protected,
          CanDelay: protection.canDelay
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
function toFiniteIntInRange(raw, min, max, fallback) {
  if (raw === null || raw === undefined || raw === '' || typeof raw === 'boolean') return fallback;
  const n = Number(raw);
  if (!Number.isFinite(n)) return fallback;
  const t = Math.trunc(n);
  return (t >= min && t <= max) ? t : fallback;
}

function buildDelayedTaskName(name, locationPath = '') {
  const clean = safeStr(name, 'app').replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 36);
  const crypto = require('crypto');
  const locPart = safeStr(locationPath, '').trim().toLowerCase();
  const hashInput = locPart ? `${safeStr(name, '')}|${locPart}` : safeStr(name, '');
  const hash = crypto.createHash('sha256').update(hashInput).digest('hex').slice(0, 8);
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
 * Classifies whether a Windows startup entry is protected by OS/security/driver or anti-cheat/launcher policy.
 * Protected entries cannot be disabled, delayed, or removed and must never be flagged as PC Health errors.
 */
function classifyStartupProtection(item) {
  const name = safeStr(item?.Name ?? item?.name, '').trim();
  const loc = safeStr(item?.Path ?? item?.path ?? item?.Location ?? item?.location, '').trim();
  const cmd = safeStr(item?.Command ?? item?.command, '').trim();
  const parsed = parseStartupCommand(cmd);
  const exePath = parsed.exe || '';
  const exeBase = exePath ? path.win32.basename(exePath) : '';

  const isOsOrSecurity = (
    /^(?:securityhealth|windefend|msmpeng|smartscreen|rtkauduservice)/i.test(name) ||
    /(?:windows[\\/](?:system32|syswow64)|securityhealth|windows[\s._-]*defender|smartscreen|driverstore)/i.test(`${name} ${loc} ${exePath}`)
  );

  const isProtected = Boolean(
    isProtectedProcessName(name) ||
    (exeBase && isProtectedProcessName(exeBase)) ||
    isProtectedPath(name) ||
    (loc && isProtectedPath(loc)) ||
    (exePath && isProtectedPath(exePath)) ||
    (loc && /^(HKCU|HKLM):/i.test(loc) && isProtectedRegistryPath(loc))
  );

  if (isProtected) {
    return {
      protected: true,
      canDelay: false,
      category: isOsOrSecurity ? 'os_security' : 'anticheat_launcher',
      reason: isOsOrSecurity
        ? 'Protected Windows OS, security, or system driver entry — cannot be disabled or delayed.'
        : 'Protected anti-cheat or game launcher startup entry — preserved by safety policy.'
    };
  }

  return {
    protected: false,
    canDelay: Boolean(exePath) && !isProtectedPath(exePath),
    category: null,
    reason: ''
  };
}

/**
 * Delays excess non-protected active startup entries by +45s via Task Scheduler + StartupApproved
 * (100% non-destructive and reversible via Config Ledger).
 */
async function delayNonCriticalStartupApps(options = {}) {
  const keepImmediateCount = Math.max(0, Number.isFinite(Number(options.keepImmediateCount)) ? Number(options.keepImmediateCount) : 2);
  const delaySeconds = Math.max(15, Math.min(180, Math.round(Number(options.delaySeconds) || 45)));
  const getStartupsFn = typeof options.getStartupProgramsFn === 'function' ? options.getStartupProgramsFn : getStartupPrograms;
  const delayFn = typeof options.scheduleDelayedFn === 'function' ? options.scheduleDelayedFn : scheduleDelayedStartupLaunch;

  const startups = await getStartupsFn(options);
  const list = Array.isArray(startups) ? startups : [];
  const activeModifiable = list.filter((s) => {
    if (!s) return false;
    const prot = s.Protected !== undefined ? Boolean(s.Protected) : classifyStartupProtection(s).protected;
    if (prot) return false;
    if (s.Status === 'paused' || s.Status === 'delayed' || Number(s.DelayedSeconds) > 0 || s.Enabled === false) return false;
    return s.CanDelay !== false && Boolean(parseStartupCommand(s.Command || s.command || '').exe);
  });

  if (activeModifiable.length === 0) {
    return {
      success: true,
      delayedCount: 0,
      delayedNames: [],
      remainingActiveModifiable: 0,
      message: 'No modifiable immediate-boot startup entries require delaying.'
    };
  }

  const impactRank = { High: 3, Medium: 2, Low: 1, None: 0 };
  const sorted = [...activeModifiable].sort((a, b) => (impactRank[b.BootImpact] || 1) - (impactRank[a.BootImpact] || 1));
  const targetCount = Math.max(0, sorted.length - keepImmediateCount);
  if (targetCount === 0) {
    return {
      success: true,
      delayedCount: 0,
      delayedNames: [],
      remainingActiveModifiable: activeModifiable.length,
      message: `Already within immediate-boot startup limit (${activeModifiable.length} <= ${keepImmediateCount}).`
    };
  }
  const candidates = sorted.slice(0, targetCount);

  const delayedNames = [];
  const errors = [];
  for (const item of candidates) {
    const res = await delayFn(item.Name || item.name, item.Path || item.path, item.Command || item.command, delaySeconds, options);
    if (res?.success) {
      delayedNames.push(item.Name || item.name);
    } else if (res?.error) {
      errors.push(`${item.Name || item.name}: ${res.error}`);
    }
  }

  const remainingActiveModifiable = Math.max(0, activeModifiable.length - delayedNames.length);
  const success = delayedNames.length > 0;
  const combinedErr = errors.join('; ');
  return {
    success,
    delayedCount: delayedNames.length,
    delayedNames,
    remainingActiveModifiable,
    requiresAdmin: !success && /administrator|access|denied|privilege/i.test(combinedErr),
    message: success
      ? `Delayed ${delayedNames.length} startup app${delayedNames.length === 1 ? '' : 's'} by +${delaySeconds}s (${delayedNames.join(', ')}).`
      : (combinedErr || 'Could not delay active startup entries.'),
    error: success ? null : (combinedErr || 'Could not delay active startup entries.')
  };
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

  // First disable the instant StartupApproved entry non-destructively (preserving delayed task registration)
  const disableRes = await setStartupProgramEnabled(safeName, safeLoc, false, {
    ...options,
    skipLedger: true,
    preserveDelayedTask: true
  });
  if (!disableRes || !disableRes.success) {
    return { success: false, error: disableRes?.error || 'Could not disable instant startup entry before scheduling delay.' };
  }

  const runPs = typeof options.runPowerShellFn === 'function' ? options.runPowerShellFn : runPowerShell;
  const taskName = buildDelayedTaskName(safeName, safeLoc);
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
      $desc = '${escapePsSingle(`SkullNeel PC Suite delayed logon startup (${delay}s) for ${safeName}`)}'
      Register-ScheduledTask -TaskName $taskName -Action $action -Trigger $trigger -Settings $settings -Description $desc -Force | Out-Null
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

  let ledgerWarning = null;
  if (!options.skipLedger) {
    const ledgerRes = await configLedger.recordSuiteChange({
      id: `startup_delay:${taskName}`,
      kind: 'startup_delay',
      target: safeName,
      label: `Delayed Startup (${safeName}, +${delay}s)`,
      category: 'Startup Apps',
      originalState: { enabled: true, delayedSeconds: 0, locationPath: safeLoc },
      currentState: { enabled: false, delayedSeconds: delay, taskName, locationPath: safeLoc },
      reversible: true
    }, options.userDataPath).catch((err) => ({ success: false, error: err?.message }));
    if (!ledgerRes?.success) {
      ledgerWarning = ledgerRes?.error || 'Could not record startup delay in Config Ledger.';
    }
  }

  return {
    success: true,
    name: safeName,
    taskName,
    delayedSeconds: delay,
    ...(ledgerWarning ? { ledgerWarning } : {}),
    message: `${safeName} will now launch ${delay} seconds after logon.`
  };
}

/**
 * Cancels a delayed startup task and restores normal instant startup via StartupApproved.
 * Re-enables StartupApproved BEFORE unregistering the delayed task so failure never drops the app.
 */
async function cancelDelayedStartupLaunch(name, locationPath, options = {}) {
  const safeName = safeStr(name).trim();
  const safeLoc = safeStr(locationPath).trim();
  if (!safeName || !isAllowedStartupTarget(safeLoc)) {
    return { success: false, error: 'Refused: Target is not a valid Windows startup location.' };
  }
  const runPs = typeof options.runPowerShellFn === 'function' ? options.runPowerShellFn : runPowerShell;
  const taskName = buildDelayedTaskName(safeName, safeLoc);
  const legacyTaskName = buildDelayedTaskName(safeName);
  const safeTask = escapePsSingle(taskName);
  const safeLegacyTask = escapePsSingle(legacyTaskName);

  const restoreRes = await setStartupProgramEnabled(safeName, safeLoc, true, {
    ...options,
    preserveDelayedTask: true
  });
  if (!restoreRes?.success) {
    return {
      success: false,
      name: safeName,
      taskName,
      delayedSeconds: null,
      error: restoreRes?.error || 'Failed to re-enable instant startup entry; delayed task kept intact.'
    };
  }

  await runPs(
    `Unregister-ScheduledTask -TaskName '${safeTask}' -Confirm:$false -ErrorAction SilentlyContinue; ${legacyTaskName !== taskName ? `Unregister-ScheduledTask -TaskName '${safeLegacyTask}' -Confirm:$false -ErrorAction SilentlyContinue; ` : ''}"OK"`
  ).catch(() => {});
  return {
    success: true,
    name: safeName,
    taskName,
    delayedSeconds: 0,
    error: null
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

  const delayedTaskToClear = options.preserveDelayedTask ? '' : escapePsSingle(buildDelayedTaskName(safeName, safeLoc));
  const legacyTaskToClear = options.preserveDelayedTask ? '' : escapePsSingle(buildDelayedTaskName(safeName));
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
      ${delayedTaskToClear ? `Unregister-ScheduledTask -TaskName '${delayedTaskToClear}' -Confirm:$false -ErrorAction SilentlyContinue` : ''}
      ${legacyTaskToClear && legacyTaskToClear !== delayedTaskToClear ? `Unregister-ScheduledTask -TaskName '${legacyTaskToClear}' -Confirm:$false -ErrorAction SilentlyContinue` : ''}
      "SUCCESS"
    } catch {
      Write-Error $_.Exception.Message
    }
  `;

  const res = await runPs(script);
  startupCache.invalidate();
  const success = Boolean(res && typeof res.stdout === 'string' && res.stdout.includes('SUCCESS'));

  let ledgerWarning = null;
  if (success && !options.skipLedger) {
    const ledgerRes = await configLedger.recordSuiteChange({
      id: `startup_toggle:${target.approvedKey}:${target.valueName}`,
      kind: 'startup_toggle',
      target: safeName,
      label: `Startup Toggle (${safeName})`,
      category: 'Startup Apps',
      originalState: { enabled: !enableFlag, locationPath: safeLoc },
      currentState: { enabled: enableFlag, locationPath: safeLoc },
      reversible: true
    }, options.userDataPath).catch((err) => ({ success: false, error: err?.message }));
    if (!ledgerRes?.success) {
      ledgerWarning = ledgerRes?.error || 'Could not record startup toggle in Config Ledger.';
    }
  }

  return {
    success,
    name: safeName,
    enabled: enableFlag,
    approvedKey: target.approvedKey,
    ...(ledgerWarning ? { ledgerWarning } : {}),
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

  let ledgerWarning = null;
  if (success && !options.skipLedger) {
    let ledgerRes = null;
    if (isRegistry) {
      const prevCommand = parsed?.Command ?? null;
      const valueKind = parsed?.ValueKind || 'String';
      ledgerRes = await configLedger.recordSuiteChange({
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
      }, options.userDataPath).catch((err) => ({ success: false, error: err?.message }));
    } else {
      const resolvedShortcut = path.resolve(trimmedPath);
      ledgerRes = await configLedger.recordSuiteChange({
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
      }, options.userDataPath).catch((err) => ({ success: false, error: err?.message }));
    }
    if (!ledgerRes?.success) {
      ledgerWarning = ledgerRes?.error || 'Could not record startup removal in Config Ledger.';
    }
  }

  return {
    success,
    ...(ledgerWarning ? { ledgerWarning } : {}),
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

  let ledgerWarning = null;
  if (success && !options.skipLedger) {
    const meta = OPTIMIZABLE_SERVICES.find(s => s.name.toLowerCase() === serviceName.toLowerCase());
    const prevStart = parsed?.PrevStartType || (safeMode === 'Disabled' ? 'Manual' : 'Disabled');
    const ledgerRes = await configLedger.recordSuiteChange({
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
    }, options.userDataPath).catch((err) => ({ success: false, error: err?.message }));
    if (!ledgerRes?.success) {
      ledgerWarning = ledgerRes?.error || 'Could not record service change in Config Ledger.';
    }
  }

  return {
    success,
    ...(ledgerWarning ? { ledgerWarning } : {}),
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
    const safe8 = toFiniteIntInRange(raw8, 0, 3, 2);
    const safeLa = toFiniteIntInRange(rawLa, 0, 0xFFFFFFFF, 0x80000002);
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

  let ledgerWarning = null;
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
    const ledgerRes = await configLedger.recordSuiteChange({
      id: `debloat_tweak:${tweakId}`,
      kind: 'debloat_tweak',
      target: tweakId,
      label: tweak.name,
      category: tweak.category,
      originalState: origState,
      currentState: currState,
      reversible: true
    }, options.userDataPath).catch((err) => ({ success: false, error: err?.message }));
    if (!ledgerRes?.success) {
      ledgerWarning = ledgerRes?.error || 'Could not record debloater tweak in Config Ledger.';
    }
  }

  return {
    success: stateMatchesTarget,
    tweakId,
    enabled: enable,
    isApplied: afterState !== null ? afterState : Boolean(enable),
    ...(ledgerWarning ? { ledgerWarning } : {}),
    error: stateMatchesTarget
      ? null
      : (psError || res?.stderr || `Change did not persist — run SkullNeel's PC Suite as Administrator to ${enable ? 'apply' : 'revert'} "${tweak.name}".`)
  };
}

/**
 * Switches the active Windows Power Plan to a named gaming preset or explicit GUID and verifies via powercfg read-back.
 * Captures pre-change scheme GUID and AC Minimum Processor State so Modern Standby (S0) systems restore cleanly.
 * 100% user-mode via documented powercfg.exe.
 */
async function applyPowerPlanByKind(planKind, options = {}) {
  const runPs = typeof options.runPowerShellFn === 'function' ? options.runPowerShellFn : runPowerShell;
  const kind = String(planKind || '').trim();
  if (!kind || kind === 'unchanged') {
    return { success: true, changed: false, powerScheme: '', previousGuid: '', previousAcMinCpu: null };
  }
  return runGamingTransitionSerialized(async () => {
    const isExplicitGuid = /^[0-9a-fA-F-]{36}$/.test(kind);
    const safeKind = escapePsSingle(kind);
    const cachedUltGuid = (cachedSchemeGuids.ultimate && /^[0-9a-fA-F-]{36}$/.test(cachedSchemeGuids.ultimate))
      ? cachedSchemeGuids.ultimate
      : '';
    const cachedHpGuid = (cachedSchemeGuids.high && /^[0-9a-fA-F-]{36}$/.test(cachedSchemeGuids.high))
      ? cachedSchemeGuids.high
      : '';
    const hasExplicitRestoreAcMin = Number.isFinite(Number(options.restoreAcMinCpu)) && Number(options.restoreAcMinCpu) >= 0;
    const restoreAcMin = hasExplicitRestoreAcMin
      ? Math.max(0, Math.min(100, Math.trunc(Number(options.restoreAcMinCpu))))
      : -1;
    const script = `
    $beforeOut = (powercfg /getactivescheme 2>&1 | Out-String).Trim()
    $beforeGuid = if ($beforeOut -match '([0-9a-fA-F-]{36})') { $Matches[1] } else { '' }
    $beforeAcMin = -1
    $targetKind = '${safeKind}'
    $targetGuid = $null
    $resolvedUlt = '${cachedUltGuid}'
    $resolvedHp = '${cachedHpGuid}'
    $applied = $false
    $usedFallback = $false
    $modeNote = ''

    # Only read AC min CPU when switching to a non-explicit target or capturing baseline
    if (-not ${hasExplicitRestoreAcMin ? '$true' : '$false'}) {
      try {
        $qBefore = (powercfg /q SCHEME_CURRENT SUB_PROCESSOR PROCTHROTTLEMIN 2>&1 | Out-String)
        if ($qBefore -match 'Current AC Power Setting Index:\\s*0x([0-9a-fA-F]+)') {
          $beforeAcMin = [Convert]::ToInt32($Matches[1], 16)
        }
      } catch {}
    }

    if (${isExplicitGuid ? '$true' : '$false'}) {
      $targetGuid = $targetKind
      if ($beforeGuid -ieq $targetGuid) {
        $applied = $true
      } else {
        powercfg /setactive $targetGuid 2>&1 | Out-Null
        if ($LASTEXITCODE -eq 0) { $applied = $true }
      }
      if (${restoreAcMin} -ge 0 -and ${restoreAcMin} -le 100 -and ${options.restoreCpuFloors ? '$true' : '$false'}) {
        powercfg /setacvalueindex SCHEME_CURRENT SUB_PROCESSOR PROCTHROTTLEMIN ${restoreAcMin} 2>&1 | Out-Null
        if (${restoreAcMin} -lt 100) {
          powercfg /setacvalueindex SCHEME_CURRENT SUB_PROCESSOR CPMINCORES 5 2>&1 | Out-Null
        }
        powercfg /setactive SCHEME_CURRENT 2>&1 | Out-Null
      }
    } elseif ($targetKind -eq 'balanced') {
      $targetGuid = '381b4222-f694-41f0-9685-ff5bb260df2e'
      if ($beforeGuid -ieq $targetGuid) {
        $applied = $true
      } else {
        powercfg /setactive $targetGuid 2>&1 | Out-Null
        if ($LASTEXITCODE -eq 0) { $applied = $true }
      }
      if (${options.restoreCpuFloors ? '$true' : '$false'}) {
        $balAcMin = if (${restoreAcMin} -ge 0 -and ${restoreAcMin} -le 95) { ${restoreAcMin} } else { 5 }
        powercfg /setacvalueindex SCHEME_CURRENT SUB_PROCESSOR PROCTHROTTLEMIN $balAcMin 2>&1 | Out-Null
        powercfg /setacvalueindex SCHEME_CURRENT SUB_PROCESSOR CPMINCORES 5 2>&1 | Out-Null
        powercfg /setactive SCHEME_CURRENT 2>&1 | Out-Null
      }
    } elseif ($targetKind -eq 'high_performance') {
      if ($resolvedHp) {
        $targetGuid = $resolvedHp
      } else {
        $hp = (powercfg /list | Select-String -Pattern '8c5e7fda-e8bf-4a96-9a85-a6e23a8c635c' | Select-Object -First 1)
        if ($hp -and $hp.Line -match '([0-9a-fA-F-]{36})') {
          $targetGuid = $Matches[1]
        } else {
          $dup = (powercfg -duplicatescheme 8c5e7fda-e8bf-4a96-9a85-a6e23a8c635c 2>&1 | Out-String)
          if ($dup -match '([0-9a-fA-F-]{36})') { $targetGuid = $Matches[1] }
        }
      }
      if ($targetGuid) {
        if ($beforeGuid -ieq $targetGuid) {
          $applied = $true
          $resolvedHp = $targetGuid
        } else {
          powercfg /setactive $targetGuid 2>&1 | Out-Null
          if ($LASTEXITCODE -eq 0) { $applied = $true; $resolvedHp = $targetGuid } else { $resolvedHp = '' }
        }
      }
      if (-not $applied) {
        powercfg /setacvalueindex SCHEME_CURRENT SUB_PROCESSOR PROCTHROTTLEMIN 100 2>&1 | Out-Null
        powercfg /setactive SCHEME_CURRENT 2>&1 | Out-Null
        if ($LASTEXITCODE -eq 0) {
          $applied = $true
          $usedFallback = $true
          $modeNote = 'Modern Standby S0 detected: raised AC min processor state to 100% on active plan'
        }
      }
    } elseif ($targetKind -eq 'ultimate_performance') {
      if ($resolvedUlt) {
        $targetGuid = $resolvedUlt
      } else {
        $ult = (powercfg /list | Select-String -Pattern 'e9a42b02-d5df-448d-aa00-03f14749eb61' | Select-Object -First 1)
        if ($ult -and $ult.Line -match '([0-9a-fA-F-]{36})') {
          $targetGuid = $Matches[1]
        } else {
          $dup = (powercfg -duplicatescheme e9a42b02-d5df-448d-aa00-03f14749eb61 2>&1 | Out-String)
          if ($dup -match '([0-9a-fA-F-]{36})') { $targetGuid = $Matches[1] }
        }
      }
      if ($targetGuid) {
        if ($beforeGuid -ieq $targetGuid) {
          $applied = $true
          $resolvedUlt = $targetGuid
        } else {
          powercfg /setactive $targetGuid 2>&1 | Out-Null
          if ($LASTEXITCODE -eq 0) { $applied = $true; $resolvedUlt = $targetGuid } else { $resolvedUlt = '' }
        }
      }
      if (-not $applied) {
        powercfg /setactive 8c5e7fda-e8bf-4a96-9a85-a6e23a8c635c 2>&1 | Out-Null
        if ($LASTEXITCODE -eq 0) {
          $applied = $true
          $resolvedHp = '8c5e7fda-e8bf-4a96-9a85-a6e23a8c635c'
          $modeNote = 'Activated High Performance scheme (Ultimate Performance unavailable on this SKU)'
        }
      }
      if (-not $applied) {
        powercfg /setacvalueindex SCHEME_CURRENT SUB_PROCESSOR PROCTHROTTLEMIN 100 2>&1 | Out-Null
        powercfg /setacvalueindex SCHEME_CURRENT SUB_PROCESSOR CPMINCORES 100 2>&1 | Out-Null
        powercfg /setactive SCHEME_CURRENT 2>&1 | Out-Null
        if ($LASTEXITCODE -eq 0) {
          $applied = $true
          $usedFallback = $true
          $modeNote = 'Modern Standby S0 detected: raised AC min processor & unparked cores to 100%'
        }
      }
    }

    $afterOut = if ($applied -and $targetGuid -and ($beforeGuid -ieq $targetGuid)) { $beforeOut } else { (powercfg /getactivescheme 2>&1 | Out-String).Trim() }
    $afterGuid = if ($afterOut -match '([0-9a-fA-F-]{36})') { $Matches[1] } else { '' }
    $afterName = if ($afterOut -match '\\(([^)]+)\\)') { $Matches[1] } else { $afterOut }
    $afterAcMin = if ($usedFallback) { 100 } else { $beforeAcMin }

    [PSCustomObject]@{
      Success = [bool]$applied
      BeforeGuid = $beforeGuid
      BeforeAcMin = $beforeAcMin
      AfterGuid = $afterGuid
      AfterAcMin = $afterAcMin
      PowerScheme = $afterName
      RawScheme = $afterOut
      ResolvedUltGuid = $resolvedUlt
      ResolvedHpGuid = $resolvedHp
      UsedFallback = $usedFallback
      Note = $modeNote
    } | ConvertTo-Json -Compress
  `;
    const res = await runPs(script);
    gamingCache.invalidate();
    const parsed = parseLastJsonPayload(res?.stdout || '', null);
    if (!parsed) {
      return { success: false, changed: false, powerScheme: '', previousGuid: '', previousAcMinCpu: null, error: res?.stderr || 'powercfg did not return status.' };
    }
    if (typeof parsed.ResolvedUltGuid === 'string') {
      cachedSchemeGuids.ultimate = /^[0-9a-fA-F-]{36}$/.test(parsed.ResolvedUltGuid) ? parsed.ResolvedUltGuid : null;
    }
    if (typeof parsed.ResolvedHpGuid === 'string') {
      cachedSchemeGuids.high = /^[0-9a-fA-F-]{36}$/.test(parsed.ResolvedHpGuid) ? parsed.ResolvedHpGuid : null;
    }
    return {
      success: Boolean(parsed.Success),
      changed: Boolean(parsed.Success),
      previousGuid: safeStr(parsed.BeforeGuid),
      previousAcMinCpu: Number.isFinite(Number(parsed.BeforeAcMin)) && Number(parsed.BeforeAcMin) >= 0 ? Number(parsed.BeforeAcMin) : null,
      activeGuid: safeStr(parsed.AfterGuid),
      acMinCpuPercent: Number.isFinite(Number(parsed.AfterAcMin)) && Number(parsed.AfterAcMin) >= 0 ? Number(parsed.AfterAcMin) : null,
      usedModernStandby: Boolean(parsed.UsedFallback),
      powerScheme: safeStr(parsed.PowerScheme || parsed.RawScheme),
      note: safeStr(parsed.Note)
    };
  });
}

/**
 * Applies or restores genuine Windows OS-level Foreground Scheduler Priority & MMCSS Games Priority.
 * 100% user-mode and anti-cheat safe: configures official Windows PriorityControl (Win32PrioritySeparation)
 * and MMCSS Tasks\Games registry keys without ever opening foreign handles to protected game processes.
 */
async function applyGamingSchedulerPriority(mode = 'high_foreground', options = {}) {
  const runPs = typeof options.runPowerShellFn === 'function' ? options.runPowerShellFn : runPowerShell;
  const cleanMode = String(mode || '').trim().toLowerCase();
  if (!cleanMode || cleanMode === 'unchanged') {
    return { success: true, changed: false, verified: false, baseline: null };
  }

  let script = '';
  if (cleanMode === 'high_foreground') {
    script = `
      $errors = @()
      $priPath = 'HKLM:\\SYSTEM\\CurrentControlSet\\Control\\PriorityControl'
      $gamesPath = 'HKLM:\\SOFTWARE\\Microsoft\\Windows NT\\CurrentVersion\\Multimedia\\SystemProfile\\Tasks\\Games'
      $gameBarPath = 'HKCU:\\Software\\Microsoft\\GameBar'

      $beforePri = Get-ItemProperty -Path $priPath -Name 'Win32PrioritySeparation' -ErrorAction SilentlyContinue
      $beforePriSep = if ($beforePri -and $null -ne $beforePri.Win32PrioritySeparation) { [int]$beforePri.Win32PrioritySeparation } else { 2 }
      $beforeGames = Get-ItemProperty -Path $gamesPath -ErrorAction SilentlyContinue
      $beforeGpuPri = if ($beforeGames -and $null -ne $beforeGames.'GPU Priority') { [int]$beforeGames.'GPU Priority' } else { 8 }
      $beforeCpuPri = if ($beforeGames -and $null -ne $beforeGames.Priority) { [int]$beforeGames.Priority } else { 2 }
      $beforeSched = if ($beforeGames -and $beforeGames.'Scheduling Category') { [string]$beforeGames.'Scheduling Category' } else { 'Medium' }
      $beforeSfio = if ($beforeGames -and $beforeGames.'SFIO Priority') { [string]$beforeGames.'SFIO Priority' } else { 'Normal' }
      $beforeGb = Get-ItemProperty -Path $gameBarPath -Name 'AutoGameModeEnabled' -ErrorAction SilentlyContinue
      $beforeGm = if ($beforeGb -and $null -ne $beforeGb.AutoGameModeEnabled) { [int]$beforeGb.AutoGameModeEnabled } else { 1 }

      try {
        if (!(Test-Path $priPath)) { New-Item -Path $priPath -Force -ErrorAction Stop | Out-Null }
        Set-ItemProperty -Path $priPath -Name 'Win32PrioritySeparation' -Value 38 -Type DWord -Force -ErrorAction Stop
      } catch {
        $errors += ('PriorityControl requires Administrator rights: ' + $_.Exception.Message)
      }

      try {
        if (!(Test-Path $gamesPath)) { New-Item -Path $gamesPath -Force -ErrorAction Stop | Out-Null }
        Set-ItemProperty -Path $gamesPath -Name 'GPU Priority' -Value 8 -Type DWord -Force -ErrorAction Stop
        Set-ItemProperty -Path $gamesPath -Name 'Priority' -Value 6 -Type DWord -Force -ErrorAction Stop
        Set-ItemProperty -Path $gamesPath -Name 'Scheduling Category' -Value 'High' -Type String -Force -ErrorAction Stop
        Set-ItemProperty -Path $gamesPath -Name 'SFIO Priority' -Value 'High' -Type String -Force -ErrorAction Stop
      } catch {
        $errors += ('MMCSS Games Priority requires Administrator rights: ' + $_.Exception.Message)
      }

      try {
        if (!(Test-Path $gameBarPath)) { New-Item -Path $gameBarPath -Force -ErrorAction Stop | Out-Null }
        Set-ItemProperty -Path $gameBarPath -Name 'AutoGameModeEnabled' -Value 1 -Type DWord -Force -ErrorAction Stop
      } catch {}

      # Read-back verification directly from OS Registry
      $afterPri = Get-ItemProperty -Path $priPath -Name 'Win32PrioritySeparation' -ErrorAction SilentlyContinue
      $afterPriSep = if ($afterPri -and $null -ne $afterPri.Win32PrioritySeparation) { [int]$afterPri.Win32PrioritySeparation } else { -1 }
      $afterGames = Get-ItemProperty -Path $gamesPath -ErrorAction SilentlyContinue
      $afterGpuPri = if ($afterGames -and $null -ne $afterGames.'GPU Priority') { [int]$afterGames.'GPU Priority' } else { -1 }
      $afterCpuPri = if ($afterGames -and $null -ne $afterGames.Priority) { [int]$afterGames.Priority } else { -1 }
      $afterSched = if ($afterGames -and $afterGames.'Scheduling Category') { [string]$afterGames.'Scheduling Category' } else { '' }
      $verified = [bool]($afterPriSep -eq 38 -and $afterGpuPri -ge 8 -and $afterCpuPri -ge 6 -and $afterSched -ieq 'High')

      [PSCustomObject]@{
        Success = [bool]($verified -and $errors.Count -eq 0)
        Verified = $verified
        Errors = ($errors -join '; ')
        Baseline = [PSCustomObject]@{
          prioritySeparation = $beforePriSep
          gpuPriority = $beforeGpuPri
          priority = $beforeCpuPri
          schedulingCategory = $beforeSched
          sfioPriority = $beforeSfio
          autoGameModeEnabled = $beforeGm
        }
        Current = [PSCustomObject]@{
          prioritySeparation = $afterPriSep
          gpuPriority = $afterGpuPri
          priority = $afterCpuPri
          schedulingCategory = $afterSched
        }
      } | ConvertTo-Json -Compress -Depth 3
    `;
  } else if (cleanMode === 'restore') {
    const b = (options.baseline && typeof options.baseline === 'object') ? options.baseline : {};
    const targetPriSep = toFiniteIntInRange(b.prioritySeparation, 0, 63, 2);
    const targetGpuPri = toFiniteIntInRange(b.gpuPriority, 0, 31, 8);
    const targetCpuPri = toFiniteIntInRange(b.priority, 1, 8, 2);
    const targetSched = escapePsSingle(String(b.schedulingCategory || 'Medium').trim() || 'Medium');
    const targetSfio = escapePsSingle(String(b.sfioPriority || 'Normal').trim() || 'Normal');
    const targetGm = (typeof b.autoGameModeEnabled === 'number' && (b.autoGameModeEnabled === 0 || b.autoGameModeEnabled === 1))
      ? b.autoGameModeEnabled
      : null;

    script = `
      $errors = @()
      $priPath = 'HKLM:\\SYSTEM\\CurrentControlSet\\Control\\PriorityControl'
      $gamesPath = 'HKLM:\\SOFTWARE\\Microsoft\\Windows NT\\CurrentVersion\\Multimedia\\SystemProfile\\Tasks\\Games'
      try {
        if (Test-Path $priPath) {
          Set-ItemProperty -Path $priPath -Name 'Win32PrioritySeparation' -Value ${targetPriSep} -Type DWord -Force -ErrorAction Stop
        }
      } catch {
        $errors += ('PriorityControl restore failed: ' + $_.Exception.Message)
      }
      try {
        if (Test-Path $gamesPath) {
          Set-ItemProperty -Path $gamesPath -Name 'GPU Priority' -Value ${targetGpuPri} -Type DWord -Force -ErrorAction Stop
          Set-ItemProperty -Path $gamesPath -Name 'Priority' -Value ${targetCpuPri} -Type DWord -Force -ErrorAction Stop
          Set-ItemProperty -Path $gamesPath -Name 'Scheduling Category' -Value '${targetSched}' -Type String -Force -ErrorAction Stop
          Set-ItemProperty -Path $gamesPath -Name 'SFIO Priority' -Value '${targetSfio}' -Type String -Force -ErrorAction Stop
        }
      } catch {
        $errors += ('MMCSS Games restore failed: ' + $_.Exception.Message)
      }
      ${targetGm !== null ? `
      try {
        if (Test-Path 'HKCU:\\Software\\Microsoft\\GameBar') {
          Set-ItemProperty -Path 'HKCU:\\Software\\Microsoft\\GameBar' -Name 'AutoGameModeEnabled' -Value ${targetGm} -Type DWord -Force -ErrorAction SilentlyContinue
        }
      } catch {}
      ` : ''}
      $afterPri = Get-ItemProperty -Path $priPath -Name 'Win32PrioritySeparation' -ErrorAction SilentlyContinue
      $afterPriSep = if ($afterPri -and $null -ne $afterPri.Win32PrioritySeparation) { [int]$afterPri.Win32PrioritySeparation } else { -1 }
      [PSCustomObject]@{
        Success = [bool]($errors.Count -eq 0 -and $afterPriSep -eq ${targetPriSep})
        Restored = [bool]($errors.Count -eq 0)
        Errors = ($errors -join '; ')
        Current = [PSCustomObject]@{ prioritySeparation = $afterPriSep }
      } | ConvertTo-Json -Compress -Depth 3
    `;
  } else {
    return { success: false, changed: false, verified: false, error: `Unsupported priority mode: ${cleanMode}` };
  }

  return runGamingTransitionSerialized(async () => {
    const res = await runPs(script);
    gamingCache.invalidate();
    const parsed = parseLastJsonPayload(res?.stdout || '', null);
    if (!parsed) {
      return { success: false, changed: false, verified: false, error: res?.stderr || 'Scheduler priority command did not return status.' };
    }
    return {
      success: Boolean(parsed.Success),
      changed: Boolean(parsed.Success),
      verified: Boolean(parsed.Verified ?? parsed.Restored),
      baseline: parsed.Baseline || null,
      current: parsed.Current || null,
      error: safeStr(parsed.Errors) || null
    };
  });
}

/**
 * Checks whether Gaming Ultra Mode is genuinely active at the Windows OS level by reading back
 * actual powercfg scheme/AC CPU state, Windows Foreground Scheduler Priority (Win32PrioritySeparation),
 * MMCSS NetworkThrottlingIndex, MMCSS Tasks\Games priority, Game DVR / Game Mode registry keys,
 * and WSearch service status.
 */
async function getGamingUltraModeStatus(options = {}) {
  const hasCustomOpts = Boolean(options.rigProfile || options.runPowerShellFn || options.forceRefresh);
  const loader = async () => {
    const runPs = typeof options.runPowerShellFn === 'function' ? options.runPowerShellFn : runPowerShell;
    const script = `
    $schemeRaw = (powercfg /getactivescheme 2>&1 | Out-String).Trim()
    $schemeGuid = if ($schemeRaw -match '([0-9a-fA-F-]{36})') { $Matches[1] } else { '' }
    $schemeName = if ($schemeRaw -match '\\(([^)]+)\\)') { $Matches[1] } else { $schemeRaw }
    $isHighOrUltPlan = $schemeRaw -match 'e9a42b02-d5df-448d-aa00-03f14749eb61|8c5e7fda-e8bf-4a96-9a85-a6e23a8c635c|Ultimate Performance|High performance'

    # Read actual AC Minimum Processor State via powercfg /q (no fake registry marker)
    $acMinCpu = -1
    try {
      $qOut = (powercfg /q SCHEME_CURRENT SUB_PROCESSOR PROCTHROTTLEMIN 2>&1 | Out-String)
      if ($qOut -match 'Current AC Power Setting Index:\\s*0x([0-9a-fA-F]+)') {
        $acMinCpu = [Convert]::ToInt32($Matches[1], 16)
      }
    } catch {}
    $powerVerified = [bool]($isHighOrUltPlan -or ($acMinCpu -ge 100))

    # Read actual Windows Foreground Scheduler Priority (Win32PrioritySeparation)
    $priCtrl = Get-ItemProperty -Path 'HKLM:\\SYSTEM\\CurrentControlSet\\Control\\PriorityControl' -Name 'Win32PrioritySeparation' -ErrorAction SilentlyContinue
    $priSepVal = if ($priCtrl -and $null -ne $priCtrl.Win32PrioritySeparation) { [int]$priCtrl.Win32PrioritySeparation } else { -1 }
    $priSepHex = if ($priSepVal -ge 0) { '0x' + $priSepVal.ToString('X2') } else { 'Default' }
    $priSepVerified = [bool]($priSepVal -eq 38 -or $priSepVal -eq 40)

    $sysProf = Get-ItemProperty -Path 'HKLM:\\SOFTWARE\\Microsoft\\Windows NT\\CurrentVersion\\Multimedia\\SystemProfile' -ErrorAction SilentlyContinue
    $netThrottleVal = if ($sysProf -and $null -ne $sysProf.NetworkThrottlingIndex) { [string]$sysProf.NetworkThrottlingIndex } else { '' }
    $sysRespVal = if ($sysProf -and $null -ne $sysProf.SystemResponsiveness) { [int]$sysProf.SystemResponsiveness } else { -1 }
    $isNetThrottled = [bool]($sysProf -and ($sysProf.NetworkThrottlingIndex -eq [uint32]::MaxValue -or $sysProf.NetworkThrottlingIndex -eq 4294967295 -or $sysProf.NetworkThrottlingIndex -eq -1))
    $isSysRespOpt = [bool]($sysRespVal -ge 0 -and $sysRespVal -le 10)

    $gamesKey = Get-ItemProperty -Path 'HKLM:\\SOFTWARE\\Microsoft\\Windows NT\\CurrentVersion\\Multimedia\\SystemProfile\\Tasks\\Games' -ErrorAction SilentlyContinue
    $gpuPri = if ($gamesKey -and $null -ne $gamesKey.'GPU Priority') { [int]$gamesKey.'GPU Priority' } else { -1 }
    $cpuPri = if ($gamesKey -and $null -ne $gamesKey.Priority) { [int]$gamesKey.Priority } else { -1 }
    $schedCat = if ($gamesKey -and $gamesKey.'Scheduling Category') { [string]$gamesKey.'Scheduling Category' } else { '' }
    $mmcssGamesVerified = [bool]($gpuPri -ge 8 -and $cpuPri -ge 6 -and $schedCat -ieq 'High')

    $gdvr = Get-ItemProperty -Path 'HKCU:\\System\\GameConfigStore' -Name 'GameDVR_Enabled' -ErrorAction SilentlyContinue
    $appCap = Get-ItemProperty -Path 'HKCU:\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\GameDVR' -Name 'AppCaptureEnabled' -ErrorAction SilentlyContinue
    $gameMode = Get-ItemProperty -Path 'HKCU:\\Software\\Microsoft\\GameBar' -Name 'AutoGameModeEnabled' -ErrorAction SilentlyContinue
    $gdvrVal = if ($gdvr -and $null -ne $gdvr.GameDVR_Enabled) { [int]$gdvr.GameDVR_Enabled } else { 1 }
    $appCapVal = if ($appCap -and $null -ne $appCap.AppCaptureEnabled) { [int]$appCap.AppCaptureEnabled } else { 1 }
    $gameModeVal = if ($gameMode -and $null -ne $gameMode.AutoGameModeEnabled) { [int]$gameMode.AutoGameModeEnabled } else { 1 }
    $gameDvrOff = [bool]($gdvrVal -eq 0 -and $appCapVal -eq 0)

    $wsSvc = Get-Service -Name 'WSearch' -ErrorAction SilentlyContinue
    $wsStatus = if ($wsSvc) { [string]$wsSvc.Status } else { 'NotInstalled' }
    $wsPaused = [bool]($wsStatus -ne 'Running')

    $priSepLabel = switch ($priSepVal) {
      38 { 'High Foreground' }
      40 { 'High (Fixed)' }
      36 { 'High (Variable)' }
      24 { 'Long Fixed' }
      26 { 'Background Favored' }
      2  { 'Balanced' }
      0  { 'Balanced' }
      default { if ($priSepVal -lt 0) { 'Balanced' } else { 'Custom' } }
    }
    $netThrottleLabel = if ($isNetThrottled) { 'Off (Low Latency)' } else { 'Standard' }

    $checks = @(
      [PSCustomObject]@{
        id = 'power_plan'
        label = 'Windows Power Plan & CPU Min State'
        verified = $powerVerified
        current = if ($isHighOrUltPlan) { $schemeName } elseif ($acMinCpu -ge 0) { "$schemeName · AC Min CPU $acMinCpu%" } else { $schemeName }
        target = 'Ultimate / High Performance (or AC Min CPU 100%)'
        location = 'Windows Power Plan'
      },
      [PSCustomObject]@{
        id = 'priority_control'
        label = 'Foreground Process Scheduler Priority'
        verified = $priSepVerified
        current = $priSepLabel
        target = 'High Foreground (Short, Fixed)'
        location = 'Windows Priority Control'
      },
      [PSCustomObject]@{
        id = 'mmcss_network'
        label = 'MMCSS Network Throttling & Responsiveness'
        verified = [bool]($isNetThrottled -and $isSysRespOpt)
        current = "Throttling: $netThrottleLabel · Responsiveness: $sysRespVal%"
        target = 'Throttling Off · Responsiveness 10%'
        location = 'Windows Multimedia Profile'
      },
      [PSCustomObject]@{
        id = 'mmcss_games'
        label = 'MMCSS Games GPU & Thread Priority'
        verified = $mmcssGamesVerified
        current = "GPU Priority $gpuPri · Priority $cpuPri · $schedCat"
        target = 'GPU Priority 8 · Priority 6 · High'
        location = 'Windows Game Scheduling'
      },
      [PSCustomObject]@{
        id = 'game_dvr'
        label = 'Background Game DVR Capture & Game Mode'
        verified = [bool]($gameDvrOff -and $gameModeVal -eq 1)
        current = "GameDVR=$gdvrVal · AppCapture=$appCapVal · GameMode=$gameModeVal"
        target = 'GameDVR=0 · AppCapture=0 · GameMode=1'
        location = 'HKCU\\System\\GameConfigStore'
      },
      [PSCustomObject]@{
        id = 'wsearch'
        label = 'Windows Search Disk Indexer (WSearch)'
        verified = $wsPaused
        current = "Service: $wsStatus"
        target = 'Stopped while gaming'
        location = 'Service: WSearch'
      }
    )

    $verifiedCount = @($checks | Where-Object { $_.verified }).Count
    # Active strictly requires real OS power plan/AC-100%, Foreground Scheduler Priority OR MMCSS Games, AND MMCSS network throttling disabled
    $isActive = [bool]($powerVerified -and $isNetThrottled -and ($priSepVerified -or $mmcssGamesVerified))

    [PSCustomObject]@{
      Active = $isActive
      PowerScheme = $schemeName
      PowerSchemeGuid = $schemeGuid
      PowerSchemeRaw = $schemeRaw
      AcMinCpuPercent = $acMinCpu
      PrioritySeparation = $priSepVal
      IsHighOrUltimatePlan = $isHighOrUltPlan
      VerifiedCount = $verifiedCount
      TotalChecks = $checks.Count
      Checks = $checks
    } | ConvertTo-Json -Compress -Depth 4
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

    if (!res || !res.stdout) return { active: false, checks: [], verifiedCount: 0, totalChecks: 6, ...rigFields };
    try {
      const d = parseLastJsonPayload(res.stdout, null);
      if (!d || typeof d !== 'object') {
        return { active: false, checks: [], verifiedCount: 0, totalChecks: 6, ...rigFields };
      }
      const checks = Array.isArray(d.Checks) ? d.Checks : [];
      const verifiedCount = Number.isFinite(Number(d.VerifiedCount))
        ? Number(d.VerifiedCount)
        : checks.filter((c) => c && c.verified).length;
      const totalChecks = Number.isFinite(Number(d.TotalChecks)) ? Number(d.TotalChecks) : checks.length;
      const guid = String(d.PowerSchemeGuid || '');
      return {
        active: Boolean(d.Active),
        powerScheme: String(d.PowerScheme || ''),
        powerSchemeGuid: guid,
        activeSchemeGuid: guid,
        acMinCpuPercent: Number.isFinite(Number(d.AcMinCpuPercent)) ? Number(d.AcMinCpuPercent) : null,
        prioritySeparation: Number.isFinite(Number(d.PrioritySeparation)) ? Number(d.PrioritySeparation) : null,
        isHighOrUltimatePlan: Boolean(d.IsHighOrUltimatePlan),
        checks,
        verifiedCount,
        totalChecks,
        ...rigFields
      };
    } catch {
      return { active: false, checks: [], verifiedCount: 0, totalChecks: 6, ...rigFields };
    }
  };

  if (hasCustomOpts) {
    return await loader();
  }
  return await gamingCache.getOrLoad(loader);
}

/**
 * Activates or deactivates Gaming Ultra Mode at the Windows OS level, captures pre-change baseline
 * in Config Ledger, and verifies every setting by reading it back from Windows.
 */
async function setGamingUltraMode(enable = true, options = {}) {
  return runGamingTransitionSerialized(async () => {
    const runPs = typeof options.runPowerShellFn === 'function' ? options.runPowerShellFn : runPowerShell;
    const restore = (options.restoreValues && typeof options.restoreValues === 'object') ? options.restoreValues : null;
    const cachedUltGuid = (cachedSchemeGuids.ultimate && /^[0-9a-fA-F-]{36}$/.test(cachedSchemeGuids.ultimate))
      ? cachedSchemeGuids.ultimate
      : '';
    let script = '';
    if (enable) {
      script = `
      $errors = @()
      $notes = @()
      $suiteKey = "HKCU:\\Software\\SkullNeelsPCSuite"
      if (!(Test-Path $suiteKey)) {
        New-Item -Path $suiteKey -Force | Out-Null
      }
      $marker = Get-ItemProperty -Path $suiteKey -ErrorAction SilentlyContinue
      $alreadyInSession = [bool]($marker -and $marker.SessionActive -eq 1)

      # Capture pre-change snapshot BEFORE applying Gaming Ultra
      $curScheme = (powercfg /getactivescheme 2>&1 | Out-String)
      $beforeGuid = if ($curScheme -match '([0-9a-fA-F-]{36})') { $Matches[1] } else { '' }
      $isUltBefore = $curScheme -match "e9a42b02-d5df-448d-aa00-03f14749eb61|8c5e7fda-e8bf-4a96-9a85-a6e23a8c635c"
      $beforeAcMin = 5
      $beforeCpMinCores = 5
      # Skip slow powercfg /q reads when already on an Ultimate/High Performance plan or mid-session
      if (-not $isUltBefore -and -not $alreadyInSession) {
        try {
          $qBefore = (powercfg /q SCHEME_CURRENT SUB_PROCESSOR PROCTHROTTLEMIN 2>&1 | Out-String)
          if ($qBefore -match 'Current AC Power Setting Index:\\s*0x([0-9a-fA-F]+)') {
            $beforeAcMin = [Convert]::ToInt32($Matches[1], 16)
          }
          $qCoresBefore = (powercfg /q SCHEME_CURRENT SUB_PROCESSOR CPMINCORES 2>&1 | Out-String)
          if ($qCoresBefore -match 'Current AC Power Setting Index:\\s*0x([0-9a-fA-F]+)') {
            $beforeCpMinCores = [Convert]::ToInt32($Matches[1], 16)
          }
        } catch {}
      }
      $priBefore = Get-ItemProperty -Path "HKLM:\\SYSTEM\\CurrentControlSet\\Control\\PriorityControl" -Name "Win32PrioritySeparation" -ErrorAction SilentlyContinue
      $beforePriSep = if ($priBefore -and $null -ne $priBefore.Win32PrioritySeparation) { [int]$priBefore.Win32PrioritySeparation } else { 2 }
      $sysProfBefore = Get-ItemProperty -Path "HKLM:\\SOFTWARE\\Microsoft\\Windows NT\\CurrentVersion\\Multimedia\\SystemProfile" -ErrorAction SilentlyContinue
      $beforeThrottle = if ($sysProfBefore -and $null -ne $sysProfBefore.NetworkThrottlingIndex) { [string]$sysProfBefore.NetworkThrottlingIndex } else { $null }
      $beforeResp = if ($sysProfBefore -and $null -ne $sysProfBefore.SystemResponsiveness) { [int]$sysProfBefore.SystemResponsiveness } else { $null }
      $isNetThrottledBefore = $sysProfBefore -and ($sysProfBefore.NetworkThrottlingIndex -eq [uint32]::MaxValue -or $sysProfBefore.NetworkThrottlingIndex -eq 4294967295 -or $sysProfBefore.NetworkThrottlingIndex -eq -1)
      $beforeActive = [bool](($isUltBefore -or $beforeAcMin -ge 100) -and $isNetThrottledBefore)
      $gamesBefore = Get-ItemProperty -Path "HKLM:\\SOFTWARE\\Microsoft\\Windows NT\\CurrentVersion\\Multimedia\\SystemProfile\\Tasks\\Games" -ErrorAction SilentlyContinue
      $beforeGpuPri = if ($gamesBefore -and $null -ne $gamesBefore.'GPU Priority') { [int]$gamesBefore.'GPU Priority' } else { $null }
      $beforeCpuPri = if ($gamesBefore -and $null -ne $gamesBefore.Priority) { [int]$gamesBefore.Priority } else { $null }
      $beforeSchedCat = if ($gamesBefore -and $gamesBefore.'Scheduling Category') { [string]$gamesBefore.'Scheduling Category' } else { $null }
      $beforeSfioPri = if ($gamesBefore -and $gamesBefore.'SFIO Priority') { [string]$gamesBefore.'SFIO Priority' } else { $null }
      $gdvrBefore = Get-ItemProperty -Path "HKCU:\\System\\GameConfigStore" -Name "GameDVR_Enabled" -ErrorAction SilentlyContinue
      $beforeGameDvr = if ($gdvrBefore -and $null -ne $gdvrBefore.GameDVR_Enabled) { [int]$gdvrBefore.GameDVR_Enabled } else { $null }
      $gmBefore = Get-ItemProperty -Path "HKCU:\\Software\\Microsoft\\GameBar" -Name "AutoGameModeEnabled" -ErrorAction SilentlyContinue
      $beforeAutoGameMode = if ($gmBefore -and $null -ne $gmBefore.AutoGameModeEnabled) { [int]$gmBefore.AutoGameModeEnabled } else { $null }
      $wsSvc = Get-Service -Name "WSearch" -ErrorAction SilentlyContinue
      $wsWasRunning = if ($wsSvc -and $wsSvc.Status -eq 'Running') { 1 } else { 0 }

      # Save baseline markers ONLY when not already inside an active session so a crash/re-apply
      # never poisons the user's true pre-game baseline with 100% / 0 / 38.
      if (-not $alreadyInSession) {
        if ($beforeGuid -and $beforeGuid -ne 'e9a42b02-d5df-448d-aa00-03f14749eb61') {
          Set-ItemProperty -Path $suiteKey -Name "PrevPowerSchemeGuid" -Value $beforeGuid -Force -ErrorAction SilentlyContinue
        }
        Set-ItemProperty -Path $suiteKey -Name "PrevAcMinCpu" -Value $beforeAcMin -Type DWord -Force -ErrorAction SilentlyContinue
        Set-ItemProperty -Path $suiteKey -Name "PrevCpMinCores" -Value $beforeCpMinCores -Type DWord -Force -ErrorAction SilentlyContinue
        if ($beforePriSep -ne 38) {
          Set-ItemProperty -Path $suiteKey -Name "PrevPrioritySep" -Value $beforePriSep -Type DWord -Force -ErrorAction SilentlyContinue
        }
        Set-ItemProperty -Path $suiteKey -Name "PrevWSearchRunning" -Value $wsWasRunning -Type DWord -Force -ErrorAction SilentlyContinue
      }
      Set-ItemProperty -Path $suiteKey -Name "SessionActive" -Value 1 -Type DWord -Force -ErrorAction SilentlyContinue

      # 1. Unlock & activate Ultimate Performance -> High Performance -> verified AC 100% CPU Min State (GUID-matched)
      $powerApplied = $false
      $usedModernStandby = 0
      $guid = '${cachedUltGuid}'
      if (-not $guid) {
        $existing = (powercfg /list | Select-String -Pattern "e9a42b02-d5df-448d-aa00-03f14749eb61" | Select-Object -First 1)
        if ($existing -and $existing.Line -match '([0-9a-fA-F-]{36})') {
          $guid = $Matches[1]
        } else {
          $dupOut = (powercfg -duplicatescheme e9a42b02-d5df-448d-aa00-03f14749eb61 2>&1 | Out-String)
          if ($dupOut -match '([0-9a-fA-F-]{36})') { $guid = $Matches[1] }
        }
      }
      $resolvedUlt = $guid
      if ($guid) {
        if ($beforeGuid -ieq $guid -or $beforeGuid -ieq 'e9a42b02-d5df-448d-aa00-03f14749eb61') {
          $powerApplied = $true
        } else {
          powercfg /setactive $guid 2>&1 | Out-Null
          if ($LASTEXITCODE -eq 0) {
            $powerApplied = $true
          } else {
            $resolvedUlt = ''
          }
        }
      }
      if (-not $powerApplied) {
        $hpGuid = '8c5e7fda-e8bf-4a96-9a85-a6e23a8c635c'
        if ($beforeGuid -ieq $hpGuid) {
          $powerApplied = $true
        } else {
          powercfg /setactive $hpGuid 2>&1 | Out-Null
          if ($LASTEXITCODE -eq 0) {
            $powerApplied = $true
            $notes += 'Activated High Performance scheme (Ultimate Performance hidden by Windows SKU)'
          }
        }
      }
      if (-not $powerApplied) {
        powercfg /setacvalueindex SCHEME_CURRENT SUB_PROCESSOR PROCTHROTTLEMIN 100 2>&1 | Out-Null
        powercfg /setacvalueindex SCHEME_CURRENT SUB_PROCESSOR CPMINCORES 100 2>&1 | Out-Null
        powercfg /setactive SCHEME_CURRENT 2>&1 | Out-Null
        $qAfter = (powercfg /q SCHEME_CURRENT SUB_PROCESSOR PROCTHROTTLEMIN 2>&1 | Out-String)
        if ($qAfter -match 'Current AC Power Setting Index:\\s*0x0*64\\b') {
          $powerApplied = $true
          $usedModernStandby = 1
          $notes += 'Modern Standby (S0) system: raised AC minimum processor state & core unparking to 100% on active plan'
        } else {
          $errors += "Windows power plan could not be elevated (Modern Standby or Administrator rights required)"
        }
      }
      Set-ItemProperty -Path $suiteKey -Name "GamingUltraFallback" -Value $usedModernStandby -Type DWord -Force -ErrorAction SilentlyContinue

      # 2. Windows Foreground Process Scheduler Priority (Win32PrioritySeparation = 0x26 Short/Fixed/High Foreground)
      try {
        $priPath = "HKLM:\\SYSTEM\\CurrentControlSet\\Control\\PriorityControl"
        if (!(Test-Path $priPath)) {
          New-Item -Path $priPath -Force -ErrorAction Stop | Out-Null
        }
        Set-ItemProperty -Path $priPath -Name "Win32PrioritySeparation" -Value 38 -Type DWord -Force -ErrorAction Stop
      } catch {
        $errors += ("Administrator permission required for PriorityControl tuning: " + $_.Exception.Message)
      }

      # 3. MMCSS Network Gaming Priority, Safe System Responsiveness (10% floor avoids DPC/audio/storage starvation)
      #    & Tasks\\Games GPU/Thread Priority
      try {
        if (!(Test-Path "HKLM:\\SOFTWARE\\Microsoft\\Windows NT\\CurrentVersion\\Multimedia\\SystemProfile")) {
          New-Item -Path "HKLM:\\SOFTWARE\\Microsoft\\Windows NT\\CurrentVersion\\Multimedia\\SystemProfile" -Force -ErrorAction Stop | Out-Null
        }
        Set-ItemProperty -Path "HKLM:\\SOFTWARE\\Microsoft\\Windows NT\\CurrentVersion\\Multimedia\\SystemProfile" -Name "NetworkThrottlingIndex" -Value ([uint32]4294967295) -Type DWord -Force -ErrorAction Stop
        Set-ItemProperty -Path "HKLM:\\SOFTWARE\\Microsoft\\Windows NT\\CurrentVersion\\Multimedia\\SystemProfile" -Name "SystemResponsiveness" -Value 10 -Type DWord -Force -ErrorAction Stop

        $gamesReg = "HKLM:\\SOFTWARE\\Microsoft\\Windows NT\\CurrentVersion\\Multimedia\\SystemProfile\\Tasks\\Games"
        if (!(Test-Path $gamesReg)) {
          New-Item -Path $gamesReg -Force -ErrorAction Stop | Out-Null
        }
        Set-ItemProperty -Path $gamesReg -Name "GPU Priority" -Value 8 -Type DWord -Force -ErrorAction Stop
        Set-ItemProperty -Path $gamesReg -Name "Priority" -Value 6 -Type DWord -Force -ErrorAction Stop
        Set-ItemProperty -Path $gamesReg -Name "Scheduling Category" -Value "High" -Type String -Force -ErrorAction Stop
        Set-ItemProperty -Path $gamesReg -Name "SFIO Priority" -Value "High" -Type String -Force -ErrorAction SilentlyContinue
      } catch {
        $errors += ("Administrator permission required for HKLM MMCSS tuning: " + $_.Exception.Message)
      }

      # 4. Disable Game DVR background capture & enable Windows Game Mode
      try {
        if (!(Test-Path "HKCU:\\System\\GameConfigStore")) {
          New-Item -Path "HKCU:\\System\\GameConfigStore" -Force -ErrorAction Stop | Out-Null
        }
        Set-ItemProperty -Path "HKCU:\\System\\GameConfigStore" -Name "GameDVR_Enabled" -Value 0 -Type DWord -Force -ErrorAction Stop
        if (!(Test-Path "HKCU:\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\GameDVR")) {
          New-Item -Path "HKCU:\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\GameDVR" -Force -ErrorAction Stop | Out-Null
        }
        Set-ItemProperty -Path "HKCU:\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\GameDVR" -Name "AppCaptureEnabled" -Value 0 -Type DWord -Force -ErrorAction Stop
        if (!(Test-Path "HKCU:\\Software\\Microsoft\\GameBar")) {
          New-Item -Path "HKCU:\\Software\\Microsoft\\GameBar" -Force -ErrorAction Stop | Out-Null
        }
        Set-ItemProperty -Path "HKCU:\\Software\\Microsoft\\GameBar" -Name "AutoGameModeEnabled" -Value 1 -Type DWord -Force -ErrorAction Stop
      } catch {}

      # 5. Temporarily stop disk-heavy indexing service without blocking game launch
      try {
        Stop-Service -Name "WSearch" -Force -NoWait -ErrorAction SilentlyContinue
      } catch {}

      [PSCustomObject]@{
        Status = if ($errors.Count -eq 0) { "ACTIVATED" } else { "FAILED" }
        Errors = ($errors -join "; ")
        Notes = ($notes -join "; ")
        ResolvedUltGuid = $resolvedUlt
        UsedModernStandby = ($usedModernStandby -eq 1)
        BeforeState = [PSCustomObject]@{
          active = $beforeActive
          powerSchemeGuid = $beforeGuid
          acMinCpu = $beforeAcMin
          cpMinCores = $beforeCpMinCores
          prioritySeparation = $beforePriSep
          wsearchRunning = ($wsWasRunning -eq 1)
          networkThrottlingIndex = $beforeThrottle
          systemResponsiveness = $beforeResp
          gpuPriority = $beforeGpuPri
          gamesPriority = $beforeCpuPri
          schedulingCategory = $beforeSchedCat
          sfioPriority = $beforeSfioPri
          gameDvrEnabled = $beforeGameDvr
          autoGameModeEnabled = $beforeAutoGameMode
          usedModernStandby = ($usedModernStandby -eq 1)
        }
      } | ConvertTo-Json -Compress -Depth 3
    `;
    } else {
      const restoreGuid = (restore?.powerSchemeGuid && /^[0-9a-fA-F-]{36}$/.test(restore.powerSchemeGuid))
        ? escapePsSingle(restore.powerSchemeGuid)
        : '';
      const restorePriSep = restore ? toFiniteIntInRange(restore.prioritySeparation, 0, 63, null) : null;
      const restoreThrottle = restore ? toFiniteIntInRange(restore.networkThrottlingIndex, 0, 0xFFFFFFFF, 10) : 10;
      const restoreResp = restore ? toFiniteIntInRange(restore.systemResponsiveness, 0, 100, 20) : 20;
      const restoreGpuPri = restore ? toFiniteIntInRange(restore.gpuPriority, 0, 31, 8) : 8;
      const restoreGamesPri = restore ? toFiniteIntInRange(restore.gamesPriority, 1, 8, 2) : 2;
      const restoreSchedCat = escapePsSingle(String(restore?.schedulingCategory || 'Medium').trim() || 'Medium');
      const restoreSfioPri = escapePsSingle(String(restore?.sfioPriority || 'Normal').trim() || 'Normal');
      const restoreGameDvr = (restore && typeof restore.gameDvrEnabled === 'number' && (restore.gameDvrEnabled === 0 || restore.gameDvrEnabled === 1))
        ? restore.gameDvrEnabled
        : null;
      const restoreAutoGameMode = (restore && typeof restore.autoGameModeEnabled === 'number' && (restore.autoGameModeEnabled === 0 || restore.autoGameModeEnabled === 1))
        ? restore.autoGameModeEnabled
        : null;
      const restoreAcMin = restore ? toFiniteIntInRange(restore.acMinCpu, 0, 95, null) : null;
      const restoreCpMinCores = restore ? toFiniteIntInRange(restore.cpMinCores, 0, 100, null) : null;
      const explicitFallback = restore && typeof restore.usedModernStandby === 'boolean' ? restore.usedModernStandby : null;

      script = `
      $errors = @()
      $suiteKey = "HKCU:\\Software\\SkullNeelsPCSuite"
      $curScheme = (powercfg /getactivescheme 2>&1 | Out-String)
      $beforeGuid = if ($curScheme -match '([0-9a-fA-F-]{36})') { $Matches[1] } else { '' }
      $marker = Get-ItemProperty -Path $suiteKey -ErrorAction SilentlyContinue
      $prevAcMin = ${restoreAcMin !== null ? restoreAcMin : 'if ($marker -and $null -ne $marker.PrevAcMinCpu) { [int]$marker.PrevAcMinCpu } else { 5 }'}
      if ($prevAcMin -lt 0 -or $prevAcMin -gt 95) { $prevAcMin = 5 }
      $prevCpMinCores = ${restoreCpMinCores !== null ? restoreCpMinCores : 'if ($marker -and $null -ne $marker.PrevCpMinCores) { [int]$marker.PrevCpMinCores } else { 5 }'}
      if ($prevCpMinCores -lt 0 -or $prevCpMinCores -gt 100) { $prevCpMinCores = 5 }

      $explicitGuid = '${restoreGuid}'
      $prevGuid = if ($explicitGuid -match '^[0-9a-fA-F-]{36}$') { $explicitGuid } elseif ($marker -and $marker.PrevPowerSchemeGuid -match '^[0-9a-fA-F-]{36}$') { $marker.PrevPowerSchemeGuid } else { '381b4222-f694-41f0-9685-ff5bb260df2e' }
      if ($beforeGuid -ine $prevGuid) {
        powercfg /setactive $prevGuid 2>&1 | Out-Null
        if ($LASTEXITCODE -ne 0) {
          powercfg /setactive 381b4222-f694-41f0-9685-ff5bb260df2e 2>&1 | Out-Null
        }
      }

      # Only mutate AC CPU floor / core-parking indices when Modern Standby fallback actually changed them
      $shouldRestoreFloors = ${explicitFallback === true ? '$true' : '([bool]($marker -and $marker.GamingUltraFallback -eq 1))'}
      if ($shouldRestoreFloors) {
        powercfg /setacvalueindex SCHEME_CURRENT SUB_PROCESSOR PROCTHROTTLEMIN $prevAcMin 2>&1 | Out-Null
        powercfg /setacvalueindex SCHEME_CURRENT SUB_PROCESSOR CPMINCORES $prevCpMinCores 2>&1 | Out-Null
        powercfg /setactive SCHEME_CURRENT 2>&1 | Out-Null
      }

      try {
        $prevPriSep = ${restorePriSep !== null ? restorePriSep : 'if ($marker -and $null -ne $marker.PrevPrioritySep) { [int]$marker.PrevPrioritySep } else { 2 }'}
        if ($prevPriSep -lt 0 -or $prevPriSep -gt 63) { $prevPriSep = 2 }
        if (Test-Path "HKLM:\\SYSTEM\\CurrentControlSet\\Control\\PriorityControl") {
          Set-ItemProperty -Path "HKLM:\\SYSTEM\\CurrentControlSet\\Control\\PriorityControl" -Name "Win32PrioritySeparation" -Value $prevPriSep -Type DWord -Force -ErrorAction Stop
        }
      } catch {
        $errors += ("Administrator permission required for PriorityControl restore: " + $_.Exception.Message)
      }

      try {
        Set-ItemProperty -Path "HKLM:\\SOFTWARE\\Microsoft\\Windows NT\\CurrentVersion\\Multimedia\\SystemProfile" -Name "NetworkThrottlingIndex" -Value ([uint32]${restoreThrottle}) -Type DWord -Force -ErrorAction Stop
        Set-ItemProperty -Path "HKLM:\\SOFTWARE\\Microsoft\\Windows NT\\CurrentVersion\\Multimedia\\SystemProfile" -Name "SystemResponsiveness" -Value ([uint32]${restoreResp}) -Type DWord -Force -ErrorAction Stop
        $gamesReg = "HKLM:\\SOFTWARE\\Microsoft\\Windows NT\\CurrentVersion\\Multimedia\\SystemProfile\\Tasks\\Games"
        if (Test-Path $gamesReg) {
          Set-ItemProperty -Path $gamesReg -Name "GPU Priority" -Value ${restoreGpuPri} -Type DWord -Force -ErrorAction SilentlyContinue
          Set-ItemProperty -Path $gamesReg -Name "Priority" -Value ${restoreGamesPri} -Type DWord -Force -ErrorAction SilentlyContinue
          Set-ItemProperty -Path $gamesReg -Name "Scheduling Category" -Value "${restoreSchedCat}" -Type String -Force -ErrorAction SilentlyContinue
          Set-ItemProperty -Path $gamesReg -Name "SFIO Priority" -Value "${restoreSfioPri}" -Type String -Force -ErrorAction SilentlyContinue
        }
      } catch {
        $errors += ("Administrator permission required for HKLM restore: " + $_.Exception.Message)
      }

      ${restoreGameDvr !== null ? `
      try {
        if (Test-Path "HKCU:\\System\\GameConfigStore") {
          Set-ItemProperty -Path "HKCU:\\System\\GameConfigStore" -Name "GameDVR_Enabled" -Value ${restoreGameDvr} -Type DWord -Force -ErrorAction SilentlyContinue
        }
        if (Test-Path "HKCU:\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\GameDVR") {
          Set-ItemProperty -Path "HKCU:\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\GameDVR" -Name "AppCaptureEnabled" -Value ${restoreGameDvr} -Type DWord -Force -ErrorAction SilentlyContinue
        }
      } catch {}
      ` : ''}
      ${restoreAutoGameMode !== null ? `
      try {
        if (Test-Path "HKCU:\\Software\\Microsoft\\GameBar") {
          Set-ItemProperty -Path "HKCU:\\Software\\Microsoft\\GameBar" -Name "AutoGameModeEnabled" -Value ${restoreAutoGameMode} -Type DWord -Force -ErrorAction SilentlyContinue
        }
      } catch {}
      ` : ''}

      if ($errors.Count -eq 0 -and (Test-Path $suiteKey)) {
        Set-ItemProperty -Path $suiteKey -Name "GamingUltraFallback" -Value 0 -Type DWord -Force -ErrorAction SilentlyContinue
        Set-ItemProperty -Path $suiteKey -Name "SessionActive" -Value 0 -Type DWord -Force -ErrorAction SilentlyContinue
      }

      # Non-blocking detached WSearch restart so revert completes immediately with zero disk stall
      if (${restore && typeof restore.wsearchRunning === 'boolean' ? (restore.wsearchRunning ? '$true' : '$false') : '(-not $marker -or $marker.PrevWSearchRunning -eq 1)'}) {
        try {
          Start-Process -FilePath "cmd.exe" -ArgumentList "/c","sc.exe start WSearch" -WindowStyle Hidden -ErrorAction SilentlyContinue | Out-Null
        } catch {}
      }
      [PSCustomObject]@{
        Status = if ($errors.Count -eq 0) { "RESTORED" } else { "FAILED" }
        Errors = ($errors -join "; ")
        Notes = ""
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
    let psNotes = '';
    let beforeState = null;
    let usedModernStandby = false;
    if (res && res.stdout) {
      const parsed = parseLastJsonPayload(res.stdout, null);
      if (parsed && typeof parsed === 'object') {
        psErrors = String(parsed.Errors || '');
        psNotes = String(parsed.Notes || '');
        usedModernStandby = Boolean(parsed.UsedModernStandby);
        if (typeof parsed.ResolvedUltGuid === 'string') {
          cachedSchemeGuids.ultimate = /^[0-9a-fA-F-]{36}$/.test(parsed.ResolvedUltGuid) ? parsed.ResolvedUltGuid : null;
        }
        if (parsed.BeforeState && typeof parsed.BeforeState === 'object') {
          beforeState = parsed.BeforeState;
        }
      }
    }

    const after = typeof options.getStatusFn === 'function'
      ? await options.getStatusFn()
      : await getGamingUltraModeStatus({
          forceRefresh: true,
          runPowerShellFn: options.runPowerShellFn,
          rigProfile: options.rigProfile
        });
    const success = after.active === Boolean(enable) && !psErrors;

    let ledgerWarning = null;
    if (success && !options.skipLedger) {
      const ledgerRes = await configLedger.recordSuiteChange({
        id: 'gaming_ultra:global',
        kind: 'gaming_ultra',
        target: 'gaming_ultra',
        label: 'Gaming Ultra Mode',
        category: 'Gaming & Latency',
        originalState: beforeState || { active: !Boolean(enable) },
        currentState: { active: after.active },
        reversible: true
      }, options.userDataPath).catch((err) => ({ success: false, error: err?.message }));
      if (!ledgerRes?.success) {
        ledgerWarning = ledgerRes?.error || 'Could not record Gaming Ultra Mode in Config Ledger.';
      }
    }

    return {
      success,
      active: after.active,
      powerScheme: after.powerScheme || '',
      powerSchemeGuid: after.powerSchemeGuid || '',
      activeSchemeGuid: after.powerSchemeGuid || '',
      usedModernStandby,
      checks: Array.isArray(after.checks) ? after.checks : [],
      verifiedCount: after.verifiedCount ?? 0,
      totalChecks: after.totalChecks ?? 0,
      beforeState: beforeState || null,
      note: psNotes || '',
      ...(ledgerWarning ? { ledgerWarning } : {}),
      error: success ? null : (psErrors || res?.stderr || "OS read-back verification failed — run SkullNeel's PC Suite as Administrator to apply Power Plan, PriorityControl & HKLM MMCSS tuning.")
    };
  });
}

/**
 * Fast, lightweight HKCU-only read to detect whether an interrupted Gaming Ultra session left
 * SessionActive=1 even if active_game_baseline.json was lost or corrupted. Zero powercfg spawns.
 */
async function getGamingUltraSessionMarker(options = {}) {
  const runPs = typeof options.runPowerShellFn === 'function' ? options.runPowerShellFn : runPowerShell;
  const script = `
    $m = Get-ItemProperty -Path "HKCU:\\Software\\SkullNeelsPCSuite" -ErrorAction SilentlyContinue
    [PSCustomObject]@{
      SessionActive = [bool]($m -and $m.SessionActive -eq 1)
      PrevPowerSchemeGuid = if ($m -and $m.PrevPowerSchemeGuid) { [string]$m.PrevPowerSchemeGuid } else { '' }
      PrevAcMinCpu = if ($m -and $null -ne $m.PrevAcMinCpu) { [int]$m.PrevAcMinCpu } else { $null }
      PrevCpMinCores = if ($m -and $null -ne $m.PrevCpMinCores) { [int]$m.PrevCpMinCores } else { $null }
      PrevPrioritySep = if ($m -and $null -ne $m.PrevPrioritySep) { [int]$m.PrevPrioritySep } else { $null }
      PrevWSearchRunning = if ($m -and $null -ne $m.PrevWSearchRunning) { [bool]($m.PrevWSearchRunning -eq 1) } else { $true }
      UsedModernStandby = [bool]($m -and $m.GamingUltraFallback -eq 1)
    } | ConvertTo-Json -Compress
  `;
  const res = await runPs(script);
  const parsed = parseLastJsonPayload(res?.stdout || '', null);
  if (!parsed || typeof parsed !== 'object') {
    return { sessionActive: false };
  }
  return {
    sessionActive: Boolean(parsed.SessionActive),
    prevPowerSchemeGuid: safeStr(parsed.PrevPowerSchemeGuid),
    prevAcMinCpu: Number.isFinite(Number(parsed.PrevAcMinCpu)) ? Number(parsed.PrevAcMinCpu) : null,
    prevCpMinCores: Number.isFinite(Number(parsed.PrevCpMinCores)) ? Number(parsed.PrevCpMinCores) : null,
    prevPrioritySep: Number.isFinite(Number(parsed.PrevPrioritySep)) ? Number(parsed.PrevPrioritySep) : null,
    prevWSearchRunning: typeof parsed.PrevWSearchRunning === 'boolean' ? parsed.PrevWSearchRunning : true,
    usedModernStandby: Boolean(parsed.UsedModernStandby)
  };
}

/**
 * Single-round-trip combined power plan + foreground scheduler priority apply for non-Ultra profiles.
 * Eliminates the extra sequential PowerShell spawn when both powerPlan and priorityMode are set.
 */
async function applyProfileSystemTuning(profile = {}, options = {}) {
  const planKind = String(profile?.powerPlan || '').trim();
  const wantsPlan = Boolean(planKind && planKind !== 'unchanged');
  const wantsPriority = String(profile?.priorityMode || '').trim().toLowerCase() === 'high_foreground';
  if (!wantsPlan && !wantsPriority) {
    return { success: true, applied: [], baseline: {}, error: '' };
  }
  if (wantsPlan && !wantsPriority) {
    const planRes = await applyPowerPlanByKind(planKind, options);
    return {
      success: Boolean(planRes?.success),
      applied: planRes?.success ? [`Power: ${planRes.powerScheme || planKind}`] : [],
      baseline: {
        previousSchemeGuid: planRes?.previousGuid || '',
        previousAcMinCpu: planRes?.previousAcMinCpu ?? null,
        usedModernStandby: Boolean(planRes?.usedModernStandby)
      },
      error: planRes?.error || ''
    };
  }
  if (!wantsPlan && wantsPriority) {
    const priRes = await applyGamingSchedulerPriority('high_foreground', options);
    return {
      success: Boolean(priRes?.success),
      applied: priRes?.success ? ['Priority: High Foreground + MMCSS'] : [],
      baseline: priRes?.success ? { priorityBaseline: priRes.baseline || { prioritySeparation: 2, gpuPriority: 8, priority: 2, schedulingCategory: 'Medium', sfioPriority: 'Normal' } } : {},
      error: priRes?.error || ''
    };
  }

  return runGamingTransitionSerialized(async () => {
    const runPs = typeof options.runPowerShellFn === 'function' ? options.runPowerShellFn : runPowerShell;
    const safeKind = escapePsSingle(planKind);
    const cachedUltGuid = (cachedSchemeGuids.ultimate && /^[0-9a-fA-F-]{36}$/.test(cachedSchemeGuids.ultimate)) ? cachedSchemeGuids.ultimate : '';
    const cachedHpGuid = (cachedSchemeGuids.high && /^[0-9a-fA-F-]{36}$/.test(cachedSchemeGuids.high)) ? cachedSchemeGuids.high : '';
    const script = `
      $errors = @()
      $beforeOut = (powercfg /getactivescheme 2>&1 | Out-String).Trim()
      $beforeGuid = if ($beforeOut -match '([0-9a-fA-F-]{36})') { $Matches[1] } else { '' }
      $beforeAcMin = -1
      $targetKind = '${safeKind}'
      $targetGuid = $null
      $resolvedUlt = '${cachedUltGuid}'
      $resolvedHp = '${cachedHpGuid}'
      $planApplied = $false
      $usedFallback = $false

      if ($targetKind -eq 'balanced') {
        $targetGuid = '381b4222-f694-41f0-9685-ff5bb260df2e'
        if ($beforeGuid -ieq $targetGuid) { $planApplied = $true }
        else { powercfg /setactive $targetGuid 2>&1 | Out-Null; if ($LASTEXITCODE -eq 0) { $planApplied = $true } }
      } elseif ($targetKind -eq 'high_performance') {
        if ($resolvedHp) { $targetGuid = $resolvedHp }
        else {
          $hp = (powercfg /list | Select-String -Pattern '8c5e7fda-e8bf-4a96-9a85-a6e23a8c635c' | Select-Object -First 1)
          if ($hp -and $hp.Line -match '([0-9a-fA-F-]{36})') { $targetGuid = $Matches[1] }
          else {
            $dup = (powercfg -duplicatescheme 8c5e7fda-e8bf-4a96-9a85-a6e23a8c635c 2>&1 | Out-String)
            if ($dup -match '([0-9a-fA-F-]{36})') { $targetGuid = $Matches[1] }
          }
        }
        if ($targetGuid) {
          if ($beforeGuid -ieq $targetGuid) { $planApplied = $true; $resolvedHp = $targetGuid }
          else { powercfg /setactive $targetGuid 2>&1 | Out-Null; if ($LASTEXITCODE -eq 0) { $planApplied = $true; $resolvedHp = $targetGuid } else { $resolvedHp = '' } }
        }
        if (-not $planApplied) {
          try {
            $qBefore = (powercfg /q SCHEME_CURRENT SUB_PROCESSOR PROCTHROTTLEMIN 2>&1 | Out-String)
            if ($qBefore -match 'Current AC Power Setting Index:\\s*0x([0-9a-fA-F]+)') { $beforeAcMin = [Convert]::ToInt32($Matches[1], 16) }
          } catch {}
          powercfg /setacvalueindex SCHEME_CURRENT SUB_PROCESSOR PROCTHROTTLEMIN 100 2>&1 | Out-Null
          powercfg /setactive SCHEME_CURRENT 2>&1 | Out-Null
          if ($LASTEXITCODE -eq 0) { $planApplied = $true; $usedFallback = $true }
        }
      } elseif ($targetKind -eq 'ultimate_performance') {
        if ($resolvedUlt) { $targetGuid = $resolvedUlt }
        else {
          $ult = (powercfg /list | Select-String -Pattern 'e9a42b02-d5df-448d-aa00-03f14749eb61' | Select-Object -First 1)
          if ($ult -and $ult.Line -match '([0-9a-fA-F-]{36})') { $targetGuid = $Matches[1] }
          else {
            $dup = (powercfg -duplicatescheme e9a42b02-d5df-448d-aa00-03f14749eb61 2>&1 | Out-String)
            if ($dup -match '([0-9a-fA-F-]{36})') { $targetGuid = $Matches[1] }
          }
        }
        if ($targetGuid) {
          if ($beforeGuid -ieq $targetGuid) { $planApplied = $true; $resolvedUlt = $targetGuid }
          else { powercfg /setactive $targetGuid 2>&1 | Out-Null; if ($LASTEXITCODE -eq 0) { $planApplied = $true; $resolvedUlt = $targetGuid } else { $resolvedUlt = '' } }
        }
        if (-not $planApplied) {
          powercfg /setactive 8c5e7fda-e8bf-4a96-9a85-a6e23a8c635c 2>&1 | Out-Null
          if ($LASTEXITCODE -eq 0) { $planApplied = $true; $resolvedHp = '8c5e7fda-e8bf-4a96-9a85-a6e23a8c635c' }
        }
      }
      $afterOut = if ($planApplied -and $targetGuid -and ($beforeGuid -ieq $targetGuid)) { $beforeOut } else { (powercfg /getactivescheme 2>&1 | Out-String).Trim() }
      $afterName = if ($afterOut -match '\\(([^)]+)\\)') { $Matches[1] } else { $afterOut }

      $priPath = 'HKLM:\\SYSTEM\\CurrentControlSet\\Control\\PriorityControl'
      $gamesPath = 'HKLM:\\SOFTWARE\\Microsoft\\Windows NT\\CurrentVersion\\Multimedia\\SystemProfile\\Tasks\\Games'
      $gameBarPath = 'HKCU:\\Software\\Microsoft\\GameBar'
      $beforePri = Get-ItemProperty -Path $priPath -Name 'Win32PrioritySeparation' -ErrorAction SilentlyContinue
      $beforePriSep = if ($beforePri -and $null -ne $beforePri.Win32PrioritySeparation) { [int]$beforePri.Win32PrioritySeparation } else { 2 }
      $beforeGames = Get-ItemProperty -Path $gamesPath -ErrorAction SilentlyContinue
      $beforeGpuPri = if ($beforeGames -and $null -ne $beforeGames.'GPU Priority') { [int]$beforeGames.'GPU Priority' } else { 8 }
      $beforeCpuPri = if ($beforeGames -and $null -ne $beforeGames.Priority) { [int]$beforeGames.Priority } else { 2 }
      $beforeSched = if ($beforeGames -and $beforeGames.'Scheduling Category') { [string]$beforeGames.'Scheduling Category' } else { 'Medium' }
      $beforeSfio = if ($beforeGames -and $beforeGames.'SFIO Priority') { [string]$beforeGames.'SFIO Priority' } else { 'Normal' }
      $beforeGb = Get-ItemProperty -Path $gameBarPath -Name 'AutoGameModeEnabled' -ErrorAction SilentlyContinue
      $beforeGm = if ($beforeGb -and $null -ne $beforeGb.AutoGameModeEnabled) { [int]$beforeGb.AutoGameModeEnabled } else { 1 }
      $priApplied = $true
      try {
        if (!(Test-Path $priPath)) { New-Item -Path $priPath -Force -ErrorAction Stop | Out-Null }
        Set-ItemProperty -Path $priPath -Name 'Win32PrioritySeparation' -Value 38 -Type DWord -Force -ErrorAction Stop
      } catch {
        $priApplied = $false
        $errors += ('PriorityControl requires Administrator rights: ' + $_.Exception.Message)
      }
      try {
        if (!(Test-Path $gamesPath)) { New-Item -Path $gamesPath -Force -ErrorAction Stop | Out-Null }
        Set-ItemProperty -Path $gamesPath -Name 'GPU Priority' -Value 8 -Type DWord -Force -ErrorAction Stop
        Set-ItemProperty -Path $gamesPath -Name 'Priority' -Value 6 -Type DWord -Force -ErrorAction Stop
        Set-ItemProperty -Path $gamesPath -Name 'Scheduling Category' -Value 'High' -Type String -Force -ErrorAction Stop
        Set-ItemProperty -Path $gamesPath -Name 'SFIO Priority' -Value 'High' -Type String -Force -ErrorAction Stop
      } catch {
        $priApplied = $false
        $errors += ('MMCSS Games Priority requires Administrator rights: ' + $_.Exception.Message)
      }
      try {
        if (!(Test-Path $gameBarPath)) { New-Item -Path $gameBarPath -Force -ErrorAction Stop | Out-Null }
        Set-ItemProperty -Path $gameBarPath -Name 'AutoGameModeEnabled' -Value 1 -Type DWord -Force -ErrorAction Stop
      } catch {}

      [PSCustomObject]@{
        PlanApplied = [bool]$planApplied
        PriApplied = [bool]$priApplied
        BeforeGuid = $beforeGuid
        BeforeAcMin = $beforeAcMin
        PowerScheme = $afterName
        UsedFallback = $usedFallback
        ResolvedUltGuid = $resolvedUlt
        ResolvedHpGuid = $resolvedHp
        Errors = ($errors -join '; ')
        PriorityBaseline = [PSCustomObject]@{
          prioritySeparation = $beforePriSep
          gpuPriority = $beforeGpuPri
          priority = $beforeCpuPri
          schedulingCategory = $beforeSched
          sfioPriority = $beforeSfio
          autoGameModeEnabled = $beforeGm
        }
      } | ConvertTo-Json -Compress -Depth 3
    `;
    const res = await runPs(script);
    gamingCache.invalidate();
    const parsed = parseLastJsonPayload(res?.stdout || '', null);
    if (!parsed) {
      return { success: false, applied: [], baseline: {}, error: res?.stderr || 'Combined profile apply did not return status.' };
    }
    if (typeof parsed.ResolvedUltGuid === 'string') {
      cachedSchemeGuids.ultimate = /^[0-9a-fA-F-]{36}$/.test(parsed.ResolvedUltGuid) ? parsed.ResolvedUltGuid : null;
    }
    if (typeof parsed.ResolvedHpGuid === 'string') {
      cachedSchemeGuids.high = /^[0-9a-fA-F-]{36}$/.test(parsed.ResolvedHpGuid) ? parsed.ResolvedHpGuid : null;
    }
    const applied = [];
    const baseline = {
      previousSchemeGuid: safeStr(parsed.BeforeGuid),
      previousAcMinCpu: Number.isFinite(Number(parsed.BeforeAcMin)) && Number(parsed.BeforeAcMin) >= 0 ? Number(parsed.BeforeAcMin) : null,
      usedModernStandby: Boolean(parsed.UsedFallback)
    };
    if (parsed.PlanApplied) applied.push(`Power: ${safeStr(parsed.PowerScheme) || planKind}`);
    if (parsed.PriApplied) {
      baseline.priorityBaseline = parsed.PriorityBaseline || { prioritySeparation: 2, gpuPriority: 8, priority: 2, schedulingCategory: 'Medium', sfioPriority: 'Normal' };
      applied.push('Priority: High Foreground + MMCSS');
    }
    const errText = safeStr(parsed.Errors);
    return {
      success: Boolean(parsed.PlanApplied && parsed.PriApplied && !errText),
      applied,
      baseline,
      error: errText
    };
  });
}

/**
 * Single-round-trip combined power plan + scheduler priority revert for non-Ultra profiles.
 */
async function revertProfileSystemTuning(baseline = {}, options = {}) {
  const hasPlan = Boolean(baseline && baseline.previousSchemeGuid && /^[0-9a-fA-F-]{36}$/.test(baseline.previousSchemeGuid));
  const hasPri = Boolean(baseline && baseline.priorityBaseline && typeof baseline.priorityBaseline === 'object');
  if (!hasPlan && !hasPri) return { success: true, error: '' };
  if (hasPlan && !hasPri) {
    const res = await applyPowerPlanByKind(baseline.previousSchemeGuid, {
      ...options,
      restoreAcMinCpu: baseline.previousAcMinCpu,
      restoreCpuFloors: Boolean(baseline.usedModernStandby)
    });
    return { success: Boolean(res?.success !== false), error: res?.error || '' };
  }
  if (!hasPlan && hasPri) {
    const res = await applyGamingSchedulerPriority('restore', { ...options, baseline: baseline.priorityBaseline });
    return { success: Boolean(res?.success !== false), error: res?.error || '' };
  }

  return runGamingTransitionSerialized(async () => {
    const runPs = typeof options.runPowerShellFn === 'function' ? options.runPowerShellFn : runPowerShell;
    const prevGuid = escapePsSingle(baseline.previousSchemeGuid);
    const restoreAcMin = toFiniteIntInRange(baseline.previousAcMinCpu, 0, 100, -1);
    const b = baseline.priorityBaseline;
    const targetPriSep = toFiniteIntInRange(b.prioritySeparation, 0, 63, 2);
    const targetGpuPri = toFiniteIntInRange(b.gpuPriority, 0, 31, 8);
    const targetCpuPri = toFiniteIntInRange(b.priority, 1, 8, 2);
    const targetSched = escapePsSingle(String(b.schedulingCategory || 'Medium').trim() || 'Medium');
    const targetSfio = escapePsSingle(String(b.sfioPriority || 'Normal').trim() || 'Normal');
    const targetGm = (typeof b.autoGameModeEnabled === 'number' && (b.autoGameModeEnabled === 0 || b.autoGameModeEnabled === 1))
      ? b.autoGameModeEnabled
      : null;

    const script = `
      $errors = @()
      $beforeOut = (powercfg /getactivescheme 2>&1 | Out-String).Trim()
      $beforeGuid = if ($beforeOut -match '([0-9a-fA-F-]{36})') { $Matches[1] } else { '' }
      $prevGuid = '${prevGuid}'
      if ($beforeGuid -ine $prevGuid) {
        powercfg /setactive $prevGuid 2>&1 | Out-Null
        if ($LASTEXITCODE -ne 0) {
          powercfg /setactive 381b4222-f694-41f0-9685-ff5bb260df2e 2>&1 | Out-Null
        }
      }
      if (${baseline.usedModernStandby ? '$true' : '$false'} -and ${restoreAcMin} -ge 0 -and ${restoreAcMin} -le 100) {
        powercfg /setacvalueindex SCHEME_CURRENT SUB_PROCESSOR PROCTHROTTLEMIN ${restoreAcMin} 2>&1 | Out-Null
        if (${restoreAcMin} -lt 100) {
          powercfg /setacvalueindex SCHEME_CURRENT SUB_PROCESSOR CPMINCORES 5 2>&1 | Out-Null
        }
        powercfg /setactive SCHEME_CURRENT 2>&1 | Out-Null
      }
      $priPath = 'HKLM:\\SYSTEM\\CurrentControlSet\\Control\\PriorityControl'
      $gamesPath = 'HKLM:\\SOFTWARE\\Microsoft\\Windows NT\\CurrentVersion\\Multimedia\\SystemProfile\\Tasks\\Games'
      try {
        if (Test-Path $priPath) {
          Set-ItemProperty -Path $priPath -Name 'Win32PrioritySeparation' -Value ${targetPriSep} -Type DWord -Force -ErrorAction Stop
        }
      } catch {
        $errors += ('PriorityControl restore failed: ' + $_.Exception.Message)
      }
      try {
        if (Test-Path $gamesPath) {
          Set-ItemProperty -Path $gamesPath -Name 'GPU Priority' -Value ${targetGpuPri} -Type DWord -Force -ErrorAction Stop
          Set-ItemProperty -Path $gamesPath -Name 'Priority' -Value ${targetCpuPri} -Type DWord -Force -ErrorAction Stop
          Set-ItemProperty -Path $gamesPath -Name 'Scheduling Category' -Value '${targetSched}' -Type String -Force -ErrorAction Stop
          Set-ItemProperty -Path $gamesPath -Name 'SFIO Priority' -Value '${targetSfio}' -Type String -Force -ErrorAction Stop
        }
      } catch {
        $errors += ('MMCSS Games restore failed: ' + $_.Exception.Message)
      }
      ${targetGm !== null ? `
      try {
        if (Test-Path 'HKCU:\\Software\\Microsoft\\GameBar') {
          Set-ItemProperty -Path 'HKCU:\\Software\\Microsoft\\GameBar' -Name 'AutoGameModeEnabled' -Value ${targetGm} -Type DWord -Force -ErrorAction SilentlyContinue
        }
      } catch {}
      ` : ''}
      [PSCustomObject]@{
        Success = [bool]($errors.Count -eq 0)
        Errors = ($errors -join '; ')
      } | ConvertTo-Json -Compress
    `;
    const res = await runPs(script);
    gamingCache.invalidate();
    const parsed = parseLastJsonPayload(res?.stdout || '', null);
    if (!parsed) {
      return { success: false, error: res?.stderr || 'Combined profile revert did not return status.' };
    }
    return { success: Boolean(parsed.Success), error: safeStr(parsed.Errors) };
  });
}

/**
 * Pure parser for Windows Diagnostics-Performance Operational Event IDs 100-110.
 */
function parseBootDiagnosticsEvents(rawEvents) {
  const list = Array.isArray(rawEvents) ? rawEvents : (rawEvents && typeof rawEvents === 'object' ? [rawEvents] : []);
  let totalBootMs = null;
  const entries = [];
  for (const ev of list) {
    if (!ev || typeof ev !== 'object') continue;
    const eventId = Number(ev.Id ?? ev.eventId);
    if (!Number.isInteger(eventId) || eventId < 100 || eventId > 110) continue;
    const timeCreated = ev.TimeCreated ? String(ev.TimeCreated) : null;
    if (eventId === 100) {
      const bt = Number(ev.BootTime ?? ev.bootDurationMs ?? ev.BootDurationMs);
      if (Number.isFinite(bt) && bt >= 0 && totalBootMs === null) {
        totalBootMs = Math.round(bt);
      }
      continue;
    }
    const appName = safeStr(ev.FriendlyName || ev.Name || ev.appName || '', '').trim();
    const appPath = safeStr(ev.Path || ev.FilePath || ev.appPath || '', '').trim();
    const impactRaw = Number(ev.DegradationTime ?? ev.TotalTime ?? ev.bootImpactMs ?? ev.TimeTakenMs);
    const bootImpactMs = Number.isFinite(impactRaw) && impactRaw >= 0 ? Math.round(impactRaw) : 0;
    if (!appName && !appPath) continue;
    entries.push({
      eventId,
      timeCreated,
      appName: appName || path.basename(appPath),
      appPath: appPath || null,
      bootImpactMs
    });
  }
  entries.sort((a, b) => b.bootImpactMs - a.bootImpactMs);
  return { totalBootMs, entries };
}

/**
 * Strictly read-only query of Windows Diagnostics-Performance Event IDs 100-110
 * to surface real boot impact milliseconds per startup app.
 */
async function getBootStartupImpact(opts = {}) {
  const platform = opts.platform || process.platform;
  if (platform !== 'win32') {
    return { available: false, reason: 'Windows Event Log is only available on Windows.', totalBootMs: null, entries: [] };
  }
  const timeoutMs = Number.isInteger(opts.timeoutMs) && opts.timeoutMs > 0 ? Math.min(opts.timeoutMs, 10000) : 4500;
  const maxEvents = Number.isInteger(opts.maxEvents) && opts.maxEvents > 0 ? Math.min(opts.maxEvents, 50) : 25;
  const psScript = `
    $ErrorActionPreference = 'Stop'
    try {
      $events = Get-WinEvent -FilterHashtable @{
        LogName = 'Microsoft-Windows-Diagnostics-Performance/Operational'
        Id = 100..110
      } -MaxEvents ${maxEvents} -ErrorAction Stop
      $out = foreach ($e in $events) {
        try {
          [xml]$x = $e.ToXml()
          $map = @{
            Id = [int]$e.Id
            TimeCreated = if ($e.TimeCreated) { $e.TimeCreated.ToUniversalTime().ToString('o') } else { $null }
          }
          foreach ($d in $x.Event.EventData.Data) {
            if ($d.Name) { $map[$d.Name] = [string]$d.'#text' }
          }
          [PSCustomObject]$map
        } catch {}
      }
      @($out) | ConvertTo-Json -Compress -Depth 4
    } catch {
      [PSCustomObject]@{ __error = $_.Exception.Message } | ConvertTo-Json -Compress
    }
  `;

  try {
    const execFn = typeof opts.execFn === 'function' ? opts.execFn : runPowerShell;
    const raw = await execFn(psScript, timeoutMs);
    const parsed = typeof raw === 'string' ? parseLastJsonPayload(raw) : raw;
    if (!parsed) {
      return { available: false, reason: 'No boot diagnostics events returned.', totalBootMs: null, entries: [] };
    }
    if (parsed.__error) {
      const msg = String(parsed.__error);
      const isDenied = /access|denied|unauthorized|privilege/i.test(msg);
      return {
        available: false,
        reason: isDenied ? 'Administrator privileges required to read boot diagnostics log.' : msg,
        totalBootMs: null,
        entries: []
      };
    }
    const { totalBootMs, entries } = parseBootDiagnosticsEvents(parsed);
    return {
      available: true,
      reason: null,
      totalBootMs,
      entries
    };
  } catch (err) {
    return {
      available: false,
      reason: err?.message || 'Unable to query boot diagnostics events.',
      totalBootMs: null,
      entries: []
    };
  }
}

function extractActionsFromPsScript(psScript) {
  const src = String(psScript || '');
  const actions = [];
  const seen = new Set();
  const pushUnique = (item) => {
    const key = JSON.stringify(item);
    if (!seen.has(key)) {
      seen.add(key);
      actions.push(item);
    }
  };

  // Set-ItemProperty -Path "..." -Name "..." -Value ... [-Type ...]
  const setRegRe = /Set-ItemProperty\s+-Path\s+["']([^"']+)["']\s+-Name\s+["']([^"']+)["']\s+-Value\s+([^\s\r\n]+)(?:\s+-Type\s+([A-Za-z0-9]+))?/gi;
  let m;
  while ((m = setRegRe.exec(src)) !== null) {
    pushUnique({
      kind: 'set_registry',
      path: m[1],
      name: m[2],
      value: m[3].replace(/^["']|["']$/g, ''),
      valueType: m[4] || null
    });
  }

  // Remove-ItemProperty -Path "..." -Name "..."
  const remRegRe = /Remove-ItemProperty\s+-Path\s+["']([^"']+)["']\s+-Name\s+["']([^"']+)["']/gi;
  while ((m = remRegRe.exec(src)) !== null) {
    pushUnique({ kind: 'remove_registry', path: m[1], name: m[2] });
  }

  // Set-Service -Name "..." -StartupType ...
  const setSvcRe = /Set-Service\s+-Name\s+["']([^"']+)["']\s+-StartupType\s+([A-Za-z]+)/gi;
  while ((m = setSvcRe.exec(src)) !== null) {
    pushUnique({ kind: 'set_service', service: m[1], startupType: m[2] });
  }

  // Stop-Service -Name "..."
  const stopSvcRe = /Stop-Service\s+-Name\s+["']([^"']+)["']/gi;
  while ((m = stopSvcRe.exec(src)) !== null) {
    pushUnique({ kind: 'stop_service', service: m[1] });
  }

  // Start-Service -Name "..."
  const startSvcRe = /Start-Service\s+-Name\s+["']([^"']+)["']/gi;
  while ((m = startSvcRe.exec(src)) !== null) {
    pushUnique({ kind: 'start_service', service: m[1] });
  }

  // fsutil behavior set ...
  const fsutilRe = /fsutil\s+behavior\s+set\s+([A-Za-z0-9_]+)\s+([A-Za-z0-9_]+)/gi;
  while ((m = fsutilRe.exec(src)) !== null) {
    pushUnique({ kind: 'command', command: `fsutil behavior set ${m[1]} ${m[2]}` });
  }

  // powercfg /setactive ...
  const powerRe = /powercfg(?:\.exe)?\s+\/setactive\s+([^\r\n]+)/gi;
  while ((m = powerRe.exec(src)) !== null) {
    pushUnique({ kind: 'command', command: `powercfg /setactive ${m[1].trim()}` });
  }

  return actions;
}

/**
 * Strictly read-only dry-run preview of Debloater changes for the given tweak IDs
 * (or all definitions if `ids` is omitted/empty). Executes zero commands and mutates nothing.
 */
function previewDebloaterChanges(ids = null) {
  const requested = Array.isArray(ids) && ids.length > 0
    ? ids.map(id => String(id || '').trim()).filter(Boolean)
    : null;
  const requestedSet = requested ? new Set(requested) : null;
  const matched = requestedSet
    ? DEBLOATER_DEFINITIONS.filter(d => requestedSet.has(d.id))
    : DEBLOATER_DEFINITIONS;
  const unknownIds = requestedSet
    ? requested.filter(id => !DEBLOATER_DEFINITIONS.some(d => d.id === id))
    : [];

  return {
    dryRun: true,
    count: matched.length,
    unknownIds,
    items: matched.map(def => ({
      id: def.id,
      name: def.name,
      category: def.category,
      safe: Boolean(def.safe),
      reclaimImpact: def.reclaimImpact || '',
      applyActions: extractActionsFromPsScript(def.apply),
      revertActions: extractActionsFromPsScript(def.revert)
    }))
  };
}

module.exports = {
  buildSafeMemoryTrimPs,
  parseStartupApprovedBytes,
  resolveStartupApprovedTarget,
  classifyStartupBootImpact,
  classifyStartupProtection,
  parseStartupCommand,
  buildDelayedTaskName,
  getStartupPrograms,
  parseBootDiagnosticsEvents,
  getBootStartupImpact,
  setStartupProgramEnabled,
  scheduleDelayedStartupLaunch,
  delayNonCriticalStartupApps,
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
  previewDebloaterChanges,
  applyPowerPlanByKind,
  applyGamingSchedulerPriority,
  applyProfileSystemTuning,
  revertProfileSystemTuning,
  getGamingUltraSessionMarker,
  getGamingUltraModeStatus,
  setGamingUltraMode
};
