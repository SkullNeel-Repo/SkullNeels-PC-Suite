const { clipboard, shell } = require('electron');
const { suiteLogger } = require('./engines/engine-utils');
const bottleneckAudit = require('./engines/bottleneck-audit');
const rigTrends = require('./engines/rig-trends');
const workProfiles = require('./engines/work-profiles');
const culpritTriage = require('./engines/culprit-triage');
const displayLatencyAudit = require('./engines/display-latency-audit');
const discordOptimizer = require('./engines/discord-optimizer');
const voiceAudioOptimizer = require('./engines/voice-audio-optimizer');
const voiceModels = require('./engines/voice-models');
const systemHealthChecks = require('./engines/system-health-checks');
const browserOptimizer = require('./engines/browser-optimizer');
const browserMemory = require('./engines/browser-memory');
const browserPolicyMatrix = require('./engines/browser-policy-matrix');
const sessionHistory = require('./engines/session-history');
const crashLog = require('./engines/crash-log');
const dnsVerifier = require('./engines/dns-verifier');
const telemetryService = require('./engines/telemetry-service');
const pregameLaunchpadModule = require('./engines/pregame-launchpad');
const automationRulesModule = require('./engines/automation-rules');
const configLedger = require('./engines/config-ledger');
const path = require('path');
const { createRideOverlayController, createRideSyncCoordinator } = require('./ride-overlay');
const { canAllowBackgroundRamTrim, isFpsOrEsportsGame, isLiveAntiCheatRunning } = require('./engines/anticheat-guard');
const { execFile } = require('child_process');
const os = require('os');
const { resolveSystemBinary } = require('./engines/engine-utils');

function queryAllRunningProcessNames(parseCsvNames, timeoutMs = 3000) {
  return new Promise((resolve) => {
    try {
      const tasklist = resolveSystemBinary('tasklist.exe');
      execFile(tasklist, ['/FO', 'CSV', '/NH'], { timeout: timeoutMs, windowsHide: true, maxBuffer: 2 * 1024 * 1024 }, (err, stdout) => {
        if (err || !stdout) {
          resolve(null); // null signals read failure so caller fails closed
          return;
        }
        try {
          const names = typeof parseCsvNames === 'function' ? parseCsvNames(String(stdout)) : [];
          resolve(Array.isArray(names) ? names : null);
        } catch {
          resolve(null);
        }
      });
    } catch {
      resolve(null);
    }
  });
}

/**
 * Modular registration for Hardware Health, Disk Visualizer, Crash Doctor,
 * Power/Wake Inspector, Update/Driver Advisor, Live Game Profile Watcher,
 * Frame Analytics, Route Diagnostics, Health Wizard, Profile Backup,
 * Browser Extensions, and NextDNS Auto-Refresh IPC channels.
 */
