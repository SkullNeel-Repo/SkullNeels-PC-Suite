const { app, Tray, Menu, nativeImage, Notification, BrowserWindow, ipcMain, screen } = require('electron');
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
const { computeHudPosition, fitHudWindowToSize, applyTopmostOverlayFlags, bumpOverlayTopmost, getNativeHwndString, resolveAppIconPaths, getAppNativeIcon, getPreferredWindowIcon } = require('./hud-layout');
const telemetryService = require('./engines/telemetry-service');

let trayInstance = null;
let trayRefreshTimer = null;
let trayWidgetWin = null;
let widgetResizeListener = null;
let widgetDisplayListener = null;
let trafficListener = null;
let cachedGamingActive = false;
let cachedIsAdmin = false;
let cachedTraffic = {
  downValue: '0',
  downUnit: 'B/s',
  downFormattedText: '0 B/s',
  upValue: '0',
  upUnit: 'B/s',
  upFormattedText: '0 B/s',
  sessionTotalText: '0 B',
  downMBps: 0,
  upMBps: 0,
  adapterLabel: 'Active NIC'
};
let activeWidgetTheme = 'forged-carbon';
let activeWidgetFontSize = 'medium';
let lastWidgetSentTheme = null;
let lastWidgetSentFont = null;
let widgetDomReady = false;
let cachedSettings = null;
let checkedAdminOnce = false;
let hasShownHideTip = false;
let startupSyncPromise = null;
let lastTrayTooltip = '';
let lastNetHudSig = '';
let lastNetBumpAt = 0;
let lastStateRefreshAt = 0;

const DEFAULT_SETTINGS = {
  closeToTray: true,
  runAtStartup: false,
  startMinimized: false,
  showTraySpeedWidget: true,
  showStatsOverlay: false,
  hudFontSize: 'medium',
  theme: 'forged-carbon'
};

function getSettingsPath() {
  return path.join(app.getPath('userData'), 'tray_settings.json');
}

