/** @type {Record<string, any>} */
let electronMod = {};
try {
  electronMod = require('electron');
} catch {}
/** @type {Record<string, any>} */
const electronApi = (electronMod && typeof electronMod === 'object') ? electronMod : {};
const { screen, nativeImage, BrowserWindow, ipcMain, powerMonitor } = electronApi;
const path = require('path');
const fs = require('fs');
const { fileURLToPath } = require('url');

const VALID_HUD_CORNERS = [
  'top-left',
  'top-center',
  'top-right',
  'middle-left',
  'middle-right',
  'bottom-left',
  'bottom-center',
  'bottom-right'
];
const VALID_HUD_LAYOUTS = ['horizontal', 'vertical', 'side-stack'];
const DEFAULT_STATS_HUD_LAYOUT = 'horizontal';

function getOptionCSideEdgePreset(side = 'right') {
  const isLeft = String(side || '').toLowerCase() === 'left';
  return {
    statsHudLayout: 'side-stack',
    statsHudCorner: isLeft ? 'middle-left' : 'middle-right',
    statsHudZone: isLeft ? 'middle-left' : 'middle-right',
    statsHudOffsetX: 6,
    statsHudOffsetY: 0,
    hudOpacity: 0.96
  };
}
const DEFAULT_HUD_OPACITY = 1.0;
const MIN_HUD_OPACITY = 0.4;
const MAX_HUD_OPACITY = 1.0;
const MIN_HUD_OFFSET = 0;
const MAX_HUD_OFFSET = 480;
const HUD_STACK_GAP = 8;
const DEFAULT_HUD_TOGGLE_HOTKEY = 'Alt+Shift+O';

const DEFAULT_HUD_MARGINS = {
  stats: { marginX: 14, marginY: 12 },
  net: { marginX: 10, marginY: 4 }
};

const DEFAULT_STATS_HUD_METRICS = {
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
};

const DEFAULT_NET_HUD_METRICS = {
  download: true,
  upload: true,
  sessionTotal: true,
  sparkline: true,
  autoDimIdle: true,
  ping: false
};

// Visual/behavior-only options do not render standalone data when all primary metrics are unticked
const VISUAL_ONLY_HUD_METRIC_KEYS = new Set(['sparkline', 'microBars', 'autoDimIdle']);

const MODIFIER_ALIASES = new Map([
  ['ctrl', 'Ctrl'],
  ['control', 'Ctrl'],
  ['cmdorctrl', 'CommandOrControl'],
  ['commandorcontrol', 'CommandOrControl'],
  ['alt', 'Alt'],
  ['option', 'Alt'],
  ['altgr', 'AltGr'],
  ['shift', 'Shift'],
  ['super', 'Super'],
  ['meta', 'Super'],
  ['cmd', 'Command'],
  ['command', 'Command']
]);

const KEY_ALIASES = new Map([
  ['plus', 'Plus'],
  ['space', 'Space'],
  ['tab', 'Tab'],
  ['backspace', 'Backspace'],
  ['delete', 'Delete'],
  ['del', 'Delete'],
  ['insert', 'Insert'],
  ['ins', 'Insert'],
  ['return', 'Return'],
  ['enter', 'Return'],
  ['escape', 'Escape'],
  ['esc', 'Escape'],
  ['home', 'Home'],
  ['end', 'End'],
  ['pageup', 'PageUp'],
  ['pgup', 'PageUp'],
  ['pagedown', 'PageDown'],
  ['pgdn', 'PageDown'],
  ['up', 'Up'],
  ['down', 'Down'],
  ['left', 'Left'],
  ['right', 'Right'],
  ['capslock', 'CapsLock'],
  ['numlock', 'NumLock'],
  ['scrolllock', 'ScrollLock'],
  ['printscreen', 'PrintScreen']
]);

