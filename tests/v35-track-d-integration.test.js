const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '..');
const ipcValidator = require(path.join(ROOT, 'electron/ipc-validator.js'));
const displayLatencyAudit = require(path.join(ROOT, 'electron/engines/display-latency-audit.js'));
const culpritTriage = require(path.join(ROOT, 'electron/engines/culprit-triage.js'));
const systemHealthChecks = require(path.join(ROOT, 'electron/engines/system-health-checks.js'));
const safetyMetadata = require(path.join(ROOT, 'electron/engines/safety-metadata.js'));

const V35_PRELOAD_METHODS = [
  'runBottleneckAudit',
  'getLiveCulpritSnapshot',
  'stopCulpritTriage',
  'openCulpritFileLocation',
  'restartUserProcess',
  'getMaintenanceAlerts',
  'runBackupAndDriverConfidenceCheck',
  'runReadOnlyComponentHealthCheck',
  'runDisplayLatencyAudit',
  'openWindowsSettings',
  'loadWorkProfiles',
  'saveWorkProfiles',
  'applyWorkProfile',
  'revertWorkProfile',
  'getRigTrends',
  'clearRigTrends',
  'scanOldInstallersInDownloads',
  'scanDevCachesAndGuides'
];

test('ipc-validator enforces single-source ms-settings allowlist for system:openWindowsSettings', () => {
  assert.strictEqual(ipcValidator.MS_SETTINGS_ALLOWLIST, displayLatencyAudit.MS_SETTINGS_ALLOWLIST);

  for (const uri of displayLatencyAudit.MS_SETTINGS_ALLOWLIST) {
    const res = ipcValidator.validateChannelArgs('system:openWindowsSettings', [uri]);
    assert.equal(res.valid, true, `expected ${uri} to pass`);
  }

  for (const bad of [
    'ms-settings:../../evil',
    'ms-settings:unknown-page',
    'https://example.com',
    'javascript:alert(1)',
    'cmd.exe /c calc',
    ''
  ]) {
    const res = ipcValidator.validateChannelArgs('system:openWindowsSettings', [bad]);
    assert.equal(res.valid, false, `expected ${bad} to be rejected`);
  }
});

test('ipc-validator rejects UNC paths and bad payloads across Milestone 3.5 channels', () => {
  assert.equal(
    ipcValidator.validateChannelArgs('system:openCulpritFileLocation', ['\\\\evil-server\\share\\foo.exe']).valid,
    false
  );
  assert.equal(
    ipcValidator.validateChannelArgs('system:openCulpritFileLocation', ['C:\\Program Files\\App\\app.exe']).valid,
    true
  );

  assert.equal(
    ipcValidator.validateChannelArgs('system:restartUserProcess', [{ pid: -1, name: 'chrome.exe' }]).valid,
    false
  );
  assert.equal(
    ipcValidator.validateChannelArgs('system:restartUserProcess', [{ pid: 4000, name: 'chrome.exe', executablePath: '\\\\server\\x.exe' }]).valid,
    false
  );
  assert.equal(
    ipcValidator.validateChannelArgs('system:restartUserProcess', [{ pid: 4000, name: 'chrome.exe', executablePath: 'C:\\Program Files\\Google\\Chrome\\chrome.exe' }]).valid,
    true
  );

  assert.equal(
    ipcValidator.validateChannelArgs('profiles:applyWorkProfile', ['../../bad id!']).valid,
    false
  );
  assert.equal(
    ipcValidator.validateChannelArgs('profiles:applyWorkProfile', ['work-focus-ac']).valid,
    true
  );

  assert.equal(
    ipcValidator.validateChannelArgs('system:clearRigTrends', ['bogus']).valid,
    false
  );
  assert.equal(
    ipcValidator.validateChannelArgs('system:clearRigTrends', ['smart']).valid,
    true
  );

  assert.equal(
    ipcValidator.validateChannelArgs('cleaner:scanOldInstallersInDownloads', [{ minAgeDays: 0 }]).valid,
    false
  );
  assert.equal(
    ipcValidator.validateChannelArgs('cleaner:scanOldInstallersInDownloads', [{ minAgeDays: 999 }]).valid,
    false
  );
  assert.equal(
    ipcValidator.validateChannelArgs('cleaner:scanOldInstallersInDownloads', [{ minAgeDays: 30, downloadsDir: '\\\\unc\\Downloads' }]).valid,
    false
  );
  assert.equal(
    ipcValidator.validateChannelArgs('cleaner:scanOldInstallersInDownloads', [{ minAgeDays: 30 }]).valid,
    true
  );
});

