const { app, BrowserWindow, ipcMain, shell, screen, globalShortcut, dialog, clipboard, session, powerMonitor } = require('electron');
const path = require('path');
const fs = require('fs');
const os = require('os');
const { fileURLToPath } = require('url');

try { process.stdout?.on?.('error', () => {}); } catch {}
try { process.stderr?.on?.('error', () => {}); } catch {}

const smokeToken = typeof process.env.SN_SMOKE_TOKEN === 'string' ? process.env.SN_SMOKE_TOKEN.trim() : '';
const isSmokeTest = !app.isPackaged &&
  process.argv.includes('--smoke-test') &&
  /^[0-9a-f]{64}$/i.test(smokeToken);
let smokeController = null;

app.setName("SkullNeel's PC Suite");
app.setAppUserModelId(app.isPackaged ? 'com.skullneel.pcsuite' : 'com.skullneel.pcsuite.dev');

const gotInstanceLock = isSmokeTest ? true : app.requestSingleInstanceLock();
if (!gotInstanceLock) {
  app.quit();
  return;
}

const appPaths = require('./engines/app-paths');
const telemetryService = require('./engines/telemetry-service');
const ipcValidator = require('./ipc-validator');
const { createVoiceAudioWindowController } = require('./voice-audio-window');
const { sanitizeDiagnosticText } = require('./engines/diagnostics-export');

// Ensure UserData is always in a single canonical user-writable directory even when launched elevated
const userDataDir = appPaths.getCanonicalUserDataDir();
if (!isSmokeTest) {
  appPaths.migrateLegacyUserData({ canonicalDir: userDataDir });
}
app.setPath('userData', userDataDir);

// Isolate HTTP cache by elevation token and disable on-disk GPU shader cache locks
// while keeping hardware GPU compositing enabled (avoids CPU SwiftShader software blur/compositing spikes)
const isElevatedLaunch = process.argv.includes('--as-admin');
app.commandLine.appendSwitch('disable-gpu-shader-disk-cache');
app.commandLine.appendSwitch('disable-gpu-program-cache');
app.commandLine.appendSwitch('autoplay-policy', 'no-user-gesture-required');
app.commandLine.appendSwitch('disk-cache-dir', path.join(userDataDir, isElevatedLaunch ? 'HttpCacheAdmin' : 'HttpCache'));

const systemInfo = require('./engines/system-info');
const network = require('./engines/network');
const dns = require('./engines/dns');
const cleaner = require('./engines/cleaner');
const optimizer = require('./engines/optimizer');
const restorePoint = require('./engines/restore-point');
const dnsVerifier = require('./engines/dns-verifier');
const scheduler = require('./engines/scheduler');
const tools = require('./engines/tools');
const configLedger = require('./engines/config-ledger');
const wingetUpdater = require('./engines/winget-updater');
const appstore = require('./engines/appstore');
const speedtest = require('./engines/speedtest');
const bandwidth = require('./engines/bandwidth');
const hardware = require('./engines/hardware');
const { createVramSampler } = require('./engines/vram-monitor');
const rigProfile = require('./engines/rig-profile');
const safetyMetadata = require('./engines/safety-metadata');
const diagnosticsExport = require('./engines/diagnostics-export');
const updater = require('./engines/updater');
const diskHealth = require('./engines/disk-health');
const batteryHealth = require('./engines/battery-health');
const crashDoctor = require('./engines/crash-doctor');
const powerInspector = require('./engines/power-inspector');
const updateAdvisor = require('./engines/update-advisor');
const gameProfiles = require('./engines/game-profiles');
const universalSuite = require('./engines/universal-suite');
const healthWizard = require('./engines/health-wizard');
const profileBackup = require('./engines/profile-backup');
const extensionsAudit = require('./engines/extensions-audit');
const crashLog = require('./engines/crash-log');
const scanWorker = require('./engines/scan-worker');
const { suiteLogger } = require('./engines/engine-utils');

// Structured offline crash logging (privacy-redacted, capped ring buffer)
process.on('uncaughtException', (err) => {
  try {
    crashLog.recordCrashEvent({
      source: 'main_uncaught',
      reason: 'uncaughtException',
      message: err?.message || String(err),
      stack: err?.stack || ''
    }, { userDataPath: app.getPath('userData') });
  } catch {}
});
process.on('unhandledRejection', (reason) => {
  try {
    crashLog.recordCrashEvent({
      source: 'main_unhandled_rejection',
      reason: 'unhandledRejection',
      message: reason?.message || String(reason),
      stack: reason?.stack || ''
    }, { userDataPath: app.getPath('userData') });
  } catch {}
});
const { registerExtendedIpcRoutes } = require('./ipc-extended-routes');
const overlay = require('./overlay');
const { createProgressWidgetController } = require('./progress-widget');
const trayModule = require('./tray');
const progressWidget = createProgressWidgetController({ BrowserWindow, screen });
const {
  getPreferredWindowIcon,
  getAppNativeIcon,
  hasAnyHudMetricEnabled,
  validateHudHotkey
} = require('./hud-layout');
const {
  getNextTelemetryDeckMode,
  normalizeTelemetryDeckMode,
  formatPowerPlanLabel,
  formatPriorityLabel,
  formatGamingUltraLabel
} = require('./hud-telemetry-deck');
const { applyMainWindowBranding, ensureWindowsAppBrandingAndShortcuts, cleanupDevElectronShortcut } = require('./win-branding');

const TRAY_HIBERNATE_DELAY_MS = 60000;

let mainWindow;
let trayManager = null;
let voiceStudioActive = false;
let voiceHotkeysEnabled = true;
let registeredVoiceHotkeys = [];
const VOICE_STUDIO_HOTKEYS = [
  { accel: 'CommandOrControl+Shift+M', action: 'toggle_mute' },
  { accel: 'CommandOrControl+Shift+B', action: 'toggle_bypass' }
];

function unregisterVoiceHotkeys() {
  for (const accel of registeredVoiceHotkeys) {
    try { globalShortcut.unregister(accel); } catch {}
  }
  registeredVoiceHotkeys = [];
}

function syncVoiceHotkeys() {
  unregisterVoiceHotkeys();
  if (!voiceStudioActive || !voiceHotkeysEnabled || isQuitting) return [];
  const next = [];
  for (const entry of VOICE_STUDIO_HOTKEYS) {
    try {
      const ok = globalShortcut.register(entry.accel, () => {
        try {
          if (mainWindow && !mainWindow.isDestroyed() && mainWindow.webContents && !mainWindow.webContents.isDestroyed()) {
            mainWindow.webContents.send('audio:hotkey', { action: entry.action, accelerator: entry.accel });
          }
        } catch {}
      });
      if (ok) next.push(entry.accel);
    } catch {}
  }
  registeredVoiceHotkeys = next;
  return next;
}
let guardTimer = null;
let guardBusy = false;
let isQuitting = false;
let isUpdateInstallInProgress = false;
let appBandwidthWatch = false;
let registeredHudHotkey = '';
let updateNotifier = null;
let updateStartupTimer = null;
let updatePeriodicTimer = null;
let trayHibernateTimer = null;
let lastVisualSleep = null;
let voiceAudioHost = null;
let settingsExistedBeforeLaunch = true;
let activeGameProfileWatcher = null;
let activeLinkedIpRefresher = null;
let activeExtendedDestroy = null;
let isSystemSuspended = false;
let isSystemLocked = false;
const isSystemIdle = () => isSystemSuspended || isSystemLocked;
let activeTuneTransition = {
  phase: 'idle',
  progress: 0
};
function pushHudStatsIfVisible() {
  try {
    if (!overlay.isOverlayVisible?.()) return;
    const hw = hardware.getLatest?.() || {};
    overlay.updateOverlayStats(enrichStatsForOverlay(hw));
  } catch {}
}
function setTuneTransitionState(next = {}) {
  const rawPhase = String(next?.phase || 'idle');
  const phase = (rawPhase === 'applying' || rawPhase === 'reverting') ? rawPhase : 'idle';
  const rawProg = Number(next?.progress);
  const progress = phase === 'idle'
    ? (Number.isFinite(rawProg) ? Math.max(0, Math.min(1, rawProg)) : 0)
    : (Number.isFinite(rawProg) ? Math.max(0, Math.min(1, rawProg)) : 0);
  if (activeTuneTransition.phase === phase && Math.abs(activeTuneTransition.progress - progress) < 0.005) {
    return;
  }
  activeTuneTransition = { phase, progress };
  pushHudStatsIfVisible();
}

let cachedSystemTuneState = {
  activePowerPlan: '',
  activePriority: '',
  gamingUltraStatus: '',
  updatedAt: 0,
  inFlight: false,
  pendingForce: false
};
const vramSampler = createVramSampler({ pollIntervalMs: 2500 });
function refreshSystemTuneStateAsync(force = false) {
  if (isQuitting || isSystemIdle()) return Promise.resolve(null);
  if (cachedSystemTuneState.inFlight) {
    if (force) cachedSystemTuneState.pendingForce = true;
    return Promise.resolve(null);
  }
  const now = Date.now();
  if (!force && (now - cachedSystemTuneState.updatedAt) < 15000) return Promise.resolve(null);
  cachedSystemTuneState.inFlight = true;
  cachedSystemTuneState.pendingForce = false;
  return Promise.resolve(optimizer.getGamingUltraModeStatus?.(force ? { forceRefresh: true } : undefined))
    .then((st) => {
      if (!st || typeof st !== 'object') return null;
      cachedSystemTuneState.activePowerPlan = formatPowerPlanLabel(st.powerScheme || '');
      cachedSystemTuneState.activePriority = formatPriorityLabel(st.prioritySeparation);
      cachedSystemTuneState.gamingUltraStatus = formatGamingUltraLabel(st);
      cachedSystemTuneState.updatedAt = Date.now();
      // Immediately push fresh OS tune state to the live HUD so it stays synced with apply/revert
      pushHudStatsIfVisible();
      return {
        activePowerPlan: cachedSystemTuneState.activePowerPlan,
        activePriority: cachedSystemTuneState.activePriority,
        gamingUltraStatus: cachedSystemTuneState.gamingUltraStatus
      };
    })
    .catch(() => null)
    .finally(() => {
      cachedSystemTuneState.inFlight = false;
      if (cachedSystemTuneState.pendingForce && !isQuitting && !isSystemIdle()) {
        cachedSystemTuneState.pendingForce = false;
        void refreshSystemTuneStateAsync(true);
      }
    });
}

function isMainWindowVisible() {
  return Boolean(mainWindow && !mainWindow.isDestroyed() && mainWindow.isVisible() && !mainWindow.isMinimized());
}

if (isSmokeTest) {
  const { createSmokeController } = require('./smoke-hook');
  smokeController = createSmokeController({
    app,
    BrowserWindow,
    session,
    screen,
    smokeToken,
    getMainWindow: () => mainWindow,
    onRequestQuit: () => {
      app.quit();
    }
  });
}

app.on('second-instance', (_event, commandLine) => {
  if (app.isReady()) {
    const isPostUpdateLaunch = Array.isArray(commandLine) && commandLine.includes('--post-update');
    const isExplicitShow = Array.isArray(commandLine) && commandLine.includes('--show-window');
    showMainWindow({ pulseTopmost: isPostUpdateLaunch || isExplicitShow });
    if (isPostUpdateLaunch) {
      try {
        const s = trayModule.loadSettings();
        const postUpd = updater.getPostUpdateChangelog({
          currentVersion: updater.getCurrentAppVersion(),
          lastSeenAppVersion: s.lastSeenAppVersion || '',
          settingsExisted: settingsExistedBeforeLaunch,
          forcePostUpdate: true
        });
        if (postUpd?.shouldShow) {
          mainWindow?.webContents?.send('updater:postUpdateAvailable', postUpd);
        }
      } catch {}
    }
  }
});

function hasPendingPostUpdateChangelog() {
  try {
    const s = trayModule.loadSettings();
    const curVer = updater.getCurrentAppVersion();
    const pendingVer = updater.normalizeVersionString(s.pendingPostUpdateVersion || '');
    const reachedPending = Boolean(pendingVer && updater.compareSemver(curVer, pendingVer) >= 0);
    const postUpd = updater.getPostUpdateChangelog({
      currentVersion: curVer,
      lastSeenAppVersion: s.lastSeenAppVersion || '',
      settingsExisted: settingsExistedBeforeLaunch,
      forcePostUpdate: process.argv.includes('--post-update') || reachedPending
    });
    return Boolean(postUpd?.shouldShow);
  } catch {
    return false;
  }
}

function getTrayVisibilitySafeguard(action = 'hide') {
  return updater.evaluateTrayVisibilitySafeguard({
    state: updater.getUpdaterState(),
    installingHandoff: isUpdateInstallInProgress,
    postUpdatePending: hasPendingPostUpdateChangelog(),
    action
  });
}

function cancelTrayHibernation() {
  if (trayHibernateTimer) {
    clearTimeout(trayHibernateTimer);
    trayHibernateTimer = null;
  }
}

function syncTrayHibernation() {
  if (isQuitting) {
    cancelTrayHibernation();
    return;
  }
  const safeguard = getTrayVisibilitySafeguard('hibernate');
  const audioIsolated = Boolean(voiceAudioHost?.isHostAlive?.());
  if (!safeguard.allowHibernate || (voiceStudioActive && !audioIsolated)) {
    cancelTrayHibernation();
    return;
  }
  const s = trayModule.loadSettings();
  const isHiddenInTray = Boolean(mainWindow && !mainWindow.isDestroyed() && !mainWindow.isVisible());
  if (!s.hibernateWindowInTray || !isHiddenInTray) {
    cancelTrayHibernation();
    return;
  }
  if (trayHibernateTimer) return;
  trayHibernateTimer = setTimeout(() => {
    trayHibernateTimer = null;
    if (isQuitting) return;
    const stillIsolated = Boolean(voiceAudioHost?.isHostAlive?.());
    if (!getTrayVisibilitySafeguard('hibernate').allowHibernate || (voiceStudioActive && !stillIsolated)) return;
    const latest = trayModule.loadSettings();
    if (latest.hibernateWindowInTray && mainWindow && !mainWindow.isDestroyed() && !mainWindow.isVisible()) {
      try {
        mainWindow.destroy();
      } catch {}
    }
  }, TRAY_HIBERNATE_DELAY_MS);
  trayHibernateTimer.unref?.();
}

