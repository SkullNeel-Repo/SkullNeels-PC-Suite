'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { pathToFileURL } = require('node:url');

const ROOT = path.resolve(__dirname, '..');
const matrix = require(path.join(ROOT, 'electron', 'engines', 'browser-policy-matrix.js'));
const { buildCandidateBrowsers } = require(path.join(ROOT, 'electron', 'engines', 'cleaner-browsers.js'));
const ipcValidator = require(path.join(ROOT, 'electron', 'ipc-validator.js'));

async function loadMjs(relPath) {
  return import(pathToFileURL(path.join(ROOT, relPath)).href);
}

test('buildCandidateBrowsers includes all 11 Chromium and Gecko browsers including Waterfox', () => {
  const list = buildCandidateBrowsers({ LOCALAPPDATA: 'C:\\Users\\Test\\AppData\\Local', APPDATA: 'C:\\Users\\Test\\AppData\\Roaming' });
  const ids = new Set(list.map((b) => b.id));
  for (const expected of ['chrome', 'edge', 'brave', 'vivaldi', 'opera', 'operagx', 'arc', 'firefox', 'waterfox', 'librewolf', 'zen']) {
    assert.ok(ids.has(expected), `Missing browser id: ${expected}`);
  }
});

test('capability matrix enforces honest policy support tiers', () => {
  for (const id of ['chrome', 'edge', 'brave', 'vivaldi']) {
    assert.equal(matrix.getBrowserCapabilities(id).policySupport, 'hkcu_full');
  }
  for (const id of ['firefox', 'waterfox', 'librewolf', 'zen']) {
    assert.equal(matrix.getBrowserCapabilities(id).policySupport, 'gecko_policies');
  }
  for (const id of ['opera', 'operagx', 'arc']) {
    assert.equal(matrix.getBrowserCapabilities(id).policySupport, 'maintenance_only');
    assert.equal(matrix.getBrowserCapabilities(id).policyRoot, null);
  }
});

test('no deprecated or unsafe legacy policies exist in any browser definition', () => {
  for (const id of Object.keys(matrix.BROWSER_CAPABILITIES)) {
    const defs = matrix.getOptimizationDefinitions(id);
    for (const def of defs) {
      if (def.policyKey) {
        assert.equal(
          matrix.isRejectedLegacyPolicy(def.policyKey),
          false,
          `Browser ${id} uses rejected legacy/unsafe policy: ${def.policyKey}`
        );
      }
    }
  }
  assert.equal(matrix.isRejectedLegacyPolicy('HighEfficiencyModeEnabled'), true);
  assert.equal(matrix.isRejectedLegacyPolicy('EfficiencyModeEnabled'), true);
});

test('Safe Balanced and Pro Mode presets classify and diff accurately', () => {
  const chromeSafe = matrix.getPresetTargets('chrome', 'safe_balanced');
  const chromePro = matrix.getPresetTargets('chrome', 'pro');
  assert.equal(chromeSafe.memory_saver_savings, 1);
  assert.equal(chromePro.memory_saver_savings, 2);
  assert.equal(chromeSafe.network_prediction_off, null);
  assert.equal(chromePro.network_prediction_off, 2);
  assert.equal(matrix.classifyBrowserPreset('chrome', chromeSafe), 'safe_balanced');
  assert.equal(matrix.classifyBrowserPreset('chrome', chromePro), 'pro');
  assert.equal(matrix.classifyBrowserPreset('chrome', { ...chromePro, memory_saver_savings: 0 }), 'custom');
  assert.equal(matrix.classifyBrowserPreset('operagx', {}), 'maintenance_only');

  const diff = matrix.computePresetDiff('edge', matrix.getPresetTargets('edge', 'safe_balanced'), 'pro');
  assert.ok(diff.changes.some((c) => c.itemId === 'edge_sleeping_timeout' && c.to === 300));
  assert.ok(diff.changes.some((c) => c.itemId === 'edge_sidebar_off' && c.to === 0));
  assert.equal(diff.requiresClosed, true);
});

test('validateJsonHealth catches corrupt, empty, and non-object configs safely', () => {
  assert.equal(matrix.validateJsonHealth('{"a":1}').valid, true);
  assert.equal(matrix.validateJsonHealth('\uFEFF{"a":1}').valid, true);
  assert.equal(matrix.validateJsonHealth('').valid, false);
  assert.equal(matrix.validateJsonHealth('[]').valid, false);
  assert.equal(matrix.validateJsonHealth('{bad json').valid, false);
});

