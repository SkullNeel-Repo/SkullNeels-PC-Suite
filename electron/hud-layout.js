const electronMod = require('electron');
const electronApi = (electronMod && typeof electronMod === 'object') ? electronMod : {};
const { screen, nativeImage, BrowserWindow, ipcMain } = electronApi;
const path = require('path');
const fs = require('fs');

const VALID_HUD_CORNERS = ['top-left', 'top-right', 'bottom-left', 'bottom-right'];
const DEFAULT_HUD_OPACITY = 1.0;
const MIN_HUD_OPACITY = 0.4;
const MAX_HUD_OPACITY = 1.0;
const DEFAULT_HUD_TOGGLE_HOTKEY = 'Alt+Shift+O';

const DEFAULT_STATS_HUD_METRICS = {
  fps: true,
  fps1Low: true,
  fps01Low: false,
  frameTimeMs: true,
  cpuUsage: true,
  cpuTemp: true,
  gpuUsage: true,
  gpuTemp: true
};

const DEFAULT_NET_HUD_METRICS = {
  download: true,
  upload: true,
  sessionTotal: true
};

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
  return Object.values(metrics).some((v) => v === true);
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
 * Supports all 4 corners ('top-left', 'top-right', 'bottom-left', 'bottom-right'):
 * uses workArea for bottom corners (above taskbar) and bounds for top corners.
 */
function computeHudPosition(corner, width, height, { marginX = 14, marginY = 12, display: explicitDisplay = null } = {}) {
  const resolvedCorner = normalizeHudCorner(corner, 'top-right');
  const display = explicitDisplay || (screen && typeof screen.getPrimaryDisplay === 'function' ? screen.getPrimaryDisplay() : null) || {
    bounds: { x: 0, y: 0, width: 1920, height: 1080 },
    workArea: { x: 0, y: 0, width: 1920, height: 1032 }
  };
  const isBottom = resolvedCorner === 'bottom-left' || resolvedCorner === 'bottom-right';
  const isRight = resolvedCorner === 'top-right' || resolvedCorner === 'bottom-right';
  const area = isBottom
    ? (display.workArea || display.bounds)
    : (display.bounds || display.workArea);

  const w = Math.max(80, Math.round(width));
  const h = Math.max(24, Math.round(height));

  return {
    x: isRight ? Math.round(area.x + area.width - w - marginX) : Math.round(area.x + marginX),
    y: isBottom ? Math.round(area.y + area.height - h - marginY) : Math.round(area.y + marginY),
    width: w,
    height: h
  };
}

/**
 * Resize and re-anchor a HUD BrowserWindow with generous transparent click-through headroom
 * and shrink hysteresis so fractional DPI rounding or digit shifts never clip trailing characters.
 */