function computeVisualSleepState() {
  const winVisible = isMainWindowVisible();
  const d3dFs = Boolean(hardware.getLatest()?.d3dFullscreen === true);
  const idle = isSystemIdle();
  return {
    sleeping: !winVisible || d3dFs || idle,
    reason: idle ? (isSystemSuspended ? 'system-suspended' : 'system-locked') : (!winVisible ? 'window-hidden' : (d3dFs ? 'fullscreen-game' : 'active')),
    d3dFullscreen: d3dFs,
    winVisible
  };
}

function syncVisualSleep() {
  if (isQuitting) return;
  const state = computeVisualSleepState();
  if (
    lastVisualSleep &&
    lastVisualSleep.sleeping === state.sleeping &&
    lastVisualSleep.reason === state.reason
  ) {
    return;
  }
  lastVisualSleep = state;
  try {
    if (voiceAudioHost?.isHostAlive?.()) {
      const visible = Boolean(state.winVisible && !state.sleeping);
      voiceAudioHost.sendCommand({ type: 'want_meters', enabled: visible });
      if (!visible) voiceAudioHost.sendCommand({ type: 'want_spectrogram', enabled: false });
    }
  } catch {}
  try {
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send('app:visualSleep', state);
    }
  } catch {}
}

function showMainWindow({ pulseTopmost = false } = {}) {
  cancelTrayHibernation();
  if (!mainWindow || mainWindow.isDestroyed()) {
    createWindow({ forceShow: true });
    return;
  }
  if (mainWindow.isMinimized()) {
    mainWindow.restore();
  }
  mainWindow.show();
  mainWindow.focus();
  if (pulseTopmost && typeof mainWindow.setAlwaysOnTop === 'function') {
    try {
      mainWindow.setAlwaysOnTop(true);
      const t = setTimeout(() => {
        try {
          if (mainWindow && !mainWindow.isDestroyed()) {
            mainWindow.setAlwaysOnTop(false);
          }
        } catch {}
      }, 150);
      t.unref?.();
    } catch {}
  }
}

function computeInitialWindowBounds() {
  let defaultWidth = 1400;
  let defaultHeight = 880;
  let minWidth = 940;
  let minHeight = 620;
  try {
    const wa = screen.getPrimaryDisplay().workAreaSize;
    if (wa && wa.width && wa.height) {
      if (wa.width <= 1380 || wa.height <= 780) {
        // 720p / 768p laptops & compact monitors: maximize usable workspace cleanly
        defaultWidth = Math.min(1260, wa.width - 20);
        defaultHeight = Math.min(700, wa.height - 16);
      } else if (wa.width <= 2000) {
        // 1080p desktop / workstation
        defaultWidth = Math.min(1440, wa.width - 80);
        defaultHeight = Math.min(900, wa.height - 60);
      } else if (wa.width <= 2800) {
        // 2K / QHD (2560x1440)
        defaultWidth = Math.min(1760, Math.round(wa.width * 0.72));
        defaultHeight = Math.min(1060, Math.round(wa.height * 0.78));
      } else {
        // 4K UHD (3840x2160+)
        defaultWidth = Math.min(2200, Math.round(wa.width * 0.65));
        defaultHeight = Math.min(1280, Math.round(wa.height * 0.72));
      }
      minWidth = Math.min(940, Math.max(820, wa.width - 40));
      minHeight = Math.min(620, Math.max(540, wa.height - 40));
    }
  } catch {}
  return { width: defaultWidth, height: defaultHeight, minWidth, minHeight };
}

function createWindow({ forceShow = false } = {}) {
  const winIcon = getPreferredWindowIcon() || getAppNativeIcon();
  const bounds = computeInitialWindowBounds();

  mainWindow = new BrowserWindow({
    width: bounds.width,
    height: bounds.height,
    minWidth: bounds.minWidth,
    minHeight: bounds.minHeight,
    center: true,
    frame: false,
    transparent: true,
    backgroundColor: '#00000000',
    show: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      nodeIntegration: false,
      contextIsolation: true,
      sandbox: true,
      backgroundThrottling: true
    },
    ...(winIcon ? { icon: winIcon } : {})
  });

  applyMainWindowBranding(mainWindow);

  const distIndex = path.join(__dirname, '..', 'dist', 'index.html');
  const devServerUrl = (!app.isPackaged && !isSmokeTest) ? process.env.VITE_DEV_SERVER_URL : '';

  const isAllowedNavigationUrl = (rawUrl) => {
    try {
      const parsed = new URL(String(rawUrl || ''));
      if (parsed.protocol === 'file:') {
        return path.resolve(fileURLToPath(parsed)).toLowerCase() === path.resolve(distIndex).toLowerCase();
      }
      if (devServerUrl) {
        return parsed.origin === new URL(devServerUrl).origin;
      }
      if (!app.isPackaged && !isSmokeTest && !fs.existsSync(distIndex)) {
        return parsed.origin === 'http://localhost:5173';
      }
      return false;
    } catch {
      return false;
    }
  };

  mainWindow.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  mainWindow.webContents.on('render-process-gone', (_event, details) => {
    try {
      crashLog.recordCrashEvent({
        source: 'render_process_gone',
        reason: details?.reason || 'unknown',
        exitCode: typeof details?.exitCode === 'number' ? details.exitCode : null,
        message: `Renderer process exited (${details?.reason || 'unknown'})`
      }, { userDataPath: app.getPath('userData') });
    } catch {}
  });
  mainWindow.webContents.on('will-navigate', (event, targetUrl) => {
    if (!isAllowedNavigationUrl(targetUrl)) {
      event.preventDefault();
    }
  });

  if (smokeController) {
    smokeController.markMainWindowReady(mainWindow);
  }

  if (devServerUrl) {
    mainWindow.loadURL(devServerUrl);
  } else if (fs.existsSync(distIndex)) {
    mainWindow.loadFile(distIndex);
  } else if (!app.isPackaged && !isSmokeTest) {
    mainWindow.loadURL('http://localhost:5173').catch(() => {
      if (fs.existsSync(distIndex)) {
        mainWindow.loadFile(distIndex);
      }
    });
  } else {
    suiteLogger.error('main', `Packaged renderer bundle missing at ${distIndex}. Failing closed.`);
    mainWindow.loadURL('about:blank').catch(() => {});
  }

  mainWindow.once('ready-to-show', () => {
    applyMainWindowBranding(mainWindow);
    const traySettings = trayModule.loadSettings();
    const launchDecision = updater.shouldForceShowMainWindowOnLaunch({
      forceShow,
      argv: process.argv,
      traySettings,
      currentVersion: updater.getCurrentAppVersion(),
      settingsExisted: settingsExistedBeforeLaunch,
      isSmokeTest
    });
    if (launchDecision.shouldShow) {
      const shouldPulseTopmost = Boolean(
        launchDecision.shouldFocus ||
          launchDecision.reason === 'post-update' ||
          launchDecision.postUpdate?.shouldShow
      );
      showMainWindow({ pulseTopmost: shouldPulseTopmost });
    } else {
      trayManager?.notifyHideToTrayFirstTime();
    }
    syncBackgroundMonitors();
  });

  mainWindow.on('close', (event) => {
    const traySettings = trayModule.loadSettings();
    if (!isQuitting && traySettings.closeToTray) {
      event.preventDefault();
      const safeguard = getTrayVisibilitySafeguard('hide');
      if (!safeguard.allowHideToTray) {
        showMainWindow({ pulseTopmost: true });
        try {
          mainWindow?.webContents?.send('app:openUpdateModal');
        } catch {}
        return;
      }
      mainWindow.hide();
      trayManager?.syncWidgetVisibility?.();
      trayManager?.notifyHideToTrayFirstTime();
      return;
    }
  });

  mainWindow.on('show', () => { cancelTrayHibernation(); applyMainWindowBranding(mainWindow); trayManager?.syncWidgetVisibility?.(); overlay.bumpTopmostIfVisible?.(); syncBackgroundMonitors(); });
  mainWindow.on('focus', () => { trayManager?.bumpHudTopmost?.(); overlay.bumpTopmostIfVisible?.(); });
  mainWindow.on('maximize', () => { trayManager?.bumpHudTopmost?.(); overlay.bumpTopmostIfVisible?.(); });
  mainWindow.on('unmaximize', () => { trayManager?.bumpHudTopmost?.(); overlay.bumpTopmostIfVisible?.(); });
  mainWindow.on('hide', () => { trayManager?.syncWidgetVisibility?.(); syncBackgroundMonitors(); syncTrayHibernation(); });
  mainWindow.on('minimize', () => { trayManager?.syncWidgetVisibility?.(); syncBackgroundMonitors(); });
  mainWindow.on('restore', () => { cancelTrayHibernation(); applyMainWindowBranding(mainWindow); trayManager?.syncWidgetVisibility?.(); overlay.bumpTopmostIfVisible?.(); syncBackgroundMonitors(); });

  mainWindow.on('closed', () => {
    cancelTrayHibernation();
    mainWindow = null;
    lastVisualSleep = null;
    syncBackgroundMonitors();
  });
}

let maintenanceRunNotifier = null;
let maintenancePollTimer = null;
let maintenanceStartupTimer = null;
let lastInstallHandoffWarning = '';

let shutdownRan = false;
function shutdownApp({ releaseLock = false } = {}) {
  const maybeReleaseLock = () => {
    if (!releaseLock) return;
    try {
      app.releaseSingleInstanceLock();
    } catch {}
  };
  if (shutdownRan) {
    maybeReleaseLock();
    return;
  }
  shutdownRan = true;
  isQuitting = true;
  appBandwidthWatch = false;
  cancelTrayHibernation();
  if (guardTimer) {
    clearInterval(guardTimer);
    guardTimer = null;
  }
  if (updateStartupTimer) {
    clearTimeout(updateStartupTimer);
    updateStartupTimer = null;
  }
  if (updatePeriodicTimer) {
    clearInterval(updatePeriodicTimer);
    updatePeriodicTimer = null;
  }
  if (maintenanceStartupTimer) {
    clearTimeout(maintenanceStartupTimer);
    maintenanceStartupTimer = null;
  }
  if (maintenancePollTimer) {
    clearInterval(maintenancePollTimer);
    maintenancePollTimer = null;
  }
  try {
    globalShortcut.unregisterAll();
  } catch {}
  registeredHudHotkey = '';
  registeredVoiceHotkeys = [];
  try { voiceAudioHost?.destroyHostWindow?.(); } catch {}
  bandwidth.stop();
  hardware.stop();
  try {
    progressWidget.destroy();
  } catch {}
  try {
    telemetryService.stop();
  } catch {}
  try {
    scanWorker.shutdownScanWorkerPool();
  } catch {}
  try {
    activeGameProfileWatcher?.destroy?.();
  } catch {}
  try {
    activeLinkedIpRefresher?.destroy?.();
  } catch {}
  try {
    activeExtendedDestroy?.();
  } catch {}
  overlay.destroyOverlay();
  trayManager?.destroy();
  if (!isSmokeTest) {
    cleanupDevElectronShortcut();
  }
  smokeController?.close?.();
  systemInfo.shutdownPowerShellWorker?.();
  maybeReleaseLock();
}

systemInfo.setPrepareElevationHandler(() => {
  shutdownApp({ releaseLock: true });
});

function syncBackgroundMonitors() {
  if (isQuitting) return;
  try {
    if (isSystemIdle()) {
      hardware.setOverlayActive(false);
      hardware.setDemand(false);
      bandwidth.setDemand(false);
      bandwidth.setAppBwDemand(false);
      activeGameProfileWatcher?.setBackgroundActive?.(false);
      syncVisualSleep();
      return;
    }
    const winVisible = isMainWindowVisible();
    const s = trayModule.loadSettings();
    const statsHudActive = normalizeTelemetryDeckMode(s.statsHudMode, s.showStatsOverlay ? 'compact' : 'off') !== 'off';
    const netHudActive = Boolean(s.showTraySpeedWidget) && hasAnyHudMetricEnabled(s.netHudMetrics);
    const watcherStatus = activeGameProfileWatcher?.getStatus?.();
    const gameSessionActive = Boolean(watcherStatus?.activeProfile);
    const hasConfiguredProfiles = Boolean(
      gameSessionActive ||
      watcherStatus?.enabledProfileCount > 0 ||
      (Array.isArray(watcherStatus?.profiles) && watcherStatus.profiles.some((p) => p && p.enabled !== false))
    );
    activeGameProfileWatcher?.setBackgroundActive?.(hasConfiguredProfiles);
    hardware.setOverlayActive(statsHudActive);
    hardware.setDemand(winVisible || statsHudActive || gameSessionActive);
    bandwidth.setDemand(winVisible || netHudActive);
    bandwidth.setAppBwDemand(Boolean(winVisible && s.enablePerAppBandwidth && appBandwidthWatch));
    syncVisualSleep();
    syncTrayHibernation();
  } catch {}
}

function hasConfiguredMaintenanceTask() {
  try {
    const cfg = scheduler.loadSchedulerConfig?.(userDataDir);
    return Boolean(cfg && cfg.enabled);
  } catch {
    return false;
  }
}

function syncMaintenancePollTimer() {
  if (isQuitting || isSmokeTest) return;
  const shouldPoll = hasConfiguredMaintenanceTask();
  if (shouldPoll && !maintenancePollTimer) {
    maintenancePollTimer = setInterval(() => {
      if (isQuitting || isSystemIdle()) return;
      try { maintenanceRunNotifier?.checkForNewRun?.(); } catch {}
    }, 60 * 1000);
    maintenancePollTimer.unref?.();
  } else if (!shouldPoll && maintenancePollTimer) {
    clearInterval(maintenancePollTimer);
    maintenancePollTimer = null;
  }
}

