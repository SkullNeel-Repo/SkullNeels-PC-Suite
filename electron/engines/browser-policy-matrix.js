/**
 * Pure, decoupled registry of credibility-verified Windows browser optimizations,
 * honest per-browser capability matrices, preset diffing, and rejected-tweak guardrails.
 *
 * ZERO side effects — safe to import from both Electron main and unit tests.
 */

const REJECTED_LEGACY_POLICIES = new Set([
  'HighEfficiencyModeEnabled', // Deprecated & removed around Chrome 126; replaced by MemorySaverModeSavings
  'EfficiencyModeEnabled', // Deprecated in Edge; replaced by BatterySaverModeAvailability
  'RendererCodeIntegrityEnabled', // Disabling weakens renderer security isolation
  'SitePerProcess' // Disabling breaks Spectre/XSS site isolation
]);

const REJECTED_TWEAKS_TRANSPARENCY = Object.freeze([
  {
    name: 'Deprecated HighEfficiencyModeEnabled / EfficiencyModeEnabled',
    reason: 'Removed or deprecated in current Chrome and Edge releases; replaced by MemorySaverModeSavings and BatterySaverModeAvailability.'
  },
  {
    name: 'Disabling Site Isolation / forcing single process',
    reason: 'Weakens security isolation against malicious tabs and increases full-browser crash risk.'
  },
  {
    name: 'Blindly turning off Hardware Acceleration',
    reason: 'Shifts video decoding and WebGL rendering onto the CPU, increasing CPU load, heat, and lag. Offered only if repeated GPU crashes are detected.'
  },
  {
    name: 'Continuous background RAM-flush loops',
    reason: 'Triggers page-fault thrashing and stutters active tabs and games.'
  },
  {
    name: 'Touching Cookies, Login Data, Bookmarks, or IndexedDB',
    reason: 'Signs users out and risks permanent profile loss. Never modified by this optimizer.'
  },
  {
    name: 'Faking Group Policies on Opera, Opera GX, or Arc',
    reason: 'Opera stripped Chromium policy handling; Arc has no Windows GPO support and sunsetted in December 2026.'
  },
  {
    name: 'Silently editing desktop/taskbar shortcut flags',
    reason: 'Brittle across browser updates and breaks pinned taskbar behavior.'
  }
]);

