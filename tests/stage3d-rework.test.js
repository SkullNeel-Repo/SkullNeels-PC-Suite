const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const esbuild = require('esbuild');

const ROOT = path.resolve(__dirname, '..');

function loadEsmJsModule(relPath) {
  const absPath = path.join(ROOT, relPath);
  const res = esbuild.buildSync({
    entryPoints: [absPath],
    bundle: true,
    platform: 'node',
    format: 'cjs',
    external: ['three', 'three/*'],
    write: false
  });
  const code = res.outputFiles[0].text;
  const mod = { exports: {} };
  const fn = vm.runInThisContext(`(function(exports, require, module, __filename, __dirname) {\n${code}\n})`, {
    filename: absPath
  });
  fn(mod.exports, require, mod, absPath, path.dirname(absPath));
  return mod.exports;
}

test('Stage 3D Environment: backdrop palette and particle orbits are valid across all 18 themes', async () => {
  const { THEME_3D_PROFILES } = await import('../src/themes/theme3dProfiles.mjs');
  const {
    computeStageBackdropStyle,
    computeParticleOrbitPoint,
    buildStudioStageEnvironment
  } = await import('../src/utils/stage3d/stageEnvironment.mjs');
  const { createThemeStageMaterials } = await import('../src/utils/stage3d/materials.mjs');

  const themeIds = Object.keys(THEME_3D_PROFILES);
  assert.equal(themeIds.length, 18, 'Expected all 18 theme 3D profiles');

  for (const themeId of themeIds) {
    const profile = THEME_3D_PROFILES[themeId];
    const activeStyle = computeStageBackdropStyle(profile, false);
    const settledStyle = computeStageBackdropStyle(profile, true);

    assert.match(activeStyle.background, /radial-gradient/i, `${themeId} active backdrop must use studio gradient`);
    assert.match(settledStyle.background, /radial-gradient/i, `${themeId} settled backdrop must use studio gradient`);
    assert.ok(!/^#000000$/i.test(activeStyle.background), `${themeId} must not render pitch-black void`);
    assert.ok(activeStyle.borderColor.length > 0);
  }

  for (let i = 0; i < 40; i++) {
    const activePt = computeParticleOrbitPoint(i, 40, 1.8, 0.5, 0, false);
    const settledPt = computeParticleOrbitPoint(i, 40, 3.2, 1.0, 0.85, true);
    for (const pt of [activePt, settledPt]) {
      assert.ok(Number.isFinite(pt.x) && Number.isFinite(pt.y) && Number.isFinite(pt.z));
      assert.ok(Number.isFinite(pt.scale) && pt.scale > 0);
      assert.ok(Number.isFinite(pt.spin));
    }
  }

  const mat = createThemeStageMaterials('obsidian-orange', null);
  const env = buildStudioStageEnvironment(mat, { isSoftwareGl: false });
  assert.ok(env.root && env.root.children.length >= 4, 'Studio environment should include pedestal, shadow, ticks, and motes');
  env.update(1.25, { progress01: 0.65, isSettling: false, settle01: 0 });
  env.update(2.4, { progress01: 1.0, isSettling: true, settle01: 0.75 });
  env.dispose();
  mat.dispose();
});

test('Stage 3D Action Rigs: all 30 rigs build cleanly, update with finite transforms, and eliminate cartoon scissors/broom', async () => {
  const { createThemeStageMaterials } = await import('../src/utils/stage3d/materials.mjs');
  const { buildActionRig } = await import('../src/utils/stage3d/actionRigs.mjs');

  const ALL_30_IDS = [
    'clean', 'ram_trim', 'game_boost', 'dns_apply', 'net_reset',
    'speedtest', 'storage_scan', 'uninstaller', 'startup', 'services',
    'registry', 'debloat', 'checkpoint', 'scheduler', 'wifi_audit',
    'hosts_block', 'empty_dirs', 'disk_health', 'battery_check', 'browser_ext',
    'socket_guard', 'crash_doctor', 'power_wake', 'driver_audit', 'profile_sync',
    'gaming_hud', 'privacy_sweep', 'system_repair', 'diag_export', 'suite_update'
  ];

  const mat = createThemeStageMaterials('obsidian-orange', null);

  for (const id of ALL_30_IDS) {
    const rig = buildActionRig(id, mat);
    assert.ok(rig && rig.root, `Rig ${id} must return root Group`);
    assert.equal(typeof rig.update, 'function', `Rig ${id} must expose update()`);
    assert.ok(rig.root.children.length > 0, `Rig ${id} must contain geometry`);

    // Simulate active & settling frames
    rig.update(0.75, { progress01: 0.45, isSettling: false, settle01: 0, liveValue: 640 });
    rig.update(2.1, { progress01: 1.0, isSettling: true, settle01: 0.9, liveValue: 920 });

    rig.root.traverse((obj) => {
      assert.ok(Number.isFinite(obj.position.x) && Number.isFinite(obj.position.y) && Number.isFinite(obj.position.z), `${id} non-finite position`);
      assert.ok(Number.isFinite(obj.rotation.x) && Number.isFinite(obj.rotation.y) && Number.isFinite(obj.rotation.z), `${id} non-finite rotation`);
      assert.ok(Number.isFinite(obj.scale.x) && Number.isFinite(obj.scale.y) && Number.isFinite(obj.scale.z), `${id} non-finite scale`);
    });
  }

  // Ensure ActionStageCommon does not leak raw renderer telemetry pills
  const commonSrc = fs.readFileSync(path.join(ROOT, 'src/components/ActionStageCommon.jsx'), 'utf8');
  assert.ok(!/WEBGL2\s*·\s*AGX/i.test(commonSrc), 'ActionStageCommon must not display raw WEBGL2 · AGX telemetry pill');

  // Ensure ram_trim and clean no longer build cartoon scissors or broom handles
  const rigsSrc = fs.readFileSync(path.join(ROOT, 'src/utils/stage3d/actionRigs.mjs'), 'utf8');
  assert.ok(!/scissor/i.test(rigsSrc), 'actionRigs.mjs must not contain cartoon scissors');
  assert.ok(!/bristle/i.test(rigsSrc), 'actionRigs.mjs must not contain cartoon broom bristles');

  mat.dispose();
});

test('3D Studio Icons: all 42 two-layer AVIF pairs exist and Icon3D renders 3D assets at compact sizes too', () => {
  const iconsDir = path.join(ROOT, 'src/assets/icons-3d');
  const NEW_12_IDS = [
    'cpu_chip', 'gpu_card', 'motherboard', 'chassis_power',
    'health_score', 'rig_studio_3d', 'smart_drive', 'triage_scorer',
    'semantic_match', 'extensions', 'crash_doctor', 'settings'
  ];

  const avifFiles = fs.readdirSync(iconsDir).filter((f) => f.endsWith('.avif'));
  assert.ok(avifFiles.length >= 84, `Expected >= 84 AVIF files (42 two-layer 3D icons), found ${avifFiles.length}`);

  for (const id of NEW_12_IDS) {
    for (const layer of ['chassis', 'core']) {
      const fp = path.join(iconsDir, `${id}-${layer}.avif`);
      assert.ok(fs.existsSync(fp), `Missing baked 3D icon layer: ${id}-${layer}.avif`);
      const buf = fs.readFileSync(fp);
      assert.ok(buf.length > 400, `${id}-${layer}.avif is unexpectedly tiny (${buf.length} bytes)`);
      assert.ok(buf.subarray(4, 12).toString('ascii').includes('ftyp'), `${id}-${layer}.avif missing ISO BMFF ftyp box`);
    }
  }

  const icon3dSrc = fs.readFileSync(path.join(ROOT, 'src/components/Icon3D.jsx'), 'utf8');
  assert.ok(!/const isCompactIcon = numericSize <= 22/.test(icon3dSrc), 'Icon3D must not downgrade compact icons <= 22px to flat 2D ForgedIcon');
  assert.ok(icon3dSrc.includes('cpu_chip:'), 'Icon3D must register newly baked cpu_chip 3D icon');
  assert.ok(icon3dSrc.includes('rig_studio_3d:'), 'Icon3D must register newly baked rig_studio_3d 3D icon');
});

test('Recycle Bin & Path Diagnostics: normalizes Windows paths, supports long-path prefixing, and diagnoses parse-path failures cleanly', () => {
  const { normalizeWinDeletePath, toFsLongPath } = require('../electron/engines/tools');
  const { resolveActionDiagnostics } = loadEsmJsModule('src/utils/actionDiagnostics.js');

  assert.equal(normalizeWinDeletePath('  "C:/Users/SampleUser/Downloads/test/workbox-afac4cd2.js"  '), 'C:\\Users\\SampleUser\\Downloads\\test\\workbox-afac4cd2.js');
  assert.equal(normalizeWinDeletePath('\\\\?\\C:\\Users\\SampleUser\\Downloads\\file.js'), 'C:\\Users\\SampleUser\\Downloads\\file.js');

  const longWinPath = 'C:\\Users\\SampleUser\\Downloads\\' + 'a'.repeat(250) + '\\workbox-afac4cd2.js';
  assert.equal(typeof toFsLongPath(longWinPath), 'string');

  const diag = resolveActionDiagnostics({
    category: 'storage',
    name: 'Move to Recycle Bin',
    success: false,
    error: 'Failed to parse path'
  });
  assert.equal(diag.actionStatus, 'FAILED');
  assert.match(diag.solution, /259 characters|Permanent Delete|shorten/i, 'Should provide accurate Recycle Bin long-path guidance');
  assert.ok(!/external service dependency/i.test(diag.solution), 'Must not show generic external service dependency message for path parse errors');

  const missingDiag = resolveActionDiagnostics({
    category: 'storage',
    name: 'Move to Recycle Bin',
    success: false,
    error: 'ENOENT: cannot find the file specified'
  });
  assert.match(missingDiag.solution, /already removed|re-scan|refresh/i);
});

test('Bounded LRU Tab Data Cache: enforces 48-entry cap, TTL expiration, and prefix invalidation', async () => {
  const {
    setTabCache,
    getTabCache,
    invalidateTabCache,
    clearTabCache,
    getTabCacheStats
  } = loadEsmJsModule('src/utils/tabDataCache.js');

  clearTabCache();
  for (let i = 0; i < 60; i++) {
    setTabCache(`tab:${i}`, { index: i });
  }

  const stats = getTabCacheStats();
  assert.equal(stats.size, 48, 'Tab cache must evict oldest entries beyond 48');
  assert.equal(getTabCache('tab:0'), undefined, 'Oldest entry tab:0 should be evicted');
  assert.deepEqual(getTabCache('tab:59'), { index: 59 });

  // Prefix invalidation
  setTabCache('storage:large', [1, 2]);
  setTabCache('storage:dupes', [3, 4]);
  invalidateTabCache('storage:');
  assert.equal(getTabCache('storage:large'), undefined);
  assert.equal(getTabCache('storage:dupes'), undefined);

  // TTL check
  setTabCache('ephemeral', { ok: true });
  await new Promise((r) => setTimeout(r, 12));
  assert.equal(getTabCache('ephemeral', 5), undefined, 'Expired entry must return undefined');
  clearTabCache();
});

test('3D Rig Studio Removal: studio files deleted and zero active references remain in UI', () => {
  assert.equal(fs.existsSync(path.join(ROOT, 'src/components/studio/HardwareStudio3DModal.jsx')), false, 'HardwareStudio3DModal.jsx must be deleted');
  assert.equal(fs.existsSync(path.join(ROOT, 'src/components/studio/rigSceneBuilder.js')), false, 'rigSceneBuilder.js must be deleted');

  const appSrc = fs.readFileSync(path.join(ROOT, 'src/App.jsx'), 'utf8');
  const overviewSrc = fs.readFileSync(path.join(ROOT, 'src/tabs/SystemOverviewTab.jsx'), 'utf8');
  const matchSrc = fs.readFileSync(path.join(ROOT, 'src/components/overview/SemanticMatchPanel.jsx'), 'utf8');

  assert.ok(!/HardwareStudio3DModal|isStudio3DOpen|onOpenStudio3D/.test(appSrc), 'App.jsx must not reference 3D Rig Studio');
  assert.ok(!/3D RIG STUDIO|onOpenStudio3D/.test(overviewSrc), 'SystemOverviewTab.jsx must not render 3D RIG STUDIO button');
  assert.ok(!/onOpenStudio3D|studio3d/.test(matchSrc), 'SemanticMatchPanel.jsx must not route to studio3d');
});

test('Dynamic Theme-Harmonized Tri-Color Icons & Unified Tab Grouping: strong chassis-vs-core contrast on all 18 themes', async () => {
  const { THEME_3D_PROFILES } = await import('../src/themes/theme3dProfiles.mjs');
  const { computeDynamicThemeIconColors, hexToHsl } = await import('../src/utils/icon3dPalettes.mjs');

  const themeIds = Object.keys(THEME_3D_PROFILES);
  assert.equal(themeIds.length, 18, 'Expected all 18 theme profiles');

  const sampleIcons = ['overview', 'cleaner', 'optimizer', 'gaming', 'network', 'security'];
  for (const themeId of themeIds) {
    const profile = THEME_3D_PROFILES[themeId];
    for (const iconKey of sampleIcons) {
      const p = computeDynamicThemeIconColors(profile, iconKey);
      for (const field of ['chassisStart', 'chassisEnd', 'contrastPop', 'tertiaryRim', 'themeAnchor', 'emissive']) {
        assert.match(p[field], /^#[0-9a-f]{6}$/i, `${themeId}/${iconKey}.${field} must be valid hex`);
      }
      if (p.isAchromaticTheme) {
        // Achromatic noir theme (Symbiote Suit): verify crisp luminance pop between dark chassis and stark rim
        const chassisL = hexToHsl(p.chassisStart).l;
        const rimL = hexToHsl(p.tertiaryRim).l;
        assert.ok(Math.abs(rimL - chassisL) >= 45, `${themeId}/${iconKey} must maintain strong luminance separation`);
      } else {
        assert.ok(
          p.hueSeparationDeg >= 55,
          `${themeId}/${iconKey} must maintain >= 55° hue separation between theme chassis and contrastPop (got ${p.hueSeparationDeg}°)`
        );
      }
    }
  }

  // Verify unified tab taxonomy (Gaming Hub vs PC Optimization vs Network & DNS)
  const optSrc = fs.readFileSync(path.join(ROOT, 'src/tabs/OptimisationTab.jsx'), 'utf8');
  const gamingSrc = fs.readFileSync(path.join(ROOT, 'src/tabs/GamingHubTab.jsx'), 'utf8');
  const netSrc = fs.readFileSync(path.join(ROOT, 'src/tabs/NetworkTroubleshootTab.jsx'), 'utf8');
  const navSrc = fs.readFileSync(path.join(ROOT, 'src/components/Navigation.jsx'), 'utf8');

  assert.ok(!optSrc.includes("id: 'gaming'"), 'PC Optimization must not mix gaming profiles sub-tab');
  assert.ok(optSrc.includes("id: 'debloaters'"), 'PC Optimization must group Windows Debloater tweaks');
  assert.ok(gamingSrc.includes("id: 'ultra'") && gamingSrc.includes("id: 'profiles'") && gamingSrc.includes("id: 'framepacing'"), 'Gaming Hub must unify Ultra Mode, Game Profiles, and Frame Pacing');
  assert.ok(netSrc.includes("id: 'dns'") && netSrc.includes("id: 'sockets'"), 'Network & DNS must unify Socket Guard and DNS & DoH Shield');
  assert.ok(navSrc.includes("label: 'Gaming Hub'") && navSrc.includes("label: 'Network & DNS'"), 'Sidebar must expose Gaming Hub and Network & DNS cleanly');
});
