const test = require('node:test');
const assert = require('node:assert/strict');
const { EventEmitter } = require('node:events');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '..');

const hardware = require(path.join(ROOT, 'electron', 'engines', 'hardware.js'));
const bandwidth = require(path.join(ROOT, 'electron', 'engines', 'bandwidth.js'));
const telemetryService = require(path.join(ROOT, 'electron', 'engines', 'telemetry-service.js'));
const hudLayout = require(path.join(ROOT, 'electron', 'hud-layout.js'));
const overlayMod = require(path.join(ROOT, 'electron', 'overlay.js'));
const trayMod = require(path.join(ROOT, 'electron', 'tray.js'));

function createMockElectronEnv(display = {
  bounds: { x: 0, y: 0, width: 1920, height: 1080 },
  workArea: { x: 0, y: 0, width: 1920, height: 1032 }
}) {
  const ipcListeners = new Map();
  const ipcMain = {
    on(ch, fn) {
      if (!ipcListeners.has(ch)) ipcListeners.set(ch, new Set());
      ipcListeners.get(ch).add(fn);
    },
    removeListener(ch, fn) {
      ipcListeners.get(ch)?.delete(fn);
    },
    emitResize(webContents, size) {
      for (const fn of ipcListeners.get('hud:resize') || []) {
        fn({ sender: webContents }, size);
      }
    }
  };

  const scrEmitter = new EventEmitter();
  scrEmitter.getPrimaryDisplay = () => display;

  const createdWindows = [];
  class MockBrowserWindow extends EventEmitter {
    constructor(opts) {
      super();
      this.opts = opts;
      this.bounds = {
        x: opts.x || 0,
        y: opts.y || 0,
        width: opts.width || 260,
        height: opts.height || 39
      };
      this.opacity = 1.0;
      this.visible = false;
      this.destroyed = false;
      this.alwaysOnTopArgs = null;
      this.ignoreMouseArgs = null;
      this.sentMessages = [];
      this.webContents = new EventEmitter();
      this.webContents.send = (ch, payload) => {
        this.sentMessages.push({ channel: ch, payload });
      };
      createdWindows.push(this);
    }
    isDestroyed() { return this.destroyed; }
    isVisible() { return this.visible; }
    showInactive() { this.visible = true; }
    hide() { this.visible = false; }
    destroy() {
      if (!this.destroyed) {
        this.destroyed = true;
        this.visible = false;
        this.emit('closed');
      }
    }
    getBounds() { return { ...this.bounds }; }
    setBounds(b) { this.bounds = { ...this.bounds, ...b }; }
    setPosition(x, y) { this.bounds.x = x; this.bounds.y = y; }
    setOpacity(v) { this.opacity = v; }
    setIgnoreMouseEvents(...args) { this.ignoreMouseArgs = args; }
    setAlwaysOnTop(...args) { this.alwaysOnTopArgs = args; }
    setVisibleOnAllWorkspaces() {}
    moveTop() {}
    loadFile() {}
    getNativeWindowHandle() {
      const buf = Buffer.alloc(8);
      buf.writeBigUInt64LE(0x123456n, 0);
      return buf;
    }
  }

  return {
    BrowserWindow: MockBrowserWindow,
    ipcMain,
    screen: scrEmitter,
    existsSync: () => true,
    createdWindows
  };
}

