const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { pathToFileURL } = require('node:url');

const ROOT = path.resolve(__dirname, '..');
const sharp = require('sharp');
const trayMod = require(path.join(ROOT, 'electron', 'tray.js'));

const EXPECTED_17_ICONS = [
  'overview',
  'cleaner',
  'general',
  'system',
  'browser',
  'storage',
  'optimizer',
  'ram',
  'debloaters',
  'gaming',
  'apps',
  'winget',
  'scheduler',
  'network',
  'speedtest',
  'dns',
  'checkpoints'
];

const EXPECTED_10_ACTION_TYPES = [
  'ram_trim',
  'clean',
  'dism',
  'browser',
  'speedtest',
  'dns',
  'network',
  'gaming',
  'apps',
  'checkpoint'
];

function readText(relPath) {
  return fs.readFileSync(path.join(ROOT, relPath), 'utf8');
}

test('Stage 8.5: all 17 512x512 10-bit transparent AVIF icons exist, have valid AVIF headers, and stay under 2 MB total', async () => {
  const iconsDir = path.join(ROOT, 'src', 'assets', 'icons-3d');
  assert.equal(fs.existsSync(iconsDir), true, 'src/assets/icons-3d/ directory must exist');

  let totalBytes = 0;

  for (const name of EXPECTED_17_ICONS) {
    const filePath = path.join(iconsDir, `${name}.avif`);
    assert.equal(fs.existsSync(filePath), true, `Missing studio-baked 3D icon: ${name}.avif`);

    const buf = fs.readFileSync(filePath);
    assert.ok(buf.length > 1000, `${name}.avif must be non-empty`);
    totalBytes += buf.length;

    // ISO Base Media File Format AVIF signature: box type 'ftyp' at bytes 4..8 and brand 'avif' or 'avis' at 8..12 (or in compatible brands)
    const ftypBox = buf.subarray(4, 8).toString('ascii');
    const brandHeader = buf.subarray(8, Math.min(32, buf.length)).toString('ascii');
    assert.equal(ftypBox, 'ftyp', `${name}.avif must start with ISO BMFF ftyp box`);
    assert.ok(
      brandHeader.includes('avif') || brandHeader.includes('avis'),
      `${name}.avif must declare avif/avis brand in ftyp header`
    );

    const meta = await sharp(buf).metadata();
    assert.equal(meta.width, 512, `${name}.avif width must be 512`);
    assert.equal(meta.height, 512, `${name}.avif height must be 512`);
    assert.equal(meta.hasAlpha, true, `${name}.avif must retain alpha transparency`);
    assert.equal(meta.bitsPerSample, 10, `${name}.avif must be encoded in 10-bit color`);
  }

  assert.ok(
    totalBytes < 2 * 1024 * 1024,
    `Total size of 17 AVIF icons (${totalBytes} bytes) must remain under 2 MB`
  );
});

test('Stage 8.5: ActionStage3D registry maps all 10 action types, enforces 1.2s settle, and normalizes visualMode', async () => {
  const regUrl = pathToFileURL(path.join(ROOT, 'src', 'utils', 'actionStageRegistry.mjs')).href;
  const reg = await import(regUrl);

  assert.equal(reg.SETTLE_DURATION_MS, 1200);
  assert.deepEqual(reg.VISUAL_MODES, ['full_3d', 'lite', 'reduced_motion']);

  for (const type of EXPECTED_10_ACTION_TYPES) {
    assert.ok(reg.ACTION_STAGE_SCENES[type], `Missing ACTION_STAGE_SCENES entry for ${type}`);
    assert.equal(reg.ACTION_STAGE_SCENES[type].id, type);
    assert.ok(reg.ACTION_STAGE_SCENES[type].name.length > 3);
    assert.equal(reg.resolveActionStageType({ actionType: type }), type);
  }

  assert.equal(reg.resolveActionStageType({ iconName: 'ram' }), 'ram_trim');
  assert.equal(reg.resolveActionStageType({ iconName: 'general' }), 'clean');
  assert.equal(reg.resolveActionStageType({ iconName: 'system', items: [{ id: 'dism_cleanup' }] }), 'dism');
  assert.equal(reg.resolveActionStageType({ iconName: 'browser' }), 'browser');
  assert.equal(reg.resolveActionStageType({ iconName: 'speedtest' }), 'speedtest');
  assert.equal(reg.resolveActionStageType({ iconName: 'dns' }), 'dns');
  assert.equal(reg.resolveActionStageType({ iconName: 'network' }), 'network');
  assert.equal(reg.resolveActionStageType({ iconName: 'debloaters' }), 'gaming');
  assert.equal(reg.resolveActionStageType({ iconName: 'updates' }), 'apps');
  assert.equal(reg.resolveActionStageType({ iconName: 'checkpoints' }), 'checkpoint');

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

test('Stage 8.5: ActionStage3D.jsx uses WebGPURenderer, AgXToneMapping, RoomEnvironment, live theme vars, and explicit VRAM disposal', () => {
  const stage3d = readText('src/components/ActionStage3D.jsx');
  assert.match(stage3d, /from\s+['"]three\/webgpu['"]/);
  assert.match(stage3d, /\bWebGPURenderer\b/);
  assert.match(stage3d, /\bAgXToneMapping\b/);
  assert.match(stage3d, /RoomEnvironment/);
  assert.match(stage3d, /alpha:\s*true/);
  assert.match(stage3d, /scene\.background\s*=\s*null/);
  assert.match(stage3d, /Math\.min\(window\.devicePixelRatio\s*\|\|\s*1,\s*2(?:\.0)?\)/);
  assert.match(stage3d, /ActionStageLiteFallback/, 'ActionStage3D must fall back gracefully if GPU context is unavailable');

  const common = readText('src/components/ActionStageCommon.jsx');
  assert.match(common, /--th-accent/);
  assert.match(common, /--th-secondary/);

  for (const type of EXPECTED_10_ACTION_TYPES) {
    if (type === 'checkpoint') {
      assert.match(stage3d, /case\s+['"]checkpoint['"]:/);
    } else {
      assert.match(stage3d, new RegExp(`case\\s+['"]${type}['"]:`), `Missing 3D scene builder for ${type}`);
    }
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

test('Stage 8.5: vite.config.mjs isolates vendor-3d chunk and package.json configures three, sharp, and bake:icons3d', () => {
  const viteCfg = readText('vite.config.mjs');
  assert.match(viteCfg, /name:\s*['"]vendor-3d['"]/);
  assert.match(viteCfg, /three/);

  const pkg = JSON.parse(readText('package.json'));
  assert.ok(pkg.dependencies.three, 'three must be a runtime dependency');
  assert.ok(pkg.devDependencies.sharp, 'sharp must be a devDependency');
  assert.equal(pkg.scripts['bake:icons3d'], 'node scripts/bake-3d-icons.mjs');
});

test('Stage 8.5: Icon3D and ActionStageHost wiring across UI, plus tray.js/main.js visualMode, visualSleep, and 60s tray hibernation', () => {
  const icon3d = readText('src/components/Icon3D.jsx');
  for (const name of EXPECTED_17_ICONS) {
    assert.match(icon3d, new RegExp(`icons-3d/${name}\\.avif`), `Icon3D must import ${name}.avif`);
  }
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
