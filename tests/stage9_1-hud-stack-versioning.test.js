const test = require('node:test');
const assert = require('node:assert/strict');
const { EventEmitter } = require('node:events');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const { pathToFileURL } = require('node:url');

const ROOT = path.resolve(__dirname, '..');

const hudLayout = require(path.join(ROOT, 'electron', 'hud-layout.js'));
const overlayMod = require(path.join(ROOT, 'electron', 'overlay.js'));
const trayMod = require(path.join(ROOT, 'electron', 'tray.js'));
const telemetryService = require(path.join(ROOT, 'electron', 'engines', 'telemetry-service.js'));
const auditSuite = require(path.join(ROOT, 'scripts', 'audit-suite.js'));

function rectsOverlap(a, b) {
  return (
    a.x < b.x + b.width &&
    a.x + a.width > b.x &&
    a.y < b.y + b.height &&
    a.y + a.height > b.y
  );
}

function createDualMockElectronEnv(initialDisplay = {
  bounds: { x: 0, y: 0, width: 1920, height: 1080 },
  workArea: { x: 0, y: 0, width: 1920, height: 1032 }
}) {
  let currentDisplay = initialDisplay;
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
  scrEmitter.getPrimaryDisplay = () => currentDisplay;
  scrEmitter.getDisplayMatching = () => currentDisplay;
  scrEmitter.setDisplay = (nextDisplay) => {
    currentDisplay = nextDisplay;
  };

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
      this.ignoreMouseArgs = null;
      this.sentMessages = [];
      this.webContents = new EventEmitter();
      this.webContents.setWindowOpenHandler = () => {};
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
    setAlwaysOnTop() {}
    setVisibleOnAllWorkspaces() {}
    moveTop() {}
    loadFile() {}
    getNativeWindowHandle() {
      const buf = Buffer.alloc(8);
      buf.writeBigUInt64LE(0x987654n, 0);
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

test('Stage 9.1: computeDualHudLayout guarantees ZERO overlap and exact 8px gap across all 4 corners and all 3 font sizes', () => {
  const display = {
    bounds: { x: 0, y: 0, width: 2560, height: 1440 },
    workArea: { x: 0, y: 0, width: 2560, height: 1392 }
  };

  const fontProfiles = [
    { name: 'medium', stats: { width: 336, height: 30 }, net: { width: 240, height: 30 } },
    { name: 'large', stats: { width: 408, height: 35 }, net: { width: 288, height: 35 } },
    { name: 'xlarge', stats: { width: 504, height: 42 }, net: { width: 360, height: 42 } }
  ];

  for (const corner of hudLayout.VALID_HUD_CORNERS) {
    for (const fp of fontProfiles) {
      const layout = hudLayout.computeDualHudLayout({
        stats: { visible: true, corner, width: fp.stats.width, height: fp.stats.height, marginX: 14, marginY: 12 },
        net: { visible: true, corner, width: fp.net.width, height: fp.net.height, marginX: 10, marginY: 4 },
        gap: 8,
        display
      });

      assert.equal(layout.stacked, true, `${corner}/${fp.name} must enter stacked mode`);
      assert.equal(layout.gap, 8);
      assert.equal(rectsOverlap(layout.stats, layout.net), false, `${corner}/${fp.name} HUDs must NOT overlap`);

      if (corner.startsWith('top-')) {
        assert.equal(layout.stats.y, 12, `${corner}/${fp.name} stats must anchor at marginY`);
        assert.equal(layout.net.y, layout.stats.y + layout.stats.height + 8, `${corner}/${fp.name} net must sit 8px below stats`);
      } else if (corner.startsWith('middle-')) {
        assert.equal(layout.stats.y, Math.round((display.workArea.height - layout.stats.height) / 2), `${corner}/${fp.name} stats must center vertically`);
        assert.equal(layout.net.y, layout.stats.y + layout.stats.height + 8, `${corner}/${fp.name} net must sit 8px below stats`);
      } else {
        assert.equal(layout.net.y, display.workArea.height - layout.net.height - 4, `${corner}/${fp.name} net must anchor above taskbar`);
        assert.equal(layout.stats.y, layout.net.y - 8 - layout.stats.height, `${corner}/${fp.name} stats must sit 8px above net`);
      }
    }
  }
});

test('Stage 9.1: Live HUD coordinator dynamically stacks, updates on resize/metrics/DPI change, and snaps remaining HUD back on hide', () => {
  const mockEnv = createDualMockElectronEnv();
  const coordinator = hudLayout.createHudStackCoordinator({ gap: 8, screen: mockEnv.screen });
  const ov = overlayMod.createOverlayController({
    ...mockEnv,
    hudCoordinator: coordinator,
    telemetryService: { setHudHwnd: () => {} }
  });
  const netHud = trayMod.createNetHudController({
    ...mockEnv,
    hudCoordinator: coordinator,
    telemetryService: { setHudHwnd: () => {} }
  });

  // 1. Show both HUDs on different corners initially
  const statsWin = ov.createOrShowOverlay({ corner: 'top-right', fontSize: 'medium' });
  statsWin.webContents.emit('did-finish-load');
  netHud.applySettings({
    showTraySpeedWidget: true,
    hudFontSize: 'medium',
    netHudCorner: 'bottom-left',
    hudOpacity: 1.0,
    netHudMetrics: { download: true, upload: true, sessionTotal: true }
  });
  const netWin = netHud.getWindow();
  netWin.webContents.emit('did-finish-load');

  // Verify non-negotiable anti-cheat / sandbox flags on both windows
  for (const w of [statsWin, netWin]) {
    assert.equal(w.opts.webPreferences.sandbox, true);
    assert.equal(w.opts.focusable, false);
    assert.deepEqual(w.ignoreMouseArgs, [true]);
  }

  assert.equal(statsWin.getBounds().y, 12);
  assert.equal(netWin.getBounds().y, 1032 - netWin.getBounds().height - 4);
  assert.equal(rectsOverlap(statsWin.getBounds(), netWin.getBounds()), false);

  // 2. Move Net HUD onto top-right (same corner as Stats HUD) -> stacks 8px below stats
  netHud.updateCorner('top-right');
  mockEnv.ipcMain.emitResize(statsWin.webContents, { width: 320, height: 30, force: true });
  mockEnv.ipcMain.emitResize(netWin.webContents, { width: 220, height: 28, force: true });

  let sb = statsWin.getBounds();
  let nb = netWin.getBounds();
  assert.equal(sb.y, 12);
  assert.equal(nb.y, sb.y + sb.height + 8);
  assert.equal(rectsOverlap(sb, nb), false);

  // 3. Font size grows to xlarge -> stats height grows, net shifts downward preserving 8px gap & zero overlap
  ov.updateOverlayFontSize('xlarge');
  netHud.updateFontSize('xlarge');
  mockEnv.ipcMain.emitResize(statsWin.webContents, { width: 470, height: 42, force: true });
  mockEnv.ipcMain.emitResize(netWin.webContents, { width: 340, height: 42, force: true });
  sb = statsWin.getBounds();
  nb = netWin.getBounds();
  assert.equal(sb.y, 12);
  assert.equal(nb.y, sb.y + sb.height + 8);
  assert.equal(rectsOverlap(sb, nb), false);

  // 4. Untick all Stats HUD primary metrics (auto-hide) -> Net HUD snaps back cleanly to top-right marginY (4)
  ov.updateOverlayMetrics({
    fps: false, fps1Low: false, fps01Low: false, frameTimeMs: false,
    cpuUsage: false, cpuTemp: false, gpuUsage: false, gpuTemp: false,
    ram: false, gameProfile: false
  });
  assert.equal(ov.isOverlayVisible(), false);
  assert.equal(netWin.getBounds().y, 4, 'Net HUD must snap back to clean top-right marginY when Stats HUD hides');

  // 5. Re-tick Stats metric -> re-stacks smoothly with 8px gap
  ov.updateOverlayMetrics({ fps: true });
  assert.equal(ov.isOverlayVisible(), true);
  sb = statsWin.getBounds();
  nb = netWin.getBounds();
  assert.equal(nb.y, sb.y + sb.height + 8);
  assert.equal(rectsOverlap(sb, nb), false);

  // 6. Move both to bottom-left -> net anchors above taskbar, stats anchors above net at net.y - 8 - stats.height
  ov.updateOverlayCorner('bottom-left');
  netHud.updateCorner('bottom-left');
  sb = statsWin.getBounds();
  nb = netWin.getBounds();
  assert.equal(nb.y, 1032 - nb.height - 4);
  assert.equal(sb.y, nb.y - 8 - sb.height);
  assert.equal(rectsOverlap(sb, nb), false);

  // 7. Display metrics / DPI change (e.g. 4K 150% scaling workArea) -> recomputes both stacked windows cleanly
  const newDisplay = {
    bounds: { x: 0, y: 0, width: 2560, height: 1440 },
    workArea: { x: 0, y: 0, width: 2560, height: 1368 }
  };
  mockEnv.screen.setDisplay(newDisplay);
  mockEnv.screen.emit('display-metrics-changed');
  sb = statsWin.getBounds();
  nb = netWin.getBounds();
  assert.equal(nb.y, 1368 - nb.height - 4);
  assert.equal(sb.y, nb.y - 8 - sb.height);
  assert.equal(rectsOverlap(sb, nb), false);

  // 8. Hide Net HUD -> Stats HUD snaps down to clean bottom-left taskbar margin (12)
  netHud.applySettings({ showTraySpeedWidget: false });
  assert.equal(netHud.isVisible(), false);
  sb = statsWin.getBounds();
  assert.equal(sb.y, 1368 - sb.height - 12, 'Stats HUD must snap down to bottom-left marginY when Net HUD hides');

  ov.destroyOverlay();
  netHud.destroy();
});

test('Stage 9.1: Live app.getVersion() replaces static REV 2.0 / 1.2.0 in tray, IPC, Header, App, and UpdateModal', () => {
  const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
  const trayJs = fs.readFileSync(path.join(ROOT, 'electron', 'tray.js'), 'utf8');
  const mainJs = fs.readFileSync(path.join(ROOT, 'electron', 'main.js'), 'utf8');
  const preloadJs = fs.readFileSync(path.join(ROOT, 'electron', 'preload.js'), 'utf8');
  const headerJsx = fs.readFileSync(path.join(ROOT, 'src', 'components', 'Header.jsx'), 'utf8');
  const appJsx = fs.readFileSync(path.join(ROOT, 'src', 'App.jsx'), 'utf8');
  const updateModalJsx = fs.readFileSync(path.join(ROOT, 'src', 'components', 'UpdateModal.jsx'), 'utf8');

  assert.doesNotMatch(trayJs, /REV\s*2\.0/i);
  assert.match(trayJs, /app\.getVersion/);
  assert.equal(trayMod.getLiveAppVersion(), pkg.version);

  assert.doesNotMatch(headerJsx, /REV\s*2\.0/i);
  assert.doesNotMatch(headerJsx, /['"]1\.2\.0['"]/);
  assert.doesNotMatch(appJsx, /['"]1\.2\.0['"]/);
  assert.doesNotMatch(updateModalJsx, /['"]1\.2\.0['"]/);

  assert.match(mainJs, /ipcMain\.handle\(\s*['"]system:getAppVersion['"]/);
  assert.match(mainJs, /app\.getVersion/);
  assert.match(preloadJs, /getAppVersion:\s*\(\)\s*=>\s*ipcRenderer\.invoke\(\s*['"]system:getAppVersion['"]\s*\)/);
  assert.match(appJsx, /getAppVersion/);
  assert.match(headerJsx, /appVersion/);
});

test('Stage 9.1: telemetry-service.js dynamically injects package.json X.Y.Z.0 into telemetry_native.cs before compile', async () => {
  assert.equal(telemetryService.formatAssemblyVersion('1.2.0'), '1.2.0.0');
  assert.equal(telemetryService.formatAssemblyVersion('v2.4.9'), '2.4.9.0');
  assert.equal(telemetryService.formatAssemblyVersion('1.3.0-rc.1'), '1.3.0.0');

  const sampleCs = [
    '[assembly: AssemblyProduct("SkullNeel\'s PC Suite")]',
    '[assembly: AssemblyVersion("1.2.0.0")]',
    '[assembly: AssemblyFileVersion("1.2.0.0")]'
  ].join('\n');
  const injected = telemetryService.injectAssemblyVersion(sampleCs, '1.3.5');
  assert.match(injected, /\[assembly:\s*AssemblyVersion\("1\.3\.5\.0"\)\]/);
  assert.match(injected, /\[assembly:\s*AssemblyFileVersion\("1\.3\.5\.0"\)\]/);

  // Verify writePrebuilt path updates a temp C# source file to match temp package.json version
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'sn-native-ver-'));
  try {
    const tmpPkg = path.join(tmpDir, 'package.json');
    const tmpCs = path.join(tmpDir, 'telemetry_native.cs');
    fs.writeFileSync(tmpPkg, JSON.stringify({ version: '1.9.2' }), 'utf8');
    fs.writeFileSync(tmpCs, sampleCs, 'utf8');

    const svc = new telemetryService.NativeTelemetryService();
    // Point prebuilt files into tmpDir where no exe exists so writePrebuilt stops cleanly right after injecting version
    svc.resolvePrebuiltBinary = () => path.join(tmpDir, 'missing', 'sn_telemetry.exe');
    svc.resolvePrebuiltStamp = () => path.join(tmpDir, 'missing', 'sn_telemetry.sha256');
    svc.resolvePrebuiltSourceStamp = () => path.join(tmpDir, 'missing', 'sn_telemetry.src.sha256');

    const origInjected = telemetryService.injectAssemblyVersion(fs.readFileSync(tmpCs, 'utf8'), telemetryService.readPackageVersion(tmpPkg));
    assert.match(origInjected, /1\.9\.2\.0/);

    // Invoke ensureCompiledBinary with custom csSourcePath + pkgJsonPath (will inject version before compile step)
    await svc.ensureCompiledBinary({
      writePrebuilt: true,
      csSourcePath: tmpCs,
      pkgJsonPath: tmpPkg
    }).catch(() => null);

    const updatedCs = fs.readFileSync(tmpCs, 'utf8');
    assert.match(updatedCs, /\[assembly:\s*AssemblyVersion\("1\.9\.2\.0"\)\]/);
    assert.match(updatedCs, /\[assembly:\s*AssemblyFileVersion\("1\.9\.2\.0"\)\]/);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('Stage 9.1: scripts/release.mjs --dry-run computes next SemVer without mutating files and enforces release notes', async () => {
  const pkgBefore = fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8');
  const lockBefore = fs.readFileSync(path.join(ROOT, 'package-lock.json'), 'utf8');
  const clBefore = fs.readFileSync(path.join(ROOT, 'CHANGELOG.json'), 'utf8');
  const pkg = JSON.parse(pkgBefore);

  const releaseUrl = pathToFileURL(path.join(ROOT, 'scripts', 'release.mjs')).href;
  const relMod = await import(releaseUrl);

  assert.equal(relMod.bumpSemver('1.2.0', 'patch'), '1.2.1');
  assert.equal(relMod.bumpSemver('1.2.0', 'minor'), '1.3.0');
  assert.equal(relMod.bumpSemver('1.2.0', 'major'), '2.0.0');

  // CLI --dry-run runs cleanly for patch, minor, major without touching any file
  for (const [bump, expectedNext] of [
    ['patch', relMod.bumpSemver(pkg.version, 'patch')],
    ['minor', relMod.bumpSemver(pkg.version, 'minor')],
    ['major', relMod.bumpSemver(pkg.version, 'major')]
  ]) {
    const out = execFileSync(process.execPath, [path.join(ROOT, 'scripts', 'release.mjs'), bump, '--dry-run'], {
      cwd: ROOT,
      encoding: 'utf8'
    });
    assert.match(out, new RegExp(`${pkg.version.replace(/\./g, '\\.')} -> ${expectedNext.replace(/\./g, '\\.')}`));
    assert.match(out, new RegExp(`chore\\(release\\): v${expectedNext.replace(/\./g, '\\.')}`));
  }

  assert.equal(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'), pkgBefore, 'package.json must not change on --dry-run');
  assert.equal(fs.readFileSync(path.join(ROOT, 'package-lock.json'), 'utf8'), lockBefore, 'package-lock.json must not change on --dry-run');
  assert.equal(fs.readFileSync(path.join(ROOT, 'CHANGELOG.json'), 'utf8'), clBefore, 'CHANGELOG.json must not change on --dry-run');

  // Temp fixture checks: empty notes refusal, missing changelog refusal, and full mocked live release flow
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'sn-release-test-'));
  try {
    fs.writeFileSync(path.join(tmpDir, 'package.json'), JSON.stringify({ name: 'test', version: '1.2.0' }, null, 2), 'utf8');
    fs.writeFileSync(path.join(tmpDir, 'package-lock.json'), JSON.stringify({
      name: 'test', version: '1.2.0', packages: { '': { version: '1.2.0' } }
    }, null, 2), 'utf8');
    fs.writeFileSync(path.join(tmpDir, 'CHANGELOG.json'), JSON.stringify({
      schemaVersion: 1,
      releases: [{ version: '1.2.0', date: '2026-12-03', title: 'v1.2.0', changes: ['Initial'], fixes: [] }]
    }, null, 2), 'utf8');

    const cleanMockGit = (_dir, args) => {
      if (args[0] === 'status') return { status: 0, stdout: '', stderr: '' };
      if (args[0] === 'tag' && args[1] === '-l') return { status: 0, stdout: '', stderr: '' };
      if (args[0] === 'describe') return { status: 0, stdout: 'v1.2.0\n', stderr: '' };
      if (args[0] === 'log') return { status: 0, stdout: '', stderr: '' };
      return { status: 0, stdout: '', stderr: '' };
    };

    // Refuse live release when CHANGELOG.json lacks 1.2.1 and --notes not provided
    assert.throws(() => relMod.runRelease({
      rootDir: tmpDir,
      bumpType: 'patch',
      dryRun: false,
      notesProvided: false,
      runGitFn: cleanMockGit,
      runNpmFn: () => 0,
      logger: { log() {} }
    }), /CHANGELOG\.json does not contain an entry for 1\.2\.1/);

    // Refuse release with explicit empty --notes=""
    assert.throws(() => relMod.runRelease({
      rootDir: tmpDir,
      bumpType: 'patch',
      dryRun: false,
      notesProvided: true,
      explicitEmptyNotes: true,
      runGitFn: cleanMockGit,
      runNpmFn: () => 0,
      logger: { log() {} }
    }), /empty --notes/i);

    // Refuse release when --notes passed but git has zero non-release commits
    assert.throws(() => relMod.runRelease({
      rootDir: tmpDir,
      bumpType: 'patch',
      dryRun: false,
      notesProvided: true,
      notesText: '',
      runGitFn: cleanMockGit,
      runNpmFn: () => 0,
      logger: { log() {} }
    }), /empty release notes/i);

    // Full mocked live minor release with --notes scaffolding from commits
    const gitCalls = [];
    const npmCalls = [];
    const liveRes = relMod.runRelease({
      rootDir: tmpDir,
      bumpType: 'minor',
      dryRun: false,
      notesProvided: true,
      notesText: '',
      runGitFn: (_dir, args) => {
        gitCalls.push(args);
        if (args[0] === 'status') return { status: 0, stdout: '', stderr: '' };
        if (args[0] === 'tag' && args[1] === '-l') return { status: 0, stdout: '', stderr: '' };
        if (args[0] === 'describe') return { status: 0, stdout: 'v1.2.0\n', stderr: '' };
        if (args[0] === 'log') return { status: 0, stdout: 'feat(hud): stack HUDs cleanly\nfix(updater): prevent version drift\n', stderr: '' };
        return { status: 0, stdout: '', stderr: '' };
      },
      runNpmFn: (_dir, scriptName) => {
        npmCalls.push(scriptName);
        return 0;
      },
      logger: { log() {} }
    });

    assert.equal(liveRes.nextVersion, '1.3.0');
    assert.equal(liveRes.tagName, 'v1.3.0');
    assert.deepEqual(npmCalls, ['build:native', 'verify:ac', 'test', 'audit:all']);
    assert.ok(gitCalls.some(a => a[0] === 'commit' && a[2] === 'chore(release): v1.3.0'));
    assert.ok(gitCalls.some(a => a[0] === 'tag' && a[2] === 'v1.3.0'));
    assert.ok(gitCalls.some(a => a[0] === 'push' && a.includes('--follow-tags')));

    const bumpedPkg = JSON.parse(fs.readFileSync(path.join(tmpDir, 'package.json'), 'utf8'));
    const bumpedLock = JSON.parse(fs.readFileSync(path.join(tmpDir, 'package-lock.json'), 'utf8'));
    const bumpedCl = JSON.parse(fs.readFileSync(path.join(tmpDir, 'CHANGELOG.json'), 'utf8'));
    assert.equal(bumpedPkg.version, '1.3.0');
    assert.equal(bumpedLock.version, '1.3.0');
    assert.equal(bumpedLock.packages[''].version, '1.3.0');
    assert.equal(bumpedCl.releases[0].version, '1.3.0');
    assert.deepEqual(bumpedCl.releases[0].changes, ['stack HUDs cleanly']);
    assert.deepEqual(bumpedCl.releases[0].fixes, ['prevent version drift']);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('Stage 9.1: CI & audit-suite.js Release Consistency Guard catches tag/package.json/CHANGELOG/native version mismatches', () => {
  // 1. Repo passes baseline consistency check + matching v<pkg.version> tag
  const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
  const repoOk = auditSuite.checkReleaseConsistency(ROOT, { ref: `refs/tags/v${pkg.version}`, refName: `v${pkg.version}`, refType: 'tag' });
  assert.equal(repoOk.ok, true, `Expected repo consistency pass, got: ${repoOk.violations.join('; ')}`);

  // 2. Mismatched tag fails immediately
  const tagMismatch = auditSuite.checkReleaseConsistency(ROOT, { ref: 'refs/tags/v9.9.9', refName: 'v9.9.9', refType: 'tag' });
  assert.equal(tagMismatch.ok, false);
  assert.ok(tagMismatch.violations.some(v => v.includes('v9.9.9') && v.includes(pkg.version)));

  // 3. Synthetic fixture checks: missing CHANGELOG entry, package-lock drift, and C# AssemblyVersion drift
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'sn-rel-guard-'));
  try {
    fs.mkdirSync(path.join(tmpDir, 'electron', 'engines'), { recursive: true });
    fs.writeFileSync(path.join(tmpDir, 'package.json'), JSON.stringify({ name: 'x', version: '1.4.0' }), 'utf8');
    fs.writeFileSync(path.join(tmpDir, 'package-lock.json'), JSON.stringify({ name: 'x', version: '1.3.0', packages: { '': { version: '1.3.0' } } }), 'utf8');
    fs.writeFileSync(path.join(tmpDir, 'CHANGELOG.json'), JSON.stringify({
      schemaVersion: 1,
      releases: [{ version: '1.3.0', date: '2026-12-01', title: 'Old', changes: ['Old'], fixes: [] }]
    }), 'utf8');
    fs.writeFileSync(path.join(tmpDir, 'electron', 'engines', 'telemetry_native.cs'), '[assembly: AssemblyVersion("1.3.0.0")]\n[assembly: AssemblyFileVersion("1.3.0.0")]\n', 'utf8');

    const bad = auditSuite.checkReleaseConsistency(tmpDir, { ref: 'refs/tags/v1.4.0', refName: 'v1.4.0', refType: 'tag' });
    assert.equal(bad.ok, false);
    assert.ok(bad.violations.some(v => v.includes('package-lock.json')));
    assert.ok(bad.violations.some(v => v.includes('CHANGELOG.json missing entry')));
    assert.ok(bad.violations.some(v => v.includes('AssemblyVersion')));
    assert.ok(bad.violations.some(v => v.includes('AssemblyFileVersion')));
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }

  // 4. Verify ci.yml, package.json, and README.md wiring
  const ciYml = fs.readFileSync(path.join(ROOT, '.github', 'workflows', 'ci.yml'), 'utf8');
  const readme = fs.readFileSync(path.join(ROOT, 'README.md'), 'utf8');
  assert.match(ciYml, /Release consistency guard/);
  assert.match(ciYml, /GITHUB_REF_NAME/);
  assert.match(ciYml, /CHANGELOG\.json/);
  assert.match(ciYml, /SkullNeels-PC-Suite-Setup-/);
  assert.equal(pkg.scripts['release:patch'], 'node scripts/release.mjs patch');
  assert.equal(pkg.scripts['release:minor'], 'node scripts/release.mjs minor');
  assert.equal(pkg.scripts['release:major'], 'node scripts/release.mjs major');
  assert.match(readme, /npm run release:minor/);
});
