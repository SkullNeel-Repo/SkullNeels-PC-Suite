const TIERS = Object.freeze({
  safe_recommended: {
    id: 'safe_recommended',
    label: 'Safe & Recommended',
    shortLabel: 'Safe',
    order: 1,
    description: 'Low-risk maintenance with no unintended loss of settings, logins, or troubleshooting history.'
  },
  optional: {
    id: 'optional',
    label: 'Optional',
    shortLabel: 'Optional',
    order: 2,
    description: 'Safe to run when desired, but unchecked by default because it is situational, slower, or clears convenience caches.'
  },
  caution: {
    id: 'caution',
    label: 'Caution',
    shortLabel: 'Caution',
    order: 3,
    description: 'Can remove recoverable data, sign you out, alter system behavior, or reduce compatibility; review advisories first.'
  },
  advanced: {
    id: 'advanced',
    label: 'Advanced',
    shortLabel: 'Advanced',
    order: 4,
    description: 'Irreversible or deep OS/firewall modifications meant only for experienced users who understand the tradeoffs.'
  }
});

const ADVISORY_CHIPS = Object.freeze({
  MAKE_RESTORE_POINT_FIRST: 'Make Restore Point First',
  CLOSE_APP_FIRST: 'Close App First',
  REBOOT_REQUIRED: 'Reboot Required',
  REBOOT_MAY_BE_REQUIRED: 'Reboot May Be Required',
  SIGNS_YOU_OUT: 'Signs You Out',
  LAPTOP_BATTERY_IMPACT: 'Laptop / Battery Impact',
  HDD_DETECTED_KEEP_ENABLED: 'HDD Detected — Keep Enabled',
  IRREVERSIBLE: 'Irreversible'
});

const VALID_TIER_IDS = new Set(Object.keys(TIERS));
const VALID_CHIPS = new Set(Object.values(ADVISORY_CHIPS));

const CATEGORY_SUMMARIES = Object.freeze({
  general: {
    id: 'general',
    title: 'General System Cleanup',
    summary: 'Routine temporary file, log, and crash cache cleanup. Safe temp caches are pre-selected; Recycle Bin and crash dumps remain opt-in.'
  },
  system: {
    id: 'system',
    title: 'Windows System & WinSxS Cleanup',
    summary: 'Windows Update staging, Prefetch, Event Logs, and DISM Component Store maintenance. Active update locks are respected.'
  },
  browser: {
    id: 'browser',
    title: 'Browser Cache & Privacy Cleanup',
    summary: 'Web caches are safe to clear; browsing history and login cookies are marked Caution and never auto-selected.'
  },
  storage: {
    id: 'storage',
    title: 'Storage & Duplicate Analysis',
    summary: 'Find large files, byte-verified duplicates, and broken shortcuts. Permanent deletions require manual review.'
  },
  optimizer: {
    id: 'optimizer',
    title: 'System Optimizer, Startup & Services',
    summary: 'User-mode RAM trim, drive health, startup entries, and telemetry/optional services with Config Ledger rollback.'
  },
  debloater: {
    id: 'debloater',
    title: 'Windows Debloater & Gaming Ultra Mode',
    summary: 'Reversible registry, power plan, and NTFS optimizations tailored to your CPU, storage, and laptop/battery hardware.'
  },
  apps: {
    id: 'apps',
    title: 'App Uninstaller, Winget & Scheduler',
    summary: 'Leftover-aware app removal, strictly stable Winget updates with hold-off advisories, and limited-privilege maintenance tasks.'
  },
  network: {
    id: 'network',
    title: 'Network Guard, Bandwidth & Repair',
    summary: 'Read-only socket inspection, opt-in ETW per-app bandwidth, process firewall rules, and Win32 stack resets.'
  },
  security: {
    id: 'security',
    title: 'DNS Privacy & Recovery Checkpoints',
    summary: 'Encrypted DoH profiles, OS-stub DNS leak auditing, System Restore points, and Suite Config Ledger rollback.'
  }
});

function entry(def) {
  if (!VALID_TIER_IDS.has(def.tier)) {
    throw new Error(`Invalid safety tier "${def.tier}" for "${def.id}"`);
  }
  const chips = Array.isArray(def.chips) ? [...new Set(def.chips)] : [];
  for (const c of chips) {
    if (!VALID_CHIPS.has(c)) {
      throw new Error(`Invalid advisory chip "${c}" on "${def.id}"`);
    }
  }
  const defaultSelected = def.tier === 'safe_recommended' ? Boolean(def.defaultSelected) : false;
  if (def.tier !== 'safe_recommended' && def.defaultSelected === true) {
    throw new Error(`Invariant violated: "${def.id}" (${def.tier}) cannot have defaultSelected === true`);
  }
  return Object.freeze({
    id: def.id,
    category: def.category,
    subcategory: def.subcategory,
    title: def.title,
    tier: def.tier,
    defaultSelected,
    plainSummary: def.plainSummary,
    expectedImpact: def.expectedImpact,
    sideEffects: def.sideEffects,
    nativeMethod: def.nativeMethod,
    chips: Object.freeze(chips)
  });
}