const BROWSER_CAPABILITIES = Object.freeze({
  chrome: {
    id: 'chrome',
    name: 'Google Chrome',
    family: 'chromium',
    tier: 'major',
    policySupport: 'hkcu_full',
    policyRoot: 'HKCU\\SOFTWARE\\Policies\\Google\\Chrome',
    policyNotice: 'Uses official per-user Chrome Enterprise policies (no admin prompt required).',
    settingsHint: 'chrome://policy'
  },
  edge: {
    id: 'edge',
    name: 'Microsoft Edge',
    family: 'chromium',
    tier: 'major',
    policySupport: 'hkcu_full',
    policyRoot: 'HKCU\\SOFTWARE\\Policies\\Microsoft\\Edge',
    policyNotice: 'Uses official per-user Microsoft Edge policies (no admin prompt required).',
    settingsHint: 'edge://policy'
  },
  brave: {
    id: 'brave',
    name: 'Brave Browser',
    family: 'chromium',
    tier: 'major',
    policySupport: 'hkcu_full',
    policyRoot: 'HKCU\\SOFTWARE\\Policies\\BraveSoftware\\Brave',
    policyNotice: 'Uses official per-user Brave policies; Shields & ad-blocking stay untouched.',
    settingsHint: 'brave://policy'
  },
  vivaldi: {
    id: 'vivaldi',
    name: 'Vivaldi',
    family: 'chromium',
    tier: 'power',
    policySupport: 'hkcu_full',
    policyRoot: 'HKCU\\SOFTWARE\\Policies\\Vivaldi',
    policyNotice: 'Uses official Vivaldi Enterprise ADMX registry path.',
    settingsHint: 'vivaldi://policy'
  },
  opera: {
    id: 'opera',
    name: 'Opera',
    family: 'chromium',
    tier: 'power',
    policySupport: 'maintenance_only',
    policyRoot: null,
    policyNotice: 'Opera does not honor Windows SOFTWARE\\Policies registry keys. Full Fault Doctor, cache, shader, lock, and SQLite maintenance are available.',
    settingsHint: 'opera://settings/system'
  },
  operagx: {
    id: 'operagx',
    name: 'Opera GX',
    family: 'chromium',
    tier: 'power',
    policySupport: 'maintenance_only',
    policyRoot: null,
    policyNotice: 'Opera GX ignores Windows SOFTWARE\\Policies registry keys. Use GX Control for live RAM/CPU caps, and use this suite for Fault Doctor, cache, shader, and DB repairs.',
    settingsHint: 'opera://settings/gx'
  },
  arc: {
    id: 'arc',
    name: 'Arc Browser',
    family: 'chromium',
    tier: 'power',
    policySupport: 'maintenance_only',
    policyRoot: null,
    policyNotice: 'Arc on Windows has no enterprise policy registry support and sunsetted operations in December 2026. Maintenance and Fault Doctor remain available if still installed.',
    settingsHint: 'arc://settings'
  },
  firefox: {
    id: 'firefox',
    name: 'Mozilla Firefox',
    family: 'gecko',
    tier: 'gecko',
    policySupport: 'gecko_policies',
    policyRoot: 'distribution/policies.json + user.js',
    policyNotice: 'Uses official Mozilla Enterprise policies.json (may require elevation in Program Files) with per-profile user.js preference support.',
    settingsHint: 'about:policies'
  },
  waterfox: {
    id: 'waterfox',
    name: 'Waterfox',
    family: 'gecko',
    tier: 'gecko',
    policySupport: 'gecko_policies',
    policyRoot: 'distribution/policies.json + user.js',
    policyNotice: 'Uses Gecko enterprise policies.json and managed user.js performance preferences.',
    settingsHint: 'about:policies'
  },
  librewolf: {
    id: 'librewolf',
    name: 'LibreWolf',
    family: 'gecko',
    tier: 'gecko',
    policySupport: 'gecko_policies',
    policyRoot: 'distribution/policies.json + user.js',
    policyNotice: 'LibreWolf already disables most telemetry & disk caching by default; optimizer preserves privacy hardening.',
    settingsHint: 'about:policies'
  },
  zen: {
    id: 'zen',
    name: 'Zen Browser',
    family: 'gecko',
    tier: 'gecko',
    policySupport: 'gecko_policies',
    policyRoot: 'distribution/policies.json + user.js',
    policyNotice: 'Includes native Zen vertical-tab idle unloader timeout tuning alongside Gecko policies.',
    settingsHint: 'about:policies'
  }
});

const HKCU_FULL_IDS = new Set(['chrome', 'edge', 'brave', 'vivaldi']);
const GECKO_IDS = new Set(['firefox', 'waterfox', 'librewolf', 'zen']);
const CHROMIUM_IDS = new Set(['chrome', 'edge', 'brave', 'vivaldi', 'opera', 'operagx', 'arc']);

function makePolicyItem(def) {
  if (def.policyKey && REJECTED_LEGACY_POLICIES.has(def.policyKey)) {
    throw new Error(`Rejected deprecated/unsafe policy key: ${def.policyKey}`);
  }
  return Object.freeze({
    kind: 'policy',
    riskTier: 'safe_recommended',
    requiresClosed: false,
    needsAdmin: false,
    valueType: 'dword',
    ...def,
    presetDefaults: Object.freeze({ ...def.presetDefaults })
  });
}

function getBrowserCapabilities(browserId) {
  const key = String(browserId || '').trim().toLowerCase();
  return BROWSER_CAPABILITIES[key] || null;
}

/**
 * Returns the complete curated optimization definitions supported by a specific browser.
 */
