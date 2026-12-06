const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { pathToFileURL } = require('node:url');

const ROOT = path.resolve(__dirname, '..');
const sharp = require('sharp');
const trayMod = require(path.join(ROOT, 'electron', 'tray.js'));

const EXPECTED_30_ICONS = [
  'overview',
  'cleaner',
  'general',
  'system',
  'browser',
  'storage',
  'largefiles',
  'duplicates',
  'shortcuts',
  'optimizer',
  'ram',
  'startup',
  'services',
  'debloaters',
  'gaming',
  'apps',
  'uninstaller',
  'winget',
  'scheduler',
  'network',
  'sockets',
  'repair',
  'wifi',
  'speedtest',
  'security',
  'dns',
  'checkpoints',
  'ledger_rollback',
  'diag_export',
  'suite_update'
];

const EXPECTED_30_ACTION_TYPES = [
  'cockpit_telemetry',
  'cleaner_vortex_hub',
  'clean',
  'dism',
  'browser',
  'storage_array',
  'largefiles_shred',
  'duplicates_dedupe',
  'shortcuts_repair',
  'optimizer_cryo',
  'ram_trim',
  'startup_ignition',
  'services_grid',
  'debloat_switchboard',
  'gaming',
  'apps_cartridge',
  'uninstaller',
  'winget',
  'scheduler_chrono',
  'network_relay_hub',
  'sockets_guard',
  'network',
  'wifi_cipher',
  'speedtest',
  'security_bastion',
  'dns',
  'checkpoint',
  'ledger_rollback',
  'diag_export',
  'suite_update'
];

const EXPECTED_18_THEME_IDS = [
  'forged-carbon',
  'white-ruby',
  'gold-bronze',
  'gold-sovereign',
  'glass-clear-milk',
  'glass-smoked-satin',
  'glass-mica-milk',
  'doomsday-latveria',
  'doomsday-volcanic',
  'doomsday-bunker',
  'matrix',
  'cyberpunk',
  'spiderman-classic',
  'spiderman-symbiote',
  'spiderman-spiderverse',
  'ironman-mark85',
  'ironman-jarvis',
  'ironman-stark'
];

function readText(relPath) {
  return fs.readFileSync(path.join(ROOT, relPath), 'utf8');
}

test('Stage 8.5 / Phase 2: all 30 2-layer 512x512 10-bit transparent AVIF icon pairs (60 files) exist, have valid AVIF headers, and stay under 2 MB', async () => {
  const iconsDir = path.join(ROOT, 'src', 'assets', 'icons-3d');
  assert.equal(fs.existsSync(iconsDir), true, 'src/assets/icons-3d/ directory must exist');

  let totalBytes = 0;

  for (const name of EXPECTED_30_ICONS) {
    for (const layer of ['chassis', 'core']) {
      const fileName = `${name}-${layer}.avif`;
      const filePath = path.join(iconsDir, fileName);
      assert.equal(fs.existsSync(filePath), true, `Missing 2-layer 3D icon file: ${fileName}`);

      const buf = fs.readFileSync(filePath);
      assert.ok(buf.length > 512, `${fileName} must be non-empty`);
      totalBytes += buf.length;

      const ftypBox = buf.subarray(4, 8).toString('ascii');
      const brandHeader = buf.subarray(8, Math.min(32, buf.length)).toString('ascii');
      assert.equal(ftypBox, 'ftyp', `${fileName} must start with ISO BMFF ftyp box`);
      assert.ok(
        brandHeader.includes('avif') || brandHeader.includes('avis'),
        `${fileName} must declare avif/avis brand in ftyp header`
      );

      const meta = await sharp(buf).metadata();
      assert.equal(meta.width, 512, `${fileName} width must be 512`);
      assert.equal(meta.height, 512, `${fileName} height must be 512`);
      assert.equal(meta.hasAlpha, true, `${fileName} must retain alpha transparency`);
      assert.equal(meta.bitsPerSample, 10, `${fileName} must be encoded in 10-bit color`);
    }
  }

  assert.ok(
    totalBytes < 2 * 1024 * 1024,
    `Total size of 60 2-layer AVIF assets (${totalBytes} bytes) must remain under 2 MB`
  );
});

