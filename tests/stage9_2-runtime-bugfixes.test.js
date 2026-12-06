const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const trayModule = require('../electron/tray');
const ipcValidator = require('../electron/ipc-validator');
const hudLayout = require('../electron/hud-layout');
const cleaner = require('../electron/engines/cleaner');
const wingetUpdater = require('../electron/engines/winget-updater');

test('Bug 1: legacy tray_settings.json deep-merges HUD metric defaults and keeps HUDs enabled', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'sn-stage92-tray-'));
  const settingsFile = path.join(tmpDir, 'tray_settings.json');
  try {
    // Simulate v1.2.0 legacy settings without statsHudMetrics / netHudMetrics
    fs.writeFileSync(settingsFile, JSON.stringify({
      closeToTray: true,
      showStatsOverlay: true,
      showTraySpeedWidget: true,
      hudOpacity: 0.9,
      hudFontSize: 'large'
    }), 'utf8');

    const loaded = trayModule.loadSettings(true, { settingsPath: settingsFile });
    assert.equal(loaded.showStatsOverlay, true);
    assert.equal(loaded.showTraySpeedWidget, true);
    assert.equal(hudLayout.hasAnyHudMetricEnabled(loaded.statsHudMetrics), true);
    assert.equal(hudLayout.hasAnyHudMetricEnabled(loaded.netHudMetrics), true);
    assert.equal(loaded.statsHudMetrics.fps, true);
    assert.equal(loaded.statsHudMetrics.cpuUsage, true);
    assert.equal(loaded.netHudMetrics.download, true);

    // Partial/empty metric maps also fall back cleanly
    fs.writeFileSync(settingsFile, JSON.stringify({
      showStatsOverlay: true,
      statsHudMetrics: {},
      netHudMetrics: null
    }), 'utf8');
    const loadedEmpty = trayModule.loadSettings(true, { settingsPath: settingsFile });
    assert.equal(hudLayout.hasAnyHudMetricEnabled(loadedEmpty.statsHudMetrics), true);
    assert.equal(hudLayout.hasAnyHudMetricEnabled(loadedEmpty.netHudMetrics), true);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('Bug 1: IPC validator accepts overlay:toggle & tray:updateSettings and dual-HUD layout never overlaps', () => {
  assert.equal(ipcValidator.validateChannelArgs('overlay:toggle', [true]).valid, true);
  assert.equal(ipcValidator.validateChannelArgs('overlay:toggle', [undefined]).valid, true);
  assert.equal(ipcValidator.validateChannelArgs('overlay:toggle', ['invalid']).valid, false);

  const validTray = ipcValidator.validateChannelArgs('tray:updateSettings', [{
    showStatsOverlay: true,
    showTraySpeedWidget: true,
    statsHudCorner: 'top-right',
    netHudCorner: 'bottom-left',
    statsHudMetrics: { fps: true, cpuUsage: true },
    netHudMetrics: { download: true, upload: true },
    hudOpacity: 0.85,
    hudFontSize: 'xlarge',
    hudToggleHotkey: 'Alt+Shift+O'
  }]);
  assert.equal(validTray.valid, true, validTray.error);

  // NaN / invalid bounds guard
  const nanPos = hudLayout.computeHudPosition('top-right', NaN, -5);
  assert.equal(Number.isFinite(nanPos.x) && Number.isFinite(nanPos.y), true);
  assert.equal(nanPos.width >= 80 && nanPos.height >= 24, true);

  // All 4 corners x 3 font sizes zero-overlap check
  const corners = ['top-left', 'top-right', 'bottom-left', 'bottom-right'];
  const fontHeights = [26, 31, 38];
  const display = {
    bounds: { x: 0, y: 0, width: 1920, height: 1080 },
    workArea: { x: 0, y: 0, width: 1920, height: 1032 }
  };
  for (const corner of corners) {
    for (const h of fontHeights) {
      const layout = hudLayout.computeDualHudLayout({
        stats: { visible: true, corner, width: 320, height: h },
        net: { visible: true, corner, width: 240, height: h },
        display
      });
      assert.equal(layout.stacked, true);
      const s = layout.stats;
      const n = layout.net;
      assert.equal(s.x >= 0 && s.y >= 0 && n.x >= 0 && n.y >= 0, true);
      const verticalOverlap = !(s.y + s.height <= n.y || n.y + n.height <= s.y);
      assert.equal(verticalOverlap, false, `Overlap at ${corner} height=${h}`);
    }
  }
});

test('Bug 2: DISM timeout >= 300000ms, error parser extracts Error 740/CBS/stdout, and WU lock ignores idle services', async () => {
  assert.equal(cleaner.DEFAULT_DISM_TIMEOUT_MS >= 300000, true);

  // Error 740 in stdout
  const err740 = await cleaner.analyzeDismComponentStore({
    isAdmin: true,
    execFileFn: (_cmd, _args, opts, cb) => {
      assert.equal(opts.timeout >= 300000, true);
      cb(
        new Error('Command failed: dism.exe /online /Cleanup-Image /AnalyzeComponentStore'),
        'Deployment Image Servicing and Management tool\nError: 740\nElevated permissions are required to run DISM.\n',
        ''
      );
    }
  });
  assert.equal(err740.success, false);
  assert.equal(err740.requiresAdmin, true);
  assert.match(err740.error, /740|Administrator/i);
  assert.doesNotMatch(err740.error, /Command failed:\s*dism\.exe/i);

  // CBS / TrustedInstaller lock
  const errCbs = cleaner.parseDismError(
    new Error('Command failed: dism.exe'),
    'Error: 0x800f081f\nThe servicing stack is busy with TrustedInstaller.',
    ''
  );
  assert.match(errCbs.message, /CBS|TrustedInstaller|busy/i);
  assert.doesNotMatch(errCbs.message, /Command failed:\s*dism\.exe/i);

  // Timeout
  const killedErr = new Error('Command failed: dism.exe');
  killedErr.killed = true;
  const errTimeout = cleaner.parseDismError(killedErr, '', 'timed out');
  assert.match(errTimeout.message, /timed out|5 minutes/i);

  // Windows Update lock ignores idle UsoSvc/wuauserv when ActiveProcesses is empty
  const idleWu = await cleaner.checkWindowsUpdateLock({
    runPowerShellFn: async (script) => {
      assert.match(script, /TiWorker/);
      assert.doesNotMatch(script, /Get-Service\s+-Name\s+@\('wuauserv'/);
      return {
        code: 0,
        stdout: JSON.stringify({ ActiveServices: [], ActiveProcesses: [], RebootPending: false }),
        stderr: ''
      };
    }
  });
  assert.equal(idleWu.locked, false);

  const activeTi = await cleaner.checkWindowsUpdateLock({
    runPowerShellFn: async () => ({
      code: 0,
      stdout: JSON.stringify({ ActiveServices: [], ActiveProcesses: ['TiWorker'], RebootPending: false }),
      stderr: ''
    })
  });
  assert.equal(activeTi.locked, true);
});

test('Bug 3: Winget classifies ViGEmBus as drivers_hardware, decodes HRESULTs, and avoids isRunning false-matches', async () => {
  const vigem = wingetUpdater.classifyWingetPackage({
    id: 'ViGEm.ViGEmBus',
    name: 'ViGEm Bus Driver',
    version: '1.21.442.0',
    available: '1.22.0.0'
  });
  assert.equal(vigem.category, 'drivers_hardware');
  assert.equal(vigem.tier, 'caution');
  assert.equal(vigem.defaultSelected, false);
  assert.equal(vigem.interactiveRecommended, true);
  assert.equal(vigem.recommendedMode, 'interactive');

  // Official Microsoft HRESULT & MSI/Win32 return codes
  const cases = [
    [-1978335207, /Administrator privileges required/i, true, false],
    [-1978335216, /No applicable installer found/i, false, false],
    [-1978335189, /No applicable update found/i, false, false],
    [-1978334967, /reboot required/i, false, true],
    [-1978334963, /Another version is already installed/i, false, false],
    [1603, /locked|close the app|another install/i, false, false],
    [3010, /reboot required/i, false, true]
  ];
  for (const [code, pattern, reqAdmin, treatOk] of cases) {
    const decoded = wingetUpdater.decodeWingetError(code, '', '', new Error(`Command failed: winget.exe (${code})`));
    assert.match(decoded.message, pattern, `Failed for code ${code}`);
    assert.equal(decoded.requiresAdmin, reqAdmin, `requiresAdmin mismatch for ${code}`);
    assert.equal(decoded.treatAsSuccess, treatOk, `treatAsSuccess mismatch for ${code}`);
    assert.doesNotMatch(decoded.message, /Command failed:\s*winget\.exe/i);
  }

  // Verify updateWingetPackage passes --source and --disable-interactivity on silent runs
  let capturedArgs = null;
  const updRes = await wingetUpdater.updateWingetPackage(
    '7zip.7zip',
    {
      name: '7-Zip',
      source: 'winget',
      interactive: false,
      freeDiskBytes: 50 * 1024 ** 3,
      lookupUnknownError: false,
      execFileFn: (_cmd, args, _opts, cb) => {
        capturedArgs = args;
        const err = new Error('Command failed: winget.exe');
        err.code = -1978335207;
        cb(err, '', '');
      }
    }
  );
  assert.equal(updRes.success, false);
  assert.equal(updRes.requiresAdmin, true);
  assert.equal(updRes.hexCode, '0x8A150019');
  assert.equal(capturedArgs.includes('--source'), true);
  assert.equal(capturedArgs.includes('winget'), true);
  assert.equal(capturedArgs.includes('--disable-interactivity'), true);

  // isRunning must not false-match generic substring words
  const runningProcs = new Set(['svchost', 'explorer', 'bus', 'driver', 'code']);
  assert.equal(wingetUpdater.isPackageRunning({ id: 'ViGEm.ViGEmBus', name: 'ViGEm Bus Driver' }, runningProcs), false);
  assert.equal(wingetUpdater.isPackageRunning({ id: 'Microsoft.VisualStudioCode', name: 'Microsoft Visual Studio Code' }, runningProcs), true);
});