function fitHudWindowToSize(win, size, corner, options = {}) {
  if (!win || (typeof win.isDestroyed === 'function' && win.isDestroyed()) || !size || !size.width || !size.height) return;
  const resolvedCorner = normalizeHudCorner(corner, 'top-right');
  const minWidth = options.minWidth || 80;
  const maxWidth = options.maxWidth || 960;
  const minHeight = options.minHeight || 28;
  const maxHeight = options.maxHeight || 72;
  const forceFit = Boolean(options.force || size.force);

  try {
    const cur = win.getBounds();
    // Reserve 28px invisible padding + snap upward in 24px steps so digit widths never clip or thrash
    const paddedW = Math.ceil(size.width) + 28;
    const bucketW = Math.ceil(paddedW / 24) * 24;
    const neededW = Math.max(minWidth, Math.min(maxWidth, bucketW));

    let targetW = cur.width || neededW;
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
    const curH = cur.height || 0;
    const effectiveH = (forceFit || rawH > curH || (curH - rawH >= 6)) ? rawH : curH;
    const target = computeHudPosition(resolvedCorner, targetW, effectiveH, options);

    if (
      forceFit ||
      Math.abs(cur.width - target.width) > 1 ||
      Math.abs(cur.height - target.height) > 1 ||
      Math.abs(cur.x - target.x) > 1 ||
      Math.abs(cur.y - target.y) > 1
    ) {
      win.setBounds(target);
      const after = win.getBounds();
      const isBottom = resolvedCorner === 'bottom-left' || resolvedCorner === 'bottom-right';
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

/**
 * Shared standalone HUD BrowserWindow lifecycle controller:
 * manages window creation (sandbox: true, focusable: false, setIgnoreMouseEvents(true)),
 * display change listeners, hud:resize IPC, opacity, 4-corner anchoring, and render-process-gone recovery.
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
  onDomReady = () => {},
  onVisible = () => {},
  onResetState = () => {},
  onHudHwndChange = () => {},
  getDisplayPayload = () => null,
  deps = {}
} = {}) {
  const WinCtor = deps.BrowserWindow || BrowserWindow;
  const ipc = deps.ipcMain || ipcMain;
  const scr = deps.screen || screen;
  const existsFn = deps.existsSync || fs.existsSync;

  let win = null;
  let domReady = false;
  let resizeListener = null;
  let displayListener = null;
  let recoverTimer = null;

  const setOpacity = (opacityVal) => {
    if (!win || win.isDestroyed()) return;
    try {
      const clamped = normalizeHudOpacity(opacityVal, DEFAULT_HUD_OPACITY);
      if (typeof win.setOpacity === 'function') {
        win.setOpacity(clamped);
      }
    } catch {}
  };

  const attachListeners = () => {
    if (!resizeListener && ipc) {
      resizeListener = (event, size) => {
        if (win && !win.isDestroyed() && event.sender === win.webContents) {
          const corner = normalizeHudCorner(getCorner(), defaultCorner);
          const margins = getMargins(corner) || { marginX: 14, marginY: 12 };
          fitHudWindowToSize(win, size, corner, {
            ...margins,
            minWidth: 80,
            maxWidth: 960,
            maxHeight: 72,
            force: Boolean(size && size.force)
          });
        }
      };
      ipc.on('hud:resize', resizeListener);
    }

    if (!displayListener && scr) {
      displayListener = () => {
        reanchor({ remeasure: true });
      };
      scr.on('display-metrics-changed', displayListener);
      scr.on('display-added', displayListener);
      scr.on('display-removed', displayListener);
    }
  };

  const detachListeners = () => {
    if (resizeListener && ipc) {
      ipc.removeListener('hud:resize', resizeListener);
      resizeListener = null;
    }
    if (displayListener && scr) {
      scr.removeListener('display-metrics-changed', displayListener);
      scr.removeListener('display-added', displayListener);
      scr.removeListener('display-removed', displayListener);
      displayListener = null;
    }
    if (recoverTimer) {
      clearTimeout(recoverTimer);
      recoverTimer = null;
    }
  };

  const reanchor = ({ remeasure = true } = {}) => {
    if (!win || win.isDestroyed()) return;
    try {
      const corner = normalizeHudCorner(getCorner(), defaultCorner);
      const margins = getMargins(corner) || { marginX: 14, marginY: 12 };
      const b = win.getBounds();
      const anchored = computeHudPosition(corner, b.width, b.height, margins);
      win.setBounds(anchored);
      applyTopmostOverlayFlags(win);
      setOpacity(getOpacity());
      if (win.isVisible()) {
        onHudHwndChange(hudKey, getNativeHwndString(win));
      }
      if (domReady) {
        const payload = getDisplayPayload({ corner, remeasure });
        if (payload && typeof payload === 'object') {
          win.webContents.send(channel, payload);
        }
      }
    } catch {}
  };

  const createOrShow = () => {
    if (!WinCtor) return null;
    if (win && !win.isDestroyed()) {
      setOpacity(getOpacity());
      if (domReady && shouldBeVisible()) {
        applyTopmostOverlayFlags(win);
        if (!win.isVisible()) win.showInactive();
        onHudHwndChange(hudKey, getNativeHwndString(win));
        onVisible();
      }
      return win;
    }

    domReady = false;
    onResetState();
    const corner = normalizeHudCorner(getCorner(), defaultCorner);
    const margins = getMargins(corner) || { marginX: 14, marginY: 12 };
    const initialBounds = computeHudPosition(corner, defaultSize.width || 260, defaultSize.height || 39, margins);
    const winIcon = (deps.getIcon ? deps.getIcon() : null) || getPreferredWindowIcon() || getAppNativeIcon();

    win = new WinCtor({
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
        preload: preloadPath,
        contextIsolation: true,
        nodeIntegration: false,
        sandbox: true,
        backgroundThrottling: false
      }
    });

    setOpacity(getOpacity());
    applyTopmostOverlayFlags(win);
    if (win.webContents && typeof win.webContents.setWindowOpenHandler === 'function') {
      win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
    }
    if (win.webContents && typeof win.webContents.on === 'function') {
      win.webContents.on('will-navigate', (event, targetUrl) => {
        try {
          const parsed = new URL(String(targetUrl || ''));
          if (parsed.protocol !== 'file:' || !htmlPath) {
            event.preventDefault?.();
            return;
          }
          const expected = path.resolve(htmlPath).replace(/\\/g, '/').toLowerCase();
          const actual = decodeURIComponent(parsed.pathname).replace(/^\/([A-Za-z]:)/, '$1').replace(/\\/g, '/').toLowerCase();
          if (actual !== expected) {
            event.preventDefault?.();
          }
        } catch {
          event.preventDefault?.();
        }
      });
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
      setOpacity(getOpacity());
      applyTopmostOverlayFlags(win);
      if (shouldBeVisible()) {
        win.showInactive();
        onHudHwndChange(hudKey, getNativeHwndString(win));
      }
      onDomReady();
    });

    win.webContents.on('render-process-gone', () => {
      domReady = false;
      onResetState();
      onHudHwndChange(hudKey, '0');
      try { if (win && !win.isDestroyed()) win.destroy(); } catch {}
      win = null;
      if (recoverTimer) clearTimeout(recoverTimer);
      recoverTimer = setTimeout(() => {
        recoverTimer = null;
        if (shouldBeVisible()) createOrShow();
      }, 400);
      if (typeof recoverTimer.unref === 'function') recoverTimer.unref();
    });

    win.once('ready-to-show', () => {
      if (!win || win.isDestroyed()) return;
      setOpacity(getOpacity());
      applyTopmostOverlayFlags(win);
      if (shouldBeVisible() && !win.isVisible()) {
        win.showInactive();
        onHudHwndChange(hudKey, getNativeHwndString(win));
      }
      if (domReady) {
        onVisible();
      }
    });

    win.on('closed', () => {
      domReady = false;
      onHudHwndChange(hudKey, '0');
      win = null;
      onResetState();
    });

    return win;
  };

  const hide = () => {
    onHudHwndChange(hudKey, '0');
    if (win && !win.isDestroyed() && win.isVisible()) {
      try { win.hide(); } catch {}
    }
  };

  const destroy = () => {
    domReady = false;
    onHudHwndChange(hudKey, '0');
    detachListeners();
    if (win && !win.isDestroyed()) {
      try { win.destroy(); } catch {}
    }
    win = null;
    onResetState();
  };

  const showInactiveAndTrack = () => {
    if (!win || win.isDestroyed() || !domReady) return false;
    if (!shouldBeVisible()) {
      hide();
      return false;
    }
    setOpacity(getOpacity());
    if (!win.isVisible()) {
      applyTopmostOverlayFlags(win);
      win.showInactive();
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
      applyTopmostOverlayFlags(win);
      win.showInactive();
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
    setOpacity,
    showInactiveAndTrack,
    bumpTopmostIfVisible,
    sendPayload,
    isDomReady: () => domReady,
    isVisible: () => Boolean(win && !win.isDestroyed() && win.isVisible()),
    getWindow: () => win
  };
}

module.exports = {
  VALID_HUD_CORNERS,
  DEFAULT_HUD_OPACITY,
  MIN_HUD_OPACITY,
  MAX_HUD_OPACITY,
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
  computeHudPosition,
  fitHudWindowToSize,
  applyTopmostOverlayFlags,
  bumpOverlayTopmost,
  getNativeHwndString,
  createHudWindowController,
  resolveAppIconPaths,
  getAppNativeIcon,
  getPreferredWindowIcon
};
