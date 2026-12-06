const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');

const REPO_ROOT = path.resolve(__dirname, '..');
const {
  computeHudPosition,
  computeDualHudLayout,
  createHudWindowController,
  normalizeHudOpacity,
  normalizeStatsHudMetrics,
  normalizeNetHudMetrics,
  DEFAULT_STATS_HUD_METRICS,
  DEFAULT_NET_HUD_METRICS
} = require('../electron/hud-layout');
const trayModule = require('../electron/tray');

test('hud-preload.js contains zero non-Electron require() calls for strict sandbox: true compatibility', () => {
  const preloadSrc = fs.readFileSync(path.join(REPO_ROOT, 'electron', 'hud-preload.js'), 'utf8');
  const requireMatches = [...preloadSrc.matchAll(/\brequire\s*\(\s*['"]([^'"]+)['"]\s*\)/g)].map((m) => m[1]);
  assert.ok(requireMatches.length >= 1, 'hud-preload.js should require electron');
  for (const mod of requireMatches) {
    assert.equal(mod, 'electron', `Disallowed non-Electron require("${mod}") in sandboxed hud-preload.js`);
  }
  assert.ok(!/\bimport\s+/.test(preloadSrc), 'hud-preload.js must not use ESM import statements');
});

test('overlay.html and tray-widget.html have zero inline <script> tags under strict script-src CSP', () => {
  for (const [htmlFile, expectedScripts] of [
    ['overlay.html', ['./hud-theme.js', './overlay-renderer.js']],
    ['tray-widget.html', ['./hud-theme.js', './tray-widget-renderer.js']]
  ]) {
    const htmlPath = path.join(REPO_ROOT, 'electron', htmlFile);
    const html = fs.readFileSync(htmlPath, 'utf8');

    // Verify CSP meta forbids unsafe-inline in script-src
    assert.match(html, /script-src\s+'self'\s+file:/i, `${htmlFile} must enforce strict script-src 'self' file:`);
    assert.doesNotMatch(html, /script-src[^;]*'unsafe-inline'/i, `${htmlFile} must not allow 'unsafe-inline' in script-src`);

    // Verify every <script> tag has a non-empty src attribute and empty inline body
    const scriptTags = [...html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)];
    assert.ok(scriptTags.length >= expectedScripts.length, `${htmlFile} missing expected external <script> tags`);
    const foundSrcs = [];
    for (const [, attrs, body] of scriptTags) {
      const srcMatch = attrs.match(/\bsrc\s*=\s*['"]([^'"]+)['"]/i);
      assert.ok(srcMatch && srcMatch[1], `${htmlFile} contains an inline <script> without src`);
      assert.equal(body.trim(), '', `${htmlFile} <script src="${srcMatch[1]}"> must have an empty inline body`);
      foundSrcs.push(srcMatch[1]);
      const resolved = path.join(REPO_ROOT, 'electron', srcMatch[1]);
      assert.ok(fs.existsSync(resolved), `${htmlFile} referenced script does not exist: ${resolved}`);
    }
    for (const exp of expectedScripts) {
      assert.ok(foundSrcs.includes(exp), `${htmlFile} missing script ${exp}`);
    }
  }
});

test('hud-layout.js clamps integer bounds across 1080p/1440p/4K and 125%/150% DPI without NaN or 0x0, and stacks zero-overlap', () => {
  const displays = [
    // 1080p @ 100%
    { bounds: { x: 0, y: 0, width: 1920, height: 1080 }, workArea: { x: 0, y: 0, width: 1920, height: 1032 } },
    // 1080p @ 125% (logical 1536x864)
    { bounds: { x: 0, y: 0, width: 1536, height: 864 }, workArea: { x: 0, y: 0, width: 1536, height: 824 } },
    // 1440p @ 125% (logical 2048x1152)
    { bounds: { x: 0, y: 0, width: 2048, height: 1152 }, workArea: { x: 0, y: 0, width: 2048, height: 1104 } },
    // 4K @ 150% (logical 2560x1440)
    { bounds: { x: 0, y: 0, width: 2560, height: 1440 }, workArea: { x: 0, y: 0, width: 2560, height: 1392 } }
  ];

  for (const display of displays) {
    for (const corner of ['top-left', 'top-right', 'bottom-left', 'bottom-right']) {
      // Test normal + NaN/0x0 fallback inputs
      for (const [w, h] of [[340, 38], [NaN, 0], [0, NaN]]) {
        const pos = computeHudPosition(corner, w, h, { display });
        assert.ok(Number.isInteger(pos.x) && Number.isInteger(pos.y), 'x/y must be integers');
        assert.ok(Number.isInteger(pos.width) && pos.width >= 80, 'width must be >= 80 integer');
        assert.ok(Number.isInteger(pos.height) && pos.height >= 24, 'height must be >= 24 integer');
        const area = corner.startsWith('bottom') ? display.workArea : display.bounds;
        assert.ok(pos.x >= area.x && pos.x + pos.width <= area.x + area.width, `x out of bounds for ${corner}`);
        assert.ok(pos.y >= area.y && pos.y + pos.height <= area.y + area.height, `y out of bounds for ${corner}`);
      }

      // Same-corner stacking must produce zero overlap
      const layout = computeDualHudLayout({
        stats: { visible: true, corner, width: 340, height: 38 },
        net: { visible: true, corner, width: 240, height: 34 },
        display
      });
      assert.equal(layout.stacked, true);
      assert.ok(layout.stats.y + layout.stats.height <= layout.net.y, `Overlap on ${corner}: stats=${JSON.stringify(layout.stats)} net=${JSON.stringify(layout.net)}`);
    }
  }
});