const RAW_ENTRIES = [
  // ── General Clean (9 targets) ─────────────────────────────────────────────
  entry({
    id: 'user_temp',
    category: 'general',
    subcategory: 'user_temp',
    title: 'User Temporary Files',
    tier: 'safe_recommended',
    defaultSelected: true,
    plainSummary: 'Removes leftover installer, extraction, and scratch files in your user %TEMP% directory.',
    expectedImpact: 'Reclaims disk space safely without affecting installed apps or settings.',
    sideEffects: 'Files actively locked by running software are automatically skipped.',
    nativeMethod: 'Async Node fs traversal skipping NTFS junctions/symlinks & protected paths',
    chips: []
  }),
  entry({
    id: 'windows_temp',
    category: 'general',
    subcategory: 'windows_temp',
    title: 'Windows System Temp',
    tier: 'safe_recommended',
    defaultSelected: true,
    plainSummary: 'Clears stale system temporary files accumulated in C:\\Windows\\Temp.',
    expectedImpact: 'Frees orphaned OS installer and service temp files.',
    sideEffects: 'Requires Administrator privileges; files currently in use by Windows services are skipped.',
    nativeMethod: 'Elevated user-mode fs sweep skipping reparse points & active file locks',
    chips: []
  }),
  entry({
    id: 'recycle_bin',
    category: 'general',
    subcategory: 'recycle_bin',
    title: 'Recycle Bin',
    tier: 'caution',
    defaultSelected: false,
    plainSummary: 'Permanently purges files you previously moved to the Windows Recycle Bin.',
    expectedImpact: 'Immediately frees the space held by deleted items across drives.',
    sideEffects: 'Deleted items cannot be restored from the Recycle Bin afterward.',
    nativeMethod: 'Windows Shell.Application namespace / Clear-RecycleBin',
    chips: [ADVISORY_CHIPS.IRREVERSIBLE]
  }),
  entry({
    id: 'thumbnails',
    category: 'general',
    subcategory: 'thumbnails',
    title: 'Thumbnail Cache',
    tier: 'optional',
    defaultSelected: false,
    plainSummary: 'Deletes cached Explorer image and video preview databases (thumbcache_*.db).',
    expectedImpact: 'Fixes stale/corrupted folder previews and reclaims moderate cache space.',
    sideEffects: 'File Explorer will briefly regenerate previews the next time you open media folders.',
    nativeMethod: 'Pattern-matched unlink in %LOCALAPPDATA%\\Microsoft\\Windows\\Explorer',
    chips: []
  }),
  entry({
    id: 'recent_items',
    category: 'general',
    subcategory: 'recent_items',
    title: 'Recent Documents & JumpLists',
    tier: 'optional',
    defaultSelected: false,
    plainSummary: 'Clears shortcut references in Windows Recent Items and taskbar JumpLists.',
    expectedImpact: 'Removes recent file history clutter from File Explorer Quick Access and Start menus.',
    sideEffects: 'Clears your recent-files shortcut list; your actual documents are untouched.',
    nativeMethod: 'Directory cleanup in %APPDATA%\\Microsoft\\Windows\\Recent',
    chips: []
  }),
  entry({
    id: 'crash_dumps',
    category: 'general',
    subcategory: 'crash_dumps',
    title: 'Crash Dumps & Minidumps',
    tier: 'caution',
    defaultSelected: false,
    plainSummary: 'Deletes Windows BSOD memory dumps (MEMORY.DMP, Minidump) and user app crash dumps.',
    expectedImpact: 'Can recover hundreds of MB to several GB after past crashes.',
    sideEffects: 'Removes crash diagnostic snapshots needed if you are currently debugging BSODs or app crashes.',
    nativeMethod: 'Multi-path async fs sweep across Minidump, CrashDumps, and MEMORY.DMP',
    chips: [ADVISORY_CHIPS.IRREVERSIBLE]
  }),
  entry({
    id: 'windows_logs',
    category: 'general',
    subcategory: 'windows_logs',
    title: 'Windows Log Files',
    tier: 'safe_recommended',
    defaultSelected: true,
    plainSummary: 'Purges old CBS, DISM, and Windows setup log files under C:\\Windows\\Logs.',
    expectedImpact: 'Reclaims accumulated text log bloat safely.',
    sideEffects: 'Active logs held open by running Windows services are safely skipped.',
    nativeMethod: 'Elevated PowerShell file sweep skipping ReparsePoints and protected paths',
    chips: []
  }),
  entry({
    id: 'error_reporting',
    category: 'general',
    subcategory: 'error_reporting',
    title: 'Windows Error Reporting (WER)',
    tier: 'safe_recommended',
    defaultSelected: true,
    plainSummary: 'Removes archived Windows Error Reporting crash queue telemetry folders.',
    expectedImpact: 'Frees space used by previously queued Microsoft crash reports.',
    sideEffects: 'Archived error reports will no longer be available in Problem Reports.',
    nativeMethod: 'Multi-path fs sweep in LocalAppData and ProgramData WER folders',
    chips: []
  }),
  entry({
    id: 'clipboard',
    category: 'general',
    subcategory: 'clipboard',
    title: 'Windows Clipboard',
    tier: 'optional',
    defaultSelected: false,
    plainSummary: 'Flushes text, images, or copied data currently sitting in the Windows clipboard.',
    expectedImpact: 'Clears sensitive copied content from RAM immediately.',
    sideEffects: 'Whatever you last copied (Ctrl+C) will be lost.',
    nativeMethod: 'PowerShell Set-Clipboard -Value $null',
    chips: []
  }),
  entry({
    id: 'webview2_cache',
    category: 'general',
    subcategory: 'webview2_cache',
    title: 'Microsoft Edge WebView2 App Caches',
    tier: 'safe_recommended',
    defaultSelected: true,
    plainSummary: 'Clears EdgeWebView2 GPU, script, and HTTP cache folders used by Office, widgets, and Electron/WinUI apps.',
    expectedImpact: 'Reclaims hundreds of MB of embedded app cache without signing you out or touching saved app settings.',
    sideEffects: 'Embedded widgets and apps will reload cached UI assets next time they open.',
    nativeMethod: 'Multi-path async sweep across EdgeWebView User Data\\Default Cache, Code Cache & GPUCache',
    chips: [ADVISORY_CHIPS.CLOSE_APP_FIRST]
  }),
  entry({
    id: 'directx_shader_cache',
    category: 'general',
    subcategory: 'directx_shader_cache',
    title: 'DirectX Shader Cache (D3DSCache)',
    tier: 'optional',
    defaultSelected: false,
    plainSummary: 'Deletes compiled Direct3D shader cache files stored in %LOCALAPPDATA%\\D3DSCache.',
    expectedImpact: 'Fixes stale shader stutters after GPU driver updates and reclaims accumulated shader cache space.',
    sideEffects: 'Games rebuild fresh shader pipelines during their next launch or first load screen.',
    nativeMethod: 'Async fs sweep of %LOCALAPPDATA%\\D3DSCache',
    chips: []
  }),
  entry({
    id: 'gpu_driver_packages',
    category: 'general',
    subcategory: 'gpu_driver_packages',
    title: 'Unpacked GPU Driver Installers (NVIDIA / AMD)',
    tier: 'optional',
    defaultSelected: false,
    plainSummary: 'Removes leftover extracted installer packages in C:\\NVIDIA, C:\\AMD, and NVIDIA Downloader.',
    expectedImpact: 'Often recovers 3 GB to 15+ GB of old driver archives while keeping your active installed GPU drivers untouched.',
    sideEffects: 'Does not affect your installed driver in Windows DriverStore; only removes extracted setup archives.',
    nativeMethod: 'Multi-path fs sweep of C:\\NVIDIA, C:\\AMD & ProgramData\\NVIDIA Corporation\\Downloader',
    chips: []
  }),
  entry({
    id: 'wininet_cache',
    category: 'general',
    subcategory: 'wininet_cache',
    title: 'Windows INetCache (Legacy & Office Web Cache)',
    tier: 'optional',
    defaultSelected: false,
    plainSummary: 'Clears WinINet HTTP caches stored in %LOCALAPPDATA%\\Microsoft\\Windows\\INetCache.',
    expectedImpact: 'Removes stale web cache fragments accumulated by Windows services and desktop clients.',
    sideEffects: 'Locked cache files currently used by Explorer or Office are automatically skipped.',
    nativeMethod: 'Async fs sweep of %LOCALAPPDATA%\\Microsoft\\Windows\\INetCache',
    chips: []
  }),

  // ── System Clean (9 targets incl. DISM, ResetBase, Panther & DNS) ───────
  entry({
    id: 'software_distribution',
    category: 'system',
    subcategory: 'software_distribution',
    title: 'Windows Update Download Cache',
    tier: 'safe_recommended',
    defaultSelected: true,
    plainSummary: 'Deletes already-installed Windows Update installer payloads in SoftwareDistribution\\Download.',
    expectedImpact: 'Often reclaims 500 MB to several GB after cumulative updates.',
    sideEffects: 'Automatically refuses to run if Windows Update servicing is active or a reboot is pending.',
    nativeMethod: 'Pre-flight lock check (wuauserv/UsoSvc/TrustedInstaller/pending reboot) + elevated purge',
    chips: []
  }),
  entry({
    id: 'delivery_optimization',
    category: 'system',
    subcategory: 'delivery_optimization',
    title: 'Delivery Optimization Cache',
    tier: 'safe_recommended',
    defaultSelected: true,
    plainSummary: 'Clears cached Windows Update peer-to-peer delivery chunks stored on disk.',
    expectedImpact: 'Frees stale update delivery cache safely.',
    sideEffects: 'Windows will simply download future updates directly when needed.',
    nativeMethod: 'Elevated purge of SoftwareDistribution\\DeliveryOptimization',
    chips: []
  }),
  entry({
    id: 'dns_resolver_cache',
    category: 'system',
    subcategory: 'dns_resolver_cache',
    title: 'DNS Resolver Cache',
    tier: 'safe_recommended',
    defaultSelected: false,
    plainSummary: 'Flushes stale Windows DNS lookup records using ipconfig /flushdns.',
    expectedImpact: 'Fixes outdated website/server routing immediately with zero data loss.',
    sideEffects: 'Fresh domain lookups take a few milliseconds on first visit while cache repopulates.',
    nativeMethod: 'ipconfig.exe /flushdns + Get-DnsClientCache inspection',
    chips: []
  }),
  entry({
    id: 'windows_panther_logs',
    category: 'system',
    subcategory: 'windows_panther_logs',
    title: 'Windows Setup & Panther Upgrade Logs',
    tier: 'optional',
    defaultSelected: false,
    plainSummary: 'Removes historical Windows setup & feature-upgrade *.log / *.etl files inside C:\\Windows\\Panther.',
    expectedImpact: 'Reclaims leftover OS setup logs while preserving unattend and servicing config files.',
    sideEffects: 'Historical Windows Upgrade diagnostic logs are removed; requires Administrator privileges.',
    nativeMethod: 'Elevated PowerShell *.log/*.etl sweep inside C:\\Windows\\Panther',
    chips: []
  }),
  entry({
    id: 'prefetch',
    category: 'system',
    subcategory: 'prefetch',
    title: 'Windows Prefetch',
    tier: 'caution',
    defaultSelected: false,
    plainSummary: 'Deletes Windows application launch preloading traces (*.pf) in C:\\Windows\\Prefetch.',
    expectedImpact: 'Typically frees only a few megabytes; Windows already auto-manages Prefetch on SSDs.',
    sideEffects: 'First-time launches of apps may be briefly slower until Windows rebuilds Prefetch traces.',
    nativeMethod: 'Elevated removal of C:\\Windows\\Prefetch\\*.pf',
    chips: []
  }),
  entry({
    id: 'defender_scans',
    category: 'system',
    subcategory: 'defender_scans',
    title: 'Windows Defender Scan History',
    tier: 'optional',
    defaultSelected: false,
    plainSummary: 'Removes historical Windows Defender scan log records without touching live protection.',
    expectedImpact: 'Clears old scan history records; active shield files remain protected by Tamper Protection.',
    sideEffects: 'Removes past scan history entries from Windows Security Protection History.',
    nativeMethod: 'Elevated sweep of Defender\\Scans\\History\\Service',
    chips: []
  }),
  entry({
    id: 'event_logs',
    category: 'system',
    subcategory: 'event_logs',
    title: 'Windows Event Logs',
    tier: 'caution',
    defaultSelected: false,
    plainSummary: 'Clears Application, System, Security, and Setup logs in Windows Event Viewer.',
    expectedImpact: 'Resets event audit logs to empty.',
    sideEffects: 'Permanently erases system error, crash, hardware warning, and security audit history.',
    nativeMethod: 'Elevated wevtutil cl (Application, System, Security, Setup)',
    chips: [ADVISORY_CHIPS.IRREVERSIBLE]
  }),
  entry({
    id: 'dism_cleanup',
    category: 'system',
    subcategory: 'dism_cleanup',
    title: 'DISM Component Store (WinSxS)',
    tier: 'optional',
    defaultSelected: false,
    plainSummary: 'Runs Microsoft DISM /StartComponentCleanup to safely prune superseded Windows component backups.',
    expectedImpact: 'Reclaims Backups & Disabled Features and WinSxS Cache without breaking Windows Update rollback.',
    sideEffects: 'Takes 30–120 seconds and requires Admin. Shared WinSxS hardlinks are never counted as reclaimable.',
    nativeMethod: 'dism.exe /online /Cleanup-Image /StartComponentCleanup /Quiet',
    chips: [ADVISORY_CHIPS.REBOOT_MAY_BE_REQUIRED]
  }),
  entry({
    id: 'dism_reset_base',
    category: 'system',
    subcategory: 'dism_cleanup',
    title: 'DISM Component Store Deep Reset (/ResetBase)',
    tier: 'advanced',
    defaultSelected: false,
    plainSummary: 'Runs /StartComponentCleanup /ResetBase to permanently purge all superseded Windows Update backups.',
    expectedImpact: 'Maximizes WinSxS space reclamation beyond standard component cleanup.',
    sideEffects: 'Irreversible: all currently installed Windows Updates become permanent and cannot be uninstalled later.',
    nativeMethod: 'dism.exe /online /Cleanup-Image /StartComponentCleanup /ResetBase /Quiet',
    chips: [ADVISORY_CHIPS.MAKE_RESTORE_POINT_FIRST, ADVISORY_CHIPS.REBOOT_MAY_BE_REQUIRED, ADVISORY_CHIPS.IRREVERSIBLE]
  }),

  // ── Browser Clean (cache, history, cookies) ───────────────────────────────
  entry({
    id: 'browser_cache',
    category: 'browser',
    subcategory: 'cache',
    title: 'Browser Web Cache',
    tier: 'safe_recommended',
    defaultSelected: true,
    plainSummary: 'Clears temporary cached images, scripts, and GPU shader caches for closed browsers.',
    expectedImpact: 'Reclaims substantial disk space without touching passwords, bookmarks, or logins.',
    sideEffects: 'Websites may briefly re-download static images on first visit. Close browser first for full cleanup.',
    nativeMethod: 'Profile-aware fs sweep of Cache, Code Cache, GPUCache, or cache2',
    chips: [ADVISORY_CHIPS.CLOSE_APP_FIRST]
  }),
  entry({
    id: 'browser_history',
    category: 'browser',
    subcategory: 'history',
    title: 'Browser Browsing History',
    tier: 'caution',
    defaultSelected: false,
    plainSummary: 'Deletes visited URLs, search history, and visited-link databases from browser profiles.',
    expectedImpact: 'Removes local browsing history records from address bar autocomplete.',
    sideEffects: 'Permanently removes local visited URLs and address-bar suggestions unless synced to an account.',
    nativeMethod: 'Unlink History / Visited Links / places.sqlite when browser process is closed',
    chips: [ADVISORY_CHIPS.CLOSE_APP_FIRST, ADVISORY_CHIPS.IRREVERSIBLE]
  }),
  entry({
    id: 'browser_cookies',
    category: 'browser',
    subcategory: 'cookies',
    title: 'Browser Cookies & Active Sessions',
    tier: 'caution',
    defaultSelected: false,
    plainSummary: 'Deletes saved site cookies and open tab/session databases from browser profiles.',
    expectedImpact: 'Clears tracking cookies and site state.',
    sideEffects: 'Signs you out of websites, resets site preferences, and clears saved session tabs.',
    nativeMethod: 'Unlink Cookies / Current Session / cookies.sqlite when browser process is closed',
    chips: [ADVISORY_CHIPS.CLOSE_APP_FIRST, ADVISORY_CHIPS.SIGNS_YOU_OUT, ADVISORY_CHIPS.IRREVERSIBLE]
  }),

  // ── Storage Tools ─────────────────────────────────────────────────────────
  entry({
    id: 'large_files',
    category: 'storage',
    subcategory: 'large_files',
    title: 'Large File Finder',
    tier: 'caution',
    defaultSelected: false,
    plainSummary: 'Scans user folders for oversized files (ISOs, installers, recordings) exceeding your size threshold.',
    expectedImpact: 'Identifies high-impact disk hogs so you can manually review before removing.',
    sideEffects: 'Deleting an item bypasses Recycle Bin and removes the file permanently.',
    nativeMethod: 'User-directory scan + IPC-validated permanent unlink',
    chips: [ADVISORY_CHIPS.IRREVERSIBLE]
  }),
  entry({
    id: 'duplicate_hunter',
    category: 'storage',
    subcategory: 'duplicate_hunter',
    title: 'Duplicate File Hunter',
    tier: 'caution',
    defaultSelected: false,
    plainSummary: 'Finds exact byte-identical files using file size grouping plus SHA-256 verification.',
    expectedImpact: 'Recovers wasted space from redundant downloads and copies.',
    sideEffects: 'Deleting a copy permanently removes it; always keep at least one original copy.',
    nativeMethod: 'Recursive depth-limited scan + SHA-256 content digest verification',
    chips: [ADVISORY_CHIPS.IRREVERSIBLE]
  }),
  entry({
    id: 'orphan_shortcuts',
    category: 'storage',
    subcategory: 'orphan_shortcuts',
    title: 'Broken Shortcuts & Empty Folders',
    tier: 'safe_recommended',
    defaultSelected: false,
    plainSummary: 'Finds dead .lnk shortcuts pointing to missing apps and empty temporary directories.',
    expectedImpact: 'Tidies Start Menu, Desktop, and temp folders safely.',
    sideEffects: 'Skips protected OS directories, junctions, and shortcuts on unmounted network/removable drives.',
    nativeMethod: 'Bottom-up empty directory check + WScript.Shell shortcut target verification',
    chips: []
  }),

  // ── Optimizer & Services ──────────────────────────────────────────────────
  entry({
    id: 'ram_trim',
    category: 'optimizer',
    subcategory: 'ram_trim',
    title: 'Manual Working-Set RAM Trim',
    tier: 'optional',
    defaultSelected: false,
    plainSummary: 'Requests idle background processes to page unused working-set memory to standby.',
    expectedImpact: 'Temporarily lowers committed active working sets; Windows will re-page memory as needed.',
    sideEffects: 'Never runs automatically during Gaming Ultra Mode; skips foreground, OS core, and anti-cheat processes.',
    nativeMethod: 'SHA-256 verified sn_telemetry.exe --trim-ram (PROCESS_SET_QUOTA | PROCESS_QUERY_LIMITED_INFORMATION)',
    chips: []
  }),
  entry({
    id: 'drive_space',
    category: 'optimizer',
    subcategory: 'drive_space',
    title: 'Drive Capacity Overview',
    tier: 'safe_recommended',
    defaultSelected: false,
    plainSummary: 'Reads local drive free and used capacity across mounted volumes.',
    expectedImpact: 'Informational only — makes zero changes to files or disks.',
    sideEffects: 'None (100% read-only).',
    nativeMethod: 'Node fs.promises.statfs volume query',
    chips: []
  }),
  entry({
    id: 'startup_apps',
    category: 'optimizer',
    subcategory: 'startup_apps',
    title: 'Startup Applications Manager',
    tier: 'caution',
    defaultSelected: false,
    plainSummary: 'Lists and removes user/system login auto-launch entries across 64-bit, WOW6432Node, and Startup folders.',
    expectedImpact: 'Speeds up Windows login and lowers background RAM usage.',
    sideEffects: 'Removing an app prevents it from starting automatically; deleted Startup .lnk files cannot be recreated by ledger.',
    nativeMethod: 'HKCU/HKLM/WOW6432Node Run key & Startup folder inspection with anticheat-guard protection',
    chips: [ADVISORY_CHIPS.MAKE_RESTORE_POINT_FIRST]
  }),
  entry({
    id: 'services_panel',
    category: 'optimizer',
    subcategory: 'services_panel',
    title: 'Background Services Optimizer',
    tier: 'caution',
    defaultSelected: false,
    plainSummary: 'Changes startup mode (Disabled / Manual / Automatic) for curated non-essential Windows services.',
    expectedImpact: 'Reduces background telemetry or unused service overhead; every change is saved in Config Ledger.',
    sideEffects: 'Disabling feature-specific services like Xbox or SysMain affects those features. Protected OS/anti-cheat services are blocked.',
    nativeMethod: 'PowerShell Set-Service + Config Ledger first-touch baseline capture',
    chips: [ADVISORY_CHIPS.MAKE_RESTORE_POINT_FIRST, ADVISORY_CHIPS.REBOOT_MAY_BE_REQUIRED]
  }),
  entry({
    id: 'DiagTrack',
    category: 'optimizer',
    subcategory: 'services_panel',
    title: 'Connected User Experiences & Telemetry (DiagTrack)',
    tier: 'safe_recommended',
    defaultSelected: false,
    plainSummary: 'Collects and uploads Windows diagnostic telemetry to Microsoft.',
    expectedImpact: 'Stops background diagnostic telemetry transmission cleanly.',
    sideEffects: 'Optional Windows Insider/Feedback diagnostic data will not be sent. Fully reversible in Config Ledger.',
    nativeMethod: 'Set-Service DiagTrack + Config Ledger baseline',
    chips: []
  }),
  entry({
    id: 'dmwappushservice',
    category: 'optimizer',
    subcategory: 'services_panel',
    title: 'WAP Push Message Routing (dmwappushservice)',
    tier: 'safe_recommended',
    defaultSelected: false,
    plainSummary: 'Routes wireless application protocol push messages for device telemetry.',
    expectedImpact: 'Reduces unnecessary background telemetry service activity on desktop and laptop PCs.',
    sideEffects: 'None for normal consumer PCs; reversible via Config Ledger.',
    nativeMethod: 'Set-Service dmwappushservice + Config Ledger baseline',
    chips: []
  }),
  entry({
    id: 'RetailDemo',
    category: 'optimizer',
    subcategory: 'services_panel',
    title: 'Retail Demo Service (RetailDemo)',
    tier: 'safe_recommended',
    defaultSelected: false,
    plainSummary: 'Provides store display demo mode functionality for retail kiosk PCs.',
    expectedImpact: 'Ensures kiosk demo infrastructure stays disabled.',
    sideEffects: 'None for home or work PCs.',
    nativeMethod: 'Set-Service RetailDemo + Config Ledger baseline',
    chips: []
  }),
  entry({
    id: 'Fax',
    category: 'optimizer',
    subcategory: 'services_panel',
    title: 'Windows Fax Service (Fax)',
    tier: 'safe_recommended',
    defaultSelected: false,
    plainSummary: 'Supports sending and receiving faxes via analog fax modems.',
    expectedImpact: 'Frees an unused legacy service if you do not use a physical fax modem.',
    sideEffects: 'Disable only if you do not send/receive analog faxes.',
    nativeMethod: 'Set-Service Fax + Config Ledger baseline',
    chips: []
  }),
  entry({
    id: 'XblAuthManager',
    category: 'optimizer',
    subcategory: 'services_panel',
    title: 'Xbox Live Auth Manager (XblAuthManager)',
    tier: 'optional',
    defaultSelected: false,
    plainSummary: 'Handles authentication tokens for Xbox Live, Microsoft Store games, and PC Game Pass.',
    expectedImpact: 'Eliminates Xbox sign-in background overhead on non-Xbox PCs.',
    sideEffects: 'Do NOT disable if you play PC Game Pass, Minecraft, Forza, or Xbox Store games.',
    nativeMethod: 'Set-Service XblAuthManager + Config Ledger baseline',
    chips: []
  }),
  entry({
    id: 'XboxGipSvc',
    category: 'optimizer',
    subcategory: 'services_panel',
    title: 'Xbox Accessory Management Service (XboxGipSvc)',
    tier: 'optional',
    defaultSelected: false,
    plainSummary: 'Manages Xbox One/Series wireless adapters, controllers, and accessory firmware.',
    expectedImpact: 'Safe to set Manual/Disabled only if you never connect Xbox controllers.',
    sideEffects: 'Xbox controllers or wireless dongles may stop working properly if disabled.',
    nativeMethod: 'Set-Service XboxGipSvc + Config Ledger baseline',
    chips: []
  }),
  entry({
    id: 'SysMain',
    category: 'optimizer',
    subcategory: 'services_panel',
    title: 'SysMain / Superfetch (SysMain)',
    tier: 'optional',
    defaultSelected: false,
    plainSummary: 'Preloads frequently used apps into spare RAM based on launch patterns.',
    expectedImpact: 'Optional on NVMe/SSD systems; strongly helps launch speed on mechanical HDDs.',
    sideEffects: 'Disabling on a spinning HDD can noticeably slow down Windows and app load times.',
    nativeMethod: 'Set-Service SysMain + Config Ledger baseline',
    chips: []
  }),

  // ── Debloater & Gaming Ultra Mode ─────────────────────────────────────────
  entry({
    id: 'telemetry',
    category: 'debloater',
    subcategory: 'telemetry',
    title: 'Windows Diagnostic Telemetry & DiagTrack',
    tier: 'safe_recommended',
    defaultSelected: false,
    plainSummary: 'Disables DiagTrack and dmwappushservice telemetry services cleanly with Config Ledger rollback.',
    expectedImpact: 'Eliminates background OS telemetry reporting.',
    sideEffects: 'Windows Feedback Hub diagnostics will be unavailable until reverted.',
    nativeMethod: 'Stop/Disable DiagTrack & dmwappushservice + Config Ledger',
    chips: [ADVISORY_CHIPS.MAKE_RESTORE_POINT_FIRST]
  }),
  entry({
    id: 'bing_search',
    category: 'debloater',
    subcategory: 'bing_search',
    title: 'Start Menu Bing Web Search & Ads',
    tier: 'safe_recommended',
    defaultSelected: false,
    plainSummary: 'Stops Windows Start Menu search from querying Bing online or showing web promo cards.',
    expectedImpact: 'Makes Start Menu searches instant and strictly local.',
    sideEffects: 'Web results no longer appear directly inside the Windows Start search box.',
    nativeMethod: 'HKCU Explorer/Search policy DWORDs + Config Ledger',
    chips: []
  }),
  entry({
    id: 'game_dvr',
    category: 'debloater',
    subcategory: 'game_dvr',
    title: 'Game DVR Background Recording',
    tier: 'safe_recommended',
    defaultSelected: false,
    plainSummary: 'Disables background Xbox Game Bar screen capture buffering.',
    expectedImpact: 'Reduces background GPU encode overhead and frame-time micro-stutter.',
    sideEffects: 'Windows Game Bar background clip recording ("Record what happened") will be turned off.',
    nativeMethod: 'HKCU GameConfigStore & HKLM GameDVR policy DWORDs + Config Ledger',
    chips: []
  }),
  entry({
    id: 'debloat_delivery_optimization',
    category: 'debloater',
    subcategory: 'delivery_optimization',
    title: 'Delivery Optimization P2P Internet Uploads',
    tier: 'safe_recommended',
    defaultSelected: false,
    plainSummary: 'Stops Windows Update from uploading update blocks to external internet peers.',
    expectedImpact: 'Protects upload bandwidth and prevents unexpected background P2P traffic.',
    sideEffects: 'Windows downloads updates directly from Microsoft CDN instead of peers.',
    nativeMethod: 'HKLM DeliveryOptimization DODownloadMode = 99 + Config Ledger',
    chips: []
  }),
  entry({
    id: 'consumer_features',
    category: 'debloater',
    subcategory: 'consumer_features',
    title: 'Automatic Suggested Apps & Store Bloatware',
    tier: 'safe_recommended',
    defaultSelected: false,
    plainSummary: 'Blocks Windows from silently installing sponsored Microsoft Store apps and Start suggestions.',
    expectedImpact: 'Prevents unsolicited third-party promotional apps from appearing after updates.',
    sideEffects: 'You can still install any app manually from the Microsoft Store.',
    nativeMethod: 'HKLM CloudContent & HKCU ContentDeliveryManager policies + Config Ledger',
    chips: []
  }),
  entry({
    id: 'hibernation',
    category: 'debloater',
    subcategory: 'hibernation',
    title: 'Hibernation Storage Reclamation (hiberfil.sys)',
    tier: 'caution',
    defaultSelected: false,
    plainSummary: 'Disables Windows hibernation and immediately deletes C:\\hiberfil.sys to reclaim real disk space.',
    expectedImpact: 'Reclaims the exact size of C:\\hiberfil.sys on your system drive.',
    sideEffects: 'Also disables Windows Fast Startup and prevents laptops from saving RAM to disk when battery runs empty.',
    nativeMethod: 'powercfg /hibernate off + Config Ledger',
    chips: [ADVISORY_CHIPS.MAKE_RESTORE_POINT_FIRST]
  }),
  entry({
    id: 'ultimate_power',
    category: 'debloater',
    subcategory: 'ultimate_power',
    title: 'Ultimate Performance Power Plan',
    tier: 'caution',
    defaultSelected: false,
    plainSummary: 'Activates Windows Ultimate Performance (or High Performance fallback) to keep CPU clocks responsive.',
    expectedImpact: 'Reduces CPU frequency ramp-up latency in heavy workloads and games.',
    sideEffects: 'Increases idle power draw, heat, and fan noise; significantly reduces laptop battery life.',
    nativeMethod: 'powercfg /setactive + prior GUID saved to Config Ledger',
    chips: [ADVISORY_CHIPS.MAKE_RESTORE_POINT_FIRST]
  }),
  entry({
    id: 'visual_fx',
    category: 'debloater',
    subcategory: 'visual_fx',
    title: 'UI Desktop & Menu Animation Snappiness',
    tier: 'safe_recommended',
    defaultSelected: false,
    plainSummary: 'Reduces Windows classic menu pop delay (MenuShowDelay) from 400ms down to 10ms.',
    expectedImpact: 'Makes context and Start menus feel noticeably snappier.',
    sideEffects: 'Subtle reduction in menu open delay; fully reversible.',
    nativeMethod: 'HKCU Control Panel\\Desktop MenuShowDelay + Config Ledger',
    chips: []
  }),
  entry({
    id: 'ntfs_speed',
    category: 'debloater',
    subcategory: 'ntfs_speed',
    title: 'NTFS 8.3 & Last-Access Timestamp Debloat',
    tier: 'optional',
    defaultSelected: false,
    plainSummary: 'Disables legacy DOS 8.3 short filename creation and NTFS last-access directory timestamp writes.',
    expectedImpact: 'Reduces small file metadata write overhead on busy drives.',
    sideEffects: 'Very old 16-bit/DOS installers expecting 8.3 paths may fail; original 0x80000002 value is preserved in Config Ledger.',
    nativeMethod: 'HKLM FileSystem NTFS DWORDs + prior-value preservation in Config Ledger',
    chips: [ADVISORY_CHIPS.MAKE_RESTORE_POINT_FIRST, ADVISORY_CHIPS.REBOOT_MAY_BE_REQUIRED]
  }),
  entry({
    id: 'network_throttling',
    category: 'debloater',
    subcategory: 'network_throttling',
    title: 'Network Gaming Throttling Index',
    tier: 'optional',
    defaultSelected: false,
    plainSummary: 'Removes Windows Multimedia Class Scheduler background network throttling while audio/video plays.',
    expectedImpact: 'Helps maintain consistent network packet delivery during gaming + media playback.',
    sideEffects: 'Background downloads may compete more aggressively with multimedia playback.',
    nativeMethod: 'HKLM Multimedia\\SystemProfile NetworkThrottlingIndex + Config Ledger',
    chips: [ADVISORY_CHIPS.MAKE_RESTORE_POINT_FIRST]
  }),
  entry({
    id: 'gaming_ultra',
    category: 'debloater',
    subcategory: 'gaming_ultra',
    title: 'Gaming Ultra Mode',
    tier: 'caution',
    defaultSelected: false,
    plainSummary: 'Applies high-performance power plan, disables Game DVR & network throttling, and pauses Windows Search indexing.',
    expectedImpact: 'Maximizes system responsiveness for gaming without risky automatic RAM trimming.',
    sideEffects: 'Increases power consumption and heat (especially on laptops/battery); restores original settings when turned off.',
    nativeMethod: 'powercfg + Multimedia\\SystemProfile + GameDVR + WSearch pause + Config Ledger',
    chips: [ADVISORY_CHIPS.MAKE_RESTORE_POINT_FIRST]
  }),

  // ── Apps & Maintenance ────────────────────────────────────────────────────
  entry({
    id: 'app_uninstaller',
    category: 'apps',
    subcategory: 'app_uninstaller',
    title: 'Revo-Style Application Uninstaller',
    tier: 'caution',
    defaultSelected: false,
    plainSummary: 'Runs the app native uninstaller first, then scans and removes verified leftover files and registry keys.',
    expectedImpact: 'Thoroughly removes unwanted programs and orphaned remnants.',
    sideEffects: 'Leftover deletion is permanent; protected OS core, security, and anti-cheat paths are automatically blocked.',
    nativeMethod: 'Native uninstaller + anticheat-guard protected leftover scan & removal',
    chips: [ADVISORY_CHIPS.MAKE_RESTORE_POINT_FIRST, ADVISORY_CHIPS.CLOSE_APP_FIRST, ADVISORY_CHIPS.IRREVERSIBLE]
  }),
  entry({
    id: 'winget_updates',
    category: 'apps',
    subcategory: 'winget_updates',
    title: 'App Updates (Winget — Stable Only)',
    tier: 'safe_recommended',
    defaultSelected: false,
    plainSummary: 'Scans installed apps using winget.exe and filters out alpha, beta, preview, nightly, dev, and PTB releases.',
    expectedImpact: 'Keeps everyday software patched against bugs and security issues with zero preview builds.',
    sideEffects: 'Checks running apps, Winget pins, C:\\ free space (< 2 GB guard), and known hold-off advisories.',
    nativeMethod: 'Strict execFile(winget.exe) + advisory DB + anticheat-guard protection',
    chips: [ADVISORY_CHIPS.CLOSE_APP_FIRST]
  }),
  entry({
    id: 'winget_third_party',
    category: 'apps',
    subcategory: 'winget_third_party',
    title: '3rd-Party Apps & Tools (Winget)',
    tier: 'safe_recommended',
    defaultSelected: true,
    plainSummary: 'Stable updates for everyday third-party tools and utilities (browsers, media players, archiving, dev tools).',
    expectedImpact: 'Safely updates standard desktop apps; auto-unticked if currently running, pinned, or on hold-off.',
    sideEffects: 'Close the app before updating so installers do not fail or restart mid-work.',
    nativeMethod: 'winget.exe upgrade --id <id> --exact --silent',
    chips: [ADVISORY_CHIPS.CLOSE_APP_FIRST]
  }),
  entry({
    id: 'winget_system_runtime',
    category: 'apps',
    subcategory: 'winget_system_runtime',
    title: 'System & Runtimes (Winget)',
    tier: 'safe_recommended',
    defaultSelected: true,
    plainSummary: 'Stable updates for Microsoft Visual C++ Redistributables, .NET, WebView2, PowerShell, and Windows Terminal.',
    expectedImpact: 'Keeps core application runtimes patched and compatible.',
    sideEffects: 'Some runtime updates (VC++ / .NET) may prompt or require a reboot to finish replacing locked DLLs.',
    nativeMethod: 'winget.exe upgrade --id <id> --exact --silent',
    chips: [ADVISORY_CHIPS.CLOSE_APP_FIRST, ADVISORY_CHIPS.REBOOT_MAY_BE_REQUIRED]
  }),
  entry({
    id: 'winget_drivers_hardware',
    category: 'apps',
    subcategory: 'winget_drivers_hardware',
    title: 'Drivers & Hardware Suites (Winget)',
    tier: 'caution',
    defaultSelected: false,
    plainSummary: 'GPU, chipset, audio, and peripheral software updates (NVIDIA, AMD, Intel, Realtek, Logitech, Razer, ASUS, MSI).',
    expectedImpact: 'Updates hardware control suites and drivers; defaults to interactive installer.',
    sideEffects: 'Fresh driver releases can introduce game stutters or regressions; check release notes and create a Restore Point first.',
    nativeMethod: 'winget.exe upgrade --id <id> --exact --interactive',
    chips: [ADVISORY_CHIPS.MAKE_RESTORE_POINT_FIRST, ADVISORY_CHIPS.REBOOT_MAY_BE_REQUIRED]
  }),
  entry({
    id: 'winget_games_launchers',
    category: 'apps',
    subcategory: 'winget_games_launchers',
    title: 'Games & Launchers (Winget)',
    tier: 'caution',
    defaultSelected: false,
    plainSummary: 'Game clients and launchers (Steam, Epic, EA, Ubisoft, Battle.net, GOG, Xbox).',
    expectedImpact: 'Launchers normally self-update cleanly on startup; unchecked by default to avoid conflicts.',
    sideEffects: 'Anti-cheat components and protected launchers are hard-blocked by Anti-Cheat Policy.',
    nativeMethod: 'winget.exe + anticheat-guard refusal for protected launchers/anti-cheats',
    chips: [ADVISORY_CHIPS.CLOSE_APP_FIRST]
  }),
  entry({
    id: 'maintenance_scheduler',
    category: 'apps',
    subcategory: 'maintenance_scheduler',
    title: 'Automated Silent Maintenance Task',
    tier: 'optional',
    defaultSelected: false,
    plainSummary: 'Schedules a standard-privilege Windows Task Scheduler job to clean temp files and trim idle RAM safely.',
    expectedImpact: 'Runs light periodic cleanup automatically in the background.',
    sideEffects: 'Runs with Limited privilege and skips RAM trimming whenever a fullscreen app or Gaming Ultra Mode is active.',
    nativeMethod: 'Windows Task Scheduler (RunLevel Limited) + ProgramData ACL-verified script',
    chips: []
  }),

  // ── Network & Security Tools ──────────────────────────────────────────────
  entry({
    id: 'network_sockets',
    category: 'network',
    subcategory: 'network_sockets',
    title: 'Active Network Sockets Inspector',
    tier: 'safe_recommended',
    defaultSelected: false,
    plainSummary: 'Displays live TCP/UDP connections, owning processes, publisher signatures, and risk classifications.',
    expectedImpact: 'Read-only visibility into active network traffic.',
    sideEffects: 'None (read-only inspection).',
    nativeMethod: 'Get-NetTCPConnection / Get-NetUDPEndpoint + Authenticode verification',
    chips: []
  }),
  entry({
    id: 'network_kill',
    category: 'network',
    subcategory: 'network_kill',
    title: 'Terminate Socket Process',
    tier: 'caution',
    defaultSelected: false,
    plainSummary: 'Forcefully ends a non-protected running process owning an active network connection.',
    expectedImpact: 'Immediately drops the process and its network connections.',
    sideEffects: 'Any unsaved work in that application will be lost immediately. OS core and anti-cheat processes are blocked.',
    nativeMethod: 'IPC-validated PID termination with anticheat-guard enforcement',
    chips: [ADVISORY_CHIPS.IRREVERSIBLE]
  }),
  entry({
    id: 'network_block',
    category: 'network',
    subcategory: 'network_block',
    title: 'Block Process via Windows Firewall',
    tier: 'caution',
    defaultSelected: false,
    plainSummary: 'Creates outbound Windows Defender Firewall block rules for a specific executable.',
    expectedImpact: 'Prevents the blocked program from reaching the internet until unblocked.',
    sideEffects: 'Blocked apps will lose internet access until you unblock them or revoke the rule.',
    nativeMethod: 'New-NetFirewallRule outbound block + policy persistence',
    chips: [ADVISORY_CHIPS.MAKE_RESTORE_POINT_FIRST]
  }),
  entry({
    id: 'network_repair_flushdns',
    category: 'network',
    subcategory: 'network_repair_flushdns',
    title: 'Flush DNS Resolver Cache',
    tier: 'safe_recommended',
    defaultSelected: false,
    plainSummary: 'Clears stale cached DNS hostname lookups so Windows fetches fresh IP records.',
    expectedImpact: 'Fixes broken site routing after DNS changes without interrupting active connections.',
    sideEffects: 'None; next domain lookups take a few milliseconds longer once.',
    nativeMethod: 'ipconfig /flushdns',
    chips: []
  }),
  entry({
    id: 'network_repair_renewip',
    category: 'network',
    subcategory: 'network_repair_renewip',
    title: 'Release & Renew DHCP IP Lease',
    tier: 'optional',
    defaultSelected: false,
    plainSummary: 'Requests a fresh local IP address and gateway lease from your router via DHCP.',
    expectedImpact: 'Resolves stale local IP conflicts and gateway routing errors.',
    sideEffects: 'Briefly disconnects active internet/LAN sessions for 1–5 seconds while renewing.',
    nativeMethod: 'ipconfig /release && ipconfig /renew',
    chips: []
  }),
  entry({
    id: 'network_repair_winsock',
    category: 'network',
    subcategory: 'network_repair_winsock',
    title: 'Reset Winsock Catalog',
    tier: 'caution',
    defaultSelected: false,
    plainSummary: 'Restores the Windows Winsock LSP catalog to clean defaults.',
    expectedImpact: 'Fixes corrupted socket layers caused by broken VPNs, proxies, or uninstalled security tools.',
    sideEffects: 'Requires a PC reboot to take full effect; third-party LSP hooks may need reinstalling.',
    nativeMethod: 'netsh winsock reset',
    chips: [ADVISORY_CHIPS.MAKE_RESTORE_POINT_FIRST, ADVISORY_CHIPS.REBOOT_REQUIRED]
  }),
  entry({
    id: 'network_repair_tcpip',
    category: 'network',
    subcategory: 'network_repair_tcpip',
    title: 'Reset TCP/IP Stack',
    tier: 'caution',
    defaultSelected: false,
    plainSummary: 'Rewrites core Windows TCP/IP registry parameters back to clean defaults.',
    expectedImpact: 'Repairs severe TCP/IP stack corruption and stubborn connectivity failures.',
    sideEffects: 'Requires a PC reboot and resets custom static IP/interface metrics.',
    nativeMethod: 'netsh int ip reset',
    chips: [ADVISORY_CHIPS.MAKE_RESTORE_POINT_FIRST, ADVISORY_CHIPS.REBOOT_REQUIRED]
  }),
  entry({
    id: 'network_repair_arp',
    category: 'network',
    subcategory: 'network_repair_arp',
    title: 'Clear ARP Neighbor Cache',
    tier: 'safe_recommended',
    defaultSelected: false,
    plainSummary: 'Clears cached local MAC-to-IP address mappings on your LAN.',
    expectedImpact: 'Resolves stale router/LAN device MAC address mappings immediately.',
    sideEffects: 'Virtually none; entries re-populate automatically within milliseconds.',
    nativeMethod: 'arp -d * / netsh interface ip delete arpcache',
    chips: []
  }),
  entry({
    id: 'network_repair_firewall',
    category: 'network',
    subcategory: 'network_repair_firewall',
    title: 'Reset Windows Defender Firewall',
    tier: 'advanced',
    defaultSelected: false,
    plainSummary: 'Restores all Windows Defender Firewall rules and policies back to factory defaults.',
    expectedImpact: 'Eliminates broken or conflicting firewall rules blocking connectivity.',
    sideEffects: 'Irreversible: deletes ALL custom app allow/block firewall rules, including Socket Guard rules.',
    nativeMethod: 'netsh advfirewall reset',
    chips: [ADVISORY_CHIPS.MAKE_RESTORE_POINT_FIRST, ADVISORY_CHIPS.IRREVERSIBLE]
  }),
  entry({
    id: 'network_wifi_keys',
    category: 'network',
    subcategory: 'network_wifi_keys',
    title: 'Saved Wi-Fi Profiles & Opt-In Key Reveal',
    tier: 'optional',
    defaultSelected: false,
    plainSummary: 'Lists saved Wi-Fi SSIDs with passwords hidden until you explicitly click Reveal on one network.',
    expectedImpact: 'Lets you recover a single forgotten Wi-Fi passphrase safely without bulk plaintext dumping.',
    sideEffects: 'Revealed key is shown on screen; avoid screen-sharing while revealed.',
    nativeMethod: 'netsh wlan show profiles + single-SSID restricted temp XML export',
    chips: []
  }),
  entry({
    id: 'network_app_bandwidth',
    category: 'network',
    subcategory: 'network_app_bandwidth',
    title: 'Per-App Live Bandwidth Monitor (ETW)',
    tier: 'optional',
    defaultSelected: false,
    plainSummary: 'Opt-in user-mode Microsoft-Windows-Kernel-Network ETW tracker showing upload/download rates per app.',
    expectedImpact: 'Reveals which apps are consuming network bandwidth in real time (0% CPU when turned off).',
    sideEffects: 'Requires Administrator or Performance Log Users membership; zero kernel drivers used.',
    nativeMethod: 'sn_telemetry.exe user-mode Kernel-Network ETW session',
    chips: []
  }),

  // ── Security (DNS & Checkpoints) ──────────────────────────────────────────
  entry({
    id: 'dns_doh',
    category: 'security',
    subcategory: 'dns_doh',
    title: 'Encrypted DNS & DNS-over-HTTPS (DoH)',
    tier: 'safe_recommended',
    defaultSelected: false,
    plainSummary: 'Configures trusted IPv4/IPv6 DNS resolvers and Windows native DNS-over-HTTPS encryption.',
    expectedImpact: 'Encrypts DNS queries against ISP snooping and optionally blocks malware/ads/trackers.',
    sideEffects: 'Original DHCP/DNS configuration is captured in Config Ledger for 1-click revert.',
    nativeMethod: 'netsh/Set-DnsClientServerAddress + Set-DnsClientDohServerAddress + Config Ledger',
    chips: []
  }),
  entry({
    id: 'dns_leak_audit',
    category: 'security',
    subcategory: 'dns_leak_audit',
    title: 'OS-Stub DNS Leak Audit',
    tier: 'safe_recommended',
    defaultSelected: false,
    plainSummary: 'Runs real Windows OS-stub resolver probes to verify which upstream DNS servers handle your queries.',
    expectedImpact: 'Detects ISP/VPN DNS leaks and unencrypted UDP fallback issues.',
    sideEffects: 'Read-only diagnostic network probes.',
    nativeMethod: 'Node dns.lookup OS-stub resolver probes + ASN verification',
    chips: []
  }),
  entry({
    id: 'dns_custom_profiles',
    category: 'security',
    subcategory: 'dns_custom_profiles',
    title: 'Custom DNS & NextDNS Profiles',
    tier: 'optional',
    defaultSelected: false,
    plainSummary: 'Saves custom IPv4/IPv6 DNS servers, DoH endpoints, and SSRF-validated NextDNS Linked-IP URLs.',
    expectedImpact: 'Lets you store and reuse custom resolver configurations safely.',
    sideEffects: 'Only valid HTTPS DoH endpoints are accepted; invalid custom DNS servers can break browsing until reverted.',
    nativeMethod: 'Validated JSON profile storage in canonical userData directory',
    chips: []
  }),
  entry({
    id: 'checkpoints_restore_point',
    category: 'security',
    subcategory: 'checkpoints_restore_point',
    title: 'Windows System Restore Points',
    tier: 'safe_recommended',
    defaultSelected: false,
    plainSummary: 'Creates and inspects native Windows VSS System Restore snapshots before risky system changes.',
    expectedImpact: 'Provides an OS-level recovery safety net before driver or registry changes.',
    sideEffects: 'Requires System Protection enabled on C:\\ and Administrator privileges.',
    nativeMethod: 'Checkpoint-Computer / WMI SystemRestore',
    chips: []
  }),
  entry({
    id: 'checkpoints_config_ledger',
    category: 'security',
    subcategory: 'checkpoints_config_ledger',
    title: 'Suite Config Ledger & Instant Rollback',
    tier: 'safe_recommended',
    defaultSelected: false,
    plainSummary: 'Tracks the original pre-suite state of every service, debloater, DNS, and Gaming Ultra change.',
    expectedImpact: 'Lets you roll back individual tweaks cleanly to their exact original Windows values.',
    sideEffects: 'None; atomic JSON ledger with .bak corruption recovery.',
    nativeMethod: 'Atomic suite_config_ledger.json with immutable first-touch originalState',
    chips: []
  }),
  entry({
    id: 'checkpoints_revert_all',
    category: 'security',
    subcategory: 'checkpoints_revert_all',
    title: 'Revert All Suite Changes',
    tier: 'caution',
    defaultSelected: false,
    plainSummary: 'Previews and rolls back all active reversible changes tracked in the Suite Config Ledger.',
    expectedImpact: 'Restores services, debloater tweaks, Gaming Ultra, and DNS settings back to original baselines.',
    sideEffects: 'Non-reversible items (such as deleted Startup .lnk files) are skipped and listed transparently.',
    nativeMethod: 'config-ledger dryRun preview + batch revert handlers',
    chips: [ADVISORY_CHIPS.REBOOT_MAY_BE_REQUIRED]
  }),

  // ── Milestone 3.5 Feature Expansion Entries (all non-safe defaultSelected: false) ──
  entry({
    id: 'old_installers_downloads',
    category: 'storage',
    subcategory: 'old_installers',
    title: 'Old Installers & Archives in Downloads',
    tier: 'caution',
    defaultSelected: false,
    plainSummary: 'Lists .exe, .msi, .iso, and archive files in Downloads older than 30 or 90 days for manual review.',
    expectedImpact: 'Reclaims forgotten multi-gigabyte setup files without touching active documents.',
    sideEffects: 'Always review selected files before deleting; Recycle-first deletion is recommended.',
    nativeMethod: 'Read-only Downloads scan with age filter & manual review',
    chips: [ADVISORY_CHIPS.IRREVERSIBLE]
  }),
  entry({
    id: 'dev_caches_npm_pip',
    category: 'general',
    subcategory: 'dev_caches',
    title: 'Developer Caches (npm, pip, Cargo, NuGet, IDE)',
    tier: 'optional',
    defaultSelected: false,
    plainSummary: 'Inspects package manager and editor caches alongside a read-only Docker/WSL2 .vhdx compaction guide.',
    expectedImpact: 'Reclaims gigabytes of stale downloaded build packages safely.',
    sideEffects: 'Package managers will re-download packages next time you install dependencies.',
    nativeMethod: 'Read-only directory inspection + user-selected cleanup',
    chips: []
  }),
  entry({
    id: 'shader_cache_rebuild',
    category: 'general',
    subcategory: 'directx_shader_cache',
    title: 'Shader Cache Rebuild Helper',
    tier: 'optional',
    defaultSelected: false,
    plainSummary: 'Refreshes DirectX, NVIDIA, and AMD compiled shader caches after driver updates.',
    expectedImpact: 'Can resolve stale shader hitching following major GPU driver upgrades.',
    sideEffects: 'First launch of games will briefly compile shaders again.',
    nativeMethod: 'Optional user-mode shader cache folder cleanup',
    chips: []
  }),
  entry({
    id: 'icon_thumb_rebuild',
    category: 'general',
    subcategory: 'thumbnails',
    title: 'Icon & Thumbnail Cache Rebuild Helper',
    tier: 'optional',
    defaultSelected: false,
    plainSummary: 'Clears stale Windows icon and thumbnail cache databases to repair blank or outdated icons.',
    expectedImpact: 'Refreshes broken file icons and Explorer previews cleanly.',
    sideEffects: 'File Explorer may briefly regenerate previews when folders reopen.',
    nativeMethod: 'Pattern-matched Explorer cache database cleanup',
    chips: []
  }),
  entry({
    id: 'bottleneck_audit',
    category: 'optimizer',
    subcategory: 'diagnostics',
    title: 'Rig Bottleneck Audit (Read-Only)',
    tier: 'safe_recommended',
    defaultSelected: false,
    plainSummary: 'Checks monitor Hz vs max Hz, single-channel RAM, XMP/EXPO clues, PCIe link info, SSD headroom, and pagefile.',
    expectedImpact: 'Read-only diagnostic — makes zero changes to Windows.',
    sideEffects: 'None (unavailable hardware metrics are labeled Unavailable honestly).',
    nativeMethod: 'Demand-only WMI/CIM & PnP read-only queries',
    chips: []
  }),
  entry({
    id: 'live_culprit_triage',
    category: 'optimizer',
    subcategory: 'diagnostics',
    title: 'Live Culprit Triage ("Why Is My PC Slow?")',
    tier: 'safe_recommended',
    defaultSelected: false,
    plainSummary: 'On-demand snapshot of top CPU, RAM, Disk, and Network processes plus browser memory and conflict warnings.',
    expectedImpact: 'Zero idle load when collapsed or closed; warn-only for updaters and launchers.',
    sideEffects: 'None during inspection. OS core and anti-cheat processes cannot be restarted.',
    nativeMethod: 'Demand-only Win32_PerfFormattedData_PerfProc_Process sampling',
    chips: []
  }),
  entry({
    id: 'display_latency_audit',
    category: 'optimizer',
    subcategory: 'diagnostics',
    title: 'Display, Input & Latency Stack Checklist',
    tier: 'safe_recommended',
    defaultSelected: false,
    plainSummary: 'Read-only checklist for refresh rate, VRR, Game Mode, HAGS, FSO, mouse acceleration, and privacy permissions.',
    expectedImpact: 'Provides safe deep-links into native Windows Settings without auto-editing registry keys.',
    sideEffects: 'None (100% read-only audit with allowlisted ms-settings:* links).',
    nativeMethod: 'Read-only registry/CIM inspection + allowlisted ms-settings:* URIs',
    chips: []
  }),
  entry({
    id: 'component_health_check',
    category: 'system',
    subcategory: 'health_check',
    title: 'DISM & SFC Read-Only Health Check',
    tier: 'optional',
    defaultSelected: false,
    plainSummary: 'Runs DISM /CheckHealth, /ScanHealth, and sfc /verifyonly in strict read-only mode.',
    expectedImpact: 'Reports Windows file integrity in plain English before any repair is considered.',
    sideEffects: 'Read-only (never alters Windows files automatically); requires Administrator.',
    nativeMethod: 'dism.exe /CheckHealth + /ScanHealth & sfc.exe /verifyonly',
    chips: []
  }),
  entry({
    id: 'backup_confidence_check',
    category: 'security',
    subcategory: 'checkpoints_restore_point',
    title: 'Backup & Restore Confidence Check',
    tier: 'safe_recommended',
    defaultSelected: false,
    plainSummary: 'Verifies System Protection status, restore point age, OneDrive/File History, and Config Ledger integrity.',
    expectedImpact: 'Confirms recovery readiness in one glance without changing settings.',
    sideEffects: 'None (read-only verification).',
    nativeMethod: 'Get-ComputerRestorePoint + Config Ledger integrity audit',
    chips: []
  }),
  entry({
    id: 'work_profiles',
    category: 'optimizer',
    subcategory: 'profiles',
    title: 'Daily Work & Battery Profiles',
    tier: 'optional',
    defaultSelected: false,
    plainSummary: 'Optional reversible profiles for Focus Work, Meetings, and Battery Endurance using Windows power plans.',
    expectedImpact: 'Switches safely and records every reversible change in the Suite Config Ledger.',
    sideEffects: 'Protected OS and anti-cheat executables are strictly ignored.',
    nativeMethod: 'powercfg /setactive + Config Ledger rollback',
    chips: []
  })
];