function getOptimizationDefinitions(browserId) {
  const id = String(browserId || '').trim().toLowerCase();
  const caps = getBrowserCapabilities(id);
  if (!caps) return [];

  const items = [];

  // 1. RAM & Tab Suspension
  if (id === 'chrome' || id === 'brave' || id === 'vivaldi') {
    items.push(makePolicyItem({
      id: 'memory_saver_savings',
      browserId: id,
      category: 'memory',
      label: 'Memory Saver Aggressiveness',
      mechanism: `${caps.policyRoot}\\MemorySaverModeSavings`,
      policyKey: 'MemorySaverModeSavings',
      impactTags: ['RAM', 'CPU'],
      summary: 'Puts inactive background tabs to sleep cleanly without closing them (replaces deprecated HighEfficiencyModeEnabled).',
      tradeoff: 'Balanced mode rarely reloads tabs; Pro mode (Maximum) reclaims RAM fastest with slightly more tab reloads.',
      controlType: 'select',
      options: [
        { value: null, label: 'Browser Default' },
        { value: 0, label: 'Moderate (0)' },
        { value: 1, label: 'Balanced (1)' },
        { value: 2, label: 'Maximum (2)' }
      ],
      presetDefaults: { default: null, safe_balanced: 1, pro: 2 }
    }));
  }

  if (id === 'edge') {
    items.push(makePolicyItem({
      id: 'edge_sleeping_tabs',
      browserId: id,
      category: 'memory',
      label: 'Sleeping Tabs Enabled',
      mechanism: `${caps.policyRoot}\\SleepingTabsEnabled`,
      policyKey: 'SleepingTabsEnabled',
      impactTags: ['RAM', 'CPU'],
      summary: 'Puts idle background tabs to sleep while keeping them visible on the tab strip.',
      tradeoff: 'Active audio, calls, and pinned tabs stay awake automatically.',
      controlType: 'toggle',
      enabledValue: 1,
      disabledValue: null,
      presetDefaults: { default: null, safe_balanced: 1, pro: 1 }
    }));

    items.push(makePolicyItem({
      id: 'edge_sleeping_timeout',
      browserId: id,
      category: 'memory',
      label: 'Sleeping Tabs Timeout',
      mechanism: `${caps.policyRoot}\\SleepingTabsTimeout`,
      policyKey: 'SleepingTabsTimeout',
      impactTags: ['RAM', 'CPU'],
      summary: 'Controls how quickly inactive Edge tabs release CPU and memory.',
      tradeoff: '15 minutes is seamless; 5 minutes (Pro) cuts RAM faster when juggling 20+ tabs.',
      controlType: 'select',
      options: [
        { value: null, label: 'Browser Default' },
        { value: 1800, label: '30 min' },
        { value: 900, label: '15 min' },
        { value: 300, label: '5 min' }
      ],
      presetDefaults: { default: null, safe_balanced: 900, pro: 300 }
    }));

    items.push(makePolicyItem({
      id: 'edge_startup_boost_off',
      browserId: id,
      category: 'memory',
      label: 'Disable Startup Boost',
      mechanism: `${caps.policyRoot}\\StartupBoostEnabled = 0`,
      policyKey: 'StartupBoostEnabled',
      impactTags: ['RAM'],
      summary: 'Stops Edge from keeping core processes resident in RAM after Windows boot and browser exit.',
      tradeoff: 'Cold launch may take ~0.3s longer; zero idle RAM overhead.',
      controlType: 'toggle',
      enabledValue: 0,
      disabledValue: null,
      presetDefaults: { default: null, safe_balanced: 0, pro: 0 }
    }));
  }

  if (HKCU_FULL_IDS.has(id)) {
    items.push(makePolicyItem({
      id: 'background_mode_off',
      browserId: id,
      category: 'memory',
      label: 'Stop Background Apps on Close',
      mechanism: `${caps.policyRoot}\\BackgroundModeEnabled = 0`,
      policyKey: 'BackgroundModeEnabled',
      impactTags: ['RAM', 'CPU'],
      summary: 'Ensures all browser helper processes exit cleanly when the last window closes.',
      tradeoff: 'Background push extensions pause until you reopen the browser—ideal before gaming.',
      controlType: 'toggle',
      enabledValue: 0,
      disabledValue: null,
      presetDefaults: { default: null, safe_balanced: 0, pro: 0 }
    }));
  }

  if (GECKO_IDS.has(id)) {
    items.push(makePolicyItem({
      id: 'gecko_unload_low_memory',
      browserId: id,
      category: 'memory',
      label: 'Unload Idle Tabs on Low Memory',
      mechanism: 'user.js / policies.json → browser.tabs.unloadOnLowMemory',
      kind: 'gecko_pref',
      prefKey: 'browser.tabs.unloadOnLowMemory',
      valueType: 'boolean',
      impactTags: ['RAM'],
      summary: 'Automatically suspends inactive tabs when Windows enters memory pressure without closing them.',
      tradeoff: 'Zero impact during normal RAM headroom; clicking an unloaded tab reloads it.',
      controlType: 'toggle',
      enabledValue: true,
      disabledValue: null,
      requiresClosed: true,
      presetDefaults: { default: null, safe_balanced: true, pro: true }
    }));

    items.push(makePolicyItem({
      id: 'gecko_bfcache_cap',
      browserId: id,
      category: 'memory',
      label: 'Back/Forward Cache Cap',
      mechanism: 'user.js → browser.sessionhistory.max_total_viewers',
      kind: 'gecko_pref',
      prefKey: 'browser.sessionhistory.max_total_viewers',
      valueType: 'number',
      riskTier: 'optional',
      impactTags: ['RAM'],
      summary: 'Caps how many full page snapshots stay pinned in RAM for instant Back/Forward navigation.',
      tradeoff: 'Pro caps at 2 pages (keeps Back snappy while saving hundreds of MB across many tabs).',
      controlType: 'select',
      options: [
        { value: null, label: 'Browser Default (-1 auto)' },
        { value: 4, label: '4 Pages' },
        { value: 2, label: '2 Pages (Pro)' }
      ],
      requiresClosed: true,
      presetDefaults: { default: null, safe_balanced: null, pro: 2 }
    }));

    if (id === 'zen') {
      items.push(makePolicyItem({
        id: 'zen_tab_unloader_timeout',
        browserId: id,
        category: 'memory',
        label: 'Zen Tab Unloader Timeout',
        mechanism: 'user.js → zen.tab-unloader.timeout-minutes',
        kind: 'gecko_pref',
        prefKey: 'zen.tab-unloader.timeout-minutes',
        valueType: 'number',
        impactTags: ['RAM', 'CPU'],
        summary: 'Tunes Zen Browser’s native vertical-tab unloader so inactive workspaces release RAM predictably.',
        tradeoff: '30 min is gentle for multitasking; 10 min (Pro) curbs heavy tab-hoarding.',
        controlType: 'select',
        options: [
          { value: null, label: 'Browser Default' },
          { value: 30, label: '30 min' },
          { value: 15, label: '15 min' },
          { value: 10, label: '10 min (Pro)' }
        ],
        requiresClosed: true,
        presetDefaults: { default: null, safe_balanced: 30, pro: 10 }
      }));
    }
  }

  // 2. CPU, Network & Bloat Elimination
  if (HKCU_FULL_IDS.has(id)) {
    items.push(makePolicyItem({
      id: 'battery_saver_policy',
      browserId: id,
      category: 'cpu_bloat',
      label: 'Energy Saver Mode (Smart Threshold)',
      mechanism: `${caps.policyRoot}\\BatterySaverModeAvailability = 1`,
      policyKey: 'BatterySaverModeAvailability',
      impactTags: ['CPU', 'GPU'],
      summary: 'Enables throttling of background timers and visual effects automatically when battery drops low.',
      tradeoff: 'Uses documented value 1 (EnabledBelowThreshold); replaces deprecated value 2 and Edge EfficiencyModeEnabled.',
      controlType: 'toggle',
      enabledValue: 1,
      disabledValue: null,
      presetDefaults: { default: null, safe_balanced: 1, pro: 1 }
    }));

    items.push(makePolicyItem({
      id: 'network_prediction_off',
      browserId: id,
      category: 'cpu_bloat',
      label: 'Disable Speculative Preloading',
      mechanism: `${caps.policyRoot}\\NetworkPredictionOptions = 2`,
      policyKey: 'NetworkPredictionOptions',
      riskTier: 'optional',
      impactTags: ['RAM', 'CPU'],
      summary: 'Stops hidden DNS prefetch, TCP preconnect, and background prerendering of links you have not clicked.',
      tradeoff: 'Cuts speculative CPU/RAM churn and unwanted background traffic; first click on a new link may feel marginally slower.',
      controlType: 'toggle',
      enabledValue: 2,
      disabledValue: null,
      presetDefaults: { default: null, safe_balanced: null, pro: 2 }
    }));
  }

  if (id === 'edge') {
    items.push(makePolicyItem({
      id: 'edge_shopping_off',
      browserId: id,
      category: 'cpu_bloat',
      label: 'Disable Shopping Assistant',
      mechanism: `${caps.policyRoot}\\EdgeShoppingAssistantEnabled = 0`,
      policyKey: 'EdgeShoppingAssistantEnabled',
      impactTags: ['CPU', 'RAM'],
      summary: 'Removes built-in coupon/price-comparison page scanners running on e-commerce sites.',
      tradeoff: 'No impact on normal browsing; disables Edge popup coupon alerts.',
      controlType: 'toggle',
      enabledValue: 0,
      disabledValue: null,
      presetDefaults: { default: null, safe_balanced: 0, pro: 0 }
    }));

    items.push(makePolicyItem({
      id: 'edge_recommendations_off',
      browserId: id,
      category: 'cpu_bloat',
      label: 'Disable Promo Notifications & Tips',
      mechanism: `${caps.policyRoot}\\ShowRecommendationsEnabled = 0`,
      policyKey: 'ShowRecommendationsEnabled',
      impactTags: ['CPU'],
      summary: 'Stops Edge feature tips, assistance flyouts, and promotional banners.',
      tradeoff: 'Cleaner, quieter UI with zero downside.',
      controlType: 'toggle',
      enabledValue: 0,
      disabledValue: null,
      presetDefaults: { default: null, safe_balanced: 0, pro: 0 }
    }));

    items.push(makePolicyItem({
      id: 'edge_sidebar_off',
      browserId: id,
      category: 'cpu_bloat',
      label: 'Disable Hubs Sidebar Overlay',
      mechanism: `${caps.policyRoot}\\HubsSidebarEnabled = 0`,
      policyKey: 'HubsSidebarEnabled',
      riskTier: 'optional',
      impactTags: ['RAM', 'CPU', 'GPU'],
      summary: 'Turns off the persistent right-side webview sidebar launcher.',
      tradeoff: 'Removes sidebar quick apps in exchange for leaner memory and GPU compositor load.',
      controlType: 'toggle',
      enabledValue: 0,
      disabledValue: null,
      presetDefaults: { default: null, safe_balanced: null, pro: 0 }
    }));

    items.push(makePolicyItem({
      id: 'edge_diagnostics_minimal',
      browserId: id,
      category: 'cpu_bloat',
      label: 'Minimal Diagnostic Telemetry',
      mechanism: `${caps.policyRoot}\\DiagnosticData = 1`,
      policyKey: 'DiagnosticData',
      riskTier: 'optional',
      impactTags: ['CPU'],
      summary: 'Restricts Edge usage reporting to required baseline telemetry only.',
      tradeoff: 'Reduces background reporting activity while preserving browser stability.',
      controlType: 'toggle',
      enabledValue: 1,
      disabledValue: null,
      presetDefaults: { default: null, safe_balanced: null, pro: 1 }
    }));
  }

  if (id === 'brave') {
    items.push(makePolicyItem({
      id: 'brave_ai_chat_off',
      browserId: id,
      category: 'cpu_bloat',
      label: 'Disable Built-In Leo AI Chat',
      mechanism: `${caps.policyRoot}\\BraveAIChatEnabled = 0`,
      policyKey: 'BraveAIChatEnabled',
      riskTier: 'optional',
      impactTags: ['RAM', 'CPU'],
      summary: 'Turns off Brave’s bundled AI sidebar UI and background hooks.',
      tradeoff: 'Brave Shields, ad-blocking, and privacy protections stay 100% intact.',
      controlType: 'toggle',
      enabledValue: 0,
      disabledValue: null,
      presetDefaults: { default: null, safe_balanced: null, pro: 0 }
    }));

    items.push(makePolicyItem({
      id: 'brave_wallet_off',
      browserId: id,
      category: 'cpu_bloat',
      label: 'Disable Built-In Crypto Wallet',
      mechanism: `${caps.policyRoot}\\BraveWalletDisabled = 1`,
      policyKey: 'BraveWalletDisabled',
      riskTier: 'optional',
      impactTags: ['RAM', 'CPU'],
      summary: 'Prevents Brave Wallet services from loading when you do not use crypto features.',
      tradeoff: 'Uncheck if you actively store keys or connect Web3 sites via Brave Wallet.',
      controlType: 'toggle',
      enabledValue: 1,
      disabledValue: null,
      presetDefaults: { default: null, safe_balanced: null, pro: 1 }
    }));

    items.push(makePolicyItem({
      id: 'brave_rewards_off',
      browserId: id,
      category: 'cpu_bloat',
      label: 'Disable Brave Rewards Daemon',
      mechanism: `${caps.policyRoot}\\BraveRewardsDisabled = 1`,
      policyKey: 'BraveRewardsDisabled',
      riskTier: 'optional',
      impactTags: ['RAM', 'CPU'],
      summary: 'Stops Brave Rewards/BAT polling and promo services in the background.',
      tradeoff: 'Uncheck if you actively earn BAT rewards.',
      controlType: 'toggle',
      enabledValue: 1,
      disabledValue: null,
      presetDefaults: { default: null, safe_balanced: null, pro: 1 }
    }));
  }

  if (GECKO_IDS.has(id)) {
    items.push(makePolicyItem({
      id: 'gecko_disable_telemetry',
      browserId: id,
      category: 'cpu_bloat',
      label: 'Disable Telemetry, Studies & Pocket',
      mechanism: 'distribution/policies.json → DisableTelemetry / DisableFirefoxStudies / DisablePocket',
      kind: 'gecko_policy_bundle',
      policyBundle: {
        DisableTelemetry: true,
        DisablePocket: true,
        DisableFirefoxStudies: true
      },
      valueType: 'boolean',
      impactTags: ['CPU'],
      summary: 'Eliminates periodic telemetry submissions, Normandy studies, and Pocket background hooks.',
      tradeoff: 'Writing distribution/policies.json inside Program Files may prompt for Administrator access.',
      controlType: 'toggle',
      enabledValue: true,
      disabledValue: null,
      needsAdmin: true,
      presetDefaults: { default: null, safe_balanced: true, pro: true }
    }));

    items.push(makePolicyItem({
      id: 'gecko_disable_promos',
      browserId: id,
      category: 'cpu_bloat',
      label: 'Disable Sponsored Suggestions & Promos',
      mechanism: 'distribution/policies.json → UserMessaging & FirefoxSuggest',
      kind: 'gecko_policy_bundle',
      policyBundle: {
        UserMessaging: {
          ExtensionRecommendations: false,
          FeatureRecommendations: false,
          UrlbarInterventions: false,
          MoreFromMozilla: false,
          Locked: true
        },
        FirefoxSuggest: {
          WebSuggestions: false,
          SponsoredSuggestions: false,
          OnlineEnabled: false,
          Locked: true
        }
      },
      valueType: 'boolean',
      impactTags: ['CPU', 'RAM'],
      summary: 'Turns off online address-bar suggestions, sponsored links, and promo popups.',
      tradeoff: 'Local bookmark and history search still work instantaneously.',
      controlType: 'toggle',
      enabledValue: true,
      disabledValue: null,
      needsAdmin: true,
      presetDefaults: { default: null, safe_balanced: true, pro: true }
    }));
  }

  // 3. GPU & Safe Profile Maintenance (applies across ALL 11 browsers including Opera, Opera GX, Arc!)
  items.push(makePolicyItem({
    id: 'maint_http_cache',
    browserId: id,
    category: 'gpu_hygiene',
    kind: 'maintenance',
    label: 'Prune HTTP & Crash Dump Cache',
    mechanism: id === 'firefox' || GECKO_IDS.has(id)
      ? 'Contents-only cleanup: cache2 & Crash Reports'
      : 'Contents-only cleanup: Cache / Cache_Data & Crashpad reports',
    impactTags: ['RAM', 'Disk'],
    summary: 'Clears stale web cache and obsolete crash dumps while preserving parent folders, logins, history, and cookies.',
    tradeoff: 'Requires browser closed. Previously cached images re-download once on next visit.',
    controlType: 'toggle',
    enabledValue: true,
    disabledValue: false,
    requiresClosed: true,
    presetDefaults: { default: false, safe_balanced: true, pro: true }
  }));

  if (CHROMIUM_IDS.has(id)) {
    items.push(makePolicyItem({
      id: 'maint_gpu_shader_cache',
      browserId: id,
      category: 'gpu_hygiene',
      kind: 'maintenance',
      label: 'Rebuild GPUCache & DawnCache Shaders',
      mechanism: 'Contents-only cleanup: GPUCache, DawnCache, ShaderCache',
      riskTier: 'optional',
      impactTags: ['GPU', 'Disk'],
      summary: 'Forces regeneration of clean WebGL/WebGPU shader pipelines to fix flicker, bloat, or stale driver shaders.',
      tradeoff: 'Requires browser closed. First scroll/animation on heavy 3D pages compiles fresh shaders briefly.',
      controlType: 'toggle',
      enabledValue: true,
      disabledValue: false,
      requiresClosed: true,
      presetDefaults: { default: false, safe_balanced: false, pro: true }
    }));

    items.push(makePolicyItem({
      id: 'maint_code_cache',
      browserId: id,
      category: 'gpu_hygiene',
      kind: 'maintenance',
      label: 'Prune Compiled JS Code Cache',
      mechanism: 'Contents-only cleanup: Code Cache',
      riskTier: 'optional',
      impactTags: ['Disk', 'CPU'],
      summary: 'Removes stale V8 compiled bytecode cache left behind by old web app releases.',
      tradeoff: 'Requires browser closed. Rebuilds automatically as you revisit active sites.',
      controlType: 'toggle',
      enabledValue: true,
      disabledValue: false,
      requiresClosed: true,
      presetDefaults: { default: false, safe_balanced: false, pro: true }
    }));

    items.push(makePolicyItem({
      id: 'maint_service_worker_cache',
      browserId: id,
      category: 'gpu_hygiene',
      kind: 'maintenance',
      label: 'Clear Service Worker CacheStorage',
      mechanism: 'Contents-only cleanup: Service Worker\\CacheStorage',
      riskTier: 'optional',
      impactTags: ['Disk', 'RAM'],
      summary: 'Reclaims gigabytes of orphaned offline PWA caches that standard browser cache clearers miss.',
      tradeoff: 'Cookies, logins, IndexedDB, and LocalStorage remain untouched; offline PWAs re-fetch assets on next launch.',
      controlType: 'toggle',
      enabledValue: true,
      disabledValue: false,
      requiresClosed: true,
      presetDefaults: { default: false, safe_balanced: false, pro: true }
    }));
  }

  items.push(makePolicyItem({
    id: 'maint_sqlite_vacuum',
    browserId: id,
    category: 'gpu_hygiene',
    kind: 'maintenance',
    label: 'Backup, Integrity-Check & VACUUM DBs',
    mechanism: GECKO_IDS.has(id)
      ? 'places.sqlite / favicons.sqlite → backup → PRAGMA integrity_check → VACUUM'
      : 'History / Favicons / Web Data → backup → PRAGMA integrity_check → VACUUM',
    riskTier: 'optional',
    impactTags: ['Disk', 'CPU'],
    summary: 'Compacts fragmented profile SQLite databases only when the browser is closed and verified backup succeeds.',
    tradeoff: 'Never touches Cookies or Passwords. Auto-restores backup if integrity check fails; skipped safely if SQLite engine is unavailable.',
    controlType: 'toggle',
    enabledValue: true,
    disabledValue: false,
    requiresClosed: true,
    presetDefaults: { default: false, safe_balanced: false, pro: true }
  }));

  return items;
}

