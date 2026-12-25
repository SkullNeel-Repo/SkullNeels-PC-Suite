/**
 * Deterministic preview snapshot strictly for non-Electron browser previews
 * (when window.electronAPI.scanBrowsers is unavailable).
 * Never invoked inside the Windows Electron desktop runtime.
 */

export const PREVIEW_REJECTED_TWEAKS = [
  {
    name: 'Deprecated HighEfficiencyModeEnabled / EfficiencyModeEnabled',
    reason: 'Removed or deprecated in modern Chrome and Edge releases; replaced by MemorySaverModeSavings and BatterySaverModeAvailability.'
  },
  {
    name: 'Disabling Site Isolation / forcing single process',
    reason: 'Weakens security isolation against malicious tabs and increases full-browser crash risk.'
  },
  {
    name: 'Blindly turning off Hardware Acceleration',
    reason: 'Moves video decoding and WebGL rendering onto CPU, increasing heat and lag. Offered only when GPU crashes are detected.'
  },
  {
    name: 'Continuous background RAM-flush loops',
    reason: 'Causes page-fault thrashing and stutters active tabs and games.'
  },
  {
    name: 'Touching Cookies, Login Data, Bookmarks, or IndexedDB',
    reason: 'Signs users out and risks permanent profile loss. Strictly excluded.'
  },
  {
    name: 'Faking Group Policies on Opera, Opera GX, or Arc',
    reason: 'Opera stripped Chromium policy handling; Arc has no Windows GPO support and sunsetted in December 2026.'
  }
];

function mkMaintItems(browserId, isGecko = false) {
  const items = [
    {
      id: 'maint_http_cache',
      kind: 'maintenance',
      category: 'gpu_hygiene',
      label: 'Prune HTTP & Crash Dump Cache',
      mechanism: isGecko ? 'Contents-only: cache2 & Crash Reports' : 'Contents-only: Cache_Data & Crashpad reports',
      impactTags: ['RAM', 'Disk'],
      summary: 'Clears stale web cache and obsolete crash dumps while keeping logins, cookies, and history intact.',
      tradeoff: 'Requires browser closed. Cached images re-fetch once on next visit.',
      controlType: 'toggle',
      enabledValue: true,
      disabledValue: false,
      requiresClosed: true,
      presetDefaults: { default: false, safe_balanced: true, pro: true }
    }
  ];
  if (!isGecko) {
    items.push(
      {
        id: 'maint_gpu_shader_cache',
        kind: 'maintenance',
        category: 'gpu_hygiene',
        label: 'Rebuild GPUCache & DawnCache Shaders',
        mechanism: 'Contents-only: GPUCache, DawnCache, ShaderCache',
        impactTags: ['GPU', 'Disk'],
        summary: 'Forces clean WebGL/WebGPU shader pipeline regeneration to clear bloat or rendering flicker.',
        tradeoff: 'Requires browser closed. Brief shader recompile on heavy 3D pages.',
        controlType: 'toggle',
        enabledValue: true,
        disabledValue: false,
        requiresClosed: true,
        presetDefaults: { default: false, safe_balanced: false, pro: true }
      },
      {
        id: 'maint_code_cache',
        kind: 'maintenance',
        category: 'gpu_hygiene',
        label: 'Prune Compiled JS Code Cache',
        mechanism: 'Contents-only: Code Cache',
        impactTags: ['Disk', 'CPU'],
        summary: 'Removes stale V8 compiled bytecode cache left by older web app versions.',
        tradeoff: 'Requires browser closed. Rebuilds automatically as you browse.',
        controlType: 'toggle',
        enabledValue: true,
        disabledValue: false,
        requiresClosed: true,
        presetDefaults: { default: false, safe_balanced: false, pro: true }
      },
      {
        id: 'maint_service_worker_cache',
        kind: 'maintenance',
        category: 'gpu_hygiene',
        label: 'Clear Service Worker CacheStorage',
        mechanism: 'Contents-only: Service Worker\\CacheStorage',
        impactTags: ['Disk', 'RAM'],
        summary: 'Reclaims offline PWA caches missed by standard cache clearers without touching logins or IndexedDB.',
        tradeoff: 'Offline PWAs re-download assets once on next visit.',
        controlType: 'toggle',
        enabledValue: true,
        disabledValue: false,
        requiresClosed: true,
        presetDefaults: { default: false, safe_balanced: false, pro: true }
      }
    );
  }
  items.push({
    id: 'maint_sqlite_vacuum',
    kind: 'maintenance',
    category: 'gpu_hygiene',
    label: 'Backup, Integrity-Check & VACUUM DBs',
    mechanism: isGecko ? 'places.sqlite / favicons.sqlite' : 'History / Favicons / Web Data',
    impactTags: ['Disk', 'CPU'],
    summary: 'Compacts fragmented profile SQLite databases with backup and PRAGMA integrity_check.',
    tradeoff: 'Never touches Cookies or Passwords; auto-restores on any error.',
    controlType: 'toggle',
    enabledValue: true,
    disabledValue: false,
    requiresClosed: true,
    presetDefaults: { default: false, safe_balanced: false, pro: true }
  });
  return items;
}

