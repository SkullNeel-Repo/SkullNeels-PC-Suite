import { useState, useEffect, useCallback } from 'react';

export const TIER_DEFINITIONS = {
  safe_recommended: {
    id: 'safe_recommended',
    label: 'Safe & Recommended',
    shortLabel: 'Safe',
    order: 1
  },
  optional: {
    id: 'optional',
    label: 'Optional',
    shortLabel: 'Optional',
    order: 2
  },
  caution: {
    id: 'caution',
    label: 'Caution',
    shortLabel: 'Caution',
    order: 3
  },
  advanced: {
    id: 'advanced',
    label: 'Advanced',
    shortLabel: 'Advanced',
    order: 4
  }
};

export const FALLBACK_SAFETY_ENTRIES = {
  // General Clean (9 targets)
  user_temp: {
    id: 'user_temp',
    category: 'Cleaner',
    subcategory: 'General Clean',
    title: 'User Temporary Files',
    tier: 'safe_recommended',
    defaultSelected: true,
    plainSummary: 'Clears abandoned installer fragments and temporary scratch files in %TEMP%.',
    expectedImpact: 'Frees wasted drive space without touching personal documents or app settings.',
    sideEffects: 'Currently open files held by running apps are skipped automatically.',
    nativeMethod: 'Enumerates %TEMP% and unlinks unlocked expired files/folders in user mode.',
    chips: []
  },
  windows_temp: {
    id: 'windows_temp',
    category: 'Cleaner',
    subcategory: 'General Clean',
    title: 'Windows System Temp',
    tier: 'safe_recommended',
    defaultSelected: true,
    plainSummary: 'Removes stale system-wide temporary installer and service scratch files in C:\\Windows\\Temp.',
    expectedImpact: 'Reclaims gigabytes of leftover Windows/setup temporary files.',
    sideEffects: 'Files locked by active Windows services are safely skipped.',
    nativeMethod: 'Scans and removes unlocked items inside %WINDIR%\\Temp.',
    chips: []
  },
  thumbnails: {
    id: 'thumbnails',
    category: 'Cleaner',
    subcategory: 'General Clean',
    title: 'Thumbnail Cache',
    tier: 'safe_recommended',
    defaultSelected: true,
    plainSummary: 'Clears Windows Explorer image/video thumbnail cache databases (thumbcache_*.db).',
    expectedImpact: 'Reclaims cache space and resolves corrupted/blank file preview thumbnails.',
    sideEffects: 'Windows Explorer regenerates fresh thumbnails automatically as you browse folders.',
    nativeMethod: 'Removes unlocked thumbcache_*.db files in LocalAppData\\Microsoft\\Windows\\Explorer.',
    chips: []
  },
  recent_items: {
    id: 'recent_items',
    category: 'Cleaner',
    subcategory: 'General Clean',
    title: 'Recent Documents & JumpLists',
    tier: 'optional',
    defaultSelected: false,
    plainSummary: 'Clears shortcut links in Windows Recent Items and taskbar Jump Lists.',
    expectedImpact: 'Removes recent file history shortcuts for privacy; original files are untouched.',
    sideEffects: 'Pinned or recently opened shortcuts disappear from Quick Access and Jump Lists.',
    nativeMethod: 'Removes .lnk and AutomaticDestinations items in AppData\\Microsoft\\Windows\\Recent.',
    chips: []
  },
  windows_logs: {
    id: 'windows_logs',
    category: 'Cleaner',
    subcategory: 'General Clean',
    title: 'Windows Log Files',
    tier: 'safe_recommended',
    defaultSelected: true,
    plainSummary: 'Clears old CBS/DISM setup and diagnostic text logs in Windows\\Logs and Panther.',
    expectedImpact: 'Frees space consumed by verbose historical Windows servicing logs.',
    sideEffects: 'Historical CBS/setup troubleshooting logs are removed.',
    nativeMethod: 'Deletes unlocked .log/.etl diagnostic files in C:\\Windows\\Logs.',
    chips: []
  },
  error_reporting: {
    id: 'error_reporting',
    category: 'Cleaner',
    subcategory: 'General Clean',
    title: 'Windows Error Reporting (WER)',
    tier: 'safe_recommended',
    defaultSelected: true,
    plainSummary: 'Purges archived Windows Error Reporting crash queue telemetry reports.',
    expectedImpact: 'Reclaims storage from accumulated crash upload archives.',
    sideEffects: 'Old WER problem report queues will no longer appear in Reliability Monitor.',
    nativeMethod: 'Clears archived report folders under ProgramData\\Microsoft\\Windows\\WER.',
    chips: []
  },
  clipboard: {
    id: 'clipboard',
    category: 'Cleaner',
    subcategory: 'General Clean',
    title: 'Windows Clipboard',
    tier: 'optional',
    defaultSelected: false,
    plainSummary: 'Empties the current Windows clipboard text/image buffer.',
    expectedImpact: 'Clears sensitive copied data from memory.',
    sideEffects: 'Anything you currently have copied (Ctrl+C) will need to be copied again.',
    nativeMethod: 'Clears the active desktop clipboard buffer.',
    chips: []
  },
  recycle_bin: {
    id: 'recycle_bin',
    category: 'Cleaner',
    subcategory: 'General Clean',
    title: 'Recycle Bin',
    tier: 'caution',
    defaultSelected: false,
    plainSummary: 'Permanently empties all deleted items waiting in the Windows Recycle Bin.',
    expectedImpact: 'Immediately frees disk space reserved by deleted files.',
    sideEffects: 'Deleted files inside the Recycle Bin cannot be restored afterward.',
    nativeMethod: 'Invokes Windows Shell SHEmptyRecycleBin API.',
    chips: ['Irreversible']
  },
  crash_dumps: {
    id: 'crash_dumps',
    category: 'Cleaner',
    subcategory: 'General Clean',
    title: 'Crash Dumps & Minidumps',
    tier: 'caution',
    defaultSelected: false,
    plainSummary: 'Deletes Windows BSOD Minidumps, MEMORY.DMP, and user-mode CrashDumps.',
    expectedImpact: 'Can free hundreds of MB to several GB after system or application crashes.',
    sideEffects: 'Removes diagnostic memory dumps needed to debug recent BSODs or app crashes.',
    nativeMethod: 'Deletes *.dmp files in C:\\Windows\\Minidump and LocalAppData\\CrashDumps.',
    chips: ['Irreversible']
  },

  // System Clean
  software_distribution: {
    id: 'software_distribution',
    category: 'Cleaner',
    subcategory: 'System Clean',
    title: 'Windows Update Cache',
    tier: 'safe_recommended',
    defaultSelected: true,
    plainSummary: 'Removes already-downloaded Windows Update installer payloads after checking update service locks.',
    expectedImpact: 'Reclaims 500 MB–4 GB of stale update installers safely.',
    sideEffects: 'Locked payloads held by an active Windows Update install or pending reboot are skipped.',
    nativeMethod: 'Verifies wuauserv/UsoSvc/TrustedInstaller lock state, then clears SoftwareDistribution\\Download.',
    chips: []
  },
  delivery_optimization: {
    id: 'delivery_optimization',
    category: 'Cleaner',
    subcategory: 'System Clean',
    title: 'Delivery Optimization Cache',
    tier: 'safe_recommended',
    defaultSelected: true,
    plainSummary: 'Clears peer-to-peer Windows Store and Update delivery cache files.',
    expectedImpact: 'Frees unused cache files left behind by Store/Update downloads.',
    sideEffects: 'Minimal — Windows re-downloads chunks only if a paused install resumes.',
    nativeMethod: 'Clears DeliveryOptimization\\Cache in Windows ServiceProfiles.',
    chips: []
  },
  defender_scans: {
    id: 'defender_scans',
    category: 'Cleaner',
    subcategory: 'System Clean',
    title: 'Windows Defender Scan History',
    tier: 'optional',
    defaultSelected: false,
    plainSummary: 'Clears non-active Microsoft Defender historical scan logs (never disables Defender protection).',
    expectedImpact: 'Frees old Defender scan history log files.',
    sideEffects: 'Past Defender Protection History entries are cleared; active protection stays 100% enabled.',
    nativeMethod: 'Removes historical files inside ProgramData\\Microsoft\\Windows Defender\\Scans\\History.',
    chips: []
  },
  prefetch: {
    id: 'prefetch',
    category: 'Cleaner',
    subcategory: 'System Clean',
    title: 'Windows Prefetch',
    tier: 'caution',
    defaultSelected: false,
    plainSummary: 'Deletes Windows application launch prefetch hints (.pf). Modern SSDs already manage Prefetch automatically.',
    expectedImpact: 'Frees only a small amount of space (~10–80 MB) and is generally unnecessary on SSDs/NVMe.',
    sideEffects: 'First launch of frequently used apps may feel slightly slower while Windows rebuilds .pf traces.',
    nativeMethod: 'Removes *.pf files in C:\\Windows\\Prefetch.',
    chips: []
  },
  event_logs: {
    id: 'event_logs',
    category: 'Cleaner',
    subcategory: 'System Clean',
    title: 'Windows Event Logs',
    tier: 'caution',
    defaultSelected: false,
    plainSummary: 'Clears Application, System, and Security event log channels via wevtutil.',
    expectedImpact: 'Resets event log files to a clean baseline.',
    sideEffects: 'Permanently erases crash, hardware fault, and security audit history needed for troubleshooting.',
    nativeMethod: 'Executes wevtutil.exe cl on standard Windows event channels.',
    chips: ['Irreversible']
  },
  dism_cleanup: {
    id: 'dism_cleanup',
    category: 'Cleaner',
    subcategory: 'System Clean',
    title: 'DISM Component Store (WinSxS)',
    tier: 'optional',
    defaultSelected: false,
    plainSummary: 'Runs Microsoft DISM /StartComponentCleanup to safely prune superseded WinSxS components without breaking update uninstall.',
    expectedImpact: 'Reclaims genuinely reclaimable Backups & Disabled Features and Cache/Temp data.',
    sideEffects: 'May take 1–5 minutes. Shared Windows hardlinks shown by Explorer are never deleted.',
    nativeMethod: 'Runs dism.exe /Online /Cleanup-Image /StartComponentCleanup.',
    chips: ['Make Restore Point First']
  },
  dism_reset_base: {
    id: 'dism_reset_base',
    category: 'Cleaner',
    subcategory: 'System Clean',
    title: 'DISM Deep ResetBase (/ResetBase)',
    tier: 'advanced',
    defaultSelected: false,
    plainSummary: 'Runs DISM /StartComponentCleanup /ResetBase to purge all superseded component backups permanently.',
    expectedImpact: 'Maximizes WinSxS reclamation when Windows Update backup storage is large.',
    sideEffects: 'IRREVERSIBLE: Currently installed Windows Updates can no longer be uninstalled afterward.',
    nativeMethod: 'Runs dism.exe /Online /Cleanup-Image /StartComponentCleanup /ResetBase.',
    chips: ['Make Restore Point First', 'Irreversible', 'Reboot May Be Required']
  },

  // Browser Clean
  browser_cache: {
    id: 'browser_cache',
    category: 'Cleaner',
    subcategory: 'Browser Clean',
    title: 'Browser Web & GPU Cache',
    tier: 'safe_recommended',
    defaultSelected: true,
    plainSummary: 'Clears cached web images, scripts, and GPU shader caches without touching logins or bookmarks.',
    expectedImpact: 'Reclaims browser disk bloat while keeping every account signed in.',
    sideEffects: 'Sites reload fresh assets once on next visit. Close the browser first to unlock all files.',
    nativeMethod: 'Clears Cache, Code Cache, and GPUCache inside detected browser profiles.',
    chips: ['Close App First']
  },
  browser_history: {
    id: 'browser_history',
    category: 'Cleaner',
    subcategory: 'Browser Clean',
    title: 'Browser History',
    tier: 'caution',
    defaultSelected: false,
    plainSummary: 'Deletes visited URLs, search history databases, and top-site suggestions.',
    expectedImpact: 'Clears local browsing trail for privacy.',
    sideEffects: 'Address-bar autocomplete and recently closed/visited history are permanently erased.',
    nativeMethod: 'Removes History / places.sqlite databases while browser is closed.',
    chips: ['Close App First', 'Irreversible']
  },
  browser_cookies: {
    id: 'browser_cookies',
    category: 'Cleaner',
    subcategory: 'Browser Clean',
    title: 'Browser Cookies & Active Sessions',
    tier: 'caution',
    defaultSelected: false,
    plainSummary: 'Deletes site cookies and session tokens stored by the browser.',
    expectedImpact: 'Clears tracking cookies and stored site preferences.',
    sideEffects: 'SIGNS YOU OUT of websites, webmail, and 2FA remembered sessions.',
    nativeMethod: 'Removes Cookies / Network\\Cookies / cookies.sqlite databases.',
    chips: ['Close App First', 'Signs You Out', 'Irreversible']
  },

  // Storage Tools
  large_files: {
    id: 'large_files',
    category: 'Storage',
    subcategory: 'Large Files',
    title: 'Large File Scanner (>500 MB)',
    tier: 'caution',
    defaultSelected: false,
    plainSummary: 'Finds oversized files (>500 MB) in user folders; deletion permanently erases files.',
    expectedImpact: 'Helps identify forgotten ISOs, videos, or archives consuming gigabytes.',
    sideEffects: 'Permanent delete bypasses the Windows Recycle Bin and cannot be undone.',
    nativeMethod: 'User-mode directory scan + fs.unlink on confirmed paths.',
    chips: ['Irreversible']
  },
  duplicate_hunter: {
    id: 'duplicate_hunter',
    category: 'Storage',
    subcategory: 'Duplicate Hunter',
    title: 'Duplicate File Hunter (SHA-256 Verified)',
    tier: 'caution',
    defaultSelected: false,
    plainSummary: 'Matches files with identical byte sizes and SHA-256 hashes so extra copies can be deleted.',
    expectedImpact: 'Safely identifies exact bit-for-bit duplicate copies inside user folders.',
    sideEffects: 'Deleting a file bypasses the Recycle Bin; keep at least one original copy.',
    nativeMethod: 'Size pre-filter + streaming SHA-256 verification in user mode.',
    chips: ['Irreversible']
  },
  orphan_shortcuts: {
    id: 'orphan_shortcuts',
    category: 'Storage',
    subcategory: 'Orphans & Links',
    title: 'Orphan Shortcuts & Empty Temp Folders',
    tier: 'safe_recommended',
    defaultSelected: false,
    plainSummary: 'Finds broken .lnk shortcuts whose targets no longer exist and empty %TEMP% folders.',
    expectedImpact: 'Declutters Desktop and Start Menu dead shortcuts safely.',
    sideEffects: 'Network-mapped drive shortcuts whose target share is currently offline may appear broken.',
    nativeMethod: 'WScript.Shell .lnk target verification + bottom-up empty dir removal.',
    chips: []
  },

  // Optimizer
  ram_trim: {
    id: 'ram_trim',
    category: 'Optimizer',
    subcategory: 'Memory',
    title: 'RAM Working Set Trimmer',
    tier: 'optional',
    defaultSelected: false,
    plainSummary: 'Calls user-mode EmptyWorkingSet on idle non-protected background apps using least-privilege handles.',
    expectedImpact: 'Moves inactive app pages to Standby list; most helpful on <= 16 GB RAM or heavy multitasking.',
    sideEffects: 'Never run mid-game — protected games/anti-cheats & foreground window are skipped, and Windows normally manages Standby RAM automatically.',
    nativeMethod: 'sn_telemetry.exe --trim-ram (PROCESS_SET_QUOTA | PROCESS_QUERY_LIMITED_INFORMATION).',
    chips: []
  },
  drive_space: {
    id: 'drive_space',
    category: 'Optimizer',
    subcategory: 'Storage',
    title: 'Drive Storage Telemetry',
    tier: 'safe_recommended',
    defaultSelected: false,
    plainSummary: 'Read-only capacity and free-space breakdown for mounted drives.',
    expectedImpact: 'Zero system modifications; helps keep >= 15% free space on OS SSD/NVMe drives.',
    sideEffects: 'None (read-only telemetry).',
    nativeMethod: 'Read-only WMI Win32_LogicalDisk query.',
    chips: []
  },
  startup_apps: {
    id: 'startup_apps',
    category: 'Optimizer',
    subcategory: 'Startup Apps',
    title: 'Windows Boot Startup Registry',
    tier: 'caution',
    defaultSelected: false,
    plainSummary: 'Lists and removes auto-start Run registry entries across HKCU, HKLM, and WOW6432Node.',
    expectedImpact: 'Speeds up Windows logon and lowers idle background RAM.',
    sideEffects: 'Removing security, audio, or peripheral tray helpers stops their auto-launch at boot (backed up in Suite Config Ledger).',
    nativeMethod: 'Registry Run key enumeration + Suite Config Ledger baseline capture.',
    chips: ['Make Restore Point First']
  },
  services_panel: {
    id: 'services_panel',
    category: 'Optimizer',
    subcategory: 'Background Services',
    title: 'Background Services Optimizer',
    tier: 'caution',
    defaultSelected: false,
    plainSummary: 'Toggles non-critical Windows service startup modes with automatic Suite Config Ledger rollback.',
    expectedImpact: 'Reduces unnecessary background CPU/telemetry activity.',
    sideEffects: 'Disabling SysMain on mechanical HDDs hurts boot/app load speed; disabling Xbox services disables Xbox features.',
    nativeMethod: 'Set-Service StartupType + Suite Config Ledger baseline backup.',
    chips: ['Make Restore Point First']
  },

  // Individual Services
  DiagTrack: {
    id: 'DiagTrack',
    category: 'Optimizer',
    subcategory: 'Background Services',
    title: 'Connected User Experiences & Telemetry',
    tier: 'safe_recommended',
    defaultSelected: false,
    plainSummary: 'Windows diagnostic telemetry upload service.',
    expectedImpact: 'Reduces background telemetry disk/network chatter safely.',
    sideEffects: 'Windows Insider preview builds or optional feedback tools may prompt to re-enable diagnostics.',
    nativeMethod: 'Sets DiagTrack startup mode via Service Control Manager + Config Ledger.',
    chips: []
  },
  dmwappushservice: {
    id: 'dmwappushservice',
    category: 'Optimizer',
    subcategory: 'Background Services',
    title: 'WAP Push Message Routing Service',
    tier: 'safe_recommended',
    defaultSelected: false,
    plainSummary: 'Enterprise/MDM WAP push routing helper rarely needed on personal PCs.',
    expectedImpact: 'Removes minor unused background service overhead.',
    sideEffects: 'None on typical home/gaming PCs; leave enabled if PC is corporate MDM-managed.',
    nativeMethod: 'Sets dmwappushservice startup mode + Config Ledger.',
    chips: []
  },
  RetailDemo: {
    id: 'RetailDemo',
    category: 'Optimizer',
    subcategory: 'Background Services',
    title: 'Retail Demo Service',
    tier: 'safe_recommended',
    defaultSelected: false,
    plainSummary: 'Store kiosk retail demo mode service.',
    expectedImpact: 'Safely disables an unused store-display service.',
    sideEffects: 'None unless the PC is a retail store demo unit.',
    nativeMethod: 'Sets RetailDemo startup mode + Config Ledger.',
    chips: []
  },
  Fax: {
    id: 'Fax',
    category: 'Optimizer',
    subcategory: 'Background Services',
    title: 'Windows Fax Service',
    tier: 'safe_recommended',
    defaultSelected: false,
    plainSummary: 'Legacy telephone fax sending/receiving service.',
    expectedImpact: 'Safely disables unused legacy fax daemon.',
    sideEffects: 'Only needed if you actively use a physical fax modem.',
    nativeMethod: 'Sets Fax startup mode + Config Ledger.',
    chips: []
  },
  XblAuthManager: {
    id: 'XblAuthManager',
    category: 'Optimizer',
    subcategory: 'Background Services',
    title: 'Xbox Live Auth Manager',
    tier: 'caution',
    defaultSelected: false,
    plainSummary: 'Handles Xbox Live, PC Game Pass, and Microsoft Store game authentication.',
    expectedImpact: 'Saves minimal RAM only if you never use Xbox apps.',
    sideEffects: 'Breaks sign-in for Xbox App, PC Game Pass, Forza, Minecraft Bedrock, and Sea of Thieves.',
    nativeMethod: 'Sets XblAuthManager startup mode + Config Ledger.',
    chips: ['Make Restore Point First']
  },
  XboxGipSvc: {
    id: 'XboxGipSvc',
    category: 'Optimizer',
    subcategory: 'Background Services',
    title: 'Xbox Accessory Management Service',
    tier: 'caution',
    defaultSelected: false,
    plainSummary: 'Manages Xbox wireless/USB controllers and Xbox headset accessories.',
    expectedImpact: 'Negligible RAM difference when idle.',
    sideEffects: 'Xbox controllers or wireless adapters may stop functioning if disabled.',
    nativeMethod: 'Sets XboxGipSvc startup mode + Config Ledger.',
    chips: []
  },
  SysMain: {
    id: 'SysMain',
    category: 'Optimizer',
    subcategory: 'Background Services',
    title: 'SysMain (Superfetch)',
    tier: 'optional',
    defaultSelected: false,
    plainSummary: 'Preloads frequently used apps into standby RAM. Beneficial on HDDs; optional on fast NVMe SSDs.',
    expectedImpact: 'Can lower background disk bursts on some SSD rigs; keep enabled on HDD systems.',
    sideEffects: 'Disabling on a mechanical HDD noticeably slows Windows boot and application launch times.',
    nativeMethod: 'Sets SysMain startup mode + Config Ledger.',
    chips: []
  },

  // Debloater & Gaming Ultra
  gaming_ultra: {
    id: 'gaming_ultra',
    category: 'Debloater',
    subcategory: 'Gaming Ultra Mode',
    title: 'Gaming Ultra Mode',
    tier: 'caution',
    defaultSelected: false,
    plainSummary: 'Activates high-performance power plan (0% core parking), trims idle RAM once, and pauses background DVR/throttling.',
    expectedImpact: 'Maximizes CPU boost responsiveness and reduces background frame-time spikes during gaming.',
    sideEffects: 'Increases power draw, heat, and fan speed — not recommended when running a laptop on battery.',
    nativeMethod: 'powercfg + registry gaming policy + Suite Config Ledger reversible baseline.',
    chips: ['Make Restore Point First']
  },
  telemetry: {
    id: 'telemetry',
    category: 'Debloater',
    subcategory: 'Privacy',
    title: 'Windows Diagnostic Telemetry & DiagTrack',
    tier: 'safe_recommended',
    defaultSelected: false,
    plainSummary: 'Sets AllowTelemetry to Security/Minimal and reduces background diagnostic collection.',
    expectedImpact: 'Cuts background telemetry uploads and CPU wakeups.',
    sideEffects: 'Some optional Windows Feedback Hub features become limited. Fully reversible.',
    nativeMethod: 'Registry DataCollection policy + DiagTrack service + Config Ledger.',
    chips: []
  },
  bing_search: {
    id: 'bing_search',
    category: 'Debloater',
    subcategory: 'UI & Privacy',
    title: 'Start Menu Bing Web Search & Ads',
    tier: 'safe_recommended',
    defaultSelected: false,
    plainSummary: 'Disables web Bing results and suggested ads inside the Windows Start Menu search box.',
    expectedImpact: 'Makes Start Menu app/file search faster and cleaner.',
    sideEffects: 'Start Menu will search local apps/files only instead of querying Bing.',
    nativeMethod: 'HKCU\\Software\\Policies\\Microsoft\\Windows\\Explorer DisableSearchBoxSuggestions.',
    chips: []
  },
  game_dvr: {
    id: 'game_dvr',
    category: 'Debloater',
    subcategory: 'Gaming',
    title: 'Game DVR Background Recording',
    tier: 'safe_recommended',
    defaultSelected: false,
    plainSummary: 'Turns off background Xbox Game DVR shadow screen recording.',
    expectedImpact: 'Reduces GPU encoder overhead and micro-stutter in games.',
    sideEffects: 'Built-in Win+Alt+G background clip recording is disabled (use OBS/ShadowPlay instead).',
    nativeMethod: 'GameConfigStore & GameDVR registry policies + Config Ledger.',
    chips: []
  },
  delivery_optimization_tweak: {
    id: 'delivery_optimization_tweak',
    category: 'Debloater',
    subcategory: 'Network',
    title: 'Delivery Optimization P2P Uploads',
    tier: 'safe_recommended',
    defaultSelected: false,
    plainSummary: 'Stops Windows Update from uploading update chunks to other internet PCs (HTTP-only downloads).',
    expectedImpact: 'Saves upload bandwidth and prevents ping spikes while gaming.',
    sideEffects: 'Downloads come directly from Microsoft CDN instead of peer PCs.',
    nativeMethod: 'DeliveryOptimization DODownloadMode registry policy + Config Ledger.',
    chips: []
  },
  consumer_features: {
    id: 'consumer_features',
    category: 'Debloater',
    subcategory: 'Privacy',
    title: 'Automatic Suggested Apps & Cloud Bloatware',
    tier: 'safe_recommended',
    defaultSelected: false,
    plainSummary: 'Prevents Windows from silently installing promoted Store apps and Start suggestions.',
    expectedImpact: 'Keeps the Start Menu clean across feature updates.',
    sideEffects: 'Fully reversible; Microsoft Store manual installs still work normally.',
    nativeMethod: 'CloudContent DisableWindowsConsumerFeatures policy + Config Ledger.',
    chips: []
  },
  hibernation: {
    id: 'hibernation',
    category: 'Debloater',
    subcategory: 'Storage',
    title: 'Hibernation Storage Reclamation (hiberfil.sys)',
    tier: 'caution',
    defaultSelected: false,
    plainSummary: 'Disables Windows Hibernation (powercfg /hibernate off) to delete C:\\hiberfil.sys.',
    expectedImpact: 'Reclaims the exact current hiberfil.sys size on C: (typically 4–32 GB).',
    sideEffects: 'Disables Windows Fast Startup and prevents laptops from hibernating on critical battery.',
    nativeMethod: 'powercfg.exe /hibernate off/on + Config Ledger.',
    chips: ['Make Restore Point First']
  },
  ultimate_power: {
    id: 'ultimate_power',
    category: 'Debloater',
    subcategory: 'Power & CPU',
    title: 'Ultimate Performance Power Plan',
    tier: 'optional',
    defaultSelected: false,
    plainSummary: 'Switches active Windows power scheme to Ultimate/High Performance to minimize core-parking latency.',
    expectedImpact: 'Eliminates CPU frequency ramp lag on desktops.',
    sideEffects: 'Higher idle wattage, heat, and shorter battery runtime on laptops.',
    nativeMethod: 'powercfg.exe /setactive + Config Ledger.',
    chips: []
  },
  visual_fx: {
    id: 'visual_fx',
    category: 'Debloater',
    subcategory: 'UI & Latency',
    title: 'UI Desktop & Window Animation Snappiness',
    tier: 'safe_recommended',
    defaultSelected: false,
    plainSummary: 'Removes sluggish menu fade/slide delays while keeping ClearType smooth fonts intact.',
    expectedImpact: 'Makes Windows Explorer menus and window switching feel instant.',
    sideEffects: 'Minimal — purely cosmetic animation reduction, fully reversible.',
    nativeMethod: 'UserPreferencesMask / VisualFXSetting registry + Config Ledger.',
    chips: []
  },
  ntfs_speed: {
    id: 'ntfs_speed',
    category: 'Debloater',
    subcategory: 'Storage',
    title: 'NTFS 8.3 Name & Last-Access Debloat',
    tier: 'optional',
    defaultSelected: false,
    plainSummary: 'Skips legacy MS-DOS 8.3 short filenames and unnecessary directory last-access timestamp writes.',
    expectedImpact: 'Reduces NTFS metadata write overhead on large file operations.',
    sideEffects: 'Very old 16-bit DOS installers expecting 8.3 names may require reverting this tweak.',
    nativeMethod: 'fsutil behavior set disable8dot3 / disablelastaccess + Config Ledger.',
    chips: ['Reboot May Be Required']
  },
  network_throttling: {
    id: 'network_throttling',
    category: 'Debloater',
    subcategory: 'Network',
    title: 'Windows Network Gaming Throttling Index',
    tier: 'optional',
    defaultSelected: false,
    plainSummary: 'Raises Windows Multimedia Class Scheduler NetworkThrottlingIndex to prevent background packet throttling.',
    expectedImpact: 'Improves sustained throughput during multimedia/gaming sessions.',
    sideEffects: 'Reversible via Suite Config Ledger.',
    nativeMethod: 'Multimedia\\SystemProfile NetworkThrottlingIndex + Config Ledger.',
    chips: ['Reboot May Be Required']
  },

  // Apps & Winget
  app_uninstaller: {
    id: 'app_uninstaller',
    category: 'Apps',
    subcategory: 'App Uninstaller',
    title: 'Deep Application Uninstaller & Residue Sweeper',
    tier: 'caution',
    defaultSelected: false,
    plainSummary: 'Runs the app’s built-in uninstaller first, then scans AppData, ProgramData, and Registry for leftover files.',
    expectedImpact: 'Thoroughly removes unwanted programs without leaving orphaned bloat.',
    sideEffects: 'Review checked leftovers carefully — Moderate/Advanced scans can include user config folders.',
    nativeMethod: 'Native MSI/EXE/AppX uninstaller + guarded leftover scan.',
    chips: ['Make Restore Point First', 'Close App First']
  },
  winget_updates: {
    id: 'winget_updates',
    category: 'Apps',
    subcategory: 'App Updates (Winget)',
    title: 'App Updates (Winget — Stable Only)',
    tier: 'safe_recommended',
    defaultSelected: false,
    plainSummary: 'Scans installed apps via winget.exe, permanently blocks unstable/beta/preview channels, and guards protected launchers & flagged releases.',
    expectedImpact: 'Keeps verified 3rd-party apps and runtimes securely patched with one click.',
    sideEffects: 'Running apps should be closed before updating; drivers and flagged releases require explicit confirmation.',
    nativeMethod: 'winget.exe upgrade --id <id> --exact (with pre-flight advisory, pin & lock checks).',
    chips: ['Close App First']
  },
  winget_third_party: {
    id: 'winget_third_party',
    category: 'Apps',
    subcategory: 'App Updates (Winget)',
    title: '3rd-Party Apps & Tools',
    tier: 'safe_recommended',
    defaultSelected: true,
    plainSummary: 'Standard stable desktop applications (browsers, utilities, media tools).',
    expectedImpact: 'Applies security & stability patches cleanly.',
    sideEffects: 'Close the app if currently open so installer files are not locked.',
    nativeMethod: 'winget.exe upgrade --exact --silent',
    chips: []
  },
  winget_system_runtime: {
    id: 'winget_system_runtime',
    category: 'Apps',
    subcategory: 'App Updates (Winget)',
    title: 'System & Runtimes',
    tier: 'safe_recommended',
    defaultSelected: true,
    plainSummary: 'Official Microsoft VC++ Redistributables, .NET runtimes, WebView2, Terminal, and PowerShell.',
    expectedImpact: 'Keeps core Windows runtime dependencies patched and compatible.',
    sideEffects: 'Some runtime updates may request a reboot to replace in-use DLLs.',
    nativeMethod: 'winget.exe upgrade --exact --silent',
    chips: ['Reboot May Be Required']
  },
  winget_drivers_hardware: {
    id: 'winget_drivers_hardware',
    category: 'Apps',
    subcategory: 'App Updates (Winget)',
    title: 'Drivers & Hardware Suites',
    tier: 'caution',
    defaultSelected: false,
    plainSummary: 'GPU, chipset, audio, and peripheral software suites (NVIDIA, AMD, Intel, Realtek, Logitech, Razer, etc.).',
    expectedImpact: 'Unchecked by default — fresh driver builds can occasionally introduce game stutters or crashes.',
    sideEffects: 'Review vendor release notes, create a Restore Point first, and use Interactive mode.',
    nativeMethod: 'winget.exe upgrade --exact --interactive',
    chips: ['Make Restore Point First', 'Interactive Installer', 'Reboot May Be Required']
  },
  winget_games_launchers: {
    id: 'winget_games_launchers',
    category: 'Apps',
    subcategory: 'App Updates (Winget)',
    title: 'Games & Launchers',
    tier: 'caution',
    defaultSelected: false,
    plainSummary: 'Self-updating game storefronts & launchers (Steam, Epic, Battle.net, EA, Ubisoft, GOG).',
    expectedImpact: 'Unchecked by default because launchers update themselves cleanly on startup.',
    sideEffects: 'Anti-cheat services are permanently hard-blocked from modification.',
    nativeMethod: 'winget.exe upgrade (guarded by anticheat-guard).',
    chips: ['Close App First']
  },
  maintenance_scheduler: {
    id: 'maintenance_scheduler',
    category: 'Apps',
    subcategory: 'Maintenance Scheduler',
    title: 'Automated Silent Maintenance Task',
    tier: 'safe_recommended',
    defaultSelected: false,
    plainSummary: 'Registers a limited-privilege Windows Scheduled Task that sweeps %TEMP% and trims idle RAM only when no fullscreen app or game is active.',
    expectedImpact: 'Keeps temp bloat low automatically with 0% idle CPU when inactive.',
    sideEffects: 'Automatically skips RAM trimming whenever a fullscreen app or protected game is running.',
    nativeMethod: 'Windows Task Scheduler (Limited RunLevel) + ProgramData ACL enforcement.',
    chips: []
  },

  // Network
  network_sockets: {
    id: 'network_sockets',
    category: 'Network',
    subcategory: 'Socket Guard',
    title: 'Active Connections & Socket Inspector',
    tier: 'safe_recommended',
    defaultSelected: false,
    plainSummary: 'Read-only inspection of active TCP sockets, digital signatures, and process paths.',
    expectedImpact: 'Identifies suspicious outbound connections without altering system files.',
    sideEffects: 'None while inspecting; OS Core processes are strictly locked against termination.',
    nativeMethod: 'Get-NetTCPConnection + Authenticode signature inspection.',
    chips: []
  },
  network_kill: {
    id: 'network_kill',
    category: 'Network',
    subcategory: 'Socket Guard',
    title: 'Terminate Socket Process',
    tier: 'caution',
    defaultSelected: false,
    plainSummary: 'Terminates a selected non-protected process owning an active network socket.',
    expectedImpact: 'Immediately cuts off an unwanted or hung background process.',
    sideEffects: 'Unsaved work inside that process will be lost.',
    nativeMethod: 'taskkill /PID <pid> (refuses OS core & anti-cheat/protected apps).',
    chips: []
  },
  network_block: {
    id: 'network_block',
    category: 'Network',
    subcategory: 'Socket Guard',
    title: 'Block & Prevent Executable (Quarantine)',
    tier: 'advanced',
    defaultSelected: false,
    plainSummary: 'Terminates the target executable, applies an NTFS execute-deny ACL, and adds Windows Defender Firewall block rules.',
    expectedImpact: 'Prevents unwanted or suspicious software from relaunching or phoning home.',
    sideEffects: 'Blocked executable cannot launch until you click RE-ENABLE (FALSE POSITIVE).',
    nativeMethod: 'NTFS Deny ACL + Windows Firewall outbound/inbound rule + Quarantine Policy.',
    chips: ['Make Restore Point First']
  },
  network_app_bandwidth: {
    id: 'network_app_bandwidth',
    category: 'Network',
    subcategory: 'Per-App Bandwidth',
    title: 'Live Per-App Bandwidth (User-Mode ETW)',
    tier: 'optional',
    defaultSelected: false,
    plainSummary: 'Opt-in user-mode Microsoft-Windows-Kernel-Network ETW session showing live per-PID download/upload rates.',
    expectedImpact: 'Consumes 0% CPU when turned off; stops immediately when you leave Socket Guard.',
    sideEffects: 'Requires Administrator or Performance Log Users privilege.',
    nativeMethod: 'sn_telemetry.exe user-mode ETW Kernel-Network session.',
    chips: []
  },
  network_wifi_keys: {
    id: 'network_wifi_keys',
    category: 'Network',
    subcategory: 'Wi-Fi Key Viewer',
    title: 'Saved Wi-Fi Key Viewer (Opt-In)',
    tier: 'safe_recommended',
    defaultSelected: false,
    plainSummary: 'Lists saved Wi-Fi SSIDs with passwords hidden by default; exports a single key only when you click Reveal Key.',
    expectedImpact: 'Safely inspect or copy a forgotten Wi-Fi passphrase without bulk password dumping.',
    sideEffects: 'Temporary netsh XML export is immediately cleaned up after reading.',
    nativeMethod: 'netsh wlan export profile (single SSID on click) + instant temp cleanup.',
    chips: []
  },
  network_repair_flushdns: {
    id: 'network_repair_flushdns',
    category: 'Network',
    subcategory: 'Adapter & IP Repairs',
    title: 'Flush DNS Resolver Cache',
    tier: 'safe_recommended',
    defaultSelected: false,
    plainSummary: 'Clears stale Windows DNS lookup cache entries without disconnecting your internet.',
    expectedImpact: 'Fixes outdated website IP lookups immediately.',
    sideEffects: 'None — fresh DNS entries re-populate automatically.',
    nativeMethod: 'ipconfig /flushdns',
    chips: []
  },
  network_repair_renewip: {
    id: 'network_repair_renewip',
    category: 'Network',
    subcategory: 'Adapter & IP Repairs',
    title: 'Release & Renew IP Address',
    tier: 'optional',
    defaultSelected: false,
    plainSummary: 'Drops the current DHCP lease and requests a fresh local IP from your router.',
    expectedImpact: 'Fixes local IP conflicts and stale gateway routes.',
    sideEffects: 'Drops active internet/downloads for ~3–5 seconds during DHCP renewal.',
    nativeMethod: 'ipconfig /release && ipconfig /renew',
    chips: []
  },
  network_repair_winsock: {
    id: 'network_repair_winsock',
    category: 'Network',
    subcategory: 'Adapter & IP Repairs',
    title: 'Reset Winsock Catalog',
    tier: 'caution',
    defaultSelected: false,
    plainSummary: 'Resets Windows Winsock LSP/catalog bindings to default clean state.',
    expectedImpact: 'Repairs corrupt VPN/proxy socket hooks that block internet access.',
    sideEffects: 'Custom VPN or proxy Winsock filters may need repairing; Windows requires a reboot to complete.',
    nativeMethod: 'netsh winsock reset',
    chips: ['Make Restore Point First', 'Reboot Required']
  },
  network_repair_tcpip: {
    id: 'network_repair_tcpip',
    category: 'Network',
    subcategory: 'Adapter & IP Repairs',
    title: 'Reset TCP/IP Protocol Stack',
    tier: 'caution',
    defaultSelected: false,
    plainSummary: 'Rewrites core Windows TCP/IP stack parameters back to factory defaults.',
    expectedImpact: 'Fixes stubborn protocol corruption and broken static routes.',
    sideEffects: 'Resets custom adapter IP/TCP registry tuning; reboot required to take full effect.',
    nativeMethod: 'netsh int ip reset',
    chips: ['Make Restore Point First', 'Reboot Required']
  },
  network_repair_arp: {
    id: 'network_repair_arp',
    category: 'Network',
    subcategory: 'Adapter & IP Repairs',
    title: 'Clear ARP Address Cache',
    tier: 'safe_recommended',
    defaultSelected: false,
    plainSummary: 'Flushes local MAC-to-IP ARP entries so Windows re-discovers LAN devices.',
    expectedImpact: 'Resolves stale router/LAN MAC conflicts instantly.',
    sideEffects: 'None — ARP entries rebuild within milliseconds.',
    nativeMethod: 'netsh interface ip delete arpcache',
    chips: []
  },
  network_repair_firewall: {
    id: 'network_repair_firewall',
    category: 'Network',
    subcategory: 'Adapter & IP Repairs',
    title: 'Reset Windows Firewall',
    tier: 'advanced',
    defaultSelected: false,
    plainSummary: 'Resets Windows Defender Firewall rules back to default policy.',
    expectedImpact: 'Clears broken or conflicting firewall rules.',
    sideEffects: 'Removes custom app allow/block rules you added manually.',
    nativeMethod: 'netsh advfirewall reset',
    chips: ['Make Restore Point First', 'Irreversible']
  },

  // Security / DNS & Checkpoints
  dns_doh: {
    id: 'dns_doh',
    category: 'Security',
    subcategory: 'DNS & DoH Shield',
    title: 'Windows 11 Native DNS-over-HTTPS (DoH)',
    tier: 'safe_recommended',
    defaultSelected: false,
    plainSummary: 'Configures adapter DNS resolvers and enables encrypted DoH templates while capturing original DHCP/DNS in Suite Config Ledger.',
    expectedImpact: 'Encrypts DNS queries against ISP snooping and improves lookup reliability.',
    sideEffects: 'Captive portals (hotel/airport Wi-Fi) may require clicking REVERT TO DHCP temporarily.',
    nativeMethod: 'Set-DnsClientServerAddress + Windows 11 Add-DnsClientDohServerAddress + Config Ledger.',
    chips: []
  },
  dns_leak_audit: {
    id: 'dns_leak_audit',
    category: 'Security',
    subcategory: 'DNS Leak Audit',
    title: 'OS-Resolver Zero-Leak Audit',
    tier: 'safe_recommended',
    defaultSelected: false,
    plainSummary: 'Sends nonce probes through the live Windows OS stub resolver (bash.ws, test.nextdns.io, whoami.ds.akahelp.net) to verify actual egress DNS servers.',
    expectedImpact: 'Proves whether DNS traffic uses encrypted DoH or leaks to your ISP over UDP 53.',
    sideEffects: 'Read-only diagnostic probe; reveals whether AllowFallbackToUdp is enabled.',
    nativeMethod: 'OS stub DNS echo probes + Win11 DoH registry inspection.',
    chips: []
  },
  dns_custom_profiles: {
    id: 'dns_custom_profiles',
    category: 'Security',
    subcategory: 'Private DNS Profiles',
    title: 'Private & Custom DoH Profiles',
    tier: 'optional',
    defaultSelected: false,
    plainSummary: 'Stores custom NextDNS, Control D, or AdGuard DoH profiles locally with SSRF-validated Linked IP updates.',
    expectedImpact: 'Lets you switch encrypted ad-blocking/privacy profiles with 1 click.',
    sideEffects: 'Custom DNS blocklists can block specific trackers or domains depending on your profile rules.',
    nativeMethod: 'Local profile store + strict HTTPS DoH template validation.',
    chips: []
  },
  checkpoints_restore_point: {
    id: 'checkpoints_restore_point',
    category: 'Security',
    subcategory: 'System Restore Points',
    title: 'Windows System Restore Checkpoints',
    tier: 'safe_recommended',
    defaultSelected: false,
    plainSummary: 'Creates and inspects native Windows Shadow Copy restore points before risky system modifications.',
    expectedImpact: 'Provides an OS-level safety net to roll back drivers, registry hives, and system files.',
    sideEffects: 'Requires System Protection enabled on C: and Administrator rights.',
    nativeMethod: 'WMI SystemRestore / Checkpoint-Computer + rstrui.exe.',
    chips: []
  },
  checkpoints_config_ledger: {
    id: 'checkpoints_config_ledger',
    category: 'Security',
    subcategory: 'Suite Config Ledger',
    title: 'Suite Config Ledger & Instant Rollback',
    tier: 'safe_recommended',
    defaultSelected: false,
    plainSummary: 'Records the immutable pre-suite baseline state on first modification so any single tweak can be reverted cleanly.',
    expectedImpact: 'Gives exact visibility into what SkullNeel’s PC Suite changed vs your original Windows settings.',
    sideEffects: 'Individual reverts restore that single entry immediately without rebooting.',
    nativeMethod: 'Atomic JSON ledger (suite_config_ledger.json + .bak recovery).',
    chips: []
  },
  checkpoints_revert_all: {
    id: 'checkpoints_revert_all',
    category: 'Security',
    subcategory: 'Revert All Suite Changes',
    title: 'Guarded Revert All Suite Changes',
    tier: 'caution',
    defaultSelected: false,
    plainSummary: 'Previews a dry-run rollback plan first, then restores every tracked reversible change back to its pre-suite original state.',
    expectedImpact: 'Cleanly returns Windows services, debloaters, DNS, and Gaming Ultra settings to their initial baselines.',
    sideEffects: 'Non-reversible items (such as removed startup shortcuts) are listed as manual-only and skipped safely.',
    nativeMethod: 'revertAllSuiteChanges({ dryRun: true }) -> sequential revertLedgerEntry().',
    chips: ['Make Restore Point First']
  }
};