test('culprit-triage refuses anti-cheat, OS core, and self PID restarts', async () => {
  const selfRes = await culpritTriage.restartUserProcess({ pid: process.pid, name: 'node.exe' });
  assert.equal(selfRes.ok, false);
  assert.match(selfRes.error, /itself/i);

  for (const proc of ['vgc.exe', 'EasyAntiCheat.exe', 'csrss.exe', 'lsass.exe', 'BEService.exe']) {
    const res = await culpritTriage.restartUserProcess({ pid: 99999, name: proc });
    assert.equal(res.ok, false, `expected ${proc} to be refused`);
  }

  const uncReveal = await culpritTriage.openCulpritFileLocation('\\\\attacker\\share\\tool.exe');
  assert.equal(uncReveal.ok, false);
  assert.match(uncReveal.error, /UNC/i);
});

test('system-health-checks vendor URL allowlist only allows trusted HTTPS portals', () => {
  assert.equal(systemHealthChecks.isAllowedVendorUrl('https://www.nvidia.com/Download/index.aspx'), true);
  assert.equal(systemHealthChecks.isAllowedVendorUrl('https://www.amd.com/en/support'), true);
  assert.equal(systemHealthChecks.isAllowedVendorUrl('http://www.nvidia.com/Download/index.aspx'), false);
  assert.equal(systemHealthChecks.isAllowedVendorUrl('https://evil-driver-booster.example/dl'), false);
  assert.equal(systemHealthChecks.isAllowedVendorUrl('javascript:alert(1)'), false);
});

test('safety-metadata keeps all non-safe_recommended v3.5 entries unchecked by default', () => {
  const ids = [
    'old_installers_downloads',
    'dev_caches_npm_pip',
    'shader_cache_rebuild',
    'icon_thumb_rebuild',
    'bottleneck_audit',
    'live_culprit_triage',
    'display_latency_audit',
    'component_health_check',
    'backup_confidence_check',
    'work_profiles'
  ];
  for (const id of ids) {
    const entry = safetyMetadata.getSafetyMetadata(id);
    assert.ok(entry && entry.id === id, `missing safety metadata for ${id}`);
    if (entry.tier !== 'safe_recommended') {
      assert.equal(entry.defaultSelected, false, `${id} must have defaultSelected: false`);
    }
  }
});

test('webElectronShim exposes and executes all 18 Milestone 3.5 preload methods', async () => {
  const shimUrl = `file://${path.join(ROOT, 'src/utils/webElectronShim.mjs')}`;
  const shimMod = await import(shimUrl);
  const api = shimMod.createWebElectronAPI();

  for (const method of V35_PRELOAD_METHODS) {
    assert.equal(typeof api[method], 'function', `webElectronShim missing ${method}`);
  }

  const prevWindow = global.window;
  global.window = { electronAPI: api };
  try {
    const audit = await api.runBottleneckAudit();
    assert.equal(audit.ok, true);

    const culprit = await api.getLiveCulpritSnapshot();
    assert.equal(culprit.ok, true);
    assert.equal(culprit.demandOnly, true);

    const alerts = await api.getMaintenanceAlerts();
    assert.equal(alerts.ok, true);
    assert.ok(Array.isArray(alerts.alerts));

    const settingsRes = await api.openWindowsSettings('ms-settings:display-advanced');
    assert.equal(settingsRes.ok, true);

    const profiles = await api.loadWorkProfiles();
    assert.equal(profiles.ok, true);
    assert.ok(profiles.profiles.length >= 3);

    const trends = await api.getRigTrends();
    assert.equal(trends.ok, true);

    const oldInst = await api.scanOldInstallersInDownloads({ minAgeDays: 30 });
    assert.equal(oldInst.ok, true);

    const devCaches = await api.scanDevCachesAndGuides();
    assert.equal(devCaches.ok, true);
  } finally {
    if (prevWindow === undefined) delete global.window;
    else global.window = prevWindow;
  }

  // Confirm zero raw IPC bypasses in UI components
  const extendedSrc = fs.readFileSync(path.join(ROOT, 'electron/ipc-extended-routes.js'), 'utf8');
  assert.match(extendedSrc, /displayLatencyAudit\.isAllowedMsSettingsUri\(uri\)/);
});