test('scoreBrowserFaults summarizes severity and reclaimable bytes accurately', () => {
  const s = matrix.scoreBrowserFaults([
    { severity: 'critical', reclaimableBytes: 0, safeAutoFix: true },
    { severity: 'warning', reclaimableBytes: 1000, safeAutoFix: true },
    { severity: 'info', reclaimableBytes: 2500, safeAutoFix: false }
  ]);
  assert.equal(s.totalFaults, 2);
  assert.equal(s.criticalCount, 1);
  assert.equal(s.warningCount, 1);
  assert.equal(s.reclaimableBytes, 3500);
  assert.equal(s.autoFixableCount, 2);
  assert.equal(s.status, 'critical');
});

test('IPC validator enforces strict allowlists on browsers:* channels', () => {
  assert.equal(ipcValidator.validateChannelArgs('browsers:scanAll', []).valid, true);
  assert.equal(ipcValidator.validateChannelArgs('browsers:applyPreset', ['chrome', 'pro', { liveSafeOnly: true }]).valid, true);
  assert.equal(ipcValidator.validateChannelArgs('browsers:applyPreset', ['malware_browser', 'pro']).valid, false);
  assert.equal(ipcValidator.validateChannelArgs('browsers:applyPreset', ['chrome', 'hack']).valid, false);
  assert.equal(ipcValidator.validateChannelArgs('browsers:setToggle', ['edge', 'edge_sleeping_tabs', 1]).valid, true);
  assert.equal(ipcValidator.validateChannelArgs('browsers:setToggle', ['edge', '../bad', 1]).valid, false);
  assert.equal(ipcValidator.validateChannelArgs('browsers:fixFaults', ['chrome', ['chrome:bloat_cache:http']]).valid, true);
  assert.equal(ipcValidator.validateChannelArgs('browsers:fixFaults', ['chrome', ['../../windows/system32']]).valid, false);
  assert.equal(ipcValidator.validateChannelArgs('browsers:closeGracefully', ['chrome', { timeoutMs: 8000, confirmForce: false }]).valid, true);
  assert.equal(ipcValidator.validateChannelArgs('browsers:closeGracefully', ['chrome', { timeoutMs: 999999 }]).valid, false);
});

test('browserViewModel formats metrics, filters browsers, and computes preview deltas cleanly', async () => {
  const {
    formatBytes,
    formatRamMb,
    computeFleetTotals,
    filterBrowsers,
    classifyPresetLocal,
    computePresetDeltaLocal
  } = await loadMjs('src/utils/browserViewModel.mjs');
  const { buildBrowserPreviewSnapshot } = await loadMjs('src/utils/browserPreviewData.mjs');

  assert.equal(formatBytes(0), '0 MB');
  assert.equal(formatBytes(512 * 1024), '512 KB');
  assert.equal(formatBytes(250 * 1024 * 1024), '250 MB');
  assert.equal(formatRamMb(2048), '2.00 GB');

  const snap = buildBrowserPreviewSnapshot();
  const totals = computeFleetTotals(snap.browsers);
  assert.equal(totals.browserCount, snap.browsers.length);
  assert.ok(totals.runningCount >= 1);
  assert.ok(totals.totalRamMb > 0);

  assert.ok(filterBrowsers(snap.browsers, 'gecko').every((b) => b.family === 'gecko'));
  assert.ok(filterBrowsers(snap.browsers, 'running').every((b) => b.isRunning));
  assert.ok(filterBrowsers(snap.browsers, 'policy').every((b) => b.policySupport !== 'maintenance_only'));
  assert.equal(filterBrowsers(snap.browsers, 'all', 'brave').length, 1);

  const chrome = snap.browsers.find((b) => b.id === 'chrome');
  assert.equal(classifyPresetLocal(chrome), 'default');
  const delta = computePresetDeltaLocal(chrome, 'pro');
  assert.ok(delta.items.length > 0);
  assert.equal(delta.requiresClosed, true);
});

test('stale_lock repair enforces strict lock-file allowlist and BrowsersTab uses theme.isLight', () => {
  const engineSrc = fs.readFileSync(path.join(ROOT, 'electron', 'engines', 'browser-optimizer.js'), 'utf8');
  assert.ok(engineSrc.includes('allowedLockNames.has(lockName)'), 'stale_lock repair must validate lockName against allowlist');
  assert.ok(engineSrc.includes('Refused to delete non-allowlisted lock file name'), 'non-allowlisted lock file deletion must fail closed');

  const tabSrc = fs.readFileSync(path.join(ROOT, 'src', 'tabs', 'BrowsersTab.jsx'), 'utf8');
  assert.ok(tabSrc.includes('Boolean(theme?.isLight)'), 'BrowsersTab must derive isLight from theme.isLight');
});

