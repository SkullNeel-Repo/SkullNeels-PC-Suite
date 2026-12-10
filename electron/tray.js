const electronMod = require('electron');
const electronApi = (electronMod && typeof electronMod === 'object') ? electronMod : {};
const { app, Tray, Menu, nativeImage, Notification } = electronApi;
const path = require('path');
const fs = require('fs');
const os = require('os');

const systemInfo = require('./engines/system-info');
const optimizer = require('./engines/optimizer');
const cleaner = require('./engines/cleaner');
const network = require('./engines/network');
const dns = require('./engines/dns');
const bandwidth = require('./engines/bandwidth');
const scheduler = require('./engines/scheduler');
const {
  VALID_HUD_CORNERS,
  DEFAULT_HUD_OPACITY,
  DEFAULT_HUD_TOGGLE_HOTKEY,
  DEFAULT_STATS_HUD_METRICS,
  DEFAULT_NET_HUD_METRICS,
  normalizeHudCorner,
  normalizeHudFontSize,
  normalizeHudOpacity,
  normalizeStatsHudMetrics,
  normalizeNetHudMetrics,
  hasAnyHudMetricEnabled,
  validateHudHotkey,
  normalizeHudHotkey,
  buildDisplayMeta,
  createHudWindowController,
  resolveAppIconPaths,
  getAppNativeIcon
} = require('./hud-layout');
const telemetryService = require('./engines/telemetry-service');

let cachedSettings = null;
let cachedSettingsFile = '';
let startupSyncPromise = null;
let hasShownHideTip = false;

const VALID_VISUAL_MODES = ['full_3d', 'lite', 'reduced_motion'];

function normalizeVisualMode(mode, fallback = 'full_3d') {
  if (typeof mode === 'string') {
    const clean = mode.trim().toLowerCase();
    if (VALID_VISUAL_MODES.includes(clean)) return clean;
  }
  return VALID_VISUAL_MODES.includes(fallback) ? fallback : 'full_3d';
}

const DEFAULT_SETTINGS = {
  closeToTray: true,
  runAtStartup: false,
  startMinimized: false,
  showTraySpeedWidget: true,
  showStatsOverlay: false,
  hudFontSize: 'medium',
  statsHudCorner: 'top-right',
  netHudCorner: 'bottom-left',
  hudOpacity: DEFAULT_HUD_OPACITY,
  hudToggleHotkey: DEFAULT_HUD_TOGGLE_HOTKEY,
  statsHudMetrics: { ...DEFAULT_STATS_HUD_METRICS },
  netHudMetrics: { ...DEFAULT_NET_HUD_METRICS },
  enablePerAppBandwidth: false,
  theme: 'forged-carbon',
  visualMode: 'full_3d',
  hibernateWindowInTray: false,
  autoCheckUpdatesWeekly: true,
  lastUpdateCheckAt: '',
  lastNotifiedVersion: '',
  lastSeenAppVersion: '',
  pendingPostUpdateVersion: '',
  lastNotifiedMaintenanceRunAt: ''
};

const CORNER_LABELS = {
  'top-left': 'Top-Left',
  'top-right': 'Top-Right',
  'bottom-left': 'Bottom-Left',
  'bottom-right': 'Bottom-Right'
};

const STATS_METRIC_LABELS = [
  ['fps', 'FPS'],
  ['fps1Low', '1% Low FPS'],
  ['fps01Low', '0.1% Low FPS'],
  ['frameTimeMs', 'Frame Time (ms)'],
  ['cpuUsage', 'CPU Usage (%)'],
  ['cpuTemp', 'CPU Temp (°C)'],
  ['gpuUsage', 'GPU Usage (%)'],
  ['gpuTemp', 'GPU Temp (°C)']
];

const NET_METRIC_LABELS = [
  ['download', 'Download Speed (↓)'],
  ['upload', 'Upload Speed (↑)'],
  ['sessionTotal', 'Session Total']
];

function getSettingsPath(options = {}) {
  if (options && typeof options.settingsPath === 'string' && options.settingsPath) {
    return options.settingsPath;
  }
  if (app && typeof app.getPath === 'function') {
    return path.join(app.getPath('userData'), 'tray_settings.json');
  }
  return path.join(process.env.LOCALAPPDATA || process.env.APPDATA || os.tmpdir(), 'PCCleanerSuite', 'tray_settings.json');
}

function buildStartupTarget(startMinimized) {
  const appRoot = path.resolve(__dirname, '..');
  if (app && app.isPackaged) {
    return {
      executablePath: process.execPath,
      argumentsStr: startMinimized ? '--tray' : '',
      workingDir: path.dirname(process.execPath),
      isPackaged: true
    };
  }
  return {
    executablePath: process.execPath,
    argumentsStr: startMinimized ? `"${appRoot}" --tray` : `"${appRoot}"`,
    workingDir: appRoot,
    isPackaged: false
  };
}

async function syncWindowsLogonStartup(settings) {
  const s = settings || loadSettings();
  const target = buildStartupTarget(Boolean(s.startMinimized));
  const task = (async () => {
    try {
      if (app && typeof app.setLoginItemSettings === 'function') {
        app.setLoginItemSettings({ openAtLogin: false, path: process.execPath });
      }
    } catch {}
    try {
      return await scheduler.syncAppAutostartTask({
        enabled: Boolean(s.runAtStartup),
        ...target
      });
    } catch (e) {
      return { success: false, enabled: Boolean(s.runAtStartup), error: e?.message || 'Failed to sync startup task.' };
    }
  })();
  startupSyncPromise = task;
  try {
    return await task;
  } finally {
    if (startupSyncPromise === task) startupSyncPromise = null;
  }
}

function hasSettingsFile(options = {}) {
  try {
    return fs.existsSync(getSettingsPath(options));
  } catch {
    return false;
  }
}

