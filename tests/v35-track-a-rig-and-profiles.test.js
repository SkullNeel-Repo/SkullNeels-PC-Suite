const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');

const bottleneckAudit = require('../electron/engines/bottleneck-audit');
const rigTrends = require('../electron/engines/rig-trends');
const workProfiles = require('../electron/engines/work-profiles');
const gameProfiles = require('../electron/engines/game-profiles');
const universalSuite = require('../electron/engines/universal-suite');
const configLedger = require('../electron/engines/config-ledger');

function makeTempDir(prefix) {
  return fs.mkdtempSync(path.join(os.tmpdir(), prefix));
}

test('Track A: bottleneck-audit flags 60Hz on 144Hz panel, single-channel RAM, XMP-off hint, low SSD, and disabled pagefile', () => {
  const report = bottleneckAudit.analyzeRigBottlenecks({
    displays: [{ name: 'DP-1 Monitor', currentHz: 60, maxHz: 144, hdrEnabled: false }],
    ramModules: [{ speedMHz: 6000, configuredClockMHz: 4800, capacityBytes: 16 * 1024 ** 3 }],
    ramTotalSlots: 2,
    pcieDevices: [{ name: 'RTX 4070', currentLinkSpeed: null, maxLinkSpeed: null, currentLinkWidth: null, maxLinkWidth: null }],
    drives: [{ letter: 'C:', totalGB: 500, freeGB: 40, mediaType: 'NVMe SSD', isSsd: true }],
    pagefile: { allocatedMB: 0, automaticManaged: false },
    thermal: null
  });

  assert.equal(report.ok, true);
  assert.equal(report.ram.channelHint, 'Single-Channel');
  assert.equal(report.ram.xmpLikelyOff, true);
  assert.equal(report.pcie.available, false);
  assert.equal(report.pcie.label, 'Unavailable');
  assert.equal(report.thermal.available, false);
  assert.equal(report.thermal.label, 'Unavailable');

  const ids = report.findings.map((f) => f.id);
  assert.ok(ids.some((id) => id.startsWith('display-hz-')));
  assert.ok(ids.includes('ram-single-channel'));
  assert.ok(ids.includes('ram-xmp-hint'));
  assert.ok(ids.some((id) => id.startsWith('storage-low-')));
  assert.ok(ids.includes('pagefile-disabled'));

  // Never fabricates unavailable metrics
  assert.ok(report.unavailableMetrics.some((m) => m.metric === 'pcieLinkWidthGen' && m.value === null));
  assert.ok(report.unavailableMetrics.some((m) => m.metric === 'thermalThrottleBits' && m.value === null));
});

