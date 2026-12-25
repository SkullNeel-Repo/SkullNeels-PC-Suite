const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');

const culpritTriage = require('../electron/engines/culprit-triage');
const displayLatency = require('../electron/engines/display-latency-audit');
const systemHealth = require('../electron/engines/system-health-checks');
const cleaner = require('../electron/engines/cleaner');
const safetyMetadata = require('../electron/engines/safety-metadata');

function makeTempDir(prefix) {
  return fs.mkdtempSync(path.join(os.tmpdir(), prefix));
}

test('Track B: culprit-triage ranks top processes, labels friendly names, groups browser RAM, warns conflicts, blocks UNC & anti-cheat restart', async () => {
  const snap = culpritTriage.analyzeCulpritSnapshot([
    { pid: 100, name: 'TiWorker.exe', cpuPercent: 18.5, ramMB: 420, diskMBps: 12.4, path: 'C:\\Windows\\WinSxS\\TiWorker.exe' },
    { pid: 201, name: 'chrome.exe', cpuPercent: 5.2, ramMB: 900, diskMBps: 0.4, path: 'C:\\Program Files\\Google\\Chrome\\chrome.exe' },
    { pid: 202, name: 'chrome.exe', cpuPercent: 3.1, ramMB: 650, diskMBps: 0.1, path: 'C:\\Program Files\\Google\\Chrome\\chrome.exe' },
    { pid: 300, name: 'vgtray.exe', cpuPercent: 0.2, ramMB: 40, diskMBps: 0, path: 'C:\\Program Files\\Riot Vanguard\\vgtray.exe' },
    { pid: 400, name: 'notepad.exe', cpuPercent: 0.5, ramMB: 25, diskMBps: 0, path: '\\\\evil-server\\share\\notepad.exe' }
  ]);

  assert.equal(snap.ok, true);
  assert.equal(snap.demandOnly, true);
  assert.equal(snap.topCpu[0].friendlyName, 'Windows Update Installer');
  assert.equal(snap.browsers[0].browser, 'Google Chrome');
  assert.equal(snap.browsers[0].totalRamMB, 1550);
  assert.ok(snap.conflicts.some((c) => c.id === 'windows-update' && c.warnOnly === true));

  const vgtray = snap.topRam.find((r) => r.name === 'vgtray.exe');
  assert.equal(vgtray.protected, true);
  assert.equal(vgtray.canRestart, false);

  const notepad = snap.topRam.find((r) => r.name === 'notepad.exe');
  assert.equal(notepad.hasUncPath, true);
  assert.equal(notepad.canOpenLocation, false);

  const uncRes = await culpritTriage.openCulpritFileLocation('\\\\server\\share\\file.exe');
  assert.equal(uncRes.ok, false);

  const acRestart = await culpritTriage.restartUserProcess({ pid: 300, name: 'vgtray.exe' });
  assert.equal(acRestart.ok, false);

  const details = culpritTriage.formatCulpritDetailsText(snap.topCpu[0]);
  assert.match(details, /Windows Update Installer/);
  assert.match(details, /PID: 100/);
});

test('Track B: display-latency-audit exports canonical allowlist and reports honest Unavailable fields', () => {
  assert.ok(displayLatency.MS_SETTINGS_ALLOWLIST.includes('ms-settings:display-advanced'));
  assert.equal(displayLatency.isAllowedMsSettingsUri('ms-settings:display-advanced'), true);
  assert.equal(displayLatency.isAllowedMsSettingsUri('ms-settings:evil-hijack'), false);
  assert.equal(displayLatency.isAllowedMsSettingsUri('cmd.exe /c whoami'), false);

  const res = displayLatency.analyzeDisplayLatencyStack({
    currentHz: 60,
    maxHz: 165,
    vrrEnabled: null,
    gameModeEnabled: false,
    hagsEnabled: true,
    mouseSpeed: '1',
    mouseThreshold1: '6',
    mouseThreshold2: '10',
    privacy: { micAllowedApps: ['Discord'], cameraAllowedApps: [], locationEnabled: false }
  });

  assert.equal(res.ok, true);
  assert.equal(res.items.find((i) => i.id === 'display-refresh-rate').status, 'attention');
  assert.equal(res.items.find((i) => i.id === 'vrr-gsync-freesync').valueLabel, 'Unavailable');
  assert.equal(res.items.find((i) => i.id === 'mouse-acceleration').status, 'attention');
  assert.equal(res.items.find((i) => i.id === 'windows-game-mode').status, 'attention');
  assert.equal(res.items.find((i) => i.id === 'hags').status, 'optimal');
});

