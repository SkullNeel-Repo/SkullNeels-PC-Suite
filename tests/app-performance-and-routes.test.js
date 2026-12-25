const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { pathToFileURL } = require('node:url');

const ROOT = path.resolve(__dirname, '..');

function readRepoFile(relPath) {
  return fs.readFileSync(path.join(ROOT, relPath), 'utf8');
}

const VALID_TABS_AND_SUBTABS = {
  overview: new Set(['cockpit', 'hardware', 'triage', null]),
  cleaner: new Set(['general', 'system', 'browser', null]),
  storage: new Set(['visualizer', 'largefiles', 'duplicates', 'shortcuts', 'captures', null]),
  smart: new Set([null]),
  optimizer: new Set(['memory', 'startup', 'services', 'debloaters', null]),
  browsers: new Set(['optimizer', 'extensions', null]),
  gaming: new Set(['ultra', 'hudstyles', 'profiles', 'framepacing', 'benchmark', 'latency', 'history', 'workprofiles', null]),
  appstore: new Set(['browse', 'updates', 'uninstall', null]),
  apps: new Set(['scheduler', null]),
  network: new Set(['sockets', 'dns', 'lan', 'route', 'repair', 'wifi', null]),
  speedtest: new Set([null]),
  security: new Set(['checkpoints', null])
};

test('All SEARCH_CATALOG navigate entries resolve to valid tabs and valid sub-tabs', async () => {
  const catalogSrc = readRepoFile('src/utils/searchCatalog.js');
  const mod = await import(`data:text/javascript;base64,${Buffer.from(catalogSrc, 'utf8').toString('base64')}`);
  assert.ok(Array.isArray(mod.SEARCH_CATALOG) && mod.SEARCH_CATALOG.length >= 30);

  for (const item of mod.SEARCH_CATALOG) {
    if (item.kind !== 'navigate') continue;
    const validSubs = VALID_TABS_AND_SUBTABS[item.tab];
    assert.ok(validSubs, `SEARCH_CATALOG entry "${item.id}" references invalid tab "${item.tab}"`);
    assert.ok(
      validSubs.has(item.subTab ?? null),
      `SEARCH_CATALOG entry "${item.id}" references invalid subTab "${item.subTab}" for tab "${item.tab}"`
    );
  }

  // Regression assertions for previously broken routes
  const byId = new Map(mod.SEARCH_CATALOG.map((e) => [e.id, e]));
  assert.deepEqual(
    { tab: byId.get('feat:dns-doh-leak')?.tab, subTab: byId.get('feat:dns-doh-leak')?.subTab },
    { tab: 'network', subTab: 'dns' }
  );
  assert.deepEqual(
    { tab: byId.get('feat:nextdns-autorefresh')?.tab, subTab: byId.get('feat:nextdns-autorefresh')?.subTab },
    { tab: 'network', subTab: 'dns' }
  );
  assert.deepEqual(
    { tab: byId.get('feat:gaming-ultra')?.tab, subTab: byId.get('feat:gaming-ultra')?.subTab },
    { tab: 'gaming', subTab: 'ultra' }
  );
  assert.deepEqual(
    { tab: byId.get('feat:game-profiles')?.tab, subTab: byId.get('feat:game-profiles')?.subTab },
    { tab: 'gaming', subTab: 'profiles' }
  );
  assert.deepEqual(
    { tab: byId.get('feat:frame-time-graph')?.tab, subTab: byId.get('feat:frame-time-graph')?.subTab },
    { tab: 'gaming', subTab: 'framepacing' }
  );
  assert.deepEqual(
    { tab: byId.get('feat:hibernation')?.tab, subTab: byId.get('feat:hibernation')?.subTab },
    { tab: 'optimizer', subTab: 'debloaters' }
  );

  assert.equal(mod.searchCatalog('game profiles')[0]?.subTab, 'profiles');
  assert.equal(mod.searchCatalog('frame time')[0]?.subTab, 'framepacing');
  assert.equal(mod.searchCatalog('dns leak')[0]?.tab, 'network');
  assert.equal(mod.searchCatalog('dns leak')[0]?.subTab, 'dns');
});

