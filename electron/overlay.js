const path = require('path');
const {
  DEFAULT_HUD_OPACITY,
  DEFAULT_STATS_HUD_LAYOUT,
  DEFAULT_STATS_HUD_METRICS,
  normalizeHudCorner,
  normalizeHudLayout,
  normalizeHudFontSize,
  normalizeHudOpacity,
  normalizeHudOffset,
  normalizeStatsHudMetrics,
  hasAnyHudMetricEnabled,
  buildDisplayMeta,
  createHudWindowController
} = require('./hud-layout');
const telemetryService = require('./engines/telemetry-service');

function buildStatsSig(themeId, fontSize, corner, stats, metrics, layout = DEFAULT_STATS_HUD_LAYOUT) {
  const m = normalizeStatsHudMetrics(metrics);
  const mKey = [
    m.fps ? 1 : 0,
    m.fps1Low ? 1 : 0,
    m.fps01Low ? 1 : 0,
    m.frameTimeMs ? 1 : 0,
    m.cpuUsage ? 1 : 0,
    m.cpuTemp ? 1 : 0,
    m.gpuUsage ? 1 : 0,
    m.gpuTemp ? 1 : 0,
    m.ram ? 1 : 0,
    m.gameProfile ? 1 : 0,
    m.sparkline ? 1 : 0,
    m.microBars ? 1 : 0
  ].join('');
  const resolvedLayout = normalizeHudLayout(layout, DEFAULT_STATS_HUD_LAYOUT);
  const base = `${themeId}|${fontSize}|${corner}|${resolvedLayout}|${mKey}`;
  if (!stats || typeof stats !== 'object') return `${base}|none`;
  return [
    base,
    stats.fps ?? '',
    stats.avgFrameTimeMs ?? '',
    stats.fps1Low ?? '',
    stats.fps01Low ?? '',
    stats.fpsAdvisory || '',
    stats.cpuUsage ?? '',
    stats.cpuTemp ?? '',
    stats.gpuUsage ?? '',
    stats.gpuTemp ?? '',
    stats.ramUsage ?? '',
    stats.usedMemGB ?? '',
    stats.activeGameProfile || ''
  ].join('|');
}

