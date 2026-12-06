(function (global) {
  // High-visibility boxless theme colors for transparent OSD speed monitoring & FPS text
  var THEME_HUD = {
    'forged-carbon':        { dl: '#22f3c4', ul: '#ff7029', fps: '#22f3c4', unit: '#e2e8f0', label: '#f1f5f9' },
    'white-ruby':           { dl: '#ffffff', ul: '#ff2e55', fps: '#00f5d4', unit: '#f8fafc', label: '#ffffff' },
    'gold-bronze':          { dl: '#fae0c3', ul: '#e0a96d', fps: '#ffe4b5', unit: '#f5ebe0', label: '#fdf8f3' },
    'gold-sovereign':       { dl: '#f3e5ab', ul: '#d4af37', fps: '#fff4cc', unit: '#f5e6c4', label: '#fffdf7' },
    'glass-clear-milk':     { dl: '#38bdf8', ul: '#e0f2fe', fps: '#38bdf8', unit: '#f1f5f9', label: '#ffffff' },
    'glass-smoked-satin':   { dl: '#7dd3fc', ul: '#e0f2fe', fps: '#bae6fd', unit: '#f1f5f9', label: '#ffffff' },
    'glass-mica-milk':      { dl: '#60a5fa', ul: '#eff6ff', fps: '#60a5fa', unit: '#f8fafc', label: '#ffffff' },
    'doomsday-latveria':    { dl: '#34d399', ul: '#cbd5e1', fps: '#6ee7b7', unit: '#e2e8f0', label: '#f8fafc' },
    'doomsday-volcanic':    { dl: '#fed7aa', ul: '#ef4444', fps: '#fb923c', unit: '#f5f5f4', label: '#fafaf9' },
    'doomsday-bunker':      { dl: '#c084fc', ul: '#fbbf24', fps: '#e9d5ff', unit: '#e2e8f0', label: '#f8fafc' },
    'matrix':               { dl: '#22ff66', ul: '#86efac', fps: '#22ff66', unit: '#bbf7d0', label: '#dcfce7' },
    'cyberpunk':            { dl: '#00f0ff', ul: '#ff2a85', fps: '#00f0ff', unit: '#f5d0fe', label: '#fdf2f8' },
    'spiderman-classic':    { dl: '#60a5fa', ul: '#ff2e38', fps: '#93c5fd', unit: '#f8fafc', label: '#ffffff' },
    'spiderman-symbiote':   { dl: '#ffffff', ul: '#cbd5e1', fps: '#ffffff', unit: '#e2e8f0', label: '#ffffff' },
    'spiderman-spiderverse':{ dl: '#00e5ff', ul: '#ff1744', fps: '#00e5ff', unit: '#f8fafc', label: '#ffffff' },
    'ironman-mark85':       { dl: '#7df9ff', ul: '#d4af37', fps: '#7df9ff', unit: '#fef3c7', label: '#fffbeb' },
    'ironman-jarvis':       { dl: '#00e5ff', ul: '#ffb703', fps: '#00e5ff', unit: '#e0f2fe', label: '#ecfeff' },
    'ironman-stark':        { dl: '#38bdf8', ul: '#ef4444', fps: '#f3e5ab', unit: '#fef2f2', label: '#fef2f2' }
  };

  var LEVEL_TONES = {
    normal:   { color: '#39ff14', glow: 'rgba(57, 255, 20, 0.55)', tier: 'normal' },
    moderate: { color: '#ffaa00', glow: 'rgba(255, 170, 0, 0.55)', tier: 'moderate' },
    high:     { color: '#ff123d', glow: 'rgba(255, 18, 61, 0.65)', tier: 'high' }
  };

  var HUD_FONT_PRESETS = {
    medium: { val: '14px',   lbl: '11px',   temp: '13px',   unit: '10.5px', height: '26px', gap: '8px',  divH: '12px' },
    large:  { val: '17px',   lbl: '13px',   temp: '15.5px', unit: '12px',   height: '31px', gap: '10px', divH: '14px' },
    xlarge: { val: '21px',   lbl: '15.5px', temp: '18.5px', unit: '14px',   height: '38px', gap: '12px', divH: '17px' }
  };

  global.THEME_HUD = THEME_HUD;
  global.HUD_FONT_PRESETS = HUD_FONT_PRESETS;

  global.setOverlayTheme = function (themeId) {
    var p = THEME_HUD[themeId] || THEME_HUD['forged-carbon'];
    var root = document.documentElement.style;
    root.setProperty('--hud-dl', p.dl);
    root.setProperty('--hud-ul', p.ul);
    root.setProperty('--hud-fps', p.fps);
    root.setProperty('--hud-unit', p.unit);
    root.setProperty('--hud-label', p.label);
    root.setProperty('--hud-div', 'rgba(255, 255, 255, 0.38)');
  };

  var _currentFontKey = 'medium';
  var _currentDisplayMeta = null;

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
    root.setProperty('--hud-lbl-size', scale === 1 ? f.lbl : scalePx(f.lbl, 9));
    root.setProperty('--hud-temp-size', scale === 1 ? f.temp : scalePx(f.temp, 10));
    root.setProperty('--hud-unit-size', scale === 1 ? f.unit : scalePx(f.unit, 8.5));
    root.setProperty('--hud-height', scale === 1 ? f.height : scalePx(f.height, 22));
    root.setProperty('--hud-gap', scale === 1 ? f.gap : scalePx(f.gap, 5));
    root.setProperty('--hud-div-h', scale === 1 ? f.divH : scalePx(f.divH, 10));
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
    var c = String(corner || 'top-right');
    var isBottom = c === 'bottom-left' || c === 'bottom-right';
    var isRight = c === 'top-right' || c === 'bottom-right';
    var align = isBottom ? 'flex-end' : 'flex-start';
    var justify = isRight ? 'flex-end' : 'flex-start';
    document.documentElement.style.alignItems = align;
    document.documentElement.style.justifyContent = justify;
    if (document.body) {
      document.body.style.alignItems = align;
      document.body.style.justifyContent = justify;
    }
    var hud = document.getElementById('hudRoot');
    if (hud) {
      hud.style.padding = isRight ? '2px 6px 2px 10px' : '2px 10px 2px 6px';
    }
  };

  global.getMetricLevelTone = function (value, kind) {
    var n = Number(value);
    if (!Number.isFinite(n)) return LEVEL_TONES.normal;
    if (kind === 'temp') {
      if (n >= 80) return LEVEL_TONES.high;
      if (n >= 65) return LEVEL_TONES.moderate;
      return LEVEL_TONES.normal;
    }
    // Usage percentage thresholds
    if (n >= 80) return LEVEL_TONES.high;
    if (n >= 50) return LEVEL_TONES.moderate;
    return LEVEL_TONES.normal;
  };

  global.applyMetricTone = function (el, value, kind) {
    if (!el) return;
    var tone = global.getMetricLevelTone(value, kind);
    el.style.color = tone.color;
    el.dataset.tier = tone.tier;
    el.style.textShadow = '0 1px 2px rgba(0,0,0,0.98), 0 0 4px rgba(0,0,0,0.94), 0 0 8px ' + tone.glow;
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
