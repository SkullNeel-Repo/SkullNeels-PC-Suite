const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '..');

const ipcValidator = require(path.join(ROOT, 'electron', 'ipc-validator.js'));
const uninstaller = require(path.join(ROOT, 'electron', 'engines', 'uninstaller.js'));
const telemetryService = require(path.join(ROOT, 'electron', 'engines', 'telemetry-service.js'));
const auditSuite = require(path.join(ROOT, 'scripts', 'audit-suite.js'));

function readText(relPath) {
  return fs.readFileSync(path.join(ROOT, relPath), 'utf8');
}

test('Stage 9: 8 additional destructive/privileged IPC handlers are guarded in ipc-validator.js and electron/main.js', async () => {
  const NEWLY_GUARDED = [
    'cleaner:closeConflictingApps',
    'network:restartAdapter',
    'dns:revertToDefaultDns',
    'system:createRestorePoint',
    'optimizer:setGamingUltraMode',
    'tools:closeApplicationProcesses',
    'tools:runNativeUninstaller',
    'tools:cleanEmptyDirsAndBrokenShortcuts'
  ];

  const mainJs = readText('electron/main.js');
  for (const ch of NEWLY_GUARDED) {
    assert.equal(typeof ipcValidator.CHANNEL_VALIDATORS[ch], 'function', `Missing validator for ${ch}`);
    const escaped = ch.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const guardRe = new RegExp(`ipcMain\\.handle\\(\\s*['"]${escaped}['"]\\s*,\\s*ipcValidator\\.guard\\(\\s*['"]${escaped}['"]`);
    assert.match(mainJs, guardRe, `${ch} must be wrapped with ipcValidator.guard in electron/main.js`);
  }

  const cases = [
    {
      channel: 'cleaner:closeConflictingApps',
      valid: [['chrome.exe', 'msedge']],
      invalid: [['chrome.exe'], [null], [['bad\0proc']]]
    },
    {
      channel: 'network:restartAdapter',
      valid: ['Ethernet'],
      invalid: [[''], [null], ['Eth\0ernet']]
    },
    {
      channel: 'dns:revertToDefaultDns',
      valid: ['Wi-Fi'],
      invalid: [[''], [123], ['Wi\0Fi']]
    },
    {
      channel: 'system:createRestorePoint',
      valid: ['Pre-Update Checkpoint'],
      invalid: [[123], ['Bad\0Desc'], ['A'.repeat(300)]]
    },
    {
      channel: 'optimizer:setGamingUltraMode',
      valid: [true],
      invalid: [['true'], [1], [null]]
    },
    {
      channel: 'tools:closeApplicationProcesses',
      valid: [[4321, 8888]],
      invalid: [['4321'], [[0]], [[4]], [['123;calc']]]
    },
    {
      channel: 'tools:runNativeUninstaller',
      valid: [{ name: 'Sample App', uninstallString: 'msiexec.exe /x {1234}', packageFullName: 'Publisher.App_1.0.0_x64__8wekyb3d8bbwe' }, { silentMode: true }],
      invalid: [
        [null],
        [{ name: '' }],
        [{ name: 'StoreApp', packageFullName: 'Evil$(whoami)' }],
        [{ name: 'Sample App' }, { silentMode: 'yes' }]
      ]
    },
    {
      channel: 'tools:cleanEmptyDirsAndBrokenShortcuts',
      valid: [['C:\\Temp\\empty-folder', 'C:\\Users\\Test\\Desktop\\broken.lnk']],
      invalid: [
        ['C:\\Temp\\not-array'],
        [['relative/path']],
        [['C:\\Temp\\..\\Windows\\System32']]
      ]
    }
  ];

  for (const tc of cases) {
    let calls = 0;
    const wrapped = ipcValidator.guard(tc.channel, async () => {
      calls++;
      return { success: true };
    });

    const okRes = await wrapped({}, ...tc.valid);
    assert.equal(okRes.success, true, `Valid args for ${tc.channel} must pass`);
    assert.equal(calls, 1);

    for (const bad of tc.invalid) {
      const before = calls;
      const failRes = await wrapped({}, ...bad);
      assert.equal(failRes.success, false, `Invalid args ${JSON.stringify(bad)} for ${tc.channel} must fail`);
      assert.match(failRes.error, /^Invalid IPC arguments:/);
      assert.equal(calls, before, `Handler must not run for invalid args on ${tc.channel}`);
    }
  }
});