function createOverlayController(deps = {}) {
  const telSvc = deps.telemetryService || telemetryService;
  let activeTheme = 'forged-carbon';
  let activeFontSize = 'medium';
  let activeCorner = 'top-right';
  let activeLayout = DEFAULT_STATS_HUD_LAYOUT;
  let activeOpacity = DEFAULT_HUD_OPACITY;
  let activeOffsetX = 0;
  let activeOffsetY = 0;
  let activeMetrics = { ...DEFAULT_STATS_HUD_METRICS };
  let latestStats = null;
  let lastSentTheme = null;
  let lastSentFont = null;
  let lastSentCorner = null;
  let lastSentLayout = null;
  let lastSentOpacity = null;
  let lastSentMetricsSig = '';
  let wasD3dFullscreen = false;
  let overlayWanted = false;
  let lastPushedSig = '';
  let lastTopmostBumpAt = 0;

  const getMarginsForCorner = () => ({ marginX: 14, marginY: 12, offsetX: activeOffsetX, offsetY: activeOffsetY });

  const buildFullPayload = ({ remeasure = true, display = null } = {}) => ({
    ...(remeasure ? { remeasure: true } : {}),
    themeId: activeTheme || 'forged-carbon',
    fontSize: activeFontSize || 'medium',
    corner: activeCorner || 'top-right',
    layout: activeLayout || DEFAULT_STATS_HUD_LAYOUT,
    opacity: normalizeHudOpacity(activeOpacity, DEFAULT_HUD_OPACITY),
    metrics: { ...activeMetrics },
    ...(display ? { displayMeta: buildDisplayMeta(display) } : {}),
    ...(latestStats ? { stats: latestStats } : {})
  });

  const resetSentTracking = () => {
    lastSentTheme = null;
    lastSentFont = null;
    lastSentCorner = null;
    lastSentLayout = null;
    lastSentOpacity = null;
    lastSentMetricsSig = '';
    lastPushedSig = '';
  };

  let hudWinCtrl = null;

  const pushOverlayData = (forceMeta = false, { remeasure = false } = {}) => {
    if (!hasAnyHudMetricEnabled(activeMetrics)) {
      hudWinCtrl.hide();
      return;
    }
    if (!hudWinCtrl.isDomReady()) return;

    const resolvedTheme = activeTheme || 'forged-carbon';
    const resolvedFont = activeFontSize || 'medium';
    const resolvedCorner = activeCorner || 'top-right';
    const resolvedLayout = normalizeHudLayout(activeLayout, DEFAULT_STATS_HUD_LAYOUT);
    const resolvedOpacity = normalizeHudOpacity(activeOpacity, DEFAULT_HUD_OPACITY);
    const resolvedMetrics = normalizeStatsHudMetrics(activeMetrics);
    const metricsSig = JSON.stringify(resolvedMetrics);
    const nextSig = `${buildStatsSig(resolvedTheme, resolvedFont, resolvedCorner, latestStats, resolvedMetrics, resolvedLayout)}|${resolvedOpacity}`;

    if (!forceMeta && !remeasure && nextSig === lastPushedSig) {
      return;
    }
    lastPushedSig = nextSig;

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
    if (forceMeta || resolvedCorner !== lastSentCorner) {
      payload.corner = resolvedCorner;
      lastSentCorner = resolvedCorner;
    }
    if (forceMeta || resolvedLayout !== lastSentLayout) {
      payload.layout = resolvedLayout;
      lastSentLayout = resolvedLayout;
    }
    if (forceMeta || resolvedOpacity !== lastSentOpacity) {
      payload.opacity = resolvedOpacity;
      lastSentOpacity = resolvedOpacity;
    }
    if (forceMeta || metricsSig !== lastSentMetricsSig) {
      payload.metrics = { ...resolvedMetrics };
      lastSentMetricsSig = metricsSig;
    }
    if (latestStats) {
      payload.stats = latestStats;
    }
    if (Object.keys(payload).length > 0) {
      hudWinCtrl.sendPayload(payload);
    }
  };

  hudWinCtrl = createHudWindowController({
    hudKey: 'stats',
    channel: 'hud:payload',
    htmlPath: path.join(__dirname, 'overlay.html'),
    defaultCorner: 'top-right',
    defaultSize: { width: 380, height: 40 },
    getCorner: () => activeCorner,
    getOpacity: () => activeOpacity,
    getMargins: getMarginsForCorner,
    shouldBeVisible: () => overlayWanted && hasAnyHudMetricEnabled(activeMetrics),
    onDomReady: () => pushOverlayData(true, { remeasure: true }),
    onVisible: () => pushOverlayData(true, { remeasure: true }),
    onResetState: resetSentTracking,
    onHudHwndChange: (key, hwnd) => telSvc.setHudHwnd(key, hwnd),
    getDisplayPayload: ({ remeasure, display }) => buildFullPayload({ remeasure, display }),
    deps
  });

  const createOrShowOverlay = ({
    themeId,
    fontSize,
    corner,
    layout,
    opacity,
    offsetX,
    offsetY,
    metrics,
    stats
  } = {}) => {
    overlayWanted = true;
    if (themeId) activeTheme = themeId;
    if (fontSize) activeFontSize = normalizeHudFontSize(fontSize, 'medium');
    if (corner) activeCorner = normalizeHudCorner(corner, 'top-right');
    if (layout) activeLayout = normalizeHudLayout(layout, DEFAULT_STATS_HUD_LAYOUT);
    if (opacity !== undefined && opacity !== null) activeOpacity = normalizeHudOpacity(opacity, DEFAULT_HUD_OPACITY);
    if (offsetX !== undefined && offsetX !== null) activeOffsetX = normalizeHudOffset(offsetX, 0);
    if (offsetY !== undefined && offsetY !== null) activeOffsetY = normalizeHudOffset(offsetY, 0);
    if (metrics && typeof metrics === 'object') activeMetrics = normalizeStatsHudMetrics(metrics);
    if (stats) latestStats = stats;

    if (!hasAnyHudMetricEnabled(activeMetrics)) {
      hudWinCtrl.hide();
      return hudWinCtrl.getWindow();
    }

    const win = hudWinCtrl.createOrShow();
    if (win && hudWinCtrl.isDomReady()) {
      hudWinCtrl.reanchor({ remeasure: true });
      pushOverlayData(true, { remeasure: true });
    }
    return win;
  };

  const destroyOverlay = () => {
    overlayWanted = false;
    hudWinCtrl.destroy();
  };

  const bumpTopmostIfVisible = () => {
    if (!overlayWanted || !hasAnyHudMetricEnabled(activeMetrics)) {
      hudWinCtrl.hide();
      return;
    }
    hudWinCtrl.bumpTopmostIfVisible();
  };

  const updateOverlayStats = (stats) => {
    latestStats = stats;
    if (!overlayWanted || !hasAnyHudMetricEnabled(activeMetrics)) return;
    const win = hudWinCtrl.getWindow();
    if (!win || win.isDestroyed() || !hudWinCtrl.isDomReady()) return;

    const becameVisible = hudWinCtrl.showInactiveAndTrack();
    pushOverlayData(becameVisible);
    const isFs = Boolean(stats && stats.d3dFullscreen);
    const now = Date.now();
    if (wasD3dFullscreen && !isFs) {
      hudWinCtrl.bumpTopmostIfVisible();
      lastTopmostBumpAt = now;
    } else if (becameVisible || (now - lastTopmostBumpAt) >= 5000) {
      hudWinCtrl.bumpTopmostIfVisible();
      lastTopmostBumpAt = now;
    }
    wasD3dFullscreen = isFs;
  };

  const updateOverlayTheme = (themeId) => {
    activeTheme = themeId || 'forged-carbon';
    if (hudWinCtrl.getWindow()) {
      pushOverlayData(false);
    }
  };

  const updateOverlayFontSize = (fontSize) => {
    activeFontSize = normalizeHudFontSize(fontSize, 'medium');
    if (hudWinCtrl.getWindow()) {
      pushOverlayData(false, { remeasure: true });
    }
  };

  const updateOverlayCorner = (corner) => {
    activeCorner = normalizeHudCorner(corner, 'top-right');
    if (hudWinCtrl.getWindow()) {
      hudWinCtrl.reanchor({ remeasure: true });
      pushOverlayData(true, { remeasure: true });
    }
  };

  const updateOverlayLayout = (layout) => {
    activeLayout = normalizeHudLayout(layout, DEFAULT_STATS_HUD_LAYOUT);
    if (hudWinCtrl.getWindow()) {
      hudWinCtrl.reanchor({ remeasure: true });
      pushOverlayData(true, { remeasure: true });
    }
  };

  const updateOverlayOpacity = (opacity) => {
    activeOpacity = normalizeHudOpacity(opacity, DEFAULT_HUD_OPACITY);
    if (hudWinCtrl.getWindow()) {
      pushOverlayData(false);
    }
  };

  const updateOverlayOffsets = (offsetX, offsetY) => {
    if (offsetX !== undefined && offsetX !== null) activeOffsetX = normalizeHudOffset(offsetX, activeOffsetX);
    if (offsetY !== undefined && offsetY !== null) activeOffsetY = normalizeHudOffset(offsetY, activeOffsetY);
    if (hudWinCtrl.getWindow()) {
      hudWinCtrl.reanchor({ remeasure: false });
    }
  };

  const updateOverlayMetrics = (metrics) => {
    activeMetrics = normalizeStatsHudMetrics(metrics);
    if (!hasAnyHudMetricEnabled(activeMetrics)) {
      hudWinCtrl.hide();
      return;
    }
    if (overlayWanted) {
      if (!hudWinCtrl.getWindow()) {
        createOrShowOverlay({});
        return;
      }
      const becameVisible = hudWinCtrl.showInactiveAndTrack();
      pushOverlayData(becameVisible || true, { remeasure: true });
    }
  };

  const isOverlayVisible = () => hudWinCtrl.isVisible();

  return {
    createOrShowOverlay,
    destroyOverlay,
    updateOverlayStats,
    updateOverlayTheme,
    updateOverlayFontSize,
    updateOverlayCorner,
    updateOverlayLayout,
    updateOverlayOpacity,
    updateOverlayOffsets,
    updateOverlayMetrics,
    bumpTopmostIfVisible,
    isOverlayVisible,
    getWindow: () => hudWinCtrl.getWindow(),
    getCoordinator: () => hudWinCtrl.getCoordinator(),
    getState: () => ({
      overlayWanted,
      activeTheme,
      activeFontSize,
      activeCorner,
      activeLayout,
      activeOpacity,
      activeOffsetX,
      activeOffsetY,
      activeMetrics: { ...activeMetrics },
      lastPushedSig
    })
  };
}

const defaultOverlay = createOverlayController();

module.exports = {
  ...defaultOverlay,
  createOverlayController,
  buildStatsSig
};