test('browser-optimizer wraps synchronous auditBrowserExtensions in Promise.resolve().then()', () => {
  const engineSrc = fs.readFileSync(path.join(ROOT, 'electron', 'engines', 'browser-optimizer.js'), 'utf8');
  assert.ok(
    engineSrc.includes('Promise.resolve().then(() => extensionsAudit.auditBrowserExtensions()).catch('),
    'auditBrowserExtensions is synchronous and must not be called with bare .catch()'
  );
  assert.ok(
    !engineSrc.includes('extensionsAudit.auditBrowserExtensions().catch('),
    'Bare .catch() on synchronous auditBrowserExtensions throws TypeError'
  );
});

test('browser-optimizer uses configLedger.recordSuiteChange and non-reverted ledger status', async () => {
  const os = require('node:os');
  const engineSrc = fs.readFileSync(path.join(ROOT, 'electron', 'engines', 'browser-optimizer.js'), 'utf8');
  assert.equal(
    engineSrc.includes('configLedger.recordLedgerEntry('),
    false,
    'browser-optimizer must never call non-existent configLedger.recordLedgerEntry'
  );
  assert.equal(
    engineSrc.includes("status === 'active'"),
    false,
    "config-ledger uses status 'modified'/'reverted', never 'active'"
  );
  assert.ok(
    engineSrc.includes('configLedger.recordSuiteChange('),
    'browser-optimizer must record changes via configLedger.recordSuiteChange'
  );
  assert.ok(
    engineSrc.includes("status !== 'reverted'"),
    'browser-optimizer must filter active ledger entries via status !== reverted'
  );

  // Behavioral check against isolated temp userData directory
  const configLedger = require(path.join(ROOT, 'electron', 'engines', 'config-ledger.js'));
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'sn-browser-ledger-'));
  try {
    const rec = await configLedger.recordSuiteChange({
      id: 'browser:brave:memory_saver_savings',
      kind: 'browser_policy',
      target: 'brave:memory_saver_savings',
      label: 'Brave Browser — Memory Saver Aggressiveness',
      category: 'Browsers',
      reversible: true,
      originalState: { browserId: 'brave', itemId: 'memory_saver_savings', value: null },
      currentState: { browserId: 'brave', itemId: 'memory_saver_savings', value: 2 }
    }, tmpDir);
    assert.equal(rec.success, true);
    assert.equal(rec.entry.status, 'modified');
    const ledger = configLedger.getSuiteConfigLedger(tmpDir);
    assert.equal(ledger.entries.filter((e) => e.status !== 'reverted').length, 1);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('browser-optimizer detects auth-blocking policies, code cache bloat, and Brave adblock overlap safely', () => {
  const engineSrc = fs.readFileSync(path.join(ROOT, 'electron', 'engines', 'browser-optimizer.js'), 'utf8');
  assert.ok(engineSrc.includes('POLICY_AUTO_FIX_ALLOWLIST.has(policyKey)'), 'policy_fix must enforce strict allowlist');
  assert.ok(engineSrc.includes('BlockThirdPartyCookies'), 'must detect BlockThirdPartyCookies login conflict');
  assert.ok(engineSrc.includes('bloat_cache:code'), 'must detect bloated V8 code cache');
  assert.ok(engineSrc.includes('adblock_overlap'), 'must flag overlapping Brave third-party adblocker');
});

test('browser-optimizer end-to-end ledger revert, per-item try/catch, and UI safety contracts', async () => {
  const os = require('node:os');
  const engineSrc = fs.readFileSync(path.join(ROOT, 'electron', 'engines', 'browser-optimizer.js'), 'utf8');
  const tabSrc = fs.readFileSync(path.join(ROOT, 'src', 'tabs', 'BrowsersTab.jsx'), 'utf8');
  const drawerSrc = fs.readFileSync(path.join(ROOT, 'src', 'components', 'browsers', 'BrowserInspectorDrawer.jsx'), 'utf8');

  // Engine resilience
  assert.ok(engineSrc.includes('try {\n        const res = await applySingleItem(') || engineSrc.includes('try {\r\n        const res = await applySingleItem('), 'applyBrowserPreset must isolate per-item exceptions');
  assert.ok(engineSrc.includes('allLiveSafePolicyFixes'), 'live-safe policy fixes should run even when browser is open');

  // BrowsersTab error handling & Auto-Fix All contracts
  assert.ok(tabSrc.includes('handleAutoFixAll'), 'BrowsersTab must expose Auto-Fix All handler');
  assert.ok(tabSrc.includes('runPresetBatch'), 'BrowsersTab must run batch presets sequentially');
  assert.ok(tabSrc.includes('(b.health?.autoFixableCount || 0) > 0'), 'Card Fix button must only render when auto-fixable faults exist');
  assert.equal(tabSrc.includes('Promise.all(targets.map('), false, 'Batch presets must not race with Promise.all');

  // Inspector Drawer sync & advisory visibility contracts
  assert.ok(drawerSrc.includes('findingsSignature'), 'Drawer must resync selectedFaultIds when browser or findings change');
  assert.ok(drawerSrc.includes('allFindings.map('), 'Fault Doctor must show both auto-fixable and manual advisory findings');
  assert.ok(drawerSrc.includes('manual review'), 'Advisory findings must be clearly labelled as manual review');

  // End-to-end Gecko user.js ledger write + revert in isolated temp directory
  const configLedger = require(path.join(ROOT, 'electron', 'engines', 'config-ledger.js'));
  const browserOpt = require(path.join(ROOT, 'electron', 'engines', 'browser-optimizer.js'));
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'sn-browser-e2e-'));
  const profileDir = path.join(tmpDir, 'profile');
  fs.mkdirSync(profileDir, { recursive: true });
  const userJsPath = path.join(profileDir, 'user.js');
  const existingPref = 'user_pref("custom.user.setting", true);\n';
  fs.writeFileSync(userJsPath, existingPref, 'utf8');

  try {
    const entry = {
      id: 'browser:firefox:gecko_unload_low_memory',
      kind: 'browser_pref',
      target: 'firefox:gecko_unload_low_memory',
      label: 'Mozilla Firefox — Unload Idle Tabs on Low Memory',
      category: 'Browsers',
      reversible: true,
      originalState: {
        browserId: 'firefox',
        itemId: 'gecko_unload_low_memory',
        profilePath: profileDir,
        prefKey: 'browser.tabs.unloadOnLowMemory',
        value: null
      },
      currentState: {
        browserId: 'firefox',
        itemId: 'gecko_unload_low_memory',
        profilePath: profileDir,
        prefKey: 'browser.tabs.unloadOnLowMemory',
        value: true
      }
    };
    const rec = await configLedger.recordSuiteChange(entry, tmpDir);
    assert.equal(rec.success, true);

    const revRes = await browserOpt.revertBrowserChanges('firefox', { userDataPath: tmpDir });
    assert.equal(revRes.ok, true);
    assert.deepEqual(revRes.reverted, ['browser:firefox:gecko_unload_low_memory']);

    const afterText = fs.readFileSync(userJsPath, 'utf8');
    assert.ok(afterText.includes('custom.user.setting'), 'Revert must preserve unrelated user.js preferences');
    assert.equal(afterText.includes('browser.tabs.unloadOnLowMemory'), false, 'Revert must remove managed preference');

    const afterLedger = configLedger.getSuiteConfigLedger(tmpDir);
    assert.equal(afterLedger.entries.filter((e) => e.status !== 'reverted').length, 0);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('browser-optimizer IPC error & validation hardening across all 11 browsers', () => {
  for (const id of Object.keys(matrix.BROWSER_CAPABILITIES)) {
    for (const preset of ['default', 'safe_balanced', 'pro']) {
      assert.equal(
        ipcValidator.validateChannelArgs('browsers:applyPreset', [id, preset, { liveSafeOnly: true }]).valid,
        true,
        `IPC validation failed for ${id}/${preset}`
      );
    }
    assert.equal(ipcValidator.validateChannelArgs('browsers:revertBrowser', [id]).valid, true);
  }
  assert.equal(ipcValidator.validateChannelArgs('browsers:applyPreset', ['chrome', 'pro', { extra: true }]).valid, true);
  assert.equal(ipcValidator.validateChannelArgs('browsers:applyPreset', ['chrome', 'pro', { liveSafeOnly: 'yes' }]).valid, false);
});
