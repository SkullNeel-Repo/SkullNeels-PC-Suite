/**
 * Browser Preview IPC Shim for SkullNeel's PC Suite
 *
 * Activates ONLY when running in a standard web browser where Electron's
 * preload bridge (`window.electronAPI`) is absent. Inside the native Electron
 * Windows desktop app, `installWebElectronShim()` is a complete no-op.
 */

const APP_VERSION = '2.0.0';

function formatBytesHuman(bytes) {
  const b = Math.max(0, Number(bytes) || 0);
  if (b >= 1024 ** 3) return `${(b / (1024 ** 3)).toFixed(2)} GB`;
  if (b >= 1024 ** 2) return `${(b / (1024 ** 2)).toFixed(1)} MB`;
  if (b >= 1024) return `${(b / 1024).toFixed(1)} KB`;
  return `${Math.round(b)} B`;
}

function createEmitter() {
  const listeners = new Set();
  return {
    on(cb) {
      if (typeof cb === 'function') listeners.add(cb);
      return () => listeners.delete(cb);
    },
    emit(payload) {
      for (const cb of listeners) {
        try {
          cb(payload);
        } catch {}
      }
    }
  };
}

const CLEANER_TARGETS = {
  general: [
    { id: 'user_temp', name: 'User Temporary Files', description: 'Temporary scratch files in %TEMP%', defaultSelected: true, mockBytes: 418 * 1024 * 1024, mockFiles: 642 },
    { id: 'windows_temp', name: 'Windows System Temp', description: 'Stale setup & service files in C:\\Windows\\Temp', defaultSelected: true, mockBytes: 286 * 1024 * 1024, mockFiles: 184 },
    { id: 'thumbnails', name: 'Thumbnail Cache', description: 'Explorer image/video thumbnail cache databases', defaultSelected: true, mockBytes: 94 * 1024 * 1024, mockFiles: 19 },
    { id: 'windows_logs', name: 'Windows Log Files', description: 'Diagnostic CBS and setup logs', defaultSelected: true, mockBytes: 152 * 1024 * 1024, mockFiles: 47 },
    { id: 'crash_dumps', name: 'Crash Dumps & Error Reports', description: 'Local WER reports and minidump archives', defaultSelected: true, mockBytes: 215 * 1024 * 1024, mockFiles: 12 },
    { id: 'recycle_bin', name: 'Recycle Bin', description: 'Permanently empty deleted items in Recycle Bin', defaultSelected: false, mockBytes: 612 * 1024 * 1024, mockFiles: 88 },
    { id: 'recent_items', name: 'Recent Documents & JumpLists', description: 'Shortcut links in Quick Access and Jump Lists', defaultSelected: false, mockBytes: 6 * 1024 * 1024, mockFiles: 134 }
  ],
  system: [
    { id: 'windows_update_cache', name: 'Windows Update Download Cache', description: 'Redundant SoftwareDistribution download staging files', defaultSelected: true, mockBytes: 1180 * 1024 * 1024, mockFiles: 96 },
    { id: 'delivery_optimization', name: 'Delivery Optimization Cache', description: 'Peer-to-peer Windows Update cache fragments', defaultSelected: true, mockBytes: 540 * 1024 * 1024, mockFiles: 41 },
    { id: 'directx_shader_cache', name: 'DirectX Shader Cache', description: 'Compiled D3D pipeline cache (regenerates on launch)', defaultSelected: false, mockBytes: 390 * 1024 * 1024, mockFiles: 128 },
    { id: 'defender_scan_history', name: 'Windows Security Scan History', description: 'Older scan log history entries', defaultSelected: false, mockBytes: 28 * 1024 * 1024, mockFiles: 35 },
    { id: 'dism_component_cleanup', name: 'WinSxS Superseded Components (DISM)', description: 'Runs DISM StartComponentCleanup to reclaim superseded updates', defaultSelected: false, mockBytes: 1450 * 1024 * 1024, mockFiles: 420 }
  ],
  browser: [
    { id: 'chrome_cache', name: 'Google Chrome — Disk & GPU Cache', browser: 'Chrome', processName: 'chrome.exe', description: 'Cached web assets, code cache, and shader cache', defaultSelected: true, mockBytes: 684 * 1024 * 1024, mockFiles: 1420 },
    { id: 'edge_cache', name: 'Microsoft Edge — Disk & GPU Cache', browser: 'Edge', processName: 'msedge.exe', description: 'Cached web assets and code cache', defaultSelected: true, mockBytes: 312 * 1024 * 1024, mockFiles: 810 },
    { id: 'firefox_cache', name: 'Mozilla Firefox — Cache2', browser: 'Firefox', processName: 'firefox.exe', description: 'Offline web cache entries', defaultSelected: true, mockBytes: 196 * 1024 * 1024, mockFiles: 515 },
    { id: 'chrome_cookies', name: 'Google Chrome — Session & Cookies', browser: 'Chrome', processName: 'chrome.exe', description: 'Signs out active browser sessions when cleaned', defaultSelected: false, mockBytes: 14 * 1024 * 1024, mockFiles: 8 }
  ]
};

const DNS_PRESETS = {
  cloudflare: {
    id: 'cloudflare',
    name: 'Cloudflare 1.1.1.1',
    description: 'Fastest global privacy-first resolver with native DoH',
    ipv4: ['1.1.1.1', '1.0.0.1'],
    ipv6: ['2606:4700:4700::1111', '2606:4700:4700::1001'],
    dohTemplate: 'https://cloudflare-dns.com/dns-query'
  },
  quad9: {
    id: 'quad9',
    name: 'Quad9 Security',
    description: 'Malware & phishing threat-blocking DNS with DNSSEC',
    ipv4: ['9.9.9.9', '149.112.112.112'],
    ipv6: ['2620:fe::fe', '2620:fe::9'],
    dohTemplate: 'https://dns.quad9.net/dns-query'
  },
  google: {
    id: 'google',
    name: 'Google Public DNS',
    description: 'High-availability Anycast global DNS with DoH',
    ipv4: ['8.8.8.8', '8.8.4.4'],
    ipv6: ['2001:4860:4860::8888', '2001:4860:4860::8844'],
    dohTemplate: 'https://dns.google/dns-query'
  },
  adguard: {
    id: 'adguard',
    name: 'AdGuard DNS',
    description: 'Blocks ads, telemetry trackers, and malicious domains',
    ipv4: ['94.140.14.14', '94.140.15.15'],
    ipv6: ['2a10:50c0::ad1:ff', '2a10:50c0::ad2:ff'],
    dohTemplate: 'https://dns.adguard-dns.com/dns-query'
  }
};

const BENCHMARK_DNS_LIST = [
  { id: 'cloudflare', name: 'Cloudflare', host: '1.1.1.1', ipv4: ['1.1.1.1', '1.0.0.1'], ipv6: ['2606:4700:4700::1111', '2606:4700:4700::1001'] },
  { id: 'google', name: 'Google Public DNS', host: '8.8.8.8', ipv4: ['8.8.8.8', '8.8.4.4'], ipv6: ['2001:4860:4860::8888', '2001:4860:4860::8844'] },
  { id: 'quad9', name: 'Quad9 Security', host: '9.9.9.9', ipv4: ['9.9.9.9', '149.112.112.112'], ipv6: ['2620:fe::fe', '2620:fe::9'] },
  { id: 'adguard', name: 'AdGuard DNS', host: '94.140.14.14', ipv4: ['94.140.14.14', '94.140.15.15'], ipv6: ['2a10:50c0::ad1:ff', '2a10:50c0::ad2:ff'] }
];

