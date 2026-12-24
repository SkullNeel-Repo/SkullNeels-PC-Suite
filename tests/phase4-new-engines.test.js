const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');

const diskHealth = require('../electron/engines/disk-health');
const batteryHealth = require('../electron/engines/battery-health');
const crashDoctor = require('../electron/engines/crash-doctor');
const gameProfiles = require('../electron/engines/game-profiles');
const hardware = require('../electron/engines/hardware');
const speedtest = require('../electron/engines/speedtest');
const network = require('../electron/engines/network');
const healthWizard = require('../electron/engines/health-wizard');
const profileBackup = require('../electron/engines/profile-backup');
const extensionsAudit = require('../electron/engines/extensions-audit');
const dns = require('../electron/engines/dns');

function makeTempDir(prefix) {
  return fs.mkdtempSync(path.join(os.tmpdir(), prefix));
}

test('Phase 4: disk-health evaluates SMART grades & builds hierarchical WizTree-lite space tree', async () => {
  const healthy = diskHealth.evaluateDiskHealth({
    FriendlyName: 'Samsung 990 PRO',
    MediaType: 'SSD',
    BusType: 'NVMe',
    Size: 2000 * 1024 ** 3,
    HealthStatus: 'Healthy',
    Temperature: 42,
    Wear: 5,
    ReadErrorsTotal: 0,
    WriteErrorsTotal: 0,
    PowerOnHours: 1200
  });
  assert.equal(healthy.grade, 'Healthy');
  assert.equal(healthy.mediaType, 'NVMe');
  assert.equal(healthy.remainingLifePercent, 95);

  const critical = diskHealth.evaluateDiskHealth({
    FriendlyName: 'Old SSD',
    MediaType: 'SSD',
    BusType: 'SATA',
    Size: 500 * 1024 ** 3,
    HealthStatus: 'Warning',
    Temperature: 74,
    Wear: 93,
    ReadErrorsTotal: 12,
    WriteErrorsTotal: 4
  });
  assert.equal(critical.grade, 'Critical');
  assert.match(critical.advisory, /93%/);

  const dir = makeTempDir('sn-tree-');
  try {
    fs.mkdirSync(path.join(dir, 'Games'), { recursive: true });
    fs.writeFileSync(path.join(dir, 'Games', 'big.bin'), Buffer.alloc(10000, 1));
    fs.writeFileSync(path.join(dir, 'small.txt'), Buffer.alloc(2000, 2));

    const res = await diskHealth.analyzeDiskSpaceTree(dir, { maxDepth: 2 });
    assert.equal(res.success, true);
    assert.equal(res.root.sizeBytes, 12000);
    assert.equal(res.root.children[0].name, 'Games');
    assert.ok(res.root.children[0].shareOfRoot > 80);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('Phase 4: battery-health handles desktop (no battery) and laptop wear percentages', () => {
  const desktop = batteryHealth.parseBatteryReportData({ HasBattery: false });
  assert.equal(desktop.hasBattery, false);
  assert.equal(desktop.wearGrade, 'N/A');

  const laptop = batteryHealth.parseBatteryReportData({
    HasBattery: true,
    Name: 'Primary Li-Ion',
    DesignCapacityMwh: 80000,
    FullChargeCapacityMwh: 64000,
    CycleCount: 240,
    ChargePercent: 85,
    BatteryStatus: 2
  });
  assert.equal(laptop.hasBattery, true);
  assert.equal(laptop.healthPercent, 80);
  assert.equal(laptop.wearPercent, 20);
  assert.equal(laptop.wearGrade, 'Good');
  assert.equal(laptop.cycleCount, 240);
});

test('Phase 4: crash-doctor decodes BugCheck/TDR stop codes and analyzes Event Viewer logs', async () => {
  assert.equal(crashDoctor.decodeStopCode('0x124').name, 'WHEA_UNCORRECTABLE_ERROR');
  assert.equal(crashDoctor.decodeStopCode('0x141').name, 'VIDEO_ENGINE_TIMEOUT_DETECTED');
  assert.equal(crashDoctor.decodeStopCode('Event 41', 'Kernel-Power unexpected').name, 'KERNEL_POWER_UNEXPECTED_REBOOT');

  const dir = makeTempDir('sn-dmp-');
  try {
    fs.writeFileSync(path.join(dir, '010126-12345-01.dmp'), Buffer.alloc(2048));
    const report = await crashDoctor.analyzeSystemCrashes({
      minidumpDir: dir,
      runPowerShellFn: async () => ({
        stdout: JSON.stringify([
          { Log: 'System', Id: 1001, Provider: 'BugCheck', TimeCreated: '2026-12-08T10:00:00Z', Message: 'The computer has rebooted from a bugcheck: 0x00000116' },
          { Log: 'Application', Id: 1000, Provider: 'Application Error', TimeCreated: '2026-12-09T09:00:00Z', Message: 'Faulting application name: test.exe, version: 1.0, Faulting module name: ntdll.dll' }
        ])
      })
    });
    assert.equal(report.minidumps.length, 1);
    assert.equal(report.events.length, 2);
    assert.equal(report.events[0].stopName, 'VIDEO_TDR_FAILURE');
    assert.equal(report.events[1].faultingApp, 'test.exe');
    assert.equal(report.events[1].faultingModule, 'ntdll.dll');
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('Phase 4: game-profiles persists atomically, blocks protected anti-cheat names, and matches foreground games read-only', () => {
  const dir = makeTempDir('sn-gp-');
  try {
    const saved = gameProfiles.saveGameProfiles([
      { name: 'CS2', processName: 'cs2.exe', powerPlan: 'ultimate_performance', hudCorner: 'top-left', autoShowHud: true },
      { name: 'Bad', processName: 'vgc.exe', powerPlan: 'high_performance' }
    ], dir);
    assert.equal(saved.success, true);
    assert.equal(saved.profiles.length, 1, 'Protected anti-cheat process must be filtered out');

    const loaded = gameProfiles.loadGameProfiles(dir);
    const match = gameProfiles.evaluateActiveGameProfile('cs2.exe', loaded);
    assert.equal(match.matched, true);
    assert.equal(match.profile.powerPlan, 'ultimate_performance');

    const miss = gameProfiles.evaluateActiveGameProfile('notepad.exe', loaded);
    assert.equal(miss.matched, false);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('Phase 4: hardware frame-time session summary calculates 1%/0.1% lows and stutter spikes', () => {
  const samples = Array.from({ length: 100 }, (_, i) => ({
    ts: Date.now() + i * 1000,
    app: 'cs2.exe',
    fps: i === 50 ? 25 : 144,
    frameTimeMs: i === 50 ? 40 : 6.94
  }));
  const summary = hardware.computeFrameSessionSummary(samples);
  assert.equal(summary.sampleCount, 100);
  assert.equal(summary.stutterCount, 1);
  assert.equal(summary.maxFrameTimeMs, 40);
  assert.equal(summary.smoothnessGrade, 'Good Pacing');
});

test('Phase 4: speedtest Bufferbloat grading (A+ to F) and network route diagnostics', async () => {
  assert.equal(speedtest.computeBufferbloatGrade(12, 14, 15).grade, 'A+');
  assert.equal(speedtest.computeBufferbloatGrade(12, 22, 18).grade, 'A');
  assert.equal(speedtest.computeBufferbloatGrade(12, 55, 20).grade, 'B');
  assert.equal(speedtest.computeBufferbloatGrade(12, 95, 40).grade, 'C');
  assert.equal(speedtest.computeBufferbloatGrade(12, 260, 40).grade, 'D');
  assert.equal(speedtest.computeBufferbloatGrade(12, 500, 40).grade, 'F');

  const route = await network.runRouteDiagnostics('1.1.1.1', 5, {
    runPowerShellFn: async () => ({
      stdout: JSON.stringify({
        targetHost: '1.1.1.1',
        reachedTarget: true,
        hops: [
          { hop: 1, ip: '192.168.1.1', avgMs: 1, maxMs: 2, packetLoss: 0, status: 'TtlExpired' },
          { hop: 2, ip: '1.1.1.1', avgMs: 14, maxMs: 15, packetLoss: 0, status: 'Success' }
        ]
      })
    })
  });
  assert.equal(route.success, true);
  assert.equal(route.reachedTarget, true);
  assert.equal(route.hops.length, 2);
});

test('Phase 4: health-wizard respects 4-tier safety defaults & profile-backup strips secrets by default', () => {
  const plan = healthWizard.computeSystemHealthScore({
    drives: [{ root: 'C:\\', usedPercent: 92 }],
    startups: Array.from({ length: 12 }, (_, i) => ({ Name: `App${i}`, Enabled: true })),
    memUsagePercent: 88,
    smartDrives: [{ friendlyName: 'NVMe 0', grade: 'Critical' }],
    crashCounts: { bsodCount: 2, kernelPowerCount: 1 },
    dnsDohActive: false,
    hasRecentRestorePoint: false
  });
  assert.ok(plan.score < 50);
  const defaultChecked = plan.actions.filter(a => a.defaultSelected);
  assert.ok(defaultChecked.every(a => a.tier === 'safe_recommended'), 'Only safe_recommended actions may be defaultSelected');

  const dir = makeTempDir('sn-backup-');
  try {
    dns.saveCustomProfiles([{ id: 'nd1', name: 'NextDNS', ipv4: ['45.90.28.0'], linkIpUrl: 'https://link-ip.nextdns.io/abc/supersecret' }], dir, { allowPlaintextFallback: true });
    const exported = profileBackup.exportSuiteProfile(dir, { includeSecrets: false });
    assert.equal(exported.schemaVersion, 1);
    assert.equal(exported.data.customDnsProfiles[0].linkIpUrl, undefined, 'Secrets must be stripped by default');

    const badImport = profileBackup.importSuiteProfile({ schemaVersion: 99, data: {} }, dir);
    assert.equal(badImport.success, false);

    const okImport = profileBackup.importSuiteProfile(exported, dir);
    assert.equal(okImport.success, true);
    assert.ok(okImport.importedSections.includes('customDnsProfiles'));
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('Phase 4: extensions-audit detects high-risk browser extensions & classifies Store AppX packages', () => {
  const root = makeTempDir('sn-ext-');
  try {
    const extVerDir = path.join(root, 'Google', 'Chrome', 'User Data', 'Default', 'Extensions', 'abcdef123456', '1.2.0');
    fs.mkdirSync(extVerDir, { recursive: true });
    fs.writeFileSync(path.join(extVerDir, 'manifest.json'), JSON.stringify({
      name: 'Risky Proxy Tool',
      version: '1.2.0',
      manifest_version: 3,
      permissions: ['proxy', 'cookies'],
      host_permissions: ['<all_urls>']
    }));

    const audit = extensionsAudit.auditBrowserExtensions({
      LOCALAPPDATA: root,
      APPDATA: root,
      ProgramFiles: path.join(root, 'PF'),
      'ProgramFiles(x86)': path.join(root, 'PF86')
    });
    assert.equal(audit.totalCount, 1);
    assert.equal(audit.highRiskCount, 1);
    assert.equal(audit.extensions[0].riskLevel, 'high');
    assert.ok(audit.extensions[0].flaggedPermissions.includes('proxy'));

    const storeBadge = extensionsAudit.classifyAppxReinstallability({ name: 'Spotify', isStoreApp: true });
    assert.equal(storeBadge.reinstallableFromStore, true);
    const sysBadge = extensionsAudit.classifyAppxReinstallability({ name: 'Microsoft.Windows.Store', isStoreApp: true });
    assert.equal(sysBadge.reinstallableFromStore, false);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});
