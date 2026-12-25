const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const gameProfiles = require('../electron/engines/game-profiles');
const optimizer = require('../electron/engines/optimizer');

function makeTempDir(prefix) {
  return fs.mkdtempSync(path.join(os.tmpdir(), prefix));
}

test('pre-apply intent marker is written before onApplyProfile resolves and upgraded to active', async () => {
  const tmpDir = makeTempDir('sn-phase5-preapply-');
  try {
    const profile = {
      id: 'gp-val',
      name: 'Valorant',
      processName: 'VALORANT-Win64-Shipping.exe',
      enabled: true,
      powerPlan: 'high_performance',
      priorityMode: 'high_foreground',
      gamingUltraMode: false,
      hudCorner: 'top-left',
      hudMode: 'compact'
    };
    gameProfiles.saveGameProfiles([profile], tmpDir);

    const baselineFile = path.join(tmpDir, 'active_game_baseline.json');
    let snapshotDuringApply = null;

    const watcher = gameProfiles.createGameProfileWatcher({
      userDataPath: tmpDir,
      enableBackgroundPolling: false,
      capturePreApplyBaseline: () => ({
        statsHudCorner: 'bottom-right',
        statsHudMode: 'off',
        showStatsOverlay: false
      }),
      onApplyProfile: async () => {
        // Must already exist on disk BEFORE onApplyProfile finishes
        snapshotDuringApply = JSON.parse(fs.readFileSync(baselineFile, 'utf8'));
        return {
          applied: ['Power: High Performance'],
          baseline: {
            statsHudCorner: 'bottom-right',
            statsHudMode: 'off',
            showStatsOverlay: false,
            previousSchemeGuid: '381b4222-f694-41f0-9685-ff5bb260df2e'
          }
        };
      }
    });

    const res = await watcher.engageProfileManually('gp-val');
    assert.equal(res.success, true);
    assert.equal(snapshotDuringApply.status, 'applying');
    assert.equal(snapshotDuringApply.profile.processName, 'VALORANT-Win64-Shipping.exe');
    assert.equal(snapshotDuringApply.baseline.statsHudCorner, 'bottom-right');

    const finalSaved = JSON.parse(fs.readFileSync(baselineFile, 'utf8'));
    assert.equal(finalSaved.status, 'active');
    assert.equal(finalSaved.baseline.previousSchemeGuid, '381b4222-f694-41f0-9685-ff5bb260df2e');
    watcher.destroy();
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('recoverOrphanedSession re-attaches when game is still running and reverts when exited or crashed', async () => {
  const tmpDir = makeTempDir('sn-phase5-recover-');
  try {
    const profile = {
      id: 'gp-cs2',
      name: 'Counter-Strike 2',
      processName: 'cs2.exe',
      enabled: true,
      powerPlan: 'ultimate_performance',
      priorityMode: 'high_foreground',
      gamingUltraMode: true,
      hudCorner: 'top-left',
      hudMode: 'compact'
    };
    gameProfiles.saveGameProfiles([profile], tmpDir);

    const baselineFile = path.join(tmpDir, 'active_game_baseline.json');
    fs.writeFileSync(baselineFile, JSON.stringify({
      status: 'active',
      profile,
      baseline: { gamingUltraActive: false, previousSchemeGuid: '381b4222-f694-41f0-9685-ff5bb260df2e' },
      savedAt: new Date().toISOString()
    }), 'utf8');

    let reverted = 0;
    let gameRunning = true;

    const watcher = gameProfiles.createGameProfileWatcher({
      userDataPath: tmpDir,
      enableBackgroundPolling: false,
      checkRunningOnRecover: true,
      pollProcessFn: async () => ({
        foregroundProcess: '',
        runningMatched: gameRunning ? ['cs2'] : []
      }),
      onRevertProfile: async () => {
        reverted += 1;
        return { reverted: true };
      }
    });

    // 1. Game still running -> MUST re-attach, NOT revert
    const reattach = await watcher.recoverOrphanedSession();
    assert.equal(reattach.recovered, true);
    assert.equal(reattach.reattached, true);
    assert.equal(reverted, 0);
    assert.equal(watcher.getStatus().activeProfile.id, 'gp-cs2');
    assert.equal(watcher.getStatus().activeProfile.detectionSource, 'crash-reattach');
    assert.equal(fs.existsSync(baselineFile), true);
    watcher.destroy();

    // 2. Game crashed/exited while app was closed -> MUST revert and delete baseline file
    gameRunning = false;
    const watcher2 = gameProfiles.createGameProfileWatcher({
      userDataPath: tmpDir,
      enableBackgroundPolling: false,
      checkRunningOnRecover: true,
      pollProcessFn: async () => ({
        foregroundProcess: '',
        runningMatched: []
      }),
      onRevertProfile: async () => {
        reverted += 1;
        return { reverted: true };
      }
    });
    const rec = await watcher2.recoverOrphanedSession();
    assert.equal(rec.recovered, true);
    assert.equal(rec.reattached, false);
    assert.equal(reverted, 1);
    assert.equal(fs.existsSync(baselineFile), false);
    watcher2.destroy();
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('recoverOrphanedSession reconciles mid-apply crash and missing-file OS marker safely', async () => {
  const tmpDir = makeTempDir('sn-phase5-osmarker-');
  try {
    const profile = {
      id: 'gp-elden',
      name: 'Elden Ring',
      processName: 'eldenring.exe',
      enabled: true,
      powerPlan: 'ultimate_performance',
      gamingUltraMode: true
    };
    gameProfiles.saveGameProfiles([profile], tmpDir);

    const baselineFile = path.join(tmpDir, 'active_game_baseline.json');
    fs.writeFileSync(baselineFile, JSON.stringify({
      status: 'applying',
      profile,
      baseline: { statsHudCorner: 'top-right', statsHudMode: 'compact', showStatsOverlay: true },
      savedAt: new Date().toISOString()
    }), 'utf8');

    const seenBaselines = [];
    let runningMatched = [];
    const watcher = gameProfiles.createGameProfileWatcher({
      userDataPath: tmpDir,
      enableBackgroundPolling: false,
      checkRunningOnRecover: true,
      pollProcessFn: async () => ({ foregroundProcess: '', runningMatched }),
      onDetectOrphanedOsState: async () => ({
        orphaned: true,
        profile: { id: 'os-marker', name: 'Previous Game Session', processName: '' },
        baseline: {
          gamingUltraActive: false,
          previousSchemeGuid: '381b4222-f694-41f0-9685-ff5bb260df2e',
          ultraRestoreValues: { powerSchemeGuid: '381b4222-f694-41f0-9685-ff5bb260df2e', acMinCpu: 5 }
        }
      }),
      onRevertProfile: async (_p, baseline, reason) => {
        seenBaselines.push({ baseline, reason });
        return { reverted: true };
      }
    });

    // 1. Mid-apply crash merges OS marker baseline with HUD baseline
    const midRes = await watcher.recoverOrphanedSession();
    assert.equal(midRes.recovered, true);
    assert.equal(seenBaselines.length, 1);
    assert.equal(seenBaselines[0].baseline.statsHudCorner, 'top-right');
    assert.equal(seenBaselines[0].baseline.gamingUltraActive, false);
    assert.equal(seenBaselines[0].baseline.ultraRestoreValues.acMinCpu, 5);
    assert.equal(fs.existsSync(baselineFile), false);

    // 2. Missing baseline file with OS marker active and NO game running -> recovers via OS marker
    const osRes = await watcher.recoverOrphanedSession();
    assert.equal(osRes.recovered, true);
    assert.equal(osRes.fromOsMarker, true);
    assert.equal(seenBaselines.length, 2);
    assert.equal(seenBaselines[1].reason, 'crash-recovery-os-marker');

    // 3. Missing baseline file with OS marker active WHILE game IS running -> skips revert
    runningMatched = ['eldenring'];
    const skipRes = await watcher.recoverOrphanedSession();
    assert.equal(skipRes.recovered, false);
    assert.equal(skipRes.skippedActiveGame, true);
    assert.equal(seenBaselines.length, 2);
    watcher.destroy();
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('active session targets only its own process and reverts after 2 missed polls (default debounce)', async () => {
  const tmpDir = makeTempDir('sn-phase5-debounce-');
  try {
    const pA = { id: 'gp-a', name: 'Alpha', processName: 'Alpha.exe', enabled: true, powerPlan: 'balanced' };
    const pB = { id: 'gp-b', name: 'Beta', processName: 'Beta.exe', enabled: true, powerPlan: 'balanced' };
    gameProfiles.saveGameProfiles([pA, pB], tmpDir);

    const probeTargetsSeen = [];
    let alphaAlive = true;
    let reverted = 0;

    const watcher = gameProfiles.createGameProfileWatcher({
      userDataPath: tmpDir,
      enableBackgroundPolling: false,
      pollProcessFn: async (targets) => {
        probeTargetsSeen.push(targets);
        return { foregroundProcess: '', runningMatched: alphaAlive ? ['Alpha'] : [] };
      },
      onApplyProfile: async () => ({ applied: ['Power: Balanced'], baseline: { previousSchemeGuid: '381b4222-f694-41f0-9685-ff5bb260df2e' } }),
      onRevertProfile: async () => {
        reverted += 1;
        return { reverted: true };
      }
    });

    await watcher.runBackgroundPollOnce();
    assert.equal(watcher.getStatus().activeProfile.id, 'gp-a');
    assert.deepEqual(probeTargetsSeen[0], ['Alpha.exe', 'Beta.exe']);

    // Next poll while active MUST filter down to only ['Alpha.exe']
    alphaAlive = false;
    await watcher.runBackgroundPollOnce();
    assert.deepEqual(probeTargetsSeen[1], ['Alpha.exe']);
    assert.equal(reverted, 0, 'first missed tick must wait for debounce');

    // Second missed tick (default EXIT_DEBOUNCE_TICKS = 2) triggers revert promptly
    await watcher.runBackgroundPollOnce();
    assert.equal(reverted, 1);
    assert.equal(watcher.getStatus().activeProfile, null);
    watcher.destroy();
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('optimizer serializes overlapping transitions and enforces safe Gaming Ultra tuning invariants', async () => {
  const order = [];
  let inFlight = 0;
  let maxConcurrent = 0;
  const scripts = [];

  const mockRunPs = async (script) => {
    scripts.push(script);
    inFlight += 1;
    maxConcurrent = Math.max(maxConcurrent, inFlight);
    order.push('start');
    await new Promise((r) => setTimeout(r, 15));
    order.push('end');
    inFlight -= 1;
    if (script.includes('SessionActive')) {
      return {
        stdout: JSON.stringify({
          Status: script.includes('ACTIVATED') ? 'ACTIVATED' : 'RESTORED',
          Errors: '',
          Notes: '',
          ResolvedUltGuid: '11111111-2222-3333-4444-555555555555',
          UsedModernStandby: false,
          BeforeState: { active: false, powerSchemeGuid: '381b4222-f694-41f0-9685-ff5bb260df2e', acMinCpu: 5 }
        }),
        stderr: ''
      };
    }
    return {
      stdout: JSON.stringify({
        Success: true,
        PlanApplied: true,
        PriApplied: true,
        BeforeGuid: '381b4222-f694-41f0-9685-ff5bb260df2e',
        BeforeAcMin: 5,
        PowerScheme: 'High Performance',
        UsedFallback: false,
        Errors: '',
        PriorityBaseline: { prioritySeparation: 2, gpuPriority: 8, priority: 2, schedulingCategory: 'Medium', sfioPriority: 'Normal' }
      }),
      stderr: ''
    };
  };

  await Promise.all([
    optimizer.setGamingUltraMode(true, {
      runPowerShellFn: mockRunPs,
      skipLedger: true,
      getStatusFn: async () => ({ active: true, powerScheme: 'Ultimate Performance', powerSchemeGuid: '11111111-2222-3333-4444-555555555555', checks: [], verifiedCount: 6, totalChecks: 6 })
    }),
    optimizer.setGamingUltraMode(false, {
      runPowerShellFn: mockRunPs,
      skipLedger: true,
      restoreValues: { powerSchemeGuid: '381b4222-f694-41f0-9685-ff5bb260df2e', acMinCpu: 5, usedModernStandby: false },
      getStatusFn: async () => ({ active: false, powerScheme: 'Balanced', powerSchemeGuid: '381b4222-f694-41f0-9685-ff5bb260df2e', checks: [], verifiedCount: 0, totalChecks: 6 })
    })
  ]);

  assert.equal(maxConcurrent, 1, 'overlapping optimizer transitions must be serialized');
  assert.deepEqual(order, ['start', 'end', 'start', 'end']);

  const enableScript = scripts[0];
  const disableScript = scripts[1];
  assert.match(enableScript, /\$alreadyInSession\s*=\s*\[bool\]\(\$marker -and \$marker\.SessionActive -eq 1\)/);
  assert.match(enableScript, /if \(-not \$alreadyInSession\)/);
  assert.match(enableScript, /-Name "SystemResponsiveness" -Value 10\b/);
  assert.doesNotMatch(enableScript, /-Name "SystemResponsiveness" -Value 0\b/);
  assert.match(enableScript, /Stop-Service -Name "WSearch" -Force -NoWait/);

  assert.match(disableScript, /if \(\$shouldRestoreFloors\)/);
  assert.match(disableScript, /if \(\$errors\.Count -eq 0 -and \(Test-Path \$suiteKey\)\)/);
  assert.match(disableScript, /Start-Process -FilePath "cmd\.exe" -ArgumentList "\/c","sc\.exe start WSearch" -WindowStyle Hidden/);
});

test('applyProfileSystemTuning and revertProfileSystemTuning execute in a single PowerShell round-trip', async () => {
  let psCalls = 0;
  const mockRunPs = async (script) => {
    psCalls += 1;
    if (script.includes('Win32PrioritySeparation') && script.includes('-Value 38')) {
      return {
        stdout: JSON.stringify({
          PlanApplied: true,
          PriApplied: true,
          BeforeGuid: '381b4222-f694-41f0-9685-ff5bb260df2e',
          BeforeAcMin: 5,
          PowerScheme: 'High performance',
          UsedFallback: false,
          ResolvedUltGuid: '',
          ResolvedHpGuid: '8c5e7fda-e8bf-4a96-9a85-a6e23a8c635c',
          Errors: '',
          PriorityBaseline: { prioritySeparation: 2, gpuPriority: 8, priority: 2, schedulingCategory: 'Medium', sfioPriority: 'Normal', autoGameModeEnabled: 1 }
        }),
        stderr: ''
      };
    }
    return {
      stdout: JSON.stringify({ Success: true, Errors: '' }),
      stderr: ''
    };
  };

  const applyRes = await optimizer.applyProfileSystemTuning(
    { powerPlan: 'high_performance', priorityMode: 'high_foreground' },
    { runPowerShellFn: mockRunPs }
  );
  assert.equal(applyRes.success, true);
  assert.equal(psCalls, 1, 'combined apply must use 1 PowerShell call');
  assert.equal(applyRes.baseline.previousSchemeGuid, '381b4222-f694-41f0-9685-ff5bb260df2e');
  assert.ok(applyRes.baseline.priorityBaseline);

  const revertRes = await optimizer.revertProfileSystemTuning(applyRes.baseline, { runPowerShellFn: mockRunPs });
  assert.equal(revertRes.success, true);
  assert.equal(psCalls, 2, 'combined revert must use 1 PowerShell call');
});
