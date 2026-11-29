const { screen, nativeImage } = require('electron');
const path = require('path');
const fs = require('fs');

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
 * Supports 'top-right' (desktop/game overlay) and 'bottom-left' (just above Windows taskbar).
 */
function computeHudPosition(corner, width, height, { marginX = 14, marginY = 12 } = {}) {
  const display = screen.getPrimaryDisplay();
  const area = corner === 'bottom-left'
    ? (display.workArea || display.bounds)
    : (display.bounds || display.workArea);

  const w = Math.max(80, Math.round(width));
  const h = Math.max(24, Math.round(height));

  if (corner === 'bottom-left') {
    return {
      x: Math.round(area.x + marginX),
      y: Math.round(area.y + area.height - h - marginY),
      width: w,
      height: h
    };
  }

  return {
    x: Math.round(area.x + area.width - w - marginX),
    y: Math.round(area.y + marginY),
    width: w,
    height: h
  };
}

/**
 * Resize and re-anchor a HUD BrowserWindow with generous transparent click-through headroom
 * and shrink hysteresis so fractional DPI rounding or digit shifts never clip trailing characters.
 */
function fitHudWindowToSize(win, size, corner, options = {}) {
  if (!win || win.isDestroyed() || !size || !size.width || !size.height) return;
  const minWidth = options.minWidth || 160;
  const maxWidth = options.maxWidth || 780;
  const minHeight = options.minHeight || 28;
  const maxHeight = options.maxHeight || 72;
  const forceFit = Boolean(options.force);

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
    const target = computeHudPosition(corner, targetW, effectiveH, options);

    if (
      forceFit ||
      Math.abs(cur.width - target.width) > 1 ||
      Math.abs(cur.height - target.height) > 1 ||
      Math.abs(cur.x - target.x) > 1 ||
      Math.abs(cur.y - target.y) > 1
    ) {
      win.setBounds(target);
      const after = win.getBounds();
      if (after.height !== target.height && corner === 'bottom-left') {
        const adjusted = computeHudPosition(corner, after.width, after.height, options);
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

module.exports = {
  computeHudPosition,
  fitHudWindowToSize,
  applyTopmostOverlayFlags,
  bumpOverlayTopmost,
  getNativeHwndString,
  resolveAppIconPaths,
  getAppNativeIcon,
  getPreferredWindowIcon
};
