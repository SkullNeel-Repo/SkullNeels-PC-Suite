/**
 * Browser Preview IPC Shim for SkullNeel's PC Suite
 *
 * Activates ONLY when running in a standard web browser where Electron's
 * preload bridge (`window.electronAPI`) is absent. Inside the native Electron
 * Windows desktop app, `installWebElectronShim()` is a complete no-op.
 */

import { APPSTORE_CATALOG } from '../data/appStoreCatalog.mjs';

const APP_VERSION = '2.8.12';
const _shimState = {};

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
    { id: 'webview2_cache', name: 'Microsoft Edge WebView2 App Caches', description: 'Embedded EdgeWebView2 GPU, script & HTTP caches across desktop apps', defaultSelected: true, mockBytes: 342 * 1024 * 1024, mockFiles: 495 },
    { id: 'error_reporting', name: 'Windows Error Reporting (WER)', description: 'Archived Windows Error Reporting crash queue telemetry folders', defaultSelected: true, mockBytes: 128 * 1024 * 1024, mockFiles: 34 },
    { id: 'windows_logs', name: 'Windows Log Files', description: 'Diagnostic CBS and setup logs', defaultSelected: true, mockBytes: 152 * 1024 * 1024, mockFiles: 47 },
    { id: 'directx_shader_cache', name: 'DirectX Shader Cache (D3DSCache)', description: 'Compiled Direct3D pipeline cache (regenerates cleanly on launch)', defaultSelected: false, mockBytes: 390 * 1024 * 1024, mockFiles: 128 },
    { id: 'gpu_driver_packages', name: 'Unpacked GPU Driver Installers (NVIDIA / AMD)', description: 'Leftover setup folders in C:\\NVIDIA, C:\\AMD & NVIDIA Downloader', defaultSelected: false, mockBytes: 2840 * 1024 * 1024, mockFiles: 214 },
    { id: 'wininet_cache', name: 'Windows INetCache (Legacy & Office Web Cache)', description: 'Windows WinINet HTTP cache files in %LOCALAPPDATA%', defaultSelected: false, mockBytes: 88 * 1024 * 1024, mockFiles: 192 },
    { id: 'thumbnails', name: 'Thumbnail Cache', description: 'Explorer image/video thumbnail cache databases', defaultSelected: false, mockBytes: 94 * 1024 * 1024, mockFiles: 19 },
    { id: 'crash_dumps', name: 'Crash Dumps & Minidumps', description: 'Windows BSOD minidumps and local app crash dumps', defaultSelected: false, mockBytes: 215 * 1024 * 1024, mockFiles: 12 },
    { id: 'recycle_bin', name: 'Recycle Bin', description: 'Permanently empty deleted items in Recycle Bin', defaultSelected: false, mockBytes: 612 * 1024 * 1024, mockFiles: 88 },
    { id: 'recent_items', name: 'Recent Documents & JumpLists', description: 'Shortcut links in Quick Access and Jump Lists', defaultSelected: false, mockBytes: 6 * 1024 * 1024, mockFiles: 134 }
  ],
  system: [
    { id: 'software_distribution', name: 'Windows Update Download Cache', description: 'Redundant SoftwareDistribution download staging files', defaultSelected: true, mockBytes: 1180 * 1024 * 1024, mockFiles: 96 },
    { id: 'delivery_optimization', name: 'Delivery Optimization Cache', description: 'Peer-to-peer Windows Update cache fragments', defaultSelected: true, mockBytes: 540 * 1024 * 1024, mockFiles: 41 },
    { id: 'dns_resolver_cache', name: 'DNS Resolver Cache', description: 'Flushes stale Windows DNS lookup cache (ipconfig /flushdns)', defaultSelected: false, mockBytes: 64 * 1024, mockFiles: 124 },
    { id: 'windows_panther_logs', name: 'Windows Setup & Panther Upgrade Logs', description: 'Historical *.log and *.etl setup logs in C:\\Windows\\Panther', defaultSelected: false, mockBytes: 175 * 1024 * 1024, mockFiles: 28 },
    { id: 'defender_scans', name: 'Windows Defender Scan History', description: 'Older scan log history entries', defaultSelected: false, mockBytes: 28 * 1024 * 1024, mockFiles: 35 },
    { id: 'prefetch', name: 'Windows Prefetch', description: 'Application preloading traces (*.pf) in C:\\Windows\\Prefetch', defaultSelected: false, mockBytes: 42 * 1024 * 1024, mockFiles: 164 },
    { id: 'event_logs', name: 'Windows Event Logs', description: 'Application, System, Security & Setup logs in Event Viewer', defaultSelected: false, mockBytes: 96 * 1024 * 1024, mockFiles: 4 },
    { id: 'dism_cleanup', name: 'WinSxS Superseded Components (DISM)', description: 'Runs DISM StartComponentCleanup to reclaim superseded updates', defaultSelected: false, mockBytes: 1450 * 1024 * 1024, mockFiles: 420 }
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
  const launchpadEmitter = createEmitter();

  const LAUNCHPAD_STEP_DEFS = [
    {
      id: 'anti_cheat_guard',
      title: 'Anti-Cheat & Process Safety Check',
      description: 'Verifies no protected game or anti-cheat session conflicts before modifying background memory.',
      icon: 'security',
      category: 'Safety',
      reversible: false,
      defaultEnabled: true
    },
    {
      id: 'health_driver_check',
      title: 'System Health & GPU Driver Check',
      description: 'Read-only check for thermal headroom, free RAM, pending Windows reboot flags, and GPU driver status.',
      icon: 'health',
      category: 'Health',
      reversible: false,
      defaultEnabled: true
    },
    {
      id: 'ram_headroom',
      title: 'Idle RAM Headroom Trim',
      description: 'Reclaims stale background working sets strictly before a game starts (auto-skipped while playing).',
      icon: 'ram',
      category: 'Memory',
      reversible: false,
      defaultEnabled: true
    },
    {
      id: 'browser_trim',
      title: 'Background Browser Memory Sweep',
      description: 'Trims idle Chromium & Gecko tab memory without closing tabs or touching active foreground windows.',
      icon: 'browser',
      category: 'Browsers',
      reversible: false,
      defaultEnabled: true
    },
    {
      id: 'gaming_ultra',
      title: 'Gaming Ultra Mode & Power Plan',
      description: 'Captures your current Windows power profile and engages Gaming Ultra Mode with full 1-click rollback.',
      icon: 'gaming',
      category: 'Power',
      reversible: true,
      defaultEnabled: true
    },
    {
      id: 'dns_preflight',
      title: 'DNS & Latency Pre-Flight Probe',
      description: 'Measures active route responsiveness and confirms encrypted DNS readiness before match queues.',
      icon: 'dns',
      category: 'Network',
      reversible: false,
      defaultEnabled: true
    },
    {
      id: 'focus_shield',
      title: 'Background Focus Shield',
      description: 'Engages reversible quiet maintenance pause so scheduled background sweeps stay silent during play.',
      icon: 'work_focus',
      category: 'Automation',
      reversible: true,
      defaultEnabled: true
    }
  ];

  const loadPreviewLaunchpad = () => {
    const defaults = {
      version: 1,
      autoTriggerEnabled: false,
      autoRestoreOnExit: true,
      rideTransitionEnabled: true,
      enabledSteps: LAUNCHPAD_STEP_DEFS.reduce((acc, s) => { acc[s.id] = s.defaultEnabled; return acc; }, {}),
      activeSession: null,
      history: []
    };
    try {
      const raw = typeof localStorage !== 'undefined' ? localStorage.getItem('sn_launchpad_preview_v1') : null;
      if (!raw) return defaults;
      const parsed = JSON.parse(raw);
      return {
        ...defaults,
        ...parsed,
        enabledSteps: { ...defaults.enabledSteps, ...(parsed?.enabledSteps || {}) },
        history: Array.isArray(parsed?.history) ? parsed.history.slice(0, 12) : []
      };
    } catch {
      return defaults;
    }
  };

  let launchpadData = loadPreviewLaunchpad();
  let launchpadRunning = false;

  const savePreviewLaunchpad = () => {
    try {
      if (typeof localStorage !== 'undefined') {
        localStorage.setItem('sn_launchpad_preview_v1', JSON.stringify(launchpadData));
      }
    } catch {}
  };

  const getLaunchpadPublicState = () => {
    const sess = launchpadData.activeSession;
    let activeReversibleCount = 0;
    let revertedCount = 0;
    let totalReclaimedMb = 0;
    if (sess && Array.isArray(sess.steps)) {
      for (const s of sess.steps) {
        if (s.reclaimedMb > 0) totalReclaimedMb += Number(s.reclaimedMb);
        if (s.reversible && s.status === 'done' && !s.reverted) activeReversibleCount += 1;
        if (s.reversible && s.reverted) revertedCount += 1;
      }
    }
    return {
      stepDefinitions: LAUNCHPAD_STEP_DEFS,
      autoTriggerEnabled: Boolean(launchpadData.autoTriggerEnabled),
      autoRestoreOnExit: Boolean(launchpadData.autoRestoreOnExit),
      rideTransitionEnabled: launchpadData.rideTransitionEnabled !== false,
      enabledSteps: { ...launchpadData.enabledSteps },
      activeSession: sess ? {
        ...sess,
        steps: sess.steps.map((s) => ({ ...s })),
        activeReversibleCount,
        revertedCount,
        totalReclaimedMb: Number(totalReclaimedMb.toFixed(1))
      } : null,
      history: launchpadData.history.slice(0, 12),
      runInFlight: launchpadRunning
    };
  };

  const automationEmitter = createEmitter();
  const AUTO_TRIGGER_TYPES = [
    { id: 'game_launch', label: 'Game launches', description: 'Fires when a tracked game process starts (RAM trim auto-guarded).' },
    { id: 'game_exit', label: 'Game exits', description: 'Fires when a tracked game session closes.' },
    { id: 'idle_ac', label: 'PC idle on AC power', description: 'Fires after the system stays idle while plugged in.' },
    { id: 'ram_threshold', label: 'System RAM crosses %', description: 'Fires when memory usage stays above your chosen threshold.' },
    { id: 'browser_ram_threshold', label: 'Browser RAM crosses MB', description: 'Fires when open browsers exceed your chosen MB budget.' },
    { id: 'gpu_temp_threshold', label: 'GPU temp crosses °C', description: 'Fires when GPU temperature hits your thermal threshold.' },
    { id: 'vram_threshold', label: 'GPU VRAM crosses %', description: 'Fires when dedicated GPU memory usage hits your budget.' }
  ];
  const AUTO_ACTION_TYPES = [
    { id: 'engage_gaming_ultra', label: 'Engage Gaming Ultra Mode', reversible: true, category: 'Power', description: 'Captures current power plan and engages Gaming Ultra.' },
    { id: 'restore_defaults', label: 'Restore Defaults', reversible: false, category: 'Power', description: 'Reverts active Gaming Ultra and Focus Shield overrides.' },
    { id: 'trim_idle_ram', label: 'Trim Idle RAM Safely', reversible: false, category: 'Memory', gameGuarded: true, description: 'Reclaims idle working sets (auto-skipped during active gameplay).' },
    { id: 'trim_browsers', label: 'Trim Background Browsers', reversible: false, category: 'Browsers', gameGuarded: true, description: 'Trims idle Chromium & Gecko tab memory without closing tabs.' },
    { id: 'switch_dns', label: 'Switch DNS Preset', reversible: true, category: 'Network', description: 'Switches active adapter DNS with original preset saved for undo.' },
    { id: 'dns_latency_check', label: 'Run DNS Latency Check', reversible: false, category: 'Network', description: 'Read-only ping probe verifying resolver responsiveness.' },
    { id: 'quick_clean_temp', label: 'Quick Clean Temp Cache', reversible: false, category: 'Cleanup', description: 'Safely sweeps stale user temp files with zero system file risk.' }
  ];
  const AUTO_TEMPLATES = [
    {
      templateId: 'tpl-competitive-launch',
      name: 'Competitive Launch Boost',
      description: 'Boosts power plan and verifies DNS latency whenever a game starts (zero mid-game RAM flush).',
      trigger: { type: 'game_launch', gameName: '' },
      actions: [{ type: 'engage_gaming_ultra' }, { type: 'dns_latency_check' }],
      cooldownMinutes: 2
    },
    {
      templateId: 'tpl-post-game-cooldown',
      name: 'Post-Game Cool-Down',
      description: 'Restores Balanced power and safely trims idle background RAM right after a game exits.',
      trigger: { type: 'game_exit', gameName: '' },
      actions: [{ type: 'restore_defaults' }, { type: 'trim_idle_ram' }],
      cooldownMinutes: 2
    },
    {
      templateId: 'tpl-browser-relief',
      name: 'Heavy Browser Relief',
      description: 'Trims background browser memory automatically when open tabs exceed 4 GB (skipped mid-game).',
      trigger: { type: 'browser_ram_threshold', thresholdMb: 4096 },
      actions: [{ type: 'trim_browsers' }],
      cooldownMinutes: 15
    },
    {
      templateId: 'tpl-idle-ac-refresh',
      name: 'Idle AC Refresh',
      description: 'Sweeps stale temp files and trims idle RAM after 15 minutes idle on AC power.',
      trigger: { type: 'idle_ac', idleMinutes: 15 },
      actions: [{ type: 'quick_clean_temp' }, { type: 'trim_idle_ram' }],
      cooldownMinutes: 60
    },
    {
      templateId: 'tpl-gpu-thermal-guard',
      name: 'GPU Thermal Guard',
      description: 'Restores Balanced power when GPU temperature reaches 83°C to ease sustained heat and fan noise.',
      trigger: { type: 'gpu_temp_threshold', thresholdC: 83 },
      actions: [{ type: 'restore_defaults' }],
      cooldownMinutes: 10
    },
    {
      templateId: 'tpl-vram-relief',
      name: 'VRAM Pressure Relief',
      description: 'Trims idle background browser memory when VRAM climbs past 85% (auto-skipped mid-game).',
      trigger: { type: 'vram_threshold', thresholdPct: 85 },
      actions: [{ type: 'trim_browsers' }, { type: 'trim_idle_ram' }],
      cooldownMinutes: 15
    },
    {
      templateId: 'tpl-streaming-prep',
      name: 'Low-Latency Network Prep',
      description: 'Switches to Cloudflare DNS and verifies latency before competitive sessions or streams.',
      trigger: { type: 'game_launch', gameName: '' },
      actions: [{ type: 'switch_dns', preset: 'cloudflare' }, { type: 'dns_latency_check' }],
      cooldownMinutes: 5
    }
  ];
  const AUTO_ACTION_MAP = new Map(AUTO_ACTION_TYPES.map((a) => [a.id, a]));

  const loadPreviewAutomation = () => {
    const nowIso = new Date().toISOString();
    const defaults = {
      version: 1,
      paused: false,
      rules: [
        {
          id: 'rule-seed-launch',
          name: 'Competitive Launch Boost',
          description: 'Boosts power plan and checks DNS latency when a game launches.',
          enabled: true,
          trigger: { type: 'game_launch', gameName: '' },
          actions: [{ type: 'engage_gaming_ultra' }, { type: 'dns_latency_check' }],
          cooldownMinutes: 2,
          lastRunAt: null,
          runCount: 0,
          createdAt: nowIso,
          updatedAt: nowIso
        },
        {
          id: 'rule-seed-browser',
          name: 'Heavy Browser Relief',
          description: 'Trims idle background browser memory when tabs exceed 4 GB.',
          enabled: true,
          trigger: { type: 'browser_ram_threshold', thresholdMb: 4096 },
          actions: [{ type: 'trim_browsers' }],
          cooldownMinutes: 15,
          lastRunAt: null,
          runCount: 0,
          createdAt: nowIso,
          updatedAt: nowIso
        }
      ],
      executionLog: []
    };
    try {
      const raw = typeof localStorage !== 'undefined' ? localStorage.getItem('sn_automation_rules_v1') : null;
      if (!raw) return defaults;
      const parsed = JSON.parse(raw);
      return {
        ...defaults,
        ...parsed,
        rules: Array.isArray(parsed?.rules) ? parsed.rules : defaults.rules,
        executionLog: Array.isArray(parsed?.executionLog) ? parsed.executionLog.slice(0, 60) : []
      };
    } catch {
      return defaults;
    }
  };

  let autoData = loadPreviewAutomation();
  const savePreviewAutomation = () => {
    try {
      if (typeof localStorage !== 'undefined') localStorage.setItem('sn_automation_rules_v1', JSON.stringify(autoData));
    } catch {}
  };
  const getAutomationPublicState = () => ({
    paused: Boolean(autoData.paused),
    rules: autoData.rules.map((r) => ({ ...r, trigger: { ...r.trigger }, actions: r.actions.map((a) => ({ ...a })) })),
    executionLog: autoData.executionLog.map((e) => ({ ...e, steps: (e.steps || []).map((s) => ({ ...s })) })),
    triggerTypes: AUTO_TRIGGER_TYPES,
    actionTypes: AUTO_ACTION_TYPES,
    starterTemplates: AUTO_TEMPLATES
  });
  const schedulerRunEmitter = createEmitter();

  let appTheme = 'forged-carbon';
  let overlayEnabled = false;
  let speedtestAborted = false;
  let cleanAborted = false;
  let wingetAborted = false;
  let appBwWatchActive = false;
  let previousHudSnapshot = null;
  const healthMaintenanceState = {
    lastQuickCleanAt: null,
    lastDnsFlushAt: null,
    lastRamTrimAt: null,
    lastRestorePointAt: null
  };

  let traySettings = {
    closeToTray: true,
    runAtStartup: false,
    startMinimized: false,
    showTraySpeedWidget: true,
    showStatsOverlay: false,
    statsHudMode: 'compact',
    statsHudScale: 1.0,
    hudFontSize: 'medium',
    statsHudCorner: 'top-left',
    statsHudLayout: 'horizontal',
    themeMotionMode: (() => {
      try {
        const stored = globalThis.localStorage?.getItem('skullneel_theme_motion');
        return stored === 'static' || stored === 'animated' ? stored : 'animated';
      } catch {
        return 'animated';
      }
    })(),
    statsHudOffsetX: 6,
    statsHudOffsetY: 0,
    netHudCorner: 'middle-left',
    netHudOffsetX: 0,
    netHudOffsetY: 0,
    hudOpacity: 0.85,
    hudGraphTheme: { curveColor: '', pulseColor: '#fde047', gridColor: '#ffffff', gridOpacity: 0.12 },
    hudToggleHotkey: 'Alt+Shift+P',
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
    visualMode: (() => {
      try {
        const stored = globalThis.localStorage?.getItem('skullneel_visual_mode');
        return stored === 'full_3d' || stored === 'lite' || stored === 'reduced_motion' ? stored : 'full_3d';
      } catch {
        return 'full_3d';
      }
    })(),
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
    vramUsedGB: 4.8,
    vramTotalGB: 16.0,
    vramPercent: 30,
    fps: 144,
    renderedFps: 48,
    frameGenActive: true,
    fgMultiplier: 3,
    fps1Low: 129,
    fps01Low: 118,
    avgFrameTimeMs: 6.9,
    updatedAt: Date.now(),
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
    { root: 'C:\\', label: 'System NVMe', totalBytes: 2000e9, usedBytes: 860e9, freeBytes: 1140e9, usedPercent: 43, totalFormatted: '1.82 TB', freeFormatted: '1.04 TB', usedFormatted: '800.94 GB', mediaType: 'NVMe' },
    { root: 'D:\\', label: 'Games NVMe', totalBytes: 2000e9, usedBytes: 1240e9, freeBytes: 760e9, usedPercent: 62, totalFormatted: '1.82 TB', freeFormatted: '707.81 GB', usedFormatted: '1.13 TB', mediaType: 'NVMe' }
  ];

  const adapters = [
    { Name: 'Ethernet', InterfaceDescription: 'Intel(R) Ethernet Controller (3) I225-V', Status: 'Up', LinkSpeed: '2.5 Gbps', MacAddress: 'D4-5D-64-XX-XX-XX', IPAddress: '192.168.1.42' },
    { Name: 'Wi-Fi', InterfaceDescription: 'Intel(R) Wi-Fi 6E AX210 160MHz', Status: 'Disconnected', LinkSpeed: '0 bps', MacAddress: 'A8-7E-EA-XX-XX-XX', IPAddress: '' }
  ];

  const dnsByAdapter = {
    Ethernet: { adapter: 'Ethernet', ipv4: ['1.1.1.1', '1.0.0.1'], ipv6: [], dohEnabled: true, mode: 'Static + DoH' },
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

  function buildGamingUltraSnapshot(active) {
    const isOn = Boolean(active);
    const checks = [
      {
        id: 'power_plan',
        label: 'Windows Power Plan & CPU Min State',
        verified: isOn,
        current: isOn ? 'Ultimate Performance · AC Min CPU 100%' : 'Balanced · AC Min CPU 5%',
        target: 'Ultimate / High Performance (or AC Min CPU 100%)',
        location: 'powercfg /getactivescheme'
      },
      {
        id: 'mmcss_network',
        label: 'MMCSS Network Throttling & Responsiveness',
        verified: isOn,
        current: isOn ? 'NetworkThrottlingIndex=0xFFFFFFFF · Resp=0' : 'NetworkThrottlingIndex=10 · Resp=20',
        target: 'NetworkThrottlingIndex=0xFFFFFFFF · SystemResponsiveness=0',
        location: 'HKLM\\...\\Multimedia\\SystemProfile'
      },
      {
        id: 'mmcss_games',
        label: 'MMCSS Games GPU & Thread Priority',
        verified: isOn,
        current: isOn ? 'GPU Priority=8 · Priority=6 · Scheduling=High' : 'GPU Priority=2 · Priority=2 · Scheduling=Medium',
        target: 'GPU Priority=8 · Priority=6 · Scheduling=High',
        location: 'HKLM\\...\\Tasks\\Games'
      },
      {
        id: 'priority_control',
        label: 'Foreground Process Scheduler Priority',
        verified: isOn,
        current: isOn ? 'High Foreground (Short Quantum)' : 'Balanced (Windows Default)',
        target: 'High Foreground (Short, Fixed)',
        location: 'Windows Priority Control'
      },
      {
        id: 'game_dvr',
        label: 'Background Game DVR Capture & Game Mode',
        verified: isOn,
        current: isOn ? 'Game DVR Off · Game Mode On' : 'Game DVR On',
        target: 'Game DVR Off · Game Mode On',
        location: 'Windows Game Config'
      },
      {
        id: 'wsearch',
        label: 'Windows Search Disk Indexer (WSearch)',
        verified: isOn,
        current: isOn ? 'Stopped (Idle During Gaming)' : 'Running',
        target: 'Stopped while gaming',
        location: 'Service: WSearch'
      }
    ];
    return {
      active: isOn,
      isAdmin: true,
      powerPlan: isOn ? 'Ultimate Performance' : 'Balanced',
      powerScheme: isOn ? 'Ultimate Performance' : 'Balanced',
      powerSchemeGuid: isOn ? 'e9a42b02-d5df-448d-aa00-03f14749eb61' : '381b4222-f694-41f0-9685-ff5bb260df2e',
      activeSchemeGuid: isOn ? 'e9a42b02-d5df-448d-aa00-03f14749eb61' : '381b4222-f694-41f0-9685-ff5bb260df2e',
      verifiedCount: isOn ? checks.length : 0,
      totalChecks: checks.length,
      checks,
      checkedAt: new Date().toISOString()
    };
  }

  let gamingStatus = buildGamingUltraSnapshot(false);

  let debloaterTweaks = [
    { id: 'disable_telemetry', name: 'Disable Windows Diagnostic Telemetry', category: 'Privacy', description: 'Sets AllowTelemetry to Security/Basic and reduces DiagTrack overhead.', reclaimImpact: 'Lowers background CPU & network pings', isApplied: true },
    { id: 'disable_advertising_id', name: 'Disable Advertising ID & Tailored Tips', category: 'Privacy', description: 'Turns off cross-app ad tracking ID and Start suggestions.', reclaimImpact: 'Zero Start menu promo background traffic', isApplied: true },
    { id: 'disable_bing_search', name: 'Disable Start Menu Web / Bing Search', category: 'Performance', description: 'Keeps Windows Start search strictly local and instant.', reclaimImpact: 'Instant Start search & reduced SearchHost RAM', isApplied: false },
    { id: 'disable_game_dvr', name: 'Disable Background Game DVR Capture', category: 'Gaming', description: 'Prevents silent background frame recording during matches.', reclaimImpact: 'Improves 1% low frame pacing', isApplied: false },
    { id: 'disable_ntfs_last_access', name: 'Disable NTFS Last-Access Timestamp Writes', category: 'Storage', description: 'Stops extra metadata writes on every file read.', reclaimImpact: 'Reduces NVMe/SSD write amplification', isApplied: true },
    { id: 'disable_hibernation', name: 'Disable Hibernation (hiberfil.sys)', category: 'Storage', description: 'Removes hiberfil.sys on desktops that never hibernate.', reclaimImpact: 'Reclaims ~12.8 GB on C:', isApplied: false }
  ];

  let startupPrograms = [
    { Name: 'Discord', name: 'Discord', Command: 'C:\\Users\\Public\\AppData\\Local\\Discord\\Update.exe --processStart Discord.exe', command: 'C:\\Users\\Public\\AppData\\Local\\Discord\\Update.exe --processStart Discord.exe', Location: 'HKCU (Current User)', location: 'HKCU\\Run', Path: 'HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Run', Enabled: true, Status: 'active', BootImpact: 'High', BootImpactReason: 'Heavy launcher, cloud sync, or multi-process desktop suite', DelayedSeconds: 0, impact: 'High' },
    { Name: 'Spotify', name: 'Spotify', Command: 'C:\\Users\\Public\\AppData\\Roaming\\Spotify\\Spotify.exe --autostart', command: 'C:\\Users\\Public\\AppData\\Roaming\\Spotify\\Spotify.exe --autostart', Location: 'HKCU (Current User)', location: 'HKCU\\Run', Path: 'HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Run', Enabled: false, Status: 'delayed', BootImpact: 'Low', BootImpactReason: 'Delayed launch (+45s after logon via Task Scheduler)', DelayedSeconds: 45, impact: 'Low' },
    { Name: 'OneDrive', name: 'OneDrive', Command: 'C:\\Program Files\\Microsoft OneDrive\\OneDrive.exe /background', command: 'C:\\Program Files\\Microsoft OneDrive\\OneDrive.exe /background', Location: 'HKCU (Current User)', location: 'HKCU\\Run', Path: 'HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Run', Enabled: false, Status: 'paused', BootImpact: 'None', BootImpactReason: 'Disabled via StartupApproved', DelayedSeconds: 0, impact: 'None' },
    { Name: 'Steam Client Bootstrapper', name: 'Steam Client Bootstrapper', Command: 'C:\\Program Files (x86)\\Steam\\steam.exe -silent', command: 'C:\\Program Files (x86)\\Steam\\steam.exe -silent', Location: 'HKCU (Current User)', location: 'HKCU\\Run', Path: 'HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Run', Enabled: true, Status: 'active', BootImpact: 'High', BootImpactReason: 'Heavy launcher, cloud sync, or multi-process desktop suite', DelayedSeconds: 0, impact: 'High', Protected: true, ProtectedCategory: 'anticheat_launcher', ProtectedReason: 'Protected anti-cheat or game launcher startup entry — preserved by safety policy.', CanModify: false, CanDelay: false },
    { Name: 'SecurityHealth', name: 'SecurityHealth', Command: 'C:\\Windows\\System32\\SecurityHealthSystray.exe', command: 'C:\\Windows\\System32\\SecurityHealthSystray.exe', Location: 'HKLM (All Users)', location: 'HKLM\\Run', Path: 'HKLM:\\Software\\Microsoft\\Windows\\CurrentVersion\\Run', Enabled: true, Status: 'active', BootImpact: 'Medium', BootImpactReason: 'Windows Security tray monitor', DelayedSeconds: 0, impact: 'Medium', Protected: true, ProtectedCategory: 'os_security', ProtectedReason: 'Protected Windows OS, security, or system driver entry — cannot be disabled or delayed.', CanModify: false, CanDelay: false },
    { Name: 'RtkAudUService', name: 'RtkAudUService', Command: 'C:\\Windows\\System32\\DriverStore\\FileRepository\\realtek.inf\\RtkAudUService64.exe', command: 'C:\\Windows\\System32\\DriverStore\\FileRepository\\realtek.inf\\RtkAudUService64.exe', Location: 'HKLM (All Users)', location: 'HKLM\\Run', Path: 'HKLM:\\Software\\Microsoft\\Windows\\CurrentVersion\\Run', Enabled: true, Status: 'active', BootImpact: 'Medium', BootImpactReason: 'Audio driver service', DelayedSeconds: 0, impact: 'Medium', Protected: true, ProtectedCategory: 'os_security', ProtectedReason: 'Protected Windows OS, security, or system driver entry — cannot be disabled or delayed.', CanModify: false, CanDelay: false },
    { Name: 'Realtek Audio Console', name: 'Realtek Audio Console', Command: 'C:\\Program Files\\Realtek\\Audio\\HDA\\RtkNGUI64.exe -s', command: 'C:\\Program Files\\Realtek\\Audio\\HDA\\RtkNGUI64.exe -s', Location: 'HKLM (All Users)', location: 'HKLM\\Run', Path: 'HKLM:\\Software\\Microsoft\\Windows\\CurrentVersion\\Run', Enabled: true, Status: 'active', BootImpact: 'Medium', BootImpactReason: 'Background agent, updater, or machine-wide startup entry', DelayedSeconds: 0, impact: 'Medium', Protected: false, CanModify: true, CanDelay: true }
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
    { name: 'Google Chrome', publisher: 'Google LLC', version: '132.0.6834.110', sizeMB: 618, sourceType: 'exe', windowsInstaller: false, scope: 'HKLM', registryPath: 'HKLM\\Chrome', installLocation: 'C:\\Program Files\\Google\\Chrome\\Application', uninstallString: 'chrome_setup.exe --uninstall' },
    { name: 'Visual Studio Code', publisher: 'Microsoft Corporation', version: '1.96.4', sizeMB: 412, sourceType: 'exe', windowsInstaller: false, scope: 'HKCU', registryPath: 'HKCU\\VSCode', installLocation: 'C:\\Program Files\\Microsoft VS Code', uninstallString: 'unins000.exe' },
    { name: '7-Zip 24.09 (x64)', publisher: 'Igor Pavlov', version: '24.09', sizeMB: 6, sourceType: 'msi', windowsInstaller: true, scope: 'HKLM', registryPath: 'HKLM\\7Zip', installLocation: 'C:\\Program Files\\7-Zip', uninstallString: 'msiexec /x {7ZIP}' },
    { name: 'Steam', publisher: 'Valve Corporation', version: '2.10.91.91', sizeMB: 1120, sourceType: 'exe', windowsInstaller: false, scope: 'HKLM', registryPath: 'HKLM\\Steam', installLocation: 'C:\\Program Files (x86)\\Steam', uninstallString: 'uninstall.exe' },
    { name: 'Discord', publisher: 'Discord Inc.', version: '1.0.9175', sizeMB: 345, sourceType: 'exe', windowsInstaller: false, scope: 'HKCU', registryPath: 'HKCU\\Discord', installLocation: 'C:\\Users\\Public\\Programs\\Discord', uninstallString: 'Update.exe --uninstall' },
    { name: 'Windows Terminal', publisher: 'Microsoft Corporation', version: '1.21.3231.0', sizeMB: 48, sourceType: 'appx', windowsInstaller: false, scope: 'Store', installLocation: 'C:\\Program Files\\WindowsApps\\Microsoft.WindowsTerminal', packageFullName: 'Microsoft.WindowsTerminal_1.21' }
  ];

  let outdatedApps = [
    { id: '7zip.7zip', name: '7-Zip', version: '24.08', available: '24.09', source: 'winget', category: 'third_party', tier: 'safe_recommended', defaultSelected: true, isRunning: false, protected: false, pinned: false },
    { id: 'Mozilla.Firefox', name: 'Mozilla Firefox', version: '133.0.3', available: '134.0.1', source: 'winget', category: 'third_party', tier: 'safe_recommended', defaultSelected: true, isRunning: false, protected: false, pinned: false },
    { id: 'Git.Git', name: 'Git', version: '2.47.0', available: '2.47.1.2', source: 'winget', category: 'system_runtime', tier: 'safe_recommended', defaultSelected: true, isRunning: false, protected: false, pinned: false },
    { id: 'NVIDIA.PhysX', name: 'NVIDIA PhysX System Software', version: '9.23.1019', available: '9.24.0102', source: 'winget', category: 'drivers_hardware', tier: 'caution', defaultSelected: false, vendorMatch: true, driverVendor: 'NVIDIA', interactiveRecommended: true, isRunning: false, protected: false, pinned: false }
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
      const renderedFps = Math.max(36, Math.min(64, Math.round(48 + Math.sin(t * 0.95) * 7 + Math.cos(t * 2.1) * 3)));
      const fgMult = 3;
      const displayedFps = renderedFps * fgMult;
      const avgFrameTimeMs = Number((1000 / Math.max(1, displayedFps) + Math.abs(Math.sin(t * 1.4)) * 2.2).toFixed(1));
      hwStats = {
        ...hwStats,
        cpuUsage: Math.max(4, Math.min(95, Math.round(18 + Math.sin(t * 0.7) * 6))),
        cpuTemp: Math.max(38, Math.min(82, Math.round(51 + Math.sin(t * 0.3) * 3))),
        gpuUsage: Math.max(2, Math.min(95, Math.round(12 + Math.cos(t * 0.6) * 5))),
        gpuTemp: Math.max(34, Math.min(78, Math.round(44 + Math.cos(t * 0.25) * 2))),
        vramUsedGB: Number((4.8 + Math.sin(t * 0.22) * 0.4).toFixed(1)),
        vramTotalGB: 16.0,
        vramPercent: Math.round(((4.8 + Math.sin(t * 0.22) * 0.4) / 16.0) * 100),
        fps: displayedFps,
        renderedFps,
        frameGenActive: true,
        fgMultiplier: fgMult,
        fps1Low: Math.max(24, Math.round(displayedFps * 0.87)),
        fps01Low: Math.max(20, Math.round(displayedFps * 0.79)),
        avgFrameTimeMs,
        updatedAt: Date.now()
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
    }, 1000);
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
      const formatted = formatBytesHuman(bytes);
      return {
        success: true,
        id: match?.id,
        size: bytes,
        count: files,
        exists: files > 0 || bytes > 0,
        sizeFormatted: formatted,
        bytes,
        sizeBytes: bytes,
        formattedSize: formatted,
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
      const formatted = formatBytesHuman(bytes);
      if (match) {
        match.mockBytes = 0;
        match.mockFiles = 0;
      }
      return {
        success: true,
        id: match?.id,
        freedSize: bytes,
        freedSizeFormatted: formatted,
        freedBytes: bytes,
        bytesFreed: bytes,
        formattedFreed: formatted,
        filesDeleted: files,
        deletedCount: files,
        lockedCount: 0,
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
      const nowIso = new Date().toISOString();
      healthMaintenanceState.lastQuickCleanAt = nowIso;
      actionHistory = [
        { id: `act-${Date.now()}`, timestamp: nowIso, title: 'Quick Clean Cache Sweep', category: 'Cleaner', details: `Reclaimed ${formatBytesHuman(freedBytes)}`, status: 'completed' },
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
    flushDns: async () => {
      healthMaintenanceState.lastDnsFlushAt = new Date().toISOString();
      return { success: true, output: 'Successfully flushed the DNS Resolver Cache.' };
    },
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
      const dlBps = 114000000;
      const ulBps = 49500000;
      const result = {
        success: true,
        id: `st-${Date.now()}`,
        timestamp: new Date().toISOString(),
        provider: 'Cloudflare Edge',
        server: 'San Jose, US',
        durationSec: 2.1,
        totalDataMB: 342.4,
        meta: {
          provider: 'Cloudflare Edge',
          serverName: 'San Jose, US (Cloudflare Anycast)',
          ip: '203.0.113.42',
          isp: 'FiberNet Global'
        },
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
        download: { bps: dlBps, mbps: Number(((dlBps * 8) / 1e6).toFixed(2)), MBps: Number((dlBps / 1e6).toFixed(2)) },
        upload: { bps: ulBps, mbps: Number(((ulBps * 8) / 1e6).toFixed(2)), MBps: Number((ulBps / 1e6).toFixed(2)) },
        downloadBps: dlBps,
        uploadBps: ulBps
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
      healthMaintenanceState.lastRestorePointAt = new Date().toISOString();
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
      const target = startupPrograms.find((s) => (s.Name || s.name) === name);
      if (target?.Protected) return { success: false, error: target.ProtectedReason || 'Refused: Protected startup item.' };
      startupPrograms = startupPrograms.filter((s) => (s.Name || s.name) !== name);
      return { success: true, name };
    },
    setStartupProgramEnabled: async (name, _location, enabled) => {
      const target = startupPrograms.find((s) => (s.Name || s.name) === name);
      if (target?.Protected) return { success: false, error: target.ProtectedReason || 'Refused: Protected startup item.' };
      const nextEnabled = Boolean(enabled);
      startupPrograms = startupPrograms.map((s) => ((s.Name || s.name) === name ? {
        ...s,
        Enabled: nextEnabled,
        Status: nextEnabled ? 'active' : 'paused',
        DelayedSeconds: 0,
        BootImpact: nextEnabled ? (s.impact === 'None' ? 'Medium' : s.impact || 'Medium') : 'None',
        BootImpactReason: nextEnabled ? 'Active at Windows sign-in' : 'Disabled via StartupApproved'
      } : s));
      return { success: true, name, enabled: nextEnabled };
    },
    scheduleDelayedStartup: async (name, _location, _command, delaySeconds = 45) => {
      const target = startupPrograms.find((s) => (s.Name || s.name) === name);
      if (target?.Protected) return { success: false, error: target.ProtectedReason || 'Refused: Protected startup item.' };
      const delay = Math.max(15, Math.min(180, Math.round(Number(delaySeconds) || 45)));
      startupPrograms = startupPrograms.map((s) => ((s.Name || s.name) === name ? {
        ...s,
        Enabled: false,
        Status: 'delayed',
        DelayedSeconds: delay,
        BootImpact: 'Low',
        BootImpactReason: `Delayed launch (+${delay}s after logon via Task Scheduler)`
      } : s));
      return { success: true, name, delayedSeconds: delay, message: `${name} will now launch ${delay} seconds after logon.` };
    },
    cancelDelayedStartup: async (name) => {
      startupPrograms = startupPrograms.map((s) => ((s.Name || s.name) === name ? {
        ...s,
        Enabled: true,
        Status: 'active',
        DelayedSeconds: 0,
        BootImpact: 'High',
        BootImpactReason: 'Restored to instant Windows sign-in'
      } : s));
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
      healthMaintenanceState.lastRamTrimAt = new Date().toISOString();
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
    getGamingUltraModeStatus: async () => ({ ...gamingStatus, checks: gamingStatus.checks.map((c) => ({ ...c })) }),
    setGamingUltraMode: async (enable) => {
      gamingStatus = buildGamingUltraSnapshot(Boolean(enable));
      return {
        success: true,
        ...gamingStatus,
        checks: gamingStatus.checks.map((c) => ({ ...c })),
        message: enable
          ? 'Gaming Ultra Mode applied and OS-verified across all 6 Windows subsystems.'
          : 'Restored Balanced Windows power plan and default system settings.'
      };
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
      verification: { registryExists: false, installDirExists: false, installDir: appObj?.installLocation || null, runningProcesses: [], cleanlyRemoved: true },
      registryItems: [{ id: `reg|${appObj?.name}`, hive: 'HKCU', psPath: `HKCU:\\Software\\${appObj?.name || 'App'}`, displayPath: `HKEY_CURRENT_USER\\Software\\${appObj?.name || 'App'}`, valueName: '', kind: 'KEY', reason: 'Software Configuration Key', preview: appObj?.name || 'App', checked: true }],
      fileItems: [{ id: `file|${appObj?.name}`, path: `C:\\Users\\Public\\AppData\\Local\\${appObj?.name || 'App'}\\cache.db`, kind: 'LOCALAPPDATA', reason: 'Local AppData Cache', sizeBytes: 18 * 1024 * 1024, sizeMB: 18, itemCount: 1, checked: true }],
      files: [{ path: `C:\\Users\\Public\\AppData\\Local\\${appObj?.name || 'App'}\\cache.db`, sizeBytes: 18 * 1024 * 1024, selected: true }],
      registry: [{ path: `HKCU\\Software\\${appObj?.name || 'App'}`, selected: true }],
      totalLeftoverMB: 18
    }),
    deleteApplicationLeftovers: async (payload) => {
      const name = payload?.app?.name;
      if (name) installedApps = installedApps.filter((a) => a.name !== name);
      return {
        success: true,
        deletedRegistryCount: 1,
        failedRegistry: [],
        deletedFileCount: 1,
        freedMB: 18,
        failedFiles: [],
        deletedFiles: 1,
        deletedRegistry: 1,
        freedBytes: 18 * 1024 * 1024,
        verification: { registryExists: false, installDirExists: false, cleanlyRemoved: true }
      };
    },
    verifyApplicationRemoved: async () => ({ success: true, registryExists: false, installDirExists: false, stillPresent: false }),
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
      apps: outdatedApps.map((p) => ({ ...p })),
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
      wingetEmitter.emit({ id, stage: 'downloading', percent: 35, line: `Downloading ${id} in-place...`, message: `Updating ${id}...` });
      await new Promise((r) => setTimeout(r, 150));
      if (wingetAborted) return { success: false, aborted: true };
      const target = outdatedApps.find((p) => p.id === id);
      outdatedApps = outdatedApps.filter((p) => p.id !== id);
      if (target) {
        installedApps = installedApps.map((app) =>
          app.name.toLowerCase().includes(target.name.toLowerCase())
            ? { ...app, version: target.available }
            : app
        );
      }
      wingetEmitter.emit({ id, stage: 'completed', percent: 100, line: `Updated ${id} cleanly.`, message: `Updated ${id} cleanly.` });
      return { success: true, id };
    },
    abortWingetUpdate: async () => {
      wingetAborted = true;
      return { aborted: true, success: true };
    },
    getAppStoreCatalog: async () => APPSTORE_CATALOG,
    pickInstallDirectory: async () => ({ canceled: false, valid: true, path: 'D:\\Apps' }),
    installAppStoreApp: async (payload = {}) => {
      wingetAborted = false;
      const entry = (APPSTORE_CATALOG.apps || []).find(
        (a) => a.id === payload.appId || (payload.wingetId && a.wingetId === payload.wingetId)
      );
      if (entry?.vendorPortalOnly && !entry?.wingetId) {
        return {
          success: false,
          useVendorPortal: true,
          id: entry.id,
          name: entry.name,
          officialUrl: entry.officialUrl,
          error: `"${entry.name}" uses the official vendor installer portal.`
        };
      }
      const targetId = entry?.wingetId || payload.wingetId || payload.appId || 'AppStore.Package';
      const targetName = entry?.name || payload.name || targetId;
      const loc = entry?.supportsCustomPath === false ? '' : String(payload.installPath || '').trim();
      wingetEmitter.emit({ id: targetId, stage: 'downloading', percent: 45, line: loc ? `Installing ${targetName} to ${loc}...` : `Installing ${targetName} (default path)...` });
      await new Promise((r) => setTimeout(r, 120));
      if (wingetAborted) return { success: false, aborted: true, id: targetId };
      const exists = installedApps.some((a) => a.name.toLowerCase().includes(targetName.toLowerCase()));
      if (!exists) {
        installedApps = [
          {
            name: targetName,
            publisher: entry?.publisher || 'Verified Publisher',
            version: entry?.versionHint || 'Latest',
            sizeMB: 185,
            sourceType: 'exe',
            windowsInstaller: false,
            scope: 'HKLM',
            registryPath: `HKLM\\${entry?.id || targetId}`,
            installLocation: loc || `C:\\Program Files\\${targetName}`,
            uninstallString: 'uninstall.exe'
          },
          ...installedApps
        ];
      }
      wingetEmitter.emit({ id: targetId, stage: 'completed', percent: 100, line: `Installed ${targetName}.` });
      return {
        success: true,
        id: targetId,
        appId: entry?.id || payload.appId || null,
        name: targetName,
        installPath: loc || 'default',
        officialUrl: entry?.officialUrl || null
      };
    },
    installRuntimesPack: async (packId = 'all') => {
      wingetAborted = false;
      const packs = packId === 'all'
        ? (APPSTORE_CATALOG.runtimePacks || [])
        : (APPSTORE_CATALOG.runtimePacks || []).filter((p) => p.id === packId);
      const total = packs.reduce((sum, p) => sum + (p.packages?.length || 0), 0) || 1;
      let done = 0;
      const results = [];
      for (const pack of packs) {
        for (const pkg of pack.packages || []) {
          if (wingetAborted) break;
          done += 1;
          wingetEmitter.emit({
            phase: 'runtimes',
            packId,
            id: pkg.wingetId,
            name: pkg.name,
            current: done,
            total,
            stage: 'installing',
            percent: Math.round((done / total) * 100),
            line: `[${done}/${total}] Installed ${pkg.name}`
          });
          results.push({ packId: pack.id, name: pkg.name, wingetId: pkg.wingetId, success: true, alreadyInstalled: false });
          if (!installedApps.some((a) => a.name === pkg.name)) {
            installedApps.push({
              name: pkg.name,
              publisher: 'Microsoft Corporation',
              version: 'Installed',
              sizeMB: 42,
              sourceType: 'exe',
              windowsInstaller: true,
              scope: 'HKLM',
              registryPath: `HKLM\\${pkg.wingetId}`,
              installLocation: 'C:\\Windows\\System32',
              uninstallString: 'msiexec /x'
            });
          }
        }
      }
      wingetEmitter.emit({
        phase: 'runtimes',
        packId,
        id: packId,
        name: 'Mandatory Runtimes Pack',
        current: done,
        total,
        stage: 'completed',
        percent: 100,
        line: `All ${done} runtime package(s) installed & verified.`
      });
      return {
        success: !wingetAborted,
        aborted: wingetAborted,
        packId,
        total,
        installedCount: done,
        alreadyInstalledCount: 0,
        failedCount: 0,
        rebootRequired: false,
        results
      };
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
          ...(partial.netHudMetrics ? { netHudMetrics: { ...traySettings.netHudMetrics, ...partial.netHudMetrics } } : {}),
          ...(partial.hudGraphTheme && typeof partial.hudGraphTheme === 'object' ? { hudGraphTheme: { ...traySettings.hudGraphTheme, ...partial.hudGraphTheme } } : {})
        };
        if (partial.themeMotionMode === 'static' || partial.themeMotionMode === 'animated') {
          try {
            globalThis.localStorage?.setItem('skullneel_theme_motion', partial.themeMotionMode);
          } catch {}
        }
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
          temperatureC: 48,
          wearPercent: 11,
          remainingLifePercent: 89,
          readErrorsTotal: 0,
          writeErrorsTotal: 0,
          powerOnHours: 2180,
          grade: 'Healthy',
          advisory: 'Drive SMART telemetry looks healthy with no media errors detected.'
        },
        {
          deviceId: '2',
          friendlyName: 'Crucial MX500 1TB (Scratch Drive)',
          mediaType: 'SSD',
          busType: 'SATA',
          sizeGB: 1000,
          healthStatus: 'Warning',
          operationalStatus: 'OK',
          temperatureC: 62,
          wearPercent: 74,
          remainingLifePercent: 26,
          readErrorsTotal: 2,
          writeErrorsTotal: 0,
          powerOnHours: 19450,
          grade: 'Warning',
          advisory: 'Flash wear is elevated at 74% with 2 logged read errors — back up important data.'
        }
      ],
      capturedAt: new Date().toISOString()
    }),
    analyzeDiskSpaceTree: async (rootPath = 'C:\\') => {
      const matchedDrive = drives.find((d) => String(d.root).toUpperCase() === String(rootPath || 'C:\\').toUpperCase()) || drives[0];
      return {
      success: true,
      aborted: false,
      truncated: false,
      scannedEntries: 18420,
      volumeStats: {
        root: matchedDrive.root,
        totalBytes: matchedDrive.totalBytes,
        usedBytes: matchedDrive.usedBytes,
        freeBytes: matchedDrive.freeBytes,
        usedPercent: Number(((matchedDrive.usedBytes / matchedDrive.totalBytes) * 100).toFixed(1)),
        freePercent: Number(((matchedDrive.freeBytes / matchedDrive.totalBytes) * 100).toFixed(1))
      },
      root: {
        name: rootPath || 'C:\\',
        path: rootPath || 'C:\\',
        sizeBytes: matchedDrive.usedBytes,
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
    };
    },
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
      if (!_shimState.GameProfiles) {
        _shimState.GameProfiles = [
          { id: 'gp-cs2', name: 'Counter-Strike 2', processName: 'cs2.exe', enabled: true, powerPlan: 'ultimate_performance', priorityMode: 'high_foreground', gamingUltraMode: true, hudCorner: 'top-left', hudMode: 'compact', dnsPresetId: 'cloudflare', autoShowHud: true, notes: 'Low-latency esports setup' },
          { id: 'gp-cp2077', name: 'Cyberpunk 2077', processName: 'Cyberpunk2077.exe', enabled: true, powerPlan: 'high_performance', priorityMode: 'high_foreground', gamingUltraMode: false, hudCorner: 'top-right', hudMode: 'detailed', dnsPresetId: 'unchanged', autoShowHud: true, notes: 'Frame-time HUD monitoring' }
        ];
      }
      const validModes = ['default', 'compact', 'important', 'detailed', 'off'];
      return _shimState.GameProfiles.map((p) => ({
        priorityMode: 'high_foreground',
        gamingUltraMode: p.gamingUltraMode !== undefined ? Boolean(p.gamingUltraMode) : p.powerPlan === 'ultimate_performance',
        ...p,
        hudMode: validModes.includes(p.hudMode) ? p.hudMode : 'default'
      }));
    },
    saveGameProfiles: async (profiles) => {
      const validModes = ['default', 'compact', 'important', 'detailed', 'off'];
      _shimState.GameProfiles = Array.isArray(profiles)
        ? profiles.map((p) => ({
            priorityMode: 'high_foreground',
            gamingUltraMode: p.gamingUltraMode !== undefined ? Boolean(p.gamingUltraMode) : p.powerPlan === 'ultimate_performance',
            ...p,
            hudMode: validModes.includes(p.hudMode) ? p.hudMode : 'default'
          }))
        : [];
      return {
        success: true,
        profiles: _shimState.GameProfiles,
        status: {
          ...(_shimState.GameWatcherState || { watcherEnabled: true, postGameDigestEnabled: true, activeProfile: null, lastTransitionAt: '' }),
          enabledProfilesCount: _shimState.GameProfiles.filter((p) => p && p.enabled !== false).length
        }
      };
    },
    browseGameExecutable: async () => ({
      canceled: false,
      blocked: false,
      processName: 'VALORANT-Win64-Shipping.exe',
      fullPath: 'C:\\Riot Games\\VALORANT\\live\\ShooterGame\\Binaries\\Win64\\VALORANT-Win64-Shipping.exe',
      suggestedName: 'Valorant'
    }),
    detectInstalledGames: async () => ([
      { name: 'Valorant', processName: 'VALORANT-Win64-Shipping.exe', fullPath: 'C:\\Riot Games\\VALORANT\\live\\ShooterGame\\Binaries\\Win64\\VALORANT-Win64-Shipping.exe', source: 'Riot Games', engineHint: 'Unreal Engine', confidence: 'high', subsystem: 'GUI' },
      { name: 'Counter-Strike 2', processName: 'cs2.exe', fullPath: 'C:\\Program Files (x86)\\Steam\\steamapps\\common\\Counter-Strike Global Offensive\\game\\bin\\win64\\cs2.exe', source: 'Steam', engineHint: 'Source 2', confidence: 'high', subsystem: 'GUI' },
      { name: 'Cyberpunk 2077', processName: 'Cyberpunk2077.exe', fullPath: 'C:\\Program Files (x86)\\Steam\\steamapps\\common\\Cyberpunk 2077\\bin\\x64\\Cyberpunk2077.exe', source: 'Steam', engineHint: 'DirectX / Vulkan + DLSS / Upscaler', confidence: 'high', subsystem: 'GUI' },
      { name: 'Apex Legends', processName: 'r5apex_dx12.exe', fullPath: 'C:\\Program Files (x86)\\Steam\\steamapps\\common\\Apex Legends\\r5apex_dx12.exe', source: 'Steam', engineHint: 'DirectX / Vulkan', confidence: 'high', subsystem: 'GUI' },
      { name: 'Elden Ring', processName: 'eldenring.exe', fullPath: 'C:\\Program Files (x86)\\Steam\\steamapps\\common\\ELDEN RING\\Game\\eldenring.exe', source: 'Steam', engineHint: 'DirectX / Vulkan', confidence: 'high', subsystem: 'GUI' },
      { name: 'Fortnite', processName: 'FortniteClient-Win64-Shipping.exe', fullPath: 'C:\\Program Files\\Epic Games\\Fortnite\\FortniteGame\\Binaries\\Win64\\FortniteClient-Win64-Shipping.exe', source: 'Epic Games', engineHint: 'Unreal Engine', confidence: 'high', subsystem: 'GUI' },
      { name: 'Marvel Rivals', processName: 'Marvel-Win64-Shipping.exe', fullPath: 'C:\\Program Files (x86)\\Steam\\steamapps\\common\\MarvelRivals\\MarvelGame\\Marvel\\Binaries\\Win64\\Marvel-Win64-Shipping.exe', source: 'Steam', engineHint: 'Unreal Engine', confidence: 'high', subsystem: 'GUI' },
      { name: 'Diablo IV', processName: 'Diablo IV.exe', fullPath: 'C:\\Program Files (x86)\\Diablo IV\\Diablo IV.exe', source: 'Battle.net', engineHint: 'DirectX / Vulkan + DLSS / Upscaler', confidence: 'high', subsystem: 'GUI' }
    ]),
    listRunningProcesses: async () => ([
      { processName: 'VALORANT-Win64-Shipping.exe', suggestedName: 'Valorant', windowTitle: 'VALORANT', fullPath: 'C:\\Riot Games\\VALORANT\\live\\ShooterGame\\Binaries\\Win64\\VALORANT-Win64-Shipping.exe', hasWindow: true },
      { processName: 'obs64.exe', suggestedName: 'OBS Studio', windowTitle: 'OBS 31.0.2 - Profile: Gaming', fullPath: 'C:\\Program Files\\obs-studio\\bin\\64bit\\obs64.exe', hasWindow: true },
      { processName: 'Discord.exe', suggestedName: 'Discord', windowTitle: 'Discord', fullPath: 'C:\\Users\\<user>\\AppData\\Local\\Discord\\app-1.0\\Discord.exe', hasWindow: true },
      { processName: 'steam.exe', suggestedName: 'Steam', windowTitle: 'Steam', fullPath: 'C:\\Program Files (x86)\\Steam\\steam.exe', hasWindow: true },
      { processName: 'brave.exe', suggestedName: 'Brave Browser', windowTitle: 'Brave Browser', fullPath: 'C:\\Program Files\\BraveSoftware\\Brave-Browser\\Application\\brave.exe', hasWindow: true }
    ]),
    getFrameTimeSession: async () => {
      if (_shimState.FrameSessionCleared) {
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
      _shimState.FrameSessionCleared = true;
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
    getHealthWizardPlan: async () => {
      let score = 100;
      const deductions = [];
      const actions = [];
      const resolvedActions = [];

      if (healthMaintenanceState.lastQuickCleanAt) {
        resolvedActions.push({
          id: 'wizard_quick_clean',
          title: 'Safe Quick Clean Cache',
          completedAt: healthMaintenanceState.lastQuickCleanAt,
          pointsRestored: 5
        });
      } else {
        score -= 5;
        deductions.push({
          id: 'cache_hygiene',
          area: 'Cache Hygiene',
          points: -5,
          detail: 'Temporary Windows & browser cache has not been swept in the last 24 hours.'
        });
        actions.push({
          id: 'wizard_quick_clean',
          title: 'Run Safe Quick Clean Cache',
          description: 'Clears Windows temp, browser caches, thumbnails, and stale logs safely (+5 pts).',
          tier: 'safe_recommended',
          defaultSelected: true,
          actionKind: 'quick_clean',
          impact: 'Medium',
          pointsGain: 5
        });
      }

      if (healthMaintenanceState.lastDnsFlushAt) {
        resolvedActions.push({
          id: 'wizard_dns_flush',
          title: 'Windows DNS Cache Refresh',
          completedAt: healthMaintenanceState.lastDnsFlushAt,
          pointsRestored: 4
        });
      } else {
        score -= 4;
        deductions.push({
          id: 'dns_cache',
          area: 'DNS Cache',
          points: -4,
          detail: 'Local Windows DNS resolver cache has not been flushed in the last 24 hours.'
        });
        actions.push({
          id: 'wizard_dns_flush',
          title: 'Flush Stale Windows DNS Cache',
          description: 'Refreshes local DNS entries cleanly without interrupting active connections (+4 pts).',
          tier: 'safe_recommended',
          defaultSelected: true,
          actionKind: 'flush_dns',
          impact: 'Low',
          pointsGain: 4
        });
      }

      if (healthMaintenanceState.lastRestorePointAt) {
        resolvedActions.push({
          id: 'wizard_restore_point',
          title: 'System Restore Checkpoint',
          completedAt: healthMaintenanceState.lastRestorePointAt,
          pointsRestored: 7
        });
      } else {
        score -= 7;
        deductions.push({
          id: 'recovery',
          area: 'Recovery',
          points: -7,
          detail: 'No fresh System Restore checkpoint created in the current maintenance cycle.'
        });
        actions.push({
          id: 'wizard_restore_point',
          title: 'Create Fresh System Restore Point',
          description: 'Captures a native Windows checkpoint before deeper tuning (+7 pts).',
          tier: 'safe_recommended',
          defaultSelected: true,
          actionKind: 'create_restore_point',
          impact: 'High',
          pointsGain: 7
        });
      }

      if (sysStats.memUsagePercent >= 78 && !healthMaintenanceState.lastRamTrimAt) {
        score -= 10;
        deductions.push({
          id: 'memory',
          area: 'Memory',
          points: -10,
          detail: `High RAM utilization (${sysStats.memUsagePercent}%).`
        });
        actions.push({
          id: 'wizard_trim_ram',
          title: 'Trim Idle RAM Working Sets',
          description: 'Safely trims idle Windows process memory pages (+10 pts).',
          tier: 'safe_recommended',
          defaultSelected: true,
          actionKind: 'trim_ram',
          impact: 'Medium',
          pointsGain: 10
        });
      } else if (healthMaintenanceState.lastRamTrimAt) {
        resolvedActions.push({
          id: 'wizard_trim_ram',
          title: 'Idle RAM Working Set Trim',
          completedAt: healthMaintenanceState.lastRamTrimAt,
          pointsRestored: 10
        });
      }

      score = Math.max(0, Math.min(100, Math.round(score)));
      let grade = 'A+';
      let statusLabel = 'Peak Condition';
      if (score >= 92) { grade = 'A+'; statusLabel = 'Peak Condition'; }
      else if (score >= 80) { grade = 'A'; statusLabel = 'Healthy'; }
      else if (score >= 68) { grade = 'B'; statusLabel = 'Good — Minor Tuning Suggested'; }
      else if (score >= 52) { grade = 'C'; statusLabel = 'Attention Recommended'; }
      else { grade = 'D'; statusLabel = 'Maintenance Needed'; }

      const safeActions = actions.filter((a) => a.defaultSelected);
      return {
        score,
        grade,
        statusLabel,
        deductions,
        actions,
        resolvedActions,
        protectedStartupsCount: startupPrograms.filter((s) => s.Protected).length,
        pendingSafeCount: safeActions.length,
        potentialSafeGain: safeActions.reduce((acc, a) => acc + (Number(a.pointsGain) || 0), 0),
        evaluatedAt: new Date().toISOString()
      };
    },
    applyHealthFix: async (actionKind) => {
      if (actionKind === 'delay_startups') {
        startupPrograms = startupPrograms.map((s) => (!s.Protected && s.Status === 'active'
          ? { ...s, Enabled: false, Status: 'delayed', DelayedSeconds: 45, BootImpact: 'Low' }
          : s));
        return { success: true, note: 'Non-critical startups delayed (+45s)' };
      }
      if (actionKind === 'enable_doh') {
        return { success: true, note: 'Encrypted Cloudflare DoH active on Ethernet' };
      }
      if (actionKind === 'flush_dns') {
        healthMaintenanceState.lastDnsFlushAt = new Date().toISOString();
        return { success: true, note: 'DNS cache flushed' };
      }
      if (actionKind === 'trim_ram' || actionKind === 'flush_ram') {
        healthMaintenanceState.lastRamTrimAt = new Date().toISOString();
        return { success: true, note: 'Reclaimed 412 MB idle RAM' };
      }
      if (actionKind === 'create_restore_point') {
        healthMaintenanceState.lastRestorePointAt = new Date().toISOString();
        return { success: true, note: 'Restore checkpoint ready' };
      }
      return { success: true, note: 'Completed' };
    },
    exportSuiteProfile: async (options = {}) => {
      const payload = {
        schemaVersion: 1,
        app: "SkullNeel's PC Suite",
        appVersion: APP_VERSION,
        exportedAt: new Date().toISOString(),
        secretsIncluded: Boolean(options?.includeSecrets),
        data: {
          appSettings: { ...traySettings },
          customDnsProfiles: customDnsProfiles.map(({ linkedIpUrl: _linkedIpUrl, linkIpUrl: _linkIpUrl, ...rest }) => rest),
          gameProfiles: _shimState.GameProfiles || [],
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
        _shimState.GameProfiles = parsed.data.gameProfiles;
      }
      return { success: true, importedSections: Object.keys(parsed.data), restoredAt: new Date().toISOString() };
    },
    auditBrowserExtensions: async () => ({
      totalCount: 5,
      highRiskCount: 2,
      mediumRiskCount: 1,
      totalDiskBytes: 21_480_000,
      totalEstimatedRamMb: 171,
      heavyMemoryCount: 2,
      persistentBackgroundCount: 1,
      broadHostAccessCount: 4,
      disabledCount: 0,
      familyCounts: { chromium: 4, gecko: 1 },
      extensions: [
        {
          id: 'brave:ahmpjcflkgiildlgicmcieglgoilbfdp',
          extensionId: 'ahmpjcflkgiildlgicmcieglgoilbfdp',
          browserId: 'brave',
          browserName: 'Brave Browser',
          family: 'chromium',
          profileName: 'Default',
          name: 'IDM Integration Module',
          version: '6.42.17',
          manifestVersion: 3,
          description: 'Download files with Internet Download Manager.',
          resolutionSource: 'locales',
          isUnresolvedId: false,
          enabled: true,
          permissionsCount: 6,
          flaggedPermissions: ['cookies', 'nativeMessaging', '<all_urls>'],
          riskLevel: 'high',
          permissionRiskScore: 68,
          backgroundMode: 'service_worker',
          hasPersistentBackground: false,
          hasAllUrlsAccess: true,
          diskBytes: 1_820_000,
          estimatedRamMb: 28,
          memoryTier: 'moderate',
          permissionAudit: {
            permissionCategories: { system_control: ['nativeMessaging'], sensitive_data: ['cookies'], broad_host_access: ['<all_urls>'], network_interception: ['webRequest'], background_persistence: ['storage'] },
            permissionBreakdown: { systemControl: 1, sensitiveData: 1, broadHostAccess: 1, networkInterception: 1, backgroundPersistence: 1 },
            backgroundMode: 'service_worker',
            hasPersistentBackground: false,
            hasAllUrlsAccess: true,
            permissionRiskScore: 68,
            allPermissions: ['cookies', 'nativeMessaging', 'webRequest', 'storage', '<all_urls>']
          },
          memoryFootprint: {
            diskBytes: 1_820_000,
            estimatedRamMb: 28,
            memoryTier: 'moderate',
            memoryReasons: ['MV3 service worker lifecycle', 'Content script injected on all sites']
          },
          path: 'C:\\Users\\Public\\AppData\\Local\\BraveSoftware\\Brave-Browser\\User Data\\Default\\Extensions\\ahmpjcflkgiildlgicmcieglgoilbfdp'
        },
        {
          id: 'edge:nimlmejbmnecnaghgmbahmbaddhjbecg',
          extensionId: 'nimlmejbmnecnaghgmbahmbaddhjbecg',
          browserId: 'edge',
          browserName: 'Microsoft Edge',
          family: 'chromium',
          profileName: 'Default',
          name: 'Malwarebytes Browser Guard',
          version: '3.0.15',
          manifestVersion: 3,
          description: 'Blocks malicious websites, trackers, scams, and ads.',
          resolutionSource: 'locales',
          isUnresolvedId: false,
          enabled: true,
          permissionsCount: 7,
          flaggedPermissions: ['management', 'proxy', '<all_urls>', 'privacy'],
          riskLevel: 'high',
          permissionRiskScore: 96,
          backgroundMode: 'offscreen',
          hasPersistentBackground: true,
          hasAllUrlsAccess: true,
          diskBytes: 11_420_000,
          estimatedRamMb: 58,
          memoryTier: 'heavy',
          permissionAudit: {
            permissionCategories: { system_control: ['management', 'proxy', 'privacy'], sensitive_data: [], broad_host_access: ['<all_urls>'], network_interception: ['declarativeNetRequest'], background_persistence: ['offscreen', 'unlimitedStorage'] },
            permissionBreakdown: { systemControl: 3, sensitiveData: 0, broadHostAccess: 1, networkInterception: 1, backgroundPersistence: 2 },
            backgroundMode: 'offscreen',
            hasPersistentBackground: true,
            hasAllUrlsAccess: true,
            permissionRiskScore: 96,
            allPermissions: ['management', 'proxy', 'privacy', 'declarativeNetRequest', 'offscreen', 'unlimitedStorage', '<all_urls>']
          },
          memoryFootprint: {
            diskBytes: 11_420_000,
            estimatedRamMb: 58,
            memoryTier: 'heavy',
            memoryReasons: ['Offscreen document keeps background runtime warm', 'Large script bundle (6.8 MB on disk)']
          },
          path: 'C:\\Users\\Public\\AppData\\Local\\Microsoft\\Edge\\User Data\\Default\\Extensions\\nimlmejbmnecnaghgmbahmbaddhjbecg'
        },
        {
          id: 'firefox:uBlock0@raymondhill.net',
          extensionId: 'uBlock0@raymondhill.net',
          browserId: 'firefox',
          browserName: 'Mozilla Firefox',
          family: 'gecko',
          profileName: 'default-release',
          name: 'uBlock Origin',
          version: '1.62.0',
          manifestVersion: 2,
          description: 'Efficient wide-spectrum content and tracker blocker for Gecko.',
          resolutionSource: 'manifest',
          isUnresolvedId: false,
          enabled: true,
          permissionsCount: 6,
          flaggedPermissions: ['webRequestBlocking', '<all_urls>'],
          riskLevel: 'medium',
          permissionRiskScore: 54,
          backgroundMode: 'persistent_page',
          hasPersistentBackground: true,
          hasAllUrlsAccess: true,
          diskBytes: 4_820_000,
          estimatedRamMb: 49,
          memoryTier: 'heavy',
          permissionAudit: {
            permissionCategories: { system_control: [], sensitive_data: [], broad_host_access: ['<all_urls>'], network_interception: ['webRequest', 'webRequestBlocking'], background_persistence: ['storage', 'unlimitedStorage'] },
            permissionBreakdown: { systemControl: 0, sensitiveData: 0, broadHostAccess: 1, networkInterception: 2, backgroundPersistence: 2 },
            backgroundMode: 'persistent_page',
            hasPersistentBackground: true,
            hasAllUrlsAccess: true,
            permissionRiskScore: 54,
            allPermissions: ['webRequest', 'webRequestBlocking', 'storage', 'unlimitedStorage', '<all_urls>']
          },
          memoryFootprint: {
            diskBytes: 4_820_000,
            estimatedRamMb: 49,
            memoryTier: 'heavy',
            memoryReasons: ['Persistent MV2 background page stays resident', 'Blocking webRequest network filter']
          },
          path: 'C:\\Users\\Public\\AppData\\Roaming\\Mozilla\\Firefox\\Profiles\\default-release\\extensions\\uBlock0@raymondhill.net.xpi'
        },
        {
          id: 'brave:ohahllgiabjaoigichmmfljhkcfikeof',
          extensionId: 'ohahllgiabjaoigichmmfljhkcfikeof',
          browserId: 'brave',
          browserName: 'Brave Browser',
          family: 'chromium',
          profileName: 'Default',
          name: 'AdBlocker Ultimate',
          version: '4.4.7',
          manifestVersion: 3,
          description: 'Removes ads, pop-ups, and online tracking domains.',
          resolutionSource: 'catalog',
          isUnresolvedId: false,
          enabled: true,
          permissionsCount: 4,
          flaggedPermissions: ['cookies', '<all_urls>'],
          riskLevel: 'medium',
          permissionRiskScore: 44,
          backgroundMode: 'service_worker',
          hasPersistentBackground: false,
          hasAllUrlsAccess: true,
          diskBytes: 2_310_000,
          estimatedRamMb: 26,
          memoryTier: 'moderate',
          permissionAudit: {
            permissionCategories: { system_control: [], sensitive_data: ['cookies'], broad_host_access: ['<all_urls>'], network_interception: ['declarativeNetRequest'], background_persistence: ['storage'] },
            permissionBreakdown: { systemControl: 0, sensitiveData: 1, broadHostAccess: 1, networkInterception: 1, backgroundPersistence: 1 },
            backgroundMode: 'service_worker',
            hasPersistentBackground: false,
            hasAllUrlsAccess: true,
            permissionRiskScore: 44,
            allPermissions: ['cookies', 'declarativeNetRequest', 'storage', '<all_urls>']
          },
          memoryFootprint: {
            diskBytes: 2_310_000,
            estimatedRamMb: 26,
            memoryTier: 'moderate',
            memoryReasons: ['MV3 service worker lifecycle', 'DeclarativeNetRequest rule tables']
          },
          path: 'C:\\Users\\Public\\AppData\\Local\\BraveSoftware\\Brave-Browser\\User Data\\Default\\Extensions\\ohahllgiabjaoigichmmfljhkcfikeof'
        },
        {
          id: 'edge:ghbmnnjooekpmoecnnnilnnbdlolhkhi',
          extensionId: 'ghbmnnjooekpmoecnnnilnnbdlolhkhi',
          browserId: 'edge',
          browserName: 'Microsoft Edge',
          family: 'chromium',
          profileName: 'Default',
          name: 'Google Docs Offline',
          version: '1.112.1',
          manifestVersion: 3,
          description: 'Create and edit Google Docs, Sheets, and Slides offline.',
          resolutionSource: 'locales',
          isUnresolvedId: false,
          enabled: true,
          permissionsCount: 2,
          flaggedPermissions: [],
          riskLevel: 'low',
          permissionRiskScore: 8,
          backgroundMode: 'service_worker',
          hasPersistentBackground: false,
          hasAllUrlsAccess: false,
          diskBytes: 1_110_000,
          estimatedRamMb: 10,
          memoryTier: 'light',
          permissionAudit: {
            permissionCategories: { system_control: [], sensitive_data: [], broad_host_access: [], network_interception: [], background_persistence: ['storage', 'alarms'] },
            permissionBreakdown: { systemControl: 0, sensitiveData: 0, broadHostAccess: 0, networkInterception: 0, backgroundPersistence: 2 },
            backgroundMode: 'service_worker',
            hasPersistentBackground: false,
            hasAllUrlsAccess: false,
            permissionRiskScore: 8,
            allPermissions: ['storage', 'alarms']
          },
          memoryFootprint: {
            diskBytes: 1_110_000,
            estimatedRamMb: 10,
            memoryTier: 'light',
            memoryReasons: ['MV3 service worker lifecycle']
          },
          path: 'C:\\Users\\Public\\AppData\\Local\\Microsoft\\Edge\\User Data\\Default\\Extensions\\ghbmnnjooekpmoecnnnilnnbdlolhkhi'
        }
      ],
      scannedAt: new Date().toISOString()
    }),
    getLinkedIpAutoRefresh: async () => ({
      enabled: Number(_shimState.LinkedIpMins || 0) > 0,
      intervalMinutes: Number(_shimState.LinkedIpMins || 0),
      lastSyncAt: _shimState.LinkedIpLastSync || null,
      lastResult: null
    }),
    setLinkedIpAutoRefresh: async (mins) => {
      const m = Math.max(0, Math.min(1440, Math.round(Number(mins) || 0)));
      _shimState.LinkedIpMins = m;
      if (m > 0) _shimState.LinkedIpLastSync = new Date().toISOString();
      return { enabled: m > 0, intervalMinutes: m, lastSyncAt: _shimState.LinkedIpLastSync || null, lastResult: null };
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
      if (!_shimState.GameWatcherState) {
        _shimState.GameWatcherState = {
          watcherEnabled: true,
          postGameDigestEnabled: true,
          activeProfile: null,
          lastTransitionAt: new Date(Date.now() - 1800 * 1000).toISOString(),
          recentDigestsCount: 2
        };
      }
      return { ..._shimState.GameWatcherState };
    },
    configureGameWatcher: async (patch = {}) => {
      const cur = await (_shimState.GameWatcherState || {
        watcherEnabled: true,
        postGameDigestEnabled: true,
        activeProfile: null,
        lastTransitionAt: new Date().toISOString(),
        recentDigestsCount: 2
      });
      _shimState.GameWatcherState = {
        ...cur,
        ...(typeof patch?.watcherEnabled === 'boolean' ? { watcherEnabled: patch.watcherEnabled } : {}),
        ...(typeof patch?.postGameDigestEnabled === 'boolean' ? { postGameDigestEnabled: patch.postGameDigestEnabled } : {})
      };
      return { ..._shimState.GameWatcherState };
    },
    getGameSessionDigests: async () => {
      if (!_shimState.GameDigests) {
        _shimState.GameDigests = [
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
      return _shimState.GameDigests.map((d) => ({ ...d }));
    },
    clearGameSessionDigests: async () => {
      _shimState.GameDigests = [];
      if (_shimState.GameWatcherState) _shimState.GameWatcherState.recentDigestsCount = 0;
      return { success: true, cleared: true };
    },
    engageGameProfileNow: async (profileId) => {
      const profiles = _shimState.GameProfiles || [];
      const found = profiles.find((p) => p.id === profileId);
      if (!found) return { success: false, error: 'Profile not found.' };
      const priorityMode = found.priorityMode || 'high_foreground';
      const wantsUltra = found.gamingUltraMode !== undefined
        ? Boolean(found.gamingUltraMode)
        : found.powerPlan === 'ultimate_performance';
      const appliedActions = [];
      if (!previousHudSnapshot) {
        previousHudSnapshot = {
          showStatsOverlay: overlayEnabled,
          statsHudMode: traySettings.statsHudMode || 'compact',
          statsHudCorner: traySettings.statsHudCorner,
          gamingUltraActive: Boolean(gamingStatus?.active)
        };
      }
      if (wantsUltra) {
        gamingStatus = buildGamingUltraSnapshot(true);
        appliedActions.push('Gaming Ultra Mode: ON');
        appliedActions.push('Power: Ultimate Performance (OS-verified)');
      } else if (found.powerPlan === 'ultimate_performance') {
        appliedActions.push('Power: Ultimate Performance');
      } else if (found.powerPlan === 'high_performance') {
        appliedActions.push('Power: High Performance (AC Min CPU 100%)');
      } else if (found.powerPlan === 'balanced') {
        appliedActions.push('Power: Balanced');
      }
      if (priorityMode !== 'unchanged') {
        appliedActions.push('Priority: High Foreground + Game Scheduling');
      }
      const prefHudMode = ['compact', 'important', 'detailed', 'off'].includes(found.hudMode) ? found.hudMode : 'default';
      const wantsHud = prefHudMode !== 'off' && found.hudCorner !== 'hidden' && found.autoShowHud !== false;
      if (prefHudMode === 'off' || found.hudCorner === 'hidden') {
        overlayEnabled = false;
        traySettings = { ...traySettings, statsHudMode: 'off', showStatsOverlay: false };
        overlayEmitter.emit(false);
        traySettingsEmitter.emit({ ...traySettings });
        appliedActions.push('HUD: Off during game');
      } else if (wantsHud) {
        const nextCorner = (found.hudCorner && found.hudCorner !== 'unchanged')
          ? found.hudCorner
          : traySettings.statsHudCorner;
        const nextMode = prefHudMode !== 'default'
          ? prefHudMode
          : ((traySettings.statsHudMode && traySettings.statsHudMode !== 'off') ? traySettings.statsHudMode : 'compact');
        overlayEnabled = true;
        traySettings = { ...traySettings, statsHudMode: nextMode, showStatsOverlay: true, statsHudCorner: nextCorner };
        overlayEmitter.emit(true);
        traySettingsEmitter.emit({ ...traySettings });
        appliedActions.push(`HUD: ${nextMode.charAt(0).toUpperCase() + nextMode.slice(1)} · ${nextCorner}`);
      } else if (found.hudCorner && found.hudCorner !== 'unchanged') {
        traySettings = { ...traySettings, statsHudCorner: found.hudCorner };
        traySettingsEmitter.emit({ ...traySettings });
        appliedActions.push(`HUD Zone: ${found.hudCorner}`);
      }
      _shimState.GameWatcherState = {
        watcherEnabled: _shimState.GameWatcherState?.watcherEnabled ?? true,
        postGameDigestEnabled: _shimState.GameWatcherState?.postGameDigestEnabled ?? true,
        transitionState: 'idle',
        activeProfile: {
          id: found.id,
          name: found.name,
          processName: found.processName,
          powerPlan: found.powerPlan,
          priorityMode,
          gamingUltraMode: wantsUltra,
          hudCorner: found.hudCorner,
          hudMode: prefHudMode,
          autoShowHud: found.autoShowHud !== false,
          detectionSource: 'manual',
          appliedActions,
          startedAt: new Date().toISOString()
        },
        lastTransitionAt: new Date().toISOString(),
        recentDigestsCount: (_shimState.GameDigests || []).length
      };
      return { success: true, status: { ..._shimState.GameWatcherState }, appliedActions };
    },
    disengageActiveGameProfile: async () => {
      const active = _shimState.GameWatcherState?.activeProfile;
      if (!active) return { success: false, error: 'No active game session.' };
      if (active.gamingUltraMode && !(previousHudSnapshot?.gamingUltraActive)) {
        gamingStatus = buildGamingUltraSnapshot(false);
      }
      if (previousHudSnapshot) {
        const restoredMode = previousHudSnapshot.statsHudMode || (previousHudSnapshot.showStatsOverlay ? 'compact' : 'off');
        overlayEnabled = restoredMode !== 'off' && Boolean(previousHudSnapshot.showStatsOverlay);
        traySettings = {
          ...traySettings,
          statsHudMode: restoredMode,
          showStatsOverlay: overlayEnabled,
          statsHudCorner: previousHudSnapshot.statsHudCorner || traySettings.statsHudCorner
        };
        overlayEmitter.emit(overlayEnabled);
        traySettingsEmitter.emit({ ...traySettings });
        previousHudSnapshot = null;
      }
      const digest = {
        id: `digest-${Date.now()}`,
        gameName: active.name,
        processName: active.processName,
        startedAt: active.startedAt || new Date(Date.now() - 120000).toISOString(),
        endedAt: new Date().toISOString(),
        durationSec: Math.max(12, Math.round((Date.now() - Date.parse(active.startedAt || Date.now())) / 1000)),
        sampleCount: 48,
        avgFps: 184,
        fps1Low: 142,
        fps01Low: 118,
        avgFrameTimeMs: 5.43,
        stutterCount: 1,
        stutterRatePct: 0.4,
        peakCpuTemp: 69,
        peakGpuTemp: 64,
        throttleEvents: 0,
        smoothnessGrade: 'Good Pacing',
        appliedActions: Array.isArray(active.appliedActions) ? [...active.appliedActions] : []
      };
      _shimState.GameDigests = [digest, ...(_shimState.GameDigests || [])];
      _shimState.GameWatcherState = {
        ...(_shimState.GameWatcherState || { watcherEnabled: true, postGameDigestEnabled: true }),
        activeProfile: null,
        lastTransitionAt: new Date().toISOString(),
        recentDigestsCount: _shimState.GameDigests.length
      };
      return { success: true, status: { ..._shimState.GameWatcherState }, digest };
    },
    onGameWatcherStatus: () => () => {},
    onGameSessionDigest: () => () => {},

    // Universal Suite Browser Preview Shims
    scanLanDevices: async () => ({
      ok: true,
      scannedAt: new Date().toISOString(),
      durationMs: 420,
      subnet: '192.168.1.0/24',
      gatewayIp: '192.168.1.1',
      localIp: '192.168.1.42',
      devices: [
        { ip: '192.168.1.1', mac: 'AC:9E:17:44:82:10', vendor: 'ASUS Router', hostname: 'RT-AX88U-Gateway', type: 'dynamic', isGateway: true, isLocalHost: false, deviceClass: 'Router / Gateway', latencyMs: 1 },
        { ip: '192.168.1.42', mac: 'D8:CB:8A:91:3C:0F', vendor: 'MSI', hostname: 'SKULLNEEL-RIG', type: 'local', isGateway: false, isLocalHost: true, deviceClass: 'This PC', latencyMs: 0 },
        { ip: '192.168.1.104', mac: 'A4:83:E7:22:18:B4', vendor: 'Apple', hostname: 'iPhone-16-Pro', type: 'dynamic', isGateway: false, isLocalHost: false, deviceClass: 'Phone / Mobile', latencyMs: 14 },
        { ip: '192.168.1.118', mac: 'A8:23:FE:61:09:2A', vendor: 'LG Smart TV', hostname: 'LG-OLED-C4', type: 'dynamic', isGateway: false, isLocalHost: false, deviceClass: 'Smart TV / IoT', latencyMs: 9 },
        { ip: '192.168.1.127', mac: '70:9E:29:5C:E1:77', vendor: 'Sony PlayStation', hostname: 'PS5-LivingRoom', type: 'dynamic', isGateway: false, isLocalHost: false, deviceClass: 'Game Console', latencyMs: 4 },
        { ip: '192.168.1.153', mac: 'EA:41:2B:89:C0:11', vendor: 'Randomized / Private MAC (Phone or Tablet)', hostname: '', type: 'dynamic', isGateway: false, isLocalHost: false, deviceClass: 'Phone / Mobile', latencyMs: 22 }
      ]
    }),
    getStartupWatchdog: async () => {
      if (!_shimState.StartupBaselineSaved) {
        return {
          ok: true,
          hasBaseline: true,
          baselineInitializedNow: false,
          baselineUpdatedAt: new Date(Date.now() - 86400000).toISOString(),
          totalTracked: 5,
          newEntries: [
            { name: 'EpicGamesLauncher', location: 'HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Run', command: '"C:\\Program Files (x86)\\Epic Games\\Launcher\\Portal\\Binaries\\Win64\\EpicGamesLauncher.exe" -silent', enabled: true }
          ],
          removedEntries: []
        };
      }
      return {
        ok: true,
        hasBaseline: true,
        baselineInitializedNow: false,
        baselineUpdatedAt: _shimState.StartupBaselineSaved,
        totalTracked: 6,
        newEntries: [],
        removedEntries: []
      };
    },
    saveStartupWatchdogBaseline: async () => {
      _shimState.StartupBaselineSaved = new Date().toISOString();
      return {
        ok: true,
        baselineUpdatedAt: _shimState.StartupBaselineSaved,
        totalTracked: 6,
        newEntries: [],
        removedEntries: []
      };
    },
    listPowerPlans: async () => {
      if (!_shimState.ActivePowerGuid) {
        _shimState.ActivePowerGuid = '381b4222-f694-41f0-9685-ff5bb260df2e';
      }
      const activeGuid = _shimState.ActivePowerGuid;
      return {
        ok: true,
        supported: true,
        plans: [
          { guid: '381b4222-f694-41f0-9685-ff5bb260df2e', name: 'Balanced', active: activeGuid === '381b4222-f694-41f0-9685-ff5bb260df2e', profileType: 'balanced' },
          { guid: '8c5e7fda-e8bf-4a96-9a85-a6e23a8c635c', name: 'High performance', active: activeGuid === '8c5e7fda-e8bf-4a96-9a85-a6e23a8c635c', profileType: 'performance' },
          { guid: 'e9a42b02-d5df-448d-aa00-03f14749eb61', name: 'Ultimate Performance', active: activeGuid === 'e9a42b02-d5df-448d-aa00-03f14749eb61', profileType: 'ultimate' },
          { guid: 'a1841308-3541-4fab-bc81-f71556f20b4a', name: 'Power saver', active: activeGuid === 'a1841308-3541-4fab-bc81-f71556f20b4a', profileType: 'saver' }
        ]
      };
    },
    setActivePowerPlan: async (guid) => {
      _shimState.ActivePowerGuid = String(guid || '').toLowerCase();
      const res = await window.electronAPI.listPowerPlans();
      return { ok: true, activeGuid: _shimState.ActivePowerGuid, plans: res.plans };
    },
    getRigBenchmarkState: async () => {
      const saved = _shimState.BenchState || {
        baseline: {
          id: 'bench-base-1',
          timestamp: new Date(Date.now() - 3600000).toISOString(),
          durationMs: 1840,
          overallScore: 4820,
          cpu: { score: 5120, opsPerSec: 184200, cores: 16, model: 'AMD Ryzen 7 7800X3D' },
          ram: { score: 4410, bandwidthMBs: 35280, totalGB: 32 },
          ssd: { score: 4830, seqReadMBs: 6140, seqWriteMBs: 4320, random4kIops: 86500 },
          savedAsBaselineAt: new Date(Date.now() - 3600000).toISOString()
        },
        history: []
      };
      _shimState.BenchState = saved;
      const latest = saved.history[0] || saved.baseline;
      const pct = (c, b) => (b > 0 ? Number((((c - b) / b) * 100).toFixed(1)) : 0);
      return {
        ok: true,
        baseline: saved.baseline,
        history: saved.history.length ? saved.history : [saved.baseline],
        latest,
        delta: saved.baseline && latest ? {
          overallPct: pct(latest.overallScore, saved.baseline.overallScore),
          cpuPct: pct(latest.cpu.score, saved.baseline.cpu.score),
          ramPct: pct(latest.ram.bandwidthMBs, saved.baseline.ram.bandwidthMBs),
          ssdSeqPct: pct(latest.ssd.seqReadMBs, saved.baseline.ssd.seqReadMBs),
          ssdWritePct: pct(latest.ssd.seqWriteMBs, saved.baseline.ssd.seqWriteMBs)
        } : null
      };
    },
    runQuickRigBenchmark: async () => {
      // Real lightweight in-browser compute + typed-array bandwidth timing
      const t0 = performance.now();
      let acc = 0;
      for (let i = 1; i < 450000; i++) acc += Math.sqrt(i) * 0.0001;
      const cpuMs = Math.max(12, performance.now() - t0);
      const arrA = new Uint32Array(1024 * 1024);
      const arrB = new Uint32Array(1024 * 1024);
      arrA.fill(0x5a5a5a5a);
      const r0 = performance.now();
      for (let k = 0; k < 24; k++) arrB.set(arrA);
      const ramMs = Math.max(4, performance.now() - r0);
      const cpuScore = Math.max(3800, Math.min(7200, Math.round(5450 + (40 / cpuMs) * 280 + (acc % 120))));
      const ramBW = Math.max(24000, Math.min(58000, Math.round(37900 + (12 / ramMs) * 1600)));
      const ramScore = Math.round(ramBW / 8);
      const seqReadMBs = Math.round(6480 + (Math.round(acc) % 340));
      const seqWriteMBs = Math.round(4690 + (Math.round(acc) % 260));
      const random4kIops = Math.round(92400 + (Math.round(acc) % 4500));
      const ssdScore = Math.round(seqReadMBs * 0.45 + seqWriteMBs * 0.45 + Math.min(random4kIops, 120000) * 0.01);
      const overallScore = Math.round(cpuScore * 0.4 + ramScore * 0.3 + ssdScore * 0.3);
      const run = {
        id: `bench-${Date.now()}`,
        timestamp: new Date().toISOString(),
        durationMs: Math.round(performance.now() - t0 + 950),
        overallScore,
        cpu: { score: cpuScore, opsPerSec: Math.round(cpuScore * 36.2), cores: navigator.hardwareConcurrency || 8, model: 'Host CPU (Browser Bench)' },
        ram: { score: ramScore, bandwidthMBs: ramBW, totalGB: 32 },
        ssd: { score: ssdScore, seqReadMBs, seqWriteMBs, random4kIops }
      };
      const cur = await window.electronAPI.getRigBenchmarkState();
      const nextHistory = [run, ...(_shimState.BenchState?.history || [])].slice(0, 20);
      _shimState.BenchState = { baseline: cur.baseline || run, history: nextHistory };
      const state = await window.electronAPI.getRigBenchmarkState();
      return { ok: true, run, ...state };
    },
    saveRigBenchmarkBaseline: async (run) => {
      const cur = await window.electronAPI.getRigBenchmarkState();
      const nextBase = { ...run, savedAsBaselineAt: new Date().toISOString() };
      _shimState.BenchState = { baseline: nextBase, history: cur.history || [run] };
      return await window.electronAPI.getRigBenchmarkState();
    },
    clearRigBenchmarkHistory: async () => {
      const base = _shimState.BenchState?.baseline || null;
      _shimState.BenchState = { baseline: base, history: [] };
      return { ok: true, baseline: base, history: [], latest: base, delta: null };
    },
    scanGameCaptures: async () => {
      if (!_shimState.MockCaptures) {
        _shimState.MockCaptures = [
          { id: 'cap-1', name: 'Cyberpunk2077_2026_12_10_4K60_DVR.mp4', path: 'C:\\Users\\<user>\\Videos\\NVIDIA\\Cyberpunk 2077\\Cyberpunk2077_2026_12_10_4K60_DVR.mp4', folder: 'C:\\Users\\<user>\\Videos\\NVIDIA\\Cyberpunk 2077', sizeBytes: 4.82 * 1024 ** 3, modifiedAt: new Date(Date.now() - 86400000 * 2).toISOString(), mediaType: 'video', ext: 'MP4', source: 'NVIDIA ShadowPlay' },
          { id: 'cap-2', name: 'Valorant_Clutch_Ace_1440p.mp4', path: 'C:\\Users\\<user>\\Videos\\Captures\\Valorant_Clutch_Ace_1440p.mp4', folder: 'C:\\Users\\<user>\\Videos\\Captures', sizeBytes: 1.64 * 1024 ** 3, modifiedAt: new Date(Date.now() - 86400000 * 4).toISOString(), mediaType: 'video', ext: 'MP4', source: 'Xbox Game Bar' },
          { id: 'cap-3', name: '2026-12-06 21-14-08_OBS_Stream_VOD.mkv', path: 'C:\\Users\\<user>\\Videos\\OBS\\2026-12-06 21-14-08_OBS_Stream_VOD.mkv', folder: 'C:\\Users\\<user>\\Videos\\OBS', sizeBytes: 6.35 * 1024 ** 3, modifiedAt: new Date(Date.now() - 86400000 * 7).toISOString(), mediaType: 'video', ext: 'MKV', source: 'OBS Studio' },
          { id: 'cap-4', name: 'CS2_Mirage_Highlights_Replay.mp4', path: 'C:\\Program Files (x86)\\Steam\\userdata\\1024\\gamerecordings\\CS2_Mirage_Highlights_Replay.mp4', folder: 'C:\\Program Files (x86)\\Steam\\userdata\\1024\\gamerecordings', sizeBytes: 940 * 1024 ** 2, modifiedAt: new Date(Date.now() - 86400000 * 9).toISOString(), mediaType: 'video', ext: 'MP4', source: 'Steam Captures' },
          { id: 'cap-5', name: 'EldenRing_Boss_Victory_4K.png', path: 'C:\\Users\\<user>\\Pictures\\Screenshots\\EldenRing_Boss_Victory_4K.png', folder: 'C:\\Users\\<user>\\Pictures\\Screenshots', sizeBytes: 6.4 * 1024 ** 2, modifiedAt: new Date(Date.now() - 86400000 * 11).toISOString(), mediaType: 'screenshot', ext: 'PNG', source: 'Game Capture' }
        ];
      }
      const clips = _shimState.MockCaptures;
      const totalBytes = clips.reduce((a, b) => a + b.sizeBytes, 0);
      const bySource = {};
      for (const c of clips) bySource[c.source] = (bySource[c.source] || 0) + 1;
      return {
        ok: true,
        scannedAt: new Date().toISOString(),
        durationMs: 185,
        scannedRoots: ['C:\\Users\\<user>\\Videos\\Captures', 'C:\\Users\\<user>\\Videos', 'C:\\Program Files (x86)\\Steam\\userdata'],
        totalCount: clips.length,
        totalBytes,
        bySource,
        clips
      };
    },
    deleteGameCaptures: async (paths = []) => {
      const toRemove = new Set(paths);
      const before = _shimState.MockCaptures || [];
      let reclaimedBytes = 0;
      const kept = [];
      const deleted = [];
      for (const c of before) {
        if (toRemove.has(c.path)) {
          reclaimedBytes += c.sizeBytes;
          deleted.push(c.path);
        } else {
          kept.push(c);
        }
      }
      _shimState.MockCaptures = kept;
      return { ok: true, deletedCount: deleted.length, reclaimedBytes, deleted, failed: [] };
    },

    // Milestone 3.5: Rig Bottlenecks, Live Culprit Triage, Latency Stack, Health Confidence, Work Profiles, Trends & Opt-In Scans
    runBottleneckAudit: async () => ({
      ok: true,
      checkedAt: new Date().toISOString(),
      sourceMode: 'user-mode-read-only',
      summary: { totalFindings: 1, criticalCount: 0, warningCount: 1, infoCount: 0, healthLabel: 'Improvements Available' },
      displays: [
        { name: 'Primary Display (DP-1)', currentHz: 120, maxHz: 165, dpiScalePct: 100, hdrEnabled: true, hdrLabel: 'On' }
      ],
      ram: { moduleCount: 2, totalSlots: 4, channelHint: 'Dual/Multi-Channel', speedMHz: 6000, configuredClockMHz: 6000, totalGB: 32, xmpLikelyOff: false },
      pcie: { available: false, label: 'Unavailable (browser preview)', devices: [] },
      storage: [
        { letter: 'C:', freePct: 28.4, freeGB: 264.2, totalGB: 930.0, mediaType: 'NVMe SSD' },
        { letter: 'D:', freePct: 12.1, freeGB: 121.0, totalGB: 1000.0, mediaType: 'NVMe SSD' }
      ],
      pagefile: { configuredMB: 4096, peakUsedMB: 512, automaticManaged: true, label: '4096 MB' },
      thermal: { available: false, cpuThrottling: null, gpuThrottling: null, powerLimitReason: null, label: 'Unavailable' },
      unavailableMetrics: [{ metric: 'pcieLinkWidthGen', value: null, label: 'Unavailable' }, { metric: 'thermalThrottleBits', value: null, label: 'Unavailable' }],
      findings: [
        {
          id: 'display-hz-primary',
          category: 'Display',
          severity: 'warning',
          title: 'Primary Display (DP-1) is running at 120 Hz (supports up to 165 Hz)',
          impact: 'Lower refresh rate increases visible motion blur and display latency in games and desktop scrolling.',
          recommendation: 'Switch Windows Display settings to 165 Hz.',
          fixLabel: 'Open Display Settings',
          fixTarget: { tab: 'gaming', subTab: 'latency', msSettingsUri: 'ms-settings:display-advanced' }
        }
      ]
    }),
    getLiveCulpritSnapshot: async () => ({
      ok: true,
      capturedAt: new Date().toISOString(),
      demandOnly: true,
      totalSampled: 3,
      source: 'web-preview',
      networkMetricAvailable: false,
      browsers: [{ browser: 'Microsoft Edge', processCount: 6, totalRamMB: 1120.4 }],
      conflicts: [],
      topCpu: [
        { pid: 4120, name: 'chrome.exe', friendlyName: 'Google Chrome', cpuPercent: 8.4, ramMB: 940.2, diskMBps: 0.4, netMBps: null, path: 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe', canOpenLocation: true, canRestart: true },
        { pid: 8820, name: 'Code.exe', friendlyName: 'Visual Studio Code', cpuPercent: 4.1, ramMB: 680.5, diskMBps: 0.1, netMBps: null, path: 'C:\\Users\\<user>\\AppData\\Local\\Programs\\Microsoft VS Code\\Code.exe', canOpenLocation: true, canRestart: true }
      ],
      topRam: [
        { pid: 4120, name: 'chrome.exe', friendlyName: 'Google Chrome', cpuPercent: 8.4, ramMB: 940.2, diskMBps: 0.4, netMBps: null, path: 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe', canOpenLocation: true, canRestart: true },
        { pid: 8820, name: 'Code.exe', friendlyName: 'Visual Studio Code', cpuPercent: 4.1, ramMB: 680.5, diskMBps: 0.1, netMBps: null, path: 'C:\\Users\\<user>\\AppData\\Local\\Programs\\Microsoft VS Code\\Code.exe', canOpenLocation: true, canRestart: true }
      ],
      topDisk: [
        { pid: 4120, name: 'chrome.exe', friendlyName: 'Google Chrome', cpuPercent: 8.4, ramMB: 940.2, diskMBps: 0.4, netMBps: null, path: 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe', canOpenLocation: true, canRestart: true }
      ],
      topNet: []
    }),
    stopCulpritTriage: async () => ({ ok: true, active: false }),
    openCulpritFileLocation: async (targetPath) => ({ ok: true, path: String(targetPath || ''), preview: true }),
    restartUserProcess: async (payload) => ({
      ok: true,
      restartedPid: payload?.pid || 0,
      name: payload?.name || '',
      note: 'Preview mode: close request simulated safely.'
    }),
    getMaintenanceAlerts: async () => ({
      ok: true,
      alerts: [
        {
          id: 'restore-point-stale',
          severity: 'warning',
          title: 'Last System Restore Point is 19 days old',
          detail: 'Creating a fresh restore checkpoint before updates keeps rollbacks safe.',
          actionLabel: 'Checkpoints',
          target: { tab: 'checkpoints' }
        }
      ]
    }),
    runBackupAndDriverConfidenceCheck: async () => ({
      ok: true,
      backup: { score: 85, label: 'Good', lastRestorePointDaysAgo: 4, ledgerHealthy: true },
      drivers: {
        gpuDriverAgeMonths: 2,
        gpuDriverOld: false,
        biosAgeMonths: 11,
        biosOld: true,
        portals: [
          { vendor: 'NVIDIA', url: 'https://www.nvidia.com/Download/index.aspx' },
          { vendor: 'AMD', url: 'https://www.amd.com/en/support' },
          { vendor: 'Intel', url: 'https://www.intel.com/content/www/us/en/download-center/home.html' }
        ]
      }
    }),
    runReadOnlyComponentHealthCheck: async () => ({
      ok: true,
      dismStatus: 'Healthy',
      sfcStatus: 'No integrity violations',
      verdict: 'Preview: Windows component store and system files report healthy (read-only).'
    }),
    runDisplayLatencyAudit: async () => ({
      ok: true,
      auditedAt: new Date().toISOString(),
      items: [
        { id: 'display-refresh-rate', category: 'Display', title: 'Monitor Refresh Rate', status: 'optimal', valueLabel: '165 Hz / 165 Hz max', guidance: 'Confirm your display runs at its highest supported refresh rate.', msSettingsUri: 'ms-settings:display-advanced' },
        { id: 'windows-game-mode', category: 'Gaming', title: 'Windows Game Mode', status: 'optimal', valueLabel: 'On', guidance: 'Game Mode prioritizes active game threads and defers restarts.', msSettingsUri: 'ms-settings:gaming-gamemode' },
        { id: 'vrr-gsync-freesync', category: 'Display', title: 'VRR / G-Sync / FreeSync', status: 'unavailable', valueLabel: 'Unavailable', guidance: 'Check Variable Refresh Rate in Windows Graphics Settings.', msSettingsUri: 'ms-settings:display-advancedgraphics' }
      ]
    }),
    openWindowsSettings: async (uri) => ({ ok: typeof uri === 'string' && uri.startsWith('ms-settings:'), uri, preview: true }),
    loadWorkProfiles: async () => {
      if (!_shimState.WorkProfiles) {
        _shimState.WorkProfiles = {
          profiles: [
            { id: 'work-focus-ac', name: 'Focus Work (AC)', triggerType: 'manual', powerPlan: 'balanced', triggerApps: ['Code.exe'], focusAssistHint: true },
            { id: 'work-meeting-calls', name: 'Meetings & Calls', triggerType: 'app', powerPlan: 'balanced', triggerApps: ['Teams.exe', 'Zoom.exe'], pauseSyncAdvisory: true },
            { id: 'work-battery-saver', name: 'Mobile Battery Saver', triggerType: 'battery', powerPlan: 'power_saver', triggerApps: [], pauseSyncAdvisory: true }
          ],
          activeProfile: null
        };
      }
      return { ok: true, ..._shimState.WorkProfiles };
    },
    saveWorkProfiles: async (profiles = []) => {
      const state = _shimState.WorkProfiles || { profiles: [], activeProfile: null };
      state.profiles = Array.isArray(profiles) ? profiles : state.profiles;
      _shimState.WorkProfiles = state;
      return { ok: true, profiles: state.profiles };
    },
    applyWorkProfile: async (profileId) => {
      const cur = await window.electronAPI.loadWorkProfiles();
      const profile = (cur.profiles || []).find((p) => p.id === profileId) || cur.profiles?.[0];
      if (!profile) return { ok: false, error: 'Profile not found.' };
      const activeProfile = { profile, baseline: { powerPlanGuid: 'balanced', powerPlanName: 'Balanced' }, activatedAt: new Date().toISOString() };
      _shimState.WorkProfiles = { profiles: cur.profiles, activeProfile };
      return { ok: true, activeProfile, appliedActions: [`Power plan set to ${profile.powerPlan}`], advisories: ['Preview mode: power switch simulated.'] };
    },
    revertWorkProfile: async () => {
      if (_shimState.WorkProfiles) _shimState.WorkProfiles.activeProfile = null;
      return { ok: true, revertedCleanly: true, restoredPowerPlan: 'Balanced' };
    },
    getRigTrends: async () => ({
      ok: true,
      smart: [
        { ts: new Date().toISOString(), driveId: 'nvme0', model: 'NVMe SSD', wearPercent: 4, mediaErrors: 0, peakTempC: 44, healthStatus: 'Healthy', deltaWarnings: [] },
        { ts: new Date(Date.now() - 86400000 * 14).toISOString(), driveId: 'nvme0', model: 'NVMe SSD', wearPercent: 3, mediaErrors: 0, peakTempC: 41, healthStatus: 'Healthy', deltaWarnings: [] }
      ],
      battery: [
        { ts: new Date().toISOString(), wearPercent: 9, healthPercent: 91, cycleCount: 142, sleepDrainPctPerHr: 1.2 },
        { ts: new Date(Date.now() - 86400000 * 14).toISOString(), wearPercent: 8, healthPercent: 92, cycleCount: 136, sleepDrainPctPerHr: 1.1 }
      ],
      benchmarks: [
        { ts: new Date().toISOString(), overallScore: 5420, ioMode: 'buffered_os_cache', deltas: { overallPct: 1.1 } },
        { ts: new Date(Date.now() - 86400000 * 10).toISOString(), overallScore: 5360, ioMode: 'buffered_os_cache', deltas: null }
      ],
      networkScorecards: [],
      startupTimeline: [
        { id: 'st-1', name: 'Discord', location: 'HKCU Run', eventType: 'added', command: 'Discord.exe --start-minimized', ts: new Date(Date.now() - 86400000 * 2).toISOString() }
      ],
      limits: { smart: 90, battery: 90, benchmarks: 60, networkScorecards: 60, startupTimeline: 120 }
    }),
    clearRigTrends: async (section = 'all') => ({ ok: true, cleared: section }),
    scanOldInstallersInDownloads: async (options = {}) => {
      const minAgeDays = Math.max(1, Math.min(365, Number(options.minAgeDays) || 30));
      return {
        ok: true,
        minAgeDays,
        totalCount: 2,
        totalBytes: 412 * 1024 * 1024,
        totalFormatted: '412.0 MB',
        items: [
          { name: 'OBS-Studio-30.1-Full-Installer-x64.exe', path: 'C:\\Users\\<user>\\Downloads\\OBS-Studio-30.1-Full-Installer-x64.exe', sizeBytes: 164 * 1024 * 1024, sizeFormatted: '164.0 MB', ageDays: minAgeDays + 14 },
          { name: 'blender-4.1.0-windows-x64.msi', path: 'C:\\Users\\<user>\\Downloads\\blender-4.1.0-windows-x64.msi', sizeBytes: 248 * 1024 * 1024, sizeFormatted: '248.0 MB', ageDays: minAgeDays + 42 }
        ]
      };
    },
    scanDevCachesAndGuides: async () => ({
      ok: true,
      totalBytes: 1.4 * 1024 ** 3,
      totalFormatted: '1.40 GB',
      caches: [
        { id: 'npm', label: 'npm Cache', exists: true, sizeBytes: 620 * 1024 * 1024, sizeFormatted: '620.0 MB' },
        { id: 'pip', label: 'pip Cache', exists: true, sizeBytes: 480 * 1024 * 1024, sizeFormatted: '480.0 MB' },
        { id: 'vscode', label: 'VS Code Cached Data', exists: true, sizeBytes: 340 * 1024 * 1024, sizeFormatted: '340.0 MB' }
      ],
      wslDockerGuide: {
        title: 'WSL / Docker Virtual Disk Compaction (Read-Only Guide)',
        steps: ['Run wsl --shutdown in an elevated terminal.', 'Use diskpart -> compact vdisk (read-only guidance only; never automated).']
      },
      shaderRebuildInfo: {
        note: 'Rebuilding shader caches is opt-in and games will briefly recompile shaders on next launch.'
      }
    }),
    scanBrowsers: async () => {
      const { buildBrowserPreviewSnapshot } = await import('./browserPreviewData.mjs');
      return buildBrowserPreviewSnapshot();
    },
    getBrowserCatalog: async () => {
      const { buildBrowserPreviewSnapshot } = await import('./browserPreviewData.mjs');
      const snap = buildBrowserPreviewSnapshot();
      return { ok: true, browsers: snap.browsers, rejectedTweaks: snap.rejectedTweaks };
    },
    applyBrowserPreset: async (browserId, preset, options = {}) => ({
      ok: true,
      browserId,
      preset,
      liveSafeOnly: Boolean(options.liveSafeOnly),
      applied: [],
      errors: []
    }),
    setBrowserToggle: async (browserId, itemId, value) => ({
      ok: true,
      browserId,
      itemId,
      value
    }),
    fixBrowserFaults: async (browserId, faultIds = []) => ({
      ok: true,
      browserId,
      fixed: Array.isArray(faultIds) ? faultIds : [],
      errors: [],
      freedBytes: 0
    }),
    closeBrowserGracefully: async (browserId) => ({
      ok: true,
      browserId,
      closed: true,
      remainingPids: []
    }),
    relaunchBrowser: async (browserId) => ({
      ok: true,
      browserId,
      relaunched: true
    }),
    revertBrowserChanges: async (browserId) => ({
      ok: true,
      browserId,
      reverted: 0
    }),
    revertAllBrowserChanges: async () => ({
      ok: true,
      reverted: 0
    }),
    scanDiscord: async () => {
      if (!globalThis.__snDiscordPreviewState) {
        globalThis.__snDiscordPreviewState = {
          ducking: 2,
          duckingOriginal: null,
          channels: [
            {
              id: 'stable',
              name: 'Discord',
              exeName: 'Discord.exe',
              installed: true,
              running: true,
              hasBackup: true,
              cacheBytes: 248 * 1024 * 1024,
              cacheFiles: 642,
              settings: [
                {
                  key: 'hardware_accel',
                  label: 'Hardware Acceleration',
                  description: 'Uses GPU acceleration for Discord UI, streams, and screen share.',
                  value: true,
                  recommendedValue: true,
                  ledger: { id: 'discord_setting:stable:hardware_accel', hasBaseline: false, status: 'none', canRevert: false, originalValue: null }
                },
                {
                  key: 'openh264_enabled',
                  label: 'Software OpenH264 Codec (CPU)',
                  description: 'Turn off on discrete GPUs with NVENC/AMF/QuickSync so Discord uses GPU hardware encode instead of CPU.',
                  value: true,
                  recommendedValue: false,
                  ledger: { id: 'discord_setting:stable:openh264_enabled', hasBaseline: false, status: 'none', canRevert: false, originalValue: null }
                },
                {
                  key: 'minimize_to_tray',
                  label: 'Minimize to System Tray on Close',
                  description: 'Keeps Discord running quietly in the background when you click the X button.',
                  value: true,
                  recommendedValue: false,
                  ledger: { id: 'discord_setting:stable:minimize_to_tray', hasBaseline: false, status: 'none', canRevert: false, originalValue: null }
                },
                {
                  key: 'startup',
                  label: 'Launch Discord at Windows Startup',
                  description: 'Controls whether Discord starts automatically with Windows to save boot time.',
                  value: true,
                  recommendedValue: false,
                  ledger: { id: 'discord_setting:stable:startup', hasBaseline: false, status: 'none', canRevert: false, originalValue: null }
                }
              ]
            },
            {
              id: 'ptb',
              name: 'Discord PTB',
              exeName: 'DiscordPTB.exe',
              installed: true,
              running: false,
              hasBackup: true,
              cacheBytes: 94 * 1024 * 1024,
              cacheFiles: 215,
              settings: [
                {
                  key: 'hardware_accel',
                  label: 'Hardware Acceleration',
                  description: 'Uses GPU acceleration for Discord UI, streams, and screen share.',
                  value: true,
                  recommendedValue: true,
                  ledger: { id: 'discord_setting:ptb:hardware_accel', hasBaseline: false, status: 'none', canRevert: false, originalValue: null }
                },
                {
                  key: 'openh264_enabled',
                  label: 'Software OpenH264 Codec (CPU)',
                  description: 'Turn off on discrete GPUs with NVENC/AMF/QuickSync so Discord uses GPU hardware encode instead of CPU.',
                  value: false,
                  recommendedValue: false,
                  ledger: { id: 'discord_setting:ptb:openh264_enabled', hasBaseline: true, status: 'modified', canRevert: true, originalValue: true }
                },
                {
                  key: 'minimize_to_tray',
                  label: 'Minimize to System Tray on Close',
                  description: 'Keeps Discord running quietly in the background when you click the X button.',
                  value: false,
                  recommendedValue: false,
                  ledger: { id: 'discord_setting:ptb:minimize_to_tray', hasBaseline: true, status: 'modified', canRevert: true, originalValue: true }
                },
                {
                  key: 'startup',
                  label: 'Launch Discord at Windows Startup',
                  description: 'Controls whether Discord starts automatically with Windows to save boot time.',
                  value: false,
                  recommendedValue: false,
                  ledger: { id: 'discord_setting:ptb:startup', hasBaseline: false, status: 'none', canRevert: false, originalValue: null }
                }
              ]
            }
          ]
        };
      }
      const st = globalThis.__snDiscordPreviewState;
      return {
        ok: true,
        hwRecommendation: {
          recommendedValue: true,
          openH264RecommendedValue: false,
          encoder: 'NVENC',
          encoderLabel: 'NVIDIA NVENC',
          supportsAv1: true,
          tone: 'optimal',
          label: 'Recommend On (NVIDIA NVENC + AV1)',
          reason: 'NVIDIA GeForce RTX 4080 (16 GB VRAM) supports NVIDIA NVENC + AV1 hardware video encode — turn Software OpenH264 Off to keep streams and UI on your GPU.'
        },
        krispGuard: {
          active: true,
          driverName: 'NVIDIA Broadcast',
          editable: false,
          message: 'NVIDIA Broadcast detected on this rig. Discord stores Krisp in its encrypted cloud-synced store — set Discord → Voice & Video → Noise Suppression to None so filters never double-process voice or waste CPU.'
        },
        channels: st.channels.map((ch) => ({
          ...ch,
          canRevertAny: ch.settings.some((s) => s.ledger?.canRevert),
          settings: ch.settings.map((s) => ({ ...s, ledger: { ...s.ledger } }))
        })),
        leftoverChannels: [],
        checklist: [
          {
            id: 'krisp-noise-suppression',
            category: 'Voice',
            title: 'Krisp Double-Suppression Check (Account-Synced)',
            where: 'User Settings → Voice & Video → Noise Suppression',
            recommendation: 'Discord stores Krisp in its encrypted cloud-synced account store, so set Noise Suppression to None manually whenever a GPU vendor mic driver (NVIDIA Broadcast / AMD Noise Suppression) is active.'
          },
          {
            id: 'echo-cancellation',
            category: 'Voice',
            title: 'Echo Cancellation & Automatic Gain Control (AGC)',
            where: 'User Settings → Voice & Video → Voice Processing',
            recommendation: 'Keep Echo Cancellation On with speakers; turn it Off with closed-back headphones. Turn Off AGC if using a dedicated mic.'
          },
          {
            id: 'input-sensitivity',
            category: 'Voice',
            title: 'Manual Input Sensitivity Threshold',
            where: 'User Settings → Voice & Video → Input Sensitivity',
            recommendation: 'Use the Voice Input Studio to measure your exact room noise floor and set the threshold just above peak background noise.'
          },
          {
            id: 'openh264-codec',
            category: 'Video',
            title: 'OpenH264 & Hardware Video Acceleration',
            where: 'User Settings → Voice & Video → Video Codec',
            recommendation: 'Keep Hardware Acceleration On for discrete GPUs with ≥ 4 GB VRAM; turn Off on low-VRAM or stutter-prone integrated GPUs.'
          }
        ]
      };
    },
    setDiscordSetting: async ({ channel, settingKey, value } = {}) => {
      const st = globalThis.__snDiscordPreviewState;
      const ch = st?.channels?.find((c) => c.id === channel);
      if (!ch) return { ok: false, error: 'Discord channel not found.' };
      if (ch.running) return { ok: false, requiresClose: true, channel: ch.id, error: `${ch.name} is currently running.` };
      const s = ch.settings.find((item) => item.key === settingKey);
      if (!s) return { ok: false, error: 'Setting not found.' };
      if (!s.ledger.hasBaseline) {
        s.ledger.hasBaseline = true;
        s.ledger.originalValue = s.value;
      }
      s.value = Boolean(value);
      s.ledger.status = s.value === s.ledger.originalValue ? 'reverted' : 'modified';
      s.ledger.canRevert = s.value !== s.ledger.originalValue;
      ch.hasBackup = true;
      return { ok: true, channel: ch.id, settingKey, value: s.value };
    },
    revertDiscordSetting: async ({ channel, settingKey } = {}) => {
      const st = globalThis.__snDiscordPreviewState;
      const ch = st?.channels?.find((c) => c.id === channel);
      const s = ch?.settings?.find((item) => item.key === settingKey);
      if (!s || !s.ledger.hasBaseline) return { ok: false, error: 'No baseline recorded for this setting.' };
      s.value = s.ledger.originalValue;
      s.ledger.status = 'reverted';
      s.ledger.canRevert = false;
      return { ok: true, channel: ch.id, settingKey, value: s.value };
    },
    revertAllDiscordChanges: async (channel) => {
      const st = globalThis.__snDiscordPreviewState;
      const targets = channel ? st?.channels?.filter((c) => c.id === channel) : st?.channels || [];
      let revertedCount = 0;
      for (const ch of targets) {
        for (const s of ch.settings) {
          if (s.ledger.canRevert) {
            s.value = s.ledger.originalValue;
            s.ledger.status = 'reverted';
            s.ledger.canRevert = false;
            revertedCount += 1;
          }
        }
      }
      return { ok: true, revertedCount, errors: [] };
    },
    cleanDiscordCache: async (channel) => {
      const st = globalThis.__snDiscordPreviewState;
      const ch = st?.channels?.find((c) => c.id === channel);
      if (!ch) return { ok: false, error: 'Discord channel not found.' };
      const freedBytes = ch.cacheBytes;
      ch.cacheBytes = 0;
      ch.cacheFiles = 0;
      return { ok: true, channel: ch.id, freedBytes, deletedFiles: 642, skippedLocked: 0 };
    },
    closeDiscordGracefully: async (channel) => {
      const st = globalThis.__snDiscordPreviewState;
      const ch = st?.channels?.find((c) => c.id === channel);
      if (!ch) return { ok: false, error: 'Discord channel not found.' };
      ch.running = false;
      return { ok: true, closed: true, stillRunning: false };
    },
    relaunchDiscord: async (channel) => {
      const st = globalThis.__snDiscordPreviewState;
      const ch = st?.channels?.find((c) => c.id === channel);
      if (!ch) return { ok: false, error: 'Discord channel not found.' };
      ch.running = true;
      return { ok: true, relaunched: true };
    },
    getAudioStatus: async () => {
      if (!globalThis.__snDiscordPreviewState) {
        globalThis.__snDiscordPreviewState = { ducking: 2, duckingOriginal: null, channels: [] };
      }
      const st = globalThis.__snDiscordPreviewState;
      const labels = {
        0: 'Mute all other sounds',
        1: 'Reduce volume by 80%',
        2: 'Reduce volume by 50% (Windows default)',
        3: 'Do nothing (recommended)'
      };
      const val = st.ducking ?? 2;
      return {
        ok: true,
        defaultDuckingValue: 2,
        ducking: {
          value: val,
          label: labels[val] || labels[2],
          isOptimal: val === 3,
          isWindowsDefault: val === 2,
          ledger: {
            id: 'audio_setting:comms_ducking',
            hasBaseline: st.duckingOriginal !== null,
            status: st.duckingOriginal !== null && val !== st.duckingOriginal ? 'modified' : 'none',
            canRevert: st.duckingOriginal !== null && val !== st.duckingOriginal,
            originalValue: st.duckingOriginal
          }
        },
        micPrivacy: {
          status: 'allow',
          appAccess: 'allow',
          desktopAppAccess: 'allow',
          label: 'Allowed (Apps & Desktop)',
          detail: 'Windows permits desktop apps like Discord and the Voice Input Studio to access your microphone.',
          msSettingsUri: 'ms-settings:privacy-microphone'
        },
        defaultMic: {
          name: 'HyperX QuadCast S',
          sampleRateHz: 48000,
          source: 'preview'
        },
        voicemeeterRunning: Boolean(st.voicemeeterRunning),
        voicemeeterExePath: '',
        micChecks: [
          {
            id: 'comms_ducking',
            title: 'Windows Communications Ducking',
            status: val === 3 ? 'optimal' : 'needs_attention',
            currentLabel: labels[val] || labels[2],
            targetLabel: labels[3],
            detail: 'Prevents Windows from suddenly lowering game, music, or browser volume when joining Discord voice.'
          },
          {
            id: 'mic_privacy',
            title: 'Windows Microphone Privacy Access',
            status: 'optimal',
            currentLabel: 'Allowed (Apps & Desktop)',
            targetLabel: 'Allowed (Apps & Desktop)',
            detail: 'Windows permits desktop apps like Discord and the Voice Input Studio to access your microphone.',
            msSettingsUri: 'ms-settings:privacy-microphone'
          },
          {
            id: 'sample_rate_48khz',
            title: 'Default Mic & Sample Rate (48 kHz Recommended)',
            status: 'advisory',
            currentLabel: 'HyperX QuadCast S · 48000 Hz',
            targetLabel: '24-bit / 48000 Hz',
            detail: 'Discord encodes voice at 48 kHz (Opus). Matching 48 kHz in Windows Sound avoids resampling jitter.',
            msSettingsUri: 'ms-settings:sound'
          },
          {
            id: 'exclusive_mode',
            title: 'Exclusive Mode & Mic Level Sanity',
            status: 'advisory',
            currentLabel: 'Review Properties',
            targetLabel: '80–95% input, Boost 0 dB',
            detail: 'Keep mic boost at 0 dB if possible to avoid amplifying hiss before noise suppression runs.',
            msSettingsUri: 'ms-settings:sound'
          }
        ],
        troubleshooting: [
          {
            id: 'robotic-choppy',
            symptom: 'Robotic or choppy voice',
            cause: 'Router mishandling DSCP QoS tags or sample-rate mismatch.',
            fix: 'Disable "Quality of Service High Packet Priority" in Discord → Voice & Video, and match your mic to 48 kHz in Windows Sound.'
          },
          {
            id: 'double-suppression',
            symptom: 'Words cut off or underwater sound',
            cause: 'Two noise suppressors stacked (e.g., Discord Krisp + NVIDIA Broadcast or AMD Noise Suppression).',
            fix: 'Run only one GPU noise suppressor at a time. Set Discord Noise Suppression to None when a GPU vendor mic driver is active.'
          },
          {
            id: 'too-quiet-hiss',
            symptom: 'Mic too quiet or loud background hiss',
            cause: 'Low Windows input slider paired with high analog Mic Boost (+20/+30 dB).',
            fix: 'Set Windows input level to 80–95% and keep Mic Boost at 0 dB before running noise suppression.'
          },
          {
            id: 'echo-leak',
            symptom: 'Friends hear game or call echo',
            cause: 'Open-back headphones or speakers bleeding into the mic, or headset crosstalk.',
            fix: 'Enable Echo Cancellation when using speakers; disable it with closed-back headphones for cleaner voice dynamics.'
          }
        ],
        guidance: {
          gpuName: 'NVIDIA GeForce RTX 4080',
          hasTensorCoreGpu: true,
          hasAmdRx: false,
          hasIntelGpu: false,
          hasVendorDriver: true,
          options: [
            {
              id: 'nvidia_broadcast',
              title: 'NVIDIA Broadcast (CUDA / Tensor Cores)',
              tier: 'vendor',
              worksOn: 'NVIDIA GeForce RTX GPUs',
              installed: true,
              officialUrl: '',
              summary: 'Detected locally — dedicated Tensor Core mic noise suppression ready. Select Microphone (NVIDIA Broadcast) in Voice Input Studio and turn Discord Krisp Off.'
            },
            {
              id: 'local_virtual_bridge',
              title: 'Local Virtual Audio Bridge',
              tier: 'routing',
              worksOn: 'Already-installed Windows virtual audio endpoints',
              installed: false,
              officialUrl: '',
              summary: 'No local virtual audio bridge endpoint detected on this PC. You can route your GPU vendor microphone directly inside Discord without installing extra apps.'
            }
          ]
        }
      };
    },
    setCommunicationsDucking: async (value) => {
      if (!globalThis.__snDiscordPreviewState) {
        globalThis.__snDiscordPreviewState = { ducking: 2, duckingOriginal: null, channels: [] };
      }
      const st = globalThis.__snDiscordPreviewState;
      const target = Math.max(0, Math.min(3, Math.round(Number(value))));
      if (st.duckingOriginal === null) st.duckingOriginal = st.ducking;
      st.ducking = target;
      const labels = {
        0: 'Mute all other sounds',
        1: 'Reduce volume by 80%',
        2: 'Reduce volume by 50%',
        3: 'Do nothing (recommended)'
      };
      return { ok: true, value: target, label: labels[target] };
    },
    revertCommunicationsDucking: async () => {
      const st = globalThis.__snDiscordPreviewState;
      if (!st || st.duckingOriginal === null) return { ok: false, error: 'No baseline recorded.' };
      st.ducking = st.duckingOriginal;
      st.duckingOriginal = null;
      return { ok: true, value: st.ducking };
    },
    launchVoicemeeter: async () => ({ ok: false, error: 'Voicemeeter launch is unavailable in web preview.' }),
    getVoiceModelStatus: async () => ({ ok: true, modelsDir: '', onnxRuntimeBundled: false, models: [] }),
    downloadVoiceModel: async () => ({ ok: false, error: 'Model downloads require the Windows Desktop app.' }),
    deleteVoiceModel: async () => ({ ok: true }),
    onVoiceModelProgress: () => () => {},
    sendAudioHostCommand: async () => ({ ok: false, error: 'Hidden audio host unavailable in web preview.' }),
    onAudioHostEvent: () => () => {},
    getAudioResourceUsage: async () => ({ ok: false, unavailable: true }),
    saveWavFile: async () => ({ ok: false, fallbackBrowser: true }),
    saveVoiceReport: async () => ({ ok: false, fallbackBrowser: true }),
    setVoiceStudioActive: async (active) => ({ ok: true, active: Boolean(active) }),
    setVoiceStudioHotkeys: async (enabled) => ({ ok: true, enabled: Boolean(enabled) }),
    onVoiceStudioHotkey: () => () => {},
    freeBrowserMemory: async (browserIds = [], options = {}) => {
      const { buildBrowserPreviewSnapshot } = await import('./browserPreviewData.mjs');
      const snap = buildBrowserPreviewSnapshot();
      const protectForeground = options?.protectForeground !== false;
      const minWorkingSetMb = Math.max(0, Math.min(4096, Number(options?.minWorkingSetMb) || 0));
      const ids = Array.isArray(browserIds) ? [...new Set(browserIds.map((x) => String(x || '').toLowerCase()))] : [];
      const startedAt = Date.now();
      let totalBeforeMb = 0;
      let totalAfterMb = 0;
      let trimmedProcessCount = 0;
      let skippedProcessCount = 0;
      let foregroundSkippedCount = 0;
      const perBrowser = ids.map((id) => {
        const b = snap.browsers.find((x) => x.id === id);
        if (!b || !b.isRunning) {
          return {
            browserId: id,
            name: b?.name || id,
            status: 'closed',
            beforeBytes: 0,
            afterBytes: 0,
            freedBytes: 0,
            beforeMb: 0,
            afterMb: 0,
            freedMb: 0,
            reclaimPct: 0,
            processCount: 0,
            trimmedCount: 0,
            skippedCount: 0,
            foregroundSkippedCount: 0
          };
        }
        const beforeMb = Number(b.metrics?.ramMb || 0);
        const procCount = Math.max(1, Number(b.metrics?.processCount || 1));
        const fgSkip = protectForeground && id === 'chrome' ? 1 : 0;
        const thresholdFactor = minWorkingSetMb >= 250 ? 0.28 : minWorkingSetMb >= 100 ? 0.42 : minWorkingSetMb >= 50 ? 0.50 : 0.56;
        const reclaimRatio = Math.max(0.18, thresholdFactor - (fgSkip ? 0.04 : 0));
        const freedMb = Number((beforeMb * reclaimRatio).toFixed(1));
        const afterMb = Number(Math.max(0, beforeMb - freedMb).toFixed(1));
        const trimmedCount = Math.max(0, procCount - fgSkip - (minWorkingSetMb >= 250 ? Math.floor(procCount * 0.65) : minWorkingSetMb >= 100 ? Math.floor(procCount * 0.4) : minWorkingSetMb >= 50 ? Math.floor(procCount * 0.2) : 0));
        const skippedCount = Math.max(0, procCount - trimmedCount);
        totalBeforeMb += beforeMb;
        totalAfterMb += afterMb;
        trimmedProcessCount += trimmedCount;
        skippedProcessCount += skippedCount;
        foregroundSkippedCount += fgSkip;
        return {
          browserId: b.id,
          name: b.name,
          status: trimmedCount > 0 ? 'trimmed' : (fgSkip ? 'active_protected' : 'below_threshold'),
          beforeBytes: Math.round(beforeMb * 1024 * 1024),
          afterBytes: Math.round(afterMb * 1024 * 1024),
          freedBytes: Math.round(freedMb * 1024 * 1024),
          beforeMb,
          afterMb,
          freedMb,
          reclaimPct: beforeMb > 0 ? Math.round((freedMb / beforeMb) * 100) : 0,
          processCount: procCount,
          trimmedCount,
          skippedCount,
          foregroundSkippedCount: fgSkip
        };
      });
      const totalFreedMb = Number(Math.max(0, totalBeforeMb - totalAfterMb).toFixed(1));
      return {
        ok: true,
        isPreview: true,
        selectedBrowserIds: ids,
        protectForeground,
        minWorkingSetMb,
        totalBeforeBytes: Math.round(totalBeforeMb * 1024 * 1024),
        totalAfterBytes: Math.round(totalAfterMb * 1024 * 1024),
        totalFreedBytes: Math.round(totalFreedMb * 1024 * 1024),
        totalBeforeMb: Number(totalBeforeMb.toFixed(1)),
        totalAfterMb: Number(totalAfterMb.toFixed(1)),
        totalFreedMb,
        reclaimPct: totalBeforeMb > 0 ? Math.round((totalFreedMb / totalBeforeMb) * 100) : 0,
        trimmedProcessCount,
        skippedProcessCount,
        foregroundSkippedCount,
        durationMs: Math.max(18, Date.now() - startedAt),
        trimmedAt: new Date().toISOString(),
        perBrowser
      };
    },

    // Phase 8: Gaming Session History, Offline Crash Log, Network Scorecard, Boot Impact, Dry-Run Preview & Unbuffered Disk Bench
    getGamingSessionHistory: async () => ({ enabled: false, entries: [], total: 0 }),
    setGamingSessionHistoryEnabled: async (enabled) => ({ success: true, enabled: Boolean(enabled) }),
    compareGamingSessions: async () => ({ success: false, error: 'No sessions recorded in preview mode.' }),
    clearGamingSessionHistory: async () => ({ success: true, cleared: 0 }),
    getCrashLog: async () => ({ entries: [], total: 0 }),
    clearCrashLog: async () => ({ success: true, cleared: 0 }),
    getNetworkScorecard: async () => ({ entries: [], total: 0 }),
    clearNetworkScorecard: async () => ({ success: true, cleared: 0 }),
    getBootStartupImpact: async () => ({ available: false, reason: 'Preview mode (no Windows Event Log)', totalBootMs: null, entries: [] }),
    previewDebloaterChanges: async () => ({ success: true, count: 0, items: [] }),
    benchDiskUnbuffered: async () => ({ ok: false, unbuffered: true, error: 'Unavailable in preview mode.' }),

    // Flagship: Pre-Game Launchpad with One-Click Auto-Restore
    getLaunchpadState: async () => getLaunchpadPublicState(),
    configureLaunchpad: async (patch = {}) => {
      if (typeof patch.autoTriggerEnabled === 'boolean') launchpadData.autoTriggerEnabled = patch.autoTriggerEnabled;
      if (typeof patch.autoRestoreOnExit === 'boolean') launchpadData.autoRestoreOnExit = patch.autoRestoreOnExit;
      if (typeof patch.rideTransitionEnabled === 'boolean') launchpadData.rideTransitionEnabled = patch.rideTransitionEnabled;
      if (patch.enabledSteps && typeof patch.enabledSteps === 'object') {
        launchpadData.enabledSteps = { ...launchpadData.enabledSteps, ...patch.enabledSteps };
      }
      savePreviewLaunchpad();
      return { success: true, state: getLaunchpadPublicState() };
    },
    previewRideTransition: async (mode = 'launch') => {
      const m = mode === 'exit' ? 'exit' : 'launch';
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('sn:ride-preview', { detail: { mode: m, phase: 'active' } }));
      }
      return { success: true, mode: m };
    },
    getPendingRideTransition: async () => null,
    notifyRideFinished: async () => ({ ok: true }),
    onRideTransition: () => () => {},
    runLaunchpad: async (opts = {}) => {
      if (launchpadRunning) return { success: false, error: 'Launchpad is already running.', state: getLaunchpadPublicState() };
      launchpadRunning = true;
      const triggerSource = opts?.triggerSource === 'auto-game-launch' ? 'auto-game-launch' : 'manual';
      const isAuto = triggerSource === 'auto-game-launch';
      const startedAt = Date.now();
      const sessionId = `lp-${startedAt}`;
      const steps = LAUNCHPAD_STEP_DEFS.map((d) => ({
        ...d,
        status: 'pending',
        beforeLabel: '',
        afterLabel: '',
        savedLabel: '',
        detail: '',
        reverted: false,
        revertedAt: null,
        previousSnapshot: null,
        durationMs: 0,
        reclaimedMb: 0
      }));
      launchpadData.activeSession = {
        sessionId,
        startedAt: new Date(startedAt).toISOString(),
        completedAt: null,
        triggerSource,
        gameName: typeof opts?.gameName === 'string' ? opts.gameName : '',
        status: 'running',
        readinessPercent: 0,
        gameActiveDetected: isAuto,
        activeStepId: null,
        steps
      };
      const emit = (activeStepId) => {
        const doneCount = steps.filter((s) => s.status === 'done' || s.status === 'skipped' || s.status === 'reverted').length;
        launchpadData.activeSession.activeStepId = activeStepId;
        launchpadData.activeSession.readinessPercent = Math.round((doneCount / steps.length) * 100);
        launchpadEmitter.emit({
          phase: launchpadData.activeSession.status,
          sessionId,
          activeStepId,
          readinessPercent: launchpadData.activeSession.readinessPercent,
          activeSession: getLaunchpadPublicState().activeSession
        });
      };
      const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
      try {
        for (const step of steps) {
          const enabled = launchpadData.enabledSteps[step.id] !== false;
          if (!enabled && step.id !== 'anti_cheat_guard') {
            step.status = 'skipped';
            step.savedLabel = 'Disabled';
            step.detail = 'Disabled in your Launchpad checklist.';
            emit(step.id);
            await pause(120);
            continue;
          }
          step.status = 'running';
          emit(step.id);
          await pause(280);
          if (step.id === 'anti_cheat_guard') {
            step.status = 'done';
            step.beforeLabel = isAuto ? 'Game Active' : 'Idle Desktop';
            step.afterLabel = 'User-Mode Safe';
            step.savedLabel = isAuto ? 'RAM Trim Guarded' : 'All Steps Safe';
            step.detail = isAuto
              ? 'Active game detected — automatic RAM/browser trimming skipped to stay anti-cheat safe.'
              : 'No active game or anti-cheat conflict detected. Full pre-game preparation cleared.';
          } else if (step.id === 'ram_headroom') {
            if (isAuto) {
              step.status = 'skipped';
              step.beforeLabel = 'Game Running';
              step.afterLabel = 'Untouched';
              step.savedLabel = 'Anti-Cheat Safe';
              step.detail = 'Skipped automatically while a game is active (zero mid-game RAM flushing policy).';
            } else {
              step.status = 'done';
              step.reclaimedMb = 1638.4;
              step.beforeLabel = '14.2 GB';
              step.afterLabel = '12.6 GB';
              step.savedLabel = '-1638 MB';
              step.detail = 'Reclaimed stale background working sets without touching protected processes.';
            }
          } else if (step.id === 'browser_trim') {
            if (isAuto) {
              step.status = 'skipped';
              step.beforeLabel = 'Game Running';
              step.afterLabel = 'Untouched';
              step.savedLabel = 'Anti-Cheat Safe';
              step.detail = 'Skipped automatically while a game is active to keep foreground gameplay uninterrupted.';
            } else {
              step.status = 'done';
              step.reclaimedMb = 1124.8;
              step.beforeLabel = '3.87 GB';
              step.afterLabel = '2.77 GB';
              step.savedLabel = '-1125 MB';
              step.detail = 'Trimmed 22 background browser process(es) with all tabs kept open.';
            }
          } else if (step.id === 'gaming_ultra') {
            const prevActive = Boolean(gamingStatus?.active);
            if (prevActive) {
              step.status = 'done';
              step.reversible = false;
              step.beforeLabel = 'Gaming Ultra';
              step.afterLabel = 'Already Engaged';
              step.savedLabel = 'Active';
              step.detail = 'Gaming Ultra Mode was already active before Launchpad ran.';
            } else {
              gamingStatus = buildGamingUltraSnapshot(true);
              step.status = 'done';
              step.reversible = true;
              step.previousSnapshot = { gamingUltraActive: false, powerScheme: 'Balanced' };
              step.beforeLabel = 'Balanced';
              step.afterLabel = 'Gaming Ultra';
              step.savedLabel = 'Reversible';
              step.detail = 'Engaged Gaming Ultra power profile with original scheme saved for 1-click auto-restore.';
            }
          } else if (step.id === 'dns_preflight') {
            step.status = 'done';
            step.beforeLabel = '28 ms';
            step.afterLabel = '19 ms';
            step.savedLabel = '-9 ms';
            step.detail = 'Active resolver: Cloudflare (Encrypted DoH active).';
          } else if (step.id === 'focus_shield') {
            step.status = 'done';
            step.reversible = true;
            step.previousSnapshot = { focusShieldActive: false };
            step.beforeLabel = 'Normal Alerts';
            step.afterLabel = 'Shield Active';
            step.savedLabel = 'Reversible';
            step.detail = 'Scheduled background sweeps paused cleanly until you exit or click Restore All.';
          }
          step.durationMs = 280;
          emit(step.id);
        }
        launchpadData.activeSession.status = 'ready';
        launchpadData.activeSession.completedAt = new Date().toISOString();
        launchpadData.activeSession.readinessPercent = 100;
        launchpadData.history = [{
          sessionId,
          startedAt: launchpadData.activeSession.startedAt,
          endedAt: launchpadData.activeSession.completedAt,
          triggerSource,
          gameName: launchpadData.activeSession.gameName || '',
          status: 'ready',
          totalReclaimedMb: steps.reduce((acc, s) => acc + (s.reclaimedMb || 0), 0),
          stepsDone: steps.filter((s) => s.status === 'done').length,
          stepsSkipped: steps.filter((s) => s.status === 'skipped').length,
          stepsReverted: 0
        }, ...launchpadData.history].slice(0, 12);
        savePreviewLaunchpad();
        emit(null);
        return { success: true, sessionId, state: getLaunchpadPublicState() };
      } finally {
        launchpadRunning = false;
      }
    },
    revertLaunchpadStep: async (stepId) => {
      const sess = launchpadData.activeSession;
      if (!sess) return { success: false, error: 'No active session.', state: getLaunchpadPublicState() };
      const step = sess.steps.find((s) => s.id === stepId);
      if (!step || !step.reversible || step.status !== 'done' || step.reverted) {
        return { success: false, error: 'Step is not active or not reversible.', state: getLaunchpadPublicState() };
      }
      if (stepId === 'gaming_ultra') {
        gamingStatus = buildGamingUltraSnapshot(false);
        step.detail = 'Restored Balanced power profile.';
      } else if (stepId === 'focus_shield') {
        step.detail = 'Background Focus Shield disengaged — normal maintenance schedule restored.';
      }
      step.reverted = true;
      step.revertedAt = new Date().toISOString();
      step.status = 'reverted';
      step.savedLabel = 'Restored';
      const remaining = sess.steps.filter((s) => s.reversible && s.status === 'done' && !s.reverted).length;
      if (remaining === 0) sess.status = 'restored';
      savePreviewLaunchpad();
      launchpadEmitter.emit({
        phase: sess.status,
        sessionId: sess.sessionId,
        activeStepId: null,
        readinessPercent: sess.readinessPercent,
        activeSession: getLaunchpadPublicState().activeSession
      });
      return { success: true, revertedStepId: stepId, state: getLaunchpadPublicState() };
    },
    revertLaunchpadAll: async (reason = 'manual-restore') => {
      const sess = launchpadData.activeSession;
      if (!sess) return { success: true, revertedCount: 0, state: getLaunchpadPublicState() };
      let revertedCount = 0;
      for (const step of [...sess.steps].reverse()) {
        if (step.reversible && step.status === 'done' && !step.reverted) {
          if (step.id === 'gaming_ultra') {
            gamingStatus = buildGamingUltraSnapshot(false);
            step.detail = 'Restored Balanced power profile.';
          } else if (step.id === 'focus_shield') {
            step.detail = 'Background Focus Shield disengaged — normal maintenance schedule restored.';
          }
          step.reverted = true;
          step.revertedAt = new Date().toISOString();
          step.status = 'reverted';
          step.savedLabel = 'Restored';
          revertedCount += 1;
        }
      }
      sess.status = 'restored';
      sess.restoredAt = new Date().toISOString();
      sess.restoreReason = reason;
      launchpadData.history = launchpadData.history.map((h) => (
        h.sessionId === sess.sessionId
          ? { ...h, status: 'restored', stepsReverted: sess.steps.filter((s) => s.reverted).length }
          : h
      ));
      savePreviewLaunchpad();
      launchpadEmitter.emit({
        phase: 'restored',
        sessionId: sess.sessionId,
        activeStepId: null,
        readinessPercent: 0,
        activeSession: getLaunchpadPublicState().activeSession
      });
      return { success: true, revertedCount, state: getLaunchpadPublicState() };
    },
    onLaunchpadProgress: (cb) => launchpadEmitter.on(cb),

    // Smart Automation Rules Builder (IF -> THEN)
    getAutomationState: async () => getAutomationPublicState(),
    configureAutomation: async (patch = {}) => {
      if (typeof patch.paused === 'boolean') autoData.paused = patch.paused;
      savePreviewAutomation();
      const st = getAutomationPublicState();
      automationEmitter.emit(st);
      return { success: true, state: st };
    },
    saveAutomationRule: async (raw) => {
      if (!raw || typeof raw !== 'object' || !Array.isArray(raw.actions) || raw.actions.length === 0) {
        return { success: false, error: 'Select at least one THEN action.', state: getAutomationPublicState() };
      }
      const nowIso = new Date().toISOString();
      const existing = raw.id ? autoData.rules.find((r) => r.id === raw.id) : null;
      const next = {
        id: existing?.id || raw.id || `rule-${Math.random().toString(16).slice(2, 10)}`,
        name: String(raw.name || 'Untitled Rule').trim().slice(0, 80),
        description: String(raw.description || '').trim().slice(0, 180),
        enabled: raw.enabled !== undefined ? Boolean(raw.enabled) : true,
        trigger: { ...raw.trigger },
        actions: raw.actions.map((a) => ({ ...a })),
        cooldownMinutes: Number.isFinite(Number(raw.cooldownMinutes)) ? Math.max(0, Math.min(240, Math.round(Number(raw.cooldownMinutes)))) : 10,
        lastRunAt: existing?.lastRunAt || null,
        runCount: existing?.runCount || 0,
        createdAt: existing?.createdAt || nowIso,
        updatedAt: nowIso
      };
      autoData.rules = existing
        ? autoData.rules.map((r) => (r.id === existing.id ? next : r))
        : [next, ...autoData.rules];
      savePreviewAutomation();
      const st = getAutomationPublicState();
      automationEmitter.emit(st);
      return { success: true, rule: next, state: st };
    },
    deleteAutomationRule: async (ruleId) => {
      autoData.rules = autoData.rules.filter((r) => r.id !== ruleId);
      savePreviewAutomation();
      const st = getAutomationPublicState();
      automationEmitter.emit(st);
      return { success: true, deletedId: ruleId, state: st };
    },
    dryRunAutomationRule: async (ruleOrId, ctx = {}) => {
      const target = typeof ruleOrId === 'string'
        ? autoData.rules.find((r) => r.id === ruleOrId)
        : ruleOrId;
      if (!target) return { success: false, error: 'Rule not found.' };
      const gameActive = Boolean(ctx?.gameActive) || target.trigger?.type === 'game_launch';
      const steps = (target.actions || []).map((a) => {
        const meta = AUTO_ACTION_MAP.get(a.type) || { label: a.type, reversible: false, gameGuarded: false };
        const guarded = Boolean(meta.gameGuarded && gameActive);
        return {
          type: a.type,
          label: a.type === 'switch_dns' ? `${meta.label} (${String(a.preset || 'cloudflare').toUpperCase()})` : meta.label,
          verdict: guarded ? 'skipped_guarded' : 'will_run',
          reversible: Boolean(meta.reversible && !guarded),
          reason: guarded
            ? 'Anti-cheat safe: RAM/browser trim is automatically skipped while a game is active.'
            : meta.reversible
              ? 'Captures previous value first so this change can be undone in 1 click.'
              : 'Safe non-destructive user-mode operation.'
        };
      });
      return {
        success: true,
        preview: {
          ruleId: target.id || 'draft',
          ruleName: target.name || 'Draft Rule',
          trigger: target.trigger,
          gameActive,
          willRunCount: steps.filter((s) => s.verdict === 'will_run').length,
          guardedSkipCount: steps.filter((s) => s.verdict === 'skipped_guarded').length,
          reversibleCount: steps.filter((s) => s.reversible).length,
          steps
        }
      };
    },
    runAutomationRule: async (ruleId, ctx = {}) => {
      const rule = autoData.rules.find((r) => r.id === ruleId);
      if (!rule) return { success: false, error: 'Rule not found.', state: getAutomationPublicState() };
      const gameActive = Boolean(ctx?.gameActive) || rule.trigger?.type === 'game_launch';
      const steps = [];
      let anyRev = false;
      for (const act of rule.actions || []) {
        const meta = AUTO_ACTION_MAP.get(act.type) || { label: act.type, reversible: false, gameGuarded: false };
        if (meta.gameGuarded && gameActive) {
          steps.push({ type: act.type, label: meta.label, status: 'skipped', summary: 'Skipped automatically while a game is active (anti-cheat safe).', reversible: false, undone: false });
          continue;
        }
        if (act.type === 'engage_gaming_ultra') {
          gamingStatus = buildGamingUltraSnapshot(true);
          anyRev = true;
          steps.push({ type: act.type, label: meta.label, status: 'done', summary: 'Balanced → Gaming Ultra', reversible: true, undone: false, previousSnapshot: { gamingUltraActive: false, powerScheme: 'Balanced' } });
        } else if (act.type === 'restore_defaults') {
          gamingStatus = buildGamingUltraSnapshot(false);
          steps.push({ type: act.type, label: meta.label, status: 'done', summary: 'Restored Balanced power defaults.', reversible: false, undone: false });
        } else if (act.type === 'trim_idle_ram') {
          steps.push({ type: act.type, label: meta.label, status: 'done', summary: 'Reclaimed 1420 MB idle working set.', reversible: false, undone: false });
        } else if (act.type === 'trim_browsers') {
          steps.push({ type: act.type, label: meta.label, status: 'done', summary: 'Trimmed 1125 MB across background browsers.', reversible: false, undone: false });
        } else if (act.type === 'switch_dns') {
          const preset = String(act.preset || 'cloudflare').toUpperCase();
          anyRev = true;
          steps.push({ type: act.type, label: `${meta.label} (${preset})`, status: 'done', summary: `System DHCP → ${preset}`, reversible: true, undone: false, previousSnapshot: { presetId: 'dhcp', presetName: 'System DHCP' } });
        } else if (act.type === 'dns_latency_check') {
          steps.push({ type: act.type, label: meta.label, status: 'done', summary: 'Cloudflare responded (19 ms).', reversible: false, undone: false });
        } else if (act.type === 'quick_clean_temp') {
          steps.push({ type: act.type, label: meta.label, status: 'done', summary: 'Swept 342 MB stale temp files.', reversible: false, undone: false });
        }
      }
      const logEntry = {
        id: `log-${Math.random().toString(16).slice(2, 10)}`,
        ruleId: rule.id,
        ruleName: rule.name,
        triggerSource: gameActive ? 'game_launch' : 'manual',
        gameActive,
        timestamp: new Date().toISOString(),
        steps,
        reversible: anyRev,
        undone: false,
        undoneAt: null
      };
      autoData.rules = autoData.rules.map((r) => (r.id === rule.id ? { ...r, lastRunAt: logEntry.timestamp, runCount: (r.runCount || 0) + 1 } : r));
      autoData.executionLog = [logEntry, ...autoData.executionLog].slice(0, 60);
      savePreviewAutomation();
      const st = getAutomationPublicState();
      automationEmitter.emit(st);
      return { success: true, logEntry, state: st };
    },
    undoAutomationExecution: async (logId) => {
      const entry = autoData.executionLog.find((e) => e.id === logId);
      if (!entry || !entry.reversible || entry.undone) {
        return { success: false, error: 'Nothing reversible to undo.', state: getAutomationPublicState() };
      }
      let revertedCount = 0;
      for (const s of [...entry.steps].reverse()) {
        if (!s.reversible || s.undone) continue;
        if (s.type === 'engage_gaming_ultra') {
          gamingStatus = buildGamingUltraSnapshot(false);
          s.summary = 'Restored Balanced.';
        } else if (s.type === 'switch_dns') {
          s.summary = 'Restored System DHCP.';
        }
        s.undone = true;
        s.status = 'reverted';
        revertedCount += 1;
      }
      entry.undone = true;
      entry.undoneAt = new Date().toISOString();
      savePreviewAutomation();
      const st = getAutomationPublicState();
      automationEmitter.emit(st);
      return { success: true, revertedCount, state: st };
    },
    clearAutomationLog: async () => {
      autoData.executionLog = [];
      savePreviewAutomation();
      const st = getAutomationPublicState();
      automationEmitter.emit(st);
      return { success: true, state: st };
    },
    onAutomationUpdated: (cb) => automationEmitter.on(cb),

    // Floating Action Progress Widget (no-op in browser preview)
    updateProgressWidget: async () => ({ visible: false }),
    restoreProgressWidget: async () => ({ restored: true }),
    hideProgressWidget: async () => ({ visible: false }),
    onProgressWidgetRestore: () => () => {}
  };
}

export function installWebElectronShim(targetWindow = typeof window !== 'undefined' ? window : null) {
  if (!targetWindow || targetWindow.electronAPI) {
    return false;
  }
  targetWindow.electronAPI = createWebElectronAPI();
  return true;
}