/**
 * Returns the desired policy/pref value map for a given preset.
 */
function getPresetTargets(browserId, preset = 'safe_balanced') {
  const normalizedPreset = ['default', 'safe_balanced', 'pro'].includes(preset)
    ? preset
    : 'safe_balanced';
  const defs = getOptimizationDefinitions(browserId);
  const targets = {};
  for (const def of defs) {
    targets[def.id] = def.presetDefaults[normalizedPreset];
  }
  return targets;
}

/**
 * Compares live managed policy/pref values against Safe Balanced & Pro Mode presets.
 * Maintenance actions are one-shot operations and do not pollute persistent preset status.
 */
function classifyBrowserPreset(browserId, currentValues = {}) {
  const defs = getOptimizationDefinitions(browserId).filter((d) => d.kind !== 'maintenance');
  if (defs.length === 0) return 'maintenance_only';

  const matches = (presetName) => defs.every((d) => {
    const cur = currentValues[d.id] === undefined ? null : currentValues[d.id];
    const target = d.presetDefaults[presetName] === undefined ? null : d.presetDefaults[presetName];
    return cur === target;
  });

  if (matches('pro')) return 'pro';
  if (matches('safe_balanced')) return 'safe_balanced';
  if (matches('default')) return 'default';
  return 'custom';
}

