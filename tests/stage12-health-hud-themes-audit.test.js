const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const { pathToFileURL } = require('node:url');

const ROOT = process.cwd();

const {
  computeSystemHealthScore,
  recordMaintenanceCompletion,
  loadMaintenanceState
} = require(path.join(ROOT, 'electron', 'engines', 'health-wizard.js'));

const {
  parseTasklistCsvNames,
  normalizeGameProfile
} = require(path.join(ROOT, 'electron', 'engines', 'game-profiles.js'));

test('Health Wizard: running safe maintenance steps increases score, clears deductions, and populates resolvedActions', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'sn-health-test-'));
  try {
    const baseInput = {
      drives: [{ root: 'C:\\', usedPercent: 52 }],
      startups: [],
      memUsagePercent: 48,
      restorePoints: [],
      dnsDohActive: true,
      maintenanceState: loadMaintenanceState(tmpDir)
    };

    const initial = computeSystemHealthScore(baseInput);
    assert.ok(initial.score < 100, `Expected initial score < 100, got ${initial.score}`);
    assert.ok(initial.pendingSafeCount >= 3, `Expected >= 3 pending safe steps, got ${initial.pendingSafeCount}`);
    assert.ok(initial.actions.some(a => a.actionKind === 'quick_clean'));
    assert.ok(initial.actions.some(a => a.actionKind === 'flush_dns'));
    assert.ok(initial.actions.some(a => a.actionKind === 'create_restore_point'));

    // Execute all 3 safe steps and persist state
    let state = recordMaintenanceCompletion('quick_clean', tmpDir, { note: 'Reclaimed 412 MB' });
    state = recordMaintenanceCompletion('flush_dns', tmpDir, { note: 'DNS cache flushed' });
    state = recordMaintenanceCompletion('create_restore_point', tmpDir, { note: 'Checkpoint created' });

    const after = computeSystemHealthScore({
      ...baseInput,
      maintenanceState: state
    });

    assert.ok(after.score > initial.score, `Expected score to increase (${initial.score} -> ${after.score})`);
    assert.equal(after.score, 100, `Expected score 100 after completing all safe steps, got ${after.score}`);
    assert.equal(after.pendingSafeCount, 0, 'Expected 0 pending safe actions after completion');
    assert.equal(after.deductions.length, 0, 'Expected all deductions cleared');
    assert.equal(after.resolvedActions.length, 3, 'Expected 3 resolvedActions entries');
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('Game Profiles: zero-PowerShell tasklist CSV parser & autoShowHud defaults work accurately', () => {
  const sampleCsv = [
    '"System Idle Process","0","Services","0","8 K"',
    '"cs2.exe","12480","Console","1","2,450,112 K"',
    '"Valorant-Win64-Shipping.exe","8840","Console","1","1,980,000 K"',
    '"chrome.exe","4120","Console","1","450,000 K"'
  ].join('\r\n');

  const names = parseTasklistCsvNames(sampleCsv);
  assert.ok(names instanceof Set);
  assert.ok(names.has('cs2'), 'Expected normalized process name "cs2"');
  assert.ok(names.has('valorant-win64-shipping'), 'Expected normalized process name "valorant-win64-shipping"');
  assert.ok(names.has('chrome'), 'Expected normalized process name "chrome"');
  assert.equal(names.has(''), false);

  const visibleProfile = normalizeGameProfile({
    id: 'test-cs2',
    name: 'Counter-Strike 2',
    processName: 'cs2.exe',
    hudCorner: 'top-left'
  });
  assert.equal(visibleProfile.autoShowHud, true, 'Visible HUD corner should default autoShowHud=true');

  const hiddenProfile = normalizeGameProfile({
    id: 'test-hidden',
    name: 'Stealth Game',
    processName: 'stealth.exe',
    hudCorner: 'hidden'
  });
  assert.equal(hiddenProfile.autoShowHud, false, 'Hidden HUD corner should default autoShowHud=false');

  // Verify game-profiles.js does NOT spawn PowerShell inside poll loop
  const gameProfilesSrc = fs.readFileSync(path.join(ROOT, 'electron', 'engines', 'game-profiles.js'), 'utf8');
  assert.ok(gameProfilesSrc.includes('tasklist.exe'), 'Watcher must use native tasklist.exe instead of PowerShell');
  assert.equal(/Add-Type/.test(gameProfilesSrc), false, 'Watcher must not JIT-compile Add-Type C# in poll loop');
});

test('Per-Game Auto-HUD IPC route turns HUD ON and bumps topmost when profile engages', () => {
  const routesSrc = fs.readFileSync(path.join(ROOT, 'electron', 'ipc-extended-routes.js'), 'utf8');
  assert.ok(routesSrc.includes('hardware.setOverlayActive?.(true)'), 'onApplyProfile must activate hardware overlay telemetry');
  assert.ok(routesSrc.includes('overlay.createOrShowOverlay'), 'onApplyProfile must call createOrShowOverlay');
  assert.ok(routesSrc.includes('overlay.bumpTopmostIfVisible'), 'onApplyProfile must re-assert topmost z-order');
});

test('Optimizer safety & OS impact tooltips are wired across every optimizer surface', () => {
  const tooltipPath = path.join(ROOT, 'src', 'components', 'optimizer', 'OptimizerInfoTooltip.jsx');
  assert.ok(fs.existsSync(tooltipPath), 'OptimizerInfoTooltip.jsx must exist');
  const tooltipSrc = fs.readFileSync(tooltipPath, 'utf8');
  assert.ok(tooltipSrc.includes('createPortal'), 'Tooltip must portal-render to avoid container clipping');
  assert.ok(tooltipSrc.includes('data-optimizer-tooltip="true"'), 'Tooltip must expose data-optimizer-tooltip attribute');

  const requiredConsumers = [
    'src/tabs/OptimisationTab.jsx',
    'src/tabs/WindowsDebloaterTab.jsx',
    'src/components/CircularRamInstrument.jsx',
    'src/components/optimizer/GamingUltraModePanel.jsx',
    'src/components/optimizer/GameProfilesPanel.jsx'
  ];
  for (const rel of requiredConsumers) {
    const src = fs.readFileSync(path.join(ROOT, rel), 'utf8');
    assert.ok(src.includes('OptimizerInfoTooltip'), `${rel} must render OptimizerInfoTooltip`);
  }
});

test('All 18 themes have dedicated collector world architecture rules in src/index.css', async () => {
  const { THEME_SIGNATURES } = await import(pathToFileURL(path.join(ROOT, 'src', 'themes', 'themeSignatures.mjs')).href);
  const themeIds = Object.keys(THEME_SIGNATURES);
  assert.equal(themeIds.length, 18, 'Expected exactly 18 theme signatures');
  const themeCssDir = path.join(ROOT, 'src', 'themes', 'css');
  const splitCss = fs.existsSync(themeCssDir)
    ? fs.readdirSync(themeCssDir)
      .filter((f) => f.endsWith('.css'))
      .map((f) => fs.readFileSync(path.join(themeCssDir, f), 'utf8'))
      .join('\n')
    : '';
  const css = `${fs.readFileSync(path.join(ROOT, 'src', 'index.css'), 'utf8')}\n${splitCss}`;
  assert.ok(css.includes('.sn-app-header'), 'src/index.css must define .sn-app-header');
  for (const id of themeIds) {
    const cardRule = `:root[data-theme="${id}"] .chrono-plate`;
    const headerRule = `:root[data-theme="${id}"] .sn-app-header`;
    assert.ok(css.includes(cardRule), `Missing card architecture rule for theme ${id}`);
    assert.ok(css.includes(headerRule), `Missing header architecture rule for theme ${id}`);
  }
});

test('Web Preview Shim: Health Wizard & Per-Game Auto-HUD behave identically to Electron', async () => {
  const prevWindow = globalThis.window;
  globalThis.window = globalThis.window || {};
  try {
    const { createWebElectronAPI } = await import(pathToFileURL(path.join(ROOT, 'src', 'utils', 'webElectronShim.mjs')).href);
    const api = createWebElectronAPI();

    // 1. Health Wizard lifecycle
    const planBefore = await api.getHealthWizardPlan();
    assert.equal(planBefore.score, 84);
    assert.equal(planBefore.pendingSafeCount, 3);
    assert.equal(planBefore.deductions.length, 3);

    await api.quickCleanCache();
    await api.flushDns();
    await api.createRestorePoint('Safe Test');

    const planAfter = await api.getHealthWizardPlan();
    assert.equal(planAfter.score, 100);
    assert.equal(planAfter.pendingSafeCount, 0);
    assert.equal(planAfter.deductions.length, 0);
    assert.equal(planAfter.resolvedActions.length, 3);

    // 2. Per-Game Auto-HUD engage & revert
    const profiles = await api.getGameProfiles();
    assert.ok(Array.isArray(profiles) && profiles.length > 0);
    const overlayEvents = [];
    api.onOverlayStateChanged((enabled) => overlayEvents.push(enabled));

    const res = await api.engageGameProfileNow(profiles[0].id);
    assert.equal(res.success, true);
    assert.equal(await api.getOverlayState(), true);
    assert.equal(overlayEvents[overlayEvents.length - 1], true);

    const dis = await api.disengageActiveGameProfile();
    assert.equal(dis.success, true);
    assert.equal(await api.getOverlayState(), false);
    assert.equal(overlayEvents[overlayEvents.length - 1], false);
  } finally {
    if (prevWindow === undefined) delete globalThis.window;
    else globalThis.window = prevWindow;
  }
});
