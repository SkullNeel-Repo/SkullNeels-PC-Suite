const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { EventEmitter } = require('node:events');

const ROOT = path.resolve(__dirname, '..');
const hudLayout = require('../electron/hud-layout');
const overlayMod = require('../electron/overlay');
const trayMod = require('../electron/tray');
const ipcValidator = require('../electron/ipc-validator');

function makeEl(id, tag = 'div') {
  const attrs = new Map();
  const children = [];
  const el = {
    id,
    tagName: tag.toUpperCase(),
    textContent: '',
    title: '',
    style: {
      setProperty(k, v) { this[k] = String(v); },
      getPropertyValue(k) { return this[k] || ''; }
    },
    dataset: {},
    classList: {
      _set: new Set(),
      add(c) { this._set.add(c); },
      remove(c) { this._set.delete(c); },
      contains(c) { return this._set.has(c); }
    },
    children,
    get firstChild() { return children[0] || null; },
    appendChild(child) { children.push(child); return child; },
    removeChild(child) {
      const idx = children.indexOf(child);
      if (idx >= 0) children.splice(idx, 1);
      return child;
    },
    setAttribute(k, v) { attrs.set(k, String(v)); },
    getAttribute(k) { return attrs.has(k) ? attrs.get(k) : null; },
    getBoundingClientRect() { return { width: 320, height: 34 }; },
    scrollWidth: 320,
    scrollHeight: 34
  };
  return el;
}

function createHudSandbox(elementIds) {
  const map = new Map();
  for (const id of elementIds) {
    map.set(id, makeEl(id));
  }
  const cssVars = new Map();
  const docEl = {
    style: {
      alignItems: '',
      justifyContent: '',
      setProperty(k, v) { cssVars.set(k, String(v)); },
      getPropertyValue(k) { return cssVars.get(k) || ''; }
    }
  };
  const listeners = new Map();
  const document = {
    documentElement: docEl,
    body: { style: { alignItems: '', justifyContent: '' } },
    getElementById(id) { return map.get(id) || null; },
    createElementNS(_ns, tag) { return makeEl('', tag); },
    addEventListener(ev, fn) {
      if (!listeners.has(ev)) listeners.set(ev, []);
      listeners.get(ev).push(fn);
    },
    fonts: null
  };

  let overlayCb = null;
  let netCb = null;
  const sizeNotifications = [];
  const windowObj = {
    document,
    hudBridge: {
      onOverlayPayload(cb) { overlayCb = cb; },
      onNetPayload(cb) { netCb = cb; },
      notifySize(sz) { sizeNotifications.push(sz); }
    },
    requestAnimationFrame(cb) { cb(); return 1; },
    cancelAnimationFrame() {}
  };
  windowObj.window = windowObj;
  windowObj.globalThis = windowObj;

  const ctx = vm.createContext(windowObj);
  vm.runInContext(fs.readFileSync(path.join(ROOT, 'electron', 'hud-theme.js'), 'utf8'), ctx);
  return {
    ctx,
    map,
    cssVars,
    sizeNotifications,
    emitDomReady() {
      for (const fn of (listeners.get('DOMContentLoaded') || [])) fn();
    },
    getOverlayCb: () => overlayCb,
    getNetCb: () => netCb
  };
}