test('hud-layout.js temporarily enables resizable before setBounds on non-resizable windows', () => {
  const calls = [];
  let resizable = false;
  let bounds = { x: 100, y: 12, width: 260, height: 39 };
  const fakeWin = {
    isDestroyed: () => false,
    isVisible: () => true,
    isResizable: () => resizable,
    setResizable: (v) => {
      resizable = Boolean(v);
      calls.push(['setResizable', resizable]);
    },
    getBounds: () => ({ ...bounds }),
    setBounds: (b) => {
      assert.equal(resizable, true, 'setResizable(true) must be active before setBounds');
      bounds = { ...b };
      calls.push(['setBounds', bounds]);
    },
    setPosition: (x, y) => { bounds = { ...bounds, x, y }; },
    setIgnoreMouseEvents: () => {},
    setAlwaysOnTop: () => {},
    setVisibleOnAllWorkspaces: () => {},
    moveTop: () => {},
    setOpacity: () => {},
    once: () => {},
    on: () => {},
    loadFile: () => {},
    webContents: {
      on: () => {},
      send: () => {},
      setWindowOpenHandler: () => {}
    }
  };

  class FakeBrowserWindow {
    constructor(opts) {
      resizable = Boolean(opts.resizable);
      bounds = { x: opts.x, y: opts.y, width: opts.width, height: opts.height };
      return fakeWin;
    }
  }

  let resizeHandler = null;
  const fakeIpc = {
    on: (ch, fn) => { if (ch === 'hud:resize') resizeHandler = fn; },
    removeListener: () => {}
  };
  const fakeScreen = {
    getPrimaryDisplay: () => ({
      bounds: { x: 0, y: 0, width: 1920, height: 1080 },
      workArea: { x: 0, y: 0, width: 1920, height: 1032 }
    }),
    getDisplayMatching: () => ({
      bounds: { x: 0, y: 0, width: 1920, height: 1080 },
      workArea: { x: 0, y: 0, width: 1920, height: 1032 }
    }),
    on: () => {},
    removeListener: () => {}
  };

  const ctrl = createHudWindowController({
    hudKey: 'stats',
    channel: 'hud:payload',
    htmlPath: path.join(REPO_ROOT, 'electron', 'overlay.html'),
    defaultSize: { width: 340, height: 38 },
    shouldBeVisible: () => true,
    deps: { BrowserWindow: FakeBrowserWindow, ipcMain: fakeIpc, screen: fakeScreen }
  });

  ctrl.createOrShow();
  assert.ok(resizeHandler, 'hud:resize listener should be registered');
  resizeHandler({ sender: fakeWin.webContents }, { width: 410, height: 30, force: true });

  assert.ok(calls.some(([op, val]) => op === 'setResizable' && val === true));
  assert.ok(calls.some(([op]) => op === 'setBounds'));
  assert.equal(resizable, false, 'resizable must be restored to false after setBounds');
  assert.ok(bounds.width > 340, 'window width should update when setResizable(true) wraps setBounds');
});