test('Stage 9: uninstaller.js rejects unsafe Appx packageFullName injection strings before PowerShell', async () => {
  const res = await uninstaller.runNativeUninstaller({
    name: 'Injected Store App',
    sourceType: 'appx',
    packageFullName: 'BadApp"$(calc.exe)'
  });
  assert.equal(res.success, false);
  assert.match(res.error, /Invalid Microsoft Store package identifier/i);

  const src = readText('electron/engines/uninstaller.js');
  assert.doesNotMatch(src, /Remove-AppxPackage\s+-Package\s+"/);
  assert.match(src, /Remove-AppxPackage\s+-Package\s+'\$\{escapePsSingle\(pkg\)\}'/);
});

test('Stage 9: HudStyleGallery.jsx and App.jsx guard rapid HUD metric toggles against stale-closure overwrite', () => {
  const hudGalleryJsx = readText('src/components/gaming/HudStyleGallery.jsx');
  const appJsx = readText('src/App.jsx');

  assert.match(hudGalleryJsx, /statsMetricsRef\s*=\s*useRef\(/);
  assert.match(hudGalleryJsx, /netMetricsRef\s*=\s*useRef\(/);
  assert.match(hudGalleryJsx, /const nextStats\s*=\s*\{\s*\.\.\.statsMetricsRef\.current/);
  assert.match(hudGalleryJsx, /const nextNet\s*=\s*\{\s*\.\.\.netMetricsRef\.current/);

  assert.match(appJsx, /inFlightTrayUpdatesRef\s*=\s*useRef\(0\)/);
  assert.match(appJsx, /trayUpdateSeqRef\s*=\s*useRef\(0\)/);
  assert.match(appJsx, /inFlightTrayUpdatesRef\.current\s*===\s*0/);
  assert.match(appJsx, /seq\s*===\s*trayUpdateSeqRef\.current/);
});

test('Stage 9: package.json wires audit:all & test:smoke, and smoke-hook.js is strictly dev/token gated', () => {
  const pkg = JSON.parse(readText('package.json'));
  assert.equal(pkg.scripts['audit:all'], 'node scripts/audit-suite.js');
  assert.equal(pkg.scripts['test:smoke'], 'node scripts/smoke-test.js');

  const mainJs = readText('electron/main.js');
  assert.match(mainJs, /!app\.isPackaged\s*&&\s*[\s\S]*process\.argv\.includes\('--smoke-test'\)/);
  assert.match(mainJs, /\[0-9a-f\]\{64\}/);

  const smokeHook = readText('electron/smoke-hook.js');
  assert.match(smokeHook, /crypto\.timingSafeEqual/);
  assert.match(smokeHook, /'127\.0\.0\.1'/);
  assert.match(smokeHook, /securitypolicyviolation/);
  assert.match(smokeHook, /render-process-gone/);
  assert.match(smokeHook, /did-fail-load/);
});

test('Stage 9: scripts/audit-suite.js passes on repo and catches synthetic BrowserWindow/secret/path/SHA defects', () => {
  const fullReport = auditSuite.runAllAudits(ROOT);
  assert.equal(fullReport.ok, true, `Repo audit:all failed: ${fullReport.violations.join('; ')}`);
  assert.ok(fullReport.sections.ipcParity.invokeCount >= 112);
  assert.ok(fullReport.sections.ipcParity.guardedCount >= 30);
  assert.equal(fullReport.sections.cspAssets.presentIcons, 30);

  // Synthetic fixture check: catch weakened BrowserWindow, leaked secret, and personal path
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'sn-audit-fixture-'));
  try {
    fs.mkdirSync(path.join(tmpDir, 'electron'), { recursive: true });
    fs.writeFileSync(
      path.join(tmpDir, 'electron', 'bad-win.js'),
      `new BrowserWindow({ webPreferences: { contextIsolation: false, nodeIntegration: true, sandbox: false } });\nconst tok = "${'gh' + 'p_1234567890abcdef1234567890'}";\nconst p = "C:\\\\Users\\\\JanePrivate\\\\secret.txt";\n`,
      'utf8'
    );

    const bwRes = auditSuite.checkBrowserWindowSecurity(tmpDir);
    assert.equal(bwRes.ok, false);
    assert.ok(bwRes.violations.some(v => v.includes('sandbox: false')));
    assert.ok(bwRes.violations.some(v => v.includes('contextIsolation: false')));
    assert.ok(bwRes.violations.some(v => v.includes('nodeIntegration: true')));

    const secRes = auditSuite.checkSecretsAndPersonalPaths(tmpDir);
    assert.equal(secRes.ok, false);
    assert.ok(secRes.violations.some(v => v.includes('github-classic-pat')));
    assert.ok(secRes.violations.some(v => v.includes('JanePrivate')));
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }

  // Regression: CRLF checkout of telemetry_native.cs must yield identical source+icon SHA-256 as LF
  const crlfTmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'sn-crlf-sha-'));
  try {
    for (const rel of [
      'package.json',
      'advisories/update-advisories.json',
      'CHANGELOG.json',
      'public/favicon.ico',
      'electron/native/sn_telemetry.exe',
      'electron/native/sn_telemetry.sha256',
      'electron/native/sn_telemetry.src.sha256'
    ]) {
      const dst = path.join(crlfTmpDir, rel);
      fs.mkdirSync(path.dirname(dst), { recursive: true });
      fs.copyFileSync(path.join(ROOT, rel), dst);
    }
    const lfCs = fs.readFileSync(path.join(ROOT, 'electron', 'engines', 'telemetry_native.cs'), 'utf8').replace(/\r\n/g, '\n');
    const crlfCs = lfCs.replace(/\n/g, '\r\n');
    const dstCs = path.join(crlfTmpDir, 'electron', 'engines', 'telemetry_native.cs');
    fs.mkdirSync(path.dirname(dstCs), { recursive: true });
    fs.writeFileSync(dstCs, crlfCs, 'utf8');

    const icoPath = path.join(crlfTmpDir, 'public', 'favicon.ico');
    assert.equal(
      telemetryService.computeSourceSha256(crlfCs, icoPath),
      telemetryService.computeSourceSha256(lfCs, icoPath)
    );
    const crlfCheck = auditSuite.checkJsonSchemasAndNative(crlfTmpDir);
    assert.equal(crlfCheck.ok, true, `CRLF telemetry_native.cs should pass audit:all: ${crlfCheck.violations.join('; ')}`);
  } finally {
    fs.rmSync(crlfTmpDir, { recursive: true, force: true });
  }
});

test('Stage 9 QA Audit Fix: HUD overlay surfaces enforce strict CSP with zero inline scripts', () => {
  for (const [htmlRel, jsRel] of [
    ['electron/overlay.html', 'electron/overlay-renderer.js'],
    ['electron/tray-widget.html', 'electron/tray-widget-renderer.js']
  ]) {
    const html = readText(htmlRel);
    const cspMatch = html.match(/http-equiv=["']Content-Security-Policy["'][^>]*content="([^"]+)"/i);
    assert.ok(cspMatch, `${htmlRel} must define Content-Security-Policy meta tag`);
    const csp = cspMatch[1];
    assert.match(csp, /script-src\s+[^;]*'self'/i);
    assert.doesNotMatch(csp, /script-src\s+[^;]*'unsafe-inline'/i);
    assert.doesNotMatch(csp, /script-src\s+[^;]*'unsafe-eval'/i);
    assert.doesNotMatch(csp, /<script(?![^>]*\bsrc\s*=)[^>]*>[\s\S]*?\S[\s\S]*?<\/script>/i, `${htmlRel} must not embed inline <script> blocks`);
    assert.ok(fs.existsSync(path.join(ROOT, jsRel)), `External HUD script ${jsRel} must exist`);
    assert.ok(html.includes(path.basename(jsRel)), `${htmlRel} must reference ${path.basename(jsRel)}`);
  }

  // Synthetic fixture check: catch inline script & missing CSP in overlay.html
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'sn-hud-csp-'));
  try {
    fs.mkdirSync(path.join(tmpDir, 'electron'), { recursive: true });
    fs.mkdirSync(path.join(tmpDir, 'src', 'assets', 'icons-3d'), { recursive: true });
    fs.mkdirSync(path.join(tmpDir, 'public'), { recursive: true });
    fs.writeFileSync(path.join(tmpDir, 'index.html'), readText('index.html'), 'utf8');
    fs.writeFileSync(path.join(tmpDir, 'src', 'main.jsx'), readText('src/main.jsx'), 'utf8');
    fs.writeFileSync(path.join(tmpDir, 'electron', 'overlay.html'), '<html><body><script>alert(1)</script></body></html>', 'utf8');
    fs.writeFileSync(path.join(tmpDir, 'electron', 'tray-widget.html'), readText('electron/tray-widget.html'), 'utf8');

    const cspRes = auditSuite.checkCspAndAssets(tmpDir);
    assert.equal(cspRes.ok, false);
    assert.ok(cspRes.violations.some(v => v.includes('electron/overlay.html') && v.includes('missing Content-Security-Policy')));
    assert.ok(cspRes.violations.some(v => v.includes('electron/overlay.html') && v.includes('inline <script>')));
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('Stage 9 QA Audit Fix: BrowserWindows deny popups & untrusted navigation, tools:showItemInFolder is guarded, and CI runs audit:all', async () => {
  const mainJs = readText('electron/main.js');
  const hudLayoutJs = readText('electron/hud-layout.js');
  assert.match(mainJs, /setWindowOpenHandler\(\s*\(\)\s*=>\s*\(\{\s*action:\s*'deny'\s*\}\)\s*\)/);
  assert.match(mainJs, /will-navigate/);
  assert.match(hudLayoutJs, /setWindowOpenHandler\(\s*\(\)\s*=>\s*\(\{\s*action:\s*'deny'\s*\}\)\s*\)/);
  assert.match(hudLayoutJs, /will-navigate/);

  // Runtime check on createHudWindowController navigation & popup denial
  const { EventEmitter } = require('node:events');
  const { createHudWindowController } = require(path.join(ROOT, 'electron', 'hud-layout.js'));
  const htmlFile = path.join(ROOT, 'electron', 'overlay.html');
  let openHandler = null;
  class NavMockWin extends EventEmitter {
    constructor() {
      super();
      this.webContents = new EventEmitter();
      this.webContents.setWindowOpenHandler = (fn) => { openHandler = fn; };
    }
    isDestroyed() { return false; }
    isVisible() { return false; }
    setOpacity() {}
    setIgnoreMouseEvents() {}
    setAlwaysOnTop() {}
    setVisibleOnAllWorkspaces() {}
    moveTop() {}
    loadFile() {}
    destroy() {}
    getBounds() { return { x: 0, y: 0, width: 200, height: 30 }; }
    setBounds() {}
  }
  const ctrl = createHudWindowController({
    hudKey: 'stats',
    channel: 'hud:payload',
    htmlPath: htmlFile,
    deps: {
      BrowserWindow: NavMockWin,
      ipcMain: { on() {}, removeListener() {} },
      screen: { on() {}, removeListener() {}, getPrimaryDisplay: () => ({ bounds: { x: 0, y: 0, width: 1920, height: 1080 }, workArea: { x: 0, y: 0, width: 1920, height: 1032 } }) },
      existsSync: () => true
    }
  });
  const win = ctrl.createOrShow();
  assert.equal(typeof openHandler, 'function');
  assert.deepEqual(openHandler({ url: 'https://evil.example' }), { action: 'deny' });

  let blockedExt = false;
  win.webContents.emit('will-navigate', { preventDefault: () => { blockedExt = true; } }, 'https://evil.example');
  assert.equal(blockedExt, true, 'HUD window must block external https navigation');

  let blockedOtherFile = false;
  win.webContents.emit('will-navigate', { preventDefault: () => { blockedOtherFile = true; } }, 'file:///C:/Windows/System32/notepad.exe');
  assert.equal(blockedOtherFile, true, 'HUD window must block navigation to arbitrary local files');

  let blockedSelf = false;
  const selfFileUrl = require('node:url').pathToFileURL(htmlFile).toString();
  win.webContents.emit('will-navigate', { preventDefault: () => { blockedSelf = true; } }, selfFileUrl);
  assert.equal(blockedSelf, false, 'HUD window must allow loading its own HTML surface');
  ctrl.destroy();

  // tools:showItemInFolder validator blocks non-strings, traversal, null bytes, and UNC SMB leaks
  assert.equal(typeof ipcValidator.CHANNEL_VALIDATORS['tools:showItemInFolder'], 'function');
  assert.match(mainJs, /ipcMain\.handle\(\s*'tools:showItemInFolder'\s*,\s*ipcValidator\.guard\(\s*'tools:showItemInFolder'/);
  let calls = 0;
  const wrapped = ipcValidator.guard('tools:showItemInFolder', async () => { calls++; return { success: true }; });
  assert.equal((await wrapped({}, 'C:\\Users\\Test\\Downloads\\sample.zip')).success, true);
  assert.equal(calls, 1);
  for (const bad of [[null], [123], ['\\\\evil-smb\\share\\loot.txt'], ['C:\\Temp\\..\\Windows\\win.ini'], ['C:\\bad\0path.txt']]) {
    const res = await wrapped({}, ...bad);
    assert.equal(res.success, false);
    assert.match(res.error, /^Invalid IPC arguments:/);
    assert.equal(calls, 1);
  }

  // CI workflow runs audit:all and audit:all checks src/ ESM JS files too
  const ciYml = readText('.github/workflows/ci.yml');
  assert.match(ciYml, /npm run audit:all/);
  const fullReport = auditSuite.runAllAudits(ROOT);
  assert.equal(fullReport.ok, true, `audit:all failed: ${fullReport.violations.join('; ')}`);
  assert.ok(fullReport.sections.jsSyntax.checkedCount >= 62, 'audit:all must syntax-check both CommonJS and src/ ESM JS/MJS files');
  assert.ok(fullReport.sections.ipcParity.guardedCount >= 31);
});

test('Stage 9 regression: Header settings popover, HudStyleGallery, and smoke-test agree on studio triggers', () => {
  const headerSrc = readText('src/components/Header.jsx');
  const hudGallerySrc = readText('src/components/gaming/HudStyleGallery.jsx');
  const smokeSrc = readText('scripts/smoke-test.js');
  assert.match(headerSrc, /id="app-settings-popover"[\s\S]*data-testid="open-theme-studio"/);
  assert.match(headerSrc, /id="app-settings-popover"[\s\S]*data-testid="open-hud-studio"/);
  assert.match(smokeSrc, /data-testid="open-theme-studio"/);
  assert.match(smokeSrc, /data-testid="open-hud-studio"/);
  assert.match(hudGallerySrc, /data-testid="stats-hud-settings-block"/);
  assert.match(hudGallerySrc, /data-testid="net-hud-settings-block"/);
  assert.match(smokeSrc, /data-testid="stats-hud-settings-block"/);
  assert.match(smokeSrc, /data-testid="net-hud-settings-block"/);
});