test('Stage 5: Frame-time 1%/0.1% low math handles steady 120 FPS, stutter spikes, >2s gap reset, PID switch, <100 samples, and 1500 cap', () => {
  // 1. Steady 120 FPS (8.333ms)
  const steady200 = Array(200).fill(1000 / 120);
  const steadyRes = hardware.computeFrameTimeMetrics(steady200);
  assert.equal(steadyRes.count, 200);
  assert.equal(steadyRes.avgFrameTimeMs, 8.33);
  assert.equal(steadyRes.fps1Low, 120);
  assert.equal(steadyRes.fps01Low, 120);

  // 2. Stutter spikes (198 frames at 8.333ms + 2 frames at 50ms -> 1% worst = 50ms = 20 FPS)
  const stutter200 = [...Array(198).fill(1000 / 120), 50, 50];
  const stutterRes = hardware.computeFrameTimeMetrics(stutter200);
  assert.equal(stutterRes.fps1Low, 20);
  assert.equal(stutterRes.fps01Low, 20);

  // 199 frames at 8.333ms + 1 severe spike at 80ms -> 0.1% low (12.5 -> 13 FPS) strictly lower than 1% low (~23 FPS)
  const singleSpike = [...Array(199).fill(1000 / 120), 80];
  const singleRes = hardware.computeFrameTimeMetrics(singleSpike);
  assert.ok(singleRes.fps01Low < singleRes.fps1Low, '0.1% low must capture single severe hitch more strictly than 1% low');
  assert.equal(singleRes.fps01Low, 13);

  // 3. < 100 samples gates fps1Low & fps01Low to null while reporting avgFrameTimeMs
  const under100 = Array(99).fill(8.333);
  const underRes = hardware.computeFrameTimeMetrics(under100);
  assert.equal(underRes.count, 99);
  assert.equal(underRes.avgFrameTimeMs, 8.33);
  assert.equal(underRes.fps1Low, null);
  assert.equal(underRes.fps01Low, null);

  // 4. FrameTimeRingBuffer resets cleanly on >2,000ms pause and foreground PID change, and caps at 1500
  const ring = new hardware.FrameTimeRingBuffer();
  assert.equal(ring.capacity, 1500);
  for (let i = 0; i < 120; i++) {
    assert.equal(ring.push(8.333, 1111), true);
  }
  assert.equal(ring.getMetrics().fps1Low, 120);

  // >2000ms loading/Alt-Tab pause clears buffer so spike never skews lows
  assert.equal(ring.push(2500, 1111), false);
  assert.equal(ring.count, 0);
  assert.equal(ring.getMetrics().fps1Low, null);

  // Refill 120 frames for PID 1111, then switch foreground PID to 2222
  for (let i = 0; i < 120; i++) ring.push(8.333, 1111);
  assert.equal(ring.getMetrics().fps1Low, 120);
  ring.push(16.666, 2222);
  assert.equal(ring.count, 1, 'Foreground PID change must reset frame-time buffer cleanly');
  assert.equal(ring.getMetrics().fps1Low, null);

  // Fixed 1,500-sample cap drops older stutter samples when 1,500 steady frames follow
  const ringCap = new hardware.FrameTimeRingBuffer();
  for (let i = 0; i < 500; i++) ringCap.push(50, 3333);
  for (let i = 0; i < 1500; i++) ringCap.push(8.333, 3333);
  assert.equal(ringCap.count, 1500);
  assert.equal(ringCap.getMetrics().fps1Low, 120);
});