test('legacy/corrupted tray_settings.json recovers to visible HUD defaults', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'sn-hud-settings-'));
  const settingsFile = path.join(tmpDir, 'tray_settings.json');
  try {
    fs.writeFileSync(settingsFile, JSON.stringify({
      hudOpacity: 0,
      hudFontSize: 'invalid-size',
      statsHudCorner: 'center-middle',
      netHudCorner: null
    }), 'utf8');

    const loaded = trayModule.loadSettings(true, { settingsPath: settingsFile });
    assert.ok(loaded.hudOpacity >= 0.4 && loaded.hudOpacity <= 1.0, `Expected clamped opacity >= 0.4, got ${loaded.hudOpacity}`);
    assert.equal(loaded.hudFontSize, 'medium');
    assert.equal(loaded.statsHudCorner, 'top-right');
    assert.equal(loaded.netHudCorner, 'bottom-left');
    assert.deepEqual(loaded.statsHudMetrics, DEFAULT_STATS_HUD_METRICS);
    assert.deepEqual(loaded.netHudMetrics, DEFAULT_NET_HUD_METRICS);

    // Also verify direct normalizers
    assert.equal(normalizeHudOpacity(0), 0.4);
    assert.equal(normalizeHudOpacity(NaN), 1.0);
    assert.deepEqual(normalizeStatsHudMetrics(undefined), DEFAULT_STATS_HUD_METRICS);
    assert.deepEqual(normalizeNetHudMetrics(null), DEFAULT_NET_HUD_METRICS);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('HUD controllers never call native win.setOpacity() and use Windows-safe BrowserWindow flags', () => {
  const hudFiles = [
    path.join(__dirname, '..', 'electron', 'hud-layout.js'),
    path.join(__dirname, '..', 'electron', 'overlay.js'),
    path.join(__dirname, '..', 'electron', 'tray.js')
  ];

  for (const filePath of hudFiles) {
    const src = fs.readFileSync(filePath, 'utf8');
    assert.equal(
      /\.setOpacity\s*\(/.test(src),
      false,
      `${path.basename(filePath)} must NOT call .setOpacity() on transparent Windows HUDs`
    );
  }

  const hudLayoutSrc = fs.readFileSync(hudFiles[0], 'utf8');
  assert.match(hudLayoutSrc, /transparent:\s*true/);
  assert.match(hudLayoutSrc, /frame:\s*false/);
  assert.match(hudLayoutSrc, /thickFrame:\s*false/);
  assert.match(hudLayoutSrc, /backgroundColor:\s*'#00000000'/);
  assert.match(hudLayoutSrc, /useContentSize:\s*false/);
  assert.match(hudLayoutSrc, /sandbox:\s*true/);
  assert.match(hudLayoutSrc, /focusable:\s*false/);
  assert.equal(/\bparent\s*:/.test(hudLayoutSrc), false, 'HUD BrowserWindow must never bind parent:');
  assert.equal(/setIgnoreMouseEvents\([^)]*forward\s*:\s*true/.test(hudLayoutSrc), false, 'HUD must never use setIgnoreMouseEvents(..., { forward: true })');

  const ovRendererSrc = fs.readFileSync(path.join(__dirname, '..', 'electron', 'overlay-renderer.js'), 'utf8');
  const netRendererSrc = fs.readFileSync(path.join(__dirname, '..', 'electron', 'tray-widget-renderer.js'), 'utf8');
  assert.match(ovRendererSrc, /hudRootEl\.style\.opacity/);
  assert.match(netRendererSrc, /hudRootEl\.style\.opacity/);
});

test('Phase 2: applyTopmostOverlayFlags is never applied while HUD window is hidden', () => {
  const { applyTopmostOverlayFlags } = require('../electron/hud-layout');
  const calls = [];
  const hiddenWin = {
    isDestroyed: () => false,
    isVisible: () => false,
    setIgnoreMouseEvents: () => calls.push('setIgnoreMouseEvents'),
    setAlwaysOnTop: () => calls.push('setAlwaysOnTop'),
    setVisibleOnAllWorkspaces: () => calls.push('setVisibleOnAllWorkspaces'),
    moveTop: () => calls.push('moveTop')
  };
  applyTopmostOverlayFlags(hiddenWin);
  assert.deepEqual(calls, [], 'Must not apply topmost/layered flags while hidden (prevents DWM 0px surface)');

  const visibleWin = { ...hiddenWin, isVisible: () => true };
  applyTopmostOverlayFlags(visibleWin);
  assert.deepEqual(calls, ['setIgnoreMouseEvents', 'setAlwaysOnTop', 'setVisibleOnAllWorkspaces', 'moveTop']);
});

test('Phase 3: computeHudPosition & display listeners adapt to top/left/right taskbars, DPI, and rotation', () => {
  const { createHudWindowController, buildDisplayMeta } = require('../electron/hud-layout');

  // Top-docked taskbar & portrait rotation (270 deg, 1080x1920)
  const topTaskbarPortrait = {
    id: 2,
    bounds: { x: 1920, y: -429, width: 1080, height: 1920 },
    workArea: { x: 1920, y: -381, width: 1080, height: 1872 },
    scaleFactor: 1.5,
    rotation: 270
  };
  const tl = computeHudPosition('top-left', 320, 38, { marginX: 14, marginY: 12, display: topTaskbarPortrait });
  assert.equal(tl.x, 1934);
  assert.equal(tl.y, -381 + 12, 'top-left must anchor below top-docked taskbar');

  // Left-docked taskbar
  const leftTaskbar = {
    bounds: { x: 0, y: 0, width: 1920, height: 1080 },
    workArea: { x: 64, y: 0, width: 1856, height: 1080 },
    scaleFactor: 1,
    rotation: 0
  };
  const bl = computeHudPosition('bottom-left', 260, 38, { marginX: 10, marginY: 4, display: leftTaskbar });
  assert.equal(bl.x, 74, 'bottom-left must clear left-docked taskbar');

  // Very narrow rotated/high-DPI screen clamps width cleanly
  const narrow = {
    bounds: { x: 0, y: 0, width: 540, height: 960 },
    workArea: { x: 0, y: 0, width: 540, height: 920 },
    scaleFactor: 2,
    rotation: 90
  };
  const clamped = computeHudPosition('top-right', 800, 38, { marginX: 14, marginY: 12, display: narrow });
  assert.equal(clamped.width, 540);
  assert.equal(clamped.x, 0);

  const meta = buildDisplayMeta(topTaskbarPortrait);
  assert.deepEqual(meta, {
    id: 2,
    workAreaWidth: 1080,
    workAreaHeight: 1872,
    boundsWidth: 1080,
    boundsHeight: 1920,
    scaleFactor: 1.5,
    rotation: 270
  });

  // Live display-metrics-changed / display-added / display-removed listener lifecycle
  const screenHandlers = new Map();
  let curDisplay = {
    id: 1,
    bounds: { x: 0, y: 0, width: 1920, height: 1080 },
    workArea: { x: 0, y: 0, width: 1920, height: 1032 },
    scaleFactor: 1,
    rotation: 0
  };
  let winBounds = { x: 1570, y: 12, width: 336, height: 39 };
  const sentPayloads = [];
  class FakeWin {
    constructor(opts) {
      winBounds = { x: opts.x, y: opts.y, width: opts.width, height: opts.height };
      this.webContents = {
        on: () => {},
        send: (ch, p) => sentPayloads.push({ ch, p }),
        setWindowOpenHandler: () => {}
      };
    }
    once() {}
    on() {}
    loadFile() {}
    isDestroyed() { return false; }
    isVisible() { return true; }
    isResizable() { return false; }
    setResizable() {}
    getBounds() { return { ...winBounds }; }
    setBounds(b) { winBounds = { ...b }; }
    showInactive() {}
    setIgnoreMouseEvents() {}
    setAlwaysOnTop() {}
    setVisibleOnAllWorkspaces() {}
    moveTop() {}
    destroy() {}
    getNativeWindowHandle() { return Buffer.alloc(8); }
  }
  const fakeScreen = {
    getPrimaryDisplay: () => curDisplay,
    getDisplayMatching: () => curDisplay,
    on: (ev, fn) => screenHandlers.set(ev, fn),
    removeListener: (ev, fn) => { if (screenHandlers.get(ev) === fn) screenHandlers.delete(ev); }
  };
  const fakeIpc = { on: () => {}, removeListener: () => {} };
  const ctrl = createHudWindowController({
    hudKey: 'stats',
    channel: 'hud:payload',
    htmlPath: path.join(REPO_ROOT, 'electron', 'overlay.html'),
    defaultSize: { width: 336, height: 39 },
    shouldBeVisible: () => true,
    getDisplayPayload: ({ remeasure, display }) => ({ remeasure, displayMeta: buildDisplayMeta(display) }),
    deps: { BrowserWindow: FakeWin, ipcMain: fakeIpc, screen: fakeScreen }
  });

  ctrl.createOrShow();
  assert.ok(screenHandlers.has('display-metrics-changed'));
  assert.ok(screenHandlers.has('display-added'));
  assert.ok(screenHandlers.has('display-removed'));

  // Simulate rotation to 90 deg (1080x1920)
  curDisplay = {
    id: 1,
    bounds: { x: 0, y: 0, width: 1080, height: 1920 },
    workArea: { x: 0, y: 0, width: 1080, height: 1872 },
    scaleFactor: 1,
    rotation: 90
  };
  screenHandlers.get('display-metrics-changed')({}, curDisplay, ['bounds', 'workArea', 'rotation']);
  assert.equal(winBounds.x, 1080 - 336 - 14, 'HUD must reanchor inside rotated 1080px width');

  ctrl.destroy();
  assert.equal(screenHandlers.size, 0, 'All screen listeners must be removed on destroy');
});