const SAFETY_REGISTRY = Object.freeze(
  RAW_ENTRIES.reduce((acc, item) => {
    acc[item.id] = item;
    return acc;
  }, {})
);

const ID_ALIASES = Object.freeze({
  cache: 'browser_cache',
  history: 'browser_history',
  cookies: 'browser_cookies',
  debloat_delivery_optimization: 'debloat_delivery_optimization',
  service_DiagTrack: 'DiagTrack',
  service_dmwappushservice: 'dmwappushservice',
  service_RetailDemo: 'RetailDemo',
  service_Fax: 'Fax',
  service_XblAuthManager: 'XblAuthManager',
  service_XboxGipSvc: 'XboxGipSvc',
  service_SysMain: 'SysMain'
});

function resolveEntryKey(id, categoryHint = '') {
  if (!id || typeof id !== 'string') return null;
  const trimmed = id.trim();
  const cat = String(categoryHint || '').toLowerCase();

  if (trimmed === 'delivery_optimization' && (cat === 'debloater' || cat === 'network & bandwidth')) {
    return 'debloat_delivery_optimization';
  }
  if (SAFETY_REGISTRY[trimmed]) return trimmed;
  if (ID_ALIASES[trimmed]) return ID_ALIASES[trimmed];

  if (trimmed.endsWith('_cache')) return 'browser_cache';
  if (trimmed.endsWith('_history')) return 'browser_history';
  if (trimmed.endsWith('_cookies')) return 'browser_cookies';

  const stripped = trimmed.replace(/^(?:debloat_tweak:|service_mode:|service:|debloat:)/i, '');
  if (SAFETY_REGISTRY[stripped]) return SAFETY_REGISTRY[stripped].id;

  const lower = trimmed.toLowerCase();
  const foundKey = Object.keys(SAFETY_REGISTRY).find(k => k.toLowerCase() === lower);
  return foundKey || null;
}