function enrichStatsForOverlay(hw) {
  const base = (hw && typeof hw === 'object') ? hw : {};
  let ramUsage = base.ramUsage;
  let usedMemGB = base.usedMemGB;
  let totalMemGB = base.totalMemGB;
  try {
    const totalMem = os.totalmem();
    const freeMem = os.freemem();
    if (totalMem > 0) {
      const usedMem = Math.max(0, totalMem - freeMem);
      ramUsage = Math.round((usedMem / totalMem) * 100);
      usedMemGB = Number((usedMem / (1024 ** 3)).toFixed(1));
      totalMemGB = Number((totalMem / (1024 ** 3)).toFixed(1));
    }
  } catch {}
  let activeGameProfile = '';
  let activeProfileObj = null;
  try {
    const status = activeGameProfileWatcher?.getStatus?.();
    if (status?.activeProfile?.name) {
      activeGameProfile = String(status.activeProfile.name).trim();
      activeProfileObj = status.activeProfile;
    }
  } catch {}
  try {
    const ovState = overlay.getState?.();
    if (ovState?.activeMode === 'detailed') {
      refreshSystemTuneStateAsync(false);
      if (!isQuitting && !isSystemIdle()) vramSampler.refreshAsync(false);
    }
  } catch {}
  const vramSnap = vramSampler.getCached();
  const hasBaseVram = Number.isFinite(Number(base.vramTotalGB)) && Number(base.vramTotalGB) > 0;
  const vramUsedGB = hasBaseVram ? base.vramUsedGB : vramSnap.vramUsedGB;
  const vramTotalGB = hasBaseVram ? base.vramTotalGB : vramSnap.vramTotalGB;
  const vramFreeGB = hasBaseVram ? base.vramFreeGB : vramSnap.vramFreeGB;
  const vramPercent = hasBaseVram ? base.vramPercent : vramSnap.vramPercent;
  const vramSource = hasBaseVram ? (base.vramSource || '') : vramSnap.vramSource;
  const isTransitioning = activeTuneTransition.phase !== 'idle';
  const activePowerPlan = cachedSystemTuneState.activePowerPlan || (isTransitioning ? '' : formatPowerPlanLabel(activeProfileObj?.powerPlan || ''));
  const activePriority = cachedSystemTuneState.activePriority || (isTransitioning ? '' : formatPriorityLabel(activeProfileObj?.priorityMode || ''));
  const gamingUltraStatus = cachedSystemTuneState.gamingUltraStatus || (isTransitioning ? '' : (activeProfileObj?.gamingUltraMode ? 'Active' : ''));
  return {
    ...base,
    ramUsage,
    usedMemGB,
    totalMemGB,
    vramUsedGB,
    vramTotalGB,
    vramFreeGB,
    vramPercent,
    vramSource,
    activeGameProfile,
    activePowerPlan,
    activePriority,
    gamingUltraStatus,
    tuneTransitionPhase: activeTuneTransition.phase,
    tuneTransitionProgress: activeTuneTransition.progress
  };
}

function getAppVersionShort() {
  try {
    const v = String(app.getVersion() || '').trim().replace(/^v/i, '');
    return v ? `v${v}` : '';
  } catch {
    return '';
  }
}

function isGameActiveForHud(hw = null) {
  try {
    const status = activeGameProfileWatcher?.getStatus?.();
    if (status?.activeProfile) return true;
  } catch {}
  const stats = hw || hardware.getLatest?.() || {};
  if (stats?.d3dFullscreen) return true;
  if (stats?.fpsApp && Number(stats?.fps) > 0) return true;
  return false;
}

function applyStatsOverlaySettings(settings, hw = null) {
  if (!settings) return;
  const mode = normalizeTelemetryDeckMode(settings.statsHudMode, settings.showStatsOverlay ? 'compact' : 'off');
  overlay.updateOverlayCorner(settings.statsHudCorner);
  overlay.updateOverlayScale?.(settings.statsHudScale ?? 1.0);
  overlay.updateOverlayOffsets?.(settings.statsHudOffsetX ?? 0, settings.statsHudOffsetY ?? 0);
  overlay.updateOverlayOpacity(settings.hudOpacity);
  overlay.updateOverlayHotkey?.(settings.hudToggleHotkey);
  overlay.updateOverlayVisualMode?.(settings.visualMode);
  if (settings.hudGraphTheme) {
    overlay.updateOverlayGraphTheme?.(settings.hudGraphTheme);
  }
  const hideForDesktop = Boolean(settings.hudGameOnly) && !isGameActiveForHud(hw);
  if (mode === 'off') {
    hardware.setOverlayActive(false);
    overlay.destroyOverlay();
  } else if (hideForDesktop) {
    hardware.setOverlayActive(true);
    overlay.destroyOverlay();
  } else {
    hardware.setOverlayActive(true);
    overlay.createOrShowOverlay({
      mode,
      scale: settings.statsHudScale ?? 1.0,
      corner: settings.statsHudCorner || 'top-left',
      opacity: settings.hudOpacity ?? 0.85,
      offsetX: settings.statsHudOffsetX ?? 0,
      offsetY: settings.statsHudOffsetY ?? 0,
      hotkey: settings.hudToggleHotkey,
      version: getAppVersionShort(),
      stats: enrichStatsForOverlay(hw || hardware.getLatest())
    });
  }
}

function setStatsOverlayMode(mode) {
  const nextMode = normalizeTelemetryDeckMode(mode, 'off');
  const nextFlag = nextMode !== 'off';
  const nextSettings = trayModule.saveSettings({ showStatsOverlay: nextFlag, statsHudMode: nextMode });
  if (nextFlag) {
    hardware.setOverlayActive(true);
    overlay.createOrShowOverlay({
      mode: nextMode,
      scale: nextSettings.statsHudScale ?? 1.0,
      corner: nextSettings.statsHudCorner || 'top-left',
      opacity: nextSettings.hudOpacity ?? 0.85,
      offsetX: nextSettings.statsHudOffsetX ?? 0,
      offsetY: nextSettings.statsHudOffsetY ?? 0,
      hotkey: nextSettings.hudToggleHotkey,
      version: getAppVersionShort(),
      stats: enrichStatsForOverlay(hardware.getLatest())
    });
  } else {
    hardware.setOverlayActive(false);
    overlay.destroyOverlay();
  }
  syncBackgroundMonitors();
  try {
    mainWindow?.webContents?.send('overlay:stateChanged', nextFlag);
    mainWindow?.webContents?.send('app:traySettingsChanged', nextSettings);
  } catch {}
  trayManager?.rebuildMenu();
  return nextMode;
}

function setStatsOverlayEnabled(enabled) {
  const nextFlag = Boolean(enabled);
  const current = trayModule.loadSettings();
  const targetMode = nextFlag ? (current.statsHudMode && current.statsHudMode !== 'off' ? current.statsHudMode : 'compact') : 'off';
  return setStatsOverlayMode(targetMode) !== 'off';
}

function cycleStatsOverlayMode() {
  const current = trayModule.loadSettings();
  const curMode = normalizeTelemetryDeckMode(current.statsHudMode, current.showStatsOverlay ? 'compact' : 'off');
  const nextMode = getNextTelemetryDeckMode(curMode);
  const applied = setStatsOverlayMode(nextMode);
  suiteLogger.info('hud-hotkey', `Cycled HUD mode: ${curMode} -> ${applied}`);
  return applied;
}

function registerHudToggleHotkey(hotkey) {
  const validation = validateHudHotkey(hotkey);
  if (!validation.valid) {
    return { registered: false, error: validation.error, hotkey: registeredHudHotkey };
  }
  const previousHotkey = registeredHudHotkey;
  if (!validation.hotkey) {
    if (previousHotkey) {
      try { globalShortcut.unregister(previousHotkey); } catch {}
      registeredHudHotkey = '';
    }
    return { registered: false, disabled: true, hotkey: '' };
  }
  if (previousHotkey && previousHotkey === validation.hotkey && globalShortcut.isRegistered(previousHotkey)) {
    return { registered: true, hotkey: previousHotkey };
  }
  if (previousHotkey) {
    try { globalShortcut.unregister(previousHotkey); } catch {}
    registeredHudHotkey = '';
  }
  try {
    const ok = globalShortcut.register(validation.hotkey, () => {
      try {
        cycleStatsOverlayMode();
      } catch (err) {
        suiteLogger.warn('hud-hotkey', `Cycle callback error: ${err?.message || err}`);
      }
    });
    if (!ok) {
      suiteLogger.warn('hud-hotkey', `Global hotkey "${validation.hotkey}" could not be registered (already in use or blocked by OS/app).`);
      if (previousHotkey && previousHotkey !== validation.hotkey) {
        try {
          if (globalShortcut.register(previousHotkey, () => {
            try {
              cycleStatsOverlayMode();
            } catch (err) {
              suiteLogger.warn('hud-hotkey', `Cycle callback error: ${err?.message || err}`);
            }
          })) {
            registeredHudHotkey = previousHotkey;
          }
        } catch {}
      }
      return {
        registered: false,
        error: `Global hotkey "${validation.hotkey}" could not be registered (already in use).`,
        hotkey: registeredHudHotkey || validation.hotkey
      };
    }
    registeredHudHotkey = validation.hotkey;
    suiteLogger.info('hud-hotkey', `Registered global HUD cycle hotkey: ${validation.hotkey}`);
    return { registered: true, hotkey: validation.hotkey };
  } catch (err) {
    suiteLogger.warn('hud-hotkey', `Failed to register "${validation.hotkey}": ${err?.message || err}`);
    return { registered: false, error: err?.message || 'Failed to register global hotkey.', hotkey: validation.hotkey };
  }
}

async function runNetworkGuardSweep() {
  if (guardBusy || isQuitting || isSystemIdle()) return;
  const userData = app.getPath('userData');
  if (typeof network.hasBlockedRules === 'function' && !network.hasBlockedRules(userData)) {
    syncGuardTimer();
    return;
  }
  guardBusy = true;
  try {
    const caught = await network.enforceBlockedProcessGuard(userData);
    if (Array.isArray(caught) && caught.length > 0 && mainWindow && !mainWindow.isDestroyed()) {
      try {
        mainWindow.webContents.send('network:guardBlockedEvent', caught);
      } catch {}
    }
  } catch {} finally {
    guardBusy = false;
  }
}

function syncGuardTimer() {
  if (isQuitting) return;
  const userData = app.getPath('userData');
  const hasBlocked = typeof network.hasBlockedRules === 'function'
    ? network.hasBlockedRules(userData)
    : (network.getSecurityPolicy(userData)?.blocked?.length > 0);
  if (hasBlocked && !guardTimer) {
    guardTimer = setInterval(runNetworkGuardSweep, 15000);
    guardTimer.unref?.();
    const initialGuardTimeout = setTimeout(runNetworkGuardSweep, 3000);
    initialGuardTimeout.unref?.();
  } else if (!hasBlocked && guardTimer) {
    clearInterval(guardTimer);
    guardTimer = null;
  }
}