/**
 * Computes the exact change delta required to transition a browser to a preset.
 */
function computePresetDiff(browserId, currentValues = {}, targetPreset = 'safe_balanced') {
  const defs = getOptimizationDefinitions(browserId);
  const changes = [];
  let requiresClosed = false;
  let needsAdmin = false;

  for (const def of defs) {
    const targetValue = def.presetDefaults[targetPreset] ?? null;
    if (def.kind === 'maintenance') {
      if (targetValue === true) {
        changes.push({
          itemId: def.id,
          label: def.label,
          kind: def.kind,
          category: def.category,
          from: false,
          to: true,
          impactTags: def.impactTags,
          requiresClosed: Boolean(def.requiresClosed),
          needsAdmin: Boolean(def.needsAdmin),
          tradeoff: def.tradeoff
        });
        if (def.requiresClosed) requiresClosed = true;
      }
      continue;
    }

    const cur = currentValues[def.id] === undefined ? null : currentValues[def.id];
    if (cur !== targetValue) {
      changes.push({
        itemId: def.id,
        label: def.label,
        kind: def.kind,
        category: def.category,
        from: cur,
        to: targetValue,
        impactTags: def.impactTags,
        requiresClosed: Boolean(def.requiresClosed),
        needsAdmin: Boolean(def.needsAdmin),
        tradeoff: def.tradeoff
      });
      if (def.requiresClosed) requiresClosed = true;
      if (def.needsAdmin) needsAdmin = true;
    }
  }

  return {
    browserId,
    targetPreset,
    changes,
    totalChanges: changes.length,
    liveSafeCount: changes.filter((c) => !c.requiresClosed).length,
    closedRequiredCount: changes.filter((c) => c.requiresClosed).length,
    requiresClosed,
    needsAdmin
  };
}