function normalizeSettingsObject(raw = {}) {
  const src = (raw && typeof raw === 'object' && !Array.isArray(raw)) ? raw : {};
  const merged = { ...DEFAULT_SETTINGS, ...src };
  return {
    closeToTray: typeof merged.closeToTray === 'boolean' ? merged.closeToTray : DEFAULT_SETTINGS.closeToTray,
    runAtStartup: typeof merged.runAtStartup === 'boolean' ? merged.runAtStartup : DEFAULT_SETTINGS.runAtStartup,
    startMinimized: typeof merged.startMinimized === 'boolean' ? merged.startMinimized : DEFAULT_SETTINGS.startMinimized,
    showTraySpeedWidget: typeof merged.showTraySpeedWidget === 'boolean' ? merged.showTraySpeedWidget : DEFAULT_SETTINGS.showTraySpeedWidget,
    showStatsOverlay: typeof merged.showStatsOverlay === 'boolean' ? merged.showStatsOverlay : DEFAULT_SETTINGS.showStatsOverlay,
    hudFontSize: normalizeHudFontSize(merged.hudFontSize, DEFAULT_SETTINGS.hudFontSize),
    statsHudCorner: normalizeHudCorner(merged.statsHudCorner, DEFAULT_SETTINGS.statsHudCorner),
    netHudCorner: normalizeHudCorner(merged.netHudCorner, DEFAULT_SETTINGS.netHudCorner),
    hudOpacity: normalizeHudOpacity(merged.hudOpacity, DEFAULT_SETTINGS.hudOpacity),
    hudToggleHotkey: normalizeHudHotkey(merged.hudToggleHotkey, DEFAULT_SETTINGS.hudToggleHotkey),
    statsHudMetrics: normalizeStatsHudMetrics(merged.statsHudMetrics),
    netHudMetrics: normalizeNetHudMetrics(merged.netHudMetrics),
    enablePerAppBandwidth: typeof merged.enablePerAppBandwidth === 'boolean' ? merged.enablePerAppBandwidth : DEFAULT_SETTINGS.enablePerAppBandwidth,
    theme: (typeof merged.theme === 'string' && merged.theme.trim()) ? merged.theme.trim() : DEFAULT_SETTINGS.theme,
    visualMode: normalizeVisualMode(merged.visualMode, DEFAULT_SETTINGS.visualMode),
    hibernateWindowInTray: typeof merged.hibernateWindowInTray === 'boolean' ? merged.hibernateWindowInTray : DEFAULT_SETTINGS.hibernateWindowInTray,
    autoCheckUpdatesWeekly: typeof merged.autoCheckUpdatesWeekly === 'boolean' ? merged.autoCheckUpdatesWeekly : DEFAULT_SETTINGS.autoCheckUpdatesWeekly,
    lastUpdateCheckAt: typeof merged.lastUpdateCheckAt === 'string' ? merged.lastUpdateCheckAt.trim().slice(0, 64) : '',
    lastNotifiedVersion: typeof merged.lastNotifiedVersion === 'string' ? merged.lastNotifiedVersion.trim().slice(0, 32) : '',
    lastSeenAppVersion: typeof merged.lastSeenAppVersion === 'string' ? merged.lastSeenAppVersion.trim().slice(0, 32) : '',
    pendingPostUpdateVersion: typeof merged.pendingPostUpdateVersion === 'string' ? merged.pendingPostUpdateVersion.trim().slice(0, 32) : '',
    lastNotifiedMaintenanceRunAt: typeof merged.lastNotifiedMaintenanceRunAt === 'string' ? merged.lastNotifiedMaintenanceRunAt.trim().slice(0, 64) : ''
  };
}

function cloneSettings(s) {
  return {
    ...s,
    statsHudMetrics: { ...s.statsHudMetrics },
    netHudMetrics: { ...s.netHudMetrics }
  };
}

function loadSettings(forceReload = false, options = {}) {
  const file = getSettingsPath(options);
  if (cachedSettings && !forceReload && cachedSettingsFile === file) {
    return cloneSettings(cachedSettings);
  }

  let parsed = {};
  try {
    if (fs.existsSync(file)) {
      const raw = JSON.parse(fs.readFileSync(file, 'utf8'));
      if (raw && typeof raw === 'object' && !Array.isArray(raw)) {
        parsed = raw;
      }
    }
  } catch {}

  const normalized = normalizeSettingsObject(parsed);
  cachedSettings = normalized;
  cachedSettingsFile = file;
  return cloneSettings(normalized);
}

