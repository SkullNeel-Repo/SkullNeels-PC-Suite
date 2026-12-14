const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { pathToFileURL } = require('node:url');

const ROOT = path.resolve(__dirname, '..');

async function loadAppThemes() {
  const themesSrc = fs.readFileSync(path.join(ROOT, 'src', 'themes', 'themes.js'), 'utf8');
  const dataUrl = `data:text/javascript;base64,${Buffer.from(themesSrc, 'utf8').toString('base64')}`;
  const mod = await import(dataUrl);
  return mod.APP_THEMES;
}

test('Stage 14: all 18 themes have unique collector gauge variants, artwork plates, and A1/S1 metadata', async () => {
  const APP_THEMES = await loadAppThemes();
  const {
    THEME_COLLECTOR_CONFIG,
    getThemeCollectorConfig,
    normalizeThemeMotionMode,
    resolveEffectiveThemeMotion
  } = await import(pathToFileURL(path.join(ROOT, 'src', 'themes', 'themeCollectorConfig.mjs')).href);

  assert.equal(APP_THEMES.length, 18);
  const seenVariants = new Set();

  for (const theme of APP_THEMES) {
    const cfg = THEME_COLLECTOR_CONFIG[theme.id];
    assert.ok(cfg, `Missing collector config for ${theme.id}`);
    assert.ok(cfg.gaugeVariant && typeof cfg.gaugeVariant === 'string', `Missing gaugeVariant for ${theme.id}`);
    assert.ok(!seenVariants.has(cfg.gaugeVariant), `Duplicate gaugeVariant ${cfg.gaugeVariant} on ${theme.id}`);
    seenVariants.add(cfg.gaugeVariant);

    assert.ok(cfg.gaugeLabel && cfg.gaugeLabel.length > 3, `Missing gaugeLabel for ${theme.id}`);
    assert.ok(cfg.staticGlowLabel && cfg.staticGlowLabel.length > 3, `Missing staticGlowLabel for ${theme.id}`);
    assert.ok(cfg.kineticLabel && cfg.kineticLabel.length > 3, `Missing kineticLabel for ${theme.id}`);
    assert.ok(cfg.kineticFxType && cfg.kineticFxType.length > 2, `Missing kineticFxType for ${theme.id}`);

    assert.ok(cfg.artFile && typeof cfg.artFile === 'string', `Missing native collector artFile for ${theme.id}`);
    assert.equal(cfg.artFilter, 'none', `Theme ${theme.id} must use native art with artFilter="none" (zero CSS filter overhead)`);
    const artPath = path.join(ROOT, 'src', 'assets', 'images', cfg.artFile);
    assert.ok(fs.existsSync(artPath), `Collector artwork missing on disk: ${artPath}`);

    assert.deepEqual(getThemeCollectorConfig(theme.id), cfg);
  }

  assert.equal(seenVariants.size, 18, 'All 18 themes must have distinct bespoke gauge variants');
  assert.equal(normalizeThemeMotionMode('animated'), 'animated');
  assert.equal(normalizeThemeMotionMode('static'), 'static');
  assert.equal(normalizeThemeMotionMode('invalid-value', 'static'), 'static');

  // Auto-freeze guarantees in-game (visualSleep) & OS reduced-motion
  assert.equal(resolveEffectiveThemeMotion('animated', { visualSleep: false, prefersReducedMotion: false }), 'animated');
  assert.equal(resolveEffectiveThemeMotion('animated', { visualSleep: true, prefersReducedMotion: false }), 'static');
  assert.equal(resolveEffectiveThemeMotion('animated', { visualSleep: false, prefersReducedMotion: true }), 'static');
  assert.equal(resolveEffectiveThemeMotion('static', { visualSleep: false, prefersReducedMotion: false }), 'static');

  // GPU compositor isolation & zero-filter rules in index.css
  const cssSrc = fs.readFileSync(path.join(ROOT, 'src', 'index.css'), 'utf8');
  assert.ok(cssSrc.includes('.theme-collector-art-plate') && cssSrc.includes('filter: none !important'), 'CSS must lock art plates to filter:none');
  assert.ok(cssSrc.includes('.theme-signature-backdrop') && cssSrc.includes('contain: strict'), 'CSS must isolate backdrop paint via contain:strict');
});

