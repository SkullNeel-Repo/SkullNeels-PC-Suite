(function (global) {
  // Upgraded Boxless Halo OSD palette across all 18 themes.
  // Each theme pairs a distinct primary metric accent with crisp high-contrast secondary/sparkline/badge tones.
  var THEME_HUD = {
    'forged-carbon':         { dl: '#22f3c4', ul: '#ff7029', fps: '#22f3c4', spark: '#38f8d2', ram: '#a5f3fc', badge: '#ff9654', unit: '#e2e8f0', label: '#f8fafc' },
    'white-ruby':            { dl: '#38bdf8', ul: '#ff2e55', fps: '#00f5d4', spark: '#ff4d6d', ram: '#f8fafc', badge: '#ff4d6d', unit: '#f1f5f9', label: '#ffffff' },
    'gold-bronze':           { dl: '#ffd89b', ul: '#ff8a4c', fps: '#ffe4b5', spark: '#ffb36b', ram: '#f5e1c8', badge: '#ffd166', unit: '#f5ebe0', label: '#fffaf3' },
    'gold-sovereign':        { dl: '#ffe680', ul: '#f59e0b', fps: '#fff1a8', spark: '#fbbf24', ram: '#fef3c7', badge: '#fde047', unit: '#f5e6c4', label: '#fffdf7' },
    'glass-clear-milk':      { dl: '#38bdf8', ul: '#a78bfa', fps: '#38bdf8', spark: '#7dd3fc', ram: '#e0f2fe', badge: '#67e8f9', unit: '#f1f5f9', label: '#ffffff' },
    'glass-smoked-satin':    { dl: '#7dd3fc', ul: '#f472b6', fps: '#bae6fd', spark: '#38bdf8', ram: '#e2e8f0', badge: '#93c5fd', unit: '#f1f5f9', label: '#ffffff' },
    'glass-mica-milk':       { dl: '#60a5fa', ul: '#34d399', fps: '#60a5fa', spark: '#93c5fd', ram: '#dbeafe', badge: '#38bdf8', unit: '#f8fafc', label: '#ffffff' },
    'doomsday-latveria':     { dl: '#34d399', ul: '#fbbf24', fps: '#4ade80', spark: '#10b981', ram: '#d1fae5', badge: '#6ee7b7', unit: '#e2e8f0', label: '#f8fafc' },
    'doomsday-volcanic':     { dl: '#fdba74', ul: '#ff3b30', fps: '#fb923c', spark: '#ff5722', ram: '#fed7aa', badge: '#ff6b4a', unit: '#f5f5f4', label: '#fafaf9' },
    'doomsday-bunker':       { dl: '#c084fc', ul: '#fbbf24', fps: '#d8b4fe', spark: '#a855f7', ram: '#f3e8ff', badge: '#facc15', unit: '#e2e8f0', label: '#f8fafc' },
    'matrix':                { dl: '#22ff66', ul: '#a3e635', fps: '#22ff66', spark: '#4ade80', ram: '#bbf7d0', badge: '#86efac', unit: '#bbf7d0', label: '#ecfdf5' },
    'cyberpunk':             { dl: '#00f0ff', ul: '#ff2a85', fps: '#00f0ff', spark: '#f472b6', ram: '#fde047', badge: '#ff2a85', unit: '#f5d0fe', label: '#fdf2f8' },
    'spiderman-classic':     { dl: '#60a5fa', ul: '#ff2e38', fps: '#60a5fa', spark: '#ff3b47', ram: '#dbeafe', badge: '#ff4d57', unit: '#f8fafc', label: '#ffffff' },
    'spiderman-symbiote':    { dl: '#f8fafc', ul: '#a78bfa', fps: '#ffffff', spark: '#e2e8f0', ram: '#cbd5e1', badge: '#c4b5fd', unit: '#e2e8f0', label: '#ffffff' },
    'spiderman-spiderverse': { dl: '#00e5ff', ul: '#ff1744', fps: '#00e5ff', spark: '#ff4081', ram: '#ffea00', badge: '#ff1744', unit: '#f8fafc', label: '#ffffff' },
    'ironman-mark85':        { dl: '#7df9ff', ul: '#f59e0b', fps: '#7df9ff', spark: '#fbbf24', ram: '#fef3c7', badge: '#ffd166', unit: '#fef3c7', label: '#fffbeb' },
    'ironman-jarvis':        { dl: '#00e5ff', ul: '#ffb703', fps: '#00e5ff', spark: '#38bdf8', ram: '#cffafe', badge: '#ffb703', unit: '#e0f2fe', label: '#ecfeff' },
    'ironman-stark':         { dl: '#38bdf8', ul: '#ff3b30', fps: '#fde68a', spark: '#60a5fa', ram: '#fee2e2', badge: '#fbbf24', unit: '#fef2f2', label: '#ffffff' }
  };

  var LEVEL_TONES = {
    normal:   { color: '#39ff14', glow: 'rgba(57, 255, 20, 0.55)', tier: 'normal' },
    moderate: { color: '#ffaa00', glow: 'rgba(255, 170, 0, 0.58)', tier: 'moderate' },
    high:     { color: '#ff123d', glow: 'rgba(255, 18, 61, 0.68)', tier: 'high' }
  };

  var HUD_FONT_PRESETS = {
    medium: { val: '14px',   lbl: '10.5px', temp: '13px',   unit: '10px',   height: '28px', gap: '8px',  divH: '12px', sparkW: '52px', sparkH: '14px', barH: '2.5px' },
    large:  { val: '17px',   lbl: '12.5px', temp: '15.5px', unit: '11.5px', height: '33px', gap: '10px', divH: '14px', sparkW: '62px', sparkH: '16px', barH: '3px'   },
    xlarge: { val: '21px',   lbl: '15px',   temp: '18.5px', unit: '13.5px', height: '40px', gap: '12px', divH: '17px', sparkW: '74px', sparkH: '19px', barH: '3.5px' }
  };

  var _currentFontKey = 'medium';
  var _currentDisplayMeta = null;
  var _currentCorner = 'top-right';
  var _currentLayout = 'horizontal';

  global.THEME_HUD = THEME_HUD;
  global.HUD_FONT_PRESETS = HUD_FONT_PRESETS;
  global.HUD_LEVEL_TONES = LEVEL_TONES;

  global.setOverlayTheme = function (themeId) {
    var p = THEME_HUD[themeId] || THEME_HUD['forged-carbon'];
    var root = document.documentElement.style;
    root.setProperty('--hud-dl', p.dl);
    root.setProperty('--hud-ul', p.ul);
    root.setProperty('--hud-fps', p.fps);
    root.setProperty('--hud-spark', p.spark || p.fps);
    root.setProperty('--hud-ram', p.ram || p.unit);
    root.setProperty('--hud-badge', p.badge || p.ul);
    root.setProperty('--hud-unit', p.unit);
    root.setProperty('--hud-label', p.label);
    root.setProperty('--hud-div', 'rgba(255, 255, 255, 0.42)');
  };

  function applyHudTypography() {
    var f = HUD_FONT_PRESETS[_currentFontKey] || HUD_FONT_PRESETS.medium;
    var waW = (_currentDisplayMeta && Number(_currentDisplayMeta.workAreaWidth)) || 1920;
    var scale = waW < 820 ? 0.78 : (waW < 1150 ? 0.88 : 1);
    var scalePx = function (pxStr, minPx) {
      var n = parseFloat(pxStr);
      if (!Number.isFinite(n)) return pxStr;
      var scaled = Math.max(minPx, Math.round(n * scale * 10) / 10);
      return scaled + 'px';
    };
    var root = document.documentElement.style;
    root.setProperty('--hud-val-size', scale === 1 ? f.val : scalePx(f.val, 11));
    root.setProperty('--hud-lbl-size', scale === 1 ? f.lbl : scalePx(f.lbl, 8.5));
    root.setProperty('--hud-temp-size', scale === 1 ? f.temp : scalePx(f.temp, 10));
    root.setProperty('--hud-unit-size', scale === 1 ? f.unit : scalePx(f.unit, 8.5));
    root.setProperty('--hud-height', scale === 1 ? f.height : scalePx(f.height, 22));
    root.setProperty('--hud-gap', scale === 1 ? f.gap : scalePx(f.gap, 5));
    root.setProperty('--hud-div-h', scale === 1 ? f.divH : scalePx(f.divH, 10));
    root.setProperty('--hud-spark-w', scale === 1 ? f.sparkW : scalePx(f.sparkW, 40));
    root.setProperty('--hud-spark-h', scale === 1 ? f.sparkH : scalePx(f.sparkH, 11));
    root.setProperty('--hud-bar-h', scale === 1 ? f.barH : scalePx(f.barH, 2));
  }

  function applyCornerAndLayoutClasses() {
    var c = String(_currentCorner || 'top-right');
    var isBottom = c === 'bottom-left' || c === 'bottom-center' || c === 'bottom-right';
    var isMiddleY = c === 'middle-left' || c === 'middle-right';
    var isCenterX = c === 'top-center' || c === 'bottom-center';
    var isRight = c === 'top-right' || c === 'middle-right' || c === 'bottom-right';
    var align = isBottom ? 'flex-end' : (isMiddleY ? 'center' : 'flex-start');
    var justify = isRight ? 'flex-end' : (isCenterX ? 'center' : 'flex-start');
    document.documentElement.style.alignItems = align;
    document.documentElement.style.justifyContent = justify;
    if (document.body) {
      document.body.style.alignItems = align;
      document.body.style.justifyContent = justify;
    }
    var hud = document.getElementById('hudRoot');
    if (hud) {
      var layoutMode = (_currentLayout === 'vertical' || _currentLayout === 'side-stack')
        ? _currentLayout
        : 'horizontal';
      hud.dataset.layout = layoutMode;
      hud.dataset.align = isRight ? 'right' : (isCenterX ? 'center' : 'left');
      if (layoutMode === 'side-stack') {
        hud.style.padding = isRight ? '6px 8px 6px 10px' : '6px 10px 6px 8px';
      } else if (layoutMode === 'vertical') {
        hud.style.padding = isRight ? '3px 6px 3px 10px' : '3px 10px 3px 6px';
      } else {
        hud.style.padding = isRight ? '2px 6px 2px 10px' : '2px 10px 2px 6px';
      }
    }
  }

  global.setOverlayFontSize = function (sizeKey) {
    _currentFontKey = HUD_FONT_PRESETS[sizeKey] ? sizeKey : 'medium';
    applyHudTypography();
  };

  global.setOverlayDisplayContext = function (displayMeta) {
    _currentDisplayMeta = (displayMeta && typeof displayMeta === 'object') ? displayMeta : null;
    applyHudTypography();
  };

  global.setOverlayCorner = function (corner) {
    _currentCorner = String(corner || 'top-right');
    applyCornerAndLayoutClasses();
  };

  global.setOverlayLayout = function (layout) {
    _currentLayout = (layout === 'vertical' || layout === 'side-stack') ? layout : 'horizontal';
    applyCornerAndLayoutClasses();
  };

  global.getMetricLevelTone = function (value, kind) {
    var n = Number(value);
    if (!Number.isFinite(n)) return LEVEL_TONES.normal;
    if (kind === 'temp') {
      if (n >= 80) return LEVEL_TONES.high;
      if (n >= 65) return LEVEL_TONES.moderate;
      return LEVEL_TONES.normal;
    }
    if (kind === 'ping') {
      if (n >= 100) return LEVEL_TONES.high;
      if (n >= 45) return LEVEL_TONES.moderate;
      return LEVEL_TONES.normal;
    }
    if (kind === 'ram') {
      if (n >= 85) return LEVEL_TONES.high;
      if (n >= 68) return LEVEL_TONES.moderate;
      return LEVEL_TONES.normal;
    }
    // Usage percentage thresholds
    if (n >= 80) return LEVEL_TONES.high;
    if (n >= 50) return LEVEL_TONES.moderate;
    return LEVEL_TONES.normal;
  };

  global.getPingTone = function (ms) {
    return global.getMetricLevelTone(ms, 'ping');
  };

  global.applyMetricTone = function (el, value, kind) {
    if (!el) return;
    var tone = global.getMetricLevelTone(value, kind);
    el.style.color = tone.color;
    el.dataset.tier = tone.tier;
    el.style.textShadow = '0 1px 1.5px rgba(0,0,0,1), 0 0 3px rgba(0,0,0,0.96), 0 0 7px ' + tone.glow;
  };

  global.measureHudRoot = function () {
    var el = document.getElementById('hudRoot');
    if (!el) return null;
    var r = el.getBoundingClientRect();
    var w = Math.max(el.scrollWidth || 0, Math.ceil(r.width));
    var h = Math.max(el.scrollHeight || 0, Math.ceil(r.height));
    return { width: w, height: h };
  };
})(window);