// Map network repair action IDs from useNetworkTroubleshooter to metadata IDs
export const NETWORK_ACTION_META_MAP = {
  flushdns: 'network_repair_flushdns',
  renewip: 'network_repair_renewip',
  resetwinsock: 'network_repair_winsock',
  resettcpip: 'network_repair_tcpip',
  cleararp: 'network_repair_arp',
  resetfirewall: 'network_repair_firewall'
};

let cachedSafetyMetadata = null;
let safetyPromise = null;
let cachedRigProfile = null;
let rigPromise = null;

export async function fetchSafetyMetadataOnce() {
  if (cachedSafetyMetadata) return cachedSafetyMetadata;
  if (!safetyPromise) {
    safetyPromise = Promise.resolve(window.electronAPI?.getSafetyMetadata?.())
      .then((res) => {
        if (res && typeof res === 'object' && res.entries) {
          cachedSafetyMetadata = res;
        }
        return cachedSafetyMetadata;
      })
      .catch(() => null)
      .finally(() => {
        safetyPromise = null;
      });
  }
  return safetyPromise;
}

export async function fetchRigProfileOnce(forceRefresh = false) {
  if (cachedRigProfile && !forceRefresh) return cachedRigProfile;
  if (!rigPromise || forceRefresh) {
    const currentPromise = Promise.resolve(window.electronAPI?.getRigProfile?.())
      .then((res) => {
        if (rigPromise === currentPromise && res && typeof res === 'object') {
          cachedRigProfile = res;
        }
        return cachedRigProfile;
      })
      .catch(() => null)
      .finally(() => {
        if (rigPromise === currentPromise) {
          rigPromise = null;
        }
      });
    rigPromise = currentPromise;
  }
  return rigPromise;
}