test('Stage 8.5 / Phase 2: all 18 THEME_3D_PROFILES entries match APP_THEMES 1:1 with distinct finishes and required PBR properties', async () => {
  const profUrl = pathToFileURL(path.join(ROOT, 'src', 'themes', 'theme3dProfiles.mjs')).href;
  const { THEME_3D_PROFILES, THEME_3D_ORDER, getTheme3DProfile, APPROVED_CONCEPT } = await import(profUrl);
  const themesSrc = readText('src/themes/themes.js');
  const appThemeIds = Array.from(themesSrc.matchAll(/\bid:\s*['"]([^'"]+)['"]/g), (m) => m[1]);

  assert.equal(APPROVED_CONCEPT.id, 'A');
  assert.equal(appThemeIds.length, 18);
  assert.equal(THEME_3D_ORDER.length, 18);

  for (const id of EXPECTED_18_THEME_IDS) {
    assert.ok(appThemeIds.includes(id), `APP_THEMES missing ${id}`);
    const prof = THEME_3D_PROFILES[id];
    assert.ok(prof, `THEME_3D_PROFILES missing ${id}`);
    assert.equal(prof.id, id);
    assert.equal(typeof prof.chassisColor, 'string');
    assert.equal(typeof prof.chassisMetalness, 'number');
    assert.equal(typeof prof.chassisRoughness, 'number');
    assert.equal(typeof prof.coreColor, 'string');
    assert.equal(typeof prof.coreEmissive, 'string');
    assert.equal(typeof prof.coreIntensity, 'number');
    assert.equal(typeof prof.secondaryColor, 'string');
    assert.equal(typeof prof.chassisFilter, 'string');
    assert.ok(prof.finishLabel.length > 5);
  }

  assert.equal(getTheme3DProfile('non-existent').id, 'forged-carbon');
  assert.equal(THEME_3D_PROFILES['matrix'].wireframeMode, 'phosphor');
  assert.equal(THEME_3D_PROFILES['ironman-jarvis'].wireframeMode, 'holo');
  assert.equal(THEME_3D_PROFILES['white-ruby'].isLight, true);
  assert.ok(THEME_3D_PROFILES['forged-carbon'].coreIntensity >= 2.4, 'Dark theme core glow should be elevated');
  assert.notEqual(
    THEME_3D_PROFILES['white-ruby'].chassisColor,
    THEME_3D_PROFILES['white-ruby'].trimColor,
    'white-ruby must maintain clear chassis/trim contrast'
  );
});

test('Stage 8.5 / Phase 2: ActionStage3D registry maps all 30 views 1:1 with zero duplicates and normalizes visualMode', async () => {
  const regUrl = pathToFileURL(path.join(ROOT, 'src', 'utils', 'actionStageRegistry.mjs')).href;
  const reg = await import(regUrl);

  assert.equal(reg.SETTLE_DURATION_MS, 1200);
  assert.deepEqual(reg.VISUAL_MODES, ['full_3d', 'lite', 'reduced_motion']);
  assert.equal(reg.ACTION_STAGE_TYPES.length, 30);

  const seenSceneIcons = new Set();
  for (const type of EXPECTED_30_ACTION_TYPES) {
    assert.ok(reg.ACTION_STAGE_SCENES[type], `Missing ACTION_STAGE_SCENES entry for ${type}`);
    assert.equal(reg.ACTION_STAGE_SCENES[type].id, type);
    assert.ok(reg.ACTION_STAGE_SCENES[type].name.length > 3);
    assert.equal(reg.resolveActionStageType({ actionType: type }), type);
    assert.equal(seenSceneIcons.has(reg.ACTION_STAGE_SCENES[type].icon), false, `Duplicate icon mapped inside ACTION_STAGE_SCENES for ${type}`);
    seenSceneIcons.add(reg.ACTION_STAGE_SCENES[type].icon);
  }

  // Exact 1:1 iconName -> dedicated animation ID checks across all 30 views
  const expectedOneToOne = {
    overview: 'cockpit_telemetry',
    cleaner: 'cleaner_vortex_hub',
    general: 'clean',
    system: 'dism',
    browser: 'browser',
    storage: 'storage_array',
    largefiles: 'largefiles_shred',
    duplicates: 'duplicates_dedupe',
    shortcuts: 'shortcuts_repair',
    optimizer: 'optimizer_cryo',
    ram: 'ram_trim',
    startup: 'startup_ignition',
    services: 'services_grid',
    debloaters: 'debloat_switchboard',
    gaming: 'gaming',
    apps: 'apps_cartridge',
    uninstaller: 'uninstaller',
    winget: 'winget',
    scheduler: 'scheduler_chrono',
    network: 'network',
    sockets: 'sockets_guard',
    repair: 'network',
    wifi: 'wifi_cipher',
    speedtest: 'speedtest',
    security: 'security_bastion',
    dns: 'dns',
    checkpoints: 'checkpoint',
    ledger_rollback: 'ledger_rollback',
    diag_export: 'diag_export',
    suite_update: 'suite_update'
  };

  for (const [icon, anim] of Object.entries(expectedOneToOne)) {
    assert.equal(
      reg.resolveActionStageType({ iconName: icon }),
      anim,
      `Expected icon "${icon}" to resolve to "${anim}"`
    );
  }

  assert.equal(reg.normalizeVisualMode('full_3d'), 'full_3d');
  assert.equal(reg.normalizeVisualMode('lite'), 'lite');
  assert.equal(reg.normalizeVisualMode('reduced_motion'), 'reduced_motion');
  assert.equal(reg.normalizeVisualMode('LITE'), 'lite');
  assert.equal(reg.normalizeVisualMode('bogus'), 'full_3d');
  assert.equal(reg.normalizeVisualMode(null), 'full_3d');

  assert.equal(reg.resolveEffectiveVisualMode('full_3d', { prefersReducedMotion: false, visualSleep: false }), 'full_3d');
  assert.equal(reg.resolveEffectiveVisualMode('lite', { prefersReducedMotion: false, visualSleep: false }), 'lite');
  assert.equal(reg.resolveEffectiveVisualMode('full_3d', { prefersReducedMotion: true, visualSleep: false }), 'reduced_motion');
  assert.equal(reg.resolveEffectiveVisualMode('full_3d', { prefersReducedMotion: false, visualSleep: true }), 'reduced_motion');
});

