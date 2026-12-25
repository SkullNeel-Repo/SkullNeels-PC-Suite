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