test('Track A: rig-trends stores capped snapshots, detects delta warnings, and parses battery sleep drain', () => {
  const dir = makeTempDir('sn-v35-trends-');
  try {
    const r1 = rigTrends.recordSmartSnapshot({
      driveId: 'nvme0',
      model: 'Samsung 980 Pro',
      wearPercent: 10,
      tbwWrittenGB: null,
      powerOnHours: 1200,
      mediaErrors: 0,
      peakTempC: 48
    }, dir);
    assert.equal(r1.ok, true);
    assert.equal(r1.entry.tbwWrittenGB, null);
    assert.equal(r1.entry.deltaWarnings.length, 0);

    const r2 = rigTrends.recordSmartSnapshot({
      driveId: 'nvme0',
      model: 'Samsung 980 Pro',
      wearPercent: 18,
      tbwWrittenGB: 14500,
      powerOnHours: 1500,
      mediaErrors: 2,
      peakTempC: 72
    }, dir);
    assert.equal(r2.ok, true);
    assert.equal(r2.entry.deltaWarnings.length, 3);

    const parsedSleep = rigTrends.parseBatterySleepDrainFromReport('Connected standby session: 2.4%/h drain 650 mW');
    assert.equal(parsedSleep.sleepDrainPctPerHr, 2.4);
    assert.equal(parsedSleep.sleepDrainWatts, 0.65);

    rigTrends.recordBatteryTrend({ wearPercent: 9, chargePercent: 80, onAcPower: false, sleepDrainPctPerHr: 1.5 }, dir);
    rigTrends.recordBenchmarkTrend({ overallScore: 1000, cpuScore: 900, ramBandwidthMBs: 20000, seqReadMBs: 3200, seqWriteMBs: 2800 }, dir);
    const b2 = rigTrends.recordBenchmarkTrend({ overallScore: 1100, cpuScore: 990, ramBandwidthMBs: 22000, seqReadMBs: 3200, seqWriteMBs: 2800 }, dir);
    assert.equal(b2.entry.deltas.overallPct, 10);

    const trends = rigTrends.getRigTrends(dir);
    assert.equal(trends.smart.length, 2);
    assert.equal(trends.battery.length, 1);
    assert.equal(trends.benchmarks.length, 2);

    const cleared = rigTrends.clearRigTrends('battery', dir);
    assert.equal(cleared.ok, true);
    assert.equal(rigTrends.getRigTrends(dir).battery.length, 0);
    assert.equal(rigTrends.getRigTrends(dir).smart.length, 2);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('Track A: universal-suite records startup watchdog timeline events into rig-trends', () => {
  const dir = makeTempDir('sn-v35-startup-tl-');
  try {
    const count = universalSuite.recordStartupWatchdogTimeline({
      newEntries: [{ name: 'Slack', location: 'HKCU Run', command: 'slack.exe', enabled: true }],
      removedEntries: [{ name: 'OldUpdater', location: 'HKCU Run', command: 'old.exe', enabled: true }],
      changedEntries: [{ name: 'Discord', location: 'HKCU Run', command: 'd2.exe', previousCommand: 'd1.exe', changeType: 'command', enabled: true, previousEnabled: true }]
    }, dir);
    assert.equal(count, 3);
    const trends = rigTrends.getRigTrends(dir);
    assert.equal(trends.startupTimeline.length, 3);
    const types = trends.startupTimeline.map((e) => e.eventType);
    assert.ok(types.includes('added'));
    assert.ok(types.includes('removed'));
    assert.ok(types.includes('command_changed'));
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('Track A: work-profiles rejects protected anti-cheat executables and records reversible config-ledger entries', async () => {
  const dir = makeTempDir('sn-v35-work-');
  try {
    const saved = workProfiles.saveWorkProfiles([
      {
        id: 'wp-custom',
        name: 'Deep Coding',
        triggerType: 'app',
        triggerApps: ['Code.exe', 'vgtray.exe', 'EasyAntiCheat.exe'],
        powerPlan: 'balanced',
        focusAssistHint: true,
        enabled: true
      }
    ], dir);
    assert.equal(saved.ok, true);
    assert.deepEqual(saved.profiles[0].triggerApps, ['Code.exe']);
    assert.ok(saved.rejectedApps.length === 2);

    const matched = workProfiles.evaluateWorkProfileTrigger({ foregroundProcess: 'Code.exe', onAcPower: true }, dir);
    assert.equal(matched.matched, true);
    assert.equal(matched.profile.id, 'wp-custom');

    const blocked = workProfiles.evaluateWorkProfileTrigger({ foregroundProcess: 'vgc.exe', onAcPower: true }, dir);
    assert.equal(blocked.matched, false);

    let activeGuid = '8c5e7fda-e8bf-4a96-9a85-a6e23a8c635c';
    const applyRes = await workProfiles.applyWorkProfile('wp-custom', {
      userDataPath: dir,
      listPowerPlans: async () => ({
        plans: [
          { guid: '8c5e7fda-e8bf-4a96-9a85-a6e23a8c635c', name: 'High performance', active: true, profileType: 'performance' },
          { guid: '381b4222-f694-41f0-9685-ff5bb260df2e', name: 'Balanced', active: false, profileType: 'balanced' }
        ]
      }),
      setActivePowerPlan: async (g) => {
        activeGuid = g;
        return { ok: true, activeGuid: g };
      }
    });
    assert.equal(applyRes.ok, true);
    assert.equal(activeGuid, '381b4222-f694-41f0-9685-ff5bb260df2e');
    assert.equal(configLedger.hasLedgerEntry('work_profile:wp-custom', dir), true);

    const revRes = await workProfiles.revertWorkProfile({
      userDataPath: dir,
      setActivePowerPlan: async (g) => {
        activeGuid = g;
        return { ok: true, activeGuid: g };
      }
    });
    assert.equal(revRes.ok, true);
    assert.equal(revRes.revertedCleanly, true);
    assert.equal(activeGuid, '8c5e7fda-e8bf-4a96-9a85-a6e23a8c635c');
    const ledger = configLedger.getSuiteConfigLedger(dir);
    assert.equal(ledger.entries.find((e) => e.id === 'work_profile:wp-custom')?.status, 'reverted');
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('Track A: game-profiles session digests capture peakVramMB/Percent and revertedCleanly status on success and failure', async () => {
  const dir = makeTempDir('sn-v35-gp-');
  try {
    const sampleDigest = gameProfiles.buildSessionDigest({
      gameName: 'CyberGame',
      processName: 'cyber.exe',
      startedAt: Date.now() - 10000,
      samples: [
        { frameTimeMs: 16.6, cpuTemp: 70, gpuTemp: 65, vramUsedMB: 6200, vramPercent: 52 },
        { frameTimeMs: 18.0, cpuTemp: 72, gpuTemp: 68, vramUsedMB: 7850, vramPercent: 66 }
      ],
      revertedCleanly: true
    });
    assert.equal(sampleDigest.peakVramMB, 7850);
    assert.equal(sampleDigest.peakVramPercent, 66);
    assert.equal(sampleDigest.revertedCleanly, true);

    gameProfiles.saveGameProfiles([
      { id: 'g1', name: 'TestGame', processName: 'testgame.exe', enabled: true }
    ], dir);
    let failRevert = true;
    const watcher = gameProfiles.createGameProfileWatcher({
      userDataPath: dir,
      enableBackgroundPolling: false,
      minDigestSamples: 1,
      onApplyProfile: async () => ({ applied: ['Power Plan'], baseline: { prevPlan: 'balanced' } }),
      onRevertProfile: async () => {
        if (failRevert) return { error: 'Simulated revert failure' };
        return { ok: true };
      }
    });

    try {
      await watcher.engageProfileManually('g1');
      await watcher.handleStatsTick({ fps: 120, cpuTemp: 68, gpuTemp: 62, vramUsedMB: 4096, vramPercent: 40 });
      const failRes = await watcher.revertActiveSession('manual-stop');
      assert.equal(failRes, null);

      let digests = gameProfiles.loadSessionDigests(dir);
      assert.equal(digests.length, 1);
      assert.equal(digests[0].revertedCleanly, false);
      assert.equal(digests[0].peakVramMB, 4096);
      assert.match(digests[0].revertError, /Simulated revert failure/);

      failRevert = false;
      const okDigest = await watcher.revertActiveSession('retry-stop');
      assert.equal(okDigest.revertedCleanly, true);
      digests = gameProfiles.loadSessionDigests(dir);
      assert.equal(digests.length, 2);
    } finally {
      watcher.destroy?.();
    }
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