test('Stage 14: ThemePickerModal enforces organized Static/Animated tabs and click-only selection (no hover apply)', () => {
  const pickerSrc = fs.readFileSync(path.join(ROOT, 'src', 'components', 'ThemePickerModal.jsx'), 'utf8');
  assert.ok(!pickerSrc.includes('onMouseEnter'), 'ThemePickerModal must NOT apply/preview themes on hover');
  assert.ok(!pickerSrc.includes('applyTempThemePreview'), 'ThemePickerModal must NOT mutate document theme on hover');
  assert.ok(pickerSrc.includes('data-theme-edition-tab'), 'ThemePickerModal must provide dedicated Static/Animated edition tabs');
  assert.ok(pickerSrc.includes('data-theme-catalog={catalogEdition}'), 'ThemePickerModal must render edition-organized catalog panel');
});

test('Stage 14: Option C Side-Edge HUD layout, alignment, empty-capacity % micro-bars, HUD gallery, and validator support', () => {
  const hudLayout = require('../electron/hud-layout.js');
  const ipcValidator = require('../electron/ipc-validator.js');

  assert.ok(hudLayout.VALID_HUD_LAYOUTS.includes('side-stack'), 'VALID_HUD_LAYOUTS must include side-stack');
  assert.equal(hudLayout.DEFAULT_STATS_HUD_LAYOUT, 'horizontal', 'Keep backwards-compatible default layout');

  const presetRight = hudLayout.getOptionCSideEdgePreset('right');
  assert.equal(presetRight.statsHudLayout, 'side-stack');
  assert.equal(presetRight.statsHudZone, 'middle-right');

  const presetLeft = hudLayout.getOptionCSideEdgePreset('left');
  assert.equal(presetLeft.statsHudLayout, 'side-stack');
  assert.equal(presetLeft.statsHudZone, 'middle-left');

  const validRes = ipcValidator.CHANNEL_VALIDATORS['tray:updateSettings']([{
    statsHudLayout: 'side-stack',
    statsHudCorner: 'middle-right',
    themeMotionMode: 'static'
  }]);
  assert.equal(validRes.valid, true, 'tray:updateSettings must accept side-stack and themeMotionMode=static');

  const invalidLayout = ipcValidator.CHANNEL_VALIDATORS['tray:updateSettings']([{ statsHudLayout: 'bogus-layout' }]);
  assert.equal(invalidLayout.valid, false, 'tray:updateSettings must reject unknown statsHudLayout');

  const invalidMotion = ipcValidator.CHANNEL_VALIDATORS['tray:updateSettings']([{ themeMotionMode: 'bogus-motion' }]);
  assert.equal(invalidMotion.valid, false, 'tray:updateSettings must reject unknown themeMotionMode');

  const hudThemeSrc = fs.readFileSync(path.join(ROOT, 'electron', 'hud-theme.js'), 'utf8');
  assert.ok(hudThemeSrc.includes('side-stack'), 'hud-theme.js must handle side-stack layout');
  assert.ok(hudThemeSrc.includes('middle-right'), 'hud-theme.js must align middle-right zone');

  const overlayHtml = fs.readFileSync(path.join(ROOT, 'electron', 'overlay.html'), 'utf8');
  assert.ok(overlayHtml.includes('[data-layout="side-stack"]'), 'overlay.html must style side-stack layout');
  assert.ok(!/backdrop-filter/i.test(overlayHtml), 'overlay.html must have zero DWM backdrop-filter blur');
  assert.ok(overlayHtml.includes('contain: strict'), 'overlay.html must isolate micro-bar layout via contain: strict');
  assert.ok(overlayHtml.includes('repeating-linear-gradient'), 'overlay.html micro-bars must visibly render available empty capacity slots');

  const overlayRenderer = fs.readFileSync(path.join(ROOT, 'electron', 'overlay-renderer.js'), 'utf8');
  assert.ok(overlayRenderer.includes('freePct') && overlayRenderer.includes('% available'), 'overlay-renderer.js must expose filled % vs available empty %');

  const gamingTabSrc = fs.readFileSync(path.join(ROOT, 'src', 'tabs', 'GamingHubTab.jsx'), 'utf8');
  assert.ok(!gamingTabSrc.includes('Preview Zero-Drop FPS HUDs'), 'GamingHubTab must remove Preview Zero-Drop FPS HUDs button');
  assert.ok(gamingTabSrc.includes("id: 'hudstyles'") && gamingTabSrc.includes('HudStyleGallery'), 'GamingHubTab must expose dedicated HUD Styles & Preview sub-tab');

  const frameCardSrc = fs.readFileSync(path.join(ROOT, 'src', 'components', 'optimizer', 'FrameTimeAnalyticsCard.jsx'), 'utf8');
  assert.ok(frameCardSrc.includes('HudStyleGallery'), 'FrameTimeAnalyticsCard must embed interactive HudStyleGallery');
});

