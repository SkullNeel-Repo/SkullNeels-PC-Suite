const { BrowserWindow, ipcMain, screen } = require('electron');
const path = require('path');
const fs = require('fs');
const { computeHudPosition, fitHudWindowToSize, applyTopmostOverlayFlags, bumpOverlayTopmost, getNativeHwndString, getAppNativeIcon, getPreferredWindowIcon } = require('./hud-layout');
const telemetryService = require('./engines/telemetry-service');

let overlayWin = null;
let resizeListener = null;
let displayListener = null;
let activeTheme = 'forged-carbon';
let activeFontSize = 'medium';
let latestStats = null;
let lastSentTheme = null;
let lastSentFont = null;
let wasD3dFullscreen = false;
let overlayWanted = false;
let overlayDomReady = false;
let lastPushedSig = '';
let lastTopmostBumpAt = 0;

function buildStatsSig(themeId, fontSize, stats) {
  if (!stats || typeof stats !== 'object') return `${themeId}|${fontSize}|none`;
  return [
    themeId,
    fontSize,
    stats.fps ?? '',
    stats.fpsAdvisory || '',
    stats.cpuUsage ?? '',
    stats.cpuTemp ?? '',
    stats.gpuUsage ?? '',
    stats.gpuTemp ?? ''
  ].join('|');
}

function pushOverlayData(forceMeta = false, { remeasure = false } = {}) {
  if (!overlayWin || overlayWin.isDestroyed() || !overlayDomReady) return;
  const resolvedTheme = activeTheme || 'forged-carbon';
  const resolvedFont = activeFontSize || 'medium';
  const nextSig = buildStatsSig(resolvedTheme, resolvedFont, latestStats);
  if (!forceMeta && !remeasure && nextSig === lastPushedSig) {
    return;
  }
  lastPushedSig = nextSig;

  try {
    const payload = {};
    if (remeasure) payload.remeasure = true;
    if (forceMeta || resolvedTheme !== lastSentTheme) {
      payload.themeId = resolvedTheme;
      lastSentTheme = resolvedTheme;
    }
    if (forceMeta || resolvedFont !== lastSentFont) {
      payload.fontSize = resolvedFont;
      lastSentFont = resolvedFont;
    }
    if (latestStats) {
      payload.stats = latestStats;
    }
    if (Object.keys(payload).length > 0) {
      overlayWin.webContents.send('hud:payload', payload);
    }
  } catch {}
}