function saveSettings(partial = {}, options = {}) {
  if (!partial || typeof partial !== 'object' || Array.isArray(partial)) {
    partial = {};
  }
  const file = getSettingsPath(options);
  const current = loadSettings(cachedSettingsFile !== file, options);

  const mergedStatsMetrics = (partial.statsHudMetrics && typeof partial.statsHudMetrics === 'object' && !Array.isArray(partial.statsHudMetrics))
    ? normalizeStatsHudMetrics({ ...current.statsHudMetrics, ...partial.statsHudMetrics })
    : current.statsHudMetrics;

  const mergedNetMetrics = (partial.netHudMetrics && typeof partial.netHudMetrics === 'object' && !Array.isArray(partial.netHudMetrics))
    ? normalizeNetHudMetrics({ ...current.netHudMetrics, ...partial.netHudMetrics })
    : current.netHudMetrics;

  let nextHotkey = current.hudToggleHotkey;
  if (partial.hudToggleHotkey !== undefined) {
    const hv = validateHudHotkey(partial.hudToggleHotkey);
    if (hv.valid) nextHotkey = hv.hotkey;
  }

  const next = {
    closeToTray: typeof partial.closeToTray === 'boolean' ? partial.closeToTray : current.closeToTray,
    runAtStartup: typeof partial.runAtStartup === 'boolean' ? partial.runAtStartup : current.runAtStartup,
    startMinimized: typeof partial.startMinimized === 'boolean' ? partial.startMinimized : current.startMinimized,
    showTraySpeedWidget: typeof partial.showTraySpeedWidget === 'boolean' ? partial.showTraySpeedWidget : current.showTraySpeedWidget,
    showStatsOverlay: typeof partial.showStatsOverlay === 'boolean' ? partial.showStatsOverlay : current.showStatsOverlay,
    hudFontSize: normalizeHudFontSize(partial.hudFontSize, current.hudFontSize),
    statsHudCorner: normalizeHudCorner(partial.statsHudCorner, current.statsHudCorner),
    netHudCorner: normalizeHudCorner(partial.netHudCorner, current.netHudCorner),
    hudOpacity: partial.hudOpacity !== undefined ? normalizeHudOpacity(partial.hudOpacity, current.hudOpacity) : current.hudOpacity,
    hudToggleHotkey: nextHotkey,
    statsHudMetrics: mergedStatsMetrics,
    netHudMetrics: mergedNetMetrics,
    enablePerAppBandwidth: typeof partial.enablePerAppBandwidth === 'boolean' ? partial.enablePerAppBandwidth : current.enablePerAppBandwidth,
    theme: (typeof partial.theme === 'string' && partial.theme.trim()) ? partial.theme.trim() : current.theme,
    visualMode: partial.visualMode !== undefined ? normalizeVisualMode(partial.visualMode, current.visualMode) : current.visualMode,
    hibernateWindowInTray: typeof partial.hibernateWindowInTray === 'boolean' ? partial.hibernateWindowInTray : current.hibernateWindowInTray,
    autoCheckUpdatesWeekly: typeof partial.autoCheckUpdatesWeekly === 'boolean' ? partial.autoCheckUpdatesWeekly : current.autoCheckUpdatesWeekly,
    lastUpdateCheckAt: typeof partial.lastUpdateCheckAt === 'string' ? partial.lastUpdateCheckAt.trim().slice(0, 64) : current.lastUpdateCheckAt,
    lastNotifiedVersion: typeof partial.lastNotifiedVersion === 'string' ? partial.lastNotifiedVersion.trim().slice(0, 32) : current.lastNotifiedVersion,
    lastSeenAppVersion: typeof partial.lastSeenAppVersion === 'string' ? partial.lastSeenAppVersion.trim().slice(0, 32) : current.lastSeenAppVersion,
    pendingPostUpdateVersion: typeof partial.pendingPostUpdateVersion === 'string' ? partial.pendingPostUpdateVersion.trim().slice(0, 32) : current.pendingPostUpdateVersion,
    lastNotifiedMaintenanceRunAt: typeof partial.lastNotifiedMaintenanceRunAt === 'string' ? partial.lastNotifiedMaintenanceRunAt.trim().slice(0, 64) : current.lastNotifiedMaintenanceRunAt
  };

  cachedSettings = next;
  cachedSettingsFile = file;

  try {
    const dir = path.dirname(file);
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
    const payload = JSON.stringify(next, null, 2);
    const tmpFile = `${file}.tmp`;
    try {
      fs.writeFileSync(tmpFile, payload, 'utf8');
      fs.renameSync(tmpFile, file);
    } catch {
      fs.writeFileSync(file, payload, 'utf8');
      try { if (fs.existsSync(tmpFile)) fs.unlinkSync(tmpFile); } catch {}
    }
  } catch {}

  if (!partial._skipStartupSync && (typeof partial.runAtStartup === 'boolean' || typeof partial.startMinimized === 'boolean')) {
    syncWindowsLogonStartup(next).catch(() => {});
  }

  return cloneSettings(next);
}

function resolveTrayIconPath() {
  return resolveAppIconPaths().best || '';
}

function getLiveAppVersion() {
  try {
    if (app && typeof app.getVersion === 'function') {
      const v = String(app.getVersion() || '').trim().replace(/^v/i, '');
      if (v) return v;
    }
  } catch {}
  try {
    const pkg = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'package.json'), 'utf8'));
    if (pkg && typeof pkg.version === 'string' && pkg.version.trim()) {
      return pkg.version.trim().replace(/^v/i, '');
    }
  } catch {}
  return '0.0.0';
}