export function isHddRig(rigProfile) {
  if (!rigProfile || typeof rigProfile !== 'object') return false;
  if (rigProfile.hasHdd === true) return true;
  if (Array.isArray(rigProfile.storage)) {
    return rigProfile.storage.some(d => d?.isHdd === true || String(d?.mediaType || '').toUpperCase() === 'HDD');
  }
  return false;
}

export function isLaptopRig(rigProfile) {
  if (!rigProfile || typeof rigProfile !== 'object') return false;
  if (rigProfile.chassis?.isLaptop === true) return true;
  if (String(rigProfile.chassis?.formFactor || '').toLowerCase() === 'laptop') return true;
  return Boolean(rigProfile.power?.hasBattery);
}

export function isOnBatteryRig(rigProfile) {
  return Boolean(rigProfile?.power?.onBattery);
}

export function getRigRamGB(rigProfile, sysStats) {
  const fromRig = Number(rigProfile?.ram?.totalGB);
  if (Number.isFinite(fromRig) && fromRig > 0) return Math.round(fromRig);
  const fromStats = Number(sysStats?.totalMemGB);
  if (Number.isFinite(fromStats) && fromStats > 0) return Math.round(fromStats);
  return null;
}

export function getRamTrimRigGuidance(rigProfile, sysStats) {
  const ramGB = getRigRamGB(rigProfile, sysStats);
  const isLaptop = isLaptopRig(rigProfile);
  if (ramGB !== null && ramGB <= 8) {
    return {
      headline: `${ramGB} GB RAM Detected — Useful Between Heavy Tasks`,
      detail: `On ${ramGB} GB systems, trimming idle background working sets frees headroom before launching heavy apps. Avoid trimming while a game is actively running.`
    };
  }
  if (ramGB !== null && ramGB <= 16) {
    return {
      headline: `${ramGB} GB RAM Detected — Optional Between Sessions`,
      detail: `Windows Standby List handles normal ${ramGB} GB multitasking well, but manual trimming can reclaim idle browser/launcher bloat before starting heavy workloads.`
    };
  }
  if (ramGB !== null && ramGB > 16) {
    return {
      headline: `${ramGB} GB RAM Detected — Mostly Unnecessary`,
      detail: `With ${ramGB} GB installed, Windows keeps cached pages in Standby RAM intentionally for instant app switching. Trimming is optional and unnecessary during gaming${isLaptop ? ' or battery use' : ''}.`
    };
  }
  return {
    headline: 'Optional Idle Memory Reclamation',
    detail: 'Windows automatically moves unused working sets to Standby memory when needed. Only trim between heavy tasks — never while gaming.'
  };
}

