/**
 * Comprehensive Deep-Navigation Search Catalog for SkullNeel's PC Suite.
 * Indexes every top-level tab, subtab, major feature/tweak, and quick action
 * with breadcrumb paths and `focusTargetId` anchors (`data-search-target="..."`).
 */
export const SEARCH_CATALOG = [
  // Top-Level Tabs
  {
    id: 'tab:overview',
    kind: 'navigate',
    tab: 'overview',
    subTab: null,
    focusTargetId: 'overview-telemetry',
    breadcrumb: 'Overview',
    title: 'Overview — Flight Telemetry & Rig Specs',
    subtitle: 'Live hardware gauges, quick actions, and verified WMI/CIM rig specifications',
    icon: 'overview',
    priority: 90,
    keywords: ['overview', 'home', 'dashboard', 'cockpit', 'telemetry', 'rig', 'specs']
  },
  {
    id: 'tab:cleaner',
    kind: 'navigate',
    tab: 'cleaner',
    subTab: 'general',
    focusTargetId: 'cleaner-general-header',
    breadcrumb: 'Cleaner',
    title: 'System & Junk Cleaner',
    subtitle: 'Clean Windows Temp, System OS caches, DISM WinSxS, and Browser caches',
    icon: 'general',
    priority: 88,
    keywords: ['cleaner', 'junk', 'cleanup', 'clean']
  },
  {
    id: 'tab:storage',
    kind: 'navigate',
    tab: 'storage',
    subTab: 'largefiles',
    focusTargetId: 'storage-largefiles',
    breadcrumb: 'Storage',
    title: 'Storage Analyzer',
    subtitle: 'Find large files, duplicate files, empty folders, and broken shortcuts',
    icon: 'largefiles',
    priority: 86,
    keywords: ['storage', 'disk', 'space', 'analyzer']
  },
  {
    id: 'tab:optimizer',
    kind: 'navigate',
    tab: 'optimizer',
    subTab: 'memory',
    focusTargetId: 'optimizer-memory',
    breadcrumb: 'Optimizer',
    title: 'PC Performance Optimizer',
    subtitle: 'RAM working set trim, drive health, boot startup apps, and Windows services',
    icon: 'ram',
    priority: 85,
    keywords: ['optimizer', 'performance', 'boost', 'tweak']
  },
  {
    id: 'tab:debloaters',
    kind: 'navigate',
    tab: 'optimizer',
    subTab: 'debloaters',
    focusTargetId: 'debloaters-header',
    breadcrumb: 'Optimizer -> Windows Debloaters',
    title: 'Windows Debloaters & Telemetry',
    subtitle: 'Disable telemetry, hibernation, Xbox Game DVR, and background bloat safely',
    icon: 'debloaters',
    priority: 84,
    keywords: ['debloater', 'debloat', 'telemetry', 'bloatware', 'privacy']
  },
  {
    id: 'tab:gaming',
    kind: 'navigate',
    tab: 'gaming',
    subTab: 'ultra',
    focusTargetId: 'optimizer-gaming-ultra',
    breadcrumb: 'Gaming Hub',
    title: 'Gaming Hub — Ultra Mode & Performance Suite',
    subtitle: '1-click Gaming Ultra Mode, per-game automatic profiles, and ETW frame-time analytics',
    icon: 'gaming',
    priority: 85,
    keywords: ['gaming', 'gaming hub', 'fps', 'ultra mode']
  },
  {
    id: 'tab:appstore',
    kind: 'navigate',
    tab: 'appstore',
    subTab: 'browse',
    focusTargetId: 'appstore-browse',
    breadcrumb: 'AppStore',
    title: 'AppStore — Apps, Drivers & Runtimes',
    subtitle: 'Role-based catalog for every user, 1-click .NET/VC++/DirectX packs, updates & deep uninstaller',
    icon: 'apps',
    priority: 87,
    keywords: ['appstore', 'app store', 'install apps', 'runtimes', 'drivers', 'browsers', 'rgb', 'openrgb', 'gcc', 'lian li', 'business', 'coder', 'designer', 'streamer', 'gamer']
  },
  {
    id: 'tab:apps',
    kind: 'navigate',
    tab: 'apps',
    subTab: 'extensions',
    focusTargetId: 'apps-extensions',
    breadcrumb: 'Apps & Scheduler',
    title: 'Browser Extensions & Maintenance Scheduler',
    subtitle: 'Browser extension security audit and automated Windows Task Scheduler maintenance',
    icon: 'extensions',
    priority: 83,
    keywords: ['apps', 'scheduler', 'extensions', 'automation']
  },
  {
    id: 'tab:network',
    kind: 'navigate',
    tab: 'network',
    subTab: 'sockets',
    focusTargetId: 'network-sockets',
    breadcrumb: 'Network',
    title: 'Network Monitor, DNS & Socket Guard',
    subtitle: 'Active TCP/UDP connections, DNS & DoH Shield, MTR route trace, Wi-Fi keys & network repair',
    icon: 'sockets',
    priority: 82,
    keywords: ['network', 'internet', 'ethernet', 'connections', 'dns', 'doh']
  },
  {
    id: 'tab:speedtest',
    kind: 'navigate',
    tab: 'speedtest',
    subTab: null,
    focusTargetId: 'speedtest-bench',
    breadcrumb: 'Speedtest',
    title: 'Speedtest — Bandwidth & Latency Bench',
    subtitle: 'Multi-endpoint download/upload throughput, ping & jitter benchmark',
    icon: 'speedtest',
    priority: 81,
    keywords: ['speedtest', 'speed test', 'bandwidth', 'ping', 'jitter', 'throughput', 'download', 'upload']
  },
  {
    id: 'tab:security',
    kind: 'navigate',
    tab: 'security',
    subTab: 'checkpoints',
    focusTargetId: 'security-restore-points',
    breadcrumb: 'Restore & Rollback',
    title: 'Restore Points, Config Ledger & Profile Backup',
    subtitle: 'Windows System Restore Points, atomic Config Ledger rollback & Suite JSON backup',
    icon: 'checkpoints',
    priority: 80,
    keywords: ['security', 'protection', 'restore', 'checkpoints', 'rollback', 'recovery', 'shield']
  },

  // Subtabs & Major Features (Deep Navigation)
  {
    id: 'feat:temp-clean',
    kind: 'navigate',
    tab: 'cleaner',
    subTab: 'general',
    focusTargetId: 'cleaner-general-targets',
    breadcrumb: 'Cleaner -> Quick & Temp Clean -> Temp & Cache Targets',
    title: 'Temp Files, Recycle Bin & Thumbnails',
    subtitle: 'Clean user %TEMP%, Windows Temp, Recycle Bin, Thumbnail Cache & Crash Dumps',
    icon: 'general',
    priority: 78,
    keywords: ['temp', 'temporary files', '%temp%', 'recycle bin', 'thumbnails', 'crash dumps', 'wer', 'clipboard', 'logs']
  },
  {
    id: 'feat:dism-winsxs',
    kind: 'navigate',
    tab: 'cleaner',
    subTab: 'system',
    focusTargetId: 'cleaner-system-dism',
    breadcrumb: 'Cleaner -> System OS -> DISM WinSxS Component Store',
    title: 'DISM WinSxS Component Store Analyzer',
    subtitle: 'Analyze & safely reclaim superseded Windows Update files in WinSxS',
    icon: 'system',
    priority: 95,
    keywords: ['dism', 'winsxs', 'component store', 'resetbase', 'startcomponentcleanup', 'windows update cleanup']
  },
  {
    id: 'feat:prefetch-update-cache',
    kind: 'navigate',
    tab: 'cleaner',
    subTab: 'system',
    focusTargetId: 'cleaner-system-targets',
    breadcrumb: 'Cleaner -> System OS -> Prefetch & Update Cache',
    title: 'Prefetch, Delivery Optimization & Event Logs',
    subtitle: 'Clean Windows Update cache, Delivery Optimization, Prefetch & system logs',
    icon: 'system',
    priority: 76,
    keywords: ['prefetch', 'delivery optimization', 'event logs', 'windows update cache', 'font cache']
  },
  {
    id: 'feat:browser-cache',
    kind: 'navigate',
    tab: 'cleaner',
    subTab: 'browser',
    focusTargetId: 'cleaner-browser-targets',
    breadcrumb: 'Cleaner -> Browser Cache -> Cache, History & Cookies',
    title: 'Browser Cache, History & Cookies',
    subtitle: 'Clean Chrome, Edge, Brave, and Firefox caches with open-browser detection',
    icon: 'browser',
    priority: 77,
    keywords: ['browser cache', 'cookies', 'history', 'chrome', 'edge', 'brave', 'firefox', 'sessions']
  },
  {
    id: 'feat:large-files',
    kind: 'navigate',
    tab: 'storage',
    subTab: 'largefiles',
    focusTargetId: 'storage-largefiles',
    breadcrumb: 'Storage -> Large Files',
    title: 'Large Files Finder',
    subtitle: 'Scan drives for oversized files and reclaim storage safely',
    icon: 'largefiles',
    priority: 75,
    keywords: ['large files', 'big files', 'disk hog', 'oversized']
  },
  {
    id: 'feat:duplicates',
    kind: 'navigate',
    tab: 'storage',
    subTab: 'duplicates',
    focusTargetId: 'storage-duplicates',
    breadcrumb: 'Storage -> Duplicates',
    title: 'Duplicate File Hunter',
    subtitle: 'Find identical duplicate files by size and SHA-256 hash',
    icon: 'duplicates',
    priority: 74,
    keywords: ['duplicates', 'duplicate files', 'sha256', 'sha-256', 'dedupe', 'copies']
  },
  {
    id: 'feat:shortcuts',
    kind: 'navigate',
    tab: 'storage',
    subTab: 'shortcuts',
    focusTargetId: 'storage-shortcuts',
    breadcrumb: 'Storage -> Broken Shortcuts',
    title: 'Empty Folders & Broken Shortcuts',
    subtitle: 'Prune empty directories and orphaned .lnk desktop/Start Menu shortcuts',
    icon: 'shortcuts',
    priority: 73,
    keywords: ['broken shortcuts', 'empty dirs', 'empty folders', 'lnk', 'orphaned shortcuts']
  },
  {
    id: 'feat:ram-trim',
    kind: 'navigate',
    tab: 'optimizer',
    subTab: 'memory',
    focusTargetId: 'optimizer-ram-trim',
    breadcrumb: 'Optimizer -> Memory & Drives -> RAM Working Set Trim',
    title: 'RAM Trim & Memory Working Set',
    subtitle: 'Flush idle process working sets safely in user mode (auto-skips active games)',
    icon: 'ram',
    priority: 92,
    keywords: ['ram trim', 'trim ram', 'flush ram', 'memory', 'working set', 'free ram']
  },
  {
    id: 'feat:gaming-ultra',
    kind: 'navigate',
    tab: 'gaming',
    subTab: 'ultra',
    focusTargetId: 'optimizer-gaming-ultra',
    breadcrumb: 'Gaming Hub -> Ultra Mode',
    title: 'Gaming Ultra Mode',
    subtitle: 'Ultimate Performance power plan, 0% core parking & unthrottled gaming network',
    icon: 'gaming',
    priority: 91,
    keywords: ['gaming ultra', 'ultimate performance', 'core park', 'fps boost', 'game mode']
  },
  {
    id: 'feat:startup-apps',
    kind: 'navigate',
    tab: 'optimizer',
    subTab: 'startup',
    focusTargetId: 'optimizer-startup',
    breadcrumb: 'Optimizer -> Startup Apps',
    title: 'Boot Startup Apps Manager',
    subtitle: 'Inspect & remove HKCU, HKLM, WOW6432Node & ProgramData startup entries',
    icon: 'startup',
    priority: 75,
    keywords: ['startup', 'boot apps', 'autorun', 'startup programs']
  },
  {
    id: 'feat:services-sysmain',
    kind: 'navigate',
    tab: 'optimizer',
    subTab: 'services',
    focusTargetId: 'optimizer-services',
    breadcrumb: 'Optimizer -> Background Services -> SysMain & Services',
    title: 'Windows Services & SysMain Tuning',
    subtitle: 'Tune non-essential services with HDD SysMain safety checks & Config Ledger tracking',
    icon: 'services',
    priority: 89,
    keywords: ['sysmain', 'superfetch', 'services', 'diagtrack', 'windows services', 'spooler']
  },
  {
    id: 'feat:hibernation',
    kind: 'navigate',
    tab: 'optimizer',
    subTab: 'debloaters',
    focusTargetId: 'debloater-hibernation',
    breadcrumb: 'Optimizer -> Windows Debloaters -> Hibernation (hiberfil.sys)',
    title: 'Disable Hibernation (Reclaim hiberfil.sys)',
    subtitle: 'Disable Windows hibernation to reclaim multi-GB hiberfil.sys storage (caution on laptops)',
    icon: 'debloaters',
    priority: 90,
    keywords: ['hibernation', 'hiberfil', 'powercfg', 'fast startup', 'sleep']
  },
  {
    id: 'feat:appstore-runtimes',
    kind: 'navigate',
    tab: 'appstore',
    subTab: 'browse',
    focusTargetId: 'appstore-browse',
    breadcrumb: 'AppStore -> Browse -> 1-Click Runtimes (.NET, VC++, DirectX)',
    title: '1-Click Essential Runtimes (.NET, VC++ All, DirectX 11 & 12)',
    subtitle: 'Install every mandatory .NET Desktop Runtime, Visual C++ 2005-2022 Redistributable & DirectX 11/12',
    icon: 'apps',
    priority: 95,
    keywords: ['dotnet', '.net', 'vcredist', 'visual c++', 'directx', 'directx 11', 'directx 12', 'runtimes', '1-click']
  },
  {
    id: 'feat:revo-uninstaller',
    kind: 'navigate',
    tab: 'appstore',
    subTab: 'uninstall',
    focusTargetId: 'apps-uninstaller',
    breadcrumb: 'AppStore -> Uninstall (Installed Apps & Deep Sweep)',
    title: 'Installed Apps & Revo-Style Deep Uninstaller',
    subtitle: 'Browse installed EXE, MSI & Store apps with official logos, open folders & sweep leftovers',
    icon: 'uninstaller',
    priority: 90,
    keywords: ['revo', 'uninstaller', 'uninstall', 'leftovers', 'remove app', 'installed apps', 'installed software', 'programs list', 'app icons']
  },
  {
    id: 'feat:winget-updates',
    kind: 'navigate',
    tab: 'appstore',
    subTab: 'updates',
    focusTargetId: 'apps-winget',
    breadcrumb: 'AppStore -> Updates (In-Place Stable)',
    title: 'AppStore In-Place App Updates',
    subtitle: 'Scan and batch-update only outdated installed apps directly at their existing install path',
    icon: 'winget',
    priority: 94,
    keywords: ['winget', 'app updates', 'update apps', 'packages', 'outdated']
  },
  {
    id: 'feat:scheduler',
    kind: 'navigate',
    tab: 'apps',
    subTab: 'scheduler',
    focusTargetId: 'apps-scheduler',
    breadcrumb: 'Apps -> Auto-Maintenance Scheduler',
    title: 'Automated Maintenance Scheduler',
    subtitle: 'Schedule silent Windows Task Scheduler maintenance runs',
    icon: 'scheduler',
    priority: 72,
    keywords: ['scheduler', 'schedule', 'task scheduler', 'automated maintenance']
  },
  {
    id: 'feat:socket-guard',
    kind: 'navigate',
    tab: 'network',
    subTab: 'sockets',
    focusTargetId: 'network-sockets',
    breadcrumb: 'Network -> Socket Guard',
    title: 'Active Connections & Socket Guard',
    subtitle: 'Inspect live TCP/UDP connections, block processes, or mark false positives',
    icon: 'sockets',
    priority: 74,
    keywords: ['sockets', 'socket guard', 'ports', 'tcp', 'udp', 'firewall block']
  },
  {
    id: 'feat:network-repair',
    kind: 'navigate',
    tab: 'network',
    subTab: 'repair',
    focusTargetId: 'network-repair',
    breadcrumb: 'Network -> Network Repair',
    title: 'Flush DNS, Winsock & TCP/IP Stack Repair',
    subtitle: 'Flush DNS, renew DHCP lease, reset Winsock, TCP/IP, ARP & Windows Firewall',
    icon: 'repair',
    priority: 76,
    keywords: ['network repair', 'winsock', 'tcp/ip', 'arp', 'ipconfig', 'renew ip']
  },
  {
    id: 'feat:wifi-keys',
    kind: 'navigate',
    tab: 'network',
    subTab: 'wifi',
    focusTargetId: 'network-wifi',
    breadcrumb: 'Network -> Wi-Fi Keys',
    title: 'Saved Wi-Fi Profiles & Opt-In Key Reveal',
    subtitle: 'View saved Wi-Fi SSIDs and reveal individual keys on explicit user click',
    icon: 'wifi',
    priority: 71,
    keywords: ['wifi', 'wi-fi', 'wifi password', 'wlan', 'ssid']
  },
  {
    id: 'feat:per-app-bandwidth',
    kind: 'navigate',
    tab: 'network',
    subTab: 'sockets',
    focusTargetId: 'network-bandwidth',
    breadcrumb: 'Network -> Per-App Bandwidth (ETW)',
    title: 'Per-App Live Bandwidth Tracker',
    subtitle: 'Opt-in Kernel-Network ETW per-process upload/download throughput table',
    icon: 'bandwidth',
    priority: 88,
    keywords: ['per-app bandwidth', 'app bandwidth', 'etw bandwidth', 'traffic monitor', 'net usage']
  },
  {
    id: 'feat:dns-doh-leak',
    kind: 'navigate',
    tab: 'network',
    subTab: 'dns',
    focusTargetId: 'security-dns-leak',
    breadcrumb: 'Network -> DNS & DoH Shield -> DNS Leak Test',
    title: 'DNS Changer, DoH Encryption & DNS Leak Audit',
    subtitle: 'Apply Cloudflare/Quad9/NextDNS DoH presets and verify OS-stub DNS egress',
    icon: 'dns',
    priority: 95,
    keywords: ['dns leak', 'doh', 'dns over https', 'nextdns', 'cloudflare dns', 'quad9', 'dns changer']
  },
  {
    id: 'feat:restore-point',
    kind: 'navigate',
    tab: 'security',
    subTab: 'checkpoints',
    focusTargetId: 'security-restore-points',
    breadcrumb: 'Security -> Checkpoints & Ledger -> Windows Restore Points',
    title: 'Windows System Restore Points',
    subtitle: 'Create or inspect Windows System Restore checkpoints before major tweaks',
    icon: 'checkpoints',
    priority: 87,
    keywords: ['restore point', 'system restore', 'checkpoint', 'backup']
  },
  {
    id: 'feat:revert-all',
    kind: 'navigate',
    tab: 'security',
    subTab: 'checkpoints',
    focusTargetId: 'security-config-ledger',
    breadcrumb: 'Security -> Checkpoints & Ledger -> Revert All Suite Changes',
    title: 'Config Ledger & Revert All Suite Changes',
    subtitle: 'Inspect original Windows baselines and roll back individual or all suite edits',
    icon: 'ledger_rollback',
    priority: 94,
    keywords: ['revert all', 'config ledger', 'rollback', 'undo', 'restore baseline']
  },
  {
    id: 'feat:diag-export',
    kind: 'navigate',
    tab: 'overview',
    subTab: 'hardware',
    focusTargetId: 'overview-diagnostic-export',
    breadcrumb: 'Overview -> Hardware, Power & Drivers -> Diagnostic Export',
    title: 'Diagnostic Export (.md / .json)',
    subtitle: 'Export rig-enriched, privacy-redacted system & network diagnostics',
    icon: 'diag_export',
    priority: 86,
    keywords: ['diagnostic export', 'export diagnostics', 'report', 'markdown', 'json']
  },

  // Direct Quick Actions
  {
    id: 'action:themes',
    kind: 'action',
    actionId: 'openThemePicker',
    breadcrumb: 'Appearance -> Themes',
    title: 'Themes & 18-Palette Picker',
    subtitle: 'Switch between 18 dark, light (White Ruby), and frosted glass themes',
    icon: 'overview',
    priority: 85,
    keywords: ['themes', 'theme picker', 'dark mode', 'light mode', 'white ruby', 'glass']
  },
  {
    id: 'action:check-updates',
    kind: 'action',
    actionId: 'checkUpdates',
    breadcrumb: 'Settings -> Check Updates',
    title: 'Check Updates (Stable Suite Updater)',
    subtitle: 'Check stable GitHub releases, inspect changelogs, or launch verified installer',
    icon: 'suite_update',
    priority: 85,
    keywords: ['check updates', 'update', 'changelog', 'version', 'self-update']
  },
  {
    id: 'action:toggle-game-hud',
    kind: 'action',
    actionId: 'toggleGameHud',
    breadcrumb: 'HUD -> In-Game Stats Overlay',
    title: 'Toggle In-Game Stats HUD',
    subtitle: 'Show or hide the anti-cheat-safe click-through FPS, 1%/0.1% Lows & CPU/GPU HUD',
    icon: 'gaming',
    priority: 84,
    keywords: ['hud', 'game hud', 'fps overlay', 'stats hud', '1% low']
  },
  {
    id: 'action:toggle-net-hud',
    kind: 'action',
    actionId: 'toggleNetHud',
    breadcrumb: 'HUD -> Live Net Traffic Overlay',
    title: 'Toggle Live Net Traffic HUD',
    subtitle: 'Show or hide the floating download/upload network traffic widget',
    icon: 'sockets',
    priority: 83,
    keywords: ['net hud', 'traffic hud', 'network overlay', 'hud']
  },
  {
    id: 'feat:health-wizard',
    kind: 'navigate',
    tab: 'overview',
    subTab: null,
    focusTargetId: 'overview-telemetry',
    breadcrumb: 'Overview -> PC Health Score & Guided Maintenance',
    title: 'PC Health Score & 1-Click Maintenance Wizard',
    subtitle: '0-100 health grade with safe-recommended maintenance checklist',
    icon: 'overview',
    priority: 92,
    keywords: ['health', 'score', 'wizard', 'maintenance', '1-click', 'grade']
  },
  {
    id: 'feat:disk-smart-battery',
    kind: 'navigate',
    tab: 'smart',
    subTab: null,
    focusTargetId: null,
    breadcrumb: 'SSD / NVMe SMART',
    title: 'NVMe / SSD SMART Wear & Temperature Monitor',
    subtitle: 'Read-only drive flash wear, TBW consumption, temperature, power-on hours & early failure warnings',
    icon: 'smart_drive',
    priority: 88,
    keywords: ['smart', 'nvme', 'ssd', 'wear', 'tbw', 'temperature', 'health']
  },
  {
    id: 'feat:hud-studio',
    kind: 'navigate',
    tab: 'gaming',
    subTab: 'hudstyles',
    focusTargetId: 'gaming-hud-studio',
    breadcrumb: 'Gaming Hub -> In-Game HUD & Overlay',
    title: 'In-Game HUD & Overlay Studio (Styles, Zones & Metrics)',
    subtitle: 'Choose HUD style presets, 8-zone screen anchors, edge nudges, opacity, font size & hotkey',
    icon: 'gaming',
    priority: 91,
    keywords: ['hud', 'hud style', 'overlay', 'safe zone', 'corner', 'opacity', 'hotkey', 'font size']
  },
  {
    id: 'feat:disk-visualizer',
    kind: 'navigate',
    tab: 'storage',
    subTab: 'visualizer',
    focusTargetId: 'storage-visualizer',
    breadcrumb: 'Storage -> Interactive Disk Space Visualizer',
    title: 'Disk Space Sunburst & Treemap Visualizer (WizTree-Lite)',
    subtitle: 'Drill down into largest folders across drives with interactive sunburst chart',
    icon: 'storage',
    priority: 90,
    keywords: ['visualizer', 'sunburst', 'treemap', 'wiztree', 'disk space', 'folder sizes']
  },
  {
    id: 'feat:browser-extensions',
    kind: 'navigate',
    tab: 'apps',
    subTab: 'extensions',
    focusTargetId: 'apps-extensions',
    breadcrumb: 'Apps -> Browser Extension Permission Inspector',
    title: 'Browser Extensions Security Audit',
    subtitle: 'Inspect Chrome, Edge, Brave, Vivaldi & Firefox extensions for high-risk permissions',
    icon: 'browser',
    priority: 87,
    keywords: ['extensions', 'browser', 'addons', 'permissions', 'chrome', 'edge', 'firefox', 'audit']
  },
  {
    id: 'feat:frame-time-graph',
    kind: 'navigate',
    tab: 'gaming',
    subTab: 'framepacing',
    focusTargetId: 'optimizer-frametime',
    breadcrumb: 'Gaming Hub -> Frame Pacing & Lows',
    title: 'Frame-Time Graph, 1%/0.1% Lows & CSV Export',
    subtitle: 'ETW frame pacing waveform, micro-stutter rate, smoothness grade & CSV session export',
    icon: 'gaming',
    priority: 89,
    keywords: ['frametime', 'frame time', 'stutter', 'fps', '1% low', '0.1% low', 'graph', 'csv']
  },
  {
    id: 'feat:game-profiles',
    kind: 'navigate',
    tab: 'gaming',
    subTab: 'profiles',
    focusTargetId: 'optimizer-game-profiles',
    breadcrumb: 'Gaming Hub -> Per-Game Profiles',
    title: 'Per-Game Automatic Profile Switcher',
    subtitle: 'Auto-switch power plan, HUD corner & DNS per game (100% read-only anti-cheat safe)',
    icon: 'gaming',
    priority: 90,
    keywords: ['game profiles', 'game profile', 'profile switcher', 'auto switch', 'power plan', 'foreground']
  },
  {
    id: 'feat:route-diagnostics',
    kind: 'navigate',
    tab: 'network',
    subTab: 'route',
    focusTargetId: 'network-route',
    breadcrumb: 'Network -> Route & Packet-Loss Diagnostics',
    title: 'Route & Packet-Loss Diagnostics (MTR-Lite)',
    subtitle: 'Trace hop-by-hop ICMP latency and packet loss to pinpoint ISP bottlenecks',
    icon: 'network',
    priority: 87,
    keywords: ['route', 'traceroute', 'mtr', 'hops', 'packet loss', 'latency', 'isp']
  },
  {
    id: 'feat:bufferbloat-grade',
    kind: 'navigate',
    tab: 'speedtest',
    subTab: null,
    focusTargetId: 'speedtest-bench',
    breadcrumb: 'Speedtest -> Bufferbloat Grade (A+ to F)',
    title: 'Bufferbloat Grade & Loaded Latency Diagnostics',
    subtitle: 'Grades download/upload latency inflation from A+ to F with SQM/QoS guidance',
    icon: 'speedtest',
    priority: 86,
    keywords: ['bufferbloat', 'loaded ping', 'sqm', 'qos', 'grade', 'latency']
  },
  {
    id: 'feat:crash-doctor',
    kind: 'navigate',
    tab: 'overview',
    subTab: 'triage',
    focusTargetId: 'checkpoints-crash-doctor',
    breadcrumb: 'Overview -> Diagnostics & Triage -> BSOD & Crash Doctor',
    title: 'BSOD & Crash Doctor (Event Viewer Analyzer)',
    subtitle: 'Plain-English stop code diagnostics for BSODs, Kernel-Power 41 & GPU TDR resets',
    icon: 'crash_doctor',
    priority: 89,
    keywords: ['bsod', 'crash', 'minidump', 'event viewer', 'kernel-power', 'tdr', 'stop code']
  },
  {
    id: 'feat:profile-backup',
    kind: 'navigate',
    tab: 'security',
    subTab: 'checkpoints',
    focusTargetId: 'checkpoints-profile-backup',
    breadcrumb: 'Security -> Checkpoints -> Suite Profile Backup',
    title: 'Exportable / Syncable Suite Profile Backup (JSON)',
    subtitle: 'Export or import suite settings, DNS profiles, game rules & Socket Guard policy',
    icon: 'checkpoints',
    priority: 85,
    keywords: ['backup', 'export', 'import', 'sync', 'json', 'profile']
  },
  {
    id: 'feat:nextdns-autorefresh',
    kind: 'navigate',
    tab: 'network',
    subTab: 'dns',
    focusTargetId: 'dns-nextdns-autorefresh',
    breadcrumb: 'Network -> DNS & DoH Shield -> NextDNS Linked-IP Auto-Refresh',
    title: 'NextDNS Linked-IP Scheduled Auto-Refresh',
    subtitle: 'Automatically keep dynamic home IP synced with NextDNS on a background schedule',
    icon: 'dns',
    priority: 84,
    keywords: ['nextdns', 'linked ip', 'auto refresh', 'ddns', 'tray dns']
  },
  {
    id: 'feat:power-wake-inspector',
    kind: 'navigate',
    tab: 'overview',
    subTab: 'hardware',
    focusTargetId: 'checkpoints-power-wake',
    breadcrumb: 'Overview -> Hardware, Power & Drivers -> Power & Wake Inspector',
    title: 'Sleep, Wake & Power Drain Inspector (powercfg)',
    subtitle: 'Diagnose Modern Standby S0 drain, last wake source, wake timers & sleep blockers',
    icon: 'chassis_power',
    priority: 87,
    keywords: ['power', 'sleep', 'wake', 'powercfg', 'modern standby', 's0', 's3', 'battery drain', 'wake timer']
  },
  {
    id: 'feat:update-driver-advisor',
    kind: 'navigate',
    tab: 'overview',
    subTab: 'hardware',
    focusTargetId: 'checkpoints-update-advisor',
    breadcrumb: 'Overview -> Hardware, Power & Drivers -> Driver & Update Advisor',
    title: 'Windows Update & Driver Age Advisor (Read-Only)',
    subtitle: 'Audit GPU, network, storage & chipset driver ages plus pending security patches',
    icon: 'cpu_chip',
    priority: 88,
    keywords: ['driver', 'driver age', 'windows update', 'hotfix', 'patch', 'outdated driver', 'gpu driver']
  },
  {
    id: 'feat:lan-device-scanner',
    kind: 'navigate',
    tab: 'network',
    subTab: 'lan',
    focusTargetId: 'network-lan-scanner',
    breadcrumb: 'Network -> LAN Wi-Fi Device Scanner',
    title: 'LAN Wi-Fi & Router Device Scanner',
    subtitle: 'Discover devices on your home Wi-Fi/LAN with IP, MAC address, and hardware vendor',
    icon: 'wifi',
    priority: 91,
    keywords: ['lan', 'wifi scanner', 'router devices', 'arp', 'mac address', 'network devices', 'intruders']
  },
  {
    id: 'feat:startup-watchdog',
    kind: 'navigate',
    tab: 'optimizer',
    subTab: 'startup',
    focusTargetId: 'optimizer-startup',
    breadcrumb: 'Optimizer -> Startup Apps -> Startup Watchdog',
    title: 'Startup Persistence Watchdog',
    subtitle: 'Compare current boot entries against your approved baseline and alert on newly added apps',
    icon: 'startup',
    priority: 90,
    keywords: ['startup watchdog', 'boot alert', 'new startup', 'baseline', 'persistence']
  },
  {
    id: 'feat:power-plan-switcher',
    kind: 'navigate',
    tab: 'overview',
    subTab: 'hardware',
    focusTargetId: 'overview-telemetry',
    breadcrumb: 'Overview -> Hardware, Power & Drivers -> Battery & Power Plan Switcher',
    title: 'Battery Wear Health & Instant Power Plan Switcher',
    subtitle: 'Inspect battery design vs full-charge wear and switch Balanced / High Performance / Power Saver',
    icon: 'overview',
    priority: 91,
    keywords: ['power plan', 'battery wear', 'high performance', 'balanced', 'power saver', 'laptop battery']
  },
  {
    id: 'feat:rig-benchmark',
    kind: 'navigate',
    tab: 'gaming',
    subTab: 'benchmark',
    focusTargetId: 'gaming-rig-benchmark',
    breadcrumb: 'Gaming Hub -> Quick Rig Benchmark (Before vs. After)',
    title: 'Quick Rig Benchmark (CPU, RAM & SSD Before/After)',
    subtitle: 'Run a fast 10-second CPU, RAM bandwidth, and SSD I/O benchmark to measure optimizer gains',
    icon: 'gaming',
    priority: 92,
    keywords: ['benchmark', 'rig benchmark', 'before after', 'cpu score', 'ram bandwidth', 'ssd speed', 'perf gain']
  },
  {
    id: 'feat:game-captures',
    kind: 'navigate',
    tab: 'storage',
    subTab: 'captures',
    focusTargetId: 'storage-game-captures',
    breadcrumb: 'Storage -> Game Clips & Captures Manager',
    title: 'Game Clips & Captures Manager',
    subtitle: 'Find and reclaim GBs of Xbox Game Bar, NVIDIA ShadowPlay, OBS, Steam & Medal clips',
    icon: 'largefiles',
    priority: 91,
    keywords: ['game clips', 'captures', 'shadowplay', 'xbox game bar', 'obs', 'recordings', 'videos', 'reclaim']
  },
  {
    id: 'feat:bottleneck-audit',
    kind: 'navigate',
    tab: 'overview',
    subTab: 'hardware',
    focusTargetId: 'overview-bottleneck-audit',
    breadcrumb: 'Overview -> Hardware, Power & Drivers -> Rig Bottleneck Audit',
    title: 'Rig Bottleneck Audit (Hz, RAM, PCIe, SSD & Pagefile)',
    subtitle: 'Read-only hardware configuration check reporting unavailable metrics honestly',
    icon: 'cpu_chip',
    priority: 91,
    keywords: ['bottleneck', 'hz', 'refresh rate', 'single channel', 'xmp', 'expo', 'pcie', 'pagefile']
  },
  {
    id: 'feat:culprit-triage',
    kind: 'navigate',
    tab: 'overview',
    subTab: 'triage',
    focusTargetId: 'overview-culprit-triage',
    breadcrumb: 'Overview -> Diagnostics & Triage -> Live Culprit Triage',
    title: 'Why Is My PC Slow? (Live Culprit Triage)',
    subtitle: 'Demand-only top CPU, RAM, Disk & Network offenders plus browser memory & conflict warnings',
    icon: 'triage_scorer',
    priority: 92,
    keywords: ['slow pc', 'culprit', 'top cpu', 'top ram', 'browser memory', 'conflict', 'triage']
  },
  {
    id: 'feat:health-confidence',
    kind: 'navigate',
    tab: 'overview',
    subTab: 'hardware',
    focusTargetId: 'overview-health-confidence',
    breadcrumb: 'Overview -> Hardware -> Backup Confidence & Read-Only DISM/SFC',
    title: 'Backup Confidence, Driver Age & Read-Only DISM/SFC',
    subtitle: 'Verify System Protection, official vendor driver portals, and read-only file integrity checks',
    icon: 'checkpoints',
    priority: 89,
    keywords: ['backup confidence', 'sfc', 'verifyonly', 'dism checkhealth', 'scanhealth', 'bios age', 'vendor portal']
  },
  {
    id: 'feat:latency-stack',
    kind: 'navigate',
    tab: 'gaming',
    subTab: 'latency',
    focusTargetId: 'gaming-latency-stack',
    breadcrumb: 'Gaming Hub -> Latency Checklist',
    title: 'Display, Input & Latency Stack Checklist',
    subtitle: 'Read-only audit of Hz, VRR, Game Mode, HAGS, FSO, mouse accel & privacy permissions',
    icon: 'gaming',
    priority: 90,
    keywords: ['latency', 'vrr', 'gsync', 'freesync', 'hags', 'fso', 'mouse acceleration', 'game mode', 'bluetooth audio']
  },
  {
    id: 'feat:session-history',
    kind: 'navigate',
    tab: 'gaming',
    subTab: 'history',
    focusTargetId: 'gaming-session-history',
    breadcrumb: 'Gaming Hub -> Session History',
    title: 'Game Session History & Revert Verification',
    subtitle: 'Compare FPS, 1%/0.1% lows, peak temps, peak VRAM, and clean baseline rollback',
    icon: 'speedtest',
    priority: 89,
    keywords: ['session history', 'digests', 'vram peak', 'reverted cleanly', 'fps history']
  },
  {
    id: 'feat:work-profiles',
    kind: 'navigate',
    tab: 'gaming',
    subTab: 'workprofiles',
    focusTargetId: 'gaming-work-profiles',
    breadcrumb: 'Gaming Hub -> Work Profiles',
    title: 'Daily Work & Battery Profiles',
    subtitle: 'Reversible Focus, Calls, and Battery Endurance power plan profiles backed by Config Ledger',
    icon: 'apps',
    priority: 86,
    keywords: ['work profile', 'focus mode', 'battery endurance', 'meetings', 'calls']
  },
  {
    id: 'feat:dev-caches',
    kind: 'navigate',
    tab: 'storage',
    subTab: 'captures',
    focusTargetId: 'tools-dev-caches',
    breadcrumb: 'Storage -> Captures & Opt-In Dev Caches',
    title: 'Dev Caches, Shader Rebuild & Old Installers (Opt-In)',
    subtitle: 'Review npm, pip, Cargo, NuGet, IDE caches, Downloads installers & WSL/Docker guide',
    icon: 'general',
    priority: 88,
    keywords: ['npm cache', 'pip cache', 'cargo', 'nuget', 'old installers', 'downloads', 'shader cache', 'vhdx', 'docker', 'wsl']
  },
  {
    id: 'feat:trend-charts',
    kind: 'navigate',
    tab: 'smart',
    subTab: null,
    focusTargetId: 'smart-trend-charts',
    breadcrumb: 'SSD / NVMe SMART -> Trend History',
    title: 'Long-Term SMART, Battery & Benchmark Trends',
    subtitle: 'Lightweight sparkline charts tracking hardware wear and benchmark score history',
    icon: 'smart_drive',
    priority: 87,
    keywords: ['trends', 'charts', 'sparkline', 'wear history', 'battery history', 'benchmark history']
  },
  {
    id: 'feat:startup-timeline',
    kind: 'navigate',
    tab: 'apps',
    subTab: 'extensions',
    focusTargetId: 'tools-startup-timeline',
    breadcrumb: 'Apps -> Startup Change Timeline',
    title: 'Startup Change Timeline',
    subtitle: 'Chronological log of added, removed, and modified startup entries from Startup Watchdog',
    icon: 'startup',
    priority: 86,
    keywords: ['startup timeline', 'watchdog history', 'boot changes']
  }
];