function registerExtendedIpcRoutes({
  ipcMain,
  ipcValidator,
  app,
  isSmokeTest = false,
  getMainWindow,
  getTrayManager,
  enrichStatsForOverlay,
  syncBackgroundMonitors,
  refreshSystemTuneState,
  setTuneTransitionState,
  deps
}) {
  const {
    systemInfo,
    cleaner,
    network,
    dns,
    optimizer,
    restorePoint,
    hardware,
    diskHealth,
    batteryHealth,
    crashDoctor,
    powerInspector,
    updateAdvisor,
    gameProfiles,
    healthWizard,
    profileBackup,
    extensionsAudit,
    overlay,
    trayModule
  } = deps;

  const userDataPath = app.getPath('userData');
  const linkedIpRefresher = dns.createLinkedIpAutoRefresher({ userDataPath });
  const pendingBumpTimers = new Set();
  const rideOverlay = createRideOverlayController({
    getPreloadPath: () => path.join(__dirname, 'preload.js'),
    getAppUrl: () => {
      try {
        const curUrl = getMainWindow()?.webContents?.getURL?.() || '';
        if (curUrl) return curUrl.split('?')[0].split('#')[0];
      } catch {}
      return '';
    }
  });
  const rideSync = createRideSyncCoordinator();
  let activeRideMode = null;
  let activeRideRunId = 0;
  let rideFallbackTimer = null;
  const clearRideFallback = () => {
    if (rideFallbackTimer) {
      clearTimeout(rideFallbackTimer);
      rideFallbackTimer = null;
    }
  };
  const syncHudTuneWithTimeout = async (timeoutMs = 2500) => {
    if (typeof refreshSystemTuneState !== 'function') return;
    let timer = null;
    try {
      await Promise.race([
        Promise.resolve(refreshSystemTuneState(true)).catch(() => null),
        new Promise((resolve) => {
          timer = setTimeout(resolve, timeoutMs);
          timer.unref?.();
        })
      ]);
    } finally {
      if (timer) clearTimeout(timer);
    }
  };
  const pushTuneFlow = (mode, progress, done = false) => {
    try {
      setTuneTransitionState?.({
        phase: done ? 'idle' : (mode === 'exit' ? 'reverting' : 'applying'),
        progress: done ? 1 : Math.max(0, Math.min(1, Number(progress) || 0))
      });
    } catch {}
  };
  const triggerRide = (mode, phase = 'active', autoCompleteMs = 0, tasks = []) => {
    clearRideFallback();
    activeRideMode = phase === 'complete' ? null : mode;
    const runSeq = Date.now();
    const hasTasks = phase === 'active' && Array.isArray(tasks) && tasks.length > 0;
    const initialProgress = hasTasks ? 0.08 : (phase === 'complete' ? 1 : null);
    let capturedRunId = 0;
    try {
      const res = rideOverlay.trigger({ mode, phase, progress: initialProgress, runSeq });
      capturedRunId = Number(res?.runId) || 0;
    } catch {}
    activeRideRunId = capturedRunId;
    if (hasTasks) {
      rideSync.begin(mode, tasks, capturedRunId);
      pushTuneFlow(mode, initialProgress, false);
    } else {
      rideSync.reset();
      if (phase === 'complete') pushTuneFlow(mode, 1, true);
    }
    if (autoCompleteMs > 0 && phase === 'active') {
      rideFallbackTimer = setTimeout(() => {
        rideFallbackTimer = null;
        if (activeRideMode === mode && capturedRunId === activeRideRunId) {
          activeRideMode = null;
          rideSync.reset();
          pushTuneFlow(mode, 1, true);
          try { rideOverlay.complete(mode, capturedRunId); } catch {}
        }
      }, autoCompleteMs);
      rideFallbackTimer.unref?.();
    }
  };
  const reportRideTaskProgress = (mode, task, progress) => {
    const p = Math.max(0, Math.min(0.95, Number(progress) || 0));
    if (activeRideMode !== mode) {
      // HUD-only scenario (ride toggle is OFF): advance HUD flow directly
      pushTuneFlow(mode, p, false);
      return;
    }
    const agg = rideSync.reportProgress(mode, task, p, activeRideRunId);
    if (agg !== null) {
      // Single source of truth: push the EXACT same aggregate value to BOTH HUD & Ride
      pushTuneFlow(mode, agg, false);
      try { rideOverlay.updateProgress(mode, agg, activeRideRunId); } catch {}
    }
  };
  const completeRideTask = (mode, task) => {
    if (activeRideMode !== mode) {
      pushTuneFlow(mode, 1, true);
      return;
    }
    const res = rideSync.finishTask(mode, task, activeRideRunId);
    if (!res.matched) return;
    if (res.allDone) {
      clearRideFallback();
      activeRideMode = null;
      pushTuneFlow(mode, 1, true);
      try { rideOverlay.complete(mode, activeRideRunId); } catch {}
    } else if (res.progress !== null) {
      pushTuneFlow(mode, res.progress, false);
      try { rideOverlay.updateProgress(mode, res.progress, activeRideRunId); } catch {}
    }
  };
  let recoveryTimer = null;

  const scheduleOverlayBump = (delayMs) => {
    const t = setTimeout(() => {
      pendingBumpTimers.delete(t);
      try { overlay.bumpTopmostIfVisible?.(); } catch {}
    }, delayMs);
    pendingBumpTimers.add(t);
    t.unref?.();
    return t;
  };

  const clearPendingTimers = () => {
    if (recoveryTimer) {
      clearTimeout(recoveryTimer);
      recoveryTimer = null;
    }
    for (const t of pendingBumpTimers) {
      clearTimeout(t);
    }
    pendingBumpTimers.clear();
  };

  // Live 100% user-mode foreground & running-process Game Profile Watcher
  const gameProfileWatcher = gameProfiles.createGameProfileWatcher({
    userDataPath,
    getLatestTelemetry: () => hardware?.getLatest?.() || null,
    capturePreApplyBaseline: () => {
      try {
        const curSettings = trayModule.loadSettings();
        return {
          statsHudCorner: curSettings.statsHudCorner || 'top-left',
          statsHudMode: curSettings.statsHudMode || (curSettings.showStatsOverlay ? 'compact' : 'off'),
          showStatsOverlay: Boolean(curSettings.showStatsOverlay || (curSettings.statsHudMode && curSettings.statsHudMode !== 'off'))
        };
      } catch {
        return {};
      }
    },
    onDetectOrphanedOsState: async () => {
      if (typeof optimizer.getGamingUltraSessionMarker !== 'function') return { orphaned: false };
      const marker = await optimizer.getGamingUltraSessionMarker({ userDataPath }).catch(() => ({ sessionActive: false }));
      if (!marker || !marker.sessionActive) return { orphaned: false };
      return {
        orphaned: true,
        profile: { id: 'os-marker-orphan', name: 'Previous Game Session', processName: '' },
        baseline: {
          gamingUltraActive: false,
          previousSchemeGuid: marker.prevPowerSchemeGuid || '',
          previousAcMinCpu: marker.prevAcMinCpu,
          usedModernStandby: Boolean(marker.usedModernStandby),
          ultraRestoreValues: {
            powerSchemeGuid: marker.prevPowerSchemeGuid || '',
            acMinCpu: marker.prevAcMinCpu,
            cpMinCores: marker.prevCpMinCores,
            prioritySeparation: marker.prevPrioritySep,
            wsearchRunning: marker.prevWSearchRunning,
            usedModernStandby: Boolean(marker.usedModernStandby)
          }
        }
      };
    },
    onApplyProfile: async (profile) => {
      const applied = [];
      const baseline = {};
      const errors = [];
      const wantsGamingUltra = profile.gamingUltraMode !== undefined
        ? Boolean(profile.gamingUltraMode)
        : profile.powerPlan === 'ultimate_performance';

      // Fast path: update & show the unified Telemetry Deck HUD immediately (zero PowerShell wait)
      const applyHudTask = async () => {
        const prefMode = ['compact', 'important', 'detailed', 'off'].includes(profile.hudMode)
          ? profile.hudMode
          : 'default';
        const wantsHudAction = prefMode !== 'default'
          || (profile.hudCorner && profile.hudCorner !== 'unchanged')
          || profile.autoShowHud !== false;
        if (!wantsHudAction) return;
        const curSettings = trayModule.loadSettings();
        baseline.statsHudCorner = curSettings.statsHudCorner || 'top-left';
        baseline.statsHudMode = curSettings.statsHudMode || (curSettings.showStatsOverlay ? 'compact' : 'off');
        baseline.showStatsOverlay = Boolean(curSettings.showStatsOverlay || baseline.statsHudMode !== 'off');

        if (prefMode === 'off' || profile.hudCorner === 'hidden') {
          const nextSettings = trayModule.saveSettings({ statsHudMode: 'off', showStatsOverlay: false, _skipStartupSync: true });
          hardware.setOverlayActive?.(false);
          overlay.destroyOverlay?.();
          try {
            getMainWindow()?.webContents?.send('overlay:stateChanged', false);
            getMainWindow()?.webContents?.send('app:traySettingsChanged', nextSettings);
          } catch {}
          getTrayManager?.()?.rebuildMenu?.();
          applied.push('HUD: Off during game');
        } else {
          const targetCorner = (profile.hudCorner && profile.hudCorner !== 'unchanged')
            ? profile.hudCorner
            : (curSettings.statsHudCorner || 'top-left');
          const curMode = (curSettings.statsHudMode && curSettings.statsHudMode !== 'off') ? curSettings.statsHudMode : 'compact';
          const shouldShow = Boolean(prefMode !== 'default' || profile.autoShowHud !== false || baseline.showStatsOverlay);
          const nextMode = !shouldShow ? 'off' : (prefMode !== 'default' ? prefMode : curMode);
          const nextSettings = trayModule.saveSettings({
            statsHudCorner: targetCorner,
            statsHudMode: nextMode,
            showStatsOverlay: shouldShow,
            _skipStartupSync: true
          });
          if (shouldShow) {
            hardware.setOverlayActive?.(true);
            hardware.setDemand?.(true);
            const statsPayload = typeof enrichStatsForOverlay === 'function'
              ? enrichStatsForOverlay(hardware.getLatest?.())
              : (hardware.getLatest?.() || {});
            overlay.createOrShowOverlay?.({
              mode: nextMode,
              scale: nextSettings.statsHudScale ?? 1.0,
              corner: targetCorner,
              opacity: nextSettings.hudOpacity ?? 0.85,
              offsetX: nextSettings.statsHudOffsetX ?? 0,
              offsetY: nextSettings.statsHudOffsetY ?? 0,
              hotkey: nextSettings.hudToggleHotkey,
              stats: { ...statsPayload, activeGameProfile: profile.name }
            });
            overlay.updateOverlayCorner?.(targetCorner);
            overlay.bumpTopmostIfVisible?.();
            scheduleOverlayBump(380);
            scheduleOverlayBump(1250);
          } else {
            overlay.updateOverlayCorner?.(targetCorner);
          }
          try {
            getMainWindow()?.webContents?.send('overlay:stateChanged', shouldShow);
            getMainWindow()?.webContents?.send('app:traySettingsChanged', nextSettings);
          } catch {}
          getTrayManager?.()?.rebuildMenu?.();
          const modeLabel = nextMode.charAt(0).toUpperCase() + nextMode.slice(1);
          applied.push(shouldShow ? `HUD: ${modeLabel} · ${targetCorner}` : `HUD: ${targetCorner}`);
        }
      };

      // System tuning path: runs concurrently with HUD activation so the overlay appears immediately
      const applySystemTask = async () => {
        let gamingUltraHandledPowerAndPriority = false;
        if (wantsGamingUltra) {
          const ultraRes = await optimizer.setGamingUltraMode(true, { userDataPath, skipLedger: true }).catch((e) => ({ success: false, error: e?.message }));
          if (ultraRes?.success) {
            const beforeState = ultraRes?.beforeState && typeof ultraRes.beforeState === 'object' ? ultraRes.beforeState : null;
            baseline.gamingUltraActive = Boolean(beforeState?.active);
            baseline.previousSchemeGuid = beforeState?.powerSchemeGuid || '';
            baseline.previousAcMinCpu = beforeState?.acMinCpu ?? null;
            if (!baseline.gamingUltraActive && beforeState) {
              baseline.ultraRestoreValues = {
                powerSchemeGuid: beforeState.powerSchemeGuid || '',
                acMinCpu: beforeState.acMinCpu,
                cpMinCores: beforeState.cpMinCores,
                prioritySeparation: beforeState.prioritySeparation,
                networkThrottlingIndex: beforeState.networkThrottlingIndex,
                systemResponsiveness: beforeState.systemResponsiveness,
                gpuPriority: beforeState.gpuPriority,
                gamesPriority: beforeState.gamesPriority,
                schedulingCategory: beforeState.schedulingCategory,
                sfioPriority: beforeState.sfioPriority,
                gameDvrEnabled: beforeState.gameDvrEnabled,
                autoGameModeEnabled: beforeState.autoGameModeEnabled,
                wsearchRunning: beforeState.wsearchRunning,
                usedModernStandby: Boolean(beforeState.usedModernStandby ?? ultraRes.usedModernStandby)
              };
            }
            gamingUltraHandledPowerAndPriority = true;
            applied.push(`Gaming Ultra Mode: ${ultraRes.active ? 'ON' : 'PARTIAL'}`);
            applied.push(`Power: ${ultraRes.powerScheme || 'Ultimate Performance'}`);
            applied.push('Priority: High Foreground + MMCSS');
          } else {
            if (ultraRes?.error) errors.push(ultraRes.error);
            if (profile.powerPlan && profile.powerPlan !== 'unchanged' && typeof optimizer.applyPowerPlanByKind === 'function') {
              const planRes = await optimizer.applyPowerPlanByKind(profile.powerPlan, { userDataPath }).catch((e) => ({ success: false, error: e?.message }));
              if (planRes?.previousGuid && !baseline.previousSchemeGuid) baseline.previousSchemeGuid = planRes.previousGuid;
              if (planRes?.previousAcMinCpu !== null && planRes?.previousAcMinCpu !== undefined && baseline.previousAcMinCpu === null) {
                baseline.previousAcMinCpu = planRes.previousAcMinCpu;
              }
              if (planRes?.usedModernStandby) baseline.usedModernStandby = true;
              if (planRes?.success) {
                applied.push(`Power: ${planRes.powerScheme || profile.powerPlan}`);
              } else if (planRes?.error) {
                errors.push(planRes.error);
              }
            }
          }
        } else if (typeof optimizer.applyProfileSystemTuning === 'function') {
          // Fast path: single PowerShell round-trip for power plan + foreground scheduler priority
          const combined = await optimizer.applyProfileSystemTuning(profile, { userDataPath }).catch((e) => ({ success: false, applied: [], baseline: {}, error: e?.message }));
          if (combined?.baseline && typeof combined.baseline === 'object') {
            Object.assign(baseline, combined.baseline);
          }
          if (Array.isArray(combined?.applied) && combined.applied.length > 0) {
            applied.push(...combined.applied);
          }
          if (combined?.error) errors.push(combined.error);
          gamingUltraHandledPowerAndPriority = true;
        } else if (profile.powerPlan && profile.powerPlan !== 'unchanged') {
          const planRes = await optimizer.applyPowerPlanByKind?.(profile.powerPlan, { userDataPath }).catch((e) => ({ success: false, error: e?.message }));
          if (planRes?.previousGuid) baseline.previousSchemeGuid = planRes.previousGuid;
          if (planRes?.previousAcMinCpu !== null && planRes?.previousAcMinCpu !== undefined) {
            baseline.previousAcMinCpu = planRes.previousAcMinCpu;
          }
          if (planRes?.usedModernStandby) baseline.usedModernStandby = true;
          if (planRes?.success) {
            applied.push(`Power: ${planRes.powerScheme || profile.powerPlan}`);
          } else if (planRes?.error) {
            errors.push(planRes.error);
          }
        }

        if (profile.priorityMode === 'high_foreground' && !gamingUltraHandledPowerAndPriority && typeof optimizer.applyGamingSchedulerPriority === 'function') {
          const priRes = await optimizer.applyGamingSchedulerPriority('high_foreground', { userDataPath }).catch((e) => ({ success: false, error: e?.message }));
          if (priRes?.success) {
            baseline.priorityBaseline = priRes.baseline || { prioritySeparation: 2, gpuPriority: 8, priority: 2, schedulingCategory: 'Medium', sfioPriority: 'Normal' };
            applied.push('Priority: High Foreground + MMCSS');
          } else if (priRes?.error) {
            errors.push(priRes.error);
          }
        }
      };

      const hudTask = applyHudTask().then(() => {
        reportRideTaskProgress('launch', 'profile', 0.25);
      });
      const sysTask = Promise.resolve().then(() => {
        reportRideTaskProgress('launch', 'profile', 0.45);
        return applySystemTask();
      }).then(() => {
        reportRideTaskProgress('launch', 'profile', 0.85);
      });
      const results = await Promise.allSettled([hudTask, sysTask]);
      for (const r of results) {
        if (r.status === 'rejected') {
          const msg = r.reason?.message || String(r.reason);
          errors.push(msg);
          suiteLogger.warn('game-watcher', `Partial profile apply error: ${msg}`);
        }
      }
      // Refresh cached OS tune state & push immediate HUD update BEFORE marking ride complete
      await syncHudTuneWithTimeout(2500);
      completeRideTask('launch', 'profile');
      return { applied, baseline, error: errors.filter(Boolean).join('; ') };
    },
    onRevertProfile: async (_profile, baseline) => {
      // Restore unified HUD instantaneously in parallel with system settings revert
      const revertHudTask = async () => {
        if (!baseline || !baseline.statsHudCorner) return;
        const restoredMode = baseline.statsHudMode || (baseline.showStatsOverlay ? 'compact' : 'off');
        const restoredShow = restoredMode !== 'off';
        const nextSettings = trayModule.saveSettings({
          statsHudCorner: baseline.statsHudCorner,
          statsHudMode: restoredMode,
          showStatsOverlay: restoredShow,
          _skipStartupSync: true
        });
        overlay.updateOverlayCorner?.(baseline.statsHudCorner);
        if (!restoredShow) {
          hardware.setOverlayActive?.(false);
          overlay.destroyOverlay?.();
        } else {
          const statsPayload = typeof enrichStatsForOverlay === 'function'
            ? enrichStatsForOverlay(hardware.getLatest?.())
            : (hardware.getLatest?.() || {});
          overlay.createOrShowOverlay?.({
            mode: restoredMode,
            scale: nextSettings.statsHudScale ?? 1.0,
            corner: baseline.statsHudCorner,
            opacity: nextSettings.hudOpacity ?? 0.85,
            offsetX: nextSettings.statsHudOffsetX ?? 0,
            offsetY: nextSettings.statsHudOffsetY ?? 0,
            hotkey: nextSettings.hudToggleHotkey,
            stats: statsPayload
          });
        }
        try {
          getMainWindow()?.webContents?.send('overlay:stateChanged', restoredShow);
          getMainWindow()?.webContents?.send('app:traySettingsChanged', nextSettings);
        } catch {}
        getTrayManager?.()?.rebuildMenu?.();
      };

      const revertErrors = [];
      const revertSystemTask = async () => {
        let restoredByUltra = false;
        if (baseline && typeof baseline.gamingUltraActive === 'boolean' && !baseline.gamingUltraActive) {
          const ultraOff = baseline.ultraRestoreValues
            ? await optimizer.setGamingUltraMode(false, {
                userDataPath,
                skipLedger: true,
                restoreValues: baseline.ultraRestoreValues
              }).catch((e) => ({ success: false, error: e?.message }))
            : await optimizer.setGamingUltraMode(false, { userDataPath, skipLedger: true }).catch((e) => ({ success: false, error: e?.message }));
          if (ultraOff?.error) revertErrors.push(ultraOff.error);
          restoredByUltra = Boolean(ultraOff?.success !== false);
        }
        if (!restoredByUltra && baseline && typeof optimizer.revertProfileSystemTuning === 'function' && (baseline.priorityBaseline || baseline.previousSchemeGuid)) {
          const combOff = await optimizer.revertProfileSystemTuning(baseline, { userDataPath }).catch((e) => ({ success: false, error: e?.message }));
          if (combOff?.error) revertErrors.push(combOff.error);
        } else {
          if (!restoredByUltra && baseline && baseline.priorityBaseline && typeof optimizer.applyGamingSchedulerPriority === 'function') {
            const priOff = await optimizer.applyGamingSchedulerPriority('restore', {
              userDataPath,
              baseline: baseline.priorityBaseline
            }).catch((e) => ({ success: false, error: e?.message }));
            if (priOff?.error) revertErrors.push(priOff.error);
          }
          if (!restoredByUltra && baseline && baseline.previousSchemeGuid) {
            const planOff = await optimizer.applyPowerPlanByKind?.(baseline.previousSchemeGuid, {
              userDataPath,
              restoreAcMinCpu: baseline.previousAcMinCpu,
              restoreCpuFloors: Boolean(baseline.usedModernStandby)
            }).catch((e) => ({ success: false, error: e?.message }));
            if (planOff?.error) revertErrors.push(planOff.error);
          }
        }
      };

      const hudRevert = revertHudTask().then(() => {
        reportRideTaskProgress('exit', 'profile', 0.25);
      });
      const sysRevert = Promise.resolve().then(() => {
        reportRideTaskProgress('exit', 'profile', 0.45);
        return revertSystemTask();
      }).then(() => {
        reportRideTaskProgress('exit', 'profile', 0.85);
      });
      const results = await Promise.allSettled([hudRevert, sysRevert]);
      for (const r of results) {
        if (r.status === 'rejected') {
          const msg = r.reason?.message || String(r.reason);
          revertErrors.push(msg);
          suiteLogger.warn('game-watcher', `Profile revert error: ${msg}`);
        }
      }
      // Refresh cached OS tune state & push immediate HUD update BEFORE marking exit ride complete
      await syncHudTuneWithTimeout(2500);
      completeRideTask('exit', 'profile');
      return { reverted: revertErrors.length === 0, error: revertErrors.filter(Boolean).join('; ') };
    },
    onStateChange: (status) => {
      try {
        getMainWindow()?.webContents?.send('gaming:watcherStatusChanged', status);
      } catch {}
      try { syncBackgroundMonitors?.(); } catch {}
      try {
        const nextActiveName = status?.activeProfile?.name || status?.activeGameName || '';
        const nextProfileId = status?.activeProfile?.id || '';
        const isNowActive = Boolean(status?.activeProfile || status?.active);
        const switchedProfile = Boolean(
          isNowActive && wasWatcherActive && nextProfileId && wasWatcherProfileId && nextProfileId !== wasWatcherProfileId
        );
        const lpState = pregameLaunchpad?.getState?.() || {};
        const rideEnabled = lpState.rideTransitionEnabled !== false;
        const autoTrig = Boolean(lpState.autoTriggerEnabled);
        if ((isNowActive && !wasWatcherActive) || switchedProfile) {
          const hasProfile = Boolean(status?.activeProfile);
          if (rideEnabled && (autoTrig || hasProfile)) {
            const launchTasks = [];
            if (hasProfile) launchTasks.push('profile');
            if (autoTrig && isNowActive && !wasWatcherActive) launchTasks.push('launchpad');
            triggerRide('launch', 'active', 18000, launchTasks);
          } else if (hasProfile || autoTrig) {
            // HUD-only smooth flow when ride animation toggle is OFF
            pushTuneFlow('launch', 0.08, false);
          }
          if (isNowActive && !wasWatcherActive) {
            const prof = status?.activeProfile || null;
            const trimCheck = canAllowBackgroundRamTrim(prof, { gameName: nextActiveName });
            const profileHandledUltra = Boolean(
              prof && (prof.gamingUltraMode !== undefined ? prof.gamingUltraMode : prof.powerPlan === 'ultimate_performance')
            );
            void pregameLaunchpad?.handleAutoGameEvent('game-started', {
              gameName: nextActiveName,
              allowBackgroundRamTrim: trimCheck.allowed,
              profileHandledUltra
            }).catch(() => {});
            void automationRules?.handleEvent('game_launch', {
              gameName: nextActiveName,
              gameActive: true,
              allowBackgroundRamTrim: trimCheck.allowed
            }).catch(() => {});
          }
        } else if (!isNowActive && wasWatcherActive) {
          const hadProfile = Boolean(wasWatcherProfileActive);
          const hasLpSession = Boolean(
            lpState.autoRestoreOnExit !== false &&
            (lpState.activeSession || (Array.isArray(lpState.appliedSteps) && lpState.appliedSteps.length > 0))
          );
          if (rideEnabled && (autoTrig || hadProfile || hasLpSession)) {
            const exitTasks = [];
            if (hadProfile) exitTasks.push('profile');
            if (hasLpSession) exitTasks.push('launchpad');
            triggerRide('exit', 'active', 18000, exitTasks);
          } else if (hadProfile || hasLpSession) {
            // HUD-only smooth flow when ride animation toggle is OFF
            pushTuneFlow('exit', 0.08, false);
          }
          void pregameLaunchpad?.handleAutoGameEvent('game-exited', { gameName: lastWatcherGameName }).catch(() => {});
          void automationRules?.handleEvent('game_exit', { gameName: lastWatcherGameName, gameActive: false }).catch(() => {});
        }
        wasWatcherActive = isNowActive;
        wasWatcherProfileActive = Boolean(status?.activeProfile);
        wasWatcherProfileId = nextProfileId;
        lastWatcherGameName = nextActiveName;
      } catch {}
    },
    onSessionDigest: (digest) => {
      try {
        getMainWindow()?.webContents?.send('gaming:sessionDigestRecorded', digest);
      } catch {}
    }
  });

  let wasWatcherActive = false;
  let wasWatcherProfileActive = false;
  let wasWatcherProfileId = '';
  let lastWatcherGameName = '';
  let focusShieldActive = false;

  const checkGameActiveAndTrimSafety = async () => {
    try {
      const st = gameProfileWatcher?.getStatus?.() || {};
      const prof = st?.activeProfile || null;
      const active = Boolean(prof || st?.active);
      const gameName = prof?.name || st?.activeGameName || '';
      let runningNames = [];
      let procScanFailed = false;
      if (active && prof?.allowBackgroundRamTrim) {
        const scanned = await queryAllRunningProcessNames(gameProfiles.parseTasklistCsvNames, 3000);
        if (scanned === null) {
          procScanFailed = true;
        } else {
          runningNames = scanned;
        }
      }
      const antiCheatRunning = active && (procScanFailed || isLiveAntiCheatRunning(runningNames));
      const isFpsGame = active && (isFpsOrEsportsGame(prof?.processName) || isFpsOrEsportsGame(prof?.name) || isFpsOrEsportsGame(gameName));
      const trimCheck = active
        ? (procScanFailed
          ? { allowed: false, reason: 'Blocked: could not verify running processes for anti-cheat safety.' }
          : canAllowBackgroundRamTrim(prof, { runningProcessNames: runningNames, gameName }))
        : { allowed: false, reason: '' };
      return {
        active,
        gameName,
        activeProfile: prof,
        antiCheatRunning,
        isFpsGame,
        allowBackgroundRamTrim: trimCheck.allowed,
        trimGuardReason: trimCheck.reason
      };
    } catch {
      return { active: false, gameName: '', antiCheatRunning: false, isFpsGame: false, allowBackgroundRamTrim: false, trimGuardReason: '' };
    }
  };

  const pregameLaunchpad = pregameLaunchpadModule.createPreGameLaunchpad({
    userDataPath,
    isGameActive: checkGameActiveAndTrimSafety,
    checkSystemHealthAndDrivers: async () => {
      try {
        const osMod = require('os');
        const hw = hardware.getLatest?.() || {};
        const freeRamGb = Number((osMod.freemem() / (1024 ** 3)).toFixed(1));
        const totalRamGb = Number((osMod.totalmem() / (1024 ** 3)).toFixed(1));
        const warnings = [];
        if (totalRamGb > 0 && freeRamGb < 3.0) {
          warnings.push(`Low free RAM (${freeRamGb.toFixed(1)} GB available). Consider trimming idle browsers before play.`);
        }
        const gpuTemp = Number(hw.gpuTemp);
        if (Number.isFinite(gpuTemp) && gpuTemp >= 80) {
          warnings.push(`GPU already warm (${Math.round(gpuTemp)}°C). Check fan curve or airflow.`);
        }
        const cpuTemp = Number(hw.cpuTemp);
        if (Number.isFinite(cpuTemp) && cpuTemp >= 85) {
          warnings.push(`CPU already warm (${Math.round(cpuTemp)}°C). Check cooler load or background tasks.`);
        }
        let wuLock = { rebootPending: false };
        if (typeof telemetryService?.checkWindowsUpdateLockNative === 'function') {
          wuLock = await telemetryService.checkWindowsUpdateLockNative({ timeoutMs: 2500 }).catch(() => ({ rebootPending: false }));
          if (wuLock?.rebootPending) {
            warnings.push('Windows Update has a pending reboot that may interrupt background drivers.');
          }
        }
        let binStatus = { valid: true, stale: false, reason: 'ok' };
        if (typeof telemetryService?.getBinaryStatus === 'function') {
          binStatus = telemetryService.getBinaryStatus() || binStatus;
          if (binStatus.valid === false) {
            warnings.push('Native telemetry helper missing or failed SHA-256 verification (run npm run build:native on Windows x64).');
          } else if (binStatus.reason === 'missing_source_stamp') {
            warnings.push('Telemetry helper source stamp missing (run npm run build:native on Windows x64) for live Frame Gen.');
          } else if (binStatus.stale) {
            warnings.push('Telemetry helper needs rebuild (npm run build:native on Windows x64) for live Frame Gen.');
          }
        }
        const helperIssue = binStatus.valid === false || Boolean(binStatus.stale);
        const gpuDriverLabel = hw.gpuName
          ? (helperIssue ? `${hw.gpuName} (${binStatus.valid === false ? 'Helper missing' : 'Helper stale'})` : hw.gpuName)
          : (binStatus.valid === false ? 'Helper missing' : (binStatus.stale ? 'Helper stale' : 'User-Mode OK'));
        return {
          ok: true,
          status: warnings.length > 0 ? 'warning' : 'ok',
          freeRamGb,
          totalRamGb,
          gpuDriverLabel,
          rebootPending: Boolean(wuLock?.rebootPending),
          telemetryBinaryValid: binStatus.valid !== false,
          telemetryBinaryStale: Boolean(binStatus.stale),
          telemetryBinaryReason: helperIssue ? String(binStatus.reason || '') : '',
          warnings,
          summary: warnings.length === 0
            ? `${freeRamGb.toFixed(1)} GB RAM free, thermals nominal, no pending reboot flags.`
            : warnings.join(' · ')
        };
      } catch (err) {
        return { ok: false, warnings: [], error: err?.message || 'Health & driver scan unavailable.' };
      }
    },
    trimSystemRam: async () => {
      const trimFn = typeof optimizer.flushRamWorkingSet === 'function'
        ? optimizer.flushRamWorkingSet
        : null;
      if (trimFn) {
        const r = await trimFn();
        const totalMb = Math.round(os.totalmem() / (1024 * 1024));
        const freedBytes = Number(r?.freedBytes);
        const hasFreedBytes = Number.isFinite(freedBytes) && freedBytes >= 0;
        const freedMb = hasFreedBytes
          ? Math.round(freedBytes / (1024 * 1024))
          : (Number(r?.freedMB ?? r?.freedMb ?? r?.reclaimedMB ?? r?.reclaimedMb ?? 0) || 0);
        const initFreeGb = Number(r?.initialFreeGB);
        const newFreeGb = Number(r?.newFreeGB);
        const beforeMb = Number.isFinite(initFreeGb) && totalMb > 0
          ? Math.max(0, Math.round(totalMb - initFreeGb * 1024))
          : (Number(r?.beforeMB ?? r?.beforeMb ?? 0) || 0);
        const afterMb = Number.isFinite(newFreeGb) && totalMb > 0
          ? Math.max(0, Math.round(totalMb - newFreeGb * 1024))
          : (Number(r?.afterMB ?? r?.afterMb ?? 0) || 0);
        return {
          ok: Boolean(r?.success !== false),
          freedMb,
          beforeMb,
          afterMb,
          trimmedCount: Number(r?.trimmedCount) || 0,
          reason: r?.error || r?.message || ''
        };
      }
      return { ok: false, skipped: true, reason: 'System RAM trim helper unavailable.' };
    },
    trimBrowserRam: async () => {
      return await browserMemory.freeSelectedBrowserMemory(browserMemory.ALLOWED_BROWSER_IDS, {
        protectForeground: true,
        minWorkingSetMb: 40
      });
    },
    getGamingUltraStatus: async () => await optimizer.getGamingUltraModeStatus(),
    setGamingUltraMode: async (enable) => await optimizer.setGamingUltraMode(Boolean(enable), { userDataPath, skipLedger: true }),
    probeDnsLatency: async () => {
      try {
        const adapters = await network.getNetworkAdapters?.().catch(() => []);
        const primary = Array.isArray(adapters) && adapters[0]?.Name ? adapters[0].Name : '';
        const curDns = primary ? await dns.getCurrentDns?.(primary, userDataPath).catch(() => null) : null;
        const pingRes = await network.runPing?.('1.1.1.1', 2).catch(() => null);
        const avgMs = Number(pingRes?.avgMs ?? pingRes?.avg ?? 0) || null;
        return {
          ok: true,
          beforeMs: avgMs,
          afterMs: avgMs,
          presetName: curDns?.presetName || 'System DNS',
          dohActive: Boolean(curDns?.dohActive)
        };
      } catch (err) {
        return { ok: false, error: err?.message || 'DNS probe failed.' };
      }
    },
    setFocusShield: async (enabled) => {
      focusShieldActive = Boolean(enabled);
      return { success: true, active: focusShieldActive };
    },
    recordLedger: async (entry) => {
      try {
        await configLedger.recordSuiteChange?.(entry, userDataPath);
      } catch {}
    },
    onProgress: (payload) => {
      try {
        getMainWindow()?.webContents?.send('launchpad:progress', payload);
      } catch {}
      try {
        if (activeRideMode === 'launch') {
          if (payload?.phase === 'ready') {
            completeRideTask('launch', 'launchpad');
          } else if (Number.isFinite(Number(payload?.readinessPercent))) {
            reportRideTaskProgress('launch', 'launchpad', Math.max(0, Math.min(0.95, Number(payload.readinessPercent) / 100)));
          }
        } else if (activeRideMode === 'exit') {
          if (payload?.phase === 'restored') {
            completeRideTask('exit', 'launchpad');
          } else if (payload?.phase === 'reverting' && Number.isFinite(Number(payload?.revertPercent))) {
            reportRideTaskProgress('exit', 'launchpad', Math.max(0, Math.min(0.95, Number(payload.revertPercent) / 100)));
          }
        }
      } catch {}
    }
  });

  const automationRules = automationRulesModule.createAutomationRulesEngine({
    userDataPath,
    isGameActive: checkGameActiveAndTrimSafety,
    getGamingUltraStatus: async () => await optimizer.getGamingUltraModeStatus(),
    setGamingUltraMode: async (enable) => await optimizer.setGamingUltraMode(Boolean(enable), { userDataPath, skipLedger: true }),
    restoreDefaults: async (reason) => await pregameLaunchpad.revertAll(reason || 'automation-rule'),
    trimIdleRam: async () => {
      if (typeof optimizer.flushRamWorkingSet === 'function') {
        const r = await optimizer.flushRamWorkingSet();
        const bytes = Number(r?.freedBytes ?? 0) || 0;
        return { ok: Boolean(r?.success !== false), freedMb: bytes / (1024 * 1024), error: r?.error };
      }
      return { ok: false, error: 'System RAM trim unavailable.' };
    },
    trimBrowsers: async () => await browserMemory.freeSelectedBrowserMemory(browserMemory.ALLOWED_BROWSER_IDS, {
      protectForeground: true,
      minWorkingSetMb: 40
    }),
    getCurrentDns: async () => {
      const adapters = await network.getNetworkAdapters?.().catch(() => []);
      const primary = Array.isArray(adapters) && adapters[0]?.Name ? adapters[0].Name : '';
      return primary ? await dns.getCurrentDns?.(primary, userDataPath).catch(() => ({ presetId: 'dhcp', presetName: 'System DHCP' })) : { presetId: 'dhcp', presetName: 'System DHCP' };
    },
    switchDns: async (preset) => {
      const adapters = await network.getNetworkAdapters?.().catch(() => []);
      const primary = Array.isArray(adapters) && adapters[0]?.Name ? adapters[0].Name : '';
      if (!primary) return { success: false, error: 'No active adapter found.' };
      if (preset === 'dhcp') {
        const res = await dns.revertToDefaultDns?.(primary, { userDataPath });
        return { ...(res || { success: false }), presetName: 'System DHCP' };
      }
      const presetObj = dns.PRESETS?.[preset];
      if (!presetObj) return { success: false, error: `Unknown DNS preset: ${preset}` };
      const res = await dns.setDnsServers?.(primary, presetObj.ipv4 || [], presetObj.ipv6 || [], {
        userDataPath,
        dohTemplate: presetObj.doh
      });
      return { ...(res || { success: false }), presetName: presetObj.name || preset.toUpperCase() };
    },
    probeDnsLatency: async () => {
      const adapters = await network.getNetworkAdapters?.().catch(() => []);
      const primary = Array.isArray(adapters) && adapters[0]?.Name ? adapters[0].Name : '';
      const curDns = primary ? await dns.getCurrentDns?.(primary, userDataPath).catch(() => null) : null;
      const pingRes = await network.runPing?.('1.1.1.1', 2).catch(() => null);
      return {
        ok: pingRes?.success !== false,
        pingMs: Number(pingRes?.avgLatency ?? pingRes?.avgMs ?? 0) || null,
        presetName: curDns?.presetName || 'System DNS'
      };
    },
    quickCleanTemp: async () => {
      if (typeof cleaner.quickCleanCache === 'function') {
        const res = await cleaner.quickCleanCache().catch((e) => ({ success: false, error: e?.message }));
        const freedBytes = Number(res?.totalFreed ?? 0) || 0;
        return { success: res?.success !== false, freedMb: freedBytes / (1024 * 1024), error: res?.error };
      }
      return { success: false, error: 'Cleaner unavailable.' };
    },
    recordLedger: async (entry) => {
      try { await configLedger.recordSuiteChange?.(entry, userDataPath); } catch {}
    },
    onUpdate: (nextState) => {
      try { getMainWindow()?.webContents?.send('automation:updated', nextState); } catch {}
    }
  });

  // Non-blocking startup recovery with bounded retries if a transient OS/elevation error occurs.
  if (!isSmokeTest) {
    const RECOVERY_RETRY_DELAYS_MS = [15000, 45000, 90000];
    const runStartupRecovery = async (attemptIdx = 0) => {
      recoveryTimer = null;
      const res = await gameProfileWatcher.recoverOrphanedSession?.().catch(() => null);
      if (res && res.error && attemptIdx < RECOVERY_RETRY_DELAYS_MS.length) {
        recoveryTimer = setTimeout(() => {
          void runStartupRecovery(attemptIdx + 1);
        }, RECOVERY_RETRY_DELAYS_MS[attemptIdx]);
        recoveryTimer.unref?.();
      }
    };
    recoveryTimer = setTimeout(() => {
      void runStartupRecovery(0);
    }, 1500);
    recoveryTimer.unref?.();
  }

  if (typeof gameProfileWatcher.destroy === 'function') {
    const origDestroy = gameProfileWatcher.destroy.bind(gameProfileWatcher);
    gameProfileWatcher.destroy = () => {
      clearPendingTimers();
      return origDestroy();
    };
  }

  const TREND_DEDUPE_WINDOW_MS = 6 * 60 * 60 * 1000;
  ipcMain.handle('system:getDiskSmartHealth', ipcValidator.guard('system:getDiskSmartHealth', async (_e, forceRefresh) => {
    const res = await diskHealth.getDiskSmartHealth({ forceRefresh: Boolean(forceRefresh) });
    if (res && Array.isArray(res.drives)) {
      for (const drv of res.drives) {
        try {
          rigTrends.recordSmartSnapshot({
            driveId: drv.deviceId || drv.friendlyName,
            model: drv.friendlyName || drv.deviceId,
            wearPercent: drv.wearPercent,
            tbwWrittenGB: null,
            powerOnHours: drv.powerOnHours,
            mediaErrors: (Number(drv.readErrorsTotal) || 0) + (Number(drv.writeErrorsTotal) || 0),
            peakTempC: drv.temperatureC,
            healthStatus: drv.healthStatus
          }, userDataPath, { dedupeWindowMs: TREND_DEDUPE_WINDOW_MS });
        } catch {}
      }
    }
    return res;
  }));
  ipcMain.handle('storage:analyzeDiskSpaceTree', ipcValidator.guard('storage:analyzeDiskSpaceTree', async (_e, rootPath, options) => {
    return await diskHealth.analyzeDiskSpaceTree(rootPath, options || {});
  }));
  ipcMain.handle('storage:abortDiskTreeScan', ipcValidator.safeHandler('storage:abortDiskTreeScan', () => diskHealth.abortDiskTreeScan()));
  ipcMain.handle('system:getBatteryHealth', ipcValidator.guard('system:getBatteryHealth', async (_e, forceRefresh) => {
    const res = await batteryHealth.getBatteryHealthReport({ forceRefresh: Boolean(forceRefresh) });
    if (res && res.hasBattery && (res.wearPercent !== null || res.healthPercent !== null)) {
      try {
        rigTrends.recordBatteryTrend({
          wearPercent: res.wearPercent,
          healthPercent: res.healthPercent,
          chargePercent: res.chargePercent,
          cycleCount: res.cycleCount,
          onAcPower: /charging|ac|plugged/i.test(String(res.statusLabel || '')) ? true : (/discharging/i.test(String(res.statusLabel || '')) ? false : null)
        }, userDataPath, { dedupeWindowMs: TREND_DEDUPE_WINDOW_MS });
      } catch {}
    }
    return res;
  }));
  ipcMain.handle('system:analyzeCrashes', ipcValidator.guard('system:analyzeCrashes', async (_e, options) => {
    return await crashDoctor.analyzeSystemCrashes(options || {});
  }));
  ipcMain.handle('system:inspectPowerAndWake', ipcValidator.guard('system:inspectPowerAndWake', async (_e, forceRefresh) => {
    return await powerInspector.inspectPowerAndWake({ forceRefresh: Boolean(forceRefresh) });
  }));
  ipcMain.handle('system:getUpdateAndDriverAdvisor', ipcValidator.guard('system:getUpdateAndDriverAdvisor', async (_e, forceRefresh) => {
    return await updateAdvisor.getUpdateAndDriverAdvisor({ forceRefresh: Boolean(forceRefresh) });
  }));

  // Per-game profiles, live watcher, .exe picker, manual engage & post-game digests
  ipcMain.handle('gaming:getGameProfiles', ipcValidator.safeHandler('gaming:getGameProfiles', () => gameProfiles.loadGameProfiles(userDataPath)));
  ipcMain.handle('gaming:saveGameProfiles', ipcValidator.guard('gaming:saveGameProfiles', (_e, profiles) => {
    const res = gameProfiles.saveGameProfiles(profiles, userDataPath);
    const status = gameProfileWatcher.notifyProfilesChanged?.(res.profiles);
    return { ...res, ...(status ? { status } : {}) };
  }));
  ipcMain.handle('gaming:browseExe', ipcValidator.safeHandler('gaming:browseExe', async () => {
    const { dialog } = require('electron');
    const pathMod = require('path');
    const win = getMainWindow?.();
    const res = await dialog.showOpenDialog(win || undefined, {
      title: 'Select Game Executable (.exe)',
      properties: ['openFile'],
      filters: [{ name: 'Windows Executables', extensions: ['exe'] }]
    });
    if (res.canceled || !Array.isArray(res.filePaths) || !res.filePaths[0]) {
      return { canceled: true };
    }
    const fullPath = res.filePaths[0];
    const processName = pathMod.basename(fullPath);
    const base = processName.replace(/\.exe$/i, '');
    if (gameProfiles.isDisallowedGameProfileProcess(base)) {
      return { canceled: false, blocked: true, error: `${processName} is a system, launcher, or anti-cheat agent process and cannot be profiled.` };
    }
    return {
      canceled: false,
      blocked: false,
      fullPath,
      processName,
      suggestedName: gameProfiles.suggestGameNameFromExe(processName)
    };
  }));
  ipcMain.handle('gaming:detectInstalledGames', ipcValidator.safeHandler('gaming:detectInstalledGames', async () => {
    return typeof gameProfiles.detectInstalledGamesAsync === 'function'
      ? await gameProfiles.detectInstalledGamesAsync()
      : gameProfiles.detectInstalledGames();
  }));
  ipcMain.handle('gaming:listRunningProcesses', ipcValidator.safeHandler('gaming:listRunningProcesses', async () => await gameProfiles.listRunningUserProcesses()));
  ipcMain.handle('gaming:getGameWatcherStatus', ipcValidator.safeHandler('gaming:getGameWatcherStatus', () => gameProfileWatcher.getStatus()));
  ipcMain.handle('gaming:configureGameWatcher', ipcValidator.guard('gaming:configureGameWatcher', (_e, patch) => {
    return gameProfileWatcher.configure(patch || {});
  }));
  ipcMain.handle('gaming:engageProfileNow', ipcValidator.guard('gaming:engageProfileNow', async (_e, profileId) => {
    return await gameProfileWatcher.engageProfileManually(profileId);
  }));
  ipcMain.handle('gaming:disengageActiveProfile', ipcValidator.safeHandler('gaming:disengageActiveProfile', async () => {
    return await gameProfileWatcher.disengageActiveProfile('manual-end');
  }));
  ipcMain.handle('gaming:getGameSessionDigests', ipcValidator.safeHandler('gaming:getGameSessionDigests', () => gameProfileWatcher.getSessionDigests()));
  ipcMain.handle('gaming:clearGameSessionDigests', ipcValidator.safeHandler('gaming:clearGameSessionDigests', () => gameProfileWatcher.clearSessionDigests()));

  // Frame-time & thermal analytics
  ipcMain.handle('hardware:getFrameTimeSession', ipcValidator.safeHandler('hardware:getFrameTimeSession', () => {
    try {
      return hardware.getFrameTimeSessionSummary();
    } catch (err) {
      return {
        sampleCount: 0,
        appName: '',
        avgFps: 0,
        fps1Low: 0,
        fps01Low: 0,
        avgFrameTimeMs: 0,
        p99FrameTimeMs: 0,
        maxFrameTimeMs: 0,
        stutterCount: 0,
        stutterRatePct: 0,
        peakCpuTemp: null,
        peakGpuTemp: null,
        avgCpuTemp: null,
        avgGpuTemp: null,
        throttleCount: 0,
        hasThermalData: false,
        smoothnessGrade: 'No Session Data',
        samples: [],
        error: err?.message || 'Frame-time session unavailable'
      };
    }
  }));
  ipcMain.handle('hardware:resetFrameTimeSession', ipcValidator.safeHandler('hardware:resetFrameTimeSession', () => {
    try {
      return hardware.resetFrameTimeSession();
    } catch (err) {
      return { reset: false, error: err?.message || 'Failed to reset frame-time session' };
    }
  }));
  ipcMain.handle('hardware:exportFrameTimeCsv', ipcValidator.safeHandler('hardware:exportFrameTimeCsv', () => {
    try {
      const csv = hardware.exportFrameTimeCsv();
      if (csv) {
        try { clipboard.writeText(csv); } catch {}
      }
      return { success: true, csv: typeof csv === 'string' ? csv : '' };
    } catch (err) {
      return { success: false, csv: '', error: err?.message || 'Failed to export frame-time CSV' };
    }
  }));

  // Network route diagnostics, Health Wizard, Profile Backup, Extensions, NextDNS Auto-Refresh
  ipcMain.handle('network:runRouteDiagnostics', ipcValidator.guard('network:runRouteDiagnostics', async (_e, targetHost, maxHops) => {
    return await network.runRouteDiagnostics(targetHost || '1.1.1.1', maxHops || 12);
  }));
  ipcMain.handle('system:getHealthWizardPlan', ipcValidator.safeHandler('system:getHealthWizardPlan', async () => {
    const [sysStats, drives, startups, smart, crashes, rp, adapters] = await Promise.all([
      systemInfo.getSystemStats().catch(() => ({})),
      optimizer.getDriveSpace().catch(() => []),
      optimizer.getStartupPrograms().catch(() => []),
      diskHealth.getDiskSmartHealth().catch(() => ({ drives: [] })),
      crashDoctor.analyzeSystemCrashes({ lookbackDays: 30 }).catch(() => ({ counts: {} })),
      restorePoint.getRestorePoints().catch(() => ({ points: [] })),
      network.getNetworkAdapters().catch(() => [])
    ]);
    const primaryAdapter = Array.isArray(adapters) && adapters.length > 0 ? adapters[0].Name : null;
    const dnsCur = primaryAdapter
      ? await dns.getCurrentDns(primaryAdapter, userDataPath).catch(() => null)
      : null;
    const maintenanceState = typeof healthWizard.loadMaintenanceState === 'function'
      ? healthWizard.loadMaintenanceState(userDataPath)
      : {};
    const dnsDohActive = dnsCur ? Boolean(dnsCur.dohActive || dnsCur.dohEnabled) : undefined;
    return healthWizard.computeSystemHealthScore({
      drives,
      startups,
      memUsagePercent: sysStats?.memUsagePercent || 0,
      smartDrives: smart?.drives || [],
      crashCounts: crashes?.counts || {},
      dnsDohActive,
      hasRecentRestorePoint: Array.isArray(rp?.points) && rp.points.length > 0,
      maintenanceState
    });
  }));

  ipcMain.handle('system:applyHealthFix', ipcValidator.guard('system:applyHealthFix', async (_e, actionKind) => {
    try {
      if (actionKind === 'delay_startups') {
        const res = await optimizer.delayNonCriticalStartupApps({ userDataPath, keepImmediateCount: 2, delaySeconds: 45 });
        if (res?.success) {
          healthWizard.recordMaintenanceCompletion?.('delay_startups', userDataPath, {
            note: res.message || `Delayed ${res.delayedCount} startup app(s) (+45s)`
          });
        }
        return {
          success: Boolean(res?.success),
          note: res?.message || res?.error || 'Startup queue processed',
          requiresAdmin: Boolean(res?.requiresAdmin),
          error: res?.error || null
        };
      }

      if (actionKind === 'enable_doh') {
        const adapters = await network.getNetworkAdapters().catch(() => []);
        const primaryAdapter = Array.isArray(adapters) && adapters.length > 0 ? adapters[0].Name : '';
        if (!primaryAdapter) {
          return { success: false, error: 'No active network adapter detected.' };
        }
        const preset = dns.PRESETS?.cloudflare;
        if (!preset) {
          return { success: false, error: 'Cloudflare DoH preset unavailable.' };
        }
        const res = await dns.setDnsServers(primaryAdapter, preset.ipv4, preset.ipv6, {
          dohTemplate: preset.doh,
          userDataPath
        });
        if (res?.success) {
          healthWizard.recordMaintenanceCompletion?.('enable_doh', userDataPath, {
            note: `Cloudflare DoH active on ${primaryAdapter}`
          });
          return {
            success: true,
            note: `Encrypted Cloudflare DoH active on ${primaryAdapter}`
          };
        }
        const errMsg = res?.error || 'Administrator privileges required to configure DoH DNS.';
        return {
          success: false,
          requiresAdmin: /administrator|privilege|access|denied/i.test(errMsg),
          error: errMsg
        };
      }

      if (actionKind === 'quick_clean' && cleaner?.quickCleanCache) {
        const res = await cleaner.quickCleanCache();
        if (res?.success) {
          healthWizard.recordMaintenanceCompletion?.('quick_clean', userDataPath, {
            note: `Freed ${res.freedFormatted || '0 B'}`
          });
        }
        return { success: Boolean(res?.success), note: res?.success ? `Freed ${res.freedFormatted || 'temp caches'}` : (res?.error || 'Skipped'), error: res?.error || null };
      }

      if (actionKind === 'flush_dns') {
        const res = await network.flushDns();
        if (res?.success) {
          healthWizard.recordMaintenanceCompletion?.('flush_dns', userDataPath, { note: 'DNS resolver cache flushed' });
        }
        return { success: Boolean(res?.success), note: res?.success ? 'DNS cache flushed' : (res?.error || 'Failed'), error: res?.error || null };
      }

      if (actionKind === 'trim_ram' || actionKind === 'flush_ram') {
        const res = await optimizer.flushRamWorkingSet();
        if (res?.success) {
          healthWizard.recordMaintenanceCompletion?.('trim_ram', userDataPath, {
            note: res.freedFormatted ? `Reclaimed ${res.freedFormatted}` : 'Working sets trimmed'
          });
        }
        return { success: Boolean(res?.success), note: res?.success ? `Reclaimed ${res.freedFormatted || 'idle RAM'}` : (res?.error || 'No extra RAM freed'), error: res?.error || null };
      }

      if (actionKind === 'create_restore_point') {
        const res = await restorePoint.createRestorePoint('PC Suite: Guided Health Maintenance');
        if (res?.success || res?.throttledByFrequencyCap) {
          healthWizard.recordMaintenanceCompletion?.('create_restore_point', userDataPath, {
            note: res?.throttledByFrequencyCap ? 'Recent checkpoint verified (24h cap)' : 'Restore checkpoint ready'
          });
          return {
            success: true,
            note: res?.throttledByFrequencyCap ? 'Recent Windows checkpoint verified (24h cap active)' : 'Restore checkpoint ready'
          };
        }
        return { success: false, requiresAdmin: true, error: res?.error || 'Admin required' };
      }

      return { success: false, error: `Unsupported actionKind: ${actionKind}` };
    } catch (err) {
      return { success: false, error: err?.message || 'Health fix failed' };
    }
  }));
  ipcMain.handle('profile:exportSuiteProfile', ipcValidator.guard('profile:exportSuiteProfile', (_e, options) => {
    const payload = profileBackup.exportSuiteProfile(userDataPath, options || {});
    return { success: true, payload, json: JSON.stringify(payload, null, 2) };
  }));
  ipcMain.handle('profile:importSuiteProfile', ipcValidator.guard('profile:importSuiteProfile', (_e, payload) => {
    return profileBackup.importSuiteProfile(payload, userDataPath);
  }));
  ipcMain.handle('tools:auditBrowserExtensions', ipcValidator.safeHandler('tools:auditBrowserExtensions', () => extensionsAudit.auditBrowserExtensions()));
  ipcMain.handle('dns:getLinkedIpAutoRefresh', ipcValidator.safeHandler('dns:getLinkedIpAutoRefresh', () => linkedIpRefresher.getStatus()));
  ipcMain.handle('dns:setLinkedIpAutoRefresh', ipcValidator.guard('dns:setLinkedIpAutoRefresh', (_e, mins) => {
    return linkedIpRefresher.configure(mins);
  }));

  // Milestone 3.5: Rig Bottleneck Audit, Live Culprit Triage, Maintenance Alerts,
  // Health Confidence, Display Latency Stack, Work Profiles, Trends & Opt-In Scans
  ipcMain.handle('system:runBottleneckAudit', ipcValidator.guard('system:runBottleneckAudit', async () => {
    return await bottleneckAudit.runBottleneckAudit();
  }));
  ipcMain.handle('system:getLiveCulpritSnapshot', ipcValidator.guard('system:getLiveCulpritSnapshot', async () => {
    return await culpritTriage.getLiveCulpritSnapshot();
  }));
  ipcMain.handle('system:stopCulpritTriage', ipcValidator.guard('system:stopCulpritTriage', () => {
    return culpritTriage.stopCulpritTriage();
  }));
  ipcMain.handle('system:openCulpritFileLocation', ipcValidator.guard('system:openCulpritFileLocation', async (_e, targetPath) => {
    return await culpritTriage.openCulpritFileLocation(targetPath);
  }));
  ipcMain.handle('system:restartUserProcess', ipcValidator.guard('system:restartUserProcess', async (_e, payload) => {
    return await culpritTriage.restartUserProcess(payload);
  }));
  ipcMain.handle('system:getMaintenanceAlerts', ipcValidator.guard('system:getMaintenanceAlerts', async () => {
    try {
      const [drives, rp, trends] = await Promise.all([
        optimizer.getDriveSpace?.().catch(() => []) || [],
        restorePoint.getRestorePoints?.().catch(() => ({ points: [] })) || { points: [] },
        Promise.resolve(rigTrends.getRigTrends(userDataPath)).catch(() => ({ startupTimeline: [] }))
      ]);
      let lastRestorePointDaysAgo = null;
      const pts = Array.isArray(rp?.points) ? rp.points : [];
      if (pts.length > 0) {
        const newestMs = Math.max(...pts.map((p) => Date.parse(p?.creationTime || p?.date || p?.createdAt || '') || 0));
        if (newestMs > 0) {
          lastRestorePointDaysAgo = Math.max(0, Math.floor((Date.now() - newestMs) / 86400000));
        }
      }
      const mappedDrives = (Array.isArray(drives) ? drives : []).map((d) => {
        const total = Number(d?.totalBytes || d?.total || 0);
        const free = Number(d?.freeBytes || d?.free || 0);
        const freePct = typeof d?.freePct === 'number'
          ? d.freePct
          : (total > 0 ? Math.round((free / total) * 100) : null);
        return { letter: d?.letter || d?.drive || d?.mount || '', freePct };
      });
      const weekAgoMs = Date.now() - (7 * 86400000);
      const recentAddedStartups = (Array.isArray(trends?.startupTimeline) ? trends.startupTimeline : [])
        .filter((ev) => ev?.eventType === 'added' && (Date.parse(ev.ts || '') || 0) >= weekAgoMs).length;
      const alerts = systemHealthChecks.generateMaintenanceAlerts({
        lastRestorePointDaysAgo,
        drives: mappedDrives,
        newStartupAppsCount: recentAddedStartups
      });
      return { ok: true, alerts };
    } catch (err) {
      return { ok: false, alerts: [], error: err?.message || 'Unable to compute maintenance alerts.' };
    }
  }));
  ipcMain.handle('system:runBackupAndDriverConfidenceCheck', ipcValidator.guard('system:runBackupAndDriverConfidenceCheck', async () => {
    return await systemHealthChecks.runBackupAndDriverConfidenceCheck({ userDataPath });
  }));
  ipcMain.handle('system:runReadOnlyComponentHealthCheck', ipcValidator.guard('system:runReadOnlyComponentHealthCheck', async () => {
    return await systemHealthChecks.runReadOnlyComponentHealthCheck();
  }));
  ipcMain.handle('gaming:runDisplayLatencyAudit', ipcValidator.guard('gaming:runDisplayLatencyAudit', async () => {
    return await displayLatencyAudit.runDisplayLatencyAudit();
  }));
  ipcMain.handle('system:openWindowsSettings', ipcValidator.guard('system:openWindowsSettings', async (_e, uri) => {
    if (!displayLatencyAudit.isAllowedMsSettingsUri(uri)) {
      return { ok: false, error: 'Disallowed Windows Settings URI.' };
    }
    try {
      await shell.openExternal(uri);
      return { ok: true, uri };
    } catch (err) {
      return { ok: false, error: err?.message || 'Failed to open Windows Settings.' };
    }
  }));
  ipcMain.handle('profiles:loadWorkProfiles', ipcValidator.guard('profiles:loadWorkProfiles', () => {
    return workProfiles.loadWorkProfiles(userDataPath);
  }));
  ipcMain.handle('profiles:saveWorkProfiles', ipcValidator.guard('profiles:saveWorkProfiles', (_e, profiles) => {
    return workProfiles.saveWorkProfiles(profiles, userDataPath);
  }));
  ipcMain.handle('profiles:applyWorkProfile', ipcValidator.guard('profiles:applyWorkProfile', async (_e, profileId) => {
    return await workProfiles.applyWorkProfile(profileId, { userDataPath });
  }));
  ipcMain.handle('profiles:revertWorkProfile', ipcValidator.guard('profiles:revertWorkProfile', async () => {
    return await workProfiles.revertWorkProfile({ userDataPath });
  }));
  ipcMain.handle('system:getRigTrends', ipcValidator.guard('system:getRigTrends', () => {
    return rigTrends.getRigTrends(userDataPath);
  }));
  ipcMain.handle('system:clearRigTrends', ipcValidator.guard('system:clearRigTrends', (_e, section) => {
    return rigTrends.clearRigTrends(section || 'all', userDataPath);
  }));
  ipcMain.handle('cleaner:scanOldInstallersInDownloads', ipcValidator.guard('cleaner:scanOldInstallersInDownloads', async (_e, options) => {
    return await cleaner.scanOldInstallersInDownloads(options || {});
  }));
  ipcMain.handle('cleaner:scanDevCachesAndGuides', ipcValidator.guard('cleaner:scanDevCachesAndGuides', async () => {
    return await cleaner.scanDevCachesAndGuides();
  }));

  // Browser Optimizer & Fault Doctor (100% user-mode, Config Ledger reversible)
  ipcMain.handle('browsers:scanAll', ipcValidator.guard('browsers:scanAll', async () => {
    return await browserOptimizer.scanInstalledBrowsers({ userDataPath });
  }));
  ipcMain.handle('browsers:getCatalog', ipcValidator.guard('browsers:getCatalog', () => {
    return {
      ok: true,
      capabilities: browserPolicyMatrix.BROWSER_CAPABILITIES,
      rejectedTweaks: browserPolicyMatrix.REJECTED_TWEAKS_TRANSPARENCY
    };
  }));
  ipcMain.handle('browsers:applyPreset', ipcValidator.guard('browsers:applyPreset', async (_e, browserId, preset, opts) => {
    return await browserOptimizer.applyBrowserPreset(browserId, preset, { ...(opts || {}), userDataPath });
  }));
  ipcMain.handle('browsers:setToggle', ipcValidator.guard('browsers:setToggle', async (_e, browserId, itemId, value) => {
    return await browserOptimizer.setBrowserOptimizationToggle(browserId, itemId, value, { userDataPath });
  }));
  ipcMain.handle('browsers:fixFaults', ipcValidator.guard('browsers:fixFaults', async (_e, browserId, faultIds) => {
    return await browserOptimizer.fixBrowserFaults(browserId, faultIds, { userDataPath });
  }));
  ipcMain.handle('browsers:closeGracefully', ipcValidator.guard('browsers:closeGracefully', async (_e, browserId, opts) => {
    return await browserOptimizer.closeBrowserGracefully(browserId, opts || {});
  }));
  ipcMain.handle('browsers:relaunch', ipcValidator.guard('browsers:relaunch', async (_e, browserId) => {
    return await browserOptimizer.relaunchBrowser(browserId);
  }));

  // Discord Optimizer & Universal Voice Input / Audio Hygiene
  const getPrimaryGpuForAudio = async () => {
    try {
      const rigProfile = await systemInfo?.getRigProfile?.();
      const gpus = Array.isArray(rigProfile?.gpus) ? rigProfile.gpus : [];
      const primary = gpus.find((g) => g?.isDiscrete) || gpus[0] || null;
      if (!primary?.name) return null;
      return {
        name: String(primary.name),
        vramMb: Number(primary.vramMb || primary.vramMB || (primary.vramGB ? primary.vramGB * 1024 : 0)) || 0
      };
    } catch {
      return null;
    }
  };
  ipcMain.handle('discord:scan', ipcValidator.guard('discord:scan', async () => {
    return await discordOptimizer.scanDiscordInstalls({ userDataPath, getRigProfile: () => systemInfo?.getRigProfile?.() });
  }));
  ipcMain.handle('discord:setSetting', ipcValidator.guard('discord:setSetting', async (_e, payload) => {
    return await discordOptimizer.setDiscordSetting(payload || {}, { userDataPath });
  }));
  ipcMain.handle('discord:revertSetting', ipcValidator.guard('discord:revertSetting', async (_e, payload) => {
    return await discordOptimizer.revertDiscordSetting(payload || {}, { userDataPath });
  }));
  ipcMain.handle('discord:revertAll', ipcValidator.guard('discord:revertAll', async (_e, channel) => {
    return await discordOptimizer.revertAllDiscordChanges(channel || '', { userDataPath });
  }));
  ipcMain.handle('discord:cleanCache', ipcValidator.guard('discord:cleanCache', async (_e, channel) => {
    return await discordOptimizer.cleanDiscordCache(channel, { userDataPath });
  }));
  ipcMain.handle('discord:closeGracefully', ipcValidator.guard('discord:closeGracefully', async (_e, channel) => {
    return await discordOptimizer.closeDiscordGracefully(channel);
  }));
  ipcMain.handle('discord:relaunch', ipcValidator.guard('discord:relaunch', async (_e, channel) => {
    return await discordOptimizer.relaunchDiscord(channel);
  }));
  ipcMain.handle('audio:getStatus', ipcValidator.guard('audio:getStatus', async () => {
    const gpuInfo = await getPrimaryGpuForAudio();
    return await voiceAudioOptimizer.getAudioStatus({ userDataPath, gpuInfo });
  }));
  ipcMain.handle('audio:setDucking', ipcValidator.guard('audio:setDucking', async (_e, value) => {
    return await voiceAudioOptimizer.setCommunicationsDucking(value, { userDataPath });
  }));
  ipcMain.handle('audio:revertDucking', ipcValidator.guard('audio:revertDucking', async () => {
    const res = await configLedger.revertLedgerEntry(voiceAudioOptimizer.DUCKING_LEDGER_ID, { userDataPath });
    return { ok: Boolean(res?.success || res?.ok), ...res };
  }));
  ipcMain.handle('audio:launchVoicemeeter', ipcValidator.guard('audio:launchVoicemeeter', async () => {
    return await voiceAudioOptimizer.launchVoicemeeter();
  }));
  ipcMain.handle('audio:getVoiceModelStatus', ipcValidator.guard('audio:getVoiceModelStatus', async () => {
    return await voiceModels.getVoiceModelStatus({ userDataPath });
  }));
  ipcMain.handle('audio:downloadVoiceModel', ipcValidator.guard('audio:downloadVoiceModel', async (e, modelId) => {
    return await voiceModels.downloadVoiceModel(modelId, {
      userDataPath,
      onProgress: (prog) => {
        try {
          if (e?.sender && !e.sender.isDestroyed()) {
            e.sender.send('audio:voiceModelProgress', prog);
          }
        } catch {}
      }
    });
  }));
  ipcMain.handle('audio:deleteVoiceModel', ipcValidator.guard('audio:deleteVoiceModel', async (_e, modelId) => {
    return await voiceModels.deleteVoiceModel(modelId, { userDataPath });
  }));
  ipcMain.handle('browsers:revertBrowser', ipcValidator.guard('browsers:revertBrowser', async (_e, browserId) => {
    return await browserOptimizer.revertBrowserChanges(browserId, { userDataPath });
  }));
  ipcMain.handle('browsers:revertAll', ipcValidator.guard('browsers:revertAll', async () => {
    return await browserOptimizer.revertAllBrowserChanges({ userDataPath });
  }));
  ipcMain.handle('browsers:freeMemory', ipcValidator.guard('browsers:freeMemory', async (_e, browserIds, opts) => {
    return await browserMemory.freeSelectedBrowserMemory(browserIds, opts || {});
  }));

  // Phase 8: Gaming Session History, Offline Crash Log, Network Scorecard, Boot Impact, Dry-Run Preview & Unbuffered Disk Bench
  ipcMain.handle('gaming:getSessionHistory', ipcValidator.guard('gaming:getSessionHistory', (_e, opts) => {
    return sessionHistory.getGamingSessionHistory({ ...(opts || {}), userDataPath });
  }));
  ipcMain.handle('gaming:setSessionHistoryEnabled', ipcValidator.guard('gaming:setSessionHistoryEnabled', (_e, enabled) => {
    return sessionHistory.setGamingSessionHistoryEnabled(enabled, { userDataPath });
  }));
  ipcMain.handle('gaming:compareSessions', ipcValidator.guard('gaming:compareSessions', (_e, idA, idB) => {
    return sessionHistory.compareGamingSessions(idA, idB, { userDataPath });
  }));
  ipcMain.handle('gaming:clearSessionHistory', ipcValidator.guard('gaming:clearSessionHistory', () => {
    return sessionHistory.clearGamingSessionHistory({ userDataPath });
  }));
  ipcMain.handle('diagnostics:getCrashLog', ipcValidator.guard('diagnostics:getCrashLog', (_e, opts) => {
    return crashLog.getCrashLog({ ...(opts || {}), userDataPath });
  }));
  ipcMain.handle('diagnostics:clearCrashLog', ipcValidator.guard('diagnostics:clearCrashLog', () => {
    return crashLog.clearCrashLog({ userDataPath });
  }));
  ipcMain.handle('network:getScorecard', ipcValidator.guard('network:getScorecard', (_e, opts) => {
    return dnsVerifier.getNetworkScorecard(userDataPath, opts || {});
  }));
  ipcMain.handle('network:clearScorecard', ipcValidator.guard('network:clearScorecard', () => {
    return dnsVerifier.clearNetworkScorecard(userDataPath);
  }));
  ipcMain.handle('optimizer:getBootStartupImpact', ipcValidator.guard('optimizer:getBootStartupImpact', async () => {
    return await optimizer.getBootStartupImpact();
  }));
  ipcMain.handle('debloater:previewChanges', ipcValidator.guard('debloater:previewChanges', (_e, ids) => {
    return optimizer.previewDebloaterChanges(ids);
  }));
  ipcMain.handle('storage:benchDiskUnbuffered', ipcValidator.guard('storage:benchDiskUnbuffered', async (_e, opts) => {
    return await telemetryService.runUnbufferedDiskBenchmark(opts || {});
  }));

  // Flagship: Pre-Game Launchpad with One-Click Auto-Restore
  ipcMain.handle('launchpad:getState', ipcValidator.guard('launchpad:getState', () => {
    return pregameLaunchpad.getState();
  }));
  ipcMain.handle('launchpad:configure', ipcValidator.guard('launchpad:configure', (_e, patch) => {
    return pregameLaunchpad.configure(patch || {});
  }));
  ipcMain.handle('launchpad:run', ipcValidator.guard('launchpad:run', async (_e, opts) => {
    return await pregameLaunchpad.runLaunchpad(opts || {});
  }));
  ipcMain.handle('launchpad:revertStep', ipcValidator.guard('launchpad:revertStep', async (_e, stepId) => {
    return await pregameLaunchpad.revertStep(stepId);
  }));
  ipcMain.handle('launchpad:revertAll', ipcValidator.guard('launchpad:revertAll', async (_e, reason) => {
    return await pregameLaunchpad.revertAll(reason || 'manual-restore');
  }));

  // Taskbar Ride Transition HUD (Ghost Rider launch/exit overlay)
  ipcMain.handle('ride:preview', ipcValidator.guard('ride:preview', (_e, mode) => {
    triggerRide(mode === 'exit' ? 'exit' : 'launch', 'active', 2600);
    return { success: true, mode: mode === 'exit' ? 'exit' : 'launch' };
  }));
  ipcMain.handle('ride:getPending', ipcValidator.guard('ride:getPending', () => {
    return rideOverlay.getPending();
  }));
  ipcMain.handle('ride:finished', ipcValidator.guard('ride:finished', () => {
    clearRideFallback();
    rideOverlay.handleFinished();
    return { ok: true };
  }));

  // Smart Automation Rules Builder (IF -> THEN)
  ipcMain.handle('automation:getState', ipcValidator.guard('automation:getState', () => {
    return automationRules.getState();
  }));
  ipcMain.handle('automation:configure', ipcValidator.guard('automation:configure', (_e, patch) => {
    return automationRules.configure(patch || {});
  }));
  ipcMain.handle('automation:saveRule', ipcValidator.guard('automation:saveRule', (_e, rule) => {
    return automationRules.saveRule(rule);
  }));
  ipcMain.handle('automation:deleteRule', ipcValidator.guard('automation:deleteRule', (_e, ruleId) => {
    return automationRules.deleteRule(ruleId);
  }));
  ipcMain.handle('automation:dryRun', ipcValidator.guard('automation:dryRun', async (_e, ruleOrId, ctx) => {
    return await automationRules.dryRun(ruleOrId, ctx || {});
  }));
  ipcMain.handle('automation:runRule', ipcValidator.guard('automation:runRule', async (_e, ruleId, ctx) => {
    return await automationRules.runRule(ruleId, ctx || {});
  }));
  ipcMain.handle('automation:undoExecution', ipcValidator.guard('automation:undoExecution', async (_e, logId) => {
    return await automationRules.undoExecution(logId);
  }));
  ipcMain.handle('automation:clearLog', ipcValidator.guard('automation:clearLog', () => {
    return automationRules.clearLog();
  }));

  return {
    linkedIpRefresher,
    gameProfileWatcher,
    pregameLaunchpad,
    automationRules,
    destroy: () => {
      clearPendingTimers();
      clearRideFallback();
      try { rideOverlay.destroyOverlay?.(); } catch {}
      try { culpritTriage.stopCulpritTriage?.(); } catch {}
      try { gameProfileWatcher?.destroy?.(); } catch {}
      try { linkedIpRefresher?.destroy?.(); } catch {}
    }
  };
}

module.exports = {
  registerExtendedIpcRoutes
};