function createMockElectronEnv() {
  const ipc = new EventEmitter();
  const scr = new EventEmitter();
  scr.getPrimaryDisplay = () => ({
    id: 1,
    bounds: { x: 0, y: 0, width: 1920, height: 1080 },
    workArea: { x: 0, y: 0, width: 1920, height: 1032 },
    scaleFactor: 1,
    rotation: 0
  });
  scr.getDisplayMatching = () => scr.getPrimaryDisplay();

  class FakeWin extends EventEmitter {
    constructor(opts) {
      super();
      this.opts = opts;
      this.bounds = { x: opts.x || 0, y: opts.y || 0, width: opts.width || 300, height: opts.height || 38 };
      this.visible = false;
      this.destroyed = false;
      this.resizable = Boolean(opts.resizable);
      this.sentMessages = [];
      this.webContents = Object.assign(new EventEmitter(), {
        send: (channel, payload) => this.sentMessages.push({ channel, payload }),
        setWindowOpenHandler: () => {}
      });
    }
    loadFile() {}
    isDestroyed() { return this.destroyed; }
    isVisible() { return this.visible; }
    showInactive() { this.visible = true; }
    hide() { this.visible = false; }
    destroy() { this.destroyed = true; this.visible = false; this.emit('closed'); }
    getBounds() { return { ...this.bounds }; }
    setBounds(b) { this.bounds = { ...b }; }
    setPosition(x, y) { this.bounds.x = x; this.bounds.y = y; }
    isResizable() { return this.resizable; }
    setResizable(r) { this.resizable = Boolean(r); }
    setIgnoreMouseEvents() {}
    setAlwaysOnTop() {}
    setVisibleOnAllWorkspaces() {}
    moveTop() {}
    getNativeWindowHandle() { return Buffer.alloc(8, 1); }
  }

  return {
    BrowserWindow: FakeWin,
    ipcMain: ipc,
    screen: scr,
    hudCoordinator: hudLayout.createHudStackCoordinator({ screen: scr })
  };
}

test('HUD Upgrade: layout normalization, vertical maxHeight headroom, and IPC validation', () => {
  assert.equal(hudLayout.normalizeHudLayout('vertical'), 'vertical');
  assert.equal(hudLayout.normalizeHudLayout('horizontal'), 'horizontal');
  assert.equal(hudLayout.normalizeHudLayout('diagonal'), 'horizontal');

  // Visual-only options do not keep an otherwise empty HUD visible
  assert.equal(hudLayout.hasAnyHudMetricEnabled({ sparkline: true, microBars: true, autoDimIdle: true }), false);
  assert.equal(hudLayout.hasAnyHudMetricEnabled({ sparkline: true, ram: true }), true);
  assert.equal(hudLayout.hasAnyHudMetricEnabled({ autoDimIdle: true, ping: true }), true);

  // Vertical stack height (e.g. 168px) fits without being clipped at 72px
  const fittedVertical = hudLayout.computeFittedHudSize({ width: 240, height: 38 }, { width: 210, height: 168, force: true });
  assert.ok(fittedVertical.height >= 168, `Expected vertical HUD height >= 168, got ${fittedVertical.height}`);

  // IPC validator accepts statsHudLayout horizontal/vertical and rejects invalid values
  assert.equal(ipcValidator.validateChannelArgs('tray:updateSettings', [{ statsHudLayout: 'vertical' }]).valid, true);
  assert.equal(ipcValidator.validateChannelArgs('tray:updateSettings', [{ statsHudLayout: 'horizontal' }]).valid, true);
  assert.equal(ipcValidator.validateChannelArgs('tray:updateSettings', [{ statsHudLayout: 'floating-card' }]).valid, false);
});

test('HUD Upgrade: hud-theme.js covers all 18 themes, ping tones, and layout switching', () => {
  const sb = createHudSandbox(['hudRoot']);
  const themeIds = Object.keys(sb.ctx.THEME_HUD);
  assert.equal(themeIds.length, 18, 'Expected all 18 themes in THEME_HUD');

  for (const id of themeIds) {
    const p = sb.ctx.THEME_HUD[id];
    for (const key of ['dl', 'ul', 'fps', 'spark', 'ram', 'badge', 'unit', 'label']) {
      assert.ok(typeof p[key] === 'string' && p[key].startsWith('#'), `Theme ${id} missing hex token ${key}`);
    }
  }

  assert.equal(sb.ctx.getPingTone(18).tier, 'normal');
  assert.equal(sb.ctx.getPingTone(64).tier, 'moderate');
  assert.equal(sb.ctx.getPingTone(135).tier, 'high');

  sb.ctx.setOverlayCorner('top-right');
  sb.ctx.setOverlayLayout('vertical');
  assert.equal(sb.map.get('hudRoot').dataset.layout, 'vertical');
  assert.equal(sb.map.get('hudRoot').dataset.align, 'right');

  sb.ctx.setOverlayCorner('bottom-left');
  assert.equal(sb.map.get('hudRoot').dataset.align, 'left');
});