function createNetHudController(deps = {}) {
  const telSvc = deps.telemetryService || telemetryService;
  let activeTheme = 'forged-carbon';
  let activeFontSize = 'medium';
  let activeCorner = 'bottom-left';
  let activeOpacity = DEFAULT_HUD_OPACITY;
  let activeMetrics = { ...DEFAULT_NET_HUD_METRICS };
  let widgetEnabled = true;
  let latestTraffic = {
    downValue: '0',
    downUnit: 'B/s',
    upValue: '0',
    upUnit: 'B/s',
    sessionTotalText: '0 B'
  };
  let lastSentTheme = null;
  let lastSentFont = null;
  let lastSentCorner = null;
  let lastSentOpacity = null;
  let lastSentMetricsSig = '';
  let lastNetHudSig = '';
  let lastNetBumpAt = 0;

  const resetSentTracking = () => {
    lastSentTheme = null;
    lastSentFont = null;
    lastSentCorner = null;
    lastSentOpacity = null;
    lastSentMetricsSig = '';
    lastNetHudSig = '';
  };

  const shouldBeVisible = () => Boolean(widgetEnabled && hasAnyHudMetricEnabled(activeMetrics));

  const buildPayload = ({ remeasure = true, display = null } = {}) => ({
    ...(remeasure ? { remeasure: true } : {}),
    themeId: activeTheme || 'forged-carbon',
    fontSize: activeFontSize || 'medium',
    corner: activeCorner || 'bottom-left',
    opacity: normalizeHudOpacity(activeOpacity, DEFAULT_HUD_OPACITY),
    metrics: { ...activeMetrics },
    ...(display ? { displayMeta: buildDisplayMeta(display) } : {}),
    dl: String(latestTraffic.downValue ?? '0'),
    dlUnit: String(latestTraffic.downUnit || 'B/s'),
    ul: String(latestTraffic.upValue ?? '0'),
    ulUnit: String(latestTraffic.upUnit || 'B/s'),
    total: String(latestTraffic.sessionTotalText || '0 B')
  });

  let hudWinCtrl = null;

  const pushTraffic = (forceMeta = false, { remeasure = false } = {}) => {
    if (!shouldBeVisible()) {
      hudWinCtrl.hide();
      return;
    }
    if (!hudWinCtrl.isDomReady()) return;

    const becameVisible = hudWinCtrl.showInactiveAndTrack();
    const dl = String(latestTraffic.downValue ?? '0');
    const dlUnit = String(latestTraffic.downUnit || 'B/s');
    const ul = String(latestTraffic.upValue ?? '0');
    const ulUnit = String(latestTraffic.upUnit || 'B/s');
    const total = String(latestTraffic.sessionTotalText || '0 B');
    const resolvedTheme = activeTheme || 'forged-carbon';
    const resolvedFont = activeFontSize || 'medium';
    const resolvedCorner = activeCorner || 'bottom-left';
    const resolvedOpacity = normalizeHudOpacity(activeOpacity, DEFAULT_HUD_OPACITY);
    const resolvedMetrics = normalizeNetHudMetrics(activeMetrics);
    const metricsSig = JSON.stringify(resolvedMetrics);
    const mKey = `${resolvedMetrics.download ? 1 : 0}${resolvedMetrics.upload ? 1 : 0}${resolvedMetrics.sessionTotal ? 1 : 0}`;
    const sig = `${resolvedTheme}|${resolvedFont}|${resolvedCorner}|${resolvedOpacity}|${mKey}|${dl}|${dlUnit}|${ul}|${ulUnit}|${total}`;

    if (!forceMeta && !remeasure && !becameVisible && sig === lastNetHudSig) {
      return;
    }
    lastNetHudSig = sig;

    const payload = { dl, dlUnit, ul, ulUnit, total, ...(remeasure ? { remeasure: true } : {}) };
    if (forceMeta || becameVisible || resolvedTheme !== lastSentTheme) {
      payload.themeId = resolvedTheme;
      lastSentTheme = resolvedTheme;
    }
    if (forceMeta || becameVisible || resolvedFont !== lastSentFont) {
      payload.fontSize = resolvedFont;
      lastSentFont = resolvedFont;
    }
    if (forceMeta || becameVisible || resolvedCorner !== lastSentCorner) {
      payload.corner = resolvedCorner;
      lastSentCorner = resolvedCorner;
    }
    if (forceMeta || becameVisible || resolvedOpacity !== lastSentOpacity) {
      payload.opacity = resolvedOpacity;
      lastSentOpacity = resolvedOpacity;
    }
    if (forceMeta || becameVisible || metricsSig !== lastSentMetricsSig) {
      payload.metrics = { ...resolvedMetrics };
      lastSentMetricsSig = metricsSig;
    }

    if (hudWinCtrl.sendPayload(payload)) {
      const now = Date.now();
      if (hudWinCtrl.isVisible() && (becameVisible || forceMeta || (now - lastNetBumpAt) >= 5000)) {
        hudWinCtrl.bumpTopmostIfVisible();
        lastNetBumpAt = now;
      }
    }
  };

  hudWinCtrl = createHudWindowController({
    hudKey: 'net',
    channel: 'hud:netPayload',
    htmlPath: path.join(__dirname, 'tray-widget.html'),
    defaultCorner: 'bottom-left',
    defaultSize: { width: 240, height: 34 },
    getCorner: () => activeCorner,
    getOpacity: () => activeOpacity,
    getMargins: () => ({ marginX: 10, marginY: 4 }),
    shouldBeVisible,
    onDomReady: () => pushTraffic(true, { remeasure: true }),
    onVisible: () => pushTraffic(true, { remeasure: true }),
    onResetState: resetSentTracking,
    onHudHwndChange: (key, hwnd) => telSvc.setHudHwnd(key, hwnd),
    getDisplayPayload: ({ remeasure, display }) => buildPayload({ remeasure, display }),
    deps
  });

  return {
    applySettings: (s) => {
      if (!s) return;
      if (s.theme) activeTheme = s.theme;
      if (s.hudFontSize) activeFontSize = normalizeHudFontSize(s.hudFontSize, 'medium');
      if (s.netHudCorner) activeCorner = normalizeHudCorner(s.netHudCorner, 'bottom-left');
      if (s.hudOpacity !== undefined) activeOpacity = normalizeHudOpacity(s.hudOpacity, DEFAULT_HUD_OPACITY);
      if (s.netHudMetrics) activeMetrics = normalizeNetHudMetrics(s.netHudMetrics);
      widgetEnabled = Boolean(s.showTraySpeedWidget);

      if (!shouldBeVisible()) {
        hudWinCtrl.hide();
        return;
      }
      if (!hudWinCtrl.getWindow()) {
        hudWinCtrl.createOrShow();
        return;
      }
      hudWinCtrl.reanchor({ remeasure: true });
      pushTraffic(true, { remeasure: true });
    },
    setTraffic: (bw) => {
      if (bw) latestTraffic = bw;
      pushTraffic();
    },
    updateTheme: (themeId) => {
      activeTheme = themeId || 'forged-carbon';
      pushTraffic();
    },
    updateFontSize: (fontSize) => {
      activeFontSize = normalizeHudFontSize(fontSize, 'medium');
      pushTraffic(false, { remeasure: true });
    },
    updateCorner: (corner) => {
      activeCorner = normalizeHudCorner(corner, 'bottom-left');
      if (hudWinCtrl.getWindow()) {
        hudWinCtrl.reanchor({ remeasure: true });
        pushTraffic(true, { remeasure: true });
      }
    },
    updateOpacity: (opacity) => {
      activeOpacity = normalizeHudOpacity(opacity, DEFAULT_HUD_OPACITY);
      pushTraffic();
    },
    updateMetrics: (metrics) => {
      activeMetrics = normalizeNetHudMetrics(metrics);
      if (!shouldBeVisible()) {
        hudWinCtrl.hide();
        return;
      }
      if (!hudWinCtrl.getWindow()) {
        hudWinCtrl.createOrShow();
        return;
      }
      pushTraffic(true, { remeasure: true });
    },
    bumpTopmost: () => hudWinCtrl.bumpTopmostIfVisible(),
    isVisible: () => hudWinCtrl.isVisible(),
    hide: () => hudWinCtrl.hide(),
    destroy: () => hudWinCtrl.destroy(),
    getWindow: () => hudWinCtrl.getWindow(),
    getCoordinator: () => hudWinCtrl.getCoordinator()
  };
}

