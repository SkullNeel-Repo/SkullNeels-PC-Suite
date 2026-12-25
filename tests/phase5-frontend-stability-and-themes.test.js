'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '..');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

test('Phase 5: WindowsDebloaterTab filters Apply All strictly to safe_recommended', () => {
  const src = read('src/tabs/WindowsDebloaterTab.jsx');
  assert.match(src, /resolveTweakSafety\(d\)\.tier === 'safe_recommended'/);
  assert.match(src, /Array\.isArray\(updated\)/);
  assert.match(src, /onClick=\{\(\) => loadDebloaters\(true\)\}/);
});

test('Phase 5: useNetworkTroubleshooter guards checkpoint failure, stale closure, and memoizes filteredConnections', () => {
  const src = read('src/hooks/useNetworkTroubleshooter.js');
  assert.match(src, /includeListeningRef/);
  assert.match(src, /connSeqRef/);
  assert.match(src, /if\s*\(res\?\.success\)/);
  assert.match(src, /const filteredConnections = useMemo\(/);
});

test('Phase 5: App.jsx shell stability & missing route aliases', () => {
  const app = read('src/App.jsx');
  assert.match(app, /lan:\s*\['network',\s*'lan'\]/);
  assert.match(app, /captures:\s*\['storage',\s*'captures'\]/);
  assert.match(app, /isNetOverlayEnabledRef/);
  assert.doesNotMatch(app, /setTraySettings\(prev => \{[\s\S]{0,160}handleUpdateTraySetting/);
  const palette = read('src/utils/commandPalette.mjs');
  assert.match(palette, /id:\s*'nav:network-lan'/);
  assert.match(palette, /id:\s*'nav:storage-captures'/);
});

test('Phase 5: Semantic CSS tokens defined cleanly without !important in index.css', () => {
  const css = read('src/index.css');
  for (const cls of ['.sn-track', '.sn-tone-success', '.sn-tone-info', '.sn-tone-warn', '.sn-tone-danger', '.sn-tone-neutral']) {
    assert.ok(css.includes(cls), `Missing semantic class ${cls} in src/index.css`);
  }
  const blockStart = css.indexOf('/* Semantic progress bar tracks & status tones');
  assert.ok(blockStart > -1);
  const block = css.slice(blockStart, blockStart + 2500);
  assert.doesNotMatch(block, /!important/);
});

test('Phase 5: Modals migrated to native <dialog> / portal with accessibility fixes', () => {
  for (const rel of [
    'src/components/ConflictModal.jsx',
    'src/components/SafetyCheckpointModal.jsx',
    'src/components/dns/DnsProfileModal.jsx',
    'src/components/RevoUninstallerModal.jsx',
    'src/components/ActionExecutionModal.jsx',
    'src/components/UpdateModal.jsx',
    'src/components/CommandPaletteModal.jsx'
  ]) {
    const src = read(rel);
    assert.match(src, /<dialog\b/, `${rel} must use native <dialog>`);
  }

  const updateModal = read('src/components/UpdateModal.jsx');
  assert.match(updateModal, /closedby=\{downloading \? 'none' : 'any'\}/);
  assert.match(updateModal, /addEventListener\('cancel'/);
  assert.doesNotMatch(updateModal, /<h1\b/);

  const cmdPalette = read('src/components/CommandPaletteModal.jsx');
  assert.doesNotMatch(cmdPalette, /<h1\b/);

  const browse = read('src/components/appstore/AppStoreBrowsePanel.jsx');
  assert.match(browse, /createPortal\(/);
  assert.match(browse, /SafetyTierBadge/);

  const wifi = read('src/components/tools/WifiKeysPanel.jsx');
  assert.match(wifi, /col-span-full/);

  const dnsModal = read('src/components/dns/DnsProfileModal.jsx');
  assert.match(dnsModal, /useId\(/);
  assert.match(dnsModal, /htmlFor=/);

  const frameTime = read('src/components/optimizer/FrameTimeAnalyticsCard.jsx');
  assert.match(frameTime, /useId\(/);
  assert.doesNotMatch(frameTime, /id="ftFillGrad"/);

  const emblem = read('src/components/ThemeSignatureEmblem.jsx');
  assert.match(emblem, /useId\(/);
});

test('Phase 5: State, timer, validation, and safe-deletion guards', () => {
  const gp = read('src/components/optimizer/GameProfilesPanel.jsx');
  assert.match(gp, /powerPlan:\s*'unchanged'/);
  assert.match(gp, /gamingUltraMode:\s*false/);
  assert.doesNotMatch(gp, /disengageActiveProfile/);
  assert.match(gp, /crypto\.randomUUID/);

  const sched = read('src/hooks/useSchedulerTool.js');
  assert.match(sched, /\^?\(\[01\]\\d\|2\[0-3\]\):\[0-5\]\\d\$/);

  const storage = read('src/hooks/useStorageTools.js');
  assert.doesNotMatch(storage, /deleteFilePermanently\?\.\(/);

  const dns = read('src/hooks/useDnsChanger.js');
  assert.match(dns, /const previousList = customProfiles;/);
  assert.doesNotMatch(dns, /const ipv6Re = \/\^\[0-9a-fA-F:\]\+\$\/;/);

  const revo = read('src/hooks/useRevoUninstaller.js');
  assert.match(revo, /requestAnimationFrame/);
  assert.match(revo, /scanRes\.success === false/);

  const safety = read('src/hooks/useSafetyAndRig.js');
  assert.match(safety, /if \(rigPromise === currentPromise\)/);

  const modalCtx = read('src/context/ActionModalContext.jsx');
  assert.match(modalCtx, /timers\.values\(\)/);

  const ram = read('src/components/CircularRamInstrument.jsx');
  assert.match(ram, /flushTimerRef/);

  const disk = read('src/components/tools/DiskVisualizerPanel.jsx');
  assert.match(disk, /shareSum > 1 \? 1 \/ shareSum : 1/);
  assert.match(disk, /onKeyDown=/);
});

test('Phase 5: Badges, SHA-256 copy reconciliation, onClick load args, and webElectronShim cleanup', () => {
  for (const rel of [
    'src/components/tools/GameCapturesPanel.jsx',
    'src/components/appstore/AppStoreBrowsePanel.jsx',
    'src/components/gaming/RigBenchmarkPanel.jsx',
    'src/components/network/LanScannerPanel.jsx',
    'src/components/gaming/HudStyleGallery.jsx',
    'src/components/checkpoints/SuiteProfileBackupCard.jsx'
  ]) {
    const src = read(rel);
    assert.match(src, /<SafetyTierBadge\b/, `${rel} must include a SafetyTierBadge banner`);
  }

  for (const rel of [
    'src/utils/commandPalette.mjs',
    'src/utils/searchCatalog.js',
    'src/utils/actionStageRegistry.mjs',
    'src/hooks/useSafetyAndRig.js'
  ]) {
    const src = read(rel);
    assert.doesNotMatch(src, /\bMD5\b|\bmd5\b/, `${rel} should say SHA-256 to match electron/engines/tools.js`);
  }

  assert.match(read('src/tabs/CheckpointsTab.jsx'), /onClick=\{\(\) => loadCheckpoints\(true\)\}/);
  assert.match(read('src/tabs/OptimisationTab.jsx'), /onClick=\{\(\) => loadOptData\(true\)\}/);

  const pkg = JSON.parse(read('package.json'));
  const shim = read('src/utils/webElectronShim.mjs');
  assert.ok(shim.includes(`const APP_VERSION = '${pkg.version}';`), `webElectronShim APP_VERSION must match package.json (${pkg.version})`);
  assert.doesNotMatch(shim, /disengageActiveProfile/);
  assert.doesNotMatch(shim, /window\.__sn/);
});