function buildStartupTarget(startMinimized) {
  const appRoot = path.resolve(__dirname, '..');
  if (app.isPackaged) {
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
      app.setLoginItemSettings({ openAtLogin: false, path: process.execPath });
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

function normalizeHudFontSize(val, fallback = 'medium') {
  if (val === 'small') return 'medium';
  return ['medium', 'large', 'xlarge'].includes(val) ? val : fallback;
}

function loadSettings(forceReload = false) {
  if (cachedSettings && !forceReload) {
    return { ...cachedSettings };
  }

  let stored = { ...DEFAULT_SETTINGS };
  try {
    const file = getSettingsPath();
    if (fs.existsSync(file)) {
      const parsed = JSON.parse(fs.readFileSync(file, 'utf8'));
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        stored = { ...DEFAULT_SETTINGS, ...parsed };
      }
    }
  } catch {}

  stored.hudFontSize = normalizeHudFontSize(stored.hudFontSize, 'medium');
  cachedSettings = stored;
  return { ...stored };
}

function saveSettings(partial = {}) {
  if (!partial || typeof partial !== 'object' || Array.isArray(partial)) {
    partial = {};
  }
  const current = loadSettings();
  const next = {
    closeToTray: typeof partial.closeToTray === 'boolean' ? partial.closeToTray : current.closeToTray,
    runAtStartup: typeof partial.runAtStartup === 'boolean' ? partial.runAtStartup : current.runAtStartup,
    startMinimized: typeof partial.startMinimized === 'boolean' ? partial.startMinimized : current.startMinimized,
    showTraySpeedWidget: typeof partial.showTraySpeedWidget === 'boolean' ? partial.showTraySpeedWidget : current.showTraySpeedWidget,
    showStatsOverlay: typeof partial.showStatsOverlay === 'boolean' ? partial.showStatsOverlay : current.showStatsOverlay,
    hudFontSize: normalizeHudFontSize(partial.hudFontSize, normalizeHudFontSize(current.hudFontSize, 'medium')),
    theme: (typeof partial.theme === 'string' && partial.theme.trim()) ? partial.theme.trim() : current.theme
  };

  cachedSettings = next;

  try {
    fs.writeFileSync(getSettingsPath(), JSON.stringify(next, null, 2), 'utf8');
  } catch {}

  if (!partial._skipStartupSync && (typeof partial.runAtStartup === 'boolean' || typeof partial.startMinimized === 'boolean')) {
    syncWindowsLogonStartup(next).catch(() => {});
  }

  return next;
}

function resolveTrayIconPath() {
  return resolveAppIconPaths().best || '';
}

function notifyUser(title, body) {
  const iconPath = resolveTrayIconPath();
  // When running unpackaged (`electron .`), Windows Chromium NotificationPlatformBridge creates a fake `Electron.lnk`
  // in Start Menu; prefer the native tray balloon in dev so Start Menu stays clean while showing our exact title/icon.
  if (app.isPackaged) {
    try {
      if (Notification.isSupported()) {
        const n = new Notification({
          title,
          body,
          ...(iconPath ? { icon: iconPath } : {})
        });
        n.show();
        return;
      }
    } catch {}
  }

  try {
    if (trayInstance && !trayInstance.isDestroyed()) {
      trayInstance.displayBalloon({
        iconType: 'info',
        title,
        content: body
      });
      return;
    }
  } catch {}

  try {
    if (Notification.isSupported()) {
      const n = new Notification({
        title,
        body,
        ...(iconPath ? { icon: iconPath } : {})
      });
      n.show();
    }
  } catch {}
}

function notifyHideToTrayFirstTime() {
  if (hasShownHideTip) return;
  hasShownHideTip = true;
  try {
    trayInstance?.displayBalloon({
      iconType: 'info',
      title: "SkullNeel's PC Suite is running in System Tray",
      content: 'Click the tray icon anytime to reopen, or right-click for quick RAM Trim, Clean, Gaming Mode, and DNS controls.'
    });
  } catch {}
}

function createTrayManager({ getMainWindow, showMainWindow, onRequestQuit }) {
  const iconPath = resolveTrayIconPath();
  const iconImg = getAppNativeIcon() || (iconPath ? nativeImage.createFromPath(iconPath) : nativeImage.createEmpty());

  trayInstance = new Tray(iconImg);
  trayInstance.setToolTip("SkullNeel's PC Suite • Initializing Telemetry...");

  const emitToRenderer = (channel, payload) => {
    try {
      const win = getMainWindow();
      if (win && !win.isDestroyed()) {
        win.webContents.send(channel, payload);
      }
    } catch {}
  };

  const navigateAndShow = (tabId) => {
    showMainWindow();
    emitToRenderer('app:navigate', tabId);
  };

  const settingsInit = loadSettings();
  activeWidgetTheme = settingsInit.theme || 'forged-carbon';
  activeWidgetFontSize = settingsInit.hudFontSize || 'medium';

  const pushWidgetTraffic = (forceMeta = false, { remeasure = false } = {}) => {
    if (!trayWidgetWin || trayWidgetWin.isDestroyed() || !widgetDomReady) return;
    const wantWidget = Boolean(loadSettings().showTraySpeedWidget);
    let becameVisible = false;
    if (wantWidget && !trayWidgetWin.isVisible()) {
      applyTopmostOverlayFlags(trayWidgetWin);
      trayWidgetWin.showInactive();
      telemetryService.setHudHwnd('net', getNativeHwndString(trayWidgetWin));
      becameVisible = true;
    }
    const dl = String(cachedTraffic.downValue ?? '0');
    const dlUnit = String(cachedTraffic.downUnit || 'B/s');
    const ul = String(cachedTraffic.upValue ?? '0');
    const ulUnit = String(cachedTraffic.upUnit || 'B/s');
    const total = String(cachedTraffic.sessionTotalText || '0 B');
    const resolvedTheme = activeWidgetTheme || 'forged-carbon';
    const resolvedFont = activeWidgetFontSize || 'medium';
    const sig = `${resolvedTheme}|${resolvedFont}|${dl}|${dlUnit}|${ul}|${ulUnit}|${total}`;
    if (!forceMeta && !remeasure && !becameVisible && sig === lastNetHudSig) {
      return;
    }
    lastNetHudSig = sig;

    const payload = { dl, dlUnit, ul, ulUnit, total, ...(remeasure ? { remeasure: true } : {}) };
    if (forceMeta || becameVisible || resolvedTheme !== lastWidgetSentTheme) {
      payload.themeId = resolvedTheme;
      lastWidgetSentTheme = resolvedTheme;
    }
    if (forceMeta || becameVisible || resolvedFont !== lastWidgetSentFont) {
      payload.fontSize = resolvedFont;
      lastWidgetSentFont = resolvedFont;
    }
    try {
      trayWidgetWin.webContents.send('hud:netPayload', payload);
      const now = Date.now();
      if (trayWidgetWin.isVisible() && (becameVisible || forceMeta || (now - lastNetBumpAt) >= 5000)) {
        bumpOverlayTopmost(trayWidgetWin);
        lastNetBumpAt = now;
      }
    } catch {}
  };

  const ensureWidgetWindow = () => {
    if (trayWidgetWin && !trayWidgetWin.isDestroyed()) return trayWidgetWin;
    try {
      widgetDomReady = false;
      lastWidgetSentTheme = null;
      lastWidgetSentFont = null;
      lastNetHudSig = '';
      const initialBounds = computeHudPosition('bottom-left', 240, 39, { marginX: 10, marginY: 4 });

      const winIcon = getPreferredWindowIcon() || iconImg;
      trayWidgetWin = new BrowserWindow({
        ...initialBounds,
        frame: false,
        transparent: true,
        alwaysOnTop: true,
        skipTaskbar: true,
        resizable: false,
        focusable: false,
        hasShadow: false,
        show: false,
        ...(winIcon ? { icon: winIcon } : {}),
        webPreferences: {
          preload: path.join(__dirname, 'hud-preload.js'),
          contextIsolation: true,
          nodeIntegration: false,
          sandbox: true,
          backgroundThrottling: false
        }
      });

      applyTopmostOverlayFlags(trayWidgetWin);

      if (!widgetResizeListener) {
        widgetResizeListener = (event, size) => {
          if (trayWidgetWin && !trayWidgetWin.isDestroyed() && event.sender === trayWidgetWin.webContents) {
            fitHudWindowToSize(trayWidgetWin, size, 'bottom-left', { marginX: 10, marginY: 4, minWidth: 180, maxWidth: 780, maxHeight: 72 });
          }
        };
        ipcMain.on('hud:resize', widgetResizeListener);
      }

      if (!widgetDisplayListener) {
        widgetDisplayListener = () => {
          if (trayWidgetWin && !trayWidgetWin.isDestroyed() && trayWidgetWin.isVisible()) {
            const b = trayWidgetWin.getBounds();
            const anchored = computeHudPosition('bottom-left', b.width, b.height, { marginX: 10, marginY: 4 });
            trayWidgetWin.setBounds(anchored);
            applyTopmostOverlayFlags(trayWidgetWin);
            telemetryService.setHudHwnd('net', getNativeHwndString(trayWidgetWin));
            try {
              trayWidgetWin.webContents.send('hud:netPayload', {
                remeasure: true,
                themeId: activeWidgetTheme || 'forged-carbon',
                fontSize: activeWidgetFontSize || 'medium',
                dl: String(cachedTraffic.downValue ?? '0'),
                dlUnit: String(cachedTraffic.downUnit || 'B/s'),
                ul: String(cachedTraffic.upValue ?? '0'),
                ulUnit: String(cachedTraffic.upUnit || 'B/s'),
                total: String(cachedTraffic.sessionTotalText || '0 B')
              });
            } catch {}
          }
        };
        screen.on('display-metrics-changed', widgetDisplayListener);
        screen.on('display-added', widgetDisplayListener);
        screen.on('display-removed', widgetDisplayListener);
      }

      const widgetHtml = path.join(__dirname, 'tray-widget.html');
      if (fs.existsSync(widgetHtml)) {
        trayWidgetWin.loadFile(widgetHtml);
      }

      trayWidgetWin.webContents.on('did-start-loading', () => {
        widgetDomReady = false;
      });

      trayWidgetWin.webContents.on('did-finish-load', () => {
        if (!trayWidgetWin || trayWidgetWin.isDestroyed()) return;
        widgetDomReady = true;
        applyTopmostOverlayFlags(trayWidgetWin);
        if (loadSettings().showTraySpeedWidget) {
          trayWidgetWin.showInactive();
          telemetryService.setHudHwnd('net', getNativeHwndString(trayWidgetWin));
        }
        pushWidgetTraffic(true, { remeasure: true });
      });

      trayWidgetWin.webContents.on('render-process-gone', () => {
        widgetDomReady = false;
        lastNetHudSig = '';
        try { if (trayWidgetWin && !trayWidgetWin.isDestroyed()) trayWidgetWin.destroy(); } catch {}
        trayWidgetWin = null;
        setTimeout(() => syncWidgetVisibility(), 400);
      });

      trayWidgetWin.once('ready-to-show', () => {
        if (!trayWidgetWin || trayWidgetWin.isDestroyed()) return;
        applyTopmostOverlayFlags(trayWidgetWin);
        if (loadSettings().showTraySpeedWidget && !trayWidgetWin.isVisible()) {
          trayWidgetWin.showInactive();
        }
        if (loadSettings().showTraySpeedWidget) {
          telemetryService.setHudHwnd('net', getNativeHwndString(trayWidgetWin));
        }
        if (widgetDomReady) {
          pushWidgetTraffic(true, { remeasure: true });
        }
      });

      trayWidgetWin.on('closed', () => {
        widgetDomReady = false;
        telemetryService.setHudHwnd('net', '0');
        trayWidgetWin = null;
        lastWidgetSentTheme = null;
        lastWidgetSentFont = null;
        lastNetHudSig = '';
      });
    } catch {
      widgetDomReady = false;
      trayWidgetWin = null;
    }
    return trayWidgetWin;
  };

  const syncWidgetVisibility = () => {
    const settings = loadSettings();
    if (settings.theme) activeWidgetTheme = settings.theme;
    if (settings.hudFontSize) activeWidgetFontSize = settings.hudFontSize;
    if (settings.showTraySpeedWidget) {
      const w = ensureWidgetWindow();
      if (w && !w.isDestroyed() && widgetDomReady) {
        applyTopmostOverlayFlags(w);
        if (!w.isVisible()) w.showInactive();
        telemetryService.setHudHwnd('net', getNativeHwndString(w));
        pushWidgetTraffic(true, { remeasure: true });
      }
    } else if (trayWidgetWin && !trayWidgetWin.isDestroyed() && trayWidgetWin.isVisible()) {
      telemetryService.setHudHwnd('net', '0');
      trayWidgetWin.hide();
    }
    try { global.skullNeelSyncBackgroundMonitors?.(); } catch {}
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

  const rebuildTrayMenu = () => {
    if (!trayInstance || trayInstance.isDestroyed()) return;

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

    const template = [
      {
        label: `SkullNeel's PC Suite • REV 2.0 (${cachedIsAdmin ? 'Admin' : 'Standard'})`,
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
        click: () => showMainWindow()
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
            label: 'Apply Cloudflare Fast DNS (1.1.1.1)',
            click: async () => {
              const adapters = await network.getNetworkAdapters();
              const target = adapters?.[0];
              if (!target) {
                notifyUser('DNS Switch Failed', 'No active network adapter detected.');
                return;
              }
              const res = await dns.setDnsServers(
                target.Name,
                ['1.1.1.1', '1.0.0.1'],
                ['2606:4700:4700::1111', '2606:4700:4700::1001'],
                { dohTemplate: 'https://cloudflare-dns.com/dns-query' }
              );
              const msg = res?.success ? `Applied Cloudflare DNS to ${target.Name}.` : (res?.error || 'Requires Administrator rights.');
              notifyUser(res?.success ? 'Cloudflare DNS Applied' : 'DNS Switch Failed', msg);
              emitToRenderer('app:trayActionResult', {
                title: `Tray Action: Cloudflare DNS (${target.Name})`,
                type: res?.success ? 'success' : 'error',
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
            label: 'Live Internet Traffic Overlay (Bottom-Left)',
            type: 'checkbox',
            checked: settings.showTraySpeedWidget,
            click: (item) => {
              const updated = saveSettings({ showTraySpeedWidget: item.checked });
              emitToRenderer('app:traySettingsChanged', updated);
              syncWidgetVisibility();
              rebuildTrayMenu();
            }
          },
          {
            label: 'In-Game Stats Overlay (Top-Right FPS / Temps)',
            type: 'checkbox',
            checked: settings.showStatsOverlay,
            click: (item) => {
              if (typeof global.skullNeelToggleStatsOverlay === 'function') {
                global.skullNeelToggleStatsOverlay(item.checked);
              }
            }
          },
          {
            label: 'Overlay Font Size (FPS & Net Speed)',
            submenu: [
              { id: 'medium', label: 'Medium' },
              { id: 'large', label: 'Large' },
              { id: 'xlarge', label: 'X-Large' }
            ].map((opt) => ({
              label: opt.label,
              type: 'radio',
              checked: normalizeHudFontSize(settings.hudFontSize, 'medium') === opt.id,
              click: () => {
                const updated = saveSettings({ hudFontSize: opt.id });
                activeWidgetFontSize = opt.id;
                pushWidgetTraffic();
                global.skullNeelUpdateOverlayFontSize?.(opt.id);
                emitToRenderer('app:traySettingsChanged', updated);
                rebuildTrayMenu();
              }
            }))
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
        click: () => onRequestQuit()
      }
    );

    const contextMenu = Menu.buildFromTemplate(template);
    trayInstance.setContextMenu(contextMenu);
  };

  // Left-click toggles/restores cockpit window immediately
  trayInstance.on('click', () => {
    const win = getMainWindow();
    if (!win || win.isDestroyed()) {
      showMainWindow();
      return;
    }
    if (win.isVisible() && !win.isMinimized()) {
      win.focus();
    } else {
      showMainWindow();
    }
  });

  trayInstance.on('right-click', async () => {
    await refreshCachedStates();
    rebuildTrayMenu();
  });

  trayInstance.on('double-click', () => showMainWindow());

  // Subscribe to real-time NIC bandwidth feed (paused automatically when tray HUD & main window are inactive)
  cachedTraffic = bandwidth.getLatest();
  trafficListener = (bw) => {
    cachedTraffic = bw;
    updateTrayTooltipOnly();
    pushWidgetTraffic();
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

  return {
    rebuildMenu: async ({ refresh = false } = {}) => {
      if (refresh) {
        await refreshCachedStates();
      }
      syncWidgetVisibility();
      rebuildTrayMenu();
    },
    syncWidgetVisibility,
    bumpHudTopmost: () => {
      if (!loadSettings().showTraySpeedWidget) return;
      const w = ensureWidgetWindow();
      if (!w || w.isDestroyed() || !widgetDomReady) return;
      if (!w.isVisible()) {
        applyTopmostOverlayFlags(w);
        w.showInactive();
        telemetryService.setHudHwnd('net', getNativeHwndString(w));
      } else {
        bumpOverlayTopmost(w);
      }
    },
    updateTheme: (themeId) => {
      activeWidgetTheme = themeId || 'forged-carbon';
      pushWidgetTraffic();
    },
    updateFontSize: (fontSize) => {
      activeWidgetFontSize = normalizeHudFontSize(fontSize, 'medium');
      pushWidgetTraffic();
    },
    notifyHideToTrayFirstTime,
    destroy: () => {
      if (trafficListener) {
        bandwidth.removeListener('traffic', trafficListener);
        trafficListener = null;
      }
      if (trayRefreshTimer) {
        clearInterval(trayRefreshTimer);
        trayRefreshTimer = null;
      }
      if (widgetResizeListener) {
        ipcMain.removeListener('hud:resize', widgetResizeListener);
        widgetResizeListener = null;
      }
      if (widgetDisplayListener) {
        screen.removeListener('display-metrics-changed', widgetDisplayListener);
        screen.removeListener('display-added', widgetDisplayListener);
        screen.removeListener('display-removed', widgetDisplayListener);
        widgetDisplayListener = null;
      }
      if (trayWidgetWin && !trayWidgetWin.isDestroyed()) {
        trayWidgetWin.destroy();
      }
      widgetDomReady = false;
      trayWidgetWin = null;
      lastWidgetSentTheme = null;
      lastWidgetSentFont = null;
      lastNetHudSig = '';
      if (trayInstance && !trayInstance.isDestroyed()) {
        trayInstance.destroy();
      }
      trayInstance = null;
    }
  };
}

module.exports = {
  createTrayManager,
  loadSettings,
  saveSettings,
  syncWindowsLogonStartup
};