function createTrayManager({
  getMainWindow,
  showMainWindow,
  onRequestQuit,
  onSyncBackgroundMonitors,
  onToggleStatsOverlay,
  onUpdateStatsOverlay,
  onUpdateHudHotkey,
  getAppVersion,
  hudCoordinator
} = {}) {
  let trayInstance = null;
  let trafficListener = null;
  let cachedGamingActive = false;
  let cachedIsAdmin = false;
  let cachedTraffic = bandwidth.getLatest();
  let checkedAdminOnce = false;
  let lastTrayTooltip = '';
  let lastStateRefreshAt = 0;

  const iconPath = resolveTrayIconPath();
  const iconImg = getAppNativeIcon() || (iconPath && nativeImage ? nativeImage.createFromPath(iconPath) : undefined);
  const netHud = createNetHudController({
    getIcon: () => iconImg,
    ...(hudCoordinator ? { hudCoordinator } : {})
  });

  if (Tray) {
    trayInstance = new Tray(iconImg || nativeImage.createEmpty());
    trayInstance.setToolTip("SkullNeel's PC Suite • Initializing Telemetry...");
  }

  const notifyUser = (title, body, onClick) => {
    // When running unpackaged (`electron .`), Windows Chromium NotificationPlatformBridge creates a fake `Electron.lnk`
    // in Start Menu; prefer the native tray balloon in dev so Start Menu stays clean while showing our exact title/icon.
    if (app && app.isPackaged) {
      try {
        if (Notification && Notification.isSupported()) {
          const n = new Notification({
            title,
            body,
            ...(iconPath ? { icon: iconPath } : {})
          });
          if (typeof onClick === 'function') {
            n.once('click', () => {
              try { onClick(); } catch {}
            });
          }
          n.show();
          return;
        }
      } catch {}
    }

    try {
      if (trayInstance && !trayInstance.isDestroyed()) {
        if (typeof onClick === 'function') {
          const clickHandler = () => {
            try { onClick(); } catch {}
          };
          const cleanupHandler = () => {
            try { trayInstance?.removeListener?.('balloon-click', clickHandler); } catch {}
          };
          trayInstance.once('balloon-click', clickHandler);
          trayInstance.once('balloon-closed', cleanupHandler);
        }
        trayInstance.displayBalloon({
          iconType: 'info',
          title,
          content: body
        });
        return;
      }
    } catch {}

    try {
      if (Notification && Notification.isSupported()) {
        const n = new Notification({
          title,
          body,
          ...(iconPath ? { icon: iconPath } : {})
        });
        if (typeof onClick === 'function') {
          n.once('click', () => {
            try { onClick(); } catch {}
          });
        }
        n.show();
      }
    } catch {}
  };

  const notifyHideToTrayFirstTime = () => {
    if (hasShownHideTip) return;
    hasShownHideTip = true;
    try {
      trayInstance?.displayBalloon({
        iconType: 'info',
        title: "SkullNeel's PC Suite is running in System Tray",
        content: 'Click the tray icon anytime to reopen, or right-click for quick RAM Trim, Clean, Gaming Mode, and DNS controls.'
      });
    } catch {}
  };

  const emitToRenderer = (channel, payload) => {
    try {
      const win = typeof getMainWindow === 'function' ? getMainWindow() : null;
      if (win && !win.isDestroyed()) {
        win.webContents.send(channel, payload);
      }
    } catch {}
  };

  const navigateAndShow = (tabId) => {
    showMainWindow?.();
    emitToRenderer('app:navigate', tabId);
  };

  const syncWidgetVisibility = () => {
    const settings = loadSettings();
    netHud.applySettings(settings);
    try { onSyncBackgroundMonitors?.(); } catch {}
  };

  const updateTrayTooltipOnly = () => {
    if (!trayInstance || trayInstance.isDestroyed()) return;
    const totalMem = os.totalmem();
    const usedMem = totalMem - os.freemem();
    const ramPct = Math.round((usedMem / totalMem) * 100);
    const dlText = cachedTraffic.downFormattedText || `${Number(cachedTraffic.downMBps || 0).toFixed(2)} MB/s`;
    const ulText = cachedTraffic.upFormattedText || `${Number(cachedTraffic.upMBps || 0).toFixed(2)} MB/s`;
    const sessText = cachedTraffic.sessionTotalText || '0 B';
    const nextTip = `SkullNeel • ↓ ${dlText} | ↑ ${ulText} (${sessText}) • RAM: ${ramPct}% • ${cachedIsAdmin ? 'Admin' : 'Std'}`;
    if (nextTip !== lastTrayTooltip) {
      lastTrayTooltip = nextTip;
      trayInstance.setToolTip(nextTip);
    }
  };

  const refreshCachedStates = async (force = false) => {
    try {
      const now = Date.now();
      if (!force && lastStateRefreshAt > 0 && (now - lastStateRefreshAt) < 4000) return;
      lastStateRefreshAt = now;
      if (!checkedAdminOnce) {
        checkedAdminOnce = true;
        cachedIsAdmin = Boolean(await systemInfo.checkIsAdmin().catch(() => cachedIsAdmin));
      }
      const gStatus = await optimizer.getGamingUltraModeStatus().catch(() => ({ active: cachedGamingActive }));
      cachedGamingActive = Boolean(gStatus?.active);
    } catch {}
  };

  const applySettingUpdate = (partial) => {
    const updated = saveSettings(partial);
    netHud.applySettings(updated);
    onUpdateStatsOverlay?.(updated);
    if (partial.hudToggleHotkey !== undefined) {
      onUpdateHudHotkey?.(updated.hudToggleHotkey);
    }
    try { onSyncBackgroundMonitors?.(); } catch {}
    emitToRenderer('app:traySettingsChanged', updated);
    rebuildTrayMenu();
    return updated;
  };

  const rebuildTrayMenu = () => {
    if (!trayInstance || trayInstance.isDestroyed() || !Menu) return;

    const settings = loadSettings();
    const totalMem = os.totalmem();
    const freeMem = os.freemem();
    const usedMem = totalMem - freeMem;
    const ramPct = Math.round((usedMem / totalMem) * 100);
    const usedGB = (usedMem / (1024 ** 3)).toFixed(1);
    const totalGB = (totalMem / (1024 ** 3)).toFixed(1);
    const dlText = cachedTraffic.downFormattedText || `${Number(cachedTraffic.downMBps || 0).toFixed(2)} MB/s`;
    const ulText = cachedTraffic.upFormattedText || `${Number(cachedTraffic.upMBps || 0).toFixed(2)} MB/s`;
    const sessText = cachedTraffic.sessionTotalText || '0 B';

    updateTrayTooltipOnly();

    const resolvedVer = String(
      (typeof getAppVersion === 'function' ? getAppVersion() : '') || getLiveAppVersion()
    ).trim().replace(/^v/i, '') || '0.0.0';

    const template = [
      {
        label: `SkullNeel's PC Suite • v${resolvedVer} (${cachedIsAdmin ? 'Admin' : 'Standard'})`,
        enabled: false
      },
      {
        label: `Live Traffic: ↓ ${dlText}  •  ↑ ${ulText}  (Session: ${sessText})`,
        enabled: false
      },
      {
        label: `RAM: ${ramPct}% (${usedGB} / ${totalGB} GB) • Gaming: ${cachedGamingActive ? 'ENGAGED' : 'Standby'}`,
        enabled: false
      },
      { type: 'separator' },
      {
        label: 'Open / Restore Cockpit',
        click: () => showMainWindow?.()
      },
      {
        label: 'Open Section',
        submenu: [
          { label: 'Cockpit Overview', click: () => navigateAndShow('overview') },
          { type: 'separator' },
          { label: 'System & Temp Clean', click: () => navigateAndShow('general') },
          { label: 'Windows OS Clean', click: () => navigateAndShow('system') },
          { label: 'Browser Cache Purge', click: () => navigateAndShow('browser') },
          { label: 'Storage Analyzer', click: () => navigateAndShow('largefiles') },
          { type: 'separator' },
          { label: 'PC Optimization', click: () => navigateAndShow('optimizer') },
          { label: 'Game & Debloater', click: () => navigateAndShow('debloaters') },
          { label: 'Apps & Scheduler', click: () => navigateAndShow('apps') },
          { type: 'separator' },
          { label: 'Network & Wi-Fi', click: () => navigateAndShow('sockets') },
          { label: 'Speedtest Bench', click: () => navigateAndShow('speedtest') },
          { label: 'DNS & DoH Shield', click: () => navigateAndShow('dns') },
          { label: 'Restore Points', click: () => navigateAndShow('checkpoints') }
        ]
      },
      { type: 'separator' },
      {
        label: 'Flush RAM Working Set Now',
        click: async () => {
          const res = await optimizer.flushRamWorkingSet();
          const msg = res?.freedBytes > 0
            ? `Reclaimed ${res.freedFormatted} RAM (${res.newFreeGB} GB free).`
            : `Working sets trimmed cleanly (${res?.newFreeGB || freeMem} GB free).`;
          notifyUser('RAM Working Set Trimmed', msg);
          emitToRenderer('app:trayActionResult', {
            title: 'Tray Action: Flush RAM Working Set',
            type: res?.success ? 'success' : 'error',
            message: msg
          });
          rebuildTrayMenu();
        }
      },
      {
        label: 'Quick Clean Temp & Cache',
        click: async () => {
          const res = await cleaner.quickCleanCache();
          const msg = res?.success
            ? `Freed ${res.freedFormatted || '0 B'} across ${res.totalFiles || 0} temp cache items.`
            : (res?.error || 'Quick clean finished with partial items locked.');
          notifyUser('Quick Temp Clean Completed', msg);
          emitToRenderer('app:trayActionResult', {
            title: 'Tray Action: Quick Clean Cache',
            type: res?.success ? 'success' : 'warning',
            message: msg
          });
        }
      },
      {
        label: 'Gaming Ultra Mode (0% Core Park)',
        type: 'checkbox',
        checked: cachedGamingActive,
        click: async () => {
          const target = !cachedGamingActive;
          const res = await optimizer.setGamingUltraMode(target);
          if (res?.success) {
            cachedGamingActive = target;
            const msg = target
              ? 'Ultimate Performance power plan, unthrottled gaming network & RAM trim activated.'
              : 'Restored Balanced power plan and standard background indexing.';
            notifyUser(`Gaming Ultra Mode ${target ? 'ENGAGED' : 'RESTORED'}`, msg);
            emitToRenderer('app:trayActionResult', {
              title: `Tray Action: Gaming Ultra ${target ? 'Enabled' : 'Disabled'}`,
              type: 'success',
              message: msg
            });
          } else {
            notifyUser('Gaming Ultra Mode Requires Admin', res?.error || 'Restart as Administrator to toggle Gaming Ultra Mode.');
          }
          rebuildTrayMenu();
        }
      },
      {
        label: 'Network & DNS Shield',
        submenu: [
          {
            label: 'Flush DNS Resolver Cache',
            click: async () => {
              const res = await network.flushDnsCache();
              const msg = res?.success ? 'Windows DNS resolver cache flushed cleanly.' : (res?.error || 'Flush failed.');
              notifyUser('DNS Cache Flushed', msg);
              emitToRenderer('app:trayActionResult', {
                title: 'Tray Action: Flush DNS Cache',
                type: res?.success ? 'success' : 'error',
                message: msg
              });
            }
          },
          {
            label: 'DNS Profile Quick-Switcher',
            submenu: [
              ...['cloudflare', 'quad9', 'google', 'adguard'].map((presetKey) => {
                const p = dns.PRESETS?.[presetKey];
                if (!p) return null;
                return {
                  label: p.name,
                  click: async () => {
                    const adapters = await network.getNetworkAdapters();
                    const target = adapters?.[0];
                    if (!target) {
                      notifyUser('DNS Switch Failed', 'No active network adapter detected.');
                      return;
                    }
                    const res = await dns.setDnsServers(target.Name, p.ipv4 || [], p.ipv6 || [], {
                      dohTemplate: p.doh || '',
                      userDataPath: app?.getPath?.('userData')
                    });
                    const msg = res?.success ? `Applied ${p.name} to ${target.Name}.` : (res?.error || 'Requires Administrator rights.');
                    notifyUser(res?.success ? `${p.name} Applied` : 'DNS Switch Failed', msg);
                    emitToRenderer('app:trayActionResult', {
                      title: `Tray DNS Switch: ${p.name}`,
                      type: res?.success ? 'success' : 'error',
                      message: msg
                    });
                  }
                };
              }).filter(Boolean),
              ...(dns.loadCustomProfiles(app?.getPath?.('userData')).length > 0 ? [{ type: 'separator' }] : []),
              ...dns.loadCustomProfiles(app?.getPath?.('userData')).slice(0, 8).map((cp) => ({
                label: `Custom: ${cp.name || cp.id}`,
                click: async () => {
                  const adapters = await network.getNetworkAdapters();
                  const target = adapters?.[0];
                  if (!target) {
                    notifyUser('DNS Switch Failed', 'No active network adapter detected.');
                    return;
                  }
                  const res = await dns.setDnsServers(target.Name, cp.ipv4 || [], cp.ipv6 || [], {
                    dohTemplate: cp.doh || cp.dohTemplate || '',
                    userDataPath: app?.getPath?.('userData')
                  });
                  if (res?.success && cp.linkIpUrl) {
                    dns.syncNextDnsLinkedIp(cp.linkIpUrl).catch(() => {});
                  }
                  const msg = res?.success ? `Applied ${cp.name} to ${target.Name}.` : (res?.error || 'Requires Administrator rights.');
                  notifyUser(res?.success ? `${cp.name} Applied` : 'DNS Switch Failed', msg);
                  emitToRenderer('app:trayActionResult', {
                    title: `Tray DNS Switch: ${cp.name}`,
                    type: res?.success ? 'success' : 'error',
                    message: msg
                  });
                }
              }))
            ]
          },
          {
            label: 'Sync NextDNS Linked IP Now',
            click: async () => {
              const profiles = dns.loadCustomProfiles(app?.getPath?.('userData'));
              const urls = profiles.map(p => String(p?.linkIpUrl || '').trim()).filter(Boolean);
              if (urls.length === 0) {
                notifyUser('NextDNS Sync', 'No custom DNS profile with a Linked-IP URL configured.');
                return;
              }
              let okCount = 0;
              for (const u of urls) {
                const r = await dns.syncNextDnsLinkedIp(u).catch(() => ({ success: false }));
                if (r?.success) okCount++;
              }
              const msg = `Synced ${okCount}/${urls.length} Linked-IP profile endpoint(s).`;
              notifyUser('NextDNS Linked IP', msg);
              emitToRenderer('app:trayActionResult', {
                title: 'Tray Action: Sync NextDNS Linked IP',
                type: okCount > 0 ? 'success' : 'error',
                message: msg
              });
            }
          },
          {
            label: 'Revert Active Adapter DNS to DHCP',
            click: async () => {
              const adapters = await network.getNetworkAdapters();
              const target = adapters?.[0];
              if (!target) {
                notifyUser('DNS Revert Failed', 'No active network adapter detected.');
                return;
              }
              const res = await dns.revertToDefaultDns(target.Name);
              const msg = res?.success ? `Reverted ${target.Name} back to automatic DHCP DNS.` : (res?.error || 'Requires Administrator rights.');
              notifyUser(res?.success ? 'DNS Reverted to DHCP' : 'DNS Revert Failed', msg);
              emitToRenderer('app:trayActionResult', {
                title: `Tray Action: Revert DNS (${target.Name})`,
                type: res?.success ? 'success' : 'error',
                message: msg
              });
            }
          }
        ]
      },
      { type: 'separator' },
      {
        label: 'HUD & Overlay Controls',
        submenu: [
          {
            label: `In-Game Stats HUD (${CORNER_LABELS[settings.statsHudCorner] || 'Top-Right'})`,
            type: 'checkbox',
            checked: settings.showStatsOverlay,
            click: (item) => {
              onToggleStatsOverlay?.(item.checked);
            }
          },
          {
            label: 'Stats HUD Metrics',
            submenu: STATS_METRIC_LABELS.map(([key, label]) => ({
              label,
              type: 'checkbox',
              checked: Boolean(settings.statsHudMetrics?.[key]),
              click: (item) => {
                applySettingUpdate({ statsHudMetrics: { [key]: item.checked } });
              }
            }))
          },
          {
            label: 'Stats HUD Corner',
            submenu: VALID_HUD_CORNERS.map((corner) => ({
              label: CORNER_LABELS[corner],
              type: 'radio',
              checked: settings.statsHudCorner === corner,
              click: () => {
                applySettingUpdate({ statsHudCorner: corner });
              }
            }))
          },
          { type: 'separator' },
          {
            label: `Live Internet Traffic HUD (${CORNER_LABELS[settings.netHudCorner] || 'Bottom-Left'})`,
            type: 'checkbox',
            checked: settings.showTraySpeedWidget,
            click: (item) => {
              applySettingUpdate({ showTraySpeedWidget: item.checked });
            }
          },
          {
            label: 'Net HUD Metrics',
            submenu: NET_METRIC_LABELS.map(([key, label]) => ({
              label,
              type: 'checkbox',
              checked: Boolean(settings.netHudMetrics?.[key]),
              click: (item) => {
                applySettingUpdate({ netHudMetrics: { [key]: item.checked } });
              }
            }))
          },
          {
            label: 'Net HUD Corner',
            submenu: VALID_HUD_CORNERS.map((corner) => ({
              label: CORNER_LABELS[corner],
              type: 'radio',
              checked: settings.netHudCorner === corner,
              click: () => {
                applySettingUpdate({ netHudCorner: corner });
              }
            }))
          },
          { type: 'separator' },
          {
            label: 'Overlay Font Size',
            submenu: [
              { id: 'medium', label: 'Medium' },
              { id: 'large', label: 'Large' },
              { id: 'xlarge', label: 'X-Large' }
            ].map((opt) => ({
              label: opt.label,
              type: 'radio',
              checked: normalizeHudFontSize(settings.hudFontSize, 'medium') === opt.id,
              click: () => {
                applySettingUpdate({ hudFontSize: opt.id });
              }
            }))
          },
          {
            label: 'HUD Opacity',
            submenu: [1.0, 0.85, 0.7, 0.55, 0.4].map((op) => ({
              label: `${Math.round(op * 100)}%`,
              type: 'radio',
              checked: Math.abs(normalizeHudOpacity(settings.hudOpacity, 1.0) - op) < 0.03,
              click: () => {
                applySettingUpdate({ hudOpacity: op });
              }
            }))
          },
          {
            label: 'Live Per-App Bandwidth (User-Mode ETW)',
            type: 'checkbox',
            checked: Boolean(settings.enablePerAppBandwidth),
            click: (item) => {
              applySettingUpdate({ enablePerAppBandwidth: item.checked });
            }
          }
        ]
      },
      {
        label: 'Tray & Startup Settings',
        submenu: [
          {
            label: 'Close [X] Minimizes to System Tray',
            type: 'checkbox',
            checked: settings.closeToTray,
            click: (item) => {
              const updated = saveSettings({ closeToTray: item.checked });
              emitToRenderer('app:traySettingsChanged', updated);
              rebuildTrayMenu();
            }
          },
          {
            label: 'Launch on Windows Startup',
            type: 'checkbox',
            checked: settings.runAtStartup,
            click: async (item) => {
              const updated = saveSettings({ runAtStartup: item.checked, _skipStartupSync: true });
              const syncRes = await syncWindowsLogonStartup(updated);
              if (syncRes && !syncRes.success) {
                notifyUser('Startup Registration Failed', syncRes.error || 'Requires Administrator rights.');
              } else {
                notifyUser(
                  item.checked ? 'Windows Startup Enabled' : 'Windows Startup Disabled',
                  item.checked
                    ? 'Registered Windows Task Scheduler logon trigger for reliable startup.'
                    : 'Removed Windows logon startup task.'
                );
              }
              emitToRenderer('app:traySettingsChanged', {
                ...updated,
                ...(syncRes && !syncRes.success ? { startupError: syncRes.error, startupRequiresAdmin: Boolean(syncRes.requiresAdmin) } : {})
              });
              rebuildTrayMenu();
            }
          },
          {
            label: 'Start Minimized in System Tray',
            type: 'checkbox',
            checked: settings.startMinimized,
            click: async (item) => {
              const updated = saveSettings({ startMinimized: item.checked, _skipStartupSync: true });
              if (updated.runAtStartup) {
                await syncWindowsLogonStartup(updated);
              }
              emitToRenderer('app:traySettingsChanged', updated);
              rebuildTrayMenu();
            }
          },
          {
            label: 'Hibernate Window After 60s in Tray',
            type: 'checkbox',
            checked: Boolean(settings.hibernateWindowInTray),
            click: (item) => {
              const updated = saveSettings({ hibernateWindowInTray: item.checked });
              emitToRenderer('app:traySettingsChanged', updated);
              onSyncBackgroundMonitors?.();
              rebuildTrayMenu();
            }
          }
        ]
      }
    ];

    if (!cachedIsAdmin) {
      template.push({
        label: 'Restart as Administrator',
        click: () => systemInfo.restartAsAdmin()
      });
    }

    template.push(
      { type: 'separator' },
      {
        label: "Quit SkullNeel's PC Suite",
        click: () => onRequestQuit?.()
      }
    );

    const contextMenu = Menu.buildFromTemplate(template);
    trayInstance.setContextMenu(contextMenu);
  };

  if (trayInstance) {
    // Left-click toggles/restores cockpit window immediately
    trayInstance.on('click', () => {
      const win = typeof getMainWindow === 'function' ? getMainWindow() : null;
      if (!win || win.isDestroyed()) {
        showMainWindow?.();
        return;
      }
      if (win.isVisible() && !win.isMinimized()) {
        win.focus();
      } else {
        showMainWindow?.();
      }
    });

    trayInstance.on('right-click', async () => {
      await refreshCachedStates();
      rebuildTrayMenu();
    });

    trayInstance.on('double-click', () => showMainWindow?.());
  }

  // Subscribe to real-time NIC bandwidth feed (paused automatically when tray HUD & main window are inactive)
  trafficListener = (bw) => {
    cachedTraffic = bw;
    updateTrayTooltipOnly();
    netHud.setTraffic(bw);
  };
  bandwidth.on('traffic', trafficListener);

  // Initial state check once on launch; updates on-demand and auto-migrates legacy HKCU\Run autostart if enabled
  refreshCachedStates().then(async () => {
    const s = loadSettings();
    if (s.runAtStartup) {
      const syncRes = await syncWindowsLogonStartup(s);
      if (syncRes && !syncRes.success && syncRes.requiresAdmin) {
        emitToRenderer('app:traySettingsChanged', {
          ...s,
          startupError: syncRes.error,
          startupRequiresAdmin: true
        });
      }
    }
    rebuildTrayMenu();
    syncWidgetVisibility();
  });
  rebuildTrayMenu();
  syncWidgetVisibility();

  return {
    rebuildMenu: async ({ refresh = false } = {}) => {
      if (refresh) {
        await refreshCachedStates();
      }
      syncWidgetVisibility();
      rebuildTrayMenu();
    },
    syncWidgetVisibility,
    bumpHudTopmost: () => netHud.bumpTopmost(),
    updateTheme: (themeId) => netHud.updateTheme(themeId),
    updateFontSize: (fontSize) => netHud.updateFontSize(fontSize),
    updateCorner: (corner) => netHud.updateCorner(corner),
    updateOpacity: (opacity) => netHud.updateOpacity(opacity),
    updateMetrics: (metrics) => netHud.updateMetrics(metrics),
    notifyUser,
    notifyHideToTrayFirstTime,
    destroy: () => {
      if (trafficListener) {
        bandwidth.removeListener('traffic', trafficListener);
        trafficListener = null;
      }
      netHud.destroy();
      if (trayInstance && !trayInstance.isDestroyed()) {
        trayInstance.destroy();
      }
      trayInstance = null;
    }
  };
}

module.exports = {
  DEFAULT_SETTINGS,
  VALID_VISUAL_MODES,
  normalizeVisualMode,
  getLiveAppVersion,
  createNetHudController,
  createTrayManager,
  hasSettingsFile,
  loadSettings,
  saveSettings,
  syncWindowsLogonStartup,
  normalizeSettingsObject
};