test('Stage 8.5 / Phase 2: ActionStage3D uses WebGPURenderer, AgXToneMapping, THEME_3D_PROFILES, all 30 literal rigs, and explicit VRAM disposal', () => {
  const stage3d = readText('src/components/ActionStage3D.jsx');
  assert.match(stage3d, /from\s+['"]three\/webgpu['"]/);
  assert.match(stage3d, /\bWebGPURenderer\b/);
  assert.match(stage3d, /\bAgXToneMapping\b/);
  assert.match(stage3d, /RoomEnvironment/);
  assert.match(stage3d, /getTheme3DProfile/);
  assert.match(stage3d, /alpha:\s*true/);
  assert.match(stage3d, /scene\.background\s*=\s*null/);
  assert.match(stage3d, /Math\.min\(window\.devicePixelRatio\s*\|\|\s*1,\s*2(?:\.0)?\)/);
  assert.match(stage3d, /ActionStageLiteFallback/, 'ActionStage3D must fall back gracefully if GPU context is unavailable');

  const common = readText('src/components/ActionStageCommon.jsx');
  assert.match(common, /--th-accent/);
  assert.match(common, /--th-secondary/);

  const actionRigs = readText('src/utils/stage3d/actionRigs.mjs');
  for (const type of EXPECTED_30_ACTION_TYPES) {
    assert.match(actionRigs, new RegExp(`case\\s+['"]${type}['"]:`), `Missing 3D action rig builder for ${type}`);
  }

  // Explicit disposal & WebGL2 loseContext cleanup
  assert.match(stage3d, /cancelAnimationFrame\(/);
  assert.match(stage3d, /geometry\.dispose\(\)/);
  assert.match(stage3d, /m\.dispose\(\)/);
  assert.match(stage3d, /envTarget\.dispose\(\)/);
  assert.match(stage3d, /pmremGenerator\.dispose\(\)/);
  assert.match(stage3d, /WEBGL_lose_context/);
  assert.match(stage3d, /loseContext\(\)/);
  assert.match(stage3d, /renderer\.dispose\(\)/);

  // Lazy mounting host
  const host = readText('src/components/ActionStageHost.jsx');
  assert.match(host, /lazy\(\(\)\s*=>\s*import\(['"]\.\/ActionStage3D['"]\)\)/);
  assert.match(host, /SETTLE_DURATION_MS/);
  assert.match(host, /visualSleep/);
  assert.match(host, /reduced_motion/);
});

test('Stage 8.5 / Phase 2: vite.config.mjs isolates vendor-3d chunk and package.json configures three, sharp, and repeatable bake:icons3d', () => {
  const viteCfg = readText('vite.config.mjs');
  assert.match(viteCfg, /name:\s*['"]vendor-3d['"]/);
  assert.match(viteCfg, /three/);

  const pkg = JSON.parse(readText('package.json'));
  assert.ok(pkg.dependencies.three, 'three must be a runtime dependency');
  assert.ok(pkg.devDependencies.sharp, 'sharp must be a devDependency');
  assert.equal(pkg.scripts['bake:icons3d'], 'node scripts/bake-3d-icons.mjs');
  assert.equal(pkg.scripts['preview:studio'], undefined, 'Temporary Phase 1 preview:studio script must be cleaned up');
});

test('Stage 8.5 / Phase 2: 2-layer Icon3D and ActionStageHost wiring across UI, plus tray.js/main.js zero idle GPU hibernation', () => {
  const icon3d = readText('src/components/Icon3D.jsx');
  for (const name of EXPECTED_30_ICONS) {
    assert.match(icon3d, new RegExp(`icons-3d/${name}-chassis\\.avif`), `Icon3D must import ${name}-chassis.avif`);
    assert.match(icon3d, new RegExp(`icons-3d/${name}-core\\.avif`), `Icon3D must import ${name}-core.avif`);
  }
  assert.match(icon3d, /getTheme3DProfile/, 'Icon3D must wire THEME_3D_PROFILES across all 18 themes');
  assert.match(icon3d, /ForgedIcon/, 'Icon3D must include ForgedIcon fallback');

  const css = readText('src/index.css');
  assert.match(css, /perspective\(500px\)\s+rotateX\(/);
  assert.match(css, /data-visual-sleep="true"/);
  assert.match(css, /data-visual-mode="reduced_motion"/);

  for (const rel of [
    'src/components/Navigation.jsx',
    'src/components/Header.jsx',
    'src/components/SubTabBar.jsx',
    'src/components/ActionExecutionModal.jsx',
    'src/components/UpdateModal.jsx',
    'src/components/CommandPaletteModal.jsx',
    'src/components/RevoUninstallerModal.jsx',
    'src/components/dns/DnsProfileModal.jsx',
    'src/components/tools/WifiKeysPanel.jsx',
    'src/tabs/OptimisationTab.jsx',
    'src/tabs/NetworkTroubleshootTab.jsx',
    'src/tabs/AdvancedToolsTab.jsx',
    'src/tabs/CheckpointsTab.jsx',
    'src/tabs/SpeedtestTab.jsx',
    'src/tabs/SystemOverviewTab.jsx'
  ]) {
    assert.match(readText(rel), /Icon3D/, `${rel} must wire Icon3D`);
  }

  for (const rel of [
    'src/components/ActionExecutionModal.jsx',
    'src/tabs/SpeedtestTab.jsx',
    'src/components/CircularRamInstrument.jsx',
    'src/tabs/SystemOverviewTab.jsx',
    'src/tabs/DNSChangerTab.jsx',
    'src/components/RevoUninstallerModal.jsx'
  ]) {
    assert.match(readText(rel), /ActionStageHost/, `${rel} must mount ActionStageHost`);
  }

  // Persistence in tray.js
  assert.equal(trayMod.DEFAULT_SETTINGS.visualMode, 'full_3d');
  assert.equal(trayMod.DEFAULT_SETTINGS.hibernateWindowInTray, false);

  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'sn-stage85-tray-'));
  try {
    const settingsPath = path.join(tmpDir, 'tray_settings.json');
    const saved = trayMod.saveSettings(
      { visualMode: 'lite', hibernateWindowInTray: true, _skipStartupSync: true },
      { settingsPath }
    );
    assert.equal(saved.visualMode, 'lite');
    assert.equal(saved.hibernateWindowInTray, true);

    const reloaded = trayMod.loadSettings(true, { settingsPath });
    assert.equal(reloaded.visualMode, 'lite');
    assert.equal(reloaded.hibernateWindowInTray, true);

    const normalizedBad = trayMod.normalizeSettingsObject({ visualMode: 'invalid_mode', hibernateWindowInTray: 'yes' });
    assert.equal(normalizedBad.visualMode, 'full_3d');
    assert.equal(normalizedBad.hibernateWindowInTray, false);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }

  // main.js & preload.js visualSleep + 60s hibernation + Header UI exposure
  const mainJs = readText('electron/main.js');
  assert.match(mainJs, /app:visualSleep/);
  assert.match(mainJs, /d3dFullscreen\s*===\s*true/);
  assert.match(mainJs, /TRAY_HIBERNATE_DELAY_MS\s*=\s*60000/);
  assert.match(mainJs, /hibernateWindowInTray/);
  assert.match(mainJs, /showMainWindow\(\)/);

  const preloadJs = readText('electron/preload.js');
  assert.match(preloadJs, /onVisualSleep/);
  assert.match(preloadJs, /getVisualSleepState/);

  const headerJsx = readText('src/components/Header.jsx');
  assert.match(headerJsx, /visualMode/);
  assert.match(headerJsx, /hibernateWindowInTray/);
});