test('Stage 5: hardware.js parses both legacy 13-field and extended 16-field HW| lines without field shifts', () => {
  const { LiveHardwareMonitor } = hardware;
  const mon = new LiveHardwareMonitor();
  mon.demandActive = true;
  mon.overlayActive = true;

  const emitted = [];
  mon.on('stats', (s) => emitted.push(s));

  // Legacy 13-field HW| line
  mon.handleHwLine('HW|0|24.5|61.2|78.0|68.4|144.0|ETW DXGI|cs2|RTX 5080|0|0|1');
  assert.equal(emitted.length, 1);
  assert.equal(emitted[0].cpuUsage, 25);
  assert.equal(emitted[0].cpuTemp, 61);
  assert.equal(emitted[0].gpuUsage, 78);
  assert.equal(emitted[0].gpuTemp, 68);
  assert.equal(emitted[0].fps, 144);
  assert.equal(emitted[0].fpsSource, 'ETW DXGI');
  assert.equal(emitted[0].fpsApp, 'cs2');
  assert.equal(emitted[0].gpuName, 'RTX 5080');
  assert.equal(emitted[0].etwStatus, 0);
  assert.equal(emitted[0].d3dFullscreen, true);
  assert.equal(emitted[0].avgFrameTimeMs, null);
  assert.equal(emitted[0].fps1Low, null);
  assert.equal(emitted[0].fps01Low, null);

  // Extended 16-field HW| line
  mon.handleHwLine('HW|0|31.2|63.0|85.4|71.0|144.0|ETW DXGI|cs2|RTX 5080|0|0|0|6.94|118.2|96.4');
  assert.equal(emitted.length, 2);
  assert.equal(emitted[1].fps, 144);
  assert.equal(emitted[1].d3dFullscreen, false);
  assert.equal(emitted[1].avgFrameTimeMs, 6.94);
  assert.equal(emitted[1].fps1Low, 118);
  assert.equal(emitted[1].fps01Low, 96);

  // Idle / no FPS (-1) nulls out frame-time and lows
  mon.handleHwLine('HW|0|10.0|50.0|5.0|40.0|-1.0|||RTX 5080|0|0|0|-1.00|-1.0|-1.0');
  assert.equal(emitted[2].fps, null);
  assert.equal(emitted[2].avgFrameTimeMs, null);
  assert.equal(emitted[2].fps1Low, null);
  assert.equal(emitted[2].fps01Low, null);

  // Optional 18-field HW| line with zero-hook Frame Gen rendered FPS and active flag
  mon.handleHwLine('HW|0|35.0|64.0|92.0|72.0|120.0|ETW Flip|Cyberpunk2077|RTX 5080|0|0|1|8.33|98.0|84.0|60.0|1');
  assert.equal(emitted.length, 4);
  assert.equal(emitted[3].fps, 120);
  assert.equal(emitted[3].renderedFps, 60);
  assert.equal(emitted[3].frameGenActive, true);

  // overlay.js buildStatsSig detects changes in avgFrameTimeMs, fps1Low, fps01Low, renderedFps, frameGenActive, and corner
  const baseStats = { fps: 144, renderedFps: 144, frameGenActive: false, avgFrameTimeMs: 6.94, fps1Low: 118, fps01Low: 96, cpuUsage: 30, cpuTemp: 60, gpuUsage: 80, gpuTemp: 70 };
  const sigA = overlayMod.buildStatsSig('detailed', 1.0, 'top-left', 0.85, 'Alt+Shift+P', 'Counter-Strike 2', 14, baseStats);
  const sigB = overlayMod.buildStatsSig('detailed', 1.0, 'top-left', 0.85, 'Alt+Shift+P', 'Counter-Strike 2', 14, { ...baseStats, fps1Low: 110 });
  const sigC = overlayMod.buildStatsSig('detailed', 1.0, 'top-left', 0.85, 'Alt+Shift+P', 'Counter-Strike 2', 14, { ...baseStats, fps01Low: 88 });
  const sigD = overlayMod.buildStatsSig('detailed', 1.0, 'top-left', 0.85, 'Alt+Shift+P', 'Counter-Strike 2', 14, { ...baseStats, avgFrameTimeMs: 7.5 });
  const sigE = overlayMod.buildStatsSig('detailed', 1.0, 'bottom-left', 0.85, 'Alt+Shift+P', 'Counter-Strike 2', 14, baseStats);
  const sigF = overlayMod.buildStatsSig('detailed', 1.0, 'top-left', 0.85, 'Alt+Shift+P', 'Cyberpunk 2077', null, { ...baseStats, renderedFps: 72, frameGenActive: true });
  assert.notEqual(sigA, sigB);
  assert.notEqual(sigA, sigC);
  assert.notEqual(sigA, sigD);
  assert.notEqual(sigA, sigE);
  assert.notEqual(sigA, sigF);
});

