const { runPowerShell, createTtlCache, safeStr, escapePsSingle } = require('./system-info');
const telemetryService = require('./telemetry-service');
const {
  PS_PROTECTED_PROCESS_PATTERN,
  PS_PROTECTED_PATH_PATTERN,
  isProtectedProcessName,
  isProtectedPath,
  isProtectedService
} = require('./anticheat-guard');
const fs = require('fs');
const os = require('os');
const path = require('path');

const startupCache = createTtlCache(20000);
const servicesCache = createTtlCache(20000);
const debloatCache = createTtlCache(30000);
const gamingCache = createTtlCache(15000);

/**
 * Lists startup applications configured in Windows Registry and Startup Folders.
 */
async function getStartupPrograms() {
  return await startupCache.getOrLoad(async () => {
    const script = `
    $results = @()

    # HKCU Run
    $hkcu = Get-ItemProperty -Path "HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Run" -ErrorAction SilentlyContinue
    if ($hkcu) {
      $hkcu.PSObject.Properties | Where-Object { $_.Name -notmatch "^PS.*" } | ForEach-Object {
        $results += [PSCustomObject]@{
          Name = $_.Name
          Command = $_.Value
          Location = "HKCU (Current User)"
          Path = "HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Run"
          Enabled = $true
        }
      }
    }

    # HKLM Run
    $hklm = Get-ItemProperty -Path "HKLM:\\Software\\Microsoft\\Windows\\CurrentVersion\\Run" -ErrorAction SilentlyContinue
    if ($hklm) {
      $hklm.PSObject.Properties | Where-Object { $_.Name -notmatch "^PS.*" } | ForEach-Object {
        $results += [PSCustomObject]@{
          Name = $_.Name
          Command = $_.Value
          Location = "HKLM (All Users)"
          Path = "HKLM:\\Software\\Microsoft\\Windows\\CurrentVersion\\Run"
          Enabled = $true
        }
      }
    }

    # Startup Folder
    $startupDir = [Environment]::GetFolderPath('Startup')
    if (Test-Path $startupDir) {
      Get-ChildItem -Path $startupDir -Filter *.lnk -ErrorAction SilentlyContinue | ForEach-Object {
        $results += [PSCustomObject]@{
          Name = $_.BaseName
          Command = $_.FullName
          Location = "Startup Folder"
          Path = $_.FullName
          Enabled = $true
        }
      }
    }

    $results | ConvertTo-Json -Compress
  `;

    const res = await runPowerShell(script);
    if (!res.stdout) return [];
    try {
      const data = JSON.parse(res.stdout);
      if (!data) return [];
      const arr = (Array.isArray(data) ? data : [data]).filter(item => item && typeof item === 'object');
      return arr.map(item => ({
        Name: safeStr(item.Name, 'Startup Item'),
        Command: safeStr(item.Command),
        Location: safeStr(item.Location, 'Registry'),
        Path: safeStr(item.Path),
        Enabled: Boolean(item.Enabled)
      }));
    } catch {
      return [];
    }
  });
}

function isAllowedStartupTarget(locationPath) {
  if (!locationPath || typeof locationPath !== 'string') return false;
  const trimmed = locationPath.trim();
  if (/^(HKCU|HKLM):\\Software\\Microsoft\\Windows\\CurrentVersion\\Run$/i.test(trimmed)) {
    return true;
  }
  const low = path.resolve(trimmed).toLowerCase();
  const startupDirs = [
    process.env.APPDATA ? path.join(process.env.APPDATA, 'Microsoft', 'Windows', 'Start Menu', 'Programs', 'Startup') : '',
    process.env.ProgramData ? path.join(process.env.ProgramData, 'Microsoft', 'Windows', 'Start Menu', 'Programs', 'Startup') : ''
  ].filter(Boolean).map(d => path.resolve(d).toLowerCase() + '\\');
  return startupDirs.some(dir => low.startsWith(dir) && low.length > dir.length);
}

/**
 * Removes or toggles a startup program safely with single-quoted literals.
 */