export function resolveSafetyEntry(id, { safetyMetadata, inlineItem, rigProfile, fallback } = {}) {
  const entries = safetyMetadata?.entries || {};
  const fallbackBase = FALLBACK_SAFETY_ENTRIES[id] || {};
  const registryEntry = entries[id] || {};
  const inlineSafety = (inlineItem?.safety && typeof inlineItem.safety === 'object') ? inlineItem.safety : {};

  const mergedChips = new Set([
    ...(Array.isArray(fallbackBase.chips) ? fallbackBase.chips : []),
    ...(Array.isArray(registryEntry.chips) ? registryEntry.chips : []),
    ...(Array.isArray(inlineSafety.chips) ? inlineSafety.chips : []),
    ...(Array.isArray(inlineItem?.chips) ? inlineItem.chips : []),
    ...(Array.isArray(fallback?.chips) ? fallback.chips : [])
  ]);

  let tier =
    inlineItem?.tier ||
    inlineSafety.tier ||
    registryEntry.tier ||
    fallbackBase.tier ||
    fallback?.tier ||
    'optional';

  let plainSummary =
    inlineSafety.plainSummary ||
    registryEntry.plainSummary ||
    fallbackBase.plainSummary ||
    fallback?.plainSummary ||
    inlineItem?.description ||
    '';

  let expectedImpact =
    inlineSafety.expectedImpact ||
    registryEntry.expectedImpact ||
    fallbackBase.expectedImpact ||
    fallback?.expectedImpact ||
    '';

  let sideEffects =
    inlineSafety.sideEffects ||
    registryEntry.sideEffects ||
    fallbackBase.sideEffects ||
    fallback?.sideEffects ||
    '';

  const nativeMethod =
    inlineSafety.nativeMethod ||
    registryEntry.nativeMethod ||
    fallbackBase.nativeMethod ||
    fallback?.nativeMethod ||
    '';

  const defaultSelected =
    typeof inlineItem?.defaultSelected === 'boolean'
      ? inlineItem.defaultSelected
      : typeof inlineSafety.defaultSelected === 'boolean'
      ? inlineSafety.defaultSelected
      : typeof registryEntry.defaultSelected === 'boolean'
      ? registryEntry.defaultSelected
      : typeof fallbackBase.defaultSelected === 'boolean'
      ? fallbackBase.defaultSelected
      : Boolean(fallback?.defaultSelected);

  // Dynamic rig-aware enrichments
  const hasHdd = isHddRig(rigProfile);
  const isLaptop = isLaptopRig(rigProfile);
  const onBattery = isOnBatteryRig(rigProfile);

  if (id === 'SysMain' && hasHdd) {
    tier = 'caution';
    mergedChips.add('HDD Detected — Keep Enabled');
    sideEffects = 'Mechanical HDD detected on this PC: disabling SysMain significantly slows boot and app loading.';
  }

  if ((id === 'hibernation' || id === 'gaming_ultra' || id === 'ultimate_power') && (isLaptop || onBattery)) {
    mergedChips.add('Laptop / Battery Impact');
    if (id === 'hibernation') {
      sideEffects = 'Laptop/battery detected: disabling hibernation prevents automatic hibernate on critical battery and breaks Fast Startup.';
    } else if (onBattery) {
      sideEffects = 'Running on battery right now: Ultimate Performance & 0% core parking increase heat, fan noise, and battery drain.';
    }
  }

  if (inlineItem?.rigAdvisory) {
    sideEffects = sideEffects ? `${inlineItem.rigAdvisory} ${sideEffects}` : inlineItem.rigAdvisory;
  }

  return {
    id,
    title: inlineSafety.title || registryEntry.title || fallbackBase.title || fallback?.title || inlineItem?.name || inlineItem?.displayName || id,
    tier,
    defaultSelected,
    plainSummary,
    expectedImpact,
    sideEffects,
    nativeMethod,
    chips: Array.from(mergedChips).filter(Boolean)
  };
}