export function buildBrowserPreviewSnapshot() {
  return {
    ok: true,
    isPreview: true,
    scannedAt: new Date().toISOString(),
    rejectedTweaks: PREVIEW_REJECTED_TWEAKS,
    browsers: [
      {
        id: 'chrome',
        name: 'Google Chrome',
        family: 'chromium',
        tier: 'major',
        processName: 'chrome.exe',
        policySupport: 'hkcu_full',
        policyRoot: 'HKCU\\SOFTWARE\\Policies\\Google\\Chrome',
        policyNotice: 'Uses official per-user Chrome Enterprise policies (no admin prompt required).',
        settingsHint: 'chrome://policy',
        isRunning: true,
        pids: [14220, 14308, 14512, 15104],
        metrics: { ramMb: 2840, cpuPct: null, cpuTimeSec: 184.6, gpuPct: null, processCount: 19 },
        cacheSizes: { http: 428e6, codeCache: 214e6, gpuShader: 96e6, serviceWorker: 612e6, crashReports: 18e6 },
        totalCacheBytes: 1368e6,
        activePreset: 'default',
        currentValues: {
          memory_saver_savings: null,
          background_mode_off: null,
          battery_saver_policy: null,
          network_prediction_off: null
        },
        optimizations: [
          {
            id: 'memory_saver_savings', kind: 'policy', category: 'memory',
            label: 'Memory Saver Aggressiveness',
            mechanism: 'HKCU\\SOFTWARE\\Policies\\Google\\Chrome\\MemorySaverModeSavings',
            impactTags: ['RAM', 'CPU'],
            summary: 'Puts inactive background tabs to sleep cleanly without closing them.',
            tradeoff: 'Pro (Maximum 2) reclaims RAM fastest with slightly more tab reloads.',
            controlType: 'select',
            options: [
              { value: null, label: 'Browser Default' },
              { value: 0, label: 'Moderate (0)' },
              { value: 1, label: 'Balanced (1)' },
              { value: 2, label: 'Maximum (2)' }
            ],
            presetDefaults: { default: null, safe_balanced: 1, pro: 2 }
          },
          {
            id: 'background_mode_off', kind: 'policy', category: 'memory',
            label: 'Stop Background Apps on Close',
            mechanism: 'HKCU\\SOFTWARE\\Policies\\Google\\Chrome\\BackgroundModeEnabled = 0',
            impactTags: ['RAM', 'CPU'],
            summary: 'Exits all helper processes cleanly when the last Chrome window closes.',
            tradeoff: 'Push extensions pause until browser reopens.',
            controlType: 'toggle', enabledValue: 0, disabledValue: null,
            presetDefaults: { default: null, safe_balanced: 0, pro: 0 }
          },
          {
            id: 'battery_saver_policy', kind: 'policy', category: 'cpu_bloat',
            label: 'Energy Saver Mode (Smart Threshold)',
            mechanism: 'HKCU\\SOFTWARE\\Policies\\Google\\Chrome\\BatterySaverModeAvailability = 1',
            impactTags: ['CPU', 'GPU'],
            summary: 'Throttles background timers and visual effects automatically on low battery.',
            tradeoff: 'Zero impact while plugged into AC power.',
            controlType: 'toggle', enabledValue: 1, disabledValue: null,
            presetDefaults: { default: null, safe_balanced: 1, pro: 1 }
          },
          {
            id: 'network_prediction_off', kind: 'policy', category: 'cpu_bloat',
            label: 'Disable Speculative Preloading',
            mechanism: 'HKCU\\SOFTWARE\\Policies\\Google\\Chrome\\NetworkPredictionOptions = 2',
            impactTags: ['RAM', 'CPU'],
            summary: 'Stops hidden DNS prefetch, preconnect, and background prerendering of unvisited links.',
            tradeoff: 'Reduces speculative CPU/RAM churn; first click may feel slightly less instant.',
            controlType: 'toggle', enabledValue: 2, disabledValue: null,
            presetDefaults: { default: null, safe_balanced: null, pro: 2 }
          },
          ...mkMaintItems('chrome', false)
        ],
        findings: [
          {
            id: 'chrome:bloat_cache:sw', browserId: 'chrome', severity: 'warning', kind: 'bloat_cache',
            title: 'Large Service Worker CacheStorage',
            summary: '612 MB accumulated by offline PWAs and cached web apps.',
            reclaimableBytes: 612e6, requiresClosed: true, safeAutoFix: true,
            recommendedAction: 'Clear CacheStorage contents (keeps cookies & logins)'
          },
          {
            id: 'chrome:bloat_cache:http', browserId: 'chrome', severity: 'warning', kind: 'bloat_cache',
            title: 'Large HTTP web cache',
            summary: '428 MB accumulated in disposable web cache.',
            reclaimableBytes: 428e6, requiresClosed: true, safeAutoFix: true,
            recommendedAction: 'Clear cache contents while keeping history'
          },
          {
            id: 'chrome:shader_bloat:gpu', browserId: 'chrome', severity: 'info', kind: 'shader_bloat',
            title: 'Bloated GPU / Dawn shader cache',
            summary: '96 MB of compiled WebGL/WebGPU shaders.',
            reclaimableBytes: 96e6, requiresClosed: true, safeAutoFix: true,
            recommendedAction: 'Rebuild clean GPUCache and DawnCache pipelines'
          },
          {
            id: 'chrome:risky_extensions', browserId: 'chrome', severity: 'warning', kind: 'risky_extensions',
            title: '2 high-permission extension(s)',
            summary: 'Broad host-access extensions can raise tab memory and CPU usage.',
            reclaimableBytes: 0, requiresClosed: false, safeAutoFix: false,
            recommendedAction: 'Review inside Extensions panel'
          }
        ],
        health: { totalFaults: 3, criticalCount: 0, warningCount: 3, infoCount: 1, reclaimableBytes: 1136e6, autoFixableCount: 3, status: 'warning' },
        extensions: [
          { id: 'c1', name: 'uBlock Origin Lite', riskLevel: 'low', version: '2025.2', permissionsCount: 2 },
          { id: 'c2', name: 'Legacy Coupon Finder', riskLevel: 'high', version: '4.1.0', permissionsCount: 11 },
          { id: 'c3', name: 'Tab Auto-Refresh Pro', riskLevel: 'high', version: '2.9.1', permissionsCount: 8 }
        ],
        managedEntries: []
      },
      {
        id: 'edge',
        name: 'Microsoft Edge',
        family: 'chromium',
        tier: 'major',
        processName: 'msedge.exe',
        policySupport: 'hkcu_full',
        policyRoot: 'HKCU\\SOFTWARE\\Policies\\Microsoft\\Edge',
        policyNotice: 'Uses official per-user Microsoft Edge policies (no admin prompt required).',
        settingsHint: 'edge://policy',
        isRunning: true,
        pids: [8120, 8144],
        metrics: { ramMb: 1120, cpuPct: null, cpuTimeSec: 44.2, gpuPct: null, processCount: 11 },
        cacheSizes: { http: 210e6, codeCache: 84e6, gpuShader: 48e6, serviceWorker: 145e6, crashReports: 4e6 },
        totalCacheBytes: 491e6,
        activePreset: 'safe_balanced',
        currentValues: {
          edge_sleeping_tabs: 1,
          edge_sleeping_timeout: 900,
          edge_startup_boost_off: 0,
          background_mode_off: 0,
          battery_saver_policy: 1,
          network_prediction_off: null,
          edge_shopping_off: 0,
          edge_recommendations_off: 0,
          edge_sidebar_off: null,
          edge_diagnostics_minimal: null
        },
        optimizations: [
          {
            id: 'edge_sleeping_tabs', kind: 'policy', category: 'memory', label: 'Sleeping Tabs Enabled',
            mechanism: 'HKCU\\SOFTWARE\\Policies\\Microsoft\\Edge\\SleepingTabsEnabled',
            impactTags: ['RAM', 'CPU'], summary: 'Puts idle tabs to sleep while keeping them visible.',
            tradeoff: 'Active calls and audio stay awake automatically.',
            controlType: 'toggle', enabledValue: 1, disabledValue: null,
            presetDefaults: { default: null, safe_balanced: 1, pro: 1 }
          },
          {
            id: 'edge_sleeping_timeout', kind: 'policy', category: 'memory', label: 'Sleeping Tabs Timeout',
            mechanism: 'HKCU\\SOFTWARE\\Policies\\Microsoft\\Edge\\SleepingTabsTimeout',
            impactTags: ['RAM', 'CPU'], summary: 'Sets inactivity delay before Edge sleeps background tabs.',
            tradeoff: 'Pro uses 5 min for aggressive RAM savings.',
            controlType: 'select',
            options: [
              { value: null, label: 'Browser Default' },
              { value: 1800, label: '30 min' },
              { value: 900, label: '15 min' },
              { value: 300, label: '5 min' }
            ],
            presetDefaults: { default: null, safe_balanced: 900, pro: 300 }
          },
          {
            id: 'edge_startup_boost_off', kind: 'policy', category: 'memory', label: 'Disable Startup Boost',
            mechanism: 'HKCU\\SOFTWARE\\Policies\\Microsoft\\Edge\\StartupBoostEnabled = 0',
            impactTags: ['RAM'], summary: 'Eliminates persistent idle Edge background processes at boot.',
            tradeoff: 'Cold launch ~0.3s slower; zero idle RAM.',
            controlType: 'toggle', enabledValue: 0, disabledValue: null,
            presetDefaults: { default: null, safe_balanced: 0, pro: 0 }
          },
          {
            id: 'background_mode_off', kind: 'policy', category: 'memory', label: 'Stop Background Apps on Close',
            mechanism: 'HKCU\\SOFTWARE\\Policies\\Microsoft\\Edge\\BackgroundModeEnabled = 0',
            impactTags: ['RAM', 'CPU'], summary: 'Exits helper processes immediately when all windows close.',
            tradeoff: 'Background push extensions pause while closed.',
            controlType: 'toggle', enabledValue: 0, disabledValue: null,
            presetDefaults: { default: null, safe_balanced: 0, pro: 0 }
          },
          {
            id: 'battery_saver_policy', kind: 'policy', category: 'cpu_bloat', label: 'Energy Saver Mode (Smart Threshold)',
            mechanism: 'HKCU\\SOFTWARE\\Policies\\Microsoft\\Edge\\BatterySaverModeAvailability = 1',
            impactTags: ['CPU', 'GPU'], summary: 'Replaces deprecated EfficiencyModeEnabled policy.',
            tradeoff: 'Active only below low battery threshold.',
            controlType: 'toggle', enabledValue: 1, disabledValue: null,
            presetDefaults: { default: null, safe_balanced: 1, pro: 1 }
          },
          {
            id: 'network_prediction_off', kind: 'policy', category: 'cpu_bloat', label: 'Disable Speculative Preloading',
            mechanism: 'HKCU\\SOFTWARE\\Policies\\Microsoft\\Edge\\NetworkPredictionOptions = 2',
            impactTags: ['RAM', 'CPU'], summary: 'Stops background DNS prefetch and prerendering.',
            tradeoff: 'Saves background CPU & RAM churn.',
            controlType: 'toggle', enabledValue: 2, disabledValue: null,
            presetDefaults: { default: null, safe_balanced: null, pro: 2 }
          },
          {
            id: 'edge_shopping_off', kind: 'policy', category: 'cpu_bloat', label: 'Disable Shopping Assistant',
            mechanism: 'HKCU\\SOFTWARE\\Policies\\Microsoft\\Edge\\EdgeShoppingAssistantEnabled = 0',
            impactTags: ['CPU', 'RAM'], summary: 'Stops built-in coupon/price scanners on store pages.',
            tradeoff: 'No impact on normal browsing.',
            controlType: 'toggle', enabledValue: 0, disabledValue: null,
            presetDefaults: { default: null, safe_balanced: 0, pro: 0 }
          },
          {
            id: 'edge_recommendations_off', kind: 'policy', category: 'cpu_bloat', label: 'Disable Promo Notifications & Tips',
            mechanism: 'HKCU\\SOFTWARE\\Policies\\Microsoft\\Edge\\ShowRecommendationsEnabled = 0',
            impactTags: ['CPU'], summary: 'Removes flyouts, banners, and feature tips.',
            tradeoff: 'Quieter UI with zero downside.',
            controlType: 'toggle', enabledValue: 0, disabledValue: null,
            presetDefaults: { default: null, safe_balanced: 0, pro: 0 }
          },
          {
            id: 'edge_sidebar_off', kind: 'policy', category: 'cpu_bloat', label: 'Disable Hubs Sidebar Overlay',
            mechanism: 'HKCU\\SOFTWARE\\Policies\\Microsoft\\Edge\\HubsSidebarEnabled = 0',
            impactTags: ['RAM', 'CPU', 'GPU'], summary: 'Disables the persistent right-side webview launcher.',
            tradeoff: 'Frees compositor & sidebar memory.',
            controlType: 'toggle', enabledValue: 0, disabledValue: null,
            presetDefaults: { default: null, safe_balanced: null, pro: 0 }
          },
          {
            id: 'edge_diagnostics_minimal', kind: 'policy', category: 'cpu_bloat', label: 'Minimal Diagnostic Telemetry',
            mechanism: 'HKCU\\SOFTWARE\\Policies\\Microsoft\\Edge\\DiagnosticData = 1',
            impactTags: ['CPU'], summary: 'Restricts telemetry to required baseline only.',
            tradeoff: 'Reduces background reporting activity.',
            controlType: 'toggle', enabledValue: 1, disabledValue: null,
            presetDefaults: { default: null, safe_balanced: null, pro: 1 }
          },
          ...mkMaintItems('edge', false)
        ],
        findings: [
          {
            id: 'edge:bloat_cache:http', browserId: 'edge', severity: 'info', kind: 'bloat_cache',
            title: 'Moderate HTTP web cache',
            summary: '210 MB accumulated in disposable web cache.',
            reclaimableBytes: 210e6, requiresClosed: true, safeAutoFix: true,
            recommendedAction: 'Clear cache contents safely'
          }
        ],
        health: { totalFaults: 0, criticalCount: 0, warningCount: 0, infoCount: 1, reclaimableBytes: 210e6, autoFixableCount: 1, status: 'healthy' },
        extensions: [
          { id: 'e1', name: 'Bitwarden Password Manager', riskLevel: 'low', version: '2025.1', permissionsCount: 3 }
        ],
        managedEntries: [
          { id: 'browser:edge:edge_sleeping_tabs', label: 'Microsoft Edge — Sleeping Tabs Enabled' },
          { id: 'browser:edge:edge_startup_boost_off', label: 'Microsoft Edge — Disable Startup Boost' }
        ]
      },
      {
        id: 'brave',
        name: 'Brave Browser',
        family: 'chromium',
        tier: 'major',
        processName: 'brave.exe',
        policySupport: 'hkcu_full',
        policyRoot: 'HKCU\\SOFTWARE\\Policies\\BraveSoftware\\Brave',
        policyNotice: 'Uses official per-user Brave policies; Shields & ad-blocking stay untouched.',
        settingsHint: 'brave://policy',
        isRunning: false,
        pids: [],
        metrics: { ramMb: 0, cpuPct: null, cpuTimeSec: 0, gpuPct: null, processCount: 0 },
        cacheSizes: { http: 164e6, codeCache: 72e6, gpuShader: 41e6, serviceWorker: 88e6, crashReports: 0 },
        totalCacheBytes: 365e6,
        activePreset: 'pro',
        currentValues: {
          memory_saver_savings: 2,
          background_mode_off: 0,
          battery_saver_policy: 1,
          network_prediction_off: 2,
          brave_ai_chat_off: 0,
          brave_wallet_off: 1,
          brave_rewards_off: 1
        },
        optimizations: [
          {
            id: 'memory_saver_savings', kind: 'policy', category: 'memory', label: 'Memory Saver Aggressiveness',
            mechanism: 'HKCU\\SOFTWARE\\Policies\\BraveSoftware\\Brave\\MemorySaverModeSavings',
            impactTags: ['RAM', 'CPU'], summary: 'Maximum discards inactive tabs fastest without closing them.',
            tradeoff: 'Higher tab reload rate when returning to old tabs.',
            controlType: 'select',
            options: [
              { value: null, label: 'Browser Default' },
              { value: 0, label: 'Moderate (0)' },
              { value: 1, label: 'Balanced (1)' },
              { value: 2, label: 'Maximum (2)' }
            ],
            presetDefaults: { default: null, safe_balanced: 1, pro: 2 }
          },
          {
            id: 'brave_ai_chat_off', kind: 'policy', category: 'cpu_bloat', label: 'Disable Built-In Leo AI Chat',
            mechanism: 'HKCU\\SOFTWARE\\Policies\\BraveSoftware\\Brave\\BraveAIChatEnabled = 0',
            impactTags: ['RAM', 'CPU'], summary: 'Disables bundled Leo AI sidebar hooks.',
            tradeoff: 'Shields and ad-blocking stay 100% active.',
            controlType: 'toggle', enabledValue: 0, disabledValue: null,
            presetDefaults: { default: null, safe_balanced: null, pro: 0 }
          },
          {
            id: 'brave_wallet_off', kind: 'policy', category: 'cpu_bloat', label: 'Disable Built-In Crypto Wallet',
            mechanism: 'HKCU\\SOFTWARE\\Policies\\BraveSoftware\\Brave\\BraveWalletDisabled = 1',
            impactTags: ['RAM', 'CPU'], summary: 'Stops built-in Web3 wallet services from loading.',
            tradeoff: 'Leave off if you use Brave Wallet.',
            controlType: 'toggle', enabledValue: 1, disabledValue: null,
            presetDefaults: { default: null, safe_balanced: null, pro: 1 }
          },
          {
            id: 'brave_rewards_off', kind: 'policy', category: 'cpu_bloat', label: 'Disable Brave Rewards Daemon',
            mechanism: 'HKCU\\SOFTWARE\\Policies\\BraveSoftware\\Brave\\BraveRewardsDisabled = 1',
            impactTags: ['RAM', 'CPU'], summary: 'Stops BAT rewards background polling.',
            tradeoff: 'Leave off if you earn BAT rewards.',
            controlType: 'toggle', enabledValue: 1, disabledValue: null,
            presetDefaults: { default: null, safe_balanced: null, pro: 1 }
          },
          ...mkMaintItems('brave', false)
        ],
        findings: [],
        health: { totalFaults: 0, criticalCount: 0, warningCount: 0, infoCount: 0, reclaimableBytes: 0, autoFixableCount: 0, status: 'healthy' },
        extensions: [],
        managedEntries: [
          { id: 'browser:brave:memory_saver_savings', label: 'Brave Browser — Memory Saver Aggressiveness' },
          { id: 'browser:brave:brave_ai_chat_off', label: 'Brave Browser — Disable Built-In Leo AI Chat' },
          { id: 'browser:brave:brave_wallet_off', label: 'Brave Browser — Disable Built-In Crypto Wallet' },
          { id: 'browser:brave:brave_rewards_off', label: 'Brave Browser — Disable Brave Rewards Daemon' }
        ]
      },
      {
        id: 'zen',
        name: 'Zen Browser',
        family: 'gecko',
        tier: 'gecko',
        processName: 'zen.exe',
        policySupport: 'gecko_policies',
        policyRoot: 'distribution/policies.json + user.js',
        policyNotice: 'Includes native Zen vertical-tab idle unloader timeout tuning alongside Gecko policies.',
        settingsHint: 'about:policies',
        isRunning: false,
        pids: [],
        metrics: { ramMb: 0, cpuPct: null, cpuTimeSec: 0, gpuPct: null, processCount: 0 },
        cacheSizes: { http: 280e6, codeCache: 0, gpuShader: 0, serviceWorker: 0, crashReports: 12e6 },
        totalCacheBytes: 292e6,
        activePreset: 'default',
        currentValues: {
          gecko_unload_low_memory: null,
          gecko_bfcache_cap: null,
          zen_tab_unloader_timeout: null,
          gecko_disable_telemetry: null
        },
        optimizations: [
          {
            id: 'gecko_unload_low_memory', kind: 'gecko_pref', category: 'memory',
            label: 'Unload Idle Tabs on Low Memory',
            mechanism: 'user.js → browser.tabs.unloadOnLowMemory',
            impactTags: ['RAM'], summary: 'Suspends idle tabs under OS memory pressure without closing them.',
            tradeoff: 'Requires browser closed to write user.js.',
            controlType: 'toggle', enabledValue: true, disabledValue: null, requiresClosed: true,
            presetDefaults: { default: null, safe_balanced: true, pro: true }
          },
          {
            id: 'zen_tab_unloader_timeout', kind: 'gecko_pref', category: 'memory',
            label: 'Zen Tab Unloader Timeout',
            mechanism: 'user.js → zen.tab-unloader.timeout-minutes',
            impactTags: ['RAM', 'CPU'], summary: 'Tunes Zen vertical-tab idle unloader timeout cleanly.',
            tradeoff: '10 min (Pro) curbs heavy workspace tab buildup.',
            controlType: 'select', requiresClosed: true,
            options: [
              { value: null, label: 'Browser Default' },
              { value: 30, label: '30 min' },
              { value: 15, label: '15 min' },
              { value: 10, label: '10 min (Pro)' }
            ],
            presetDefaults: { default: null, safe_balanced: 30, pro: 10 }
          },
          {
            id: 'gecko_bfcache_cap', kind: 'gecko_pref', category: 'memory',
            label: 'Back/Forward Cache Cap',
            mechanism: 'user.js → browser.sessionhistory.max_total_viewers',
            impactTags: ['RAM'], summary: 'Caps RAM-resident Back/Forward page snapshots.',
            tradeoff: 'Pro caps at 2 pages to keep Back snappy while saving RAM.',
            controlType: 'select', requiresClosed: true,
            options: [
              { value: null, label: 'Browser Default (-1 auto)' },
              { value: 4, label: '4 Pages' },
              { value: 2, label: '2 Pages (Pro)' }
            ],
            presetDefaults: { default: null, safe_balanced: null, pro: 2 }
          },
          {
            id: 'gecko_disable_telemetry', kind: 'gecko_policy_bundle', category: 'cpu_bloat',
            label: 'Disable Telemetry, Studies & Pocket',
            mechanism: 'distribution/policies.json',
            impactTags: ['CPU'], summary: 'Stops periodic Gecko telemetry & experiment polling.',
            tradeoff: 'May prompt for admin access in Program Files.',
            controlType: 'toggle', enabledValue: true, disabledValue: null, needsAdmin: true,
            presetDefaults: { default: null, safe_balanced: true, pro: true }
          },
          ...mkMaintItems('zen', true)
        ],
        findings: [
          {
            id: 'zen:stale_lock:Default:parent.lock', browserId: 'zen', severity: 'warning', kind: 'stale_lock',
            title: 'Stale profile lock (parent.lock)',
            summary: 'Orphaned lock left after crash with zero running zen.exe processes.',
            reclaimableBytes: 0, requiresClosed: true, safeAutoFix: true,
            recommendedAction: 'Remove orphaned lock file safely'
          }
        ],
        health: { totalFaults: 1, criticalCount: 0, warningCount: 1, infoCount: 0, reclaimableBytes: 280e6, autoFixableCount: 1, status: 'warning' },
        extensions: [],
        managedEntries: []
      },
      {
        id: 'operagx',
        name: 'Opera GX',
        family: 'chromium',
        tier: 'power',
        processName: 'opera.exe',
        policySupport: 'maintenance_only',
        policyRoot: null,
        policyNotice: 'Opera GX ignores Windows SOFTWARE\\Policies registry keys. Use GX Control for live RAM/CPU caps, and use this suite for Fault Doctor, cache, shader, and DB repairs.',
        settingsHint: 'opera://settings/gx',
        isRunning: false,
        pids: [],
        metrics: { ramMb: 0, cpuPct: null, cpuTimeSec: 0, gpuPct: null, processCount: 0 },
        cacheSizes: { http: 312e6, codeCache: 98e6, gpuShader: 74e6, serviceWorker: 190e6, crashReports: 6e6 },
        totalCacheBytes: 680e6,
        activePreset: 'maintenance_only',
        currentValues: {},
        optimizations: mkMaintItems('operagx', false),
        findings: [
          {
            id: 'operagx:sqlite_fragmented', browserId: 'operagx', severity: 'info', kind: 'sqlite_fragmented',
            title: 'SQLite profile DBs eligible for compaction',
            summary: '46 MB across History and Favicons databases.',
            reclaimableBytes: 5.5e6, requiresClosed: true, safeAutoFix: true,
            recommendedAction: 'Backup, verify integrity, and VACUUM while closed'
          }
        ],
        health: { totalFaults: 0, criticalCount: 0, warningCount: 0, infoCount: 1, reclaimableBytes: 580e6, autoFixableCount: 1, status: 'healthy' },
        extensions: [],
        managedEntries: []
      }
    ]
  };
}