app.whenReady().then(() => {
  if (!gotInstanceLock) return;
  if (smokeController) {
    smokeController.attachAppTraps();
    smokeController.startControlServer();
  }
  if (!isSmokeTest) {
    ensureWindowsAppBrandingAndShortcuts().catch(() => {});
  }
  settingsExistedBeforeLaunch = trayModule.hasSettingsFile();
  const initTraySettings = trayModule.loadSettings();
  const currentAppVer = updater.getCurrentAppVersion();
  if (!settingsExistedBeforeLaunch && !initTraySettings.lastSeenAppVersion) {
    trayModule.saveSettings({ lastSeenAppVersion: currentAppVer, pendingPostUpdateVersion: '', _skipStartupSync: true });
  } else {
    try {
      const prevHandoff = updater.readLastInstallHandoff(userDataDir);
      const pendingTarget = updater.normalizeVersionString(initTraySettings.pendingPostUpdateVersion || '');
      const didReachTarget = Boolean(pendingTarget && updater.compareSemver(currentAppVer, pendingTarget) >= 0);
      const didUpgrade = Boolean(initTraySettings.lastSeenAppVersion && updater.compareSemver(currentAppVer, initTraySettings.lastSeenAppVersion) > 0);
      if (didReachTarget || didUpgrade) {
        updater.cleanupStaleUpdateInstallers({
          userDataPath: userDataDir,
          currentVersion: currentAppVer,
          lastSeenAppVersion: initTraySettings.lastSeenAppVersion || '0.0.0'
        });
        updater.clearLastInstallHandoff(userDataDir);
      } else if (prevHandoff && (typeof prevHandoff.exitCode !== 'number' || prevHandoff.exitCode !== 0)) {
        const uacCancelled = /cancel|1223/i.test(String(prevHandoff.error || ''));
        if (!uacCancelled) {
          lastInstallHandoffWarning = `Previous update installer did not finish (exit code ${prevHandoff.exitCode}${prevHandoff.error ? `: ${prevHandoff.error}` : ''}). Open Check for Updates to retry with the visible installer wizard.`;
          suiteLogger.warn('updater', lastInstallHandoffWarning);
        }
        updater.clearLastInstallHandoff(userDataDir);
        if (pendingTarget) {
          trayModule.saveSettings({ pendingPostUpdateVersion: '', _skipStartupSync: true });
        }
      }
    } catch {}
  }

  // Grant audio-only media permissions strictly to own app origin so Voice Studio can
  // enumerate real Windows microphone/speaker labels (Voicemeeter, VB-CABLE, NVIDIA Broadcast, USB mics).
  if (session?.defaultSession) {
    const isTrustedVoiceOrigin = (rawUrl) => {
      const s = String(rawUrl || '').trim();
      if (!s || s === 'null' || s.startsWith('file://')) return true;
      const devUrl = process.env.VITE_DEV_SERVER_URL;
      if (devUrl) {
        try {
          if (new URL(s).origin === new URL(devUrl).origin) return true;
        } catch {}
      }
      return false;
    };
    const isAudioOnlyMedia = (details) => {
      if (!details || typeof details !== 'object') return true;
      if (details.mediaType === 'video') return false;
      if (Array.isArray(details.mediaTypes)) {
        if (details.mediaTypes.includes('video')) return false;
        return details.mediaTypes.length === 0 || details.mediaTypes.includes('audio');
      }
      return true;
    };
    if (typeof session.defaultSession.setPermissionCheckHandler === 'function') {
      session.defaultSession.setPermissionCheckHandler((wc, permission, requestingOrigin, details) => {
        if (!isTrustedVoiceOrigin(requestingOrigin || wc?.getURL?.())) return false;
        if (permission === 'media') return isAudioOnlyMedia(details);
        if (permission === 'audioCapture' || permission === 'speaker-selection') return true;
        return false;
      });
    }
    if (typeof session.defaultSession.setPermissionRequestHandler === 'function') {
      session.defaultSession.setPermissionRequestHandler((wc, permission, callback, details) => {
        const origin = details?.requestingUrl || wc?.getURL?.() || '';
        if (!isTrustedVoiceOrigin(origin)) return callback(false);
        if (permission === 'media') return callback(isAudioOnlyMedia(details));
        if (permission === 'audioCapture' || permission === 'speaker-selection') return callback(true);
        return callback(false);
      });
    }
  }

  setupIpc();
  createWindow();
  let lastSentBwSig = '';
  bandwidth.on('traffic', (bw) => {
    if (!isMainWindowVisible()) return;
    const sig = `${bw?.downFormattedText}|${bw?.upFormattedText}|${bw?.sessionTotalText}|${bw?.adapterLabel}`;
    if (sig === lastSentBwSig) return;
    lastSentBwSig = sig;
    try {
      mainWindow.webContents.send('network:liveBandwidth', bw);
    } catch {}
  });
  bandwidth.on('appBandwidth', (appBw) => {
    if (!isMainWindowVisible()) return;
    try {
      mainWindow.webContents.send('network:appBandwidth', appBw);
    } catch {}
  });

  let lastSentHwSig = '';
  let lastHudGameActive = null;
  if (typeof hardware.registerFallbackHook === 'function') {
    hardware.registerFallbackHook('vram', () => {
      if (!isQuitting && !isSystemIdle()) {
        vramSampler.refreshAsync(true);
      }
    });
  }
  hardware.on('stats', (hw) => {
    const curSettings = trayModule.loadSettings();
    if (curSettings?.hudGameOnly) {
      const gameNow = isGameActiveForHud(hw);
      if (gameNow !== lastHudGameActive) {
        lastHudGameActive = gameNow;
        applyStatsOverlaySettings(curSettings, hw);
      }
    } else {
      lastHudGameActive = null;
    }
    if (overlay.isOverlayVisible?.()) {
      try {
        overlay.updateOverlayStats(enrichStatsForOverlay(hw));
      } catch {}
    }
    updateNotifier?.handleHardwareTelemetry?.(hw);
    maintenanceRunNotifier?.handleHardwareTelemetry?.(hw);
    if (activeGameProfileWatcher) {
      void activeGameProfileWatcher.handleStatsTick(hw).catch(() => {});
    }
    syncVisualSleep();
    if (!isMainWindowVisible()) return;
    if (!isQuitting && !isSystemIdle()) {
      vramSampler.refreshAsync(false);
    }
    const vramNow = vramSampler.getCached();
    const hwOut = (
      (hw?.vramUsedGB === null || hw?.vramUsedGB === undefined) &&
      (vramNow.vramUsedGB !== null || vramNow.vramTotalGB !== null)
    )
      ? {
          ...hw,
          vramUsedGB: vramNow.vramUsedGB,
          vramTotalGB: vramNow.vramTotalGB,
          vramFreeGB: vramNow.vramFreeGB,
          vramPercent: vramNow.vramPercent,
          vramSource: vramNow.vramSource
        }
      : hw;
    const hwSig = [
      hwOut?.cpuUsage, hwOut?.cpuTemp, hwOut?.gpuUsage, hwOut?.gpuTemp,
      hwOut?.fps, hwOut?.fpsApp, hwOut?.fpsCap, hwOut?.renderedFps,
      hwOut?.avgFrameTimeMs, hwOut?.fps1Low, hwOut?.fps01Low, hwOut?.fpsAdvisory,
      hwOut?.ramUsage, hwOut?.usedMemGB, hwOut?.totalMemGB,
      hwOut?.vramUsedGB, hwOut?.vramTotalGB, hwOut?.vramPercent,
      hwOut?.frameGenActive ? 1 : 0, hwOut?.fgBadgeText, hwOut?.fgMultiplier,
      hwOut?.fgUnavailable ? 1 : 0, hwOut?.telemetryBinaryValid === false ? 0 : 1,
      hwOut?.telemetryBinaryStale ? 1 : 0, hwOut?.telemetryBinaryReason,
      hwOut?.pingMs, hwOut?.gamePingMs, hwOut?.d3dFullscreen ? 1 : 0
    ].join('|');
    if (hwSig === lastSentHwSig) return;
    if (!mainWindow || mainWindow.isDestroyed() || mainWindow.webContents?.isDestroyed?.()) return;
    try {
      mainWindow.webContents.send('system:hardwareStats', hwOut);
      lastSentHwSig = hwSig;
    } catch {}
  });

  try {
    const handleSystemWakeOrUnlock = () => {
      syncBackgroundMonitors();
      if (!isSystemIdle()) {
        trayManager?.resumePing?.();
        trayManager?.reanchorHud?.();
        trayManager?.bumpHudTopmost?.();
        overlay.bumpTopmostIfVisible?.();
        refreshSystemTuneStateAsync(true);
        vramSampler.refreshAsync(true);
      }
      try {
        const targetKey = trayModule.loadSettings().hudToggleHotkey;
        if (targetKey && !globalShortcut.isRegistered(targetKey)) {
          registerHudToggleHotkey(targetKey);
        }
      } catch {}
    };
    powerMonitor?.on?.('suspend', () => {
      isSystemSuspended = true;
      trayManager?.pausePing?.();
      syncBackgroundMonitors();
    });
    powerMonitor?.on?.('lock-screen', () => {
      isSystemLocked = true;
      trayManager?.pausePing?.();
      syncBackgroundMonitors();
    });
    powerMonitor?.on?.('resume', () => {
      isSystemSuspended = false;
      handleSystemWakeOrUnlock();
    });
    powerMonitor?.on?.('unlock-screen', () => {
      isSystemLocked = false;
      handleSystemWakeOrUnlock();
    });
  } catch {}
  suiteLogger.info('main', `SkullNeel's PC Suite ready (elevated=${isElevatedLaunch}, packaged=${app.isPackaged}).`);

  if (initTraySettings.showStatsOverlay) {
    setStatsOverlayEnabled(true);
  }
  registerHudToggleHotkey(initTraySettings.hudToggleHotkey);

  trayManager = trayModule.createTrayManager({
    getMainWindow: () => mainWindow,
    showMainWindow,
    onSyncBackgroundMonitors: syncBackgroundMonitors,
    onToggleStatsOverlay: setStatsOverlayEnabled,
    onUpdateStatsOverlay: applyStatsOverlaySettings,
    onUpdateHudHotkey: registerHudToggleHotkey,
    onRequestQuit: () => {
      app.quit();
    }
  });

  updateNotifier = updater.createUpdateNotifier({
    getSettings: () => trayModule.loadSettings(),
    saveSettings: (partial) => {
      const updated = trayModule.saveSettings({ ...partial, _skipStartupSync: true });
      try { mainWindow?.webContents?.send('app:traySettingsChanged', updated); } catch {}
      return updated;
    },
    getHardwareLatest: () => hardware.getLatest(),
    notifyUser: (title, body) => {
      trayManager?.notifyUser?.(title, body, () => {
        showMainWindow();
        try { mainWindow?.webContents?.send('app:openUpdateModal'); } catch {}
      });
    }
  });

  maintenanceRunNotifier = scheduler.createMaintenanceRunNotifier({
    readLastSummary: () => scheduler.readLastMaintenanceSummary(userDataDir),
    getSettings: () => trayModule.loadSettings(),
    saveSettings: (partial) => {
      const updated = trayModule.saveSettings({ ...partial, _skipStartupSync: true });
      try { mainWindow?.webContents?.send('app:traySettingsChanged', updated); } catch {}
      return updated;
    },
    getHardwareLatest: () => hardware.getLatest(),
    notifyUser: (title, body) => {
      trayManager?.notifyUser?.(title, body, () => {
        showMainWindow();
        try { mainWindow?.webContents?.send('app:navigate', 'tools:scheduler'); } catch {}
      });
    },
    onRunDetected: (formattedSummary) => {
      try {
        mainWindow?.webContents?.send('scheduler:runCompleted', formattedSummary);
      } catch {}
    }
  });

  syncBackgroundMonitors();
  syncGuardTimer();

  let sessionUpdateCheckCached = false;
  const triggerStartupUpdateCheck = async () => {
    if (isQuitting || sessionUpdateCheckCached) return;
    sessionUpdateCheckCached = true;
    await runStableUpdateCheck({ manual: false });
  };

  if (!isSmokeTest) {
    updateStartupTimer = setTimeout(() => {
      triggerStartupUpdateCheck().catch(() => {});
    }, 3000);
    updateStartupTimer.unref?.();

    updatePeriodicTimer = setInterval(() => {
      const curSettings = trayModule.loadSettings();
      if (!updater.shouldRunWeeklyCheck(curSettings)) return;
      runStableUpdateCheck({ manual: false }).catch(() => {});
    }, 12 * 60 * 60 * 1000);
    updatePeriodicTimer.unref?.();

    // Auto-reconcile & restore saved maintenance schedules across updates and check for any
    // scheduled run that completed while the app was closed.
    maintenanceStartupTimer = setTimeout(() => {
      if (isQuitting) return;
      scheduler.reconcileScheduledTaskOnStartup({ userDataPath: userDataDir })
        .then((rec) => {
          if (rec?.restored) {
            const label = rec.frequency === 'onlogon' ? 'At Logon' : `${rec.frequency} at ${rec.time}`;
            suiteLogger.info('scheduler', `Restored maintenance schedule after update (${label}).`);
            trayManager?.notifyUser?.(
              'Maintenance Schedule Preserved',
              `Your automated maintenance schedule (${label}) was restored automatically after updating.`,
              () => {
                showMainWindow();
                try { mainWindow?.webContents?.send('app:navigate', 'tools:scheduler'); } catch {}
              }
            );
          }
          syncMaintenancePollTimer();
        })
        .catch(() => {});
      try { maintenanceRunNotifier?.checkForNewRun?.(); } catch {}
    }, 4000);
    maintenanceStartupTimer.unref?.();

    syncMaintenancePollTimer();

    // If elevated, silently ensure Performance Log Users group is active for driverless Windows ETW FPS telemetry
    // (100% user-mode, zero kernel drivers — safe with all competitive anti-cheats).
    systemInfo.checkIsAdmin().then((admin) => {
      if (admin && !isQuitting) {
        hardware.ensureStandalonePrerequisites().catch(() => {});
      }
    }).catch(() => {});
  }

  app.on('activate', () => {
    showMainWindow();
  });

  app.on('child-process-gone', (_event, details) => {
    const procType = details?.type || 'unknown';
    const reason = details?.reason || 'unknown';
    if (procType === 'GPU') {
      try {
        crashLog.recordCrashEvent({
          source: 'gpu_process_gone',
          reason,
          exitCode: typeof details?.exitCode === 'number' ? details.exitCode : null,
          message: `GPU process exited (${reason})`
        }, { userDataPath: app.getPath('userData') });
      } catch {}
      try { lastSentHwSig = ''; } catch {}
      try { overlay.refreshAfterGpuTransition?.(); } catch {}
      try { trayManager?.reanchorHud?.(); } catch {}
      try { trayManager?.bumpHudTopmost?.(); } catch {}
      try { vramSampler.resetFallback?.(); } catch {}
      try { vramSampler.refreshAsync(true); } catch {}
    }
  });
});

let quitRevertStarted = false;
app.on('before-quit', (event) => {
  const hasActiveProfile = Boolean(activeGameProfileWatcher?.getStatus?.()?.activeProfile);
  if (hasActiveProfile && !quitRevertStarted && !shutdownRan) {
    quitRevertStarted = true;
    event.preventDefault();
    const timeout = new Promise((resolve) => {
      const t = setTimeout(resolve, 2500);
      t.unref?.();
    });
    Promise.race([
      Promise.resolve(activeGameProfileWatcher.revertActiveSession?.('app-quit')).catch(() => {}),
      timeout
    ]).finally(() => {
      shutdownApp();
      app.quit();
    });
    return;
  }
  shutdownApp();
});

app.on('window-all-closed', () => {
  if (isQuitting && process.platform !== 'darwin') {
    app.quit();
  }
});

async function runStableUpdateCheck({ manual = false } = {}) {
  const res = await updater.checkForStableUpdate({
    userDataPath: app.getPath('userData')
  });
  const checkedAt = res.checkedAt || new Date().toISOString();
  const nextSettings = trayModule.saveSettings({ lastUpdateCheckAt: checkedAt, _skipStartupSync: true });
  try {
    mainWindow?.webContents?.send('app:traySettingsChanged', nextSettings);
  } catch {}

  if (res.success && res.updateAvailable && res.release) {
    try {
      mainWindow?.webContents?.send('updater:available', res.release);
    } catch {}
    const curSettings = trayModule.loadSettings();
    if (manual || curSettings.autoCheckUpdatesWeekly !== false) {
      updateNotifier?.notifyIfEligible?.(res.release);
    }
  }
  return { ...res, manual };
}

