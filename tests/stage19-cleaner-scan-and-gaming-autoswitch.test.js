const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { pathToFileURL } = require('node:url');

const cleaner = require('../electron/engines/cleaner');
const optimizer = require('../electron/engines/optimizer');
const gameProfiles = require('../electron/engines/game-profiles');

function makeTempDir(prefix) {
  return fs.mkdtempSync(path.join(os.tmpdir(), prefix));
}

test('cleaner.analyzeTarget uses native async FS scan for special_windows_logs, special_prefetch, and special_panther_logs', async () => {
  const tmp = makeTempDir('sn-stage19-cleaner-');
  try {
    const logsDir = path.join(tmp, 'Logs');
    const prefetchDir = path.join(tmp, 'Prefetch');
    const pantherDir = path.join(tmp, 'Panther');
    fs.mkdirSync(path.join(logsDir, 'CBS'), { recursive: true });
    fs.mkdirSync(prefetchDir, { recursive: true });
    fs.mkdirSync(path.join(pantherDir, 'NewOs'), { recursive: true });

    fs.writeFileSync(path.join(logsDir, 'CBS', 'cbs.log'), 'a'.repeat(1200));
    fs.writeFileSync(path.join(logsDir, 'setup.log'), 'b'.repeat(800));

    fs.writeFileSync(path.join(prefetchDir, 'APP.pf'), 'p'.repeat(500));
    fs.writeFileSync(path.join(prefetchDir, 'IGNORE.txt'), 'x'.repeat(9999));

    fs.writeFileSync(path.join(pantherDir, 'setupact.log'), 'l'.repeat(600));
    fs.writeFileSync(path.join(pantherDir, 'NewOs', 'diag.etl'), 'e'.repeat(400));
    fs.writeFileSync(path.join(pantherDir, 'unattend.xml'), '<xml/>');

    const logsRes = await cleaner.analyzeTarget({
      id: 'windows_logs',
      name: 'Windows Log Files',
      type: 'special_windows_logs',
      path: logsDir
    });
    assert.equal(logsRes.count, 2);
    assert.equal(logsRes.size, 2000);
    assert.equal(logsRes.exists, true);

    const pfRes = await cleaner.analyzeTarget({
      id: 'prefetch',
      name: 'Windows Prefetch',
      type: 'special_prefetch',
      path: prefetchDir
    });
    assert.equal(pfRes.count, 1);
    assert.equal(pfRes.size, 500);
    assert.equal(pfRes.exists, true);

    const pantherRes = await cleaner.analyzeTarget({
      id: 'panther_logs',
      name: 'Windows Setup & Panther Logs',
      type: 'special_panther_logs',
      path: pantherDir
    });
    assert.equal(pantherRes.count, 2);
    assert.equal(pantherRes.size, 1000);
    assert.equal(pantherRes.exists, true);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test('cleaner.js deduplicates and caches DISM AnalyzeComponentStore and invalidates cache on cleanup', () => {
  const src = fs.readFileSync(path.join(__dirname, '..', 'electron', 'engines', 'cleaner.js'), 'utf8');
  assert.match(src, /let dismAnalyzeInFlight = null;/);
  assert.match(src, /let dismAnalyzeCached = \{ value: null, at: 0 \};/);
  assert.match(src, /dismAnalyzeCached = \{ value: null, at: 0 \};[\s\S]{0,120}special_dism|special_dism[\s\S]{0,400}dismAnalyzeCached = \{ value: null, at: 0 \};/);
});

test('analyzeTargetsConcurrently streams onTargetDone incrementally, honors isStale, and enforces timeoutMs', async () => {
  const helperSrc = fs.readFileSync(path.join(__dirname, '..', 'src', 'utils', 'actionHelpers.js'), 'utf8');
  const modUrl = `data:text/javascript;base64,${Buffer.from(helperSrc, 'utf8').toString('base64')}`;
  const { analyzeTargetsConcurrently } = await import(modUrl);

  const prevWindow = global.window;
  try {
    const streamed = [];
    const errors = [];
    global.window = {
      electronAPI: {
        analyzeTarget: (target) => new Promise((resolve) => {
          if (target.id === 'fast') {
            setTimeout(() => resolve({ id: 'fast', size: 1024, count: 2 }), 10);
          } else if (target.id === 'slow_hang') {
            setTimeout(() => resolve({ id: 'slow_hang', size: 2048, count: 1 }), 400);
          } else {
            setTimeout(() => resolve({ id: target.id, size: 512, count: 1 }), 25);
          }
        })
      }
    };

    const targets = [
      { id: 'fast', name: 'Fast Target', type: 'folder' },
      { id: 'slow_hang', name: 'Hanging Target', type: 'folder' },
      { id: 'third', name: 'Third Target', type: 'folder' }
    ];
    const results = await analyzeTargetsConcurrently({
      targets,
      selectedIds: new Set(['fast', 'slow_hang', 'third']),
      concurrency: 3,
      timeoutMs: 80,
      onTargetDone: (target, res, meta) => {
        streamed.push({ id: target.id, hasRes: Boolean(res), completed: meta.completed, total: meta.total });
      },
      onTargetError: (target, err) => {
        errors.push({ id: target.id, message: err.message });
      }
    });

    assert.equal(results.fast.size, 1024);
    assert.equal(results.third.size, 512);
    assert.equal(results.slow_hang, undefined);
    assert.equal(errors.length, 1);
    assert.equal(errors[0].id, 'slow_hang');
    assert.match(errors[0].message, /timed out/i);
    assert.equal(streamed.length, 3);
    assert.equal(streamed[0].id, 'fast');
    assert.equal(streamed[0].completed, 1);
    assert.equal(streamed[2].completed, 3);

    // isStale stops subsequent workers
    const staleStreamed = [];
    let stale = false;
    await analyzeTargetsConcurrently({
      targets: [
        { id: 't1', name: 'T1', type: 'folder' },
        { id: 't2', name: 'T2', type: 'folder' }
      ],
      selectedIds: new Set(['t1', 't2']),
      concurrency: 1,
      isStale: () => stale,
      onTargetDone: (target) => {
        staleStreamed.push(target.id);
        stale = true;
      }
    });
    assert.deepEqual(staleStreamed, ['t1']);
  } finally {
    if (prevWindow === undefined) delete global.window;
    else global.window = prevWindow;
  }
});

test('gameProfiles.normalizeGameProfile handles gamingUltraMode explicitly and for legacy profiles', () => {
  const explicitTrue = gameProfiles.normalizeGameProfile({
    id: 'p1',
    name: 'Test 1',
    processName: 'cs2.exe',
    powerPlan: 'balanced',
    gamingUltraMode: true
  });
  assert.equal(explicitTrue.gamingUltraMode, true);
  assert.equal(explicitTrue.powerPlan, 'balanced');

  const explicitFalse = gameProfiles.normalizeGameProfile({
    id: 'p2',
    name: 'Test 2',
    processName: 'cyberpunk2077.exe',
    powerPlan: 'ultimate_performance',
    gamingUltraMode: false
  });
  assert.equal(explicitFalse.gamingUltraMode, false);
  assert.equal(explicitFalse.powerPlan, 'ultimate_performance');

  const legacyUltra = gameProfiles.normalizeGameProfile({
    id: 'p3',
    name: 'Legacy Ultra',
    processName: 'valorant-win64-shipping.exe',
    powerPlan: 'ultimate_performance'
  });
  assert.equal(legacyUltra.gamingUltraMode, true);
  assert.equal(legacyUltra.priorityMode, 'high_foreground');

  const legacyBalanced = gameProfiles.normalizeGameProfile({
    id: 'p4',
    name: 'Legacy Balanced',
    processName: 'eldenring.exe',
    powerPlan: 'balanced'
  });
  assert.equal(legacyBalanced.gamingUltraMode, false);
});

test('createGameProfileWatcher emits transitionState, exposes gamingUltraMode, and returns status from notifyProfilesChanged', async () => {
  const tmp = makeTempDir('sn-stage19-watcher-');
  try {
    const profile = {
      id: 'gp-ultra',
      name: 'Valorant',
      processName: 'VALORANT-Win64-Shipping.exe',
      enabled: true,
      powerPlan: 'ultimate_performance',
      priorityMode: 'high_foreground',
      gamingUltraMode: true,
      hudCorner: 'top-left'
    };
    gameProfiles.saveGameProfiles([profile], tmp);

    const transitions = [];
    let applied = 0;
    let reverted = 0;
    const watcher = gameProfiles.createGameProfileWatcher({
      userDataPath: tmp,
      enableBackgroundPolling: false,
      onApplyProfile: async () => {
        applied += 1;
        await new Promise((r) => setTimeout(r, 15));
        return { applied: ['Gaming Ultra Mode: ON'], baseline: { gamingUltraActive: false, ultraRestoreValues: { prevSchemeGuid: 'abc' } } };
      },
      onRevertProfile: async (_p, baseline) => {
        reverted += 1;
        assert.equal(baseline.gamingUltraActive, false);
        assert.equal(baseline.ultraRestoreValues.prevSchemeGuid, 'abc');
        await new Promise((r) => setTimeout(r, 15));
      },
      onStateChange: (status) => {
        transitions.push({
          transitionState: status.transitionState,
          activeId: status.activeProfile?.id || null,
          ultra: status.activeProfile?.gamingUltraMode ?? null
        });
      }
    });

    const notifiedStatus = watcher.notifyProfilesChanged([profile]);
    assert.equal(notifiedStatus.enabledProfilesCount, 1);
    assert.equal(notifiedStatus.transitionState, 'idle');

    const engageRes = await watcher.engageProfileManually('gp-ultra');
    assert.equal(engageRes.success, true);
    assert.equal(engageRes.status.activeProfile.gamingUltraMode, true);
    assert.equal(engageRes.status.transitionState, 'idle');
    assert.equal(applied, 1);

    const disengageRes = await watcher.disengageActiveProfile('manual-end');
    assert.equal(disengageRes.success, true);
    assert.equal(disengageRes.reverted, true);
    assert.equal(reverted, 1);
    assert.equal(disengageRes.status.activeProfile, null);
    assert.equal(disengageRes.status.transitionState, 'idle');

    assert.ok(transitions.some((t) => t.transitionState === 'engaging'));
    assert.ok(transitions.some((t) => t.transitionState === 'idle' && t.activeId === 'gp-ultra' && t.ultra === true));
    assert.ok(transitions.some((t) => t.transitionState === 'reverting'));
    assert.ok(transitions.some((t) => t.transitionState === 'idle' && t.activeId === null));
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test('optimizer.setGamingUltraMode returns beforeState and accepts restoreValues', async () => {
  const capturedScripts = [];
  const resOn = await optimizer.setGamingUltraMode(true, {
    skipLedger: true,
    getStatusFn: async () => ({
      active: true,
      powerScheme: 'Ultimate Performance',
      powerSchemeGuid: '99999999-1111-2222-3333-444444444444',
      checks: [{ id: 'power', ok: true }],
      verifiedCount: 1,
      totalChecks: 1
    }),
    runPowerShellFn: async (script) => {
      capturedScripts.push(script);
      return {
        stdout: JSON.stringify({
          Status: 'ACTIVATED',
          Errors: '',
          Notes: '',
          BeforeState: {
            active: false,
            powerSchemeGuid: '381b4222-f694-41f0-9685-ff5bb260df2e',
            acMinCpu: 5,
            prioritySeparation: 2,
            wsearchRunning: true,
            networkThrottlingIndex: 10,
            systemResponsiveness: 20,
            gameDvrEnabled: 1
          }
        }),
        stderr: ''
      };
    }
  });
  assert.equal(resOn.success, true);
  assert.equal(resOn.beforeState.powerSchemeGuid, '381b4222-f694-41f0-9685-ff5bb260df2e');
  assert.equal(resOn.beforeState.acMinCpu, 5);

  const resOff = await optimizer.setGamingUltraMode(false, {
    skipLedger: true,
    restoreValues: resOn.beforeState,
    getStatusFn: async () => ({
      active: false,
      powerScheme: 'Balanced',
      powerSchemeGuid: '381b4222-f694-41f0-9685-ff5bb260df2e',
      checks: [{ id: 'power', ok: true }],
      verifiedCount: 1,
      totalChecks: 1
    }),
    runPowerShellFn: async (script) => {
      capturedScripts.push(script);
      return {
        stdout: JSON.stringify({
          Status: 'RESTORED',
          Errors: '',
          Notes: '',
          BeforeState: { active: true, powerSchemeGuid: '99999999-1111-2222-3333-444444444444' }
        }),
        stderr: ''
      };
    }
  });
  assert.equal(resOff.success, true);
  assert.equal(resOff.active, false);
  assert.match(capturedScripts[1], /381b4222-f694-41f0-9685-ff5bb260df2e/);
  assert.match(capturedScripts[1], /\$prevAcMin = 5/);
});

test('webElectronShim toggles Gaming Ultra Mode on engage and restores original state on disengage', async () => {
  const shimUrl = pathToFileURL(path.join(__dirname, '..', 'src', 'utils', 'webElectronShim.mjs')).href;
  const { installWebElectronShim } = await import(shimUrl);

  const prevWindow = global.window;
  try {
    global.window = {
      location: { search: '', hostname: 'localhost', pathname: '/' },
      addEventListener: () => {},
      removeEventListener: () => {},
      localStorage: {
        _d: new Map(),
        getItem(k) { return this._d.has(k) ? this._d.get(k) : null; },
        setItem(k, v) { this._d.set(k, String(v)); },
        removeItem(k) { this._d.delete(k); }
      }
    };
    installWebElectronShim();

    const api = global.window.electronAPI;
    // Ensure Gaming Ultra starts OFF
    await api.setGamingUltraMode(false);
    assert.equal((await api.getGamingUltraModeStatus()).active, false);

    // Save a profile with explicit gamingUltraMode: true even when powerPlan is balanced
    const saveRes = await api.saveGameProfiles([
      { id: 'test-ultra-on', name: 'Test Ultra', processName: 'testgame.exe', enabled: true, powerPlan: 'balanced', priorityMode: 'high_foreground', gamingUltraMode: true, hudCorner: 'top-left' }
    ]);
    assert.equal(saveRes.success, true);
    assert.ok(saveRes.status);

    const eng1 = await api.engageGameProfileNow('test-ultra-on');
    assert.equal(eng1.success, true);
    assert.equal(eng1.status.activeProfile.gamingUltraMode, true);
    assert.equal((await api.getGamingUltraModeStatus()).active, true);

    // Disengage reverts Ultra back to OFF because it was OFF before
    const dis1 = await api.disengageActiveGameProfile();
    assert.equal(dis1.success, true);
    assert.equal((await api.getGamingUltraModeStatus()).active, false);

    // Verify cleaner analyzeTarget shim exposes size, count, exists, sizeFormatted
    const sysTargets = await api.getTargets('system');
    assert.ok(sysTargets.length > 0);
    const analyzeRes = await api.analyzeTarget(sysTargets[0]);
    assert.equal(typeof analyzeRes.size, 'number');
    assert.equal(typeof analyzeRes.count, 'number');
    assert.equal(typeof analyzeRes.exists, 'boolean');
    assert.equal(typeof analyzeRes.sizeFormatted, 'string');
    assert.ok(analyzeRes.sizeFormatted.length > 0);

    // If Ultra was ALREADY ON before engaging, disengage preserves Ultra ON
    await api.setGamingUltraMode(true);
    assert.equal((await api.getGamingUltraModeStatus()).active, true);
    await api.engageGameProfileNow('test-ultra-on');
    await api.disengageActiveGameProfile();
    assert.equal((await api.getGamingUltraModeStatus()).active, true);
  } finally {
    if (prevWindow === undefined) delete global.window;
    else global.window = prevWindow;
  }
});

test('SystemCleanTab, ipc-extended-routes, main.js, and ThemeKineticCanvas preserve required contracts', () => {
  const sysClean = fs.readFileSync(path.join(__dirname, '..', 'src', 'tabs', 'SystemCleanTab.jsx'), 'utf8');
  assert.match(sysClean, /isScanningRef/);
  assert.match(sysClean, /scanSeqRef/);
  assert.match(sysClean, /onTargetDone:/);
  assert.match(sysClean, /SCANNING \$\{scanProgress\.completed\}\/\$\{scanProgress\.total\}\.\.\./);

  const ipcRoutes = fs.readFileSync(path.join(__dirname, '..', 'electron', 'ipc-extended-routes.js'), 'utf8');
  assert.match(ipcRoutes, /detectInstalledGamesAsync/);
  assert.match(ipcRoutes, /ultraRestoreValues/);
  assert.match(ipcRoutes, /restoreValues: baseline\.ultraRestoreValues/);

  const mainJs = fs.readFileSync(path.join(__dirname, '..', 'electron', 'main.js'), 'utf8');
  assert.match(mainJs, /quitRevertStarted/);
  assert.match(mainJs, /revertActiveSession\??\.\('app-quit'\)|revertActiveSession\('app-quit'\)/);

  const canvasJsx = fs.readFileSync(path.join(__dirname, '..', 'src', 'components', 'ThemeKineticCanvas.jsx'), 'utf8');
  assert.doesNotMatch(canvasJsx, /shadowBlur\s*=\s*10/);
});