test('Track B: system-health-checks parses read-only DISM/SFC output, validates vendor URLs, and builds maintenance alerts', async () => {
  const healthy = await systemHealth.runReadOnlyComponentHealthCheck({
    execFn: async (bin) => ({
      stdout: bin === 'dism'
        ? 'No component store corruption detected.'
        : 'Windows Resource Protection did not find any integrity violations.'
    })
  });
  assert.equal(healthy.overall, 'healthy');
  assert.equal(healthy.readOnly, true);

  assert.equal(systemHealth.isAllowedVendorUrl('https://www.nvidia.com/drivers/'), true);
  assert.equal(systemHealth.isAllowedVendorUrl('http://www.nvidia.com/drivers/'), false);
  assert.equal(systemHealth.isAllowedVendorUrl('https://fake-driver-updater.example/setup.exe'), false);

  const alerts = systemHealth.generateMaintenanceAlerts({
    lastRestorePointDaysAgo: 21,
    drives: [{ letter: 'C:', freePct: 11.5 }],
    gpuDriverAgeMonths: 11,
    biosAgeMonths: 14,
    newStartupAppsCount: 2,
    dnsRevertedToIsp: true,
    gameClipsSizeGB: 14.2
  });
  assert.equal(alerts.length, 7);
});

test('Track B: cleaner opt-in Downloads scanner, Dev caches guide, dry-run preview, and safety-metadata invariants', async () => {
  const dir = makeTempDir('sn-v35-clean-');
  try {
    const oldExe = path.join(dir, 'old-setup.exe');
    const newExe = path.join(dir, 'fresh-setup.exe');
    fs.writeFileSync(oldExe, 'x'.repeat(2048));
    fs.writeFileSync(newExe, 'y'.repeat(1024));
    const oldDate = new Date(Date.now() - 45 * 24 * 60 * 60 * 1000);
    fs.utimesSync(oldExe, oldDate, oldDate);

    const scan = await cleaner.scanOldInstallersInDownloads({ downloadsDir: dir, minAgeDays: 30 });
    assert.equal(scan.ok, true);
    assert.equal(scan.defaultSelected, false);
    assert.equal(scan.totalCount, 1);
    assert.equal(scan.items[0].name, 'old-setup.exe');
    assert.equal(scan.items[0].defaultSelected, false);

    const dev = await cleaner.scanDevCachesAndGuides({
      candidates: [{ id: 'npm', label: 'npm Cache', path: path.join(dir, 'missing-npm') }]
    });
    assert.equal(dev.defaultSelected, false);
    assert.equal(dev.wslDockerGuide.readOnly, true);

    const preview = cleaner.buildDryRunPreview(
      [{ path: 'a.iso', sizeBytes: 80 * 1024 * 1024 }, { path: 'b.txt', sizeBytes: 100 }],
      ['HKCU\\Software\\TestApp']
    );
    assert.equal(preview.largeFiles.length, 1);

    const report = cleaner.buildUninstallerLeftoverReport({
      appName: 'SampleApp',
      files: ['C:\\Temp\\sample.log'],
      registryKeys: ['HKCU\\Software\\SampleApp']
    });
    assert.match(report, /SampleApp/);

    // Verify ALL new v3.5 safety-metadata entries enforce strict defaultSelected: false for non-safe_recommended
    const v35Ids = [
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
    for (const id of v35Ids) {
      const meta = safetyMetadata.getSafetyMetadata(id);
      assert.ok(meta, `Missing safety metadata for ${id}`);
      if (meta.tier !== 'safe_recommended') {
        assert.equal(meta.defaultSelected, false, `${id} must have defaultSelected: false`);
      }
    }
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('Track B Hardening: culprit-triage avoids false positive *agent conflicts, verifies realpath, and runs DISM/SFC sequentially', () => {
  const snap = culpritTriage.analyzeCulpritSnapshot([
    { pid: 1001, name: 'ssh-agent.exe', cpuPercent: 5, ramMB: 12 },
    { pid: 1002, name: 'gpg-agent.exe', cpuPercent: 5, ramMB: 14 },
    { pid: 1003, name: 'Agent.exe', cpuPercent: 8, ramMB: 40 }
  ]);
  const conflictPids = snap.conflicts.map((c) => c.pid);
  assert.equal(conflictPids.includes(1001), false, 'ssh-agent must not trigger Battle.net conflict');
  assert.equal(conflictPids.includes(1002), false, 'gpg-agent must not trigger Battle.net conflict');
  assert.equal(conflictPids.includes(1003), true, 'exact Agent.exe should still match Battle.net Update Agent rule');

  const triageSrc = fs.readFileSync(path.join(__dirname, '..', 'electron', 'engines', 'culprit-triage.js'), 'utf8');
  assert.match(triageSrc, /fs\.realpathSync\(check\.path\)/);
  assert.match(triageSrc, /liveBase\s*!==\s*cleanName/);

  const healthSrc = fs.readFileSync(path.join(__dirname, '..', 'electron', 'engines', 'system-health-checks.js'), 'utf8');
  assert.doesNotMatch(healthSrc, /Promise\.all\(\[\s*execFileAsync\(dismBin/);
  assert.match(healthSrc, /SystemRestore/);

  const baSrc = fs.readFileSync(path.join(__dirname, '..', 'electron', 'engines', 'bottleneck-audit.js'), 'utf8');
  assert.match(baSrc, /\$slotSum/);
  assert.match(baSrc, /\$pfAllocSum/);

  const dlaSrc = fs.readFileSync(path.join(__dirname, '..', 'electron', 'engines', 'display-latency-audit.js'), 'utf8');
  assert.match(dlaSrc, /NonPackaged/);
  assert.match(dlaSrc, /AllowAutoGameMode/);
});