function createOrShowOverlay({ themeId = 'forged-carbon', fontSize = 'medium', stats = null } = {}) {
  overlayWanted = true;
  if (themeId) activeTheme = themeId;
  if (fontSize) activeFontSize = ['medium', 'large', 'xlarge'].includes(fontSize) ? fontSize : 'medium';
  if (stats) latestStats = stats;

  if (overlayWin && !overlayWin.isDestroyed()) {
    if (overlayDomReady) {
      applyTopmostOverlayFlags(overlayWin);
      if (!overlayWin.isVisible()) overlayWin.showInactive();
      telemetryService.setHudHwnd('stats', getNativeHwndString(overlayWin));
      pushOverlayData(true, { remeasure: true });
    }
    return overlayWin;
  }

  overlayDomReady = false;
  lastSentTheme = null;
  lastSentFont = null;
  lastPushedSig = '';
  const initialBounds = computeHudPosition('top-right', 260, 39, { marginX: 14, marginY: 12 });

  const ovIcon = getPreferredWindowIcon() || getAppNativeIcon();
  overlayWin = new BrowserWindow({
    ...initialBounds,
    frame: false,
    transparent: true,
    alwaysOnTop: true,
    skipTaskbar: true,
    resizable: false,
    focusable: false,
    hasShadow: false,
    show: false,
    ...(ovIcon ? { icon: ovIcon } : {}),
    webPreferences: {
      preload: path.join(__dirname, 'hud-preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      backgroundThrottling: false
    }
  });

  applyTopmostOverlayFlags(overlayWin);

  if (!resizeListener) {
    resizeListener = (event, size) => {
      if (overlayWin && !overlayWin.isDestroyed() && event.sender === overlayWin.webContents) {
        fitHudWindowToSize(overlayWin, size, 'top-right', { marginX: 14, marginY: 12, minWidth: 180, maxWidth: 780, maxHeight: 72 });
      }
    };
    ipcMain.on('hud:resize', resizeListener);
  }

  if (!displayListener) {
    displayListener = () => {
      if (overlayWin && !overlayWin.isDestroyed() && overlayWin.isVisible()) {
        const b = overlayWin.getBounds();
        const anchored = computeHudPosition('top-right', b.width, b.height, { marginX: 14, marginY: 12 });
        overlayWin.setBounds(anchored);
        applyTopmostOverlayFlags(overlayWin);
        telemetryService.setHudHwnd('stats', getNativeHwndString(overlayWin));
        try {
          overlayWin.webContents.send('hud:payload', {
            remeasure: true,
            themeId: activeTheme || 'forged-carbon',
            fontSize: activeFontSize || 'medium',
            stats: latestStats || undefined
          });
        } catch {}
      }
    };
    screen.on('display-metrics-changed', displayListener);
    screen.on('display-added', displayListener);
    screen.on('display-removed', displayListener);
  }

  const htmlFile = path.join(__dirname, 'overlay.html');
  if (fs.existsSync(htmlFile)) {
    overlayWin.loadFile(htmlFile);
  }

  overlayWin.webContents.on('did-start-loading', () => {
    overlayDomReady = false;
  });

  overlayWin.webContents.on('did-finish-load', () => {
    if (!overlayWin || overlayWin.isDestroyed()) return;
    overlayDomReady = true;
    applyTopmostOverlayFlags(overlayWin);
    if (overlayWanted) {
      overlayWin.showInactive();
      telemetryService.setHudHwnd('stats', getNativeHwndString(overlayWin));
    }
    pushOverlayData(true, { remeasure: true });
  });

  overlayWin.webContents.on('render-process-gone', () => {
    overlayDomReady = false;
    lastPushedSig = '';
    try { if (overlayWin && !overlayWin.isDestroyed()) overlayWin.destroy(); } catch {}
    overlayWin = null;
    setTimeout(() => {
      if (overlayWanted) createOrShowOverlay({});
    }, 400);
  });

  overlayWin.once('ready-to-show', () => {
    if (!overlayWin || overlayWin.isDestroyed()) return;
    applyTopmostOverlayFlags(overlayWin);
    if (overlayWanted && !overlayWin.isVisible()) {
      overlayWin.showInactive();
    }
    telemetryService.setHudHwnd('stats', getNativeHwndString(overlayWin));
    if (overlayDomReady) {
      pushOverlayData(true, { remeasure: true });
    }
  });

  overlayWin.on('closed', () => {
    overlayDomReady = false;
    telemetryService.setHudHwnd('stats', '0');
    overlayWin = null;
    lastSentTheme = null;
    lastSentFont = null;
    lastPushedSig = '';
  });

  return overlayWin;
}

function destroyOverlay() {
  overlayWanted = false;
  overlayDomReady = false;
  telemetryService.setHudHwnd('stats', '0');
  if (resizeListener) {
    ipcMain.removeListener('hud:resize', resizeListener);
    resizeListener = null;
  }
  if (displayListener) {
    screen.removeListener('display-metrics-changed', displayListener);
    screen.removeListener('display-added', displayListener);
    screen.removeListener('display-removed', displayListener);
    displayListener = null;
  }
  if (overlayWin && !overlayWin.isDestroyed()) {
    try { overlayWin.destroy(); } catch {}
  }
  overlayWin = null;
  lastSentTheme = null;
  lastSentFont = null;
  lastPushedSig = '';
}

function bumpTopmostIfVisible() {
  if (!overlayWanted || !overlayWin || overlayWin.isDestroyed() || !overlayDomReady) return;
  if (!overlayWin.isVisible()) {
    applyTopmostOverlayFlags(overlayWin);
    overlayWin.showInactive();
    telemetryService.setHudHwnd('stats', getNativeHwndString(overlayWin));
  } else {
    bumpOverlayTopmost(overlayWin);
  }
}

function updateOverlayStats(stats) {
  latestStats = stats;
  if (!overlayWanted || !overlayWin || overlayWin.isDestroyed() || !overlayDomReady) return;
  let becameVisible = false;
  if (!overlayWin.isVisible()) {
    applyTopmostOverlayFlags(overlayWin);
    overlayWin.showInactive();
    telemetryService.setHudHwnd('stats', getNativeHwndString(overlayWin));
    becameVisible = true;
  }
  pushOverlayData(becameVisible);
  const isFs = Boolean(stats && stats.d3dFullscreen);
  const now = Date.now();
  if (wasD3dFullscreen && !isFs) {
    applyTopmostOverlayFlags(overlayWin);
    lastTopmostBumpAt = now;
  } else if (becameVisible || (now - lastTopmostBumpAt) >= 5000) {
    bumpOverlayTopmost(overlayWin);
    lastTopmostBumpAt = now;
  }
  wasD3dFullscreen = isFs;
}

function updateOverlayTheme(themeId) {
  activeTheme = themeId || 'forged-carbon';
  if (overlayWin && !overlayWin.isDestroyed()) {
    pushOverlayData(false);
  }
}

function updateOverlayFontSize(fontSize) {
  activeFontSize = ['medium', 'large', 'xlarge'].includes(fontSize) ? fontSize : 'medium';
  if (overlayWin && !overlayWin.isDestroyed()) {
    pushOverlayData(false);
  }
}

function isOverlayVisible() {
  return Boolean(overlayWin && !overlayWin.isDestroyed() && overlayWin.isVisible());
}

module.exports = {
  createOrShowOverlay,
  destroyOverlay,
  updateOverlayStats,
  updateOverlayTheme,
  updateOverlayFontSize,
  bumpTopmostIfVisible,
  isOverlayVisible
};