function getSafetyMetadata(id, categoryHint = '') {
  const key = resolveEntryKey(id, categoryHint);
  return key ? SAFETY_REGISTRY[key] : null;
}

function adaptMetadataForRig(entryOrId, rigProfile = null, categoryHint = '') {
  const base = typeof entryOrId === 'string'
    ? getSafetyMetadata(entryOrId, categoryHint)
    : entryOrId;
  if (!base || typeof base !== 'object') return null;

  const cloned = {
    ...base,
    chips: Array.isArray(base.chips) ? [...base.chips] : [],
    rigAdvisory: base.rigAdvisory || null
  };

  if (!rigProfile || typeof rigProfile !== 'object') {
    if (cloned.tier !== 'safe_recommended') cloned.defaultSelected = false;
    return cloned;
  }

  const addChip = (chip) => {
    if (VALID_CHIPS.has(chip) && !cloned.chips.includes(chip)) {
      cloned.chips.push(chip);
    }
  };

  const isLaptop = Boolean(rigProfile.chassis?.isLaptop || rigProfile.power?.hasBattery);
  const onBattery = Boolean(rigProfile.power?.onBattery);
  const hasHdd = Boolean(rigProfile.hasHdd);
  const hasSsd = Boolean(rigProfile.hasSsd || rigProfile.hasNvme);
  const totalRamGB = Number(rigProfile.ram?.totalGB) || 0;

  if (cloned.id === 'SysMain') {
    if (hasHdd) {
      cloned.tier = 'caution';
      cloned.defaultSelected = false;
      addChip(ADVISORY_CHIPS.HDD_DETECTED_KEEP_ENABLED);
      cloned.rigAdvisory = 'HDD detected on this PC — SysMain improves app and Windows launch speeds on spinning hard drives. Keeping SysMain Enabled is recommended.';
      cloned.sideEffects = 'Mechanical HDD detected: disabling SysMain can make app launches and cold boots noticeably slower.';
    } else if (hasSsd) {
      cloned.rigAdvisory = 'SSD/NVMe-only storage detected — SysMain is optional on fast solid-state drives.';
    }
  }

  if (cloned.id === 'hibernation' && isLaptop) {
    addChip(ADVISORY_CHIPS.LAPTOP_BATTERY_IMPACT);
    cloned.rigAdvisory = 'Laptop / battery detected — disabling hibernation stops deep sleep-to-disk and Fast Startup, which may increase standby battery drain or lose open state if battery hits 0%.';
  }

  if ((cloned.id === 'ultimate_power' || cloned.id === 'gaming_ultra') && isLaptop) {
    addChip(ADVISORY_CHIPS.LAPTOP_BATTERY_IMPACT);
    cloned.rigAdvisory = onBattery
      ? 'Currently running on battery — Ultimate/High Performance keeps CPU frequencies boosted, increasing heat and draining battery much faster.'
      : 'Laptop / battery detected — Ultimate/High Performance increases idle power draw, heat, and fan noise when unplugged.';
  }

  if (cloned.id === 'prefetch' && hasSsd) {
    cloned.rigAdvisory = 'SSD/NVMe detected — Windows automatically manages Prefetch on solid-state drives; clearing .pf files provides negligible space savings.';
  }

  if (cloned.id === 'ntfs_speed' && hasSsd) {
    cloned.rigAdvisory = 'SSD/NVMe detected — disabling 8.3 short names and last-access timestamp writes reduces unnecessary flash metadata writes.';
  }

  if (cloned.id === 'ram_trim' && totalRamGB > 0) {
    if (totalRamGB <= 8) {
      cloned.rigAdvisory = `${totalRamGB} GB RAM detected — manual working-set trimming can relieve memory pressure during heavy multitasking (never trim while gaming).`;
    } else if (totalRamGB <= 16) {
      cloned.rigAdvisory = `${totalRamGB} GB RAM detected — Windows manages memory well automatically; trim optionally if background apps accumulate idle memory.`;
    } else {
      cloned.rigAdvisory = `${totalRamGB} GB RAM detected — ample memory available; keeping Windows Standby List intact is usually faster than trimming.`;
    }
  }

  if (cloned.tier !== 'safe_recommended') {
    cloned.defaultSelected = false;
  }
  return cloned;
}