test('Stage 5: APPBW| parser, protected anti-cheat flags, etwStatus === 5 advisory, and MODE wantAppBw demand gating', () => {
  const { LiveBandwidthMonitor, parseAppBwLine } = bandwidth;
  const { NativeTelemetryService } = telemetryService;

  // 1. parseAppBwLine flags protected OS, anti-cheat & launcher processes
  const parsed = parseAppBwLine(
    'APPBW|0|4:System:1024:512:4096:2048;1200:vgc.exe:0:256:0:1024;2400:EasyAntiCheat_EOS.exe:128:128:512:512;3600:steam.exe:500000:10000:2000000:50000;4800:MsMpEng.exe:100:50:400:200;5900:chrome.exe:1500000:45000:50000000:1200000'
  );
  assert.equal(parsed.etwStatus, 0);
  assert.equal(parsed.processes.length, 6);

  const byName = new Map(parsed.processes.map((p) => [p.name, p]));
  assert.equal(byName.get('System').protected, true);
  assert.equal(byName.get('vgc.exe').protected, true);
  assert.equal(byName.get('EasyAntiCheat_EOS.exe').protected, true);
  assert.equal(byName.get('steam.exe').protected, true);
  assert.equal(byName.get('MsMpEng.exe').protected, true);
  assert.equal(byName.get('chrome.exe').protected, false);
  assert.equal(byName.get('chrome.exe').downFormattedText, '1.50 MB/s');
  assert.equal(byName.get('chrome.exe').sessionTotal, 51200000);

  // 2. LiveBandwidthMonitor stays OFF by default and ignores APPBW| until setAppBwDemand(true)
  const bwMon = new LiveBandwidthMonitor({ subscribeTelemetry: false });
  assert.equal(bwMon.appBwActive, false);
  const events = [];
  bwMon.on('appBandwidth', (d) => events.push(d));

  bwMon.handleAppBwLine('APPBW|0|5900:chrome.exe:1000:500:1000:500');
  assert.equal(events.length, 0, 'Must ignore APPBW| lines when appBwActive is false');

  bwMon.setAppBwDemand(true);
  bwMon.handleAppBwLine('APPBW|5|');
  assert.equal(events.length, 1);
  assert.equal(events[0].etwStatus, 5);
  assert.deepEqual(events[0].processes, []);

  bwMon.setAppBwDemand(false);
  assert.equal(bwMon.getLatestAppBandwidth().etwStatus, -1);
  assert.deepEqual(bwMon.getLatestAppBandwidth().processes, []);

  // 3. NativeTelemetryService sends 5th MODE parameter wantAppBw (0 default, 1 when demanded)
  const svc = new NativeTelemetryService();
  const writes = [];
  svc.proc = {
    stdin: {
      destroyed: false,
      writableEnded: false,
      writable: true,
      write: (msg) => writes.push(msg)
    }
  };
  svc.wantHw = true;
  svc.wantBw = true;
  svc.wantFps = false;
  svc.sendMode();
  assert.ok(writes.includes('MODE 1 1 0 1000 0\n'));

  writes.length = 0;
  svc.wantAppBw = true;
  svc.sendMode();
  assert.ok(writes.includes('MODE 1 1 0 1000 1\n'));
  svc.proc = null;

  // 4. main.js gates setAppBwDemand by BOTH winVisible AND enablePerAppBandwidth AND appBandwidthWatch
  const mainSrc = fs.readFileSync(path.join(ROOT, 'electron', 'main.js'), 'utf8');
  assert.match(mainSrc, /bandwidth\.setAppBwDemand\(\s*Boolean\(\s*winVisible\s*&&\s*s\.enablePerAppBandwidth\s*&&\s*appBandwidthWatch\s*\)\s*\)/);
});

