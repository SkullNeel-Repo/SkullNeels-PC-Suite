const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');

test('Header renders permanent Lightbulb App Guide button wired to onOpenGuide', () => {
  const header = fs.readFileSync(path.join(root, 'src/components/Header.jsx'), 'utf8');
  assert.match(header, /\bLightbulb\b/, 'Header must import/render Lightbulb icon');
  assert.match(header, /data-testid="header-guide-bulb"/, 'Header bulb must expose stable test id');
  assert.match(header, /onClick=\{onOpenGuide\}/, 'Header bulb must trigger onOpenGuide');
  const app = fs.readFileSync(path.join(root, 'src/App.jsx'), 'utf8');
  assert.match(app, /onOpenGuide=\{handleOpenGuide\}/, 'App.jsx must wire onOpenGuide to Header');
  assert.match(app, /lazy\(loadAppGuideModal\)/, 'AppGuideModal should stay lazy-loaded');
});

test('AppGuideModal is a non-modal spotlight coachmark tour covering all 11 sections with zero duplicates', () => {
  const guide = fs.readFileSync(path.join(root, 'src/components/AppGuideModal.jsx'), 'utf8');
  assert.match(guide, /Skip Guide/, 'Guide must offer an explicit Skip Guide action');
  assert.match(guide, /e\.key === 'Escape'/, 'Guide must close/skip on Escape');
  assert.match(guide, /e\.key === 'ArrowRight'/, 'Guide must support ArrowRight navigation');
  assert.match(guide, /e\.key === 'ArrowLeft'/, 'Guide must support ArrowLeft navigation');
  assert.match(guide, /<dialog[\s\S]*aria-labelledby="app-guide-title"/, 'Guide must use accessible native dialog');
  assert.match(guide, /aria-modal="false"/, 'Spotlight coachmark must be non-modal (not a blocking popup)');
  assert.match(guide, /sn-tour-spotlight-mask/, 'Spotlight tour must render live SVG cutout mask');
  assert.match(guide, /Alt\+Shift\+P/, 'Guide must document real HUD hotkey Alt+Shift+P');
  assert.doesNotMatch(guide, /Alt\+Shift\+O/, 'Guide must not contain wrong Alt+Shift+O hotkey');

  const ids = [...guide.matchAll(/^\s{4}id:\s*'([^']+)'/gm)].map((m) => m[1]);
  assert.equal(new Set(ids).size, ids.length, 'GUIDE_STEPS ids must be unique');

  const nav = fs.readFileSync(path.join(root, 'src/components/Navigation.jsx'), 'utf8');
  assert.match(nav, /data-tour=\{tab\.id\}/, 'Navigation items must expose data-tour attribute for spotlight anchoring');
  const navIds = [...nav.matchAll(/\{\s*id:\s*'([^']+)',\s*icon:/g)].map((m) => m[1]);
  assert.equal(new Set(navIds).size, navIds.length, 'Navigation tab ids must have no duplicates');
  for (const tabId of navIds) {
    assert.ok(ids.includes(tabId), `AppGuideModal must cover Navigation tab "${tabId}"`);
    assert.match(guide, new RegExp(`\\[data-tour="${tabId}"\\]`), `Guide must spotlight [data-tour="${tabId}"]`);
  }
  const guideNavOrder = ids.filter((id) => id !== 'welcome');
  assert.deepEqual(
    guideNavOrder,
    navIds,
    'GUIDE_STEPS order (after welcome) must exactly match Navigation.jsx NAV_SECTIONS order'
  );
  const browsersStepMatch = guide.match(/id:\s*'browsers'[\s\S]*?group:\s*'([^']+)'/);
  assert.ok(browsersStepMatch, 'GUIDE_STEPS must include browsers step');
  assert.equal(browsersStepMatch[1], 'Performance & Gaming', 'browsers step must match Navigation group "Performance & Gaming"');
});

test('App.jsx mounts each activeTab exactly once and hubs derive valid subtabs from single source of truth', () => {
  const app = fs.readFileSync(path.join(root, 'src/App.jsx'), 'utf8');
  const tabMounts = [...app.matchAll(/activeTab === '([^']+)' &&/g)].map((m) => m[1]);
  assert.equal(new Set(tabMounts).size, tabMounts.length, `Duplicate activeTab mounts found: ${tabMounts.join(', ')}`);

  const gaming = fs.readFileSync(path.join(root, 'src/tabs/GamingHubTab.jsx'), 'utf8');
  assert.match(gaming, /VALID_GAMING_SUBTABS = new Set\(GAMING_SUBTABS\.map/, 'GamingHubTab must derive valid subtabs from GAMING_SUBTABS');
  assert.doesNotMatch(gaming, /<Suspense fallback=\{null\}>/, 'GamingHubTab lazy panels must provide a visible loading fallback');

  const cleaner = fs.readFileSync(path.join(root, 'src/tabs/CleanerHub.jsx'), 'utf8');
  assert.match(cleaner, /VALID_CLEANER_TABS = new Set\(CLEANER_TABS\.map/, 'CleanerHub must derive valid subtabs from CLEANER_TABS');
});
