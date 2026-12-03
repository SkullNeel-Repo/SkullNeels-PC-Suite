const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '..');

const ipcValidator = require(path.join(ROOT, 'electron', 'ipc-validator.js'));
const uninstaller = require(path.join(ROOT, 'electron', 'engines', 'uninstaller.js'));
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

test('Stage 9: Header.jsx and App.jsx guard rapid HUD metric toggles against stale-closure overwrite', () => {
  const headerJsx = readText('src/components/Header.jsx');
  const appJsx = readText('src/App.jsx');

  assert.match(headerJsx, /statsMetricsRef\s*=\s*useRef\(/);
  assert.match(headerJsx, /netMetricsRef\s*=\s*useRef\(/);
  assert.match(headerJsx, /const nextStats\s*=\s*\{\s*\.\.\.statsMetricsRef\.current/);
  assert.match(headerJsx, /const nextNet\s*=\s*\{\s*\.\.\.netMetricsRef\.current/);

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
  assert.equal(fullReport.sections.cspAssets.presentIcons, 17);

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
});