const VALID_KEY_TOKEN_RE = /^(?:[A-Z0-9]|F(?:[1-9]|1[0-9]|2[0-4])|num[0-9]|numdec|numadd|numsub|nummult|numdiv|[,.\-\/\\[\];'`=])$/i;

function normalizeHudCorner(corner, fallback = 'top-right') {
  return VALID_HUD_CORNERS.includes(corner) ? corner : fallback;
}

function normalizeHudLayout(layout, fallback = DEFAULT_STATS_HUD_LAYOUT) {
  return VALID_HUD_LAYOUTS.includes(layout) ? layout : fallback;
}

function normalizeHudFontSize(val, fallback = 'medium') {
  if (val === 'small') return 'medium';
  return ['medium', 'large', 'xlarge'].includes(val) ? val : fallback;
}

function normalizeHudOpacity(val, fallback = DEFAULT_HUD_OPACITY) {
  if (typeof val === 'number' || (typeof val === 'string' && val.trim() !== '')) {
    const n = Number(val);
    if (Number.isFinite(n)) {
      return Math.round(Math.min(MAX_HUD_OPACITY, Math.max(MIN_HUD_OPACITY, n)) * 100) / 100;
    }
  }
  return fallback;
}

function normalizeHudOffset(val, fallback = 0) {
  if (typeof val === 'number' || (typeof val === 'string' && val.trim() !== '')) {
    const n = Number(val);
    if (Number.isFinite(n)) {
      return Math.round(Math.min(MAX_HUD_OFFSET, Math.max(MIN_HUD_OFFSET, n)));
    }
  }
  return Math.round(Math.min(MAX_HUD_OFFSET, Math.max(MIN_HUD_OFFSET, Number(fallback) || 0)));
}

function normalizeStatsHudMetrics(raw) {
  const src = (raw && typeof raw === 'object' && !Array.isArray(raw)) ? raw : {};
  const out = { ...DEFAULT_STATS_HUD_METRICS };
  for (const key of Object.keys(DEFAULT_STATS_HUD_METRICS)) {
    if (typeof src[key] === 'boolean') {
      out[key] = src[key];
    }
  }
  return out;
}

function normalizeNetHudMetrics(raw) {
  const src = (raw && typeof raw === 'object' && !Array.isArray(raw)) ? raw : {};
  const out = { ...DEFAULT_NET_HUD_METRICS };
  for (const key of Object.keys(DEFAULT_NET_HUD_METRICS)) {
    if (typeof src[key] === 'boolean') {
      out[key] = src[key];
    }
  }
  return out;
}

function hasAnyHudMetricEnabled(metrics) {
  if (!metrics || typeof metrics !== 'object') return false;
  return Object.entries(metrics).some(([k, v]) => !VISUAL_ONLY_HUD_METRIC_KEYS.has(k) && v === true);
}

function validateHudHotkey(raw) {
  if (raw === '' || (typeof raw === 'string' && raw.trim() === '')) {
    return { valid: true, hotkey: '', disabled: true };
  }
  if (typeof raw !== 'string') {
    return { valid: false, hotkey: '', error: 'Hotkey must be a shortcut string or empty to disable.' };
  }
  const parts = raw.split('+').map(p => p.trim());
  if (parts.some(p => !p)) {
    return { valid: false, hotkey: '', error: 'Hotkey contains an empty key segment.' };
  }

  const mods = [];
  const keys = [];
  for (const part of parts) {
    const lower = part.toLowerCase();
    if (MODIFIER_ALIASES.has(lower)) {
      const canonical = MODIFIER_ALIASES.get(lower);
      if (!mods.includes(canonical)) mods.push(canonical);
    } else {
      keys.push(part);
    }
  }

  if (mods.length === 0) {
    return {
      valid: false,
      hotkey: '',
      error: 'Bare modifierless keys are not allowed. Include Alt, Ctrl, Shift, or Super.'
    };
  }
  if (keys.length !== 1) {
    return {
      valid: false,
      hotkey: '',
      error: 'Hotkey must specify exactly one trigger key alongside modifier(s).'
    };
  }

  const rawKey = keys[0];
  const keyLower = rawKey.toLowerCase();
  let normalizedKey = '';
  if (KEY_ALIASES.has(keyLower)) {
    normalizedKey = KEY_ALIASES.get(keyLower);
  } else if (VALID_KEY_TOKEN_RE.test(rawKey)) {
    normalizedKey = /^[a-z]$/i.test(rawKey) || /^f(?:[1-9]|1[0-9]|2[0-4])$/i.test(rawKey)
      ? rawKey.toUpperCase()
      : rawKey;
  } else {
    return {
      valid: false,
      hotkey: '',
      error: `Unsupported trigger key "${rawKey}".`
    };
  }

  return {
    valid: true,
    hotkey: [...mods, normalizedKey].join('+'),
    disabled: false
  };
}

function normalizeHudHotkey(raw, fallback = DEFAULT_HUD_TOGGLE_HOTKEY) {
  const res = validateHudHotkey(raw);
  return res.valid ? res.hotkey : fallback;
}

function unpackAsarAsset(p) {
  return p ? p.replace(/app\.asar([\\/])/i, 'app.asar.unpacked$1') : p;
}

function resolveAppIconPaths() {
  const roots = [path.join(__dirname, '..', 'dist'), path.join(__dirname, '..', 'public')];
  let ico = '';
  let png = '';
  for (const dir of roots) {
    if (!ico) {
      const candIco = unpackAsarAsset(path.join(dir, 'favicon.ico'));
      const rawIco = path.join(dir, 'favicon.ico');
      if (fs.existsSync(candIco)) ico = candIco;
      else if (fs.existsSync(rawIco)) ico = rawIco;
    }
    if (!png) {
      const candPng = unpackAsarAsset(path.join(dir, 'logo.png'));
      const rawPng = path.join(dir, 'logo.png');
      if (fs.existsSync(candPng)) png = candPng;
      else if (fs.existsSync(rawPng)) png = rawPng;
    }
  }
  return { ico, png, best: ico || png };
}

function getAppNativeIcon() {
  try {
    const { ico, png } = resolveAppIconPaths();
    const order = process.platform === 'win32' ? [ico, png] : [png, ico];
    for (const p of order) {
      if (!p) continue;
      const img = nativeImage.createFromPath(p);
      if (img && !img.isEmpty()) return img;
    }
  } catch {}
  return undefined;
}

function getPreferredWindowIcon() {
  const { ico, png } = resolveAppIconPaths();
  if (process.platform === 'win32' && ico && fs.existsSync(ico)) {
    return ico;
  }
  return getAppNativeIcon() || ico || png || undefined;
}

/**
 * Compute anchored screen coordinates for a HUD pill window.
 * Supports all 8 perimeter zones ('top-left', 'top-center', 'top-right', 'middle-left',
 * 'middle-right', 'bottom-left', 'bottom-center', 'bottom-right') plus optional edge offsets
 * so in-game HUDs at TL/TR/BL/BR/TC/BC are never obstructed.
 */
function computeHudPosition(corner, width, height, { marginX = 14, marginY = 12, offsetX = 0, offsetY = 0, display: explicitDisplay = null } = {}) {
  const resolvedCorner = normalizeHudCorner(corner, 'top-right');
  const display = explicitDisplay || (screen && typeof screen.getPrimaryDisplay === 'function' ? screen.getPrimaryDisplay() : null) || {
    bounds: { x: 0, y: 0, width: 1920, height: 1080 },
    workArea: { x: 0, y: 0, width: 1920, height: 1032 }
  };
  const isBottom = resolvedCorner.startsWith('bottom-');
  const isMiddleY = resolvedCorner.startsWith('middle-');
  const isRight = resolvedCorner.endsWith('-right');
  const isCenterX = resolvedCorner.endsWith('-center');
  // Use workArea for all zones so taskbars and rotated portrait displays never overlap the HUD
  const area = display.workArea || display.bounds;

  const areaX = Number.isFinite(Number(area?.x)) ? Math.round(Number(area.x)) : 0;
  const areaY = Number.isFinite(Number(area?.y)) ? Math.round(Number(area.y)) : 0;
  const areaW = Number.isFinite(Number(area?.width)) && Number(area.width) > 0 ? Math.round(Number(area.width)) : 1920;
  const areaH = Number.isFinite(Number(area?.height)) && Number(area.height) > 0 ? Math.round(Number(area.height)) : 1080;

  const rawW = Number.isFinite(Number(width)) && Number(width) > 0 ? Math.max(80, Math.round(Number(width))) : 260;
  const rawH = Number.isFinite(Number(height)) && Number(height) > 0 ? Math.max(24, Math.round(Number(height))) : 39;
  const w = Math.min(areaW, rawW);
  const h = Math.min(areaH, rawH);

  const nudgeX = normalizeHudOffset(offsetX, 0);
  const nudgeY = normalizeHudOffset(offsetY, 0);
  const effMarginX = Math.max(0, Math.round(Number(marginX) || 0)) + nudgeX;
  const effMarginY = Math.max(0, Math.round(Number(marginY) || 0)) + nudgeY;

  let rawX;
  if (isCenterX) {
    // Center horizontally, offsetX shifts rightward if desired
    rawX = Math.round(areaX + (areaW - w) / 2 + nudgeX);
  } else if (isRight) {
    rawX = Math.round(areaX + areaW - w - effMarginX);
  } else {
    rawX = Math.round(areaX + effMarginX);
  }

  let rawY;
  if (isMiddleY) {
    // Center vertically, offsetY shifts downward if desired
    rawY = Math.round(areaY + (areaH - h) / 2 + nudgeY);
  } else if (isBottom) {
    rawY = Math.round(areaY + areaH - h - effMarginY);
  } else {
    rawY = Math.round(areaY + effMarginY);
  }

  return {
    x: Math.max(areaX, Math.min(areaX + Math.max(0, areaW - w), rawX)),
    y: Math.max(areaY, Math.min(areaY + Math.max(0, areaH - h), rawY)),
    width: w,
    height: h
  };
}

/**
 * Compute target HUD BrowserWindow width/height from measured DOM content size with
 * transparent headroom and shrink hysteresis.
 */
function computeFittedHudSize(curBounds, size, options = {}) {
  const minWidth = options.minWidth || 80;
  const dispArea = options.display && (options.display.workArea || options.display.bounds);
  const dispMaxW = (dispArea && Number(dispArea.width) > 0)
    ? Math.max(minWidth, Math.round(Number(dispArea.width)) - Math.max(0, Number(options.marginX ?? 14)) * 2)
    : 960;
  const maxWidth = Math.max(minWidth, Math.min(options.maxWidth || 960, dispMaxW));
  const minHeight = options.minHeight || 28;
  const maxHeight = options.maxHeight || 260;
  const forceFit = Boolean(options.force || size?.force);

  // Reserve 28px invisible padding + snap upward in 24px steps so digit widths never clip or thrash
  const paddedW = Math.ceil(size.width) + 28;
  const bucketW = Math.ceil(paddedW / 24) * 24;
  const neededW = Math.max(minWidth, Math.min(maxWidth, bucketW));

  let targetW = (curBounds && curBounds.width) || neededW;
  if (forceFit) {
    targetW = neededW;
  } else if (targetW < Math.ceil(size.width) + 14) {
    targetW = neededW;
  } else if (neededW > targetW) {
    targetW = neededW;
  } else if (targetW - neededW >= 56) {
    targetW = neededW;
  }

  const rawH = Math.max(minHeight, Math.min(maxHeight, Math.ceil(size.height) + 4));
  const curH = (curBounds && curBounds.height) || 0;
  const effectiveH = (forceFit || rawH > curH || (curH - rawH >= 6)) ? rawH : curH;

  return { width: targetW, height: effectiveH };
}

/**
 * Compute collision-free coordinates for both HUD windows (`stats` and `net`).
 * When both HUDs are visible and share the exact same corner, stacks them with an 8px vertical gap:
 * - top-left / top-right: stats anchors at marginY; net anchors below at stats.y + stats.height + gap
 * - bottom-left / bottom-right: net anchors above taskbar (workArea); stats anchors above net at net.y - gap - stats.height
 */
function computeDualHudLayout({
  stats = null,
  net = null,
  gap = HUD_STACK_GAP,
  display = null
} = {}) {
  const resolvedGap = Number.isFinite(Number(gap)) ? Math.max(0, Math.round(Number(gap))) : HUD_STACK_GAP;
  const statsVisible = Boolean(stats && stats.visible);
  const netVisible = Boolean(net && net.visible);

  const statsCorner = normalizeHudCorner(stats?.corner, 'top-right');
  const netCorner = normalizeHudCorner(net?.corner, 'bottom-left');
  const statsMarginX = Number.isFinite(Number(stats?.marginX)) ? Number(stats.marginX) : DEFAULT_HUD_MARGINS.stats.marginX;
  const statsMarginY = Number.isFinite(Number(stats?.marginY)) ? Number(stats.marginY) : DEFAULT_HUD_MARGINS.stats.marginY;
  const netMarginX = Number.isFinite(Number(net?.marginX)) ? Number(net.marginX) : DEFAULT_HUD_MARGINS.net.marginX;
  const netMarginY = Number.isFinite(Number(net?.marginY)) ? Number(net.marginY) : DEFAULT_HUD_MARGINS.net.marginY;

  let statsPos = statsVisible
    ? computeHudPosition(statsCorner, stats?.width || 260, stats?.height || 39, {
        marginX: statsMarginX,
        marginY: statsMarginY,
        offsetX: stats?.offsetX || 0,
        offsetY: stats?.offsetY || 0,
        display
      })
    : null;

  let netPos = netVisible
    ? computeHudPosition(netCorner, net?.width || 240, net?.height || 39, {
        marginX: netMarginX,
        marginY: netMarginY,
        offsetX: net?.offsetX || 0,
        offsetY: net?.offsetY || 0,
        display
      })
    : null;

  const stacked = Boolean(statsVisible && netVisible && statsCorner === netCorner);
  if (stacked && statsPos && netPos) {
    const isBottom = statsCorner.startsWith('bottom-');
    const dBounds = (display && (display.workArea || display.bounds)) || { x: 0, y: 0, width: 1920, height: 1080 };
    const minAreaY = Number.isFinite(Number(dBounds.y)) ? Math.round(Number(dBounds.y)) : 0;
    const maxAreaH = Number.isFinite(Number(dBounds.height)) ? Math.round(Number(dBounds.height)) : 1080;
    if (isBottom) {
      statsPos = {
        ...statsPos,
        y: Math.max(minAreaY, netPos.y - resolvedGap - statsPos.height)
      };
    } else {
      netPos = {
        ...netPos,
        y: Math.min(minAreaY + Math.max(0, maxAreaH - netPos.height), statsPos.y + statsPos.height + resolvedGap)
      };
    }
  }

  return {
    stacked,
    corner: stacked ? statsCorner : null,
    gap: stacked ? resolvedGap : 0,
    stats: statsPos,
    net: netPos
  };
}

function buildDisplayMeta(display) {
  const area = (display && (display.workArea || display.bounds)) || {};
  const bounds = (display && display.bounds) || area;
  return {
    id: display?.id ?? null,
    workAreaWidth: Number.isFinite(Number(area.width)) && Number(area.width) > 0 ? Math.round(Number(area.width)) : 1920,
    workAreaHeight: Number.isFinite(Number(area.height)) && Number(area.height) > 0 ? Math.round(Number(area.height)) : 1032,
    boundsWidth: Number.isFinite(Number(bounds.width)) && Number(bounds.width) > 0 ? Math.round(Number(bounds.width)) : 1920,
    boundsHeight: Number.isFinite(Number(bounds.height)) && Number(bounds.height) > 0 ? Math.round(Number(bounds.height)) : 1080,
    scaleFactor: Number.isFinite(Number(display?.scaleFactor)) && Number(display.scaleFactor) > 0 ? Number(display.scaleFactor) : 1,
    rotation: Number.isFinite(Number(display?.rotation)) ? Number(display.rotation) : 0
  };
}

function resolveDisplayForWindow(explicitDisplay, scr, win) {
  if (explicitDisplay) return explicitDisplay;
  if (win && typeof win.isDestroyed === 'function' && !win.isDestroyed() && scr && typeof scr.getDisplayMatching === 'function') {
    try {
      const b = typeof win.getBounds === 'function' ? win.getBounds() : null;
      if (b && b.width > 0 && b.height > 0) {
        const matched = scr.getDisplayMatching(b);
        if (matched) return matched;
      }
    } catch {}
  }
  if (scr && typeof scr.getPrimaryDisplay === 'function') {
    try {
      const primary = scr.getPrimaryDisplay();
      if (primary) return primary;
    } catch {}
  }
  return {
    bounds: { x: 0, y: 0, width: 1920, height: 1080 },
    workArea: { x: 0, y: 0, width: 1920, height: 1032 }
  };
}

function applyWindowBoundsExact(win, target) {
  if (!win || (typeof win.isDestroyed === 'function' && win.isDestroyed()) || !target) return null;
  const safeTarget = {
    x: Number.isFinite(Number(target.x)) ? Math.round(Number(target.x)) : 0,
    y: Number.isFinite(Number(target.y)) ? Math.round(Number(target.y)) : 0,
    width: Number.isFinite(Number(target.width)) ? Math.max(80, Math.round(Number(target.width))) : 260,
    height: Number.isFinite(Number(target.height)) ? Math.max(24, Math.round(Number(target.height))) : 38
  };
  try {
    const cur = typeof win.getBounds === 'function' ? win.getBounds() : safeTarget;
    if (
      cur.x !== safeTarget.x ||
      cur.y !== safeTarget.y ||
      cur.width !== safeTarget.width ||
      cur.height !== safeTarget.height
    ) {
      const wasResizable = typeof win.isResizable === 'function' ? win.isResizable() : true;
      if (!wasResizable && typeof win.setResizable === 'function') {
        try { win.setResizable(true); } catch {}
      }
      try {
        if (typeof win.setBounds === 'function') {
          win.setBounds(safeTarget);
        } else if (typeof win.setPosition === 'function') {
          win.setPosition(safeTarget.x, safeTarget.y);
        }
      } finally {
        if (!wasResizable && typeof win.setResizable === 'function') {
          try { win.setResizable(false); } catch {}
        }
      }
    }
    return typeof win.getBounds === 'function' ? win.getBounds() : safeTarget;
  } catch {
    return safeTarget;
  }
}

/**
 * Centralized collision-aware HUD layout coordinator tracking both `stats` and `net` HUDs,
 * their visibility, measured `{ width, height }`, and configured corners.
 */
function createHudStackCoordinator({ gap = HUD_STACK_GAP, screen: defaultScreen = null } = {}) {
  const entries = new Map();
  const resolvedGap = Number.isFinite(Number(gap)) ? Math.max(0, Math.round(Number(gap))) : HUD_STACK_GAP;

  const isAlive = (entry) => Boolean(entry && entry.win && (typeof entry.win.isDestroyed !== 'function' || !entry.win.isDestroyed()));

  const buildLayoutInput = (key, overrides = null) => {
    const e = entries.get(key);
    const merged = overrides ? { ...(e || {}), ...overrides } : e;
    if (!merged) return null;
    const defaults = DEFAULT_HUD_MARGINS[key] || { marginX: 14, marginY: 12 };
    const winBounds = isAlive(merged) && typeof merged.win.getBounds === 'function'
      ? merged.win.getBounds()
      : null;
    return {
      visible: overrides && typeof overrides.visible === 'boolean'
        ? overrides.visible
        : Boolean(isAlive(merged) && merged.visible),
      corner: normalizeHudCorner(merged.corner, key === 'net' ? 'bottom-left' : 'top-right'),
      width: Math.max(80, Math.round(merged.width || winBounds?.width || (key === 'net' ? 240 : 260))),
      height: Math.max(24, Math.round(merged.height || winBounds?.height || 39)),
      marginX: Number.isFinite(Number(merged.marginX)) ? Number(merged.marginX) : defaults.marginX,
      marginY: Number.isFinite(Number(merged.marginY)) ? Number(merged.marginY) : defaults.marginY,
      offsetX: normalizeHudOffset(merged.offsetX, 0),
      offsetY: normalizeHudOffset(merged.offsetY, 0)
    };
  };

  const getProjectedPosition = (hudKey, opts = {}) => {
    const otherKey = hudKey === 'stats' ? 'net' : 'stats';
    const otherEntry = entries.get(otherKey);
    const scr = opts.screen || entries.get(hudKey)?.getScreen?.() || otherEntry?.getScreen?.() || defaultScreen || screen;
    const display = resolveDisplayForWindow(opts.display || null, scr, otherEntry?.win || entries.get(hudKey)?.win || null);
    const input = {
      [hudKey]: {
        visible: opts.visible !== false,
        corner: opts.corner,
        width: opts.width,
        height: opts.height,
        marginX: opts.marginX,
        marginY: opts.marginY,
        offsetX: opts.offsetX || 0,
        offsetY: opts.offsetY || 0
      },
      [otherKey]: buildLayoutInput(otherKey),
      gap: resolvedGap,
      display
    };
    const layout = computeDualHudLayout(input);
    return layout[hudKey];
  };

  const repositionAll = ({ display: explicitDisplay = null } = {}) => {
    const statsEntry = entries.get('stats');
    const netEntry = entries.get('net');
    const statsAlive = isAlive(statsEntry);
    const netAlive = isAlive(netEntry);
    const statsVisible = Boolean(statsAlive && statsEntry.visible);
    const netVisible = Boolean(netAlive && netEntry.visible);

    if (!statsVisible && !netVisible) {
      return { stacked: false, corner: null, gap: 0, stats: null, net: null };
    }

    const scr = (statsVisible ? statsEntry.getScreen?.() : null) ||
      (netVisible ? netEntry.getScreen?.() : null) ||
      defaultScreen ||
      screen;
    const refWin = (statsVisible ? statsEntry.win : null) || (netVisible ? netEntry.win : null);
    const display = resolveDisplayForWindow(explicitDisplay, scr, refWin);

    const layout = computeDualHudLayout({
      stats: buildLayoutInput('stats', { visible: statsVisible }),
      net: buildLayoutInput('net', { visible: netVisible }),
      gap: resolvedGap,
      display
    });

    const adjustBottomSolo = (entry, target, actual) => {
      if (!actual || !target) return actual;
      const isBottom = String(entry.corner || '').startsWith('bottom-');
      if (actual.height !== target.height && isBottom && typeof entry.win.setPosition === 'function') {
        const adjusted = computeHudPosition(entry.corner, actual.width, actual.height, {
          marginX: entry.marginX,
          marginY: entry.marginY,
          offsetX: entry.offsetX || 0,
          offsetY: entry.offsetY || 0,
          display
        });
        entry.win.setPosition(adjusted.x, adjusted.y);
        return typeof entry.win.getBounds === 'function' ? entry.win.getBounds() : adjusted;
      }
      return actual;
    };

    if (layout.stacked) {
      const isBottom = String(layout.corner || '').startsWith('bottom-');
      if (isBottom) {
        let actualNet = applyWindowBoundsExact(netEntry.win, layout.net);
        actualNet = adjustBottomSolo(netEntry, layout.net, actualNet);
        const stackedStats = {
          ...layout.stats,
          y: actualNet.y - resolvedGap - layout.stats.height
        };
        let actualStats = applyWindowBoundsExact(statsEntry.win, stackedStats);
        if (actualStats && actualStats.height !== stackedStats.height && typeof statsEntry.win.setPosition === 'function') {
          const correctedY = actualNet.y - resolvedGap - actualStats.height;
          statsEntry.win.setPosition(stackedStats.x, correctedY);
          actualStats = typeof statsEntry.win.getBounds === 'function'
            ? statsEntry.win.getBounds()
            : { ...stackedStats, y: correctedY, height: actualStats.height };
        }
        return { ...layout, stats: actualStats, net: actualNet };
      }
      const actualStats = applyWindowBoundsExact(statsEntry.win, layout.stats);
      const stackedNet = {
        ...layout.net,
        y: actualStats.y + actualStats.height + resolvedGap
      };
      const actualNet = applyWindowBoundsExact(netEntry.win, stackedNet);
      return { ...layout, stats: actualStats, net: actualNet };
    }

    let finalStats = null;
    let finalNet = null;
    if (statsVisible && layout.stats) {
      finalStats = adjustBottomSolo(statsEntry, layout.stats, applyWindowBoundsExact(statsEntry.win, layout.stats));
    }
    if (netVisible && layout.net) {
      finalNet = adjustBottomSolo(netEntry, layout.net, applyWindowBoundsExact(netEntry.win, layout.net));
    }
    return { ...layout, stats: finalStats, net: finalNet };
  };

  const syncHud = (hudKey, patch = {}, { reposition = false, display = null } = {}) => {
    if (!hudKey) return null;
    const prev = entries.get(hudKey);
    if (prev && patch.ownerToken && prev.ownerToken && prev.ownerToken !== patch.ownerToken && patch.forceOwner !== true) {
      // Allow new controller instance to take ownership when explicitly supplied on creation
    }
    const defaults = DEFAULT_HUD_MARGINS[hudKey] || { marginX: 14, marginY: 12 };
    const next = {
      hudKey,
      ownerToken: patch.ownerToken !== undefined ? patch.ownerToken : prev?.ownerToken,
      win: patch.win !== undefined ? patch.win : prev?.win || null,
      visible: typeof patch.visible === 'boolean' ? patch.visible : Boolean(prev?.visible),
      corner: normalizeHudCorner(patch.corner !== undefined ? patch.corner : prev?.corner, hudKey === 'net' ? 'bottom-left' : 'top-right'),
      width: Number.isFinite(Number(patch.width)) ? Math.max(80, Math.round(Number(patch.width))) : (prev?.width || (hudKey === 'net' ? 240 : 260)),
      height: Number.isFinite(Number(patch.height)) ? Math.max(24, Math.round(Number(patch.height))) : (prev?.height || 39),
      marginX: Number.isFinite(Number(patch.marginX)) ? Number(patch.marginX) : (prev?.marginX ?? defaults.marginX),
      marginY: Number.isFinite(Number(patch.marginY)) ? Number(patch.marginY) : (prev?.marginY ?? defaults.marginY),
      offsetX: patch.offsetX !== undefined ? normalizeHudOffset(patch.offsetX, 0) : (prev?.offsetX ?? 0),
      offsetY: patch.offsetY !== undefined ? normalizeHudOffset(patch.offsetY, 0) : (prev?.offsetY ?? 0),
      getScreen: typeof patch.getScreen === 'function' ? patch.getScreen : (prev?.getScreen || (() => defaultScreen || screen))
    };
    entries.set(hudKey, next);
    if (reposition) {
      return repositionAll({ display });
    }
    return next;
  };

  const removeHud = (hudKey, ownerToken = null) => {
    const existing = entries.get(hudKey);
    if (!existing) return null;
    if (ownerToken && existing.ownerToken && existing.ownerToken !== ownerToken) {
      return null;
    }
    entries.delete(hudKey);
    return repositionAll();
  };

  const getSnapshot = () => ({
    stats: buildLayoutInput('stats'),
    net: buildLayoutInput('net')
  });

  return {
    gap: resolvedGap,
    syncHud,
    removeHud,
    repositionAll,
    getProjectedPosition,
    getSnapshot
  };
}

const defaultHudStackCoordinator = createHudStackCoordinator();

/**
 * Resize and re-anchor a HUD BrowserWindow with generous transparent click-through headroom
 * and shrink hysteresis so fractional DPI rounding or digit shifts never clip trailing characters.
 */
function fitHudWindowToSize(win, size, corner, options = {}) {
  if (!win || (typeof win.isDestroyed === 'function' && win.isDestroyed()) || !size || !size.width || !size.height) return;
  const resolvedCorner = normalizeHudCorner(corner, 'top-right');
  const forceFit = Boolean(options.force || size.force);

  try {
    const cur = win.getBounds();
    const fitted = computeFittedHudSize(cur, size, options);
    const target = computeHudPosition(resolvedCorner, fitted.width, fitted.height, options);

    if (
      forceFit ||
      Math.abs(cur.width - target.width) > 1 ||
      Math.abs(cur.height - target.height) > 1 ||
      Math.abs(cur.x - target.x) > 1 ||
      Math.abs(cur.y - target.y) > 1
    ) {
      const after = applyWindowBoundsExact(win, target) || target;
      const isBottom = String(resolvedCorner || '').startsWith('bottom-');
      if (after.height !== target.height && isBottom) {
        const adjusted = computeHudPosition(resolvedCorner, after.width, after.height, options);
        win.setPosition(adjusted.x, adjusted.y);
      }
    }
  } catch {}
}

/**
 * Configure a BrowserWindow as a clean, click-through, topmost HUD overlay across all apps and workspaces.
 * Uses 'screen-saver' level (highest Win32 HWND_TOPMOST tier in Electron) without { forward: true } hook overhead.
 */
function applyTopmostOverlayFlags(win) {
  if (!win || win.isDestroyed()) return;
  // Never apply WS_EX_LAYERED / setVisibleOnAllWorkspaces / moveTop on a hidden transparent window:
  // Windows DWM/DirectComposition drops the swapchain surface (PrintWindow = 0px) if applied pre-show.
  if (typeof win.isVisible === 'function' && !win.isVisible()) return;
  try {
    win.setIgnoreMouseEvents(true);
    win.setAlwaysOnTop(true, 'screen-saver', 1);
    win.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
    win.moveTop();
  } catch {}
}

/**
 * Keep a visible HUD overlay above borderless / FSO fullscreen apps without stealing focus.
 */
function bumpOverlayTopmost(win) {
  if (!win || win.isDestroyed() || !win.isVisible()) return;
  try {
    win.setAlwaysOnTop(true, 'screen-saver', 1);
    win.moveTop();
  } catch {}
}

function getNativeHwndString(win) {
  if (!win || win.isDestroyed()) return '0';
  try {
    const buf = win.getNativeWindowHandle();
    if (!buf || buf.length < 4) return '0';
    return process.arch === 'x64' && buf.length >= 8
      ? buf.readBigUInt64LE(0).toString()
      : String(buf.readUInt32LE(0));
  } catch {
    return '0';
  }
}

const HUD_CRASH_WINDOW_MS = 30000;
const HUD_MAX_CRASH_RETRIES = 3;
const HUD_CRASH_BACKOFF_MS = [500, 1500, 4000];
const HUD_RESIZE_THROTTLE_MS = 80;

function logHudWarning(deps, msg) {
  if (deps && deps.logger && typeof deps.logger.warn === 'function') {
    try { deps.logger.warn('hud', msg); return; } catch {}
  }
  try {
    const { suiteLogger } = require('./engines/engine-utils');
    if (suiteLogger && typeof suiteLogger.warn === 'function') {
      suiteLogger.warn('hud', msg);
      return;
    }
  } catch {}
  try { console.warn(`[HUD] ${msg}`); } catch {}
}

/**
 * Shared standalone HUD BrowserWindow lifecycle controller:
 * manages window creation (sandbox: true, focusable: false, setIgnoreMouseEvents(true)),
 * display change listeners, hud:resize IPC, opacity, 4-corner anchoring, and render-process-gone recovery.
 * @param {Record<string, any>} [opts]
 */
function createHudWindowController({
  hudKey,
  channel,
  htmlPath,
  preloadPath = path.join(__dirname, 'hud-preload.js'),
  defaultCorner = 'top-right',
  defaultSize = { width: 260, height: 39 },
  getCorner = () => defaultCorner,
  getOpacity = () => DEFAULT_HUD_OPACITY,
  getMargins = () => ({ marginX: 14, marginY: 12 }),
  shouldBeVisible = () => false,
  onDomReady = /** @type {(...args: any[]) => any} */ (() => {}),
  onVisible = /** @type {(...args: any[]) => any} */ (() => {}),
  onResetState = /** @type {(...args: any[]) => any} */ (() => {}),
  onHudHwndChange = /** @type {(...args: any[]) => any} */ (() => {}),
  onCrashLoopExhausted = /** @type {(...args: any[]) => any} */ (() => {}),
  getDisplayPayload = /** @type {(...args: any[]) => any} */ (() => null),
  deps = /** @type {Record<string, any>} */ ({})
} = {}) {
  const WinCtor = deps.BrowserWindow || BrowserWindow;
  const ipc = deps.ipcMain || ipcMain;
  const scr = deps.screen || screen;
  const pm = deps.powerMonitor || powerMonitor;
  const existsFn = deps.existsSync || fs.existsSync;
  const coordinator = deps.hudCoordinator || deps.stackCoordinator || defaultHudStackCoordinator;
  const ownerToken = Symbol(`hud-ctrl-${hudKey || 'unknown'}`);

  let win = null;
  let domReady = false;
  let resizeListener = null;
  let displayMetricsListener = null;
  let displayTopologyListener = null;
  let powerResumeListener = null;
  let recoverTimer = null;
  let crashTimestamps = [];
  let lastResizeAt = 0;
  let pendingResizeSize = null;
  let resizeThrottleTimer = null;

  const syncCoordinator = (patch = {}, { reposition = false, display = null } = {}) => {
    if (!coordinator || !hudKey) return null;
    const corner = normalizeHudCorner(patch.corner !== undefined ? patch.corner : getCorner(), defaultCorner);
    const margins = getMargins(corner) || DEFAULT_HUD_MARGINS[hudKey] || { marginX: 14, marginY: 12 };
    const winAlive = Boolean(win && (typeof win.isDestroyed !== 'function' || !win.isDestroyed()));
    const curBounds = winAlive && typeof win.getBounds === 'function' ? win.getBounds() : null;
    return coordinator.syncHud(hudKey, {
      ownerToken,
      win: winAlive ? win : null,
      corner,
      marginX: margins.marginX,
      marginY: margins.marginY,
      offsetX: normalizeHudOffset(margins.offsetX, 0),
      offsetY: normalizeHudOffset(margins.offsetY, 0),
      width: patch.width !== undefined ? patch.width : (curBounds?.width || defaultSize.width || 260),
      height: patch.height !== undefined ? patch.height : (curBounds?.height || defaultSize.height || 39),
      visible: typeof patch.visible === 'boolean'
        ? patch.visible
        : Boolean(winAlive && typeof win.isVisible === 'function' && win.isVisible()),
      getScreen: () => scr,
      ...patch
    }, { reposition, display });
  };

  const applyHudResize = (size) => {
    const w = Number(size?.width);
    const h = Number(size?.height);
    if (
      !win ||
      win.isDestroyed() ||
      !Number.isFinite(w) ||
      !Number.isFinite(h) ||
      w <= 0 ||
      h <= 0
    ) {
      return;
    }
    const corner = normalizeHudCorner(getCorner(), defaultCorner);
    const margins = getMargins(corner) || { marginX: 14, marginY: 12 };
    const cur = typeof win.getBounds === 'function'
      ? win.getBounds()
      : { width: defaultSize.width || 260, height: defaultSize.height || 39 };
    const display = resolveDisplayForWindow(null, scr, win);
    const maxH = hudKey === 'net' ? 96 : 680;
    const maxW = hudKey === 'net' ? 960 : 1080;
    const fitted = computeFittedHudSize(cur, size, {
      minWidth: 80,
      maxWidth: maxW,
      maxHeight: maxH,
      marginX: margins.marginX,
      display,
      force: Boolean(size && size.force)
    });
    const currentlyVisible = Boolean(typeof win.isVisible === 'function' && win.isVisible());
    if (coordinator && hudKey) {
      syncCoordinator({
        corner,
        marginX: margins.marginX,
        marginY: margins.marginY,
        offsetX: normalizeHudOffset(margins.offsetX, 0),
        offsetY: normalizeHudOffset(margins.offsetY, 0),
        width: fitted.width,
        height: fitted.height,
        visible: currentlyVisible
      }, { reposition: currentlyVisible });
      if (!currentlyVisible) {
        const projected = coordinator.getProjectedPosition(hudKey, {
          corner,
          width: fitted.width,
          height: fitted.height,
          marginX: margins.marginX,
          marginY: margins.marginY,
          offsetX: normalizeHudOffset(margins.offsetX, 0),
          offsetY: normalizeHudOffset(margins.offsetY, 0),
          visible: true,
          screen: scr
        });
        applyWindowBoundsExact(win, projected);
      }
    } else {
      fitHudWindowToSize(win, size, corner, {
        ...margins,
        minWidth: 80,
        maxWidth: 960,
        maxHeight: maxH,
        force: Boolean(size && size.force)
      });
    }
  };

  const attachListeners = () => {
    if (!resizeListener && ipc) {
      resizeListener = (event, size) => {
        const w = Number(size?.width);
        const h = Number(size?.height);
        if (
          win &&
          !win.isDestroyed() &&
          event.sender === win.webContents &&
          Number.isFinite(w) &&
          Number.isFinite(h) &&
          w > 0 &&
          h > 0
        ) {
          if (size && size.force) {
            if (resizeThrottleTimer) {
              clearTimeout(resizeThrottleTimer);
              resizeThrottleTimer = null;
            }
            pendingResizeSize = null;
            lastResizeAt = Date.now();
            applyHudResize(size);
            return;
          }
          const now = Date.now();
          const elapsed = now - lastResizeAt;
          if (elapsed >= HUD_RESIZE_THROTTLE_MS && !resizeThrottleTimer) {
            lastResizeAt = now;
            applyHudResize(size);
          } else {
            pendingResizeSize = size;
            if (!resizeThrottleTimer) {
              resizeThrottleTimer = setTimeout(() => {
                resizeThrottleTimer = null;
                const trailing = pendingResizeSize;
                pendingResizeSize = null;
                if (trailing && win && !win.isDestroyed()) {
                  lastResizeAt = Date.now();
                  applyHudResize(trailing);
                }
              }, Math.max(0, HUD_RESIZE_THROTTLE_MS - elapsed));
              if (typeof resizeThrottleTimer.unref === 'function') resizeThrottleTimer.unref();
            }
          }
        }
      };
      ipc.on('hud:resize', resizeListener);
    }

    if (!displayMetricsListener && scr) {
      displayMetricsListener = (_event, display, changedMetrics) => {
        const relevant = !Array.isArray(changedMetrics) || changedMetrics.length === 0 || changedMetrics.some((m) => (
          m === 'bounds' || m === 'workArea' || m === 'scaleFactor' || m === 'rotation'
        ));
        if (!relevant) return;
        const targetDisplay = resolveDisplayForWindow(null, scr, win);
        const matchesCurrent = !display || !targetDisplay || display.id === targetDisplay.id;
        reanchor({ remeasure: true, display: matchesCurrent ? display : targetDisplay });
      };
      displayTopologyListener = () => {
        reanchor({ remeasure: true });
      };
      scr.on('display-metrics-changed', displayMetricsListener);
      scr.on('display-added', displayTopologyListener);
      scr.on('display-removed', displayTopologyListener);
    }

    if (!powerResumeListener && pm && typeof pm.on === 'function') {
      powerResumeListener = () => {
        if (win && !win.isDestroyed() && shouldBeVisible()) {
          reanchor({ remeasure: false });
          bumpTopmostIfVisible();
        }
      };
      pm.on('resume', powerResumeListener);
      pm.on('unlock-screen', powerResumeListener);
    }
  };

  const detachListeners = () => {
    if (resizeListener && ipc) {
      ipc.removeListener('hud:resize', resizeListener);
      resizeListener = null;
    }
    if (resizeThrottleTimer) {
      clearTimeout(resizeThrottleTimer);
      resizeThrottleTimer = null;
    }
    pendingResizeSize = null;
    if (scr) {
      if (displayMetricsListener) {
        scr.removeListener('display-metrics-changed', displayMetricsListener);
        displayMetricsListener = null;
      }
      if (displayTopologyListener) {
        scr.removeListener('display-added', displayTopologyListener);
        scr.removeListener('display-removed', displayTopologyListener);
        displayTopologyListener = null;
      }
    }
    if (powerResumeListener && pm && typeof pm.removeListener === 'function') {
      pm.removeListener('resume', powerResumeListener);
      pm.removeListener('unlock-screen', powerResumeListener);
      powerResumeListener = null;
    }
    if (recoverTimer) {
      clearTimeout(recoverTimer);
      recoverTimer = null;
    }
  };

  const reanchor = ({ remeasure = true, display: explicitDisplay = null } = {}) => {
    if (!win || win.isDestroyed()) return;
    try {
      const corner = normalizeHudCorner(getCorner(), defaultCorner);
      const margins = getMargins(corner) || { marginX: 14, marginY: 12 };
      const b = win.getBounds();
      const display = resolveDisplayForWindow(explicitDisplay, scr, win);
      const visibleNow = Boolean(typeof win.isVisible === 'function' && win.isVisible());
      if (coordinator && hudKey) {
        syncCoordinator({
          corner,
          marginX: margins.marginX,
          marginY: margins.marginY,
          offsetX: normalizeHudOffset(margins.offsetX, 0),
          offsetY: normalizeHudOffset(margins.offsetY, 0),
          width: b.width,
          height: b.height,
          visible: visibleNow
        }, { reposition: visibleNow, display });
        if (!visibleNow) {
          const projected = coordinator.getProjectedPosition(hudKey, {
            corner,
            width: b.width,
            height: b.height,
            marginX: margins.marginX,
            marginY: margins.marginY,
            offsetX: normalizeHudOffset(margins.offsetX, 0),
            offsetY: normalizeHudOffset(margins.offsetY, 0),
            visible: true,
            display,
            screen: scr
          });
          applyWindowBoundsExact(win, projected);
        }
      } else {
        const anchored = computeHudPosition(corner, b.width, b.height, { ...margins, display });
        applyWindowBoundsExact(win, anchored);
      }
      if (win.isVisible()) {
        applyTopmostOverlayFlags(win);
        onHudHwndChange(hudKey, getNativeHwndString(win));
      }
      if (domReady) {
        const payload = getDisplayPayload({ corner, remeasure, display });
        if (payload && typeof payload === 'object') {
          win.webContents.send(channel, payload);
        }
      }
    } catch {}
  };

  const createOrShow = () => {
    if (!WinCtor) return null;
    if (win && !win.isDestroyed()) {
      if (domReady && shouldBeVisible()) {
        syncCoordinator({ visible: true }, { reposition: true });
        if (!win.isVisible()) win.showInactive();
        applyTopmostOverlayFlags(win);
        onHudHwndChange(hudKey, getNativeHwndString(win));
        onVisible();
      }
      return win;
    }

    domReady = false;
    onResetState();
    const corner = normalizeHudCorner(getCorner(), defaultCorner);
    const margins = getMargins(corner) || { marginX: 14, marginY: 12 };
    const initW = defaultSize.width || 260;
    const initH = defaultSize.height || 39;
    const initialBounds = (coordinator && hudKey)
      ? coordinator.getProjectedPosition(hudKey, {
          corner,
          width: initW,
          height: initH,
          marginX: margins.marginX,
          marginY: margins.marginY,
          offsetX: normalizeHudOffset(margins.offsetX, 0),
          offsetY: normalizeHudOffset(margins.offsetY, 0),
          visible: true,
          screen: scr
        })
      : computeHudPosition(corner, initW, initH, margins);
    const winIcon = (deps.getIcon ? deps.getIcon() : null) || getPreferredWindowIcon() || getAppNativeIcon();

    win = new WinCtor({
      ...initialBounds,
      frame: false,
      transparent: true,
      backgroundColor: '#00000000',
      alwaysOnTop: true,
      skipTaskbar: true,
      resizable: false,
      thickFrame: false,
      useContentSize: false,
      focusable: false,
      hasShadow: false,
      show: false,
      ...(winIcon ? { icon: winIcon } : {}),
      webPreferences: {
        preload: preloadPath,
        contextIsolation: true,
        nodeIntegration: false,
        sandbox: true,
        backgroundThrottling: false
      }
    });

    syncCoordinator({
      win,
      visible: false,
      corner,
      marginX: margins.marginX,
      marginY: margins.marginY,
      offsetX: normalizeHudOffset(margins.offsetX, 0),
      offsetY: normalizeHudOffset(margins.offsetY, 0),
      width: initialBounds.width,
      height: initialBounds.height
    });

    // Click-through mouse pass-through (no { forward: true } hook) can be set safely at creation;
    // topmost/workspace/moveTop DWM flags are applied only after showInactive() to preserve DirectComposition surface.
    try { win.setIgnoreMouseEvents(true); } catch {}

    if (win.webContents && typeof win.webContents.setWindowOpenHandler === 'function') {
      win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
    }
    if (win.webContents && typeof win.webContents.on === 'function') {
      const guardHudNavigation = (event, targetUrl) => {
        try {
          const parsed = new URL(String(targetUrl || ''));
          if (parsed.protocol !== 'file:' || !htmlPath) {
            event.preventDefault?.();
            return;
          }
          const expected = path.resolve(htmlPath).toLowerCase();
          const actual = path.resolve(fileURLToPath(parsed)).toLowerCase();
          if (actual !== expected) {
            event.preventDefault?.();
          }
        } catch {
          event.preventDefault?.();
        }
      };
      win.webContents.on('will-navigate', guardHudNavigation);
      win.webContents.on('will-redirect', guardHudNavigation);
    }
    attachListeners();

    if (htmlPath && existsFn(htmlPath)) {
      win.loadFile(htmlPath);
    }

    win.webContents.on('did-start-loading', () => {
      domReady = false;
    });

    win.webContents.on('did-finish-load', () => {
      if (!win || win.isDestroyed()) return;
      domReady = true;
      if (shouldBeVisible()) {
        syncCoordinator({ visible: true }, { reposition: true });
        if (!win.isVisible()) win.showInactive();
        applyTopmostOverlayFlags(win);
        onHudHwndChange(hudKey, getNativeHwndString(win));
      } else {
        syncCoordinator({ visible: false }, { reposition: true });
      }
      onDomReady();
    });

    win.webContents.on('render-process-gone', (_event, details) => {
      const reason = details && details.reason ? String(details.reason) : 'unknown';
      const exitCode = details && details.exitCode !== undefined ? details.exitCode : 'unknown';
      logHudWarning(deps, `HUD "${hudKey}" render-process-gone (reason=${reason}, exitCode=${exitCode})`);
      domReady = false;
      onResetState();
      onHudHwndChange(hudKey, '0');
      coordinator?.removeHud(hudKey, ownerToken);
      detachListeners();
      try { if (win && !win.isDestroyed()) win.destroy(); } catch {}
      win = null;

      const now = Date.now();
      crashTimestamps = crashTimestamps.filter((ts) => (now - ts) <= HUD_CRASH_WINDOW_MS);
      crashTimestamps.push(now);

      if (crashTimestamps.length > HUD_MAX_CRASH_RETRIES) {
        const attempts = crashTimestamps.length;
        crashTimestamps = [];
        logHudWarning(
          deps,
          `HUD "${hudKey}" disabled after exceeding ${HUD_MAX_CRASH_RETRIES} crash retries in ${HUD_CRASH_WINDOW_MS / 1000}s (last reason=${reason}, exitCode=${exitCode}).`
        );
        try {
          onCrashLoopExhausted({ hudKey, reason, exitCode, attempts });
        } catch {}
        return;
      }

      const retryIndex = crashTimestamps.length - 1;
      const delayMs = HUD_CRASH_BACKOFF_MS[retryIndex] ?? HUD_CRASH_BACKOFF_MS[HUD_CRASH_BACKOFF_MS.length - 1];
      recoverTimer = setTimeout(() => {
        recoverTimer = null;
        if (shouldBeVisible()) createOrShow();
      }, delayMs);
      if (typeof recoverTimer.unref === 'function') recoverTimer.unref();
    });

    win.on?.('show', () => {
      if (win && !win.isDestroyed() && win.isVisible()) {
        bumpOverlayTopmost(win);
      }
    });

    win.once('ready-to-show', () => {
      if (!win || win.isDestroyed()) return;
      if (shouldBeVisible() && !win.isVisible()) {
        syncCoordinator({ visible: true }, { reposition: true });
        win.showInactive();
        applyTopmostOverlayFlags(win);
        onHudHwndChange(hudKey, getNativeHwndString(win));
      } else if (win.isVisible()) {
        applyTopmostOverlayFlags(win);
      }
      if (domReady) {
        onVisible();
      }
    });

    win.on('closed', () => {
      domReady = false;
      detachListeners();
      onHudHwndChange(hudKey, '0');
      win = null;
      coordinator?.removeHud(hudKey, ownerToken);
      onResetState();
    });

    return win;
  };

  const hide = () => {
    onHudHwndChange(hudKey, '0');
    if (win && !win.isDestroyed() && win.isVisible()) {
      try { win.hide(); } catch {}
    }
    syncCoordinator({ visible: false }, { reposition: true });
  };

  const destroy = () => {
    domReady = false;
    onHudHwndChange(hudKey, '0');
    detachListeners();
    const oldWin = win;
    win = null;
    if (oldWin && !oldWin.isDestroyed()) {
      try { oldWin.destroy(); } catch {}
    }
    coordinator?.removeHud(hudKey, ownerToken);
    onResetState();
  };

  const showInactiveAndTrack = () => {
    if (!win || win.isDestroyed() || !domReady) return false;
    if (!shouldBeVisible()) {
      hide();
      return false;
    }
    if (!win.isVisible()) {
      syncCoordinator({ visible: true }, { reposition: true });
      win.showInactive();
      applyTopmostOverlayFlags(win);
      onHudHwndChange(hudKey, getNativeHwndString(win));
      return true;
    }
    return false;
  };

  const bumpTopmostIfVisible = () => {
    if (!shouldBeVisible()) {
      hide();
      return;
    }
    if (!win || win.isDestroyed() || !domReady) return;
    if (!win.isVisible()) {
      syncCoordinator({ visible: true }, { reposition: true });
      win.showInactive();
      applyTopmostOverlayFlags(win);
      onHudHwndChange(hudKey, getNativeHwndString(win));
    } else {
      bumpOverlayTopmost(win);
    }
  };

  const sendPayload = (payload) => {
    if (!win || win.isDestroyed() || !domReady || !payload) return false;
    try {
      win.webContents.send(channel, payload);
      return true;
    } catch {
      return false;
    }
  };

  return {
    createOrShow,
    hide,
    destroy,
    reanchor,
    showInactiveAndTrack,
    bumpTopmostIfVisible,
    sendPayload,
    isDomReady: () => domReady,
    isVisible: () => Boolean(win && !win.isDestroyed() && win.isVisible()),
    getWindow: () => win,
    getCoordinator: () => coordinator,
    getCrashState: () => ({ recentCrashes: crashTimestamps.length, maxRetries: HUD_MAX_CRASH_RETRIES, windowMs: HUD_CRASH_WINDOW_MS })
  };
}

module.exports = {
  VALID_HUD_CORNERS,
  VALID_HUD_LAYOUTS,
  DEFAULT_STATS_HUD_LAYOUT,
  DEFAULT_HUD_OPACITY,
  MIN_HUD_OPACITY,
  MAX_HUD_OPACITY,
  HUD_STACK_GAP,
  DEFAULT_HUD_TOGGLE_HOTKEY,
  DEFAULT_STATS_HUD_METRICS,
  DEFAULT_NET_HUD_METRICS,
  VISUAL_ONLY_HUD_METRIC_KEYS,
  normalizeHudCorner,
  normalizeHudLayout,
  getOptionCSideEdgePreset,
  normalizeHudFontSize,
  normalizeHudOpacity,
  normalizeHudOffset,
  normalizeStatsHudMetrics,
  normalizeNetHudMetrics,
  hasAnyHudMetricEnabled,
  validateHudHotkey,
  normalizeHudHotkey,
  computeHudPosition,
  computeFittedHudSize,
  computeDualHudLayout,
  createHudStackCoordinator,
  defaultHudStackCoordinator,
  fitHudWindowToSize,
  applyTopmostOverlayFlags,
  bumpOverlayTopmost,
  getNativeHwndString,
  buildDisplayMeta,
  createHudWindowController,
  resolveAppIconPaths,
  getAppNativeIcon,
  getPreferredWindowIcon
};