test('Stage 14: Pure collector backdrops have zero legacy wireframe SVG overlap & full-app theme chrome is wired', () => {
  const backdropSrc = fs.readFileSync(path.join(ROOT, 'src', 'components', 'ThemeSignatureBackdrop.jsx'), 'utf8');
  assert.ok(backdropSrc.includes('data-pure-collector="true"'), 'ThemeSignatureBackdrop must render pure collector plates');
  assert.ok(!backdropSrc.includes('<Renderer '), 'ThemeSignatureBackdrop must NOT stack legacy wireframe SVG Renderer over collector artwork');

  const cssSrc = fs.readFileSync(path.join(ROOT, 'src', 'index.css'), 'utf8');
  assert.ok(cssSrc.includes(':root[data-theme="ironman-mark85"] header'), 'Full-app theme-specific header chrome must be present');
  assert.ok(cssSrc.includes(':root[data-theme="doomsday-latveria"] [role="tablist"]'), 'Full-app theme-specific sub-tab chrome must be present');
  assert.ok(cssSrc.includes(':root[data-theme="spiderman-spiderverse"] .chrono-plate'), 'Full-app theme-specific card chrome must be present');
});

test('Stage 14: Dedicated SSD / NVMe SMART Health & Wear Monitor tab is wired into Navigation and App', () => {
  const smartTabPath = path.join(ROOT, 'src', 'tabs', 'SmartHealthTab.jsx');
  assert.ok(fs.existsSync(smartTabPath), 'SmartHealthTab.jsx must exist');
  const smartSrc = fs.readFileSync(smartTabPath, 'utf8');
  assert.ok(smartSrc.includes('TBW Wear Level'), 'SmartHealthTab must display TBW wear level');
  assert.ok(smartSrc.includes('Power-On Hours'), 'SmartHealthTab must display power-on hours');
  assert.ok(smartSrc.includes('Early Failure Warning'), 'SmartHealthTab must display early failure warnings');
  assert.ok(smartSrc.includes('NVMe / SSD Operating Temperature'), 'SmartHealthTab must display NVMe temperatures');

  const navSrc = fs.readFileSync(path.join(ROOT, 'src', 'components', 'Navigation.jsx'), 'utf8');
  assert.ok(navSrc.includes("id: 'smart'"), 'Navigation must expose SSD / NVMe SMART tab');

  const appSrc = fs.readFileSync(path.join(ROOT, 'src', 'App.jsx'), 'utf8');
  assert.ok(appSrc.includes("activeTab === 'smart'") && appSrc.includes('<SmartHealthTab'), 'App.jsx must route activeTab === smart to SmartHealthTab');
});

test('Stage 14: telemetry_native.cs implements PresentMon-style no-op filtering and per-SwapChain lock', () => {
  const nativeCs = fs.readFileSync(path.join(ROOT, 'electron', 'engines', 'telemetry_native.cs'), 'utf8');
  assert.ok(nativeCs.includes('DXGI_PRESENT_TEST'), 'telemetry_native.cs must filter DXGI_PRESENT_TEST');
  assert.ok(nativeCs.includes('DXGI_PRESENT_DO_NOT_SEQUENCE'), 'telemetry_native.cs must filter DXGI_PRESENT_DO_NOT_SEQUENCE');
  assert.ok(nativeCs.includes('AcceptSwapChain'), 'telemetry_native.cs must lock onto dominant SwapChain per PID');
});