function getCategorySafetyOverview(category, rigProfile = null) {
  const cat = String(category || '').toLowerCase();
  const meta = CATEGORY_SUMMARIES[cat] || {
    id: cat,
    title: cat,
    summary: ''
  };
  const entries = RAW_ENTRIES
    .filter(item => item.category === cat)
    .map(item => adaptMetadataForRig(item, rigProfile));

  const countsByTier = {
    safe_recommended: 0,
    optional: 0,
    caution: 0,
    advanced: 0
  };
  const defaultSelectedIds = [];
  const chipSet = new Set();

  for (const e of entries) {
    countsByTier[e.tier] = (countsByTier[e.tier] || 0) + 1;
    if (e.defaultSelected) defaultSelectedIds.push(e.id);
    for (const c of e.chips) chipSet.add(c);
  }

  return {
    category: cat,
    title: meta.title,
    summary: meta.summary,
    entries,
    countsByTier,
    defaultSelectedIds,
    recommendedChips: [...chipSet]
  };
}

function getAllSafetyMetadata(rigProfile = null) {
  const entries = {};
  for (const item of RAW_ENTRIES) {
    entries[item.id] = adaptMetadataForRig(item, rigProfile);
  }
  const categories = {};
  for (const cat of Object.keys(CATEGORY_SUMMARIES)) {
    categories[cat] = getCategorySafetyOverview(cat, rigProfile);
  }
  return {
    entries,
    categories,
    tiers: TIERS,
    chips: Object.values(ADVISORY_CHIPS),
    advisoryChips: ADVISORY_CHIPS
  };
}

module.exports = {
  TIERS,
  ADVISORY_CHIPS,
  SAFETY_REGISTRY,
  getSafetyMetadata,
  getCategorySafetyOverview,
  adaptMetadataForRig,
  getAllSafetyMetadata
};