test('HUD Upgrade: overlay-renderer.js unified deck modes, FG badge, rendered FPS, sparkline, and blank idle name', () => {
  const ids = [
    'deckRoot', 'cGameName', 'cGameSep', 'cFps', 'cFgBadge', 'cCpu', 'cCpuTemp', 'cGpu', 'cGpuTemp', 'cPingWrap', 'cPing',
    'iGameName', 'iSrcTag', 'iFps', 'iFgBadge', 'i1Low', 'iFt', 'iGpu', 'iGpuBar', 'iCpu', 'iCpuBar', 'iRam', 'iRamBar', 'impSparkArea', 'impSparkLine',
    'dGameName', 'dFps', 'dFgBadge', 'dSrc', 'dRealSub', 'dFt', 'dYMax', 'dYMid', 'detSparkArea', 'detSparkLine', 'd1Low', 'd01Low', 'dLongest',
    'dAdvWrap', 'dAdvTitle', 'dAdvHint', 'dGpuBar', 'dGpuVal', 'dCpuBar', 'dCpuVal', 'dWholeBar', 'dWholeVal',
    'dBusiestRow', 'dBusiestBar', 'dBusiestVal', 'dRamBar', 'dRamVal', 'dVramText', 'dVramSeg', 'dVramUsed', 'dVramOther',
    'dCpuTemp', 'dGpuTemp', 'dRamPool', 'dPingRow', 'dPing', 'dPowerPlan', 'dPriority', 'dUltraStatus', 'dPipe', 'dHotkeyHint'
  ];
  const sb = createHudSandbox(ids);
  vm.runInContext(fs.readFileSync(path.join(ROOT, 'electron', 'overlay-renderer.js'), 'utf8'), sb.ctx);
  sb.emitDomReady();

  const onPayload = sb.getOverlayCb();
  assert.equal(typeof onPayload, 'function');

  // Push Frame Gen samples in detailed mode
  const frameTimes = [8.2, 8.4, 8.3, 8.5, 22.0, 8.3];
  for (const ft of frameTimes) {
    onPayload({
      mode: 'detailed',
      scale: 1.15,
      opacity: 0.9,
      hotkey: 'Alt+Shift+P',
      activeGameName: 'Cyberpunk 2077',
      gamePingMs: null,
      frameGen: { displayedFps: 120, renderedFps: 60, isFrameGenActive: true },
      bottleneck: { headline: 'GPU is the limit', hint: 'Lower upscaling, shadows, or ray tracing', tone: 'amber' },
      stats: {
        fps: 120,
        renderedFps: 60,
        frameGenActive: true,
        avgFrameTimeMs: ft,
        fps1Low: 98,
        fps01Low: 82,
        cpuUsage: 42,
        cpuTemp: 68,
        gpuUsage: 96,
        gpuTemp: 72,
        ramUsage: 56,
        usedMemGB: 17.9,
        totalMemGB: 32.0,
        fpsSource: 'ETW Flip',
        activePowerPlan: 'ultimate_performance',
        activePriority: '0x26',
        gamingUltraStatus: 'Active'
      }
    });
  }

  assert.equal(sb.map.get('deckRoot').dataset.mode, 'detailed');
  assert.equal(sb.map.get('dPowerPlan').textContent, 'Ultimate Performance');
  assert.equal(sb.map.get('dPriority').textContent, 'High Foreground');
  assert.equal(sb.map.get('dUltraStatus').textContent, 'Active');
  assert.equal(sb.map.get('deckRoot').style.zoom, '1.15');
  assert.equal(sb.map.get('dGameName').textContent, 'Cyberpunk 2077');
  assert.equal(sb.map.get('dFps').textContent, '120');
  assert.equal(sb.map.get('dFgBadge').classList.contains('is-hidden'), false);
  assert.equal(sb.map.get('dFgBadge').textContent, 'FG 2x');
  assert.match(sb.map.get('dFgBadge').title, /Displayed 120 \/ Rendered 60/);
  assert.equal(sb.map.get('cFgBadge').classList.contains('is-hidden'), false);
  assert.equal(sb.map.get('cFgBadge').textContent, 'FG 2x');
  assert.equal(sb.map.get('iFgBadge').classList.contains('is-hidden'), false);
  assert.equal(sb.map.get('iFgBadge').textContent, 'FG 2x');
  assert.equal(sb.map.get('dRealSub').textContent, '60 rendered FPS');
  assert.equal(sb.map.get('dSrc').textContent, 'LIVE');
  assert.equal(sb.map.get('dPipe').textContent, 'Live');
  assert.ok(!/ETW|0-HOOK|Flip/i.test(sb.map.get('dSrc').textContent));
  assert.ok(!/ETW|0-HOOK|Flip/i.test(sb.map.get('dPipe').textContent));
  assert.equal(sb.map.get('dPingRow').classList.contains('is-hidden'), true);

  const linePts = sb.map.get('detSparkLine').getAttribute('points') || '';
  assert.equal(linePts.split(' ').length, frameTimes.length, `Expected ${frameTimes.length} sparkline points, got "${linePts}"`);
  // Hidden mode sparkline (impSparkLine) must NOT be rebuilt while Detailed mode is active
  assert.equal(sb.map.get('impSparkLine').getAttribute('points'), null);

  // Unknown hex / raw registry prefix must never leak onto HUD
  onPayload({
    mode: 'detailed',
    stats: { fps: 120, renderedFps: 60, activePowerPlan: 'SCHEME_MIN', activePriority: 'Win32PrioritySeparation=0x26', gamingUltraStatus: 'partial' }
  });
  assert.equal(sb.map.get('dPowerPlan').textContent, 'High Performance');
  assert.equal(sb.map.get('dPriority').textContent, 'High Foreground');
  assert.equal(sb.map.get('dUltraStatus').textContent, 'Partial');
  onPayload({
    mode: 'detailed',
    stats: { fps: 120, renderedFps: 60, activePowerPlan: '8c5e7fda-e8bf-4a96-9a85-a6e23a8c635c', activePriority: '0x16', gamingUltraStatus: 'off' }
  });
  assert.equal(sb.map.get('dPowerPlan').textContent, 'High Performance');
  assert.equal(sb.map.get('dPriority').textContent, 'Custom');
  assert.equal(sb.map.get('dUltraStatus').textContent, 'Off');

  // Idle / no Frame Gen hides game title separator and FG badges without hiding the HUD
  onPayload({
    mode: 'compact',
    activeGameName: '',
    gamePingMs: null,
    frameGen: { displayedFps: 144, renderedFps: 144, isFrameGenActive: false },
    stats: {
      fps: 144,
      avgFrameTimeMs: 6.9,
      cpuUsage: 20,
      cpuTemp: 48,
      gpuUsage: 15,
      gpuTemp: 40,
      ramUsage: 44,
      usedMemGB: 14.2
    }
  });
  assert.equal(sb.map.get('deckRoot').dataset.mode, 'compact');
  assert.equal(sb.map.get('cPingWrap').classList.contains('is-hidden'), true);
  assert.equal(sb.map.get('cGameName').textContent, '');
  assert.equal(sb.map.get('cGameSep').classList.contains('is-hidden'), true);
  assert.equal(sb.map.get('cFgBadge').classList.contains('is-hidden'), true);
  assert.equal(sb.map.get('cCpu').textContent, '20%');
  assert.equal(sb.map.get('cCpuTemp').textContent, '48°C');
  assert.equal(sb.map.get('cCpuTemp').classList.contains('is-hidden'), false);
  assert.equal(sb.map.get('cGpu').textContent, '15%');
  assert.equal(sb.map.get('cGpuTemp').textContent, '40°C');
  assert.equal(sb.map.get('cGpuTemp').classList.contains('is-hidden'), false);
  assert.equal(sb.map.get('dFgBadge').classList.contains('is-hidden'), true);

  // Repeated compact ticks with same layout shape must NOT spam notifySize IPC
  const sizeCountAfterSwitch = sb.sizeNotifications.length;
  const detPtsBeforeCompact = sb.map.get('detSparkLine').getAttribute('points');
  for (let tick = 0; tick < 5; tick++) {
    onPayload({
      mode: 'compact',
      activeGameName: '',
      gamePingMs: null,
      frameGen: { displayedFps: 140 + tick, renderedFps: 140 + tick, isFrameGenActive: false },
      stats: { fps: 140 + tick, avgFrameTimeMs: 7.0, cpuUsage: 21 + tick, cpuTemp: 49, gpuUsage: 16, gpuTemp: 41 }
    });
  }
  assert.equal(sb.sizeNotifications.length, sizeCountAfterSwitch, 'Compact ticks with unchanged layout shape must skip notifySize IPC');
  assert.equal(sb.map.get('impSparkLine').getAttribute('points'), null, 'Compact mode must not build Important SVG sparkline');
  assert.equal(sb.map.get('detSparkLine').getAttribute('points'), detPtsBeforeCompact, 'Compact mode must not rebuild Detailed SVG sparkline');
});