function setupIpc() {
  ipcValidator.setSenderVerifier((event) => {
    if (!mainWindow || mainWindow.isDestroyed()) return false;
    if (!event || event.sender !== mainWindow.webContents) return false;
    const senderFrame = event.senderFrame;
    if (!senderFrame) return false;
    const frameUrl = String(senderFrame.url || '');
    if (!frameUrl) return false;
    try {
      const parsed = new URL(frameUrl);
      const distIndex = path.join(__dirname, '..', 'dist', 'index.html');
      if (parsed.protocol === 'file:') {
        return path.resolve(fileURLToPath(parsed)).toLowerCase() === path.resolve(distIndex).toLowerCase();
      }
      if (!app.isPackaged && !isSmokeTest) {
        const devServerUrl = process.env.VITE_DEV_SERVER_URL;
        if (devServerUrl && parsed.origin === new URL(devServerUrl).origin) return true;
        if (!fs.existsSync(distIndex) && parsed.origin === 'http://localhost:5173') return true;
      }
      return false;
    } catch {
      return false;
    }
  });

  // Window & System Tray controls
  ipcMain.on('window:minimize', () => mainWindow?.minimize());
  ipcMain.on('window:maximize', () => {
    if (mainWindow?.isMaximized()) {
      mainWindow.unmaximize();
    } else {
      mainWindow?.maximize();
    }
  });
  ipcMain.on('window:close', () => mainWindow?.close());
  ipcMain.handle('tray:getSettings', ipcValidator.safeHandler('tray:getSettings', () => trayModule.loadSettings()));
  ipcMain.handle('app:getVisualSleepState', ipcValidator.safeHandler('app:getVisualSleepState', () => computeVisualSleepState()));
  ipcMain.handle('tray:updateSettings', ipcValidator.guard('tray:updateSettings', async (e, partial) => {
    const safePartial = (partial && typeof partial === 'object' && !Array.isArray(partial)) ? { ...partial } : {};
    let hotkeyError = '';
    if (safePartial.hudToggleHotkey !== undefined) {
      const hv = validateHudHotkey(safePartial.hudToggleHotkey);
      if (!hv.valid) {
        hotkeyError = hv.error;
        delete safePartial.hudToggleHotkey;
      } else {
        safePartial.hudToggleHotkey = hv.hotkey;
      }
    }

    const next = trayModule.saveSettings({ ...safePartial, _skipStartupSync: true });
    let startupSync = null;
    if (typeof safePartial?.runAtStartup === 'boolean' || typeof safePartial?.startMinimized === 'boolean') {
      startupSync = await trayModule.syncWindowsLogonStartup(next);
    }
    if (safePartial?.hudFontSize) {
      trayManager?.updateFontSize?.(next.hudFontSize);
    }
    if (
      safePartial?.statsHudMode !== undefined ||
      typeof safePartial?.showStatsOverlay === 'boolean' ||
      typeof safePartial?.hudGameOnly === 'boolean'
    ) {
      applyStatsOverlaySettings(next);
    }
    if (safePartial?.statsHudScale !== undefined) {
      overlay.updateOverlayScale?.(next.statsHudScale);
    }
    if (safePartial?.visualMode !== undefined) {
      overlay.updateOverlayVisualMode?.(next.visualMode);
    }
    if (safePartial?.hudGraphTheme !== undefined) {
      overlay.updateOverlayGraphTheme?.(next.hudGraphTheme);
    }
    if (safePartial?.statsHudCorner) {
      overlay.updateOverlayCorner(next.statsHudCorner);
    }
    if (safePartial?.statsHudOffsetX !== undefined || safePartial?.statsHudOffsetY !== undefined) {
      overlay.updateOverlayOffsets?.(next.statsHudOffsetX, next.statsHudOffsetY);
    }
    if (safePartial?.netHudCorner) {
      trayManager?.updateCorner?.(next.netHudCorner);
    }
    if (safePartial?.hudOpacity !== undefined) {
      overlay.updateOverlayOpacity(next.hudOpacity);
      trayManager?.updateOpacity?.(next.hudOpacity);
    }
    if (safePartial?.netHudMetrics) {
      trayManager?.updateMetrics?.(next.netHudMetrics);
    }
    if (safePartial?.hudToggleHotkey !== undefined) {
      overlay.updateOverlayHotkey?.(next.hudToggleHotkey);
      const regRes = registerHudToggleHotkey(next.hudToggleHotkey);
      if (!regRes.registered && regRes.error) {
        hotkeyError = regRes.error;
      }
    }
    trayManager?.syncWidgetVisibility?.();
    syncBackgroundMonitors();
    trayManager?.rebuildMenu();
    const payload = {
      ...next,
      ...(hotkeyError ? { hotkeyError } : {}),
      ...(startupSync && !startupSync.success
        ? { startupError: startupSync.error, startupRequiresAdmin: Boolean(startupSync.requiresAdmin) }
        : {})
    };
    try { mainWindow?.webContents?.send('app:traySettingsChanged', payload); } catch {}
    return payload;
  }));
  ipcMain.on('tray:hideToTray', () => {
    const safeguard = getTrayVisibilitySafeguard('hide');
    if (!safeguard.allowHideToTray) {
      showMainWindow({ pulseTopmost: true });
      try {
        mainWindow?.webContents?.send('app:openUpdateModal');
      } catch {}
      return;
    }
    mainWindow?.hide();
    trayManager?.notifyHideToTrayFirstTime();
  });
  ipcMain.on('tray:quitApp', () => {
    app.quit();
  });

  // System Info & Real-Time Hardware / Overlay / Theme
  const getLiveAppVersionLabel = () => {
    let ver = '';
    try {
      if (app && typeof app.getVersion === 'function') {
        ver = String(app.getVersion() || '').trim();
      }
    } catch {}
    if (!ver) ver = updater.getCurrentAppVersion();
    const clean = String(ver || '').replace(/^v/i, '');
    return clean ? `v${clean}` : '';
  };
  ipcMain.handle('system:getAppVersion', ipcValidator.safeHandler('system:getAppVersion', () => getLiveAppVersionLabel()));
  ipcMain.handle('system:checkIsAdmin', ipcValidator.safeHandler('system:checkIsAdmin', async () => await systemInfo.checkIsAdmin()));
  ipcMain.handle('system:restartAsAdmin', ipcValidator.safeHandler('system:restartAsAdmin', () => systemInfo.restartAsAdmin()));
  ipcMain.handle('system:enableStandaloneTelemetry', ipcValidator.safeHandler('system:enableStandaloneTelemetry', async () => {
    try {
      const admin = await systemInfo.checkIsAdmin();
      if (!admin) {
        systemInfo.restartAsAdmin();
        return { elevating: true };
      }
      const res = await hardware.ensureStandalonePrerequisites();
      return { elevating: false, ...(res && typeof res === 'object' ? res : {}) };
    } catch (err) {
      return { elevating: false, ok: false, error: err?.message || 'Failed to enable standalone telemetry' };
    }
  }));
  ipcMain.handle('system:getSystemStats', ipcValidator.safeHandler('system:getSystemStats', async () => await systemInfo.getSystemStats()));
  ipcMain.handle('system:getRigProfile', ipcValidator.guard('system:getRigProfile', async (_e, options) => {
    const forceRefresh = Boolean(options && typeof options === 'object' && options.forceRefresh);
    return await rigProfile.getRigProfile({ forceRefresh });
  }));
  ipcMain.handle('safety:getAllMetadata', ipcValidator.safeHandler('safety:getAllMetadata', async () => {
    const profile = await rigProfile.getRigProfile().catch(() => null);
    return safetyMetadata.getAllSafetyMetadata(profile);
  }));
  ipcMain.handle('system:getHardwareStats', ipcValidator.safeHandler('system:getHardwareStats', () => {
    try {
      return hardware.getLatest();
    } catch {
      return {
        cpuUsage: 0,
        cpuTemp: null,
        gpuUsage: 0,
        gpuTemp: null,
        gpuName: '',
        fps: null,
        renderedFps: null,
        frameGenActive: false,
        fgUnavailable: true,
        telemetryBinaryValid: false,
        telemetryBinaryStale: false,
        telemetryBinaryReason: 'telemetry_read_error',
        updatedAt: Date.now()
      };
    }
  }));
  ipcMain.handle('overlay:toggle', ipcValidator.guard('overlay:toggle', (_e, enabled) => {
    const next = typeof enabled === 'boolean' ? enabled : !overlay.isOverlayVisible();
    return setStatsOverlayEnabled(next);
  }));
  ipcMain.handle('overlay:getState', ipcValidator.safeHandler('overlay:getState', () => Boolean(trayModule.loadSettings().showStatsOverlay || overlay.isOverlayVisible())));
  ipcMain.handle('theme:get', ipcValidator.safeHandler('theme:get', () => trayModule.loadSettings().theme || 'forged-carbon'));
  ipcMain.handle('theme:set', ipcValidator.guard('theme:set', (_e, themeId) => {
    const next = trayModule.saveSettings({ theme: themeId });
    overlay.updateOverlayTheme(next.theme);
    trayManager?.updateTheme?.(next.theme);
    try { mainWindow?.webContents?.send('app:traySettingsChanged', next); } catch {}
    return next.theme;
  }));

  // Cleaner
  ipcMain.handle('cleaner:getTargets', ipcValidator.guard('cleaner:getTargets', (e, category) => {
    if (category === 'general') return cleaner.getGeneralTargets();
    if (category === 'system') return cleaner.getSystemTargets();
    if (category === 'browser') return cleaner.getBrowserTargets();
    return [];
  }));
  ipcMain.handle('cleaner:analyzeTarget', ipcValidator.guard('cleaner:analyzeTarget', async (e, target) => await cleaner.analyzeTarget(target)));
  ipcMain.handle('cleaner:cleanTarget', ipcValidator.guard('cleaner:cleanTarget', async (e, target) => await cleaner.cleanTarget(target)));
  ipcMain.handle('cleaner:abortActiveClean', ipcValidator.safeHandler('cleaner:abortActiveClean', () => cleaner.abortActiveClean()));
  ipcMain.handle('cleaner:isProcessRunning', ipcValidator.guard('cleaner:isProcessRunning', async (e, procName) => await cleaner.isProcessRunning(procName)));
  ipcMain.handle('cleaner:getConflictingApps', ipcValidator.safeHandler('cleaner:getConflictingApps', async () => await cleaner.getRunningConflictingApps()));
  ipcMain.handle('cleaner:closeConflictingApps', ipcValidator.guard('cleaner:closeConflictingApps', async (e, names) => await cleaner.closeConflictingApps(names)));
  ipcMain.handle('cleaner:quickCleanCache', ipcValidator.safeHandler('cleaner:quickCleanCache', async () => {
    const res = await cleaner.quickCleanCache();
    if (res?.success) {
      healthWizard.recordMaintenanceCompletion('quick_clean', app.getPath('userData'), {
        note: `Freed ${res.freedFormatted || 'temp caches'}`
      });
    }
    return res;
  }));
  ipcMain.handle('cleaner:analyzeDismStore', ipcValidator.safeHandler('cleaner:analyzeDismStore', async () => await cleaner.analyzeDismComponentStore({ timeoutMs: cleaner.DEFAULT_DISM_ANALYZE_TIMEOUT_MS })));

  // Network
  ipcMain.handle('network:flushDns', ipcValidator.safeHandler('network:flushDns', async () => {
    const res = await network.flushDnsCache();
    if (res?.success) {
      healthWizard.recordMaintenanceCompletion('flush_dns', app.getPath('userData'), {
        note: 'DNS resolver cache flushed'
      });
    }
    return res;
  }));
  ipcMain.handle('network:releaseRenewIp', ipcValidator.safeHandler('network:releaseRenewIp', async () => await network.releaseAndRenewIp()));
  ipcMain.handle('network:resetWinsock', ipcValidator.safeHandler('network:resetWinsock', async () => await network.resetWinsock()));
  ipcMain.handle('network:resetTcpIp', ipcValidator.safeHandler('network:resetTcpIp', async () => await network.resetTcpIp()));
  ipcMain.handle('network:clearArp', ipcValidator.safeHandler('network:clearArp', async () => await network.clearArpCache()));
  ipcMain.handle('network:resetFirewall', ipcValidator.safeHandler('network:resetFirewall', async () => await network.resetFirewall()));
  ipcMain.handle('network:restartAdapter', ipcValidator.guard('network:restartAdapter', async (e, name) => await network.restartAdapter(name)));
  ipcMain.handle('network:getAdapters', ipcValidator.safeHandler('network:getAdapters', async () => await network.getNetworkAdapters()));
  ipcMain.handle('network:getPublicIp', ipcValidator.safeHandler('network:getPublicIp', async () => await network.getPublicIp()));
  ipcMain.handle('network:runPing', ipcValidator.guard('network:runPing', async (e, host, count) => await network.runPing(host, count)));
  ipcMain.handle('network:getActiveConnections', ipcValidator.guard('network:getActiveConnections', async (e, options) => await network.getActiveConnections({ ...(options || {}), userDataPath: app.getPath('userData') })));
  ipcMain.handle('network:killProcess', ipcValidator.guard('network:killProcess', async (e, pid) => await network.killProcess(pid)));
  ipcMain.handle('network:getSecurityPolicy', ipcValidator.safeHandler('network:getSecurityPolicy', () => network.getSecurityPolicy(app.getPath('userData'))));
  ipcMain.handle('network:blockProcess', ipcValidator.guard('network:blockProcess', async (e, target) => {
    const res = await network.blockProcess(target, app.getPath('userData'));
    syncGuardTimer();
    return res;
  }));
  ipcMain.handle('network:unblockProcess', ipcValidator.guard('network:unblockProcess', async (e, target) => {
    const res = await network.unblockProcess(target, app.getPath('userData'));
    syncGuardTimer();
    return res;
  }));
  ipcMain.handle('network:markFalsePositive', ipcValidator.guard('network:markFalsePositive', async (e, target) => await network.markFalsePositive(target, app.getPath('userData'))));
  ipcMain.handle('network:revokeFalsePositive', ipcValidator.guard('network:revokeFalsePositive', (e, idOrTarget) => network.revokeTrustedFalsePositive(idOrTarget, app.getPath('userData'))));
  ipcMain.handle('network:getLiveBandwidth', ipcValidator.safeHandler('network:getLiveBandwidth', () => bandwidth.getLatest()));
  ipcMain.handle('network:setAppBandwidthWatch', ipcValidator.guard('network:setAppBandwidthWatch', (_e, active) => {
    appBandwidthWatch = Boolean(active);
    syncBackgroundMonitors();
    return bandwidth.getLatestAppBandwidth();
  }));
  ipcMain.handle('network:getAppBandwidth', ipcValidator.safeHandler('network:getAppBandwidth', () => bandwidth.getLatestAppBandwidth()));

  // Speedtest Engine
  ipcMain.handle('speedtest:run', ipcValidator.guard('speedtest:run', async (_e, options) => {
    const safeOpts = options && typeof options === 'object' ? {
      providerId: typeof options.providerId === 'string' ? options.providerId : 'auto',
      endpointId: typeof options.endpointId === 'string' ? options.endpointId : '',
      customEndpoint: typeof options.customEndpoint === 'string' ? options.customEndpoint : '',
      allowLocalLan: Boolean(options.allowLocalLan)
    } : {};
    return await speedtest.runSpeedtest(app.getPath('userData'), (progress) => {
      try {
        mainWindow?.webContents?.send('speedtest:progress', progress);
      } catch {}
    }, safeOpts);
  }));
  ipcMain.handle('speedtest:getProviders', ipcValidator.safeHandler('speedtest:getProviders', () => speedtest.getSpeedtestProviders()));
  ipcMain.handle('speedtest:abort', ipcValidator.safeHandler('speedtest:abort', () => speedtest.abortSpeedtest()));
  ipcMain.handle('speedtest:getHistory', ipcValidator.safeHandler('speedtest:getHistory', () => speedtest.getSpeedtestHistory(app.getPath('userData'))));
  ipcMain.handle('speedtest:clearHistory', ipcValidator.safeHandler('speedtest:clearHistory', () => speedtest.clearSpeedtestHistory(app.getPath('userData'))));

  // DNS & Security Verifier
  ipcMain.handle('dns:getPresets', ipcValidator.safeHandler('dns:getPresets', () => dns.PRESETS));
  ipcMain.handle('dns:getBenchmarkDnsList', ipcValidator.safeHandler('dns:getBenchmarkDnsList', () => dns.BENCHMARK_DNS_SERVERS));
  ipcMain.handle('dns:loadCustomProfiles', ipcValidator.safeHandler('dns:loadCustomProfiles', () => dns.loadCustomProfiles(app.getPath('userData'))));
  ipcMain.handle('dns:saveCustomProfiles', ipcValidator.guard('dns:saveCustomProfiles', (e, profiles) => dns.saveCustomProfiles(profiles, app.getPath('userData'))));
  ipcMain.handle('dns:syncNextDnsLinkedIp', ipcValidator.guard('dns:syncNextDnsLinkedIp', async (e, url) => await dns.syncNextDnsLinkedIp(url)));
  ipcMain.handle('dns:setDns', ipcValidator.guard('dns:setDns', async (e, adapterName, ipv4, ipv6, options) => await dns.setDnsServers(adapterName, ipv4, ipv6, { ...(options && typeof options === 'object' ? options : {}), userDataPath: app.getPath('userData') })));
  ipcMain.handle('dns:revertToDefaultDns', ipcValidator.guard('dns:revertToDefaultDns', async (e, adapterName, options) => {
    const safeOptions = options && typeof options === 'object' ? { family: options.family } : {};
    return await dns.revertToDefaultDns(adapterName, { ...safeOptions, userDataPath: app.getPath('userData') });
  }));
  ipcMain.handle('dns:getCurrentDns', ipcValidator.guard('dns:getCurrentDns', async (e, adapterName) => await dns.getCurrentDns(adapterName, app.getPath('userData'))));
  ipcMain.handle('dns:runLeakTest', ipcValidator.guard('dns:runLeakTest', async (e, adapterName) => await dnsVerifier.runDnsLeakTest(adapterName, app.getPath('userData'))));

  // System Restore, Checkpoint History & Atomic Config Ledger
  ipcMain.handle('system:getRestorePoints', ipcValidator.safeHandler('system:getRestorePoints', async () => await restorePoint.getRestorePoints()));
  ipcMain.handle('system:createRestorePoint', ipcValidator.guard('system:createRestorePoint', async (e, desc) => {
    const res = await restorePoint.createRestorePoint(desc);
    if (res?.success || res?.throttledByFrequencyCap) {
      healthWizard.recordMaintenanceCompletion('create_restore_point', app.getPath('userData'), {
        note: res?.throttledByFrequencyCap ? 'Recent checkpoint verified (24h cap)' : 'Restore checkpoint ready'
      });
    }
    return res;
  }));
  ipcMain.handle('system:openSystemRestoreWizard', ipcValidator.safeHandler('system:openSystemRestoreWizard', async () => await restorePoint.openSystemRestoreWizard()));
  ipcMain.handle('system:getActionHistory', ipcValidator.safeHandler('system:getActionHistory', () => restorePoint.getActionHistory(app.getPath('userData'))));
  ipcMain.handle('system:recordActionCheckpoint', ipcValidator.guard('system:recordActionCheckpoint', (e, entry) => restorePoint.recordActionCheckpoint(entry, app.getPath('userData'))));
  ipcMain.handle('ledger:getSuiteConfigLedger', ipcValidator.safeHandler('ledger:getSuiteConfigLedger', () => configLedger.getSuiteConfigLedger(app.getPath('userData'))));
  ipcMain.handle('ledger:revertLedgerEntry', ipcValidator.guard('ledger:revertLedgerEntry', async (_e, id) => await configLedger.revertLedgerEntry(id, { userDataPath: app.getPath('userData') })));
  ipcMain.handle('ledger:revertAllSuiteChanges', ipcValidator.guard('ledger:revertAllSuiteChanges', async (_e, options) => await configLedger.revertAllSuiteChanges({
    dryRun: Boolean(options && typeof options === 'object' && options.dryRun),
    userDataPath: app.getPath('userData')
  })));

  // Optimizer & Gaming Mode
  ipcMain.handle('optimizer:getStartupPrograms', ipcValidator.safeHandler('optimizer:getStartupPrograms', async () => await optimizer.getStartupPrograms()));
  ipcMain.handle('optimizer:removeStartupProgram', ipcValidator.guard('optimizer:removeStartupProgram', async (e, name, location) => await optimizer.removeStartupProgram(name, location, { userDataPath: app.getPath('userData') })));
  ipcMain.handle('optimizer:setStartupProgramEnabled', ipcValidator.guard('optimizer:setStartupProgramEnabled', async (e, name, location, enabled) => await optimizer.setStartupProgramEnabled(name, location, enabled, { userDataPath: app.getPath('userData') })));
  ipcMain.handle('optimizer:scheduleDelayedStartup', ipcValidator.guard('optimizer:scheduleDelayedStartup', async (e, name, location, command, delaySeconds) => await optimizer.scheduleDelayedStartupLaunch(name, location, command, delaySeconds, { userDataPath: app.getPath('userData') })));
  ipcMain.handle('optimizer:cancelDelayedStartup', ipcValidator.guard('optimizer:cancelDelayedStartup', async (e, name, location) => await optimizer.cancelDelayedStartupLaunch(name, location, { userDataPath: app.getPath('userData') })));
  ipcMain.handle('optimizer:getOverviewSnapshot', ipcValidator.safeHandler('optimizer:getOverviewSnapshot', async () => await optimizer.getOverviewSnapshot()));
  ipcMain.handle('optimizer:getServicesStatus', ipcValidator.safeHandler('optimizer:getServicesStatus', async () => await optimizer.getServicesStatus()));
  ipcMain.handle('optimizer:setServiceMode', ipcValidator.guard('optimizer:setServiceMode', async (e, name, mode) => await optimizer.setServiceMode(name, mode, { userDataPath: app.getPath('userData') })));
  ipcMain.handle('optimizer:flushRamWorkingSet', ipcValidator.safeHandler('optimizer:flushRamWorkingSet', async () => {
    const res = await optimizer.flushRamWorkingSet();
    if (res?.success) {
      healthWizard.recordMaintenanceCompletion('trim_ram', app.getPath('userData'), {
        note: `Reclaimed ${res.freedFormatted || 'idle RAM'}`
      });
    }
    return res;
  }));
  ipcMain.handle('optimizer:getRamTrimGuidance', ipcValidator.safeHandler('optimizer:getRamTrimGuidance', async () => {
    const profile = await rigProfile.getRigProfile().catch(() => null);
    return optimizer.getRamTrimGuidance(profile);
  }));
  ipcMain.handle('optimizer:getDriveSpace', ipcValidator.safeHandler('optimizer:getDriveSpace', async () => await optimizer.getDriveSpace()));
  ipcMain.handle('optimizer:getDebloaterTweaks', ipcValidator.safeHandler('optimizer:getDebloaterTweaks', async () => await optimizer.getDebloaterTweaks()));
  ipcMain.handle('optimizer:setDebloaterTweak', ipcValidator.guard('optimizer:setDebloaterTweak', async (e, id, enable) => await optimizer.setDebloaterTweak(id, enable, { userDataPath: app.getPath('userData') })));
  ipcMain.handle('optimizer:getGamingUltraModeStatus', ipcValidator.safeHandler('optimizer:getGamingUltraModeStatus', async () => await optimizer.getGamingUltraModeStatus()));
  ipcMain.handle('optimizer:setGamingUltraMode', ipcValidator.guard('optimizer:setGamingUltraMode', async (e, enable) => {
    const res = await optimizer.setGamingUltraMode(enable, { userDataPath: app.getPath('userData') });
    refreshSystemTuneStateAsync(true);
    return res;
  }));

  // Scheduler (Automated Silent Maintenance Task)
  ipcMain.handle('scheduler:getStatus', ipcValidator.safeHandler('scheduler:getStatus', async () => await scheduler.getScheduledTaskStatus(scheduler.TASK_NAME, { userDataPath: app.getPath('userData') })));
  ipcMain.handle('scheduler:create', ipcValidator.guard('scheduler:create', async (e, freq, time) => {
    const res = await scheduler.createScheduledTask(freq, time, scheduler.TASK_NAME, { userDataPath: app.getPath('userData') });
    syncMaintenancePollTimer();
    return res;
  }));
  ipcMain.handle('scheduler:runNow', ipcValidator.safeHandler('scheduler:runNow', async () => {
    const res = await scheduler.runScheduledTaskNow(scheduler.TASK_NAME, { userDataPath: app.getPath('userData') });
    if (res?.success && res.lastSummary) {
      try { maintenanceRunNotifier?.notifySummary?.(res.lastSummary, { manual: true }); } catch {}
    }
    return res;
  }));
  ipcMain.handle('scheduler:remove', ipcValidator.safeHandler('scheduler:remove', async () => {
    const res = await scheduler.removeScheduledTask(scheduler.TASK_NAME, { userDataPath: app.getPath('userData') });
    syncMaintenancePollTimer();
    return res;
  }));

  // Tools & Revo-Style Uninstaller
  const sendUninstallProgress = (payload) => {
    try {
      mainWindow?.webContents?.send('tools:uninstallProgress', payload);
    } catch {}
  };
  ipcMain.handle('tools:getInstalledApplications', ipcValidator.guard('tools:getInstalledApplications', async (_e, forceRefresh) => await tools.getInstalledApplications(Boolean(forceRefresh))));
  ipcMain.handle('tools:getApplicationIcons', ipcValidator.guard('tools:getApplicationIcons', async (e, apps) => await tools.getApplicationIcons(apps)));
  ipcMain.handle('tools:uninstallApplication', ipcValidator.guard('tools:uninstallApplication', async (e, name, str) => await tools.uninstallApplication(name, str)));
  ipcMain.handle('tools:inspectApplicationPreUninstall', ipcValidator.guard('tools:inspectApplicationPreUninstall', async (e, appObj) => await tools.inspectApplicationPreUninstall(appObj)));
  ipcMain.handle('tools:closeApplicationProcesses', ipcValidator.guard('tools:closeApplicationProcesses', async (e, pids) => await tools.closeApplicationProcesses(pids)));
  ipcMain.handle('tools:runNativeUninstaller', ipcValidator.guard('tools:runNativeUninstaller', async (e, appObj, opts) => await tools.runNativeUninstaller(appObj, opts, sendUninstallProgress)));
  ipcMain.handle('tools:skipWaitingNativeUninstaller', ipcValidator.safeHandler('tools:skipWaitingNativeUninstaller', () => tools.skipWaitingNativeUninstaller()));
  ipcMain.handle('tools:scanApplicationLeftovers', ipcValidator.guard('tools:scanApplicationLeftovers', async (e, appObj, mode) => await tools.scanApplicationLeftovers(appObj, mode, sendUninstallProgress)));
  ipcMain.handle('tools:deleteApplicationLeftovers', ipcValidator.guard('tools:deleteApplicationLeftovers', async (e, payload) => await tools.deleteApplicationLeftovers(payload, sendUninstallProgress)));
  ipcMain.handle('tools:verifyApplicationRemoved', ipcValidator.guard('tools:verifyApplicationRemoved', async (e, appObj) => await tools.verifyApplicationRemoved(appObj)));
  ipcMain.handle('tools:scanEmptyDirsAndBrokenShortcuts', ipcValidator.safeHandler('tools:scanEmptyDirsAndBrokenShortcuts', async () => await tools.scanEmptyDirsAndBrokenShortcuts()));
  ipcMain.handle('tools:cleanEmptyDirsAndBrokenShortcuts', ipcValidator.guard('tools:cleanEmptyDirsAndBrokenShortcuts', async (e, paths) => await tools.cleanEmptyDirsAndBrokenShortcuts(paths)));
  const sendStorageScanProgress = (payload) => {
    try {
      mainWindow?.webContents?.send('tools:storageScanProgress', payload);
    } catch {}
  };
  ipcMain.handle('tools:getLargeFiles', ipcValidator.guard('tools:getLargeFiles', async (e, minSize, options) => {
    const opts = options && typeof options === 'object' ? { ...options } : (typeof options === 'string' && options ? { rootPath: options } : {});
    opts.onProgress = sendStorageScanProgress;
    return await tools.getLargeFiles(minSize, opts);
  }));
  ipcMain.handle('tools:deleteFileSafely', ipcValidator.guard('tools:deleteFileSafely', async (e, filePath, options) => await tools.deleteFileSafely(filePath, options || { mode: 'recycle' })));
  ipcMain.handle('tools:deleteFilePermanently', ipcValidator.guard('tools:deleteFilePermanently', async (e, filePath) => await tools.deleteFilePermanently(filePath)));
  ipcMain.handle('tools:showItemInFolder', ipcValidator.guard('tools:showItemInFolder', (e, filePath) => {
    if (filePath && fs.existsSync(filePath)) {
      shell.showItemInFolder(path.resolve(filePath));
      return { success: true };
    }
    return { success: false };
  }));
  ipcMain.handle('tools:findDuplicateFiles', ipcValidator.guard('tools:findDuplicateFiles', async (e, folder, options) => {
    const opts = options && typeof options === 'object' ? { ...options } : {};
    opts.onProgress = sendStorageScanProgress;
    return await tools.findDuplicateFiles(folder, opts);
  }));
  ipcMain.handle('tools:abortStorageScan', ipcValidator.safeHandler('tools:abortStorageScan', () => tools.abortActiveStorageScan()));
  ipcMain.handle('tools:getWifiProfilesAndKey', ipcValidator.guard('tools:getWifiProfilesAndKey', async (_e, forceRefresh) => await tools.getWifiProfilesAndKey(Boolean(forceRefresh))));
  ipcMain.handle('tools:revealWifiKey', ipcValidator.guard('tools:revealWifiKey', async (_e, ssid) => await tools.revealWifiKey(ssid)));

  // Winget Outdated-App Scanner & Silent Updater
  const sendWingetProgress = (payload) => {
    try {
      mainWindow?.webContents?.send('tools:wingetProgress', payload);
    } catch {}
  };
  ipcMain.handle('tools:checkWingetAvailable', ipcValidator.safeHandler('tools:checkWingetAvailable', async () => await wingetUpdater.checkWingetAvailable()));
  ipcMain.handle('tools:scanOutdatedApps', ipcValidator.safeHandler('tools:scanOutdatedApps', async () => await wingetUpdater.scanOutdatedApps()));
  ipcMain.handle('tools:getPackageReleaseNotesUrl', ipcValidator.guard('tools:getPackageReleaseNotesUrl', async (_e, packageId) => {
    return await wingetUpdater.getPackageReleaseNotesUrl(packageId);
  }));
  ipcMain.handle('tools:openExternalUrl', ipcValidator.guard('tools:openExternalUrl', async (_e, url) => {
    try {
      const parsed = new URL(String(url || '').trim());
      if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
        return { success: false, error: 'Only http and https URLs are permitted.' };
      }
      await shell.openExternal(parsed.toString());
      return { success: true };
    } catch (err) {
      return { success: false, error: err?.message || 'Failed to open external URL.' };
    }
  }));
  ipcMain.handle('tools:updateWingetPackage', ipcValidator.guard('tools:updateWingetPackage', async (_e, id, options) => {
    const safeOpts = options && typeof options === 'object'
      ? {
          ...(typeof options.interactive === 'boolean' ? { interactive: options.interactive } : {}),
          name: typeof options.name === 'string' ? options.name : '',
          version: typeof options.version === 'string' ? options.version : '',
          available: typeof options.available === 'string' ? options.available : '',
          ...(typeof options.source === 'string' && options.source.trim() ? { source: options.source.trim() } : {}),
          isBatch: Boolean(options.isBatch),
          confirmHoldOff: Boolean(options.confirmHoldOff)
        }
      : {};
    return await wingetUpdater.updateWingetPackage(id, safeOpts, sendWingetProgress);
  }));
  ipcMain.handle('tools:abortWingetUpdate', ipcValidator.safeHandler('tools:abortWingetUpdate', () => wingetUpdater.abortWingetUpdate()));

  // AppStore Catalog, Directory Picker, Custom/Default Path Install & 1-Click Runtime Packs
  ipcMain.handle('appstore:getCatalog', ipcValidator.safeHandler('appstore:getCatalog', () => appstore.getCatalog()));
  ipcMain.handle('appstore:pickInstallDirectory', ipcValidator.safeHandler('appstore:pickInstallDirectory', async () => {
    try {
      const result = await dialog.showOpenDialog(mainWindow, {
        title: 'Choose Installation Folder',
        properties: ['openDirectory', 'createDirectory']
      });
      if (result.canceled || !result.filePaths || result.filePaths.length === 0) {
        return { canceled: true, path: '' };
      }
      const picked = result.filePaths[0];
      const check = appstore.validateCustomInstallPath(picked);
      if (!check.valid) {
        return { canceled: false, valid: false, path: picked, error: check.error };
      }
      return { canceled: false, valid: true, path: check.normalized };
    } catch (err) {
      return { canceled: true, path: '', error: err?.message || 'Failed to open directory picker.' };
    }
  }));
  ipcMain.handle('appstore:installApp', ipcValidator.guard('appstore:installApp', async (_e, payload) => {
    return await appstore.installCatalogApp(payload, sendWingetProgress);
  }));
  ipcMain.handle('appstore:installRuntimesPack', ipcValidator.guard('appstore:installRuntimesPack', async (_e, packId) => {
    return await appstore.installRuntimesPack(packId || 'all', sendWingetProgress);
  }));
  voiceAudioHost = createVoiceAudioWindowController({
    getUserDataPath: () => userDataDir,
    getDistDir: () => path.join(__dirname, '..', 'dist'),
    onHostEvent: (payload) => {
      if (payload?.type === 'started') {
        voiceStudioActive = true;
        syncVoiceHotkeys();
        syncTrayHibernation();
      } else if (payload?.type === 'stopped') {
        voiceStudioActive = false;
        syncVoiceHotkeys();
        syncTrayHibernation();
      }
      if (mainWindow && !mainWindow.isDestroyed() && mainWindow.webContents && !mainWindow.webContents.isDestroyed()) {
        try { mainWindow.webContents.send('audio:hostEvent', payload); } catch {}
      }
    }
  });

  ipcMain.handle('audio:setStudioActive', ipcValidator.guard('audio:setStudioActive', async (_e, active) => {
    voiceStudioActive = Boolean(active);
    syncTrayHibernation();
    const registered = syncVoiceHotkeys();
    // Always keep mainWindow backgroundThrottling: true so hidden tray UI uses ~0% GPU/CPU.
    // Real-time audio lives inside the isolated bare audio-only BrowserWindow when active.
    return { ok: true, active: voiceStudioActive, hotkeys: registered, audioHostAlive: Boolean(voiceAudioHost?.isHostAlive?.()) };
  }));
  ipcMain.handle('audio:hostCommand', ipcValidator.guard('audio:hostCommand', async (_e, command) => {
    if (!voiceAudioHost) return { ok: false, error: 'Audio host controller unavailable.' };
    if (command.type === 'start') {
      const res = await voiceAudioHost.sendCommand(command);
      if (res.ok) {
        await voiceAudioHost.sendCommand({ type: 'want_meters', enabled: isMainWindowVisible() });
      }
      return res;
    }
    const res = await voiceAudioHost.sendCommand(command);
    if (command.type === 'stop') {
      voiceStudioActive = false;
      syncVoiceHotkeys();
      syncTrayHibernation();
    }
    return res;
  }));
  ipcMain.handle('audio:getResourceUsage', ipcValidator.guard('audio:getResourceUsage', async () => {
    try {
      const metrics = typeof app.getAppMetrics === 'function' ? app.getAppMetrics() : [];
      const hostPid = voiceAudioHost?.getHostPid?.() || null;
      const uiPid = mainWindow && !mainWindow.isDestroyed() ? mainWindow.webContents?.getOSProcessId?.() : null;
      let totalCpu = 0;
      let totalRamKb = 0;
      let audioHostCpu = 0;
      let audioHostRamKb = 0;
      let uiCpu = 0;
      let uiRamKb = 0;
      let gpuCpu = 0;
      let gpuRamKb = 0;
      for (const m of metrics) {
        const cpu = Number(m?.cpu?.percentCPUUsage) || 0;
        const ramKb = Number(m?.memory?.workingSetSize) || 0;
        totalCpu += cpu;
        totalRamKb += ramKb;
        if (hostPid && m.pid === hostPid) {
          audioHostCpu += cpu;
          audioHostRamKb += ramKb;
        } else if (uiPid && m.pid === uiPid) {
          uiCpu += cpu;
          uiRamKb += ramKb;
        } else if (m.type === 'GPU') {
          gpuCpu += cpu;
          gpuRamKb += ramKb;
        }
      }
      const round1 = (v) => Math.round(v * 10) / 10;
      const hwGpu = hardware.getLatest?.()?.gpuUsage;
      return {
        ok: true,
        inTray: !isMainWindowVisible(),
        voiceStudioActive,
        audioHostAlive: Boolean(voiceAudioHost?.isHostAlive?.()),
        totalCpuPct: round1(totalCpu),
        totalRamMb: Math.round(totalRamKb / 1024),
        audioHostCpuPct: round1(audioHostCpu),
        audioHostRamMb: Math.round(audioHostRamKb / 1024),
        uiCpuPct: round1(uiCpu),
        uiRamMb: Math.round(uiRamKb / 1024),
        gpuProcessCpuPct: round1(gpuCpu),
        gpuProcessRamMb: Math.round(gpuRamKb / 1024),
        systemGpuPct: Number.isFinite(Number(hwGpu)) ? Math.round(Number(hwGpu)) : null,
        processCount: metrics.length,
        budget: {
          trayCpuMax: 3,
          trayGpuMax: 1,
          trayExtraRamMax: 150,
          openCpuMax: 8,
          openGpuMax: 10
        }
      };
    } catch (err) {
      return { ok: false, error: err?.message || 'Could not read app resource metrics.' };
    }
  }));
  ipcMain.handle('audio:saveWavFile', ipcValidator.guard('audio:saveWavFile', async (_e, payload) => {
    try {
      const buf = Buffer.from(payload.base64, 'base64');
      if (buf.length <= 44 || buf.length > 26_214_400) {
        return { ok: false, error: 'WAV recording is empty or exceeds the 25 MB limit.' };
      }
      if (buf.toString('ascii', 0, 4) !== 'RIFF' || buf.toString('ascii', 8, 12) !== 'WAVE') {
        return { ok: false, error: 'Buffer is not a valid RIFF/WAVE file.' };
      }
      const dataChunkSize = buf.readUInt32LE(40);
      const byteRate = buf.readUInt32LE(28) || 96000;
      if (dataChunkSize < 960 || buf.length < 44 + Math.min(dataChunkSize, 960)) {
        return { ok: false, error: 'WAV recording contains no usable audio samples.' };
      }
      const durationSec = Math.round((dataChunkSize / byteRate) * 100) / 100;
      const safeName = payload.filename.endsWith('.wav') ? payload.filename : `${payload.filename}.wav`;
      const dialogOpts = {
        title: 'Export Voice Studio WAV',
        defaultPath: path.join(app.getPath('downloads'), safeName),
        filters: [{ name: 'WAV Audio (PCM16)', extensions: ['wav'] }]
      };
      const saveRes = mainWindow && !mainWindow.isDestroyed()
        ? await dialog.showSaveDialog(mainWindow, dialogOpts)
        : await dialog.showSaveDialog(dialogOpts);
      if (saveRes.canceled || !saveRes.filePath) {
        return { ok: true, canceled: true, filePath: '' };
      }
      fs.writeFileSync(saveRes.filePath, buf);
      return { ok: true, canceled: false, filePath: saveRes.filePath, bytes: buf.length, durationSec };
    } catch (err) {
      return { ok: false, error: err?.message || 'Could not save WAV file.' };
    }
  }));
  ipcMain.handle('audio:saveVoiceReport', ipcValidator.guard('audio:saveVoiceReport', async (_e, payload) => {
    try {
      const metrics = typeof app.getAppMetrics === 'function' ? app.getAppMetrics() : [];
      const hostPid = voiceAudioHost?.getHostPid?.() || null;
      const reportObj = {
        ...payload,
        schema: 'skullneel-voice-report-v1',
        exportedAt: new Date().toISOString(),
        appVersion: app.getVersion(),
        platform: process.platform,
        arch: process.arch,
        appMetrics: metrics.map((m) => ({
          type: m.type,
          role: hostPid && m.pid === hostPid ? 'voice_audio_host' : m.type.toLowerCase(),
          cpuPct: Math.round((Number(m?.cpu?.percentCPUUsage) || 0) * 10) / 10,
          ramMb: Math.round((Number(m?.memory?.workingSetSize) || 0) / 1024)
        }))
      };
      const safeJson = sanitizeDiagnosticText(JSON.stringify(reportObj, null, 2));
      const dialogOpts = {
        title: 'Export Voice Studio Diagnostic Report',
        defaultPath: path.join(app.getPath('downloads'), `voice-studio-report-${Date.now()}.json`),
        filters: [{ name: 'JSON Report', extensions: ['json'] }]
      };
      const saveRes = mainWindow && !mainWindow.isDestroyed()
        ? await dialog.showSaveDialog(mainWindow, dialogOpts)
        : await dialog.showSaveDialog(dialogOpts);
      if (saveRes.canceled || !saveRes.filePath) {
        return { ok: true, canceled: true, filePath: '' };
      }
      fs.writeFileSync(saveRes.filePath, safeJson, 'utf8');
      return { ok: true, canceled: false, filePath: saveRes.filePath };
    } catch (err) {
      return { ok: false, error: err?.message || 'Could not save voice diagnostic report.' };
    }
  }));
  ipcMain.handle('audio:setHotkeys', ipcValidator.guard('audio:setHotkeys', async (_e, enabled) => {
    voiceHotkeysEnabled = Boolean(enabled);
    const registered = syncVoiceHotkeys();
    return { ok: true, enabled: voiceHotkeysEnabled, hotkeys: registered };
  }));

  // Extended Modular Routes: Hardware Health, Disk Visualizer, Crash Doctor, Power/Wake Inspector, Update/Driver Advisor, Live Game Profile Watcher, Frame Analytics, Route Diagnostics, Health Wizard, Profile Backup, Browser Extensions, NextDNS Auto-Refresh
  const extendedRuntime = registerExtendedIpcRoutes({
    ipcMain,
    ipcValidator,
    app,
    isSmokeTest,
    getMainWindow: () => mainWindow,
    getTrayManager: () => trayManager,
    enrichStatsForOverlay,
    syncBackgroundMonitors,
    refreshSystemTuneState: (force = true) => refreshSystemTuneStateAsync(force),
    setTuneTransitionState,
    deps: {
      systemInfo,
      cleaner,
      network,
      dns,
      optimizer,
      restorePoint,
      hardware,
      diskHealth,
      batteryHealth,
      crashDoctor,
      powerInspector,
      updateAdvisor,
      gameProfiles,
      healthWizard,
      profileBackup,
      extensionsAudit,
      overlay,
      trayModule
    }
  });
  activeGameProfileWatcher = extendedRuntime.gameProfileWatcher;
  activeLinkedIpRefresher = extendedRuntime.linkedIpRefresher;
  activeExtendedDestroy = extendedRuntime.destroy;

  // Sanitized Diagnostic Export (Clipboard & Save Dialog)
  ipcMain.handle('diagnostics:buildReport', ipcValidator.guard('diagnostics:buildReport', async (_e, options) => {
    const safeOpts = options && typeof options === 'object' ? options : {};
    const format = safeOpts.format === 'json' ? 'json' : 'markdown';
    const includePublicIp = Boolean(safeOpts.includePublicIp);
    const copyToClipboard = safeOpts.copyToClipboard !== false;

    const result = await diagnosticsExport.generateDiagnosticReport({
      format,
      includePublicIp,
      userDataPath: app.getPath('userData')
    });
    if (copyToClipboard && result.content) {
      clipboard.writeText(result.content);
    }
    return {
      ...result,
      copiedToClipboard: copyToClipboard
    };
  }));

  ipcMain.handle('diagnostics:exportReport', ipcValidator.guard('diagnostics:exportReport', async (_e, options) => {
    const safeOpts = options && typeof options === 'object' ? options : {};
    const preferredFormat = safeOpts.format === 'json' ? 'json' : 'markdown';
    const includePublicIp = Boolean(safeOpts.includePublicIp);
    const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
    const defaultExt = preferredFormat === 'json' ? 'json' : 'md';
    const defaultPath = path.join(app.getPath('documents') || app.getPath('desktop') || app.getPath('userData'), `SkullNeel-Diagnostics-${stamp}.${defaultExt}`);

    const dialogOpts = {
      title: 'Export Sanitized Diagnostic Report',
      defaultPath,
      filters: preferredFormat === 'json'
        ? [
            { name: 'JSON Diagnostic Report (*.json)', extensions: ['json'] },
            { name: 'Markdown Report (*.md)', extensions: ['md'] }
          ]
        : [
            { name: 'Markdown Report (*.md)', extensions: ['md'] },
            { name: 'JSON Diagnostic Report (*.json)', extensions: ['json'] }
          ]
    };

    const saveRes = mainWindow && !mainWindow.isDestroyed()
      ? await dialog.showSaveDialog(mainWindow, dialogOpts)
      : await dialog.showSaveDialog(dialogOpts);

    if (saveRes.canceled || !saveRes.filePath) {
      return { success: true, canceled: true };
    }

    const chosenExt = path.extname(saveRes.filePath).toLowerCase();
    const resolvedFormat = chosenExt === '.json' ? 'json' : (chosenExt === '.md' ? 'markdown' : preferredFormat);
    const generated = await diagnosticsExport.generateDiagnosticReport({
      format: resolvedFormat,
      includePublicIp,
      userDataPath: app.getPath('userData')
    });

    await fs.promises.writeFile(saveRes.filePath, generated.content, 'utf8');
    return {
      success: true,
      canceled: false,
      filePath: saveRes.filePath,
      format: resolvedFormat,
      includePublicIp
    };
  }));

  // Strictly Stable-Only Self-Updater & Offline Changelog
  ipcMain.handle('updater:check', ipcValidator.guard('updater:check', async (_e, options) => {
    const manual = Boolean(options && typeof options === 'object' && options.manual);
    return await runStableUpdateCheck({ manual });
  }));

  ipcMain.handle('updater:getStatus', ipcValidator.safeHandler('updater:getStatus', () => {
    const s = trayModule.loadSettings();
    const state = updater.getUpdaterState();
    return {
      ...state,
      error: state.error || lastInstallHandoffWarning || '',
      lastInstallHandoffWarning: lastInstallHandoffWarning || '',
      autoCheckUpdatesWeekly: s.autoCheckUpdatesWeekly !== false,
      lastUpdateCheckAt: s.lastUpdateCheckAt || '',
      lastNotifiedVersion: s.lastNotifiedVersion || '',
      lastSeenAppVersion: s.lastSeenAppVersion || ''
    };
  }));

  ipcMain.handle('updater:download', ipcValidator.guard('updater:download', async () => {
    if (isUpdateInstallInProgress) {
      return { success: false, error: 'An update installation is already in progress.' };
    }
    lastInstallHandoffWarning = '';
    showMainWindow();
    const sendProgress = (payload) => {
      try {
        mainWindow?.webContents?.send('updater:progress', payload);
      } catch {}
    };
    return await updater.downloadAndVerifyUpdate({
      userDataPath: app.getPath('userData'),
      onProgress: sendProgress
    });
  }));

  ipcMain.handle('updater:launchVerifiedInstaller', ipcValidator.guard('updater:launchVerifiedInstaller', async (_e, filePath, options) => {
    if (isUpdateInstallInProgress) {
      return { success: false, error: 'An update installation is already in progress.' };
    }
    lastInstallHandoffWarning = '';
    isUpdateInstallInProgress = true;
    showMainWindow({ pulseTopmost: true });
    const safeMode = (options && typeof options === 'object' && options.mode === 'silent') ? 'silent' : 'interactive';
    const currentState = updater.getUpdaterState();
    const targetVer = currentState?.verifiedVersion || currentState?.availableUpdate?.version || '';
    try {
      const res = await updater.launchVerifiedInstaller(filePath, {
        relaunchExePath: process.execPath,
        mode: safeMode,
        handoffLogPath: updater.getHandoffLogPath(app.getPath('userData'))
      });
      if (res && res.success) {
        if (targetVer) {
          trayModule.saveSettings({ pendingPostUpdateVersion: targetVer, _skipStartupSync: true });
        }
        const exitTimer = setTimeout(() => {
          shutdownApp({ releaseLock: true });
          app.exit(0);
        }, 300);
        exitTimer.unref?.();
      } else {
        isUpdateInstallInProgress = false;
      }
      return res;
    } catch (err) {
      isUpdateInstallInProgress = false;
      throw err;
    }
  }));

  ipcMain.handle('updater:oneClickUpdate', ipcValidator.guard('updater:oneClickUpdate', async (_e, options) => {
    if (isUpdateInstallInProgress) {
      return { success: false, error: 'An update installation is already in progress.' };
    }
    lastInstallHandoffWarning = '';
    isUpdateInstallInProgress = true;
    showMainWindow({ pulseTopmost: true });
    const safeMode = (options && typeof options === 'object' && options.mode === 'silent') ? 'silent' : 'interactive';
    const sendProgress = (payload) => {
      try {
        mainWindow?.webContents?.send('updater:progress', payload);
      } catch {}
    };
    try {
      const res = await updater.performOneClickUpdate({
        userDataPath: app.getPath('userData'),
        relaunchExePath: process.execPath,
        mode: safeMode,
        handoffLogPath: updater.getHandoffLogPath(app.getPath('userData')),
        onProgress: sendProgress
      });
      if (res && res.success) {
        if (res.version) {
          trayModule.saveSettings({ pendingPostUpdateVersion: res.version, _skipStartupSync: true });
        }
        const exitTimer = setTimeout(() => {
          shutdownApp({ releaseLock: true });
          app.exit(0);
        }, 300);
        exitTimer.unref?.();
      } else {
        isUpdateInstallInProgress = false;
      }
      return res;
    } catch (err) {
      isUpdateInstallInProgress = false;
      throw err;
    }
  }));

  ipcMain.handle('updater:getPostUpdateChangelog', ipcValidator.safeHandler('updater:getPostUpdateChangelog', () => {
    const s = trayModule.loadSettings();
    const curVer = updater.getCurrentAppVersion();
    const pendingVer = updater.normalizeVersionString(s.pendingPostUpdateVersion || '');
    const reachedPending = Boolean(pendingVer && updater.compareSemver(curVer, pendingVer) >= 0);
    return updater.getPostUpdateChangelog({
      currentVersion: curVer,
      lastSeenAppVersion: s.lastSeenAppVersion || '',
      settingsExisted: settingsExistedBeforeLaunch,
      forcePostUpdate: process.argv.includes('--post-update') || reachedPending
    });
  }));

  ipcMain.handle('updater:dismissPostUpdate', ipcValidator.safeHandler('updater:dismissPostUpdate', () => {
    const currentVer = updater.getCurrentAppVersion();
    const updated = trayModule.saveSettings({
      lastSeenAppVersion: currentVer,
      pendingPostUpdateVersion: '',
      _skipStartupSync: true
    });
    try {
      mainWindow?.webContents?.send('app:traySettingsChanged', updated);
    } catch {}
    return { success: true, lastSeenAppVersion: currentVer };
  }));

  // Floating Action Progress Widget (strictly sandboxed, zero idle RAM when destroyed)
  ipcMain.handle('progressWidget:update', ipcValidator.guard('progressWidget:update', (_e, payload) => {
    return progressWidget.update(payload);
  }));
  ipcMain.handle('progressWidget:restore', ipcValidator.safeHandler('progressWidget:restore', (e) => {
    const allowed = (mainWindow && !mainWindow.isDestroyed() && e?.sender === mainWindow.webContents) || progressWidget.isSender(e?.sender);
    if (!allowed) return { restored: false };
    progressWidget.destroy();
    showMainWindow();
    try {
      mainWindow?.webContents?.send('progressWidget:restoreRequested');
    } catch {}
    return { restored: true };
  }));
  ipcMain.handle('progressWidget:hide', ipcValidator.safeHandler('progressWidget:hide', (e) => {
    const allowed = (mainWindow && !mainWindow.isDestroyed() && e?.sender === mainWindow.webContents) || progressWidget.isSender(e?.sender);
    if (!allowed) return { visible: false };
    return progressWidget.destroy();
  }));

  // Universal Suite: LAN Device Scanner, Startup Watchdog, Windows Power Plans, Quick Rig Benchmark & Game Captures Manager
  ipcMain.handle('network:scanLanDevices', ipcValidator.safeHandler('network:scanLanDevices', async () => await universalSuite.scanLanDevices()));
  ipcMain.handle('optimizer:getStartupWatchdog', ipcValidator.safeHandler('optimizer:getStartupWatchdog', async () => {
    const current = await optimizer.getStartupPrograms().catch(() => []);
    return universalSuite.getStartupWatchdogStatus(current);
  }));
  ipcMain.handle('optimizer:saveStartupWatchdogBaseline', ipcValidator.safeHandler('optimizer:saveStartupWatchdogBaseline', async () => {
    const current = await optimizer.getStartupPrograms().catch(() => []);
    return universalSuite.saveStartupWatchdogBaseline(current);
  }));
  ipcMain.handle('system:listPowerPlans', ipcValidator.safeHandler('system:listPowerPlans', async () => await universalSuite.listPowerPlans()));
  ipcMain.handle('system:setActivePowerPlan', ipcValidator.guard('system:setActivePowerPlan', async (_e, guid) => await universalSuite.setActivePowerPlan(guid)));
  ipcMain.handle('benchmark:getState', ipcValidator.safeHandler('benchmark:getState', () => universalSuite.getRigBenchmarkState()));
  ipcMain.handle('benchmark:run', ipcValidator.safeHandler('benchmark:run', async () => await universalSuite.runQuickRigBenchmark()));
  ipcMain.handle('benchmark:saveBaseline', ipcValidator.guard('benchmark:saveBaseline', (_e, run) => universalSuite.saveRigBenchmarkBaseline(run)));
  ipcMain.handle('benchmark:clearHistory', ipcValidator.safeHandler('benchmark:clearHistory', () => universalSuite.clearRigBenchmarkHistory()));
  ipcMain.handle('storage:scanGameCaptures', ipcValidator.safeHandler('storage:scanGameCaptures', async () => await universalSuite.scanGameCaptures()));
  ipcMain.handle('storage:deleteGameCaptures', ipcValidator.guard('storage:deleteGameCaptures', async (_e, paths, opts) => await universalSuite.deleteGameCaptures(paths, opts || {})));
}
