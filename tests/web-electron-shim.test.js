const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { pathToFileURL } = require('node:url');

const ROOT = path.resolve(__dirname, '..');

async function loadShim() {
  const modUrl = pathToFileURL(path.join(ROOT, 'src', 'utils', 'webElectronShim.mjs')).href;
  return import(modUrl);
}

test('webElectronShim exposes 1:1 parity with every method in electron/preload.js', async () => {
  const { createWebElectronAPI } = await loadShim();
  const api = createWebElectronAPI();

  const preloadSrc = fs.readFileSync(path.join(ROOT, 'electron', 'preload.js'), 'utf8');
  const methodMatches = [...preloadSrc.matchAll(/^\s{2}([a-zA-Z0-9_]+):\s*\(/gm)].map((m) => m[1]);
  assert.ok(methodMatches.length > 80, `Expected >80 preload methods, found ${methodMatches.length}`);

  const missing = methodMatches.filter((name) => typeof api[name] !== 'function');
  assert.deepEqual(missing, [], `Missing methods in webElectronShim: ${missing.join(', ')}`);
});

test('installWebElectronShim activates only when window.electronAPI is absent', async () => {
  const { installWebElectronShim } = await loadShim();

  const fakeWin = {};
  assert.equal(installWebElectronShim(fakeWin), true);
  assert.equal(fakeWin.electronAPI.__isWebPreviewShim, true);

  const realBridge = { getAppVersion: async () => 'v9.9.9' };
  const electronWin = { electronAPI: realBridge };
  assert.equal(installWebElectronShim(electronWin), false);
  assert.equal(electronWin.electronAPI, realBridge);
});

test('webElectronShim interactive state mutations update underlying state cleanly', async () => {
  const { createWebElectronAPI } = await loadShim();
  const api = createWebElectronAPI();

  // RAM trim reduces usedMemGB
  const beforeStats = await api.getSystemStats();
  const trimRes = await api.flushRamWorkingSet();
  const afterStats = await api.getSystemStats();
  assert.equal(trimRes.success, true);
  assert.ok(afterStats.usedMemGB < beforeStats.usedMemGB, 'RAM trim should reduce usedMemGB');

  // DNS apply & revert
  await api.setDns('Ethernet', ['9.9.9.9', '149.112.112.112'], [], { dohTemplate: 'https://dns.quad9.net/dns-query' });
  const curDns = await api.getCurrentDns('Ethernet');
  assert.deepEqual(curDns.ipv4, ['9.9.9.9', '149.112.112.112']);
  await api.revertToDefaultDns('Ethernet');
  const revertedDns = await api.getCurrentDns('Ethernet');
  assert.deepEqual(revertedDns.ipv4, []);

  // Debloater toggle + Config Ledger rollback
  await api.setDebloaterTweak('disable_bing_search', true);
  const tweaks = await api.getDebloaterTweaks();
  assert.equal(tweaks.find((t) => t.id === 'disable_bing_search')?.isApplied, true);
  const ledgerBefore = await api.getSuiteConfigLedger();
  assert.ok(ledgerBefore.entries.some((e) => e.id === 'debloat:disable_bing_search' && !e.reverted));
  await api.revertLedgerEntry('debloat:disable_bing_search');
  const ledgerAfter = await api.getSuiteConfigLedger();
  assert.equal(ledgerAfter.entries.find((e) => e.id === 'debloat:disable_bing_search')?.reverted, true);

  // Theme & overlay toggles
  assert.equal(await api.setAppTheme('arctic-frost'), 'arctic-frost');
  assert.equal(await api.getAppTheme(), 'arctic-frost');
  assert.equal(await api.toggleStatsOverlay(true), true);
  assert.equal(await api.getOverlayState(), true);
});

test('package.json dev script targets full-stack Vite server on port 3000 without spawning Electron', () => {
  const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
  const serverSrc = fs.readFileSync(path.join(ROOT, 'server.ts'), 'utf8');
  assert.match(pkg.scripts.dev, /server\.ts/);
  assert.doesNotMatch(pkg.scripts.dev, /electron/);
  assert.match(serverSrc, /PORT\s*=\s*Number\(process\.env\.PORT\s*\|\|\s*3000\)/);
  assert.match(serverSrc, /vite\.middlewares/);
  assert.match(pkg.scripts['dev:electron'], /electron/);
});