test('HUD Upgrade: tray-widget-renderer.js dual sparkline bars, idle auto-dim, and color-coded live ping', () => {
  const ids = [
    'hudRoot', 'grpNetSpark', 'netSparkSvg', 'netSparkBars',
    'grpDl', 'dlVal', 'dlUnit', 'divDlUl',
    'grpUl', 'ulVal', 'ulUnit', 'divUlPing',
    'grpPing', 'pingVal', 'divPingSess',
    'grpSess', 'netTotal'
  ];
  const sb = createHudSandbox(ids);
  vm.runInContext(fs.readFileSync(path.join(ROOT, 'electron', 'tray-widget-renderer.js'), 'utf8'), sb.ctx);
  sb.emitDomReady();

  const onNet = sb.getNetCb();
  assert.equal(typeof onNet, 'function');

  // 1. Active traffic + ping enabled -> full brightness, sparkline bars populated, ping colored
  onNet({
    themeId: 'cyberpunk',
    opacity: 1.0,
    metrics: { ...hudLayout.DEFAULT_NET_HUD_METRICS, ping: true, autoDimIdle: true, sparkline: true },
    dl: '14.2', dlUnit: 'MB/s',
    ul: '1.8', ulUnit: 'MB/s',
    rawDownBps: 14200000,
    rawUpBps: 1800000,
    pingMs: 16,
    total: '1.4 GB'
  });

  assert.equal(sb.map.get('grpPing').style.display, 'inline-flex');
  assert.equal(sb.map.get('pingVal').textContent, '16');
  assert.equal(sb.map.get('pingVal').dataset.tier, 'normal');
  assert.equal(sb.map.get('hudRoot').dataset.idle, 'false');
  assert.equal(sb.map.get('hudRoot').style.opacity, '1');
  assert.equal(sb.map.get('netSparkBars').children.length, 16, 'Expected 8 paired DL+UL SVG rect bars');

  // 2. Three consecutive idle ticks (< 1024 B/s) -> smoothly auto-dims
  for (let i = 0; i < 3; i++) {
    onNet({
      dl: '0', dlUnit: 'B/s', ul: '0', ulUnit: 'B/s',
      rawDownBps: 120, rawUpBps: 40, pingMs: 118, total: '1.4 GB'
    });
  }
  assert.equal(sb.map.get('hudRoot').dataset.idle, 'true');
  assert.ok(Number(sb.map.get('hudRoot').style.opacity) < 0.5, 'HUD must dim when idle');
  assert.equal(sb.map.get('pingVal').dataset.tier, 'high');

  // 3. Sudden download burst -> immediately snaps back to full opacity
  onNet({
    dl: '5.4', dlUnit: 'MB/s', ul: '200', ulUnit: 'KB/s',
    rawDownBps: 5400000, rawUpBps: 200000, pingMs: 52, total: '1.5 GB'
  });
  assert.equal(sb.map.get('hudRoot').dataset.idle, 'false');
  assert.equal(sb.map.get('hudRoot').style.opacity, '1');
  assert.equal(sb.map.get('pingVal').dataset.tier, 'moderate');
});

