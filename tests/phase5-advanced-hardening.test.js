const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');

const gameProfiles = require('../electron/engines/game-profiles');
const hardware = require('../electron/engines/hardware');
const powerInspector = require('../electron/engines/power-inspector');
const updateAdvisor = require('../electron/engines/update-advisor');
const tools = require('../electron/engines/tools');
const optimizer = require('../electron/engines/optimizer');
const ipcValidator = require('../electron/ipc-validator');
const signWindows = require('../scripts/sign-windows');

function createTmpDir(prefix) {
  return fs.mkdtempSync(path.join(os.tmpdir(), prefix));
}

test('Live Game Profile Watcher applies matched profile, debounces exit, reverts baseline, and records post-game digest', async () => {
  const tmpDir = createTmpDir('sn-watcher-');
  let watcher = null;
  try {
    gameProfiles.saveGameProfiles([
      {
        id: 'gp-cs2',
        name: 'Counter-Strike 2',
        processName: 'cs2.exe',
        enabled: true,
        powerPlan: 'ultimate_performance',
        hudCorner: 'top-left',
        autoShowHud: true
      }
    ], tmpDir);

    const appliedEvents = [];
    const revertedEvents = [];
    const digestEvents = [];

    watcher = gameProfiles.createGameProfileWatcher({
      userDataPath: tmpDir,
      enableBackgroundPolling: false,
      exitDebounceTicks: 2,
      minDigestSamples: 2,
      onApplyProfile: async (profile) => {
        appliedEvents.push(profile.processName);
        return { applied: ['power:ultimate_performance'], baseline: { gamingUltraActive: false } };
      },
      onRevertProfile: async (profile, baseline, reason) => {
        revertedEvents.push({ proc: profile.processName, baseline, reason });
        return { reverted: true };
      },
      onSessionDigest: (digest) => digestEvents.push(digest)
    });

    // Tick 1: game detected -> profile applied
    await watcher.handleStatsTick({ fpsApp: 'cs2.exe', fps: 240, avgFrameTimeMs: 4.16, cpuTemp: 70, gpuTemp: 66 });
    assert.deepEqual(appliedEvents, ['cs2.exe']);
    assert.equal(watcher.getStatus().activeProfile.name, 'Counter-Strike 2');

    // Ticks 2-3: collect samples including thermal spike
    await watcher.handleStatsTick({ fpsApp: 'cs2.exe', fps: 220, avgFrameTimeMs: 4.55, cpuTemp: 74, gpuTemp: 86 });
    await watcher.handleStatsTick({ fpsApp: 'cs2.exe', fps: 250, avgFrameTimeMs: 4.0, cpuTemp: 72, gpuTemp: 70 });

    // Single alt-tab miss must NOT revert yet (exitDebounceTicks = 2)
    await watcher.handleStatsTick({ fpsApp: 'explorer.exe', fps: null });
    assert.equal(revertedEvents.length, 0);
    assert.ok(watcher.getStatus().activeProfile);

    // Second miss triggers clean revert + Post-Game Session Digest
    await watcher.handleStatsTick({ fpsApp: 'explorer.exe', fps: null });
    assert.equal(revertedEvents.length, 1);
    assert.equal(revertedEvents[0].reason, 'game-exited');
    assert.equal(watcher.getStatus().activeProfile, null);
    assert.equal(digestEvents.length, 1);
    assert.equal(digestEvents[0].gameName, 'Counter-Strike 2');
    assert.equal(digestEvents[0].peakGpuTemp, 86);
    assert.equal(digestEvents[0].throttleEvents, 1);

    const stored = watcher.getSessionDigests();
    assert.equal(stored.length, 1);
    watcher.clearSessionDigests();
    assert.equal(watcher.getSessionDigests().length, 0);
  } finally {
    if (watcher) watcher.destroy();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('Hardware frame-time session computes thermal peaks, averages, and throttle counts', () => {
  const summary = hardware.computeFrameSessionSummary([
    { ts: 1000, app: 'cs2.exe', fps: 144, frameTimeMs: 6.9, cpuTemp: 68, gpuTemp: 70, throttled: false },
    { ts: 2000, app: 'cs2.exe', fps: 60, frameTimeMs: 16.7, cpuTemp: 94, gpuTemp: 86, throttled: true },
    { ts: 3000, app: 'cs2.exe', fps: 140, frameTimeMs: 7.1, cpuTemp: 72, gpuTemp: 74, throttled: false }
  ]);
  assert.equal(summary.hasThermalData, true);
  assert.equal(summary.peakCpuTemp, 94);
  assert.equal(summary.peakGpuTemp, 86);
  assert.equal(summary.throttleCount, 1);
});

test('Power & Wake Inspector accurately parses powercfg /lastwake, /waketimers, /requests, and /a', async () => {
  const mockOutputs = {
    '/lastwake': 'Wake History Count - 1\nWake History [0]\n  Wake Source Count - 1\n  Wake Source [0]\n    Type: Device\n    Instance Path: PCI\\VEN_8086\n    Friendly Name: Intel Ethernet Controller\n',
    '/waketimers': 'Timer set by [SERVICE] \\Device\\HarddiskVolume3\\Windows\\System32\\svchost.exe (SystemEventsBroker) expires at 03:00:00 AM.\n  Reason: Windows Update maintenance\n',
    '/requests': 'DISPLAY:\nNone.\n\nSYSTEM:\n[PROCESS] \\Device\\HarddiskVolume3\\Steam.exe\nActive game download\n\nAWAYMODE:\nNone.\n',
    '/a': 'The following sleep states are available on this system:\n    Standby (S0 Low Power Idle) Network Connected\n    Hibernate\nThe following sleep states are not available on this system:\n    Standby (S3)\n'
  };

  const report = await powerInspector.inspectPowerAndWake({
    runPowerCfgFn: async (args) => ({ ok: true, stdout: mockOutputs[args[0]] || '', stderr: '' })
  });
  assert.equal(report.supported, true);
  assert.equal(report.lastWake.source, 'Intel Ethernet Controller');
  assert.equal(report.wakeTimers.length, 1);
  assert.equal(report.activeRequests.length, 1);
  assert.equal(report.activeRequests[0].category, 'SYSTEM');
  assert.equal(report.sleepStates.modernStandbyS0, true);
  assert.equal(report.drainRiskLevel, 'Moderate');
});

test('Windows Update & Driver Age Advisor classifies driver ages and security updates accurately', () => {
  const nowMs = Date.parse('2026-12-09T00:00:00Z');
  const report = updateAdvisor.buildUpdateAdvisorReport({
    lastHotfixId: 'KB5053598',
    lastHotfixDate: '2026-11-20',
    pendingUpdates: [
      { Title: '2026-12 Security Update', IsSecurity: true, KB: 'KB5055999', MaxDownloadSizeMB: 410 }
    ],
    drivers: [
      { DeviceName: 'RTX 4080', DeviceClass: 'DISPLAY', DriverProviderName: 'NVIDIA', DriverVersion: '566.36', DriverDateIso: '2025-10-01' },
      { DeviceName: 'Intel NIC', DeviceClass: 'NET', DriverProviderName: 'Intel', DriverVersion: '2.1', DriverDateIso: '2026-10-15' }
    ]
  }, nowMs);

  assert.equal(report.overallStatus, 'Security Updates Recommended');
  assert.equal(report.lastHotfixId, 'KB5053598');
  assert.equal(report.hotfixAgeDays, 19);
  assert.equal(report.securityPendingCount, 1);
  assert.equal(report.agingDriversCount, 1);
  assert.equal(report.upToDateDriversCount, 1);
  assert.equal(report.drivers[0].status, 'Aging Driver');
  assert.ok(report.drivers[0].ageMonths > 12);
  assert.equal(report.drivers[1].status, 'Up to Date');
  assert.ok(report.drivers[1].ageMonths >= 1 && report.drivers[1].ageMonths < 3);
});

test('deleteFileSafely defaults to Recycle Bin (trashItemFn), supports permanent mode, and blocks protected paths', async () => {
  const tmpDir = createTmpDir('sn-safe-del-');
  const file1 = path.join(tmpDir, 'sample-recycle.tmp');
  const file2 = path.join(tmpDir, 'sample-perm.tmp');
  fs.writeFileSync(file1, 'hello world');
  fs.writeFileSync(file2, 'delete permanently');
  try {
    const trashed = [];
    const res1 = await tools.deleteFileSafely(file1, {
      mode: 'recycle',
      trashItemFn: async (p) => {
        trashed.push(p);
        fs.unlinkSync(p);
      }
    });
    assert.equal(res1.success, true);
    assert.equal(res1.recycled, true);
    assert.equal(trashed.length, 1);

    const res2 = await tools.deleteFileSafely(file2, { mode: 'permanent' });
    assert.equal(res2.success, true);
    assert.equal(res2.recycled, false);
    assert.equal(fs.existsSync(file2), false);

    // Must block anti-cheat path
    const blocked = await tools.deleteFileSafely('C:\\Program Files\\Riot Vanguard\\vgc.exe', { mode: 'recycle' });
    assert.equal(blocked.success, false);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('Startup Boot Impact classifier and Delayed Startup Launch work cleanly and block protected targets', async () => {
  assert.equal(optimizer.classifyStartupBootImpact({ Name: 'Discord', Command: 'Discord.exe', Enabled: true }).level, 'High');
  assert.equal(optimizer.classifyStartupBootImpact({ Name: 'OneDrive', Command: 'OneDrive.exe', Enabled: false }).level, 'None');
  assert.equal(optimizer.classifyStartupBootImpact({ Name: 'TinyNote', Command: 'C:\\Tools\\tinynote.exe', Location: 'HKCU', Enabled: true }).level, 'Low');

  const tmpDir = createTmpDir('sn-delay-');
  try {
    const calls = [];
    const res = await optimizer.scheduleDelayedStartupLaunch(
      'Spotify',
      'HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Run',
      '"C:\\Users\\Test\\Spotify.exe" --minimized',
      60,
      {
        userDataPath: tmpDir,
        runPowerShellFn: async (script) => {
          calls.push(script);
          return { stdout: 'SUCCESS', stderr: '' };
        }
      }
    );
    assert.equal(res.success, true);
    assert.equal(res.delayedSeconds, 60);
    assert.ok(calls.some(s => s.includes('PT60S')));

    // Must reject protected anti-cheat target
    const denied = await optimizer.scheduleDelayedStartupLaunch(
      'vgtray',
      'HKLM:\\Software\\Microsoft\\Windows\\CurrentVersion\\Run',
      'C:\\Program Files\\Riot Vanguard\\vgtray.exe',
      45,
      { userDataPath: tmpDir, runPowerShellFn: async () => ({ stdout: 'SUCCESS', stderr: '' }) }
    );
    assert.equal(denied.success, false);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('IPC validators enforce schemas for all new Phase 5 channels and sign-windows supports Azure Trusted Signing', () => {
  assert.equal(ipcValidator.validateChannelArgs('tools:deleteFileSafely', ['C:\\Users\\Demo\\file.iso', { mode: 'recycle' }]).valid, true);
  assert.equal(ipcValidator.validateChannelArgs('tools:deleteFileSafely', ['C:\\Users\\Demo\\file.iso', { mode: 'nuke' }]).valid, false);
  assert.equal(ipcValidator.validateChannelArgs('optimizer:scheduleDelayedStartup', ['Spotify', 'HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Run', 'C:\\Spotify.exe', 45]).valid, true);
  assert.equal(ipcValidator.validateChannelArgs('optimizer:scheduleDelayedStartup', ['Spotify', 'HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Run', 'C:\\Spotify.exe', 500]).valid, false);
  assert.equal(ipcValidator.validateChannelArgs('gaming:configureGameWatcher', [{ watcherEnabled: true, postGameDigestEnabled: false }]).valid, true);
  assert.equal(ipcValidator.validateChannelArgs('gaming:configureGameWatcher', [{ watcherEnabled: 'yes' }]).valid, false);

  const cfg = signWindows.resolveSigningConfig({
    AZURE_TRUSTED_SIGNING_ENDPOINT: 'https://eus.codesigning.azure.net',
    AZURE_TRUSTED_SIGNING_ACCOUNT: 'SkullNeelSigning',
    AZURE_TRUSTED_SIGNING_CERT_PROFILE: 'PublicTrust'
  });
  assert.equal(cfg.enabled, true);
  assert.equal(cfg.mode, 'azure-trusted-signing');
  const args = signWindows.buildSignToolArgs('C:\\out\\app.exe', cfg, { azureMetadataPath: 'C:\\tmp\\meta.json' });
  assert.ok(args.includes('/dlib'));
  assert.ok(args.includes('/dmdf'));
});