test('Stage 5: Granular HUD metric normalization, settings persistence, and all-unticked auto-hide behavior', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'sn-stage5-settings-'));
  const settingsFile = path.join(tmpDir, 'tray_settings.json');
  try {
    // 1. Fresh defaults
    const d = trayMod.loadSettings(true, { settingsPath: settingsFile });
    assert.equal(d.enablePerAppBandwidth, false);
    assert.equal(d.statsHudCorner, 'top-left');
    assert.equal(d.netHudCorner, 'bottom-left');
    assert.equal(d.hudOpacity, 0.85);
    assert.equal(d.hudToggleHotkey, 'Alt+Shift+P');
    assert.equal(d.statsHudLayout, 'horizontal');
    assert.deepEqual(d.statsHudMetrics, {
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
    });
    assert.deepEqual(d.netHudMetrics, {
      download: true,
      upload: true,
      sessionTotal: true,
      sparkline: true,
      autoDimIdle: true,
      ping: false
    });

    // 2. Partial metric update + invalid fields are safely normalized
    const updated = trayMod.saveSettings({
      statsHudMetrics: { fps01Low: true, cpuTemp: 'invalid' },
      netHudMetrics: { sessionTotal: false },
      statsHudCorner: 'bottom-right',
      netHudCorner: 'invalid-corner',
      hudOpacity: 0.2,
      hudToggleHotkey: 'O', // bare key rejected -> preserves Alt+Shift+O
      enablePerAppBandwidth: true
    }, { settingsPath: settingsFile });

    assert.equal(updated.statsHudMetrics.fps01Low, true);
    assert.equal(updated.statsHudMetrics.cpuTemp, true);
    assert.equal(updated.netHudMetrics.sessionTotal, false);
    assert.equal(updated.netHudMetrics.download, true);
    assert.equal(updated.statsHudCorner, 'bottom-right');
    assert.equal(updated.netHudCorner, 'bottom-left');
    assert.equal(updated.hudOpacity, 0.4);
    assert.equal(updated.hudToggleHotkey, 'Alt+Shift+P');
    assert.equal(updated.enablePerAppBandwidth, true);

    // Reloading from disk matches byte-for-byte
    const reloaded = trayMod.loadSettings(true, { settingsPath: settingsFile });
    assert.deepEqual(reloaded, updated);

    // 3. Unified Stats HUD mode toggle (compact -> off -> detailed) with zero native setOpacity
    const mockEnv = createMockElectronEnv();
    const hwndCalls = [];
    const ov = overlayMod.createOverlayController({
      ...mockEnv,
      telemetryService: { setHudHwnd: (k, h) => hwndCalls.push([k, h]) }
    });

    const ovWin = ov.createOrShowOverlay({ mode: 'compact', scale: 1.25, opacity: 0.85 });
    assert.ok(ovWin);
    assert.equal(ovWin.opacity, 1.0, 'Native win.setOpacity must NOT be called on transparent Windows HUDs');
    assert.equal(ovWin.opts.webPreferences.sandbox, true);
    assert.equal(ovWin.opts.focusable, false);
    assert.deepEqual(ovWin.ignoreMouseArgs, [true]);

    ovWin.webContents.emit('did-finish-load');
    assert.equal(ov.isOverlayVisible(), true);
    assert.equal(ovWin.sentMessages.some((m) => m.payload?.opacity === 0.85 && m.payload?.scale === 1.25), true);

    ov.updateOverlayMode('off');
    assert.equal(ov.isOverlayVisible(), false, 'Stats HUD must hide when mode is off');
    assert.deepEqual(hwndCalls[hwndCalls.length - 1], ['stats', '0']);

    const ovWin2 = ov.updateOverlayMode('detailed');
    ovWin2.webContents.emit('did-finish-load');
    assert.equal(ov.isOverlayVisible(), true, 'Stats HUD must show again when mode is switched to detailed');
    assert.equal(ovWin2.sentMessages.some((m) => m.payload?.mode === 'detailed'), true);

    // 4. Net HUD auto-hides when all 3 netHudMetrics are unticked, and re-shows + remeasure on re-tick
    const netEnv = createMockElectronEnv();
    const netHwnds = [];
    const netHud = trayMod.createNetHudController({
      ...netEnv,
      telemetryService: { setHudHwnd: (k, h) => netHwnds.push([k, h]) }
    });
    netHud.applySettings({
      showTraySpeedWidget: true,
      hudFontSize: 'xlarge',
      netHudCorner: 'bottom-left',
      hudOpacity: 0.75,
      netHudMetrics: { download: true, upload: true, sessionTotal: true }
    });
    const netWin = netHud.getWindow();
    netWin.webContents.emit('did-finish-load');
    assert.equal(netHud.isVisible(), true);
    assert.equal(netWin.opacity, 1.0, 'Native win.setOpacity must NOT be called on transparent Windows HUDs');
    assert.equal(netWin.sentMessages.some((m) => m.payload?.opacity === 0.75), true);

    netHud.updateMetrics({ download: false, upload: false, sessionTotal: false });
    assert.equal(netHud.isVisible(), false, 'Net HUD must auto-hide when all metrics are unticked');
    assert.deepEqual(netHwnds[netHwnds.length - 1], ['net', '0']);

    netWin.sentMessages.length = 0;
    netHud.updateMetrics({ download: true, upload: false, sessionTotal: false });
    assert.equal(netHud.isVisible(), true);
    assert.equal(netWin.sentMessages.some((m) => m.payload?.remeasure === true), true);

    ov.destroyOverlay();
    netHud.destroy();
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('Stage 5: 4-corner computeHudPosition across 1080p, 1440p, and 4K displays', () => {
  const displays = [
    {
      name: '1080p',
      bounds: { x: 0, y: 0, width: 1920, height: 1080 },
      workArea: { x: 0, y: 0, width: 1920, height: 1032 }
    },
    {
      name: '1440p',
      bounds: { x: 0, y: 0, width: 2560, height: 1440 },
      workArea: { x: 0, y: 0, width: 2560, height: 1392 }
    },
    {
      name: '4K',
      bounds: { x: 0, y: 0, width: 3840, height: 2160 },
      workArea: { x: 0, y: 0, width: 3840, height: 2088 }
    }
  ];

  const w = 300;
  const h = 36;
  const marginX = 14;
  const marginY = 12;

  for (const d of displays) {
    const tl = hudLayout.computeHudPosition('top-left', w, h, { marginX, marginY, display: d });
    assert.deepEqual(tl, { x: marginX, y: marginY, width: w, height: h }, `${d.name} top-left`);

    const tr = hudLayout.computeHudPosition('top-right', w, h, { marginX, marginY, display: d });
    assert.deepEqual(tr, { x: d.bounds.width - w - marginX, y: marginY, width: w, height: h }, `${d.name} top-right`);

    const bl = hudLayout.computeHudPosition('bottom-left', w, h, { marginX, marginY, display: d });
    assert.deepEqual(bl, { x: marginX, y: d.workArea.height - h - marginY, width: w, height: h }, `${d.name} bottom-left uses workArea`);

    const br = hudLayout.computeHudPosition('bottom-right', w, h, { marginX, marginY, display: d });
    assert.deepEqual(br, { x: d.workArea.width - w - marginX, y: d.workArea.height - h - marginY, width: w, height: h }, `${d.name} bottom-right uses workArea`);
  }
});

test('Stage 5: Opacity/hotkey validation, xlarge->medium shrink fix (remeasure: true), and clean DI architecture', () => {
  // 1. Opacity clamping
  assert.equal(hudLayout.normalizeHudOpacity(0.1), 0.4);
  assert.equal(hudLayout.normalizeHudOpacity(0.4), 0.4);
  assert.equal(hudLayout.normalizeHudOpacity(0.75), 0.75);
  assert.equal(hudLayout.normalizeHudOpacity(1.5), 1.0);
  assert.equal(hudLayout.normalizeHudOpacity('bad', 0.85), 0.85);

  // 2. Hotkey validation (rejects bare modifierless keys, accepts combos and empty disabled)
  assert.deepEqual(hudLayout.validateHudHotkey(''), { valid: true, hotkey: '', disabled: true });
  assert.deepEqual(hudLayout.validateHudHotkey('   '), { valid: true, hotkey: '', disabled: true });
  assert.deepEqual(hudLayout.validateHudHotkey('alt+shift+o'), { valid: true, hotkey: 'Alt+Shift+O', disabled: false });
  assert.deepEqual(hudLayout.validateHudHotkey('ctrl+alt+f9'), { valid: true, hotkey: 'Ctrl+Alt+F9', disabled: false });
  for (const bareKey of ['O', 'F1', 'Space', 'Escape', '1', 'Alt++O', 'Alt+']) {
    const res = hudLayout.validateHudHotkey(bareKey);
    assert.equal(res.valid, false, `Expected hotkey rejected: ${bareKey}`);
  }

  // 3. Shrink fix: fitHudWindowToSize with force: true shrinks immediately even when delta < 56px
  const mockEnv = createMockElectronEnv();
  const fakeWin = new mockEnv.BrowserWindow({ x: 1300, y: 12, width: 312, height: 42 });
  // Without force, delta of 24px (312 -> 288) would stay due to hysteresis; WITH force: true, shrinks immediately!
  hudLayout.fitHudWindowToSize(fakeWin, { width: 250, height: 30, force: true }, 'top-right', { marginX: 14, marginY: 12 });
  assert.equal(fakeWin.getBounds().width, 288, 'force: true must shrink window immediately without 56px hysteresis delay');
  assert.equal(fakeWin.getBounds().height, 34);

  // 4. Unified overlay.js updates vector scale while tray.js sends { remeasure: true } on font-size updates
  const ov = overlayMod.createOverlayController({
    ...mockEnv,
    telemetryService: { setHudHwnd: () => {} }
  });
  const ovWin = ov.createOrShowOverlay({ mode: 'compact', scale: 1.35 });
  ovWin.webContents.emit('did-finish-load');
  ovWin.sentMessages.length = 0;
  ov.updateOverlayScale(1.0);
  assert.equal(ovWin.sentMessages.some((m) => m.payload?.scale === 1.0), true);
  ov.destroyOverlay();

  const netEnv = createMockElectronEnv();
  const netHud = trayMod.createNetHudController({
    ...netEnv,
    telemetryService: { setHudHwnd: () => {} }
  });
  netHud.applySettings({ showTraySpeedWidget: true, hudFontSize: 'xlarge' });
  const netWin = netHud.getWindow();
  netWin.webContents.emit('did-finish-load');
  netWin.sentMessages.length = 0;
  netHud.updateFontSize('medium');
  assert.equal(netWin.sentMessages.some((m) => m.payload?.fontSize === 'medium' && m.payload?.remeasure === true), true);
  netHud.destroy();

  // 5. Static cleanliness checks: no global.skullNeel*, no trayRefreshTimer, globalShortcut unregisterAll in shutdownApp
  const mainJs = fs.readFileSync(path.join(ROOT, 'electron', 'main.js'), 'utf8');
  const trayJs = fs.readFileSync(path.join(ROOT, 'electron', 'tray.js'), 'utf8');
  const sysInfoJs = fs.readFileSync(path.join(ROOT, 'electron', 'engines', 'system-info.js'), 'utf8');
  const layoutJs = fs.readFileSync(path.join(ROOT, 'electron', 'hud-layout.js'), 'utf8');

  assert.doesNotMatch(mainJs + trayJs + sysInfoJs, /global\.skullNeel/);
  assert.doesNotMatch(trayJs, /trayRefreshTimer/);
  assert.match(mainJs, /globalShortcut\.unregisterAll\s*\(\s*\)/);
  assert.match(layoutJs, /sandbox:\s*true/);
  assert.match(layoutJs, /focusable:\s*false/);
  assert.match(layoutJs, /setIgnoreMouseEvents\(\s*true\s*\)/);
  assert.doesNotMatch(layoutJs, /setIgnoreMouseEvents\s*\([^)]*forward\s*:\s*true/);
});

test('Stage 5 regression: sub-0.4ms FrameGen/high-FPS bursts are preserved and telemetry_native.cs uses _offUserDataLen + ETW Flip correlation', () => {
  // 1. Sub-0.4ms frame bursts (e.g., 0.15ms CPU-queued FrameGen presents) must not be dropped by a 0.4ms floor
  const burstSamples = [...Array(120).fill(0.2), ...Array(120).fill(7.2)];
  const burstRes = hardware.computeFrameTimeMetrics(burstSamples);
  assert.equal(burstRes.count, 240);
  assert.ok(burstRes.avgFrameTimeMs < 4.0, `Expected sub-0.4ms bursts preserved in average, got ${burstRes.avgFrameTimeMs}`);

  const ring = new hardware.FrameTimeRingBuffer();
  assert.equal(ring.push(0.15, 4444), true, '0.15ms valid frame interval must not be discarded');
  assert.equal(ring.push(0.005, 4444), false, 'sub-0.01ms duplicate timestamp must be ignored');

  // 2. Native C# ETW FPS tracker invariants
  const cs = fs.readFileSync(path.join(ROOT, 'electron', 'engines', 'telemetry_native.cs'), 'utf8');
  assert.match(cs, /Marshal\.OffsetOf\(typeof\(EVENT_RECORD\),\s*"UserDataLength"\)/);
  assert.doesNotMatch(cs, /Marshal\.ReadInt16\(pRec,\s*84\)/, 'Must never read ExtendedDataCount (offset 84) as UserDataLength');
  assert.match(cs, /const\s+int\s+RING_CAP\s*=\s*2048\s*;/);
  assert.match(cs, /eid\s*==\s*469/);
  assert.match(cs, /eid\s*==\s*259/);
  assert.match(cs, /ResolveMmioFlipSeqLayout/);
  assert.match(cs, /eid\s*==\s*171\s*\|\|\s*eid\s*==\s*215/);
  assert.doesNotMatch(cs, /if\s*\(\s*dtMs\s*<\s*0\.4\s*\)\s*return\s*;/);
});

test('Phase 9 regression: MAHMSharedMemory signature uses 0x4D41484Du (not byte-swapped 0x4D48414Du)', () => {
  const cs = fs.readFileSync(path.join(ROOT, 'electron', 'engines', 'telemetry_native.cs'), 'utf8');
  assert.match(cs, /h\.sig\s*==\s*0x4D41484Du/, 'MAHMSharedMemory magic must match MSI Afterburner 0x4D41484D');
  assert.doesNotMatch(cs, /0x4D48414Du/, 'Byte-swapped MAHM signature silently breaks CPU temp reads');
});

test('Phase 9 regression: hudGameOnly is enforced in main.js and HudStyleGallery has no duplicate preset row', () => {
  const mainSrc = fs.readFileSync(path.join(ROOT, 'electron', 'main.js'), 'utf8');
  assert.match(mainSrc, /function isGameActiveForHud\(/);
  assert.match(mainSrc, /hideForDesktop\s*=\s*Boolean\(settings\.hudGameOnly\)\s*&&\s*!isGameActiveForHud/);
  assert.match(mainSrc, /typeof safePartial\?\.hudGameOnly === 'boolean'/);
  assert.match(mainSrc, /curSettings\?\.hudGameOnly/);

  const gallerySrc = fs.readFileSync(path.join(ROOT, 'src', 'components', 'gaming', 'HudStyleGallery.jsx'), 'utf8');
  assert.ok(gallerySrc.includes('data-testid="hud-game-only-toggle"'));
  assert.equal(gallerySrc.includes('One-Click HUD Profile Presets'), false, 'Duplicate preset row must be removed');
});