test('HUD Upgrade: unified overlay mode controller, net opt-in ping probe lifecycle, and strict CSP purity', async () => {
  // 1. Overlay controller mode/scale updates + signature differentiation
  const sigC = overlayMod.buildStatsSig('compact', 1.0, 'top-left', 0.85, 'Alt+Shift+P', 'CS2', 14, { fps: 144, ramUsage: 44 });
  const sigD = overlayMod.buildStatsSig('detailed', 1.0, 'top-left', 0.85, 'Alt+Shift+P', 'CS2', 14, { fps: 144, ramUsage: 44 });
  assert.notEqual(sigC, sigD);

  const ovEnv = createMockElectronEnv();
  const ov = overlayMod.createOverlayController({ ...ovEnv, telemetryService: { setHudHwnd() {} } });
  const ovWin = ov.createOrShowOverlay({ mode: 'compact', scale: 1.0 });
  ovWin.webContents.emit('did-finish-load');
  ovWin.sentMessages.length = 0;
  ov.updateOverlayMode('detailed');
  assert.equal(ov.getState().activeMode, 'detailed');
  assert.equal(ovWin.sentMessages.some((m) => m.payload?.mode === 'detailed'), true);
  ov.destroyOverlay();

  // 2. Net HUD opt-in ping probe runs ONLY when ping: true AND HUD visible
  const netEnv = createMockElectronEnv();
  let pingCalls = 0;
  const netHud = trayMod.createNetHudController({
    ...netEnv,
    telemetryService: { setHudHwnd() {} },
    pingIntervalMs: 5000,
    measurePing: async () => {
      pingCalls += 1;
      return 19;
    }
  });
  netHud.applySettings({
    showTraySpeedWidget: true,
    netHudMetrics: { ...hudLayout.DEFAULT_NET_HUD_METRICS, ping: false }
  });
  const netWin = netHud.getWindow();
  netWin.webContents.emit('did-finish-load');
  assert.equal(netHud.isPingActive(), false);
  assert.equal(pingCalls, 0);

  netHud.updateMetrics({ ...hudLayout.DEFAULT_NET_HUD_METRICS, ping: true });
  assert.equal(netHud.isPingActive(), true);
  await new Promise((r) => setTimeout(r, 20));
  assert.ok(pingCalls >= 1);
  assert.equal(netWin.sentMessages.some((m) => m.payload?.pingMs === 19), true);

  netHud.updateMetrics({ ...hudLayout.DEFAULT_NET_HUD_METRICS, ping: false });
  assert.equal(netHud.isPingActive(), false);
  netHud.destroy();

  // 3. Strict CSP check on both HTML files; frosted glass blur on overlay.html, pure Boxless Halo OSD on tray-widget.html
  for (const rel of ['electron/overlay.html', 'electron/tray-widget.html']) {
    const html = fs.readFileSync(path.join(ROOT, rel), 'utf8');
    assert.match(html, /connect-src 'none'/);
    assert.match(html, /background:\s*transparent/);
    assert.match(html, /tabular-nums/);
  }
  const ovHtml = fs.readFileSync(path.join(ROOT, 'electron', 'overlay.html'), 'utf8');
  assert.equal(/backdrop-filter:\s*blur\(/i.test(ovHtml), true, 'overlay.html must use frosted glass backdrop-filter blur');
  const netHtml = fs.readFileSync(path.join(ROOT, 'electron', 'tray-widget.html'), 'utf8');
  assert.equal(/backdrop-filter/i.test(netHtml), false, 'tray-widget.html must have zero DWM backdrop-filter blur');
  assert.match(netHtml, /border:\s*none/, 'tray-widget.html must remain pure Boxless Halo OSD');
});