test('All PALETTE_STATIC_ENTRIES navigate entries resolve to valid tabs and valid sub-tabs', async () => {
  const mod = await import(pathToFileURL(path.join(ROOT, 'src/utils/commandPalette.mjs')).href);
  assert.ok(Array.isArray(mod.PALETTE_STATIC_ENTRIES) && mod.PALETTE_STATIC_ENTRIES.length >= 30);

  for (const item of mod.PALETTE_STATIC_ENTRIES) {
    if (item.kind !== 'navigate') continue;
    const validSubs = VALID_TABS_AND_SUBTABS[item.tab];
    assert.ok(validSubs, `PALETTE_STATIC_ENTRIES entry "${item.id}" references invalid tab "${item.tab}"`);
    assert.ok(
      validSubs.has(item.subTab ?? null),
      `PALETTE_STATIC_ENTRIES entry "${item.id}" references invalid subTab "${item.subTab}" for tab "${item.tab}"`
    );
  }

  const byId = new Map(mod.PALETTE_STATIC_ENTRIES.map((e) => [e.id, e]));
  assert.equal(byId.get('nav:network-dns')?.tab, 'network');
  assert.equal(byId.get('nav:network-dns')?.subTab, 'dns');
  assert.equal(byId.get('nav:gaming-profiles')?.tab, 'gaming');
  assert.equal(byId.get('nav:gaming-profiles')?.subTab, 'profiles');
  assert.equal(byId.get('nav:gaming-framepacing')?.tab, 'gaming');
  assert.equal(byId.get('nav:gaming-framepacing')?.subTab, 'framepacing');
});

test('All SUITE_KNOWLEDGE_CORPUS semantic routes resolve to valid tabs and sub-tabs', async () => {
  const mod = await import(pathToFileURL(path.join(ROOT, 'src/utils/semanticMatch.mjs')).href);
  for (const item of mod.SUITE_KNOWLEDGE_CORPUS) {
    const validSubs = VALID_TABS_AND_SUBTABS[item.route];
    assert.ok(validSubs, `SUITE_KNOWLEDGE_CORPUS "${item.id}" references invalid route "${item.route}"`);
    assert.ok(
      validSubs.has(item.subTab ?? null),
      `SUITE_KNOWLEDGE_CORPUS "${item.id}" references invalid subTab "${item.subTab}" for route "${item.route}"`
    );
  }
  const byId = new Map(mod.SUITE_KNOWLEDGE_CORPUS.map((e) => [e.id, e]));
  assert.equal(byId.get('crash-doctor')?.subTab, 'triage');
  assert.equal(byId.get('disk-smart-health')?.route, 'smart');
});

test('Electron main process gates renderer telemetry IPC on window visibility and pauses on powerMonitor suspend/lock', () => {
  const mainSrc = readRepoFile('electron/main.js');
  assert.match(mainSrc, /powerMonitor/);
  assert.match(mainSrc, /function isMainWindowVisible\(\)/);
  assert.match(mainSrc, /backgroundThrottling:\s*true/);
  assert.match(mainSrc, /powerMonitor\?\.on\?\.\('suspend'/);
  assert.match(mainSrc, /powerMonitor\?\.on\?\.\('lock-screen'/);
  assert.match(mainSrc, /powerMonitor\?\.on\?\.\('resume'/);
  assert.match(mainSrc, /powerMonitor\?\.on\?\.\('unlock-screen'/);
  assert.match(mainSrc, /if \(!isMainWindowVisible\(\)\) return;[\s\S]{0,260}?try \{\s*mainWindow\.webContents\.send\('network:liveBandwidth'/);
  assert.match(mainSrc, /if \(!isMainWindowVisible\(\)\) return;[\s\S]{0,600}?try \{\s*mainWindow\.webContents\.send\('system:hardwareStats'/);
  assert.match(mainSrc, /if \(overlay\.isOverlayVisible\?\.\(\)\)/);
});

test('Renderer eliminates log re-render storms, preloads lazy tabs on idle, and deadbands ambient pointer tracking', () => {
  const appSrc = readRepoFile('src/App.jsx');
  assert.match(appSrc, /function ConnectedLogDrawer/);
  assert.match(appSrc, /IDLE_PRELOAD_QUEUE/);
  assert.match(appSrc, /requestIdleCallback/);
  assert.match(appSrc, /function TabLoadingSkeleton/);
  assert.doesNotMatch(appSrc, /navigateTo\('security',\s*'dns'\)/);
  assert.match(appSrc, /navigateTo\('network',\s*'dns'\)/);

  const backdropSrc = readRepoFile('src/components/ThemeSignatureBackdrop.jsx');
  assert.match(backdropSrc, /document\.hasFocus/);
  assert.match(backdropSrc, /lastCommitTs/);

  const themeCtxSrc = readRepoFile('src/context/ThemeContext.jsx');
  assert.match(themeCtxSrc, /useMemo/);

  const cssSrc = readRepoFile('src/index.css');
  assert.match(cssSrc, /\.chrono-plate \.chrono-plate\s*\{\s*backdrop-filter:\s*none;/);
  assert.match(cssSrc, /contain:\s*layout style;/);
});