export function classifyWingetFallback(pkg) {
  if (!pkg || typeof pkg !== 'object') return 'third_party';
  if (pkg.category && ['third_party', 'system_runtime', 'drivers_hardware', 'games_launchers'].includes(pkg.category)) {
    return pkg.category;
  }
  const id = String(pkg.id || '').toLowerCase();
  const name = String(pkg.name || '').toLowerCase();
  const combined = `${id} ${name}`;

  if (/(steam|epicgames|riotgames|blizzard|battle\.net|electronicarts|ea\.app|ubisoft|gog\.galaxy|playnite|xbox|minecraft|roblox)/.test(combined) || pkg.protected) {
    return 'games_launchers';
  }
  if (/(nvidia|amd\.|radeon|intel\.|realtek|razer|logitech|corsair|steelseries|asus|msi\.|gigabyte|driver|geforce|adrenalin|chipset)/.test(combined)) {
    return 'drivers_hardware';
  }
  if (/^(microsoft\.|windows\.)/.test(id) || /(vcredist|visual c\+\+|\.net|dotnet|webview2|terminal|powershell|directx|appinstaller)/.test(combined)) {
    return 'system_runtime';
  }
  return 'third_party';
}

export function useSafetyAndRig() {
  const [safetyMetadata, setSafetyMetadata] = useState(() => cachedSafetyMetadata);
  const [rigProfile, setRigProfile] = useState(() => cachedRigProfile);

  useEffect(() => {
    let mounted = true;
    fetchSafetyMetadataOnce().then((res) => {
      if (mounted && res) setSafetyMetadata(res);
    });
    fetchRigProfileOnce(false).then((res) => {
      if (mounted && res) setRigProfile(res);
    });
    return () => {
      mounted = false;
    };
  }, []);

  const refreshRigProfile = useCallback(async () => {
    const res = await fetchRigProfileOnce(true);
    if (res) setRigProfile(res);
    return res;
  }, []);

  const resolveSafety = useCallback(
    (id, inlineItem = null, fallback = null) =>
      resolveSafetyEntry(id, { safetyMetadata, inlineItem, rigProfile, fallback }),
    [safetyMetadata, rigProfile]
  );

  return {
    safetyMetadata,
    rigProfile,
    refreshRigProfile,
    resolveSafety
  };
}