/**
 * Searches SEARCH_CATALOG deterministically.
 * Strictly returns [] when query is empty/whitespace (blank-start palette).
 */
export function searchCatalog(query, entries = SEARCH_CATALOG) {
  const raw = String(query || '').trim().toLowerCase();
  if (!raw) return [];

  const tokens = raw.split(/\s+/).filter(Boolean);
  const scored = [];

  for (const item of entries) {
    const title = String(item.title || '').toLowerCase();
    const subtitle = String(item.subtitle || '').toLowerCase();
    const breadcrumb = String(item.breadcrumb || '').toLowerCase();
    const keywords = Array.isArray(item.keywords) ? item.keywords.map(k => String(k).toLowerCase()) : [];
    const haystack = `${title} ${breadcrumb} ${subtitle} ${keywords.join(' ')}`;

    if (!tokens.every(tok => haystack.includes(tok))) continue;

    let score = Number(item.priority) || 0;
    if (title === raw || keywords.includes(raw)) score += 260;
    else if (title.startsWith(raw)) score += 180;
    else if (title.includes(raw)) score += 120;
    else if (keywords.some(k => k.includes(raw))) score += 100;
    else if (breadcrumb.includes(raw)) score += 70;

    for (const tok of tokens) {
      if (title.startsWith(tok)) score += 30;
      else if (title.includes(tok)) score += 18;
      if (keywords.some(k => k === tok)) score += 35;
      else if (keywords.some(k => k.includes(tok))) score += 15;
    }

    scored.push({ item, score });
  }

  scored.sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    return String(a.item.title).localeCompare(String(b.item.title));
  });

  return scored.map(s => s.item);
}