export function createWebElectronAPI() {
  const hwEmitter = createEmitter();
  const bwEmitter = createEmitter();
  const appBwEmitter = createEmitter();
  const guardEmitter = createEmitter();
  const speedtestEmitter = createEmitter();
  const uninstallEmitter = createEmitter();
  const wingetEmitter = createEmitter();
  const navEmitter = createEmitter();
  const trayActionEmitter = createEmitter();
  const traySettingsEmitter = createEmitter();
  const overlayEmitter = createEmitter();
  const sleepEmitter = createEmitter();
  const updaterAvailEmitter = createEmitter();
  const updaterProgEmitter = createEmitter();
  const openUpdateEmitter = createEmitter();
  const postUpdateEmitter = createEmitter();
  const schedulerRunEmitter = createEmitter();

  let appTheme = 'forged-carbon';
  let overlayEnabled = false;
  let speedtestAborted = false;
  let cleanAborted = false;
  let wingetAborted = false;
  let appBwWatchActive = false;

  let traySettings = {
    closeToTray: true,
    runAtStartup: false,
    startMinimized: false,
    showTraySpeedWidget: true,
    showStatsOverlay: false,
    hudFontSize: 'medium',
    statsHudCorner: 'top-right',
    statsHudLayout: 'horizontal',
    netHudCorner: 'bottom-left',
    hudOpacity: 1.0,
    hudToggleHotkey: 'Alt+Shift+O',
    statsHudMetrics: {
      fps: true,
      fps1Low: true,
      fps01Low: false,
      frameTimeMs: true,
      cpuUsage: true,
      cpuTemp: true,
      gpuUsage: true,
      gpuTemp: true,
      ram: true,
      gameProfile: true,
      sparkline: true,
      microBars: true
    },
    netHudMetrics: {
      download: true,
      upload: true,
      sessionTotal: true,
      sparkline: true,
      autoDimIdle: true,
      ping: false
    },
    enablePerAppBandwidth: false,
    visualMode: 'full_3d',
    hibernateWindowInTray: false,
    autoCheckUpdatesWeekly: true
  };

  let sysStats = {
    hostname: 'SKULLNEEL-RIG',
    platform: 'Windows 11 Pro 24H2 (Web Preview)',
    osRelease: '10.0.26100',
    arch: 'x64',
    cpuModel: 'AMD Ryzen 7 7800X3D 8-Core Processor',
    cpuCores: 16,
    totalMemGB: 32.0,
    usedMemGB: 14.2,
    freeMemGB: 17.8,
    memUsagePercent: 44,
    uptimeHours: '14.6'
  };

  let hwStats = {
    cpuUsage: 18,
    cpuTemp: 51,
    gpuUsage: 12,
    gpuTemp: 44,
    fps: 144,
    fps1Low: 129,
    fps01Low: 118,
    avgFrameTimeMs: 6.9,
    cpuTempAdvisory: '',
    fpsAdvisory: ''
  };

  const rigProfile = {
    detectedAt: new Date().toISOString(),
    chassis: { formFactor: 'Desktop', isLaptop: false },
    power: { hasBattery: false, onBattery: false, estimatedChargeRemaining: null },
    cpu: { name: 'AMD Ryzen 7 7800X3D 8-Core Processor', vendor: 'AMD', cores: 8, logicalProcessors: 16, architecture: 'x64' },
    gpus: [
      { name: 'NVIDIA GeForce RTX 4080 SUPER', vendor: 'NVIDIA', isDiscrete: true, isIntegrated: false, driverVersion: '566.36', vramGB: 16 }
    ],
    ram: { totalGB: 32, memoryType: 'DDR5', speedMHz: 6000, moduleCount: 2 },
    storage: [
      { friendlyName: 'Samsung SSD 990 PRO 2TB', mediaType: 'NVMe', sizeGB: 2000 },
      { friendlyName: 'WD_BLACK SN850X 2TB', mediaType: 'NVMe', sizeGB: 2000 }
    ],
    motherboard: { vendor: 'ASUS', product: 'ROG STRIX B650E-F GAMING WIFI', biosVersion: '3042' },
    bios: { version: '3042', releaseDate: '2026-09-14', vendor: 'American Megatrends Inc.' },
    os: { caption: 'Microsoft Windows 11 Pro', version: '24H2', buildNumber: '26100' }
  };

  const drives = [
    { root: 'C:\\', label: 'System NVMe', totalBytes: 2000e9, usedBytes: 860e9, freeBytes: 1140e9, usedPercent: 43, totalFormatted: '1.86 TB', freeFormatted: '1.06 TB', usedFormatted: '800.9 GB', mediaType: 'NVMe' },
    { root: 'D:\\', label: 'Games NVMe', totalBytes: 2000e9, usedBytes: 1240e9, freeBytes: 760e9, usedPercent: 62, totalFormatted: '1.86 TB', freeFormatted: '707.8 GB', usedFormatted: '1.15 TB', mediaType: 'NVMe' }
  ];

  const adapters = [
    { Name: 'Ethernet', InterfaceDescription: 'Intel(R) Ethernet Controller (3) I225-V', Status: 'Up', LinkSpeed: '2.5 Gbps', MacAddress: 'D4-5D-64-XX-XX-XX', IPAddress: '192.168.1.42' },
    { Name: 'Wi-Fi', InterfaceDescription: 'Intel(R) Wi-Fi 6E AX210 160MHz', Status: 'Disconnected', LinkSpeed: '0 bps', MacAddress: 'A8-7E-EA-XX-XX-XX', IPAddress: '' }
  ];

  const dnsByAdapter = {
    Ethernet: { adapter: 'Ethernet', ipv4: ['1.1.1.1', '1.0.0.1'], ipv6: ['2606:4700:4700::1111'], dohEnabled: true, mode: 'Static + DoH' },
    'Wi-Fi': { adapter: 'Wi-Fi', ipv4: [], ipv6: [], dohEnabled: false, mode: 'DHCP Automatic' }
  };

  let customDnsProfiles = [
    {
      id: 'nextdns-demo',
      name: 'NextDNS Zero-Tracker',
      provider: 'NextDNS',
      profileId: 'a1b2c3',
      ipv4: ['45.90.28.0', '45.90.30.0'],
      ipv6: ['2a07:a8c0::', '2a07:a8c1::'],
      dohTemplate: 'https://dns.nextdns.io/a1b2c3',
      linkedIpUrl: ''
    }
  ];

  let gamingStatus = {
    active: false,
    powerPlan: 'Balanced',
    powerScheme: 'Balanced'
  };

  let debloaterTweaks = [
    { id: 'disable_telemetry', name: 'Disable Windows Diagnostic Telemetry', category: 'Privacy', description: 'Sets AllowTelemetry to Security/Basic and reduces DiagTrack overhead.', reclaimImpact: 'Lowers background CPU & network pings', isApplied: true },
    { id: 'disable_advertising_id', name: 'Disable Advertising ID & Tailored Tips', category: 'Privacy', description: 'Turns off cross-app ad tracking ID and Start suggestions.', reclaimImpact: 'Zero Start menu promo background traffic', isApplied: true },
    { id: 'disable_bing_search', name: 'Disable Start Menu Web / Bing Search', category: 'Performance', description: 'Keeps Windows Start search strictly local and instant.', reclaimImpact: 'Instant Start search & reduced SearchHost RAM', isApplied: false },
    { id: 'disable_game_dvr', name: 'Disable Background Game DVR Capture', category: 'Gaming', description: 'Prevents silent background frame recording during matches.', reclaimImpact: 'Improves 1% low frame pacing', isApplied: false },
    { id: 'disable_ntfs_last_access', name: 'Disable NTFS Last-Access Timestamp Writes', category: 'Storage', description: 'Stops extra metadata writes on every file read.', reclaimImpact: 'Reduces NVMe/SSD write amplification', isApplied: true },
    { id: 'disable_hibernation', name: 'Disable Hibernation (hiberfil.sys)', category: 'Storage', description: 'Removes hiberfil.sys on desktops that never hibernate.', reclaimImpact: 'Reclaims ~12.8 GB on C:', isApplied: false }
  ];

  let startupPrograms = [
    { Name: 'Discord', name: 'Discord', Command: 'C:\\Users\\Public\\AppData\\Local\\Discord\\Update.exe --processStart Discord.exe', command: 'C:\\Users\\Public\\AppData\\Local\\Discord\\Update.exe --processStart Discord.exe', Location: 'HKCU (Current User)', location: 'HKCU\\Run', Path: 'HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Run', Enabled: true, BootImpact: 'High', BootImpactReason: 'Heavy launcher, cloud sync, or multi-process desktop suite', DelayedSeconds: 0, impact: 'High' },
    { Name: 'Spotify', name: 'Spotify', Command: 'C:\\Users\\Public\\AppData\\Roaming\\Spotify\\Spotify.exe --autostart', command: 'C:\\Users\\Public\\AppData\\Roaming\\Spotify\\Spotify.exe --autostart', Location: 'HKCU (Current User)', location: 'HKCU\\Run', Path: 'HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Run', Enabled: true, BootImpact: 'High', BootImpactReason: 'Heavy launcher, cloud sync, or multi-process desktop suite', DelayedSeconds: 0, impact: 'High' },
    { Name: 'OneDrive', name: 'OneDrive', Command: 'C:\\Program Files\\Microsoft OneDrive\\OneDrive.exe /background', command: 'C:\\Program Files\\Microsoft OneDrive\\OneDrive.exe /background', Location: 'HKCU (Current User)', location: 'HKCU\\Run', Path: 'HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Run', Enabled: false, BootImpact: 'None', BootImpactReason: 'Disabled via StartupApproved', DelayedSeconds: 0, impact: 'None' },
    { Name: 'Steam Client Bootstrapper', name: 'Steam Client Bootstrapper', Command: 'C:\\Program Files (x86)\\Steam\\steam.exe -silent', command: 'C:\\Program Files (x86)\\Steam\\steam.exe -silent', Location: 'HKCU (Current User)', location: 'HKCU\\Run', Path: 'HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Run', Enabled: true, BootImpact: 'High', BootImpactReason: 'Heavy launcher, cloud sync, or multi-process desktop suite', DelayedSeconds: 0, impact: 'High' },
    { Name: 'Realtek Audio Console', name: 'Realtek Audio Console', Command: 'C:\\Program Files\\Realtek\\Audio\\HDA\\RtkNGUI64.exe -s', command: 'C:\\Program Files\\Realtek\\Audio\\HDA\\RtkNGUI64.exe -s', Location: 'HKLM (All Users)', location: 'HKLM\\Run', Path: 'HKLM:\\Software\\Microsoft\\Windows\\CurrentVersion\\Run', Enabled: true, BootImpact: 'Medium', BootImpactReason: 'Background agent, updater, or machine-wide startup entry', DelayedSeconds: 0, impact: 'Medium' }
  ];

  let services = [
    { name: 'DiagTrack', displayName: 'Connected User Experiences and Telemetry', status: 'Stopped', startType: 'Disabled', isOptimized: true, recommendation: 'Safe to disable on gaming desktops.' },
    { name: 'SysMain', displayName: 'SysMain (Superfetch)', status: 'Running', startType: 'Automatic', isOptimized: false, recommendation: 'Optional on NVMe systems; keep enabled on HDDs.' },
    { name: 'Spooler', displayName: 'Print Spooler', status: 'Running', startType: 'Automatic', isOptimized: false, recommendation: 'Disable only if no printer is used.' },
    { name: 'MapsBroker', displayName: 'Downloaded Maps Manager', status: 'Stopped', startType: 'Manual', isOptimized: true, recommendation: 'Safe to keep Manual/Disabled.' }
  ];

  let activeConnections = [
    { pid: 4120, processName: 'chrome.exe', localAddress: '192.168.1.42', localPort: 54120, remoteAddress: '142.250.190.46', remotePort: 443, state: 'ESTABLISHED', memoryMB: 412, processPath: 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe', isLoopback: false },
    { pid: 6288, processName: 'Discord.exe', localAddress: '192.168.1.42', localPort: 54188, remoteAddress: '162.159.135.233', remotePort: 443, state: 'ESTABLISHED', memoryMB: 286, processPath: 'C:\\Users\\Public\\AppData\\Local\\Discord\\app-1.0.9175\\Discord.exe', isLoopback: false },
    { pid: 8012, processName: 'steamwebhelper.exe', localAddress: '192.168.1.42', localPort: 54205, remoteAddress: '155.133.248.34', remotePort: 443, state: 'ESTABLISHED', memoryMB: 194, processPath: 'C:\\Program Files (x86)\\Steam\\bin\\cef\\steamwebhelper.exe', isLoopback: false },
    { pid: 2944, processName: 'svchost.exe', localAddress: '127.0.0.1', localPort: 5050, remoteAddress: '127.0.0.1', remotePort: 5051, state: 'ESTABLISHED', memoryMB: 38, processPath: 'C:\\Windows\\System32\\svchost.exe', isLoopback: true }
  ];

  let securityPolicy = {
    blocked: [],
    trustedFalsePositives: []
  };

  let restorePoints = [
    { sequenceNumber: 42, description: "SkullNeel's PC Suite — Pre-Optimization Checkpoint", creationTime: new Date(Date.now() - 86400000 * 2).toLocaleString(), type: 'MODIFY_SETTINGS' },
    { sequenceNumber: 41, description: 'Windows Update Automatic Checkpoint', creationTime: new Date(Date.now() - 86400000 * 6).toLocaleString(), type: 'APPLICATION_INSTALL' }
  ];

  let actionHistory = [
    { id: 'act-1', timestamp: new Date(Date.now() - 3600000 * 5).toISOString(), title: 'Quick Clean Cache Sweep', category: 'Cleaner', details: 'Reclaimed 612.4 MB across %TEMP% and Thumbnail Cache', status: 'completed' },
    { id: 'act-2', timestamp: new Date(Date.now() - 3600000 * 18).toISOString(), title: 'Applied Cloudflare 1.1.1.1 DoH', category: 'DNS', details: 'Configured Ethernet IPv4/IPv6 + native Windows 11 DoH', status: 'completed' }
  ];

  let ledgerEntries = [
    {
      id: 'dns:Ethernet',
      category: 'dns',
      label: 'Ethernet DNS (Cloudflare 1.1.1.1)',
      reverted: false,
      reversible: true,
      updatedAt: new Date(Date.now() - 3600000 * 18).toISOString(),
      originalState: { mode: 'DHCP Automatic', ipv4: [], ipv6: [] },
      currentState: { mode: 'Static + DoH', ipv4: ['1.1.1.1', '1.0.0.1'] }
    },
    {
      id: 'debloat:disable_telemetry',
      category: 'debloater',
      label: 'Disable Windows Diagnostic Telemetry',
      reverted: false,
      reversible: true,
      updatedAt: new Date(Date.now() - 3600000 * 24).toISOString(),
      originalState: { AllowTelemetry: 3 },
      currentState: { AllowTelemetry: 0 }
    },
    {
      id: 'service:DiagTrack',
      category: 'service',
      label: 'Service: DiagTrack',
      reverted: false,
      reversible: true,
      updatedAt: new Date(Date.now() - 3600000 * 24).toISOString(),
      originalState: { startType: 'Automatic' },
      currentState: { startType: 'Disabled' }
    }
  ];

  let speedtestHistory = [
    {
      id: 'st-1',
      timestamp: new Date(Date.now() - 3600000 * 4).toISOString(),
      provider: 'Cloudflare Edge',
      server: 'Cloudflare Anycast',
      pingMs: 11.4,
      jitterMs: 1.8,
      downloadBps: 112500000,
      uploadBps: 48200000
    }
  ];

  let installedApps = [
    { name: 'Google Chrome', publisher: 'Google LLC', version: '132.0.6834.110', sizeMB: 618, sourceType: 'exe', windowsInstaller: false, scope: 'HKLM', registryPath: 'HKLM\\Chrome', uninstallString: 'chrome_setup.exe --uninstall' },
    { name: 'Visual Studio Code', publisher: 'Microsoft Corporation', version: '1.96.4', sizeMB: 412, sourceType: 'exe', windowsInstaller: false, scope: 'HKCU', registryPath: 'HKCU\\VSCode', uninstallString: 'unins000.exe' },
    { name: '7-Zip 24.09 (x64)', publisher: 'Igor Pavlov', version: '24.09', sizeMB: 6, sourceType: 'msi', windowsInstaller: true, scope: 'HKLM', registryPath: 'HKLM\\7Zip', uninstallString: 'msiexec /x {7ZIP}' },
    { name: 'Discord', publisher: 'Discord Inc.', version: '1.0.9175', sizeMB: 345, sourceType: 'exe', windowsInstaller: false, scope: 'HKCU', registryPath: 'HKCU\\Discord', uninstallString: 'Update.exe --uninstall' },
    { name: 'Windows Terminal', publisher: 'Microsoft Corporation', version: '1.21.3231.0', sizeMB: 48, sourceType: 'appx', windowsInstaller: false, scope: 'Store', packageFullName: 'Microsoft.WindowsTerminal_1.21' }
  ];

  let outdatedApps = [
    { id: '7zip.7zip', name: '7-Zip', version: '24.08', available: '24.09', source: 'winget', category: 'utilities_apps', tier: 'safe_recommended', isRunning: false, protected: false, pinned: false },
    { id: 'Mozilla.Firefox', name: 'Mozilla Firefox', version: '133.0.3', available: '134.0.1', source: 'winget', category: 'utilities_apps', tier: 'safe_recommended', isRunning: false, protected: false, pinned: false },
    { id: 'Git.Git', name: 'Git', version: '2.47.0', available: '2.47.1.2', source: 'winget', category: 'dev_runtimes', tier: 'safe_recommended', isRunning: false, protected: false, pinned: false },
    { id: 'NVIDIA.PhysX', name: 'NVIDIA PhysX System Software', version: '9.23.1019', available: '9.24.0102', source: 'winget', category: 'drivers_hardware', tier: 'caution', vendorMatch: 'NVIDIA', driverVendor: 'NVIDIA', interactiveRecommended: true, isRunning: false, protected: false, pinned: false }
  ];

  let largeFiles = [
    { path: 'C:\\Users\\Public\\Videos\\Captures\\Apex_Ranked_4K.mp4', name: 'Apex_Ranked_4K.mp4', sizeBytes: 4.82 * 1024 ** 3, sizeMB: 4935, modified: new Date(Date.now() - 86400000 * 3).toISOString() },
    { path: 'C:\\Users\\Public\\Downloads\\Win11_24H2_English_x64.iso', name: 'Win11_24H2_English_x64.iso', sizeBytes: 5.41 * 1024 ** 3, sizeMB: 5540, modified: new Date(Date.now() - 86400000 * 11).toISOString() },
    { path: 'C:\\Users\\Public\\Downloads\\UnrealEngine_SamplePack.zip', name: 'UnrealEngine_SamplePack.zip', sizeBytes: 1.94 * 1024 ** 3, sizeMB: 1986, modified: new Date(Date.now() - 86400000 * 21).toISOString() }
  ];

  let duplicateGroups = [
    {
      hash: 'e3b0c44298fc1c149afbf4c8996fb924',
      sizeBytes: 184 * 1024 * 1024,
      files: [
        { path: 'C:\\Users\\Public\\Downloads\\GPU_Driver_566.36.exe', sizeBytes: 184 * 1024 * 1024 },
        { path: 'C:\\Users\\Public\\Desktop\\Backup\\GPU_Driver_566.36.exe', sizeBytes: 184 * 1024 * 1024 }
      ]
    }
  ];

  let emptyAndBroken = [
    { path: 'C:\\Users\\Public\\Desktop\\OldGameLauncher.lnk', type: 'broken_shortcut', reason: 'Target executable no longer exists' },
    { path: 'C:\\Users\\Public\\Downloads\\TempExtract_01', type: 'empty_dir', reason: 'Empty directory' }
  ];

  const wifiProfiles = [
    { ssid: 'SkullNet_6E', auth: 'WPA3-Personal', cipher: 'CCMP', signal: '96%', isCurrent: true, _key: 'SN-Preview-Demo-6E!' },
    { ssid: 'StudioFiber_5G', auth: 'WPA2-Personal', cipher: 'CCMP', signal: '82%', isCurrent: false, _key: 'FiberDemo-5G-Key' }
  ];

  const initialHistory = [
    {
      startedAt: new Date(Date.now() - 1000 * 60 * 60 * 18 - 1420).toISOString(),
      ranAt: new Date(Date.now() - 1000 * 60 * 60 * 18).toISOString(),
      durationMs: 1420,
      freedBytes: 148 * 1024 * 1024,
      tempSweptItems: 194,
      tempErrors: 2,
      trimmedProcs: 11,
      skippedTrim: false,
      skipReason: 'none',
      status: 'completed'
    },
    {
      startedAt: new Date(Date.now() - 1000 * 60 * 60 * 24 * 7 - 890).toISOString(),
      ranAt: new Date(Date.now() - 1000 * 60 * 60 * 24 * 7).toISOString(),
      durationMs: 890,
      freedBytes: 62 * 1024 * 1024,
      tempSweptItems: 81,
      tempErrors: 0,
      trimmedProcs: 0,
      skippedTrim: true,
      skipReason: 'fullscreen_app',
      status: 'completed_trim_skipped'
    },
    {
      startedAt: new Date(Date.now() - 1000 * 60 * 60 * 24 * 14 - 1680).toISOString(),
      ranAt: new Date(Date.now() - 1000 * 60 * 60 * 24 * 14).toISOString(),
      durationMs: 1680,
      freedBytes: 214 * 1024 * 1024,
      tempSweptItems: 263,
      tempErrors: 1,
      trimmedProcs: 14,
      skippedTrim: false,
      skipReason: 'none',
      status: 'completed'
    }
  ];

  let scheduledTask = {
    exists: true,
    enabled: true,
    taskName: 'SkullNeelMaintenance',
    frequency: 'weekly',
    time: '03:00',
    runLevel: 'Limited',
    lastRunTime: initialHistory[0].ranAt,
    nextRunTime: new Date(Date.now() + 1000 * 60 * 60 * 24 * 6).toISOString(),
    lastTaskResult: 0,
    lastSummary: { ...initialHistory[0] },
    history: initialHistory.map((h) => ({ ...h })),
    savedConfig: { enabled: true, frequency: 'weekly', time: '03:00' },
    restoredAfterUpdate: false
  };

  let sessionBytes = 1.42 * 1024 ** 3;
  let telemetryTimer = null;

  function startTelemetryTicker() {
    if (telemetryTimer || typeof setInterval !== 'function') return;
    telemetryTimer = setInterval(() => {
      if (typeof document !== 'undefined' && document.hidden) return;
      const t = Date.now() / 1000;
      hwStats = {
        ...hwStats,
        cpuUsage: Math.max(4, Math.min(95, Math.round(18 + Math.sin(t * 0.7) * 6))),
        cpuTemp: Math.max(38, Math.min(82, Math.round(51 + Math.sin(t * 0.3) * 3))),
        gpuUsage: Math.max(2, Math.min(95, Math.round(12 + Math.cos(t * 0.6) * 5))),
        gpuTemp: Math.max(34, Math.min(78, Math.round(44 + Math.cos(t * 0.25) * 2)))
      };
      hwEmitter.emit(hwStats);

      const downBps = Math.round((1.8 + Math.abs(Math.sin(t * 0.8)) * 3.4) * 1024 * 1024);
      const upBps = Math.round((0.35 + Math.abs(Math.cos(t * 0.9)) * 0.9) * 1024 * 1024);
      sessionBytes += downBps + upBps;
      bwEmitter.emit({
        downBytesPerSec: downBps,
        upBytesPerSec: upBps,
        downMBps: Number((downBps / 1e6).toFixed(2)),
        upMBps: Number((upBps / 1e6).toFixed(2)),
        downFormattedText: `${formatBytesHuman(downBps)}/s`,
        upFormattedText: `${formatBytesHuman(upBps)}/s`,
        sessionTotalText: formatBytesHuman(sessionBytes),
        adapterLabel: 'Ethernet'
      });

      if (appBwWatchActive) {
        appBwEmitter.emit({
          active: true,
          etwStatus: 0,
          apps: [
            { pid: 4120, processName: 'chrome.exe', downBytesPerSec: Math.round(downBps * 0.62), upBytesPerSec: Math.round(upBps * 0.45), totalBytes: 842 * 1024 * 1024 },
            { pid: 6288, processName: 'Discord.exe', downBytesPerSec: Math.round(downBps * 0.24), upBytesPerSec: Math.round(upBps * 0.38), totalBytes: 215 * 1024 * 1024 },
            { pid: 8012, processName: 'steamwebhelper.exe', downBytesPerSec: Math.round(downBps * 0.14), upBytesPerSec: Math.round(upBps * 0.17), totalBytes: 129 * 1024 * 1024 }
          ]
        });
      }
    }, 2000);
    if (typeof telemetryTimer.unref === 'function') telemetryTimer.unref();
  }

  function buildLedgerPayload() {
    const activeCount = ledgerEntries.filter((e) => !e.reverted).length;
    const reversibleActiveCount = ledgerEntries.filter((e) => !e.reverted && e.reversible).length;
    const revertedCount = ledgerEntries.filter((e) => e.reverted).length;
    return {
      entries: ledgerEntries.map((e) => ({ ...e })),
      totalCount: ledgerEntries.length,
      activeCount,
      reversibleActiveCount,
      revertedCount,
      recoveredFromBackup: false
    };
  }

  function upsertLedger(entry) {
    const idx = ledgerEntries.findIndex((e) => e.id === entry.id);
    if (idx >= 0) {
      ledgerEntries[idx] = { ...ledgerEntries[idx], ...entry, updatedAt: new Date().toISOString() };
    } else {
      ledgerEntries = [{ ...entry, updatedAt: new Date().toISOString() }, ...ledgerEntries];
    }
  }

  if (typeof window !== 'undefined') {
    startTelemetryTicker();
  }

  return {
    __isWebPreviewShim: true,

    // System & Overlay / Theme
    getAppVersion: async () => `v${APP_VERSION}`,
    checkIsAdmin: async () => true,
    restartAsAdmin: async () => ({ success: true, preview: true }),
    enableStandaloneTelemetry: async () => ({ success: true, driverFree: true, addedToPerfLogUsers: true, requiresRelogon: false }),
    getSystemStats: async () => ({ ...sysStats }),
    getRigProfile: async () => JSON.parse(JSON.stringify(rigProfile)),
    getSafetyMetadata: async () => null,
    getHardwareStats: async () => ({ ...hwStats }),
    onHardwareStats: (cb) => hwEmitter.on(cb),
    toggleStatsOverlay: async (enabled) => {
      overlayEnabled = typeof enabled === 'boolean' ? enabled : !overlayEnabled;
      traySettings = { ...traySettings, showStatsOverlay: overlayEnabled };
      overlayEmitter.emit(overlayEnabled);
      traySettingsEmitter.emit({ ...traySettings });
      return overlayEnabled;
    },
    getOverlayState: async () => overlayEnabled,
    onOverlayStateChanged: (cb) => overlayEmitter.on(cb),
    getAppTheme: async () => {
      try {
        if (typeof localStorage !== 'undefined') {
          const saved = localStorage.getItem('skullneel_theme');
          if (saved && saved.trim()) appTheme = saved.trim();
        }
      } catch {}
      return appTheme;
    },
    setAppTheme: async (themeId) => {
      if (typeof themeId === 'string' && themeId.trim()) {
        appTheme = themeId.trim();
        try {
          if (typeof localStorage !== 'undefined') {
            localStorage.setItem('skullneel_theme', appTheme);
          }
        } catch {}
      }
      return appTheme;
    },

    // Cleaner
    getTargets: async (category) => (CLEANER_TARGETS[category] || []).map((t) => ({ ...t })),
    analyzeTarget: async (target) => {
      const catList = Object.values(CLEANER_TARGETS).flat();
      const match = catList.find((t) => t.id === target?.id) || target;
      const bytes = match?.mockBytes ?? 64 * 1024 * 1024;
      const files = match?.mockFiles ?? 42;
      return {
        success: true,
        id: match?.id,
        bytes,
        sizeBytes: bytes,
        formattedSize: formatBytesHuman(bytes),
        fileCount: files,
        filesCount: files,
        skippedLocked: 0
      };
    },
    cleanTarget: async (target) => {
      if (cleanAborted) return { success: false, aborted: true, error: 'Aborted by user' };
      const catList = Object.values(CLEANER_TARGETS).flat();
      const match = catList.find((t) => t.id === target?.id) || target;
      const bytes = match?.mockBytes ?? 48 * 1024 * 1024;
      const files = match?.mockFiles ?? 35;
      if (match) {
        match.mockBytes = 0;
        match.mockFiles = 0;
      }
      return {
        success: true,
        id: match?.id,
        freedBytes: bytes,
        bytesFreed: bytes,
        formattedFreed: formatBytesHuman(bytes),
        filesDeleted: files,
        deletedCount: files,
        skippedLocked: 0
      };
    },
    abortActiveClean: async () => {
      cleanAborted = true;
      setTimeout(() => { cleanAborted = false; }, 300);
      return { success: true };
    },
    isProcessRunning: async () => false,
    getConflictingApps: async () => [],
    closeConflictingApps: async () => ({ success: true, closed: [] }),
    quickCleanCache: async () => {
      const freedBytes = 512 * 1024 * 1024;
      actionHistory = [
        { id: `act-${Date.now()}`, timestamp: new Date().toISOString(), title: 'Quick Clean Cache Sweep', category: 'Cleaner', details: `Reclaimed ${formatBytesHuman(freedBytes)}`, status: 'completed' },
        ...actionHistory
      ];
      return {
        success: true,
        freedBytes,
        freedFormatted: formatBytesHuman(freedBytes),
        filesDeleted: 724,
        skippedLocked: 3
      };
    },
    analyzeDismStore: async () => ({
      success: true,
      windowsExplorerReportedSize: '11.42 GB',
      actualSize: '10.88 GB',
      sharedWithWindows: '9.42 GB',
      backupsAndDisabledFeatures: '1.12 GB',
      cacheAndTemporaryData: '348 MB',
      reclaimablePackages: 6,
      cleanupRecommended: true,
      estimatedReclaimableBytes: 1468 * 1024 * 1024,
      dateOfLastCleanup: '2026-11-18'
    }),

    // Network
    flushDns: async () => ({ success: true, output: 'Successfully flushed the DNS Resolver Cache.' }),
    releaseRenewIp: async () => ({ success: true, output: 'Renewed DHCP lease on Ethernet (192.168.1.42).' }),
    resetWinsock: async () => ({ success: true, output: 'Successfully reset the Winsock Catalog.' }),
    resetTcpIp: async () => ({ success: true, output: 'Reset TCP/IP stack parameters cleanly.' }),
    clearArp: async () => ({ success: true, output: 'Cleared local ARP neighbor cache.' }),
    resetFirewall: async () => ({ success: true, output: 'Restored default Windows Defender Firewall rules.' }),
    restartAdapter: async (name) => ({ success: true, output: `Restarted network adapter "${name || 'Ethernet'}".` }),
    getAdapters: async () => adapters.map((a) => ({ ...a })),
    getPublicIp: async () => ({ ip: '203.0.113.42', isp: 'FiberNet Global', city: 'San Francisco', country: 'US' }),
    runPing: async (host) => {
      const map = { '1.1.1.1': 9, '8.8.8.8': 14, '9.9.9.9': 18, '94.140.14.14': 24 };
      const avg = map[host] ?? Math.round(12 + (String(host || '').length % 15));
      return { success: true, host, alive: true, avgMs: avg, minMs: Math.max(4, avg - 2), maxMs: avg + 3, packetLoss: 0 };
    },
    getActiveConnections: async (options = {}) => {
      if (options?.includeListening) {
        return [
          ...activeConnections,
          { pid: 4, processName: 'System', localAddress: '0.0.0.0', localPort: 445, remoteAddress: '0.0.0.0', remotePort: 0, state: 'LISTEN', memoryMB: 12, processPath: 'C:\\Windows\\System32\\ntoskrnl.exe', isLoopback: false }
        ];
      }
      return activeConnections.map((c) => ({ ...c }));
    },
    killProcess: async (pid) => {
      activeConnections = activeConnections.filter((c) => c.pid !== pid);
      return { success: true, pid };
    },
    getSecurityPolicy: async () => ({
      blocked: [...securityPolicy.blocked],
      trustedFalsePositives: [...securityPolicy.trustedFalsePositives]
    }),
    blockProcess: async (target) => {
      const item = { id: `blk-${Date.now()}`, ...target, blockedAt: new Date().toISOString() };
      securityPolicy.blocked.push(item);
      guardEmitter.emit(item);
      return { success: true, item };
    },
    unblockProcess: async (target) => {
      const id = typeof target === 'string' ? target : target?.id || target?.processName;
      securityPolicy.blocked = securityPolicy.blocked.filter((b) => b.id !== id && b.processName !== id);
      return { success: true };
    },
    markFalsePositive: async (target) => {
      const item = { id: `fp-${Date.now()}`, ...target, trustedAt: new Date().toISOString() };
      securityPolicy.trustedFalsePositives.push(item);
      return { success: true, item };
    },
    revokeFalsePositive: async (idOrTarget) => {
      const id = typeof idOrTarget === 'string' ? idOrTarget : idOrTarget?.id;
      securityPolicy.trustedFalsePositives = securityPolicy.trustedFalsePositives.filter((f) => f.id !== id);
      return { success: true };
    },
    getLiveBandwidth: async () => ({
      downBytesPerSec: 2.4 * 1024 * 1024,
      upBytesPerSec: 0.45 * 1024 * 1024,
      downMBps: 2.4,
      upMBps: 0.45,
      downFormattedText: '2.4 MB/s',
      upFormattedText: '460.8 KB/s',
      sessionTotalText: formatBytesHuman(sessionBytes),
      adapterLabel: 'Ethernet'
    }),
    onLiveBandwidth: (cb) => bwEmitter.on(cb),
    setAppBandwidthWatch: async (active) => {
      appBwWatchActive = Boolean(active);
      return { success: true, active: appBwWatchActive };
    },
    getAppBandwidth: async () => ({
      active: appBwWatchActive,
      etwStatus: 0,
      apps: appBwWatchActive
        ? [
            { pid: 4120, processName: 'chrome.exe', downBytesPerSec: 1520000, upBytesPerSec: 185000, totalBytes: 842 * 1024 * 1024 },
            { pid: 6288, processName: 'Discord.exe', downBytesPerSec: 410000, upBytesPerSec: 140000, totalBytes: 215 * 1024 * 1024 }
          ]
        : []
    }),
    onAppBandwidth: (cb) => appBwEmitter.on(cb),
    onNetworkGuardBlocked: (cb) => guardEmitter.on(cb),

    // Speedtest
    getSpeedtestProviders: async () => ({
      primary: { id: 'cloudflare', name: 'Cloudflare Edge', description: 'Global Anycast multi-stream benchmark' },
      librespeedPool: [
        { id: 'librespeed-us-west', name: 'LibreSpeed US-West (San Jose)', url: 'https://sjc.librespeed.org' },
        { id: 'librespeed-eu-central', name: 'LibreSpeed EU-Central (Frankfurt)', url: 'https://fra.librespeed.org' }
      ]
    }),
    runSpeedtest: async () => {
      speedtestAborted = false;
      const emitStep = (payload, delay) => new Promise((resolve) => {
        setTimeout(() => {
          if (!speedtestAborted) speedtestEmitter.emit(payload);
          resolve();
        }, delay);
      });
      await emitStep({ stage: 'connecting', progressPct: 8, message: 'Selecting nearest Cloudflare Anycast node...', meta: { provider: 'Cloudflare Edge', server: 'San Jose, US', ip: '203.0.113.42', isp: 'FiberNet Global' } }, 150);
      await emitStep({ stage: 'ping', progressPct: 22, pingMs: 11.2, jitterMs: 1.6, minPingMs: 9.8, maxPingMs: 13.4, message: 'Measuring unloaded latency & jitter...' }, 250);
      const dlSamples = [68e6, 94e6, 110e6, 116e6, 114e6];
      for (let i = 0; i < dlSamples.length; i++) {
        if (speedtestAborted) return { success: false, aborted: true };
        await emitStep({ stage: 'download', progressPct: 30 + i * 8, liveBps: dlSamples[i], downloadBps: dlSamples[i], downloadPingMs: 16.4, message: 'Running multi-stream download benchmark...' }, 180);
      }
      const ulSamples = [32e6, 44e6, 51e6, 49e6];
      for (let i = 0; i < ulSamples.length; i++) {
        if (speedtestAborted) return { success: false, aborted: true };
        await emitStep({ stage: 'upload', progressPct: 72 + i * 6, liveBps: ulSamples[i], uploadBps: ulSamples[i], uploadPingMs: 19.2, message: 'Running multi-stream upload benchmark...' }, 180);
      }
      const result = {
        success: true,
        id: `st-${Date.now()}`,
        timestamp: new Date().toISOString(),
        provider: 'Cloudflare Edge',
        server: 'San Jose, US',
        pingMs: 11.2,
        jitterMs: 1.6,
        minPingMs: 9.8,
        maxPingMs: 13.4,
        downloadPingMs: 16.4,
        uploadPingMs: 19.2,
        bufferbloat: {
          grade: 'A',
          unloadedMs: 11.2,
          downloadDeltaMs: 5.2,
          uploadDeltaMs: 8.0,
          worstDeltaMs: 8.0,
          summary: 'Low latency increase under load — strong real-time responsiveness.'
        },
        downloadBps: 114000000,
        uploadBps: 49500000
      };
      speedtestHistory = [result, ...speedtestHistory].slice(0, 20);
      speedtestEmitter.emit({ stage: 'done', progressPct: 100, downloadBps: result.downloadBps, uploadBps: result.uploadBps, message: 'Benchmark complete.' });
      return result;
    },
    abortSpeedtest: async () => {
      speedtestAborted = true;
      return { success: true };
    },
    getSpeedtestHistory: async () => speedtestHistory.map((h) => ({ ...h })),
    clearSpeedtestHistory: async () => {
      speedtestHistory = [];
      return { success: true };
    },
    onSpeedtestProgress: (cb) => speedtestEmitter.on(cb),

    // DNS
    getDnsPresets: async () => JSON.parse(JSON.stringify(DNS_PRESETS)),
    getBenchmarkDnsList: async () => BENCHMARK_DNS_LIST.map((b) => ({ ...b })),
    loadCustomProfiles: async () => customDnsProfiles.map((p) => ({ ...p })),
    saveCustomProfiles: async (profiles) => {
      customDnsProfiles = Array.isArray(profiles) ? profiles.map((p) => ({ ...p })) : [];
      return { success: true };
    },
    syncNextDnsLinkedIp: async () => ({ success: true, message: 'Linked IP synchronized (Web Preview).' }),
    setDns: async (adapterName, ipv4 = [], ipv6 = [], options = {}) => {
      const adp = adapterName || 'Ethernet';
      dnsByAdapter[adp] = {
        adapter: adp,
        ipv4: Array.isArray(ipv4) ? [...ipv4] : [],
        ipv6: Array.isArray(ipv6) ? [...ipv6] : [],
        dohEnabled: Boolean(options?.dohTemplate || options?.enableDoh !== false),
        mode: options?.dohTemplate ? 'Static + DoH' : 'Static DNS'
      };
      upsertLedger({
        id: `dns:${adp}`,
        category: 'dns',
        label: `${adp} DNS (${(ipv4 || []).join(', ') || 'Custom'})`,
        reverted: false,
        reversible: true,
        originalState: { mode: 'DHCP Automatic', ipv4: [], ipv6: [] },
        currentState: dnsByAdapter[adp]
      });
      return { success: true, adapter: adp, current: dnsByAdapter[adp] };
    },
    revertToDefaultDns: async (adapterName) => {
      const adp = adapterName || 'Ethernet';
      dnsByAdapter[adp] = { adapter: adp, ipv4: [], ipv6: [], dohEnabled: false, mode: 'DHCP Automatic' };
      const entry = ledgerEntries.find((e) => e.id === `dns:${adp}`);
      if (entry) entry.reverted = true;
      return { success: true, adapter: adp };
    },
    getCurrentDns: async (adapterName) => {
      const adp = adapterName || 'Ethernet';
      return { ...(dnsByAdapter[adp] || { adapter: adp, ipv4: [], ipv6: [], dohEnabled: false, mode: 'DHCP Automatic' }) };
    },
    runDnsLeakTest: async (adapterName) => {
      const cur = dnsByAdapter[adapterName || 'Ethernet'] || dnsByAdapter.Ethernet;
      const isCloudflare = cur.ipv4.includes('1.1.1.1');
      return {
        success: true,
        verdict: cur.dohEnabled ? 'encrypted_clean' : 'standard_clean',
        verdictLabel: cur.dohEnabled ? 'Encrypted DoH Active — Zero Leaks' : 'No ISP DNS Leak Detected',
        allowFallbackToUdp: false,
        testedAt: new Date().toISOString(),
        egressResolvers: [
          { ip: isCloudflare ? '172.71.134.12' : '1.1.1.1', asn: 'AS13335', provider: isCloudflare ? 'Cloudflare' : 'Configured Resolver', country: 'US', matchesConfigured: true }
        ]
      };
    },

    // Restore Points & Config Ledger
    getRestorePoints: async () => ({ enabled: true, error: null, points: restorePoints.map((p) => ({ ...p })) }),
    createRestorePoint: async (desc) => {
      const nextSeq = (restorePoints[0]?.sequenceNumber || 40) + 1;
      const point = {
        sequenceNumber: nextSeq,
        description: desc || "SkullNeel's PC Suite Checkpoint",
        creationTime: new Date().toLocaleString(),
        type: 'MODIFY_SETTINGS'
      };
      restorePoints = [point, ...restorePoints];
      return { success: true, point };
    },
    openSystemRestoreWizard: async () => ({ success: true, message: 'System Restore Wizard is available on Windows desktop.' }),
    getActionHistory: async () => actionHistory.map((a) => ({ ...a })),
    recordActionCheckpoint: async (entry) => {
      const item = { id: `act-${Date.now()}`, timestamp: new Date().toISOString(), ...entry };
      actionHistory = [item, ...actionHistory];
      return { success: true, item };
    },
    getSuiteConfigLedger: async () => buildLedgerPayload(),
    revertLedgerEntry: async (id) => {
      const target = ledgerEntries.find((e) => e.id === id);
      if (!target) return { success: false, error: 'Ledger entry not found.' };
      target.reverted = true;
      return { success: true, id, label: target.label };
    },
    revertAllSuiteChanges: async () => {
      let count = 0;
      for (const entry of ledgerEntries) {
        if (!entry.reverted && entry.reversible) {
          entry.reverted = true;
          count += 1;
        }
      }
      return { success: true, revertedCount: count, failedCount: 0 };
    },

    // Optimizer & Gaming Ultra
    getStartupPrograms: async () => startupPrograms.map((s) => ({ ...s })),
    removeStartupProgram: async (name) => {
      startupPrograms = startupPrograms.filter((s) => (s.Name || s.name) !== name);
      return { success: true, name };
    },
    setStartupProgramEnabled: async (name, location, enabled) => {
      startupPrograms = startupPrograms.map((s) => ((s.Name || s.name) === name ? { ...s, Enabled: Boolean(enabled), BootImpact: enabled ? (s.impact === 'None' ? 'Medium' : s.impact || 'Medium') : 'None' } : s));
      return { success: true, name, enabled: Boolean(enabled) };
    },
    scheduleDelayedStartup: async (name, _location, _command, delaySeconds = 45) => {
      const delay = Math.max(15, Math.min(180, Math.round(Number(delaySeconds) || 45)));
      startupPrograms = startupPrograms.map((s) => ((s.Name || s.name) === name ? { ...s, Enabled: false, DelayedSeconds: delay } : s));
      return { success: true, name, delayedSeconds: delay, message: `${name} will now launch ${delay} seconds after logon.` };
    },
    cancelDelayedStartup: async (name) => {
      startupPrograms = startupPrograms.map((s) => ((s.Name || s.name) === name ? { ...s, Enabled: true, DelayedSeconds: 0 } : s));
      return { success: true, name, delayedSeconds: 0 };
    },
    getOverviewSnapshot: async () => ({
      drives: drives.map((d) => ({ ...d })),
      startups: startupPrograms.map((s) => ({ ...s })),
      gaming: { ...gamingStatus },
      gamingStatus: { ...gamingStatus },
      adapters: adapters.map((a) => ({ ...a })),
      capturedAt: new Date().toISOString()
    }),
    getServicesStatus: async () => services.map((s) => ({ ...s })),
    setServiceMode: async (name, mode) => {
      services = services.map((s) => {
        if (s.name !== name) return s;
        const isDisabled = mode === 'Disabled';
        return { ...s, startType: mode, status: isDisabled ? 'Stopped' : 'Running', isOptimized: isDisabled };
      });
      upsertLedger({
        id: `service:${name}`,
        category: 'service',
        label: `Service: ${name}`,
        reverted: mode !== 'Disabled',
        reversible: true,
        originalState: { startType: 'Automatic' },
        currentState: { startType: mode }
      });
      return { success: true, name, mode };
    },
    flushRamWorkingSet: async () => {
      const freedBytes = 1.6 * 1024 ** 3;
      const nextUsed = Math.max(6.4, Number((sysStats.usedMemGB - 1.6).toFixed(1)));
      const nextFree = Number((sysStats.totalMemGB - nextUsed).toFixed(1));
      sysStats = {
        ...sysStats,
        usedMemGB: nextUsed,
        freeMemGB: nextFree,
        memUsagePercent: Math.round((nextUsed / sysStats.totalMemGB) * 100)
      };
      return {
        success: true,
        freedBytes,
        freedFormatted: formatBytesHuman(freedBytes),
        newFreeGB: nextFree.toFixed(1),
        trimmedProcesses: 38
      };
    },
    getRamTrimGuidance: async () => ({
      recommended: sysStats.memUsagePercent >= 70,
      gameRunning: false,
      summary: 'User-mode working set trim safely releases idle standby pages without touching active foreground games.'
    }),
    getDriveSpace: async () => drives.map((d) => ({ ...d })),
    getDebloaterTweaks: async () => debloaterTweaks.map((t) => ({ ...t })),
    setDebloaterTweak: async (id, enable) => {
      let matched = null;
      debloaterTweaks = debloaterTweaks.map((t) => {
        if (t.id !== id) return t;
        matched = { ...t, isApplied: Boolean(enable) };
        return matched;
      });
      if (matched) {
        upsertLedger({
          id: `debloat:${id}`,
          category: 'debloater',
          label: matched.name,
          reverted: !enable,
          reversible: true,
          originalState: { applied: false },
          currentState: { applied: Boolean(enable) }
        });
      }
      return { success: true, id, isApplied: Boolean(enable) };
    },
    getGamingUltraModeStatus: async () => ({ ...gamingStatus }),
    setGamingUltraMode: async (enable) => {
      gamingStatus = {
        active: Boolean(enable),
        powerPlan: enable ? 'Ultimate Performance' : 'Balanced',
        powerScheme: enable ? 'Ultimate Performance' : 'Balanced'
      };
      return { success: true, ...gamingStatus };
    },

    // Scheduler
    getScheduledTaskStatus: async () => ({
      ...scheduledTask,
      lastSummary: scheduledTask.lastSummary ? { ...scheduledTask.lastSummary } : null,
      history: (scheduledTask.history || []).map((h) => ({ ...h }))
    }),
    createScheduledTask: async (freq, time) => {
      const normalizedFreq = String(freq || 'weekly').toLowerCase();
      const normalizedTime = normalizedFreq === 'onlogon' ? '' : (time || '03:00');
      scheduledTask = {
        ...scheduledTask,
        exists: true,
        enabled: true,
        frequency: normalizedFreq,
        time: normalizedTime,
        nextRunTime: normalizedFreq === 'onlogon'
          ? ''
          : new Date(Date.now() + 1000 * 60 * 60 * 24).toISOString(),
        savedConfig: { enabled: true, frequency: normalizedFreq, time: normalizedTime }
      };
      return { success: true, status: { ...scheduledTask } };
    },
    runScheduledTaskNow: async () => {
      const now = new Date();
      const freedBytes = Math.round((42 + Math.random() * 140) * 1024 * 1024);
      const tempSweptItems = Math.round(48 + Math.random() * 130);
      const trimmedProcs = Math.round(6 + Math.random() * 10);
      const durationMs = Math.round(620 + Math.random() * 880);
      const summary = {
        startedAt: new Date(now.getTime() - durationMs).toISOString(),
        ranAt: now.toISOString(),
        durationMs,
        freedBytes,
        tempSweptItems,
        tempErrors: 0,
        trimmedProcs,
        skippedTrim: false,
        skipReason: 'none',
        status: 'completed'
      };
      scheduledTask = {
        ...scheduledTask,
        lastRunTime: summary.ranAt,
        lastTaskResult: 0,
        lastSummary: summary,
        history: [summary, ...(scheduledTask.history || [])].slice(0, 20)
      };
      const formattedResult = {
        title: 'Scheduled Maintenance Completed',
        body: `Swept ${tempSweptItems} temp items (${formatBytesHuman(freedBytes)} freed) and trimmed ${trimmedProcs} idle processes.`,
        type: 'success',
        statusLabel: 'COMPLETED',
        summary,
        manual: true
      };
      schedulerRunEmitter.emit(formattedResult);
      return {
        success: true,
        status: { ...scheduledTask, history: scheduledTask.history.map((h) => ({ ...h })) },
        lastSummary: summary,
        runUpdated: true,
        formattedResult
      };
    },
    removeScheduledTask: async () => {
      scheduledTask = {
        ...scheduledTask,
        exists: false,
        enabled: false,
        savedConfig: { enabled: false, frequency: scheduledTask.frequency, time: scheduledTask.time }
      };
      return { success: true };
    },
    onScheduledMaintenanceRun: (cb) => schedulerRunEmitter.on(cb),

    // Advanced Tools
    getInstalledApplications: async () => installedApps.map((a) => ({ ...a })),
    getApplicationIcons: async () => ({}),
    uninstallApplication: async (appName) => {
      installedApps = installedApps.filter((a) => a.name !== appName);
      return { success: true };
    },
    inspectApplicationPreUninstall: async (appObj) => ({
      success: true,
      app: appObj,
      runningProcesses: [],
      installLocation: `C:\\Program Files\\${appObj?.name || 'Application'}`,
      estimatedSizeMB: appObj?.sizeMB || 120
    }),
    closeApplicationProcesses: async () => ({ success: true, closed: 0 }),
    runNativeUninstaller: async (appObj) => {
      uninstallEmitter.emit({ stage: 'uninstaller', message: `Ran native uninstaller for ${appObj?.name || 'application'}.` });
      return { success: true, exitCode: 0 };
    },
    skipWaitingNativeUninstaller: async () => ({ success: true }),
    scanApplicationLeftovers: async (appObj) => ({
      success: true,
      files: [{ path: `C:\\Users\\Public\\AppData\\Local\\${appObj?.name || 'App'}\\cache.db`, sizeBytes: 18 * 1024 * 1024, selected: true }],
      registry: [{ path: `HKCU\\Software\\${appObj?.name || 'App'}`, selected: true }]
    }),
    deleteApplicationLeftovers: async (payload) => {
      const name = payload?.app?.name;
      if (name) installedApps = installedApps.filter((a) => a.name !== name);
      return { success: true, deletedFiles: 1, deletedRegistry: 1, freedBytes: 18 * 1024 * 1024 };
    },
    verifyApplicationRemoved: async () => ({ success: true, stillPresent: false }),
    onUninstallProgress: (cb) => uninstallEmitter.on(cb),
    scanEmptyDirsAndBrokenShortcuts: async () => ({ success: true, items: emptyAndBroken.map((i) => ({ ...i })) }),
    cleanEmptyDirsAndBrokenShortcuts: async (paths = []) => {
      const set = new Set(paths);
      const before = emptyAndBroken.length;
      emptyAndBroken = emptyAndBroken.filter((i) => !set.has(i.path));
      return { success: true, removedCount: before - emptyAndBroken.length };
    },
    getLargeFiles: async (minSizeMB = 500) => largeFiles.filter((f) => f.sizeMB >= Number(minSizeMB || 0)).map((f) => ({ ...f })),
    deleteFileSafely: async (filePath, options = {}) => {
      const mode = options?.mode === 'permanent' ? 'permanent' : 'recycle';
      const target = largeFiles.find((f) => f.path === filePath);
      largeFiles = largeFiles.filter((f) => f.path !== filePath);
      duplicateGroups = duplicateGroups
        .map((g) => ({ ...g, files: (g.files || []).filter((f) => f.path !== filePath) }))
        .filter((g) => g.files.length > 1);
      return {
        success: true,
        mode,
        recycled: mode === 'recycle',
        path: filePath,
        filePath,
        freedBytes: target?.sizeBytes || 0,
        freedMB: target?.sizeMB || 0
      };
    },
    deleteFilePermanently: async (filePath) => {
      largeFiles = largeFiles.filter((f) => f.path !== filePath);
      duplicateGroups = duplicateGroups
        .map((g) => ({ ...g, files: (g.files || []).filter((f) => f.path !== filePath) }))
        .filter((g) => g.files.length > 1);
      return { success: true, mode: 'permanent', recycled: false, filePath };
    },
    showItemInFolder: async () => ({ success: true }),
    findDuplicateFiles: async () => duplicateGroups.map((g) => ({ ...g, algorithm: 'sha256', files: g.files.map((f) => ({ ...f })) })),
    abortStorageScan: async () => ({ aborted: true }),
    onStorageScanProgress: () => () => {},
    getWifiProfilesAndKey: async () => ({
      currentSsid: wifiProfiles[0].ssid,
      signalQuality: wifiProfiles[0].signal,
      savedNetworks: wifiProfiles.map(({ _key, ...rest }) => ({ ...rest }))
    }),
    revealWifiKey: async (ssid) => {
      const found = wifiProfiles.find((w) => w.ssid === ssid);
      if (!found) return { success: false, error: 'Wi-Fi profile not found.' };
      return { success: true, ssid, key: found._key };
    },
    checkWingetAvailable: async () => ({ available: true, version: 'v1.9.25200', error: null }),
    scanOutdatedApps: async () => ({
      success: true,
      packages: outdatedApps.map((p) => ({ ...p })),
      lowDiskSpace: false,
      freeDiskGB: 1060
    }),
    getPackageReleaseNotesUrl: async (packageId) => ({
      success: true,
      url: `https://github.com/search?q=${encodeURIComponent(packageId || '')}`
    }),
    openExternalUrl: async () => ({ success: true }),
    updateWingetPackage: async (id) => {
      wingetAborted = false;
      wingetEmitter.emit({ id, stage: 'downloading', message: `Updating ${id}...` });
      await new Promise((r) => setTimeout(r, 250));
      if (wingetAborted) return { success: false, aborted: true };
      outdatedApps = outdatedApps.filter((p) => p.id !== id);
      wingetEmitter.emit({ id, stage: 'done', message: `Updated ${id} cleanly.` });
      return { success: true, id };
    },
    abortWingetUpdate: async () => {
      wingetAborted = true;
      return { success: true };
    },
    onWingetProgress: (cb) => wingetEmitter.on(cb),

    // Window & Tray
    minimizeWindow: () => {},
    maximizeWindow: () => {},
    closeWindow: () => {},
    getTraySettings: async () => ({ ...traySettings }),
    updateTraySettings: async (partial) => {
      if (partial && typeof partial === 'object') {
        traySettings = {
          ...traySettings,
          ...partial,
          ...(partial.statsHudMetrics ? { statsHudMetrics: { ...traySettings.statsHudMetrics, ...partial.statsHudMetrics } } : {}),
          ...(partial.netHudMetrics ? { netHudMetrics: { ...traySettings.netHudMetrics, ...partial.netHudMetrics } } : {})
        };
        if (typeof partial.showStatsOverlay === 'boolean') {
          overlayEnabled = partial.showStatsOverlay;
          overlayEmitter.emit(overlayEnabled);
        }
        traySettingsEmitter.emit({ ...traySettings });
      }
      return { ...traySettings };
    },
    hideToTray: () => {},
    quitApp: () => {},
    onNavigateTab: (cb) => navEmitter.on(cb),
    onTrayActionResult: (cb) => trayActionEmitter.on(cb),
    onTraySettingsChanged: (cb) => traySettingsEmitter.on(cb),
    getVisualSleepState: async () => ({ sleeping: false, reason: null }),
    onVisualSleep: (cb) => sleepEmitter.on(cb),

    // Diagnostics
    buildDiagnosticReport: async (options = {}) => {
      const md = [
        `# SkullNeel's PC Suite v${APP_VERSION} — Sanitized Rig Diagnostics`,
        `- **CPU**: ${rigProfile.cpu.name} (${rigProfile.cpu.cores}C/${rigProfile.cpu.logicalProcessors}T)`,
        `- **GPU**: ${rigProfile.gpus[0].name} (Driver ${rigProfile.gpus[0].driverVersion})`,
        `- **RAM**: ${rigProfile.ram.totalGB} GB ${rigProfile.ram.memoryType} @ ${rigProfile.ram.speedMHz} MHz`,
        `- **OS**: ${rigProfile.os.caption} ${rigProfile.os.version}`,
        `- **Public IP**: ${options?.includePublicIp ? '203.0.113.42' : '[REDACTED]'}`
      ].join('\n');
      if (options?.copyToClipboard && typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
        try {
          await navigator.clipboard.writeText(md);
        } catch {}
      }
      return { success: true, content: md, format: options?.format || 'markdown' };
    },
    exportDiagnosticReport: async (options = {}) => ({
      success: true,
      format: options?.format || 'markdown',
      filePath: 'SkullNeel-Rig-Diagnostics.md'
    }),

    // Updater
    checkForUpdates: async () => ({
      updateAvailable: false,
      currentVersion: APP_VERSION,
      release: null,
      checkedAt: new Date().toISOString()
    }),
    getUpdaterStatus: async () => ({
      currentVersion: APP_VERSION,
      checking: false,
      downloading: false,
      downloadProgress: null,
      availableUpdate: null,
      downloadedFilePath: '',
      verifiedSha256: '',
      lastCheckedAt: new Date().toISOString(),
      error: ''
    }),
    downloadUpdate: async () => ({ success: false, error: 'Already running latest stable release.' }),
    launchVerifiedInstaller: async (_filePath, _options) => ({ success: false, error: 'Desktop installer launch is available on Windows.' }),
    oneClickUpdate: async () => ({ success: false, error: 'Already running latest stable release.' }),
    getPostUpdateChangelog: async () => ({ shouldShow: false, currentVersion: APP_VERSION }),
    dismissPostUpdateChangelog: async () => ({ success: true }),
    onUpdaterAvailable: (cb) => updaterAvailEmitter.on(cb),
    onUpdaterProgress: (cb) => updaterProgEmitter.on(cb),
    onOpenUpdateModal: (cb) => openUpdateEmitter.on(cb),
    onPostUpdateAvailable: (cb) => postUpdateEmitter.on(cb),

    // Phase 4: Hardware Health, Disk Visualizer, Crash Doctor, Game Profiles, Frame Analytics, Route Diagnostics, Health Wizard, Profile Backup, Extensions, NextDNS Auto-Refresh
    getDiskSmartHealth: async () => ({
      drives: [
        {
          deviceId: '0',
          friendlyName: 'Samsung SSD 990 PRO 2TB',
          mediaType: 'NVMe',
          busType: 'NVMe',
          sizeGB: 2000,
          healthStatus: 'Healthy',
          operationalStatus: 'OK',
          temperatureC: 41,
          wearPercent: 4,
          remainingLifePercent: 96,
          readErrorsTotal: 0,
          writeErrorsTotal: 0,
          powerOnHours: 1420,
          grade: 'Healthy',
          advisory: 'Drive SMART telemetry looks healthy with no media errors detected.'
        },
        {
          deviceId: '1',
          friendlyName: 'WD_BLACK SN850X 2TB',
          mediaType: 'NVMe',
          busType: 'NVMe',
          sizeGB: 2000,
          healthStatus: 'Healthy',
          operationalStatus: 'OK',
          temperatureC: 46,
          wearPercent: 7,
          remainingLifePercent: 93,
          readErrorsTotal: 0,
          writeErrorsTotal: 0,
          powerOnHours: 2180,
          grade: 'Healthy',
          advisory: 'Drive SMART telemetry looks healthy with no media errors detected.'
        }
      ],
      capturedAt: new Date().toISOString()
    }),
    analyzeDiskSpaceTree: async (rootPath = 'C:\\') => ({
      success: true,
      aborted: false,
      truncated: false,
      scannedEntries: 18420,
      root: {
        name: rootPath || 'C:\\',
        path: rootPath || 'C:\\',
        sizeBytes: 860e9,
        fileCount: 18420,
        type: 'dir',
        shareOfRoot: 100,
        shareOfParent: 100,
        children: [
          {
            name: 'SteamLibrary',
            path: `${rootPath || 'C:\\'}SteamLibrary`,
            sizeBytes: 382e9,
            fileCount: 6420,
            type: 'dir',
            shareOfRoot: 44.4,
            shareOfParent: 44.4,
            children: [
              { name: 'Cyberpunk 2077', path: 'C:\\SteamLibrary\\Cyberpunk 2077', sizeBytes: 112e9, fileCount: 1840, type: 'dir', shareOfRoot: 13.0, shareOfParent: 29.3, children: [] },
              { name: 'Counter-Strike 2', path: 'C:\\SteamLibrary\\CS2', sizeBytes: 64e9, fileCount: 910, type: 'dir', shareOfRoot: 7.4, shareOfParent: 16.8, children: [] },
              { name: 'Forza Horizon 5', path: 'C:\\SteamLibrary\\FH5', sizeBytes: 148e9, fileCount: 2110, type: 'dir', shareOfRoot: 17.2, shareOfParent: 38.7, children: [] },
              { name: 'Shader Cache', path: 'C:\\SteamLibrary\\shadercache', sizeBytes: 58e9, fileCount: 1560, type: 'dir', shareOfRoot: 6.7, shareOfParent: 15.2, children: [] }
            ]
          },
          {
            name: 'Users',
            path: `${rootPath || 'C:\\'}Users`,
            sizeBytes: 214e9,
            fileCount: 5300,
            type: 'dir',
            shareOfRoot: 24.9,
            shareOfParent: 24.9,
            children: [
              { name: 'Videos (ShadowPlay Captures)', path: 'C:\\Users\\Public\\Videos', sizeBytes: 118e9, fileCount: 84, type: 'dir', shareOfRoot: 13.7, shareOfParent: 55.1, children: [] },
              { name: 'Downloads', path: 'C:\\Users\\Public\\Downloads', sizeBytes: 54e9, fileCount: 412, type: 'dir', shareOfRoot: 6.3, shareOfParent: 25.2, children: [] },
              { name: 'AppData', path: 'C:\\Users\\Public\\AppData', sizeBytes: 42e9, fileCount: 4804, type: 'dir', shareOfRoot: 4.9, shareOfParent: 19.6, children: [] }
            ]
          },
          {
            name: 'Program Files',
            path: `${rootPath || 'C:\\'}Program Files`,
            sizeBytes: 146e9,
            fileCount: 3890,
            type: 'dir',
            shareOfRoot: 17.0,
            shareOfParent: 17.0,
            children: [
              { name: 'NVIDIA Corporation', path: 'C:\\Program Files\\NVIDIA Corporation', sizeBytes: 38e9, fileCount: 720, type: 'dir', shareOfRoot: 4.4, shareOfParent: 26.0, children: [] },
              { name: 'Adobe Creative Cloud', path: 'C:\\Program Files\\Adobe', sizeBytes: 64e9, fileCount: 1840, type: 'dir', shareOfRoot: 7.4, shareOfParent: 43.8, children: [] },
              { name: 'Other Apps', path: 'C:\\Program Files\\Other', sizeBytes: 44e9, fileCount: 1330, type: 'dir', shareOfRoot: 5.1, shareOfParent: 30.1, children: [] }
            ]
          },
          {
            name: 'Windows',
            path: `${rootPath || 'C:\\'}Windows`,
            sizeBytes: 76e9,
            fileCount: 2210,
            type: 'dir',
            shareOfRoot: 8.8,
            shareOfParent: 8.8,
            children: []
          },
          {
            name: 'Other (6 items)',
            path: rootPath || 'C:\\',
            sizeBytes: 42e9,
            fileCount: 600,
            type: 'other',
            shareOfRoot: 4.9,
            shareOfParent: 4.9,
            children: []
          }
        ]
      },
      capturedAt: new Date().toISOString()
    }),
    abortDiskTreeScan: async () => ({ aborted: true }),
    getBatteryHealth: async () => ({
      hasBattery: false,
      name: 'No Internal Battery Detected',
      manufacturer: '',
      chemistry: '',
      designCapacityMwh: null,
      fullChargeCapacityMwh: null,
      healthPercent: null,
      wearPercent: null,
      cycleCount: null,
      chargePercent: null,
      statusLabel: 'Desktop / AC Power',
      estimatedRuntimeMinutes: null,
      wearGrade: 'N/A',
      advisory: 'Desktop or AC-only system detected — no internal laptop battery present.',
      capturedAt: new Date().toISOString()
    }),
    analyzeCrashes: async () => ({
      lookbackDays: 30,
      stabilityGrade: 'Minor Events',
      counts: { bsodCount: 0, kernelPowerCount: 0, gpuTdrCount: 1, appCrashCount: 1, minidumpCount: 0 },
      events: [
        {
          uid: 'demo-tdr-141',
          log: 'Application',
          eventId: 1001,
          provider: 'Windows Error Reporting',
          timestamp: new Date(Date.now() - 3 * 86400000).toISOString(),
          stopCode: '0x00000141',
          stopName: 'VIDEO_ENGINE_TIMEOUT_DETECTED',
          severity: 'medium',
          faultingApp: null,
          faultingModule: 'nvlddmkm.sys',
          likelyCause: 'Hardware graphics engine hung during 3D rendering or video decode (LiveKernelEvent 141).',
          remediation: 'Clean-install GPU driver, disable browser hardware acceleration if triggered on video playback, and monitor GPU hotspots.',
          summary: 'LiveKernelEvent 141 recovered cleanly without full reboot.'
        }
      ],
      minidumps: [],
      capturedAt: new Date().toISOString()
    }),
    getGameProfiles: async () => {
      if (!window.__snGameProfiles) {
        window.__snGameProfiles = [
          { id: 'gp-cs2', name: 'Counter-Strike 2', processName: 'cs2.exe', enabled: true, powerPlan: 'ultimate_performance', hudCorner: 'top-left', dnsPresetId: 'cloudflare', autoShowHud: true, notes: 'Low-latency esports setup' },
          { id: 'gp-cp2077', name: 'Cyberpunk 2077', processName: 'Cyberpunk2077.exe', enabled: true, powerPlan: 'high_performance', hudCorner: 'top-right', dnsPresetId: 'unchanged', autoShowHud: true, notes: 'Frame-time HUD monitoring' }
        ];
      }
      return window.__snGameProfiles.map((p) => ({ ...p }));
    },
    saveGameProfiles: async (profiles) => {
      window.__snGameProfiles = Array.isArray(profiles) ? profiles.map((p) => ({ ...p })) : [];
      return { success: true, profiles: window.__snGameProfiles };
    },
    browseGameExecutable: async () => ({
      canceled: false,
      blocked: false,
      processName: 'VALORANT-Win64-Shipping.exe',
      fullPath: 'C:\\Riot Games\\VALORANT\\live\\ShooterGame\\Binaries\\Win64\\VALORANT-Win64-Shipping.exe',
      suggestedName: 'Valorant'
    }),
    detectInstalledGames: async () => ([
      { name: 'Valorant', processName: 'VALORANT-Win64-Shipping.exe', fullPath: 'C:\\Riot Games\\VALORANT\\live\\ShooterGame\\Binaries\\Win64\\VALORANT-Win64-Shipping.exe', source: 'Riot Games' },
      { name: 'Counter-Strike 2', processName: 'cs2.exe', fullPath: 'C:\\Program Files (x86)\\Steam\\steamapps\\common\\Counter-Strike Global Offensive\\game\\bin\\win64\\cs2.exe', source: 'Steam' },
      { name: 'Cyberpunk 2077', processName: 'Cyberpunk2077.exe', fullPath: 'C:\\Program Files (x86)\\Steam\\steamapps\\common\\Cyberpunk 2077\\bin\\x64\\Cyberpunk2077.exe', source: 'Steam' },
      { name: 'Apex Legends', processName: 'r5apex_dx12.exe', fullPath: 'C:\\Program Files (x86)\\Steam\\steamapps\\common\\Apex Legends\\r5apex_dx12.exe', source: 'Steam' },
      { name: 'Elden Ring', processName: 'eldenring.exe', fullPath: 'C:\\Program Files (x86)\\Steam\\steamapps\\common\\ELDEN RING\\Game\\eldenring.exe', source: 'Steam' },
      { name: 'Fortnite', processName: 'FortniteClient-Win64-Shipping.exe', fullPath: 'C:\\Program Files\\Epic Games\\Fortnite\\FortniteGame\\Binaries\\Win64\\FortniteClient-Win64-Shipping.exe', source: 'Epic Games' },
      { name: 'Marvel Rivals', processName: 'Marvel-Win64-Shipping.exe', fullPath: 'C:\\Program Files (x86)\\Steam\\steamapps\\common\\MarvelRivals\\MarvelGame\\Marvel\\Binaries\\Win64\\Marvel-Win64-Shipping.exe', source: 'Steam' }
    ]),
    listRunningProcesses: async () => ([
      { processName: 'VALORANT-Win64-Shipping.exe', suggestedName: 'Valorant', windowTitle: 'VALORANT', fullPath: 'C:\\Riot Games\\VALORANT\\live\\ShooterGame\\Binaries\\Win64\\VALORANT-Win64-Shipping.exe', hasWindow: true },
      { processName: 'obs64.exe', suggestedName: 'OBS Studio', windowTitle: 'OBS 31.0.2 - Profile: Gaming', fullPath: 'C:\\Program Files\\obs-studio\\bin\\64bit\\obs64.exe', hasWindow: true },
      { processName: 'Discord.exe', suggestedName: 'Discord', windowTitle: 'Discord', fullPath: 'C:\\Users\\<user>\\AppData\\Local\\Discord\\app-1.0\\Discord.exe', hasWindow: true },
      { processName: 'steam.exe', suggestedName: 'Steam', windowTitle: 'Steam', fullPath: 'C:\\Program Files (x86)\\Steam\\steam.exe', hasWindow: true },
      { processName: 'brave.exe', suggestedName: 'Brave Browser', windowTitle: 'Brave Browser', fullPath: 'C:\\Program Files\\BraveSoftware\\Brave-Browser\\Application\\brave.exe', hasWindow: true }
    ]),
    getFrameTimeSession: async () => {
      if (window.__snFrameSessionCleared) {
        return { sampleCount: 0, appName: '', avgFps: 0, fps1Low: 0, fps01Low: 0, avgFrameTimeMs: 0, p99FrameTimeMs: 0, maxFrameTimeMs: 0, stutterCount: 0, stutterRatePct: 0, peakCpuTemp: null, peakGpuTemp: null, avgCpuTemp: null, avgGpuTemp: null, throttleCount: 0, hasThermalData: false, smoothnessGrade: 'No Session Data', samples: [] };
      }
      const baseTs = Date.now() - 45000;
      const samples = Array.from({ length: 45 }, (_, i) => {
        const isSpike = i === 18 || i === 34;
        const ft = isSpike ? 18.4 : Number((6.6 + Math.sin(i * 0.45) * 0.7).toFixed(2));
        const cpuTemp = Math.round(64 + Math.sin(i * 0.25) * 6 + (isSpike ? 11 : 0));
        const gpuTemp = Math.round(68 + Math.cos(i * 0.2) * 5 + (i === 34 ? 13 : 0));
        const throttled = cpuTemp >= 92 || gpuTemp >= 85;
        return {
          ts: baseTs + i * 1000,
          app: 'cs2.exe',
          fps: Math.round(1000 / ft),
          frameTimeMs: ft,
          fps1Low: 128,
          fps01Low: 112,
          cpuTemp,
          gpuTemp,
          cpuUsage: Math.round(42 + Math.sin(i * 0.3) * 10),
          gpuUsage: Math.round(88 + Math.cos(i * 0.3) * 6),
          throttled
        };
      });
      return {
        sampleCount: samples.length,
        appName: 'cs2.exe',
        avgFps: 144,
        fps1Low: 128,
        fps01Low: 112,
        avgFrameTimeMs: 6.94,
        p99FrameTimeMs: 18.4,
        maxFrameTimeMs: 18.4,
        stutterCount: 2,
        stutterRatePct: 4.4,
        peakCpuTemp: Math.max(...samples.map((s) => s.cpuTemp)),
        peakGpuTemp: Math.max(...samples.map((s) => s.gpuTemp)),
        avgCpuTemp: 66,
        avgGpuTemp: 69,
        throttleCount: samples.filter((s) => s.throttled).length,
        hasThermalData: true,
        smoothnessGrade: 'Good Pacing',
        samples
      };
    },
    resetFrameTimeSession: async () => {
      window.__snFrameSessionCleared = true;
      return { reset: true };
    },
    exportFrameTimeCsv: async () => ({
      success: true,
      csv: 'timestamp_iso,app,fps,frame_time_ms,fps_1_low,fps_01_low,cpu_temp_c,gpu_temp_c,cpu_usage_pct,gpu_usage_pct,throttled\n'
    }),
    runRouteDiagnostics: async (targetHost = '1.1.1.1') => ({
      success: true,
      targetHost,
      reachedTarget: true,
      hops: [
        { hop: 1, ip: '192.168.1.1', avgMs: 1, maxMs: 2, packetLoss: 0, status: 'TtlExpired' },
        { hop: 2, ip: '100.64.0.1', avgMs: 6, maxMs: 8, packetLoss: 0, status: 'TtlExpired' },
        { hop: 3, ip: '172.16.40.12', avgMs: 11, maxMs: 14, packetLoss: 0, status: 'TtlExpired' },
        { hop: 4, ip: '162.158.12.1', avgMs: 14, maxMs: 16, packetLoss: 0, status: 'TtlExpired' },
        { hop: 5, ip: targetHost === '1.1.1.1' ? '1.1.1.1' : '8.8.8.8', avgMs: 15, maxMs: 17, packetLoss: 0, status: 'Success' }
      ],
      capturedAt: new Date().toISOString()
    }),
    getHealthWizardPlan: async () => ({
      score: 91,
      grade: 'A+',
      statusLabel: 'Peak Condition',
      deductions: [
        { area: 'Startup', points: -5, detail: '4 active startup apps found.' },
        { area: 'Recovery', points: -4, detail: 'Recommended: refresh System Restore snapshot monthly.' }
      ],
      actions: [
        { id: 'wizard_quick_clean', title: 'Run Safe Quick Clean Cache', description: 'Clears Windows temp, browser caches, thumbnails, and stale logs safely.', tier: 'safe_recommended', defaultSelected: true, actionKind: 'quick_clean', impact: 'Medium' },
        { id: 'wizard_dns_flush', title: 'Flush Stale Windows DNS Cache', description: 'Refreshes local DNS entries cleanly without interrupting active connections.', tier: 'safe_recommended', defaultSelected: true, actionKind: 'flush_dns', impact: 'Low' },
        { id: 'wizard_restore_point', title: 'Create Fresh System Restore Point', description: 'Captures a native Windows checkpoint before deeper tuning.', tier: 'safe_recommended', defaultSelected: true, actionKind: 'create_restore_point', impact: 'High' }
      ],
      evaluatedAt: new Date().toISOString()
    }),
    exportSuiteProfile: async (options = {}) => {
      const payload = {
        schemaVersion: 1,
        app: "SkullNeel's PC Suite",
        appVersion: APP_VERSION,
        exportedAt: new Date().toISOString(),
        secretsIncluded: Boolean(options?.includeSecrets),
        data: {
          appSettings: { ...traySettings },
          customDnsProfiles: customDnsProfiles.map(({ linkedIpUrl, linkIpUrl, ...rest }) => rest),
          gameProfiles: window.__snGameProfiles || [],
          socketPolicy: { blocked: [], trustedFalsePositives: [] }
        }
      };
      return { success: true, payload, json: JSON.stringify(payload, null, 2) };
    },
    importSuiteProfile: async (raw) => {
      const parsed = typeof raw === 'string' ? JSON.parse(raw) : raw;
      if (!parsed || Number(parsed.schemaVersion) !== 1 || !parsed.data) {
        return { success: false, error: 'Unsupported profile backup schemaVersion.' };
      }
      if (Array.isArray(parsed.data.gameProfiles)) {
        window.__snGameProfiles = parsed.data.gameProfiles;
      }
      return { success: true, importedSections: Object.keys(parsed.data), restoredAt: new Date().toISOString() };
    },
    auditBrowserExtensions: async () => ({
      totalCount: 5,
      highRiskCount: 2,
      mediumRiskCount: 1,
      extensions: [
        { id: 'brave:ahmpjcflkgiildlgicmcieglgoilbfdp', extensionId: 'ahmpjcflkgiildlgicmcieglgoilbfdp', browserId: 'brave', browserName: 'Brave Browser', profileName: 'Default', name: 'IDM Integration Module', version: '6.42.17', manifestVersion: 3, description: 'Download files with Internet Download Manager.', resolutionSource: 'locales', isUnresolvedId: false, permissionsCount: 6, flaggedPermissions: ['cookies', 'nativeMessaging', '<all_urls>'], riskLevel: 'high', path: 'C:\\Users\\Public\\AppData\\Local\\BraveSoftware\\Brave-Browser\\User Data\\Default\\Extensions\\ahmpjcflkgiildlgicmcieglgoilbfdp' },
        { id: 'edge:nimlmejbmnecnaghgmbahmbaddhjbecg', extensionId: 'nimlmejbmnecnaghgmbahmbaddhjbecg', browserId: 'edge', browserName: 'Microsoft Edge', profileName: 'Default', name: 'Malwarebytes Browser Guard', version: '3.0.15', manifestVersion: 3, description: 'Blocks malicious websites, trackers, scams, and ads.', resolutionSource: 'locales', isUnresolvedId: false, permissionsCount: 7, flaggedPermissions: ['management', 'proxy', '<all_urls>', 'privacy'], riskLevel: 'high', path: 'C:\\Users\\Public\\AppData\\Local\\Microsoft\\Edge\\User Data\\Default\\Extensions\\nimlmejbmnecnaghgmbahmbaddhjbecg' },
        { id: 'brave:ohahllgiabjaoigichmmfljhkcfikeof', extensionId: 'ohahllgiabjaoigichmmfljhkcfikeof', browserId: 'brave', browserName: 'Brave Browser', profileName: 'Default', name: 'AdBlocker Ultimate', version: '4.4.7', manifestVersion: 3, description: 'Removes ads, pop-ups, and online tracking domains.', resolutionSource: 'catalog', isUnresolvedId: false, permissionsCount: 4, flaggedPermissions: ['cookies', '<all_urls>'], riskLevel: 'medium', path: 'C:\\Users\\Public\\AppData\\Local\\BraveSoftware\\Brave-Browser\\User Data\\Default\\Extensions\\ohahllgiabjaoigichmmfljhkcfikeof' },
        { id: 'edge:ghbmnnjooekpmoecnnnilnnbdlolhkhi', extensionId: 'ghbmnnjooekpmoecnnnilnnbdlolhkhi', browserId: 'edge', browserName: 'Microsoft Edge', profileName: 'Default', name: 'Google Docs Offline', version: '1.112.1', manifestVersion: 3, description: 'Create and edit Google Docs, Sheets, and Slides offline.', resolutionSource: 'locales', isUnresolvedId: false, permissionsCount: 2, flaggedPermissions: [], riskLevel: 'low', path: 'C:\\Users\\Public\\AppData\\Local\\Microsoft\\Edge\\User Data\\Default\\Extensions\\ghbmnnjooekpmoecnnnilnnbdlolhkhi' },
        { id: 'chrome:cjpalhdlnbpafiamejdnhcphjbkeiagm', extensionId: 'cjpalhdlnbpafiamejdnhcphjbkeiagm', browserId: 'chrome', browserName: 'Google Chrome', profileName: 'Default', name: 'uBlock Origin', version: '1.62.0', manifestVersion: 3, description: 'Efficient wide-spectrum content and tracker blocker.', resolutionSource: 'locales', isUnresolvedId: false, permissionsCount: 3, flaggedPermissions: [], riskLevel: 'low', path: 'C:\\Users\\Public\\AppData\\Local\\Google\\Chrome\\User Data\\Default\\Extensions\\cjpalhdlnbpafiamejdnhcphjbkeiagm' }
      ],
      scannedAt: new Date().toISOString()
    }),
    getLinkedIpAutoRefresh: async () => ({
      enabled: Number(window.__snLinkedIpMins || 0) > 0,
      intervalMinutes: Number(window.__snLinkedIpMins || 0),
      lastSyncAt: window.__snLinkedIpLastSync || null,
      lastResult: null
    }),
    setLinkedIpAutoRefresh: async (mins) => {
      const m = Math.max(0, Math.min(1440, Math.round(Number(mins) || 0)));
      window.__snLinkedIpMins = m;
      if (m > 0) window.__snLinkedIpLastSync = new Date().toISOString();
      return { enabled: m > 0, intervalMinutes: m, lastSyncAt: window.__snLinkedIpLastSync || null, lastResult: null };
    },
    inspectPowerAndWake: async () => ({
      supported: true,
      lastWake: {
        historyCount: 1,
        type: 'Device',
        source: 'Intel(R) Ethernet Controller I225-V (Wake-on-LAN / Magic Packet)',
        instancePath: 'PCI\\VEN_8086&DEV_15F3'
      },
      wakeTimers: [
        {
          kind: 'SERVICE',
          owner: 'UpdateOrchestrator (Universal Orchestrator Start)',
          expiresAt: '03:00:00 AM',
          reason: 'Windows Update scheduled maintenance wake'
        }
      ],
      activeRequests: [
        {
          category: 'SYSTEM',
          kind: 'PROCESS',
          source: 'Steam.exe',
          reason: 'Active background game update download'
        }
      ],
      sleepStates: {
        available: ['Standby (S3)', 'Hibernate', 'Fast Startup'],
        unavailable: ['Standby (S0 Low Power Idle)'],
        modernStandbyS0: false,
        classicSleepS3: true,
        hibernateSupported: true,
        sleepModeSummary: 'Classic ACPI Sleep (S3)'
      },
      drainRiskLevel: 'Moderate',
      advisories: [
        '1 active power request(s) are currently blocking display or system sleep.',
        '1 scheduled wake timer(s) can wake this PC automatically.'
      ],
      inspectedAt: new Date().toISOString()
    }),
    getUpdateAndDriverAdvisor: async () => ({
      supported: true,
      overallStatus: 'Updates Available',
      lastHotfixId: 'KB5053598',
      lastHotfixDate: new Date(Date.now() - 18 * 86400000).toISOString().slice(0, 10),
      hotfixAgeDays: 18,
      pendingUpdatesCount: 1,
      securityPendingCount: 0,
      pendingUpdates: [
        { title: '2026-12 Cumulative Update Preview for Windows 11 Version 24H2 (x64)', isSecurity: false, kb: 'KB5055612', sizeMB: 642.4 }
      ],
      driversCount: 4,
      upToDateDriversCount: 2,
      agingDriversCount: 1,
      considerDriversCount: 1,
      drivers: [
        { deviceName: 'Intel(R) Ethernet Controller (3) I225-V', deviceClass: 'NET', provider: 'Intel', version: '2.1.3.15', driverDate: '2024-03-14', ageDays: 998, ageMonths: 32.8, status: 'Aging Driver', severity: 'warn', advice: 'Driver is over 2 years old — check OEM support if experiencing hardware glitches.' },
        { deviceName: 'Realtek USB Audio', deviceClass: 'MEDIA', provider: 'Realtek Semiconductor Corp.', version: '6.3.9600.2368', driverDate: '2025-07-22', ageDays: 505, ageMonths: 16.6, status: 'Consider Updating', severity: 'info', advice: 'Driver is over 1 year old.' },
        { deviceName: 'NVIDIA GeForce RTX 4080 SUPER', deviceClass: 'DISPLAY', provider: 'NVIDIA', version: '32.0.15.6636', driverDate: new Date(Date.now() - 42 * 86400000).toISOString().slice(0, 10), ageDays: 42, ageMonths: 1.4, status: 'Up to Date', severity: 'good', advice: 'Recent signed driver release.' },
        { deviceName: 'AMD PCI Express Root Complex', deviceClass: 'SYSTEM', provider: 'Advanced Micro Devices, Inc.', version: '6.10.17.152', driverDate: new Date(Date.now() - 95 * 86400000).toISOString().slice(0, 10), ageDays: 95, ageMonths: 3.1, status: 'Up to Date', severity: 'good', advice: 'Recent signed driver release.' }
      ],
      inspectedAt: new Date().toISOString()
    }),
    getGameWatcherStatus: async () => {
      if (!window.__snGameWatcherState) {
        window.__snGameWatcherState = {
          watcherEnabled: true,
          postGameDigestEnabled: true,
          activeProfile: null,
          lastTransitionAt: new Date(Date.now() - 1800 * 1000).toISOString(),
          recentDigestsCount: 2
        };
      }
      return { ...window.__snGameWatcherState };
    },
    configureGameWatcher: async (patch = {}) => {
      const cur = await (window.__snGameWatcherState || {
        watcherEnabled: true,
        postGameDigestEnabled: true,
        activeProfile: null,
        lastTransitionAt: new Date().toISOString(),
        recentDigestsCount: 2
      });
      window.__snGameWatcherState = {
        ...cur,
        ...(typeof patch?.watcherEnabled === 'boolean' ? { watcherEnabled: patch.watcherEnabled } : {}),
        ...(typeof patch?.postGameDigestEnabled === 'boolean' ? { postGameDigestEnabled: patch.postGameDigestEnabled } : {})
      };
      return { ...window.__snGameWatcherState };
    },
    getGameSessionDigests: async () => {
      if (!window.__snGameDigests) {
        window.__snGameDigests = [
          {
            id: 'digest-cs2-1',
            gameName: 'Counter-Strike 2',
            processName: 'cs2.exe',
            startedAt: new Date(Date.now() - 5400 * 1000).toISOString(),
            endedAt: new Date(Date.now() - 1800 * 1000).toISOString(),
            durationSec: 3600,
            sampleCount: 360,
            avgFps: 292,
            fps1Low: 214,
            fps01Low: 178,
            avgFrameTimeMs: 3.42,
            stutterCount: 2,
            stutterRatePct: 0.6,
            peakCpuTemp: 72,
            peakGpuTemp: 68,
            throttleEvents: 0,
            smoothnessGrade: 'Good Pacing'
          },
          {
            id: 'digest-cp2077-2',
            gameName: 'Cyberpunk 2077',
            processName: 'Cyberpunk2077.exe',
            startedAt: new Date(Date.now() - 86400 * 1000).toISOString(),
            endedAt: new Date(Date.now() - 82200 * 1000).toISOString(),
            durationSec: 4200,
            sampleCount: 360,
            avgFps: 118,
            fps1Low: 91,
            fps01Low: 74,
            avgFrameTimeMs: 8.47,
            stutterCount: 4,
            stutterRatePct: 1.1,
            peakCpuTemp: 79,
            peakGpuTemp: 76,
            throttleEvents: 0,
            smoothnessGrade: 'Good Pacing'
          }
        ];
      }
      return window.__snGameDigests.map((d) => ({ ...d }));
    },
    clearGameSessionDigests: async () => {
      window.__snGameDigests = [];
      if (window.__snGameWatcherState) window.__snGameWatcherState.recentDigestsCount = 0;
      return { success: true, cleared: true };
    },
    onGameWatcherStatus: () => () => {},
    onGameSessionDigest: () => () => {}
  };
}

export function installWebElectronShim(targetWindow = typeof window !== 'undefined' ? window : null) {
  if (!targetWindow || targetWindow.electronAPI) {
    return false;
  }
  targetWindow.electronAPI = createWebElectronAPI();
  return true;
}