/**
 * Strict JSON config health validator (never throws).
 */
function validateJsonHealth(rawText) {
  if (typeof rawText !== 'string') {
    return { valid: false, error: 'Non-string JSON content', byteLength: 0 };
  }
  const cleaned = rawText.replace(/^\uFEFF/, '');
  const byteLength = Buffer.byteLength(cleaned, 'utf8');
  if (!cleaned.trim()) {
    return { valid: false, error: 'Empty JSON configuration file', byteLength };
  }
  try {
    const parsed = JSON.parse(cleaned);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return { valid: false, error: 'Root value is not a JSON object', byteLength };
    }
    return { valid: true, error: null, byteLength, parsed };
  } catch (err) {
    return { valid: false, error: err?.message || 'Malformed JSON syntax', byteLength };
  }
}

/**
 * Summarizes Fault Doctor findings cleanly for UI KPI displays.
 */
function scoreBrowserFaults(findings = []) {
  const list = Array.isArray(findings) ? findings : [];
  let criticalCount = 0;
  let warningCount = 0;
  let infoCount = 0;
  let reclaimableBytes = 0;
  let autoFixableCount = 0;

  for (const f of list) {
    if (!f) continue;
    if (f.severity === 'critical') criticalCount++;
    else if (f.severity === 'warning') warningCount++;
    else if (f.severity === 'info') infoCount++;
    if (Number.isFinite(Number(f.reclaimableBytes)) && Number(f.reclaimableBytes) > 0) {
      reclaimableBytes += Number(f.reclaimableBytes);
    }
    if (f.safeAutoFix) autoFixableCount++;
  }

  return {
    totalFaults: criticalCount + warningCount,
    criticalCount,
    warningCount,
    infoCount,
    reclaimableBytes,
    autoFixableCount,
    status: criticalCount > 0 ? 'critical' : warningCount > 0 ? 'warning' : 'healthy'
  };
}

function isRejectedLegacyPolicy(policyName) {
  return REJECTED_LEGACY_POLICIES.has(String(policyName || '').trim());
}

module.exports = {
  REJECTED_LEGACY_POLICIES,
  REJECTED_TWEAKS_TRANSPARENCY,
  BROWSER_CAPABILITIES,
  HKCU_FULL_IDS,
  GECKO_IDS,
  CHROMIUM_IDS,
  getBrowserCapabilities,
  getOptimizationDefinitions,
  getPresetTargets,
  classifyBrowserPreset,
  computePresetDiff,
  validateJsonHealth,
  scoreBrowserFaults,
  isRejectedLegacyPolicy
};