async function removeStartupProgram(name, locationPath) {
  if (!name || typeof name !== 'string' || !locationPath || typeof locationPath !== 'string') {
    return { success: false, error: 'Missing startup entry name or path.' };
  }
  if (isProtectedProcessName(name) || isProtectedPath(name) || (!/^(HKCU|HKLM):/i.test(locationPath.trim()) && isProtectedPath(locationPath))) {
    return { success: false, error: 'Refused: Protected OS core, security, anti-cheat, or game launcher startup item cannot be removed.' };
  }
  if (!isAllowedStartupTarget(locationPath)) {
    return { success: false, error: 'Protected path: only Registry Run keys or Startup folder items can be removed.' };
  }
  const safePath = escapePsSingle(locationPath.trim());
  const safeName = escapePsSingle(name);
  let script = '';
  if (/^(HKCU|HKLM):/i.test(locationPath.trim())) {
    script = `Remove-ItemProperty -LiteralPath '${safePath}' -Name '${safeName}' -ErrorAction Stop; "REMOVED"`;
  } else {
    script = `Remove-Item -LiteralPath '${safePath}' -Force -ErrorAction Stop; "REMOVED"`;
  }

  const res = await runPowerShell(script);
  startupCache.invalidate();
  return {
    success: res.stdout.includes('REMOVED'),
    error: res.stderr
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
async function getServicesStatus() {
  return await servicesCache.getOrLoad(async () => {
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

    const res = await runPowerShell(script);
    let liveData = [];
    if (res.stdout) {
      try {
        const parsed = JSON.parse(res.stdout);
        liveData = Array.isArray(parsed) ? parsed : [parsed];
      } catch {}
    }

    return OPTIMIZABLE_SERVICES.map(meta => {
      const live = liveData.find(l => l.Name.toLowerCase() === meta.name.toLowerCase());
      return {
        ...meta,
        status: live ? live.Status : 'Not Installed',
        startType: live ? live.StartType : 'Unknown',
        isOptimized: live ? (live.StartType === 'Disabled' || live.Status === 'Stopped') : true
      };
    });
  });
}

/**
 * Sets service startup mode and stops/starts it safely (validates service name & startup type).
 */
async function setServiceMode(serviceName, startupType = 'Disabled') {
  const allowedModes = new Set(['Disabled', 'Manual', 'Automatic']);
  const safeMode = allowedModes.has(startupType) ? startupType : null;
  if (!safeMode || !serviceName || !/^[a-zA-Z0-9_.\- ]{1,128}$/.test(serviceName)) {
    return { success: false, error: 'Invalid service name or startup mode.' };
  }
  if (isProtectedService(serviceName)) {
    return { success: false, error: 'Refused: Protected OS core, security, anti-cheat, or game launcher service cannot be modified.' };
  }
  const safeSvc = escapePsSingle(serviceName);
  const script = `
    $svcName = '${safeSvc}'
    $mode = '${safeMode}'
    $svc = Get-Service -Name $svcName -ErrorAction SilentlyContinue
    if ($svc) {
      Set-Service -Name $svcName -StartupType $mode -ErrorAction Stop
      if ($mode -eq 'Disabled') {
        Stop-Service -Name $svcName -Force -ErrorAction SilentlyContinue
      } elseif ($mode -eq 'Automatic') {
        Start-Service -Name $svcName -ErrorAction SilentlyContinue
      }
      "SUCCESS"
    } else {
      "NOT_FOUND"
    }
  `;

  const res = await runPowerShell(script);
  servicesCache.invalidate();
  return {
    success: res.stdout.includes('SUCCESS'),
    error: res.stderr || (res.stdout.includes('NOT_FOUND') ? 'Service not found' : null)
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
    description: 'Disables hibernation to immediately delete C:\\hiberfil.sys and reclaim 16 GB to 64 GB of SSD space.',
    reclaimImpact: 'Reclaims 16 – 64 GB SSD',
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
      Set-ItemProperty -Path "HKLM:\\SYSTEM\\CurrentControlSet\\Control\\FileSystem" -Name "NtfsDisable8dot3NameCreation" -Value 1 -Type DWord -Force -ErrorAction Stop
      Set-ItemProperty -Path "HKLM:\\SYSTEM\\CurrentControlSet\\Control\\FileSystem" -Name "NtfsDisableLastAccessUpdate" -Value 1 -Type DWord -Force -ErrorAction Stop
      "OK"
    `,
    revert: `
      Set-ItemProperty -Path "HKLM:\\SYSTEM\\CurrentControlSet\\Control\\FileSystem" -Name "NtfsDisable8dot3NameCreation" -Value 0 -Type DWord -Force -ErrorAction Stop
      Set-ItemProperty -Path "HKLM:\\SYSTEM\\CurrentControlSet\\Control\\FileSystem" -Name "NtfsDisableLastAccessUpdate" -Value 0 -Type DWord -Force -ErrorAction Stop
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
async function getDebloaterTweaks() {
  return await debloatCache.getOrLoad(async () => {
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
    const res = await runPowerShell(script);

    let states = {};
    if (res.stdout) {
      try {
        const parsed = JSON.parse(res.stdout);
        if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
          states = parsed;
        }
      } catch {}
    }

    return DEBLOATER_DEFINITIONS.map(def => ({
      id: def.id,
      name: def.name,
      category: def.category,
      description: def.description,
      reclaimImpact: def.reclaimImpact,
      safe: def.safe,
      isApplied: Boolean(states[def.id])
    }));
  });
}

/**
 * Applies or reverts a debloater tweak.
 */
async function setDebloaterTweak(tweakId, enable = true) {
  const tweak = DEBLOATER_DEFINITIONS.find(t => t.id === tweakId);
  if (!tweak) {
    return { success: false, error: `Unknown debloater tweak: ${tweakId}` };
  }

  const actionScript = enable ? tweak.apply : tweak.revert;
  const fullScript = `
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
    [PSCustomObject]@{
      AfterState = $after
      Error = $errActionMsg
    } | ConvertTo-Json
  `;
  const res = await runPowerShell(fullScript);
  debloatCache.invalidate();
  gamingCache.invalidate();

  let afterState = null;
  let psError = null;
  if (res.stdout) {
    const jsonMatch = res.stdout.match(/\{[\s\S]*\}/);
    if (jsonMatch) {
      try {
        const parsed = JSON.parse(jsonMatch[0]);
        if (parsed && typeof parsed === 'object') {
          afterState = Boolean(parsed.AfterState);
          psError = parsed.Error || null;
        }
      } catch {}
    }
  }

  const stateMatchesTarget = afterState === null
    ? (res.stdout.includes('OK') && !res.stderr && res.code === 0)
    : (afterState === Boolean(enable));

  return {
    success: stateMatchesTarget,
    tweakId,
    enabled: enable,
    isApplied: afterState !== null ? afterState : Boolean(enable),
    error: stateMatchesTarget
      ? null
      : (psError || res.stderr || `Change did not persist — run SkullNeel's PC Suite as Administrator to ${enable ? 'apply' : 'revert'} "${tweak.name}".`)
  };
}

/**
 * Checks whether Gaming Ultra Mode is currently active.
 */
async function getGamingUltraModeStatus() {
  return await gamingCache.getOrLoad(async () => {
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
    const res = await runPowerShell(script);
    if (!res.stdout) return { active: false };
    try {
      const d = JSON.parse(res.stdout);
      return { active: Boolean(d.Active), powerScheme: String(d.PowerScheme || '') };
    } catch {
      return { active: false };
    }
  });
}

/**
 * Activates or deactivates Gaming Ultra Mode.
 */
async function setGamingUltraMode(enable = true) {
  let script = '';
  if (enable) {
    script = `
      $errors = @()
      if (!(Test-Path "HKCU:\\Software\\SkullNeelsPCSuite")) {
        New-Item -Path "HKCU:\\Software\\SkullNeelsPCSuite" -Force | Out-Null
      }

      # Save prior active power scheme and WSearch state for clean restore
      $curScheme = (powercfg /getactivescheme | Out-String)
      if ($curScheme -match '([0-9a-fA-F-]{36})' -and $Matches[1] -ne 'e9a42b02-d5df-448d-aa00-03f14749eb61') {
        Set-ItemProperty -Path "HKCU:\\Software\\SkullNeelsPCSuite" -Name "PrevPowerSchemeGuid" -Value $Matches[1] -Force -ErrorAction SilentlyContinue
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
      } | ConvertTo-Json
    `;
  } else {
    script = `
      $errors = @()
      $marker = Get-ItemProperty -Path "HKCU:\\Software\\SkullNeelsPCSuite" -ErrorAction SilentlyContinue
      if ($marker -and $marker.GamingUltraFallback -eq 1) {
        powercfg /setacvalueindex SCHEME_CURRENT SUB_PROCESSOR PROCTHROTTLEMIN 5 2>&1 | Out-Null
        powercfg /setacvalueindex SCHEME_CURRENT SUB_PROCESSOR CPMINCORES 5 2>&1 | Out-Null
      }
      $prevGuid = if ($marker -and $marker.PrevPowerSchemeGuid -match '^[0-9a-fA-F-]{36}$') { $marker.PrevPowerSchemeGuid } else { '381b4222-f694-41f0-9685-ff5bb260df2e' }
      powercfg /setactive $prevGuid 2>&1 | Out-Null
      if ($LASTEXITCODE -ne 0) {
        powercfg /setactive 381b4222-f694-41f0-9685-ff5bb260df2e 2>&1 | Out-Null
      }
      if (Test-Path "HKCU:\\Software\\SkullNeelsPCSuite") {
        Set-ItemProperty -Path "HKCU:\\Software\\SkullNeelsPCSuite" -Name "GamingUltraFallback" -Value 0 -Type DWord -Force -ErrorAction SilentlyContinue
      }

      try {
        Set-ItemProperty -Path "HKLM:\\SOFTWARE\\Microsoft\\Windows NT\\CurrentVersion\\Multimedia\\SystemProfile" -Name "NetworkThrottlingIndex" -Value 10 -Type DWord -Force -ErrorAction Stop
        Set-ItemProperty -Path "HKLM:\\SOFTWARE\\Microsoft\\Windows NT\\CurrentVersion\\Multimedia\\SystemProfile" -Name "SystemResponsiveness" -Value 20 -Type DWord -Force -ErrorAction Stop
      } catch {
        $errors += ("Administrator permission required for HKLM restore: " + $_.Exception.Message)
      }

      if (-not $marker -or $marker.PrevWSearchRunning -eq 1) {
        Start-Service -Name "WSearch" -ErrorAction SilentlyContinue
      }
      [PSCustomObject]@{
        Status = if ($errors.Count -eq 0) { "RESTORED" } else { "FAILED" }
        Errors = ($errors -join "; ")
      } | ConvertTo-Json
    `;
  }

  const res = await runPowerShell(script);
  // Note: Do NOT auto-flush working sets on Gaming Ultra activation — forced EmptyWorkingSet causes in-game page-fault stutter!
  gamingCache.invalidate();
  debloatCache.invalidate();
  servicesCache.invalidate();

  let psErrors = '';
  if (res.stdout) {
    const match = res.stdout.match(/\{[\s\S]*\}/);
    if (match) {
      try {
        const parsed = JSON.parse(match[0]);
        psErrors = String(parsed.Errors || '');
      } catch {}
    }
  }

  const after = await getGamingUltraModeStatus();
  const success = after.active === Boolean(enable) && !psErrors;

  return {
    success,
    active: after.active,
    powerScheme: after.powerScheme || '',
    error: success ? null : (psErrors || res.stderr || "Change could not be applied — run SkullNeel's PC Suite as Administrator.")
  };
}

module.exports = {
  buildSafeMemoryTrimPs,
  getStartupPrograms,
  removeStartupProgram,
  getServicesStatus,
  setServiceMode,
  flushRamWorkingSet,
  getDriveSpace,
  getDebloaterTweaks,
  setDebloaterTweak,
  getGamingUltraModeStatus,
  setGamingUltraMode
};
