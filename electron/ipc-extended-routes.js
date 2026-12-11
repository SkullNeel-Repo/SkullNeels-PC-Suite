const { clipboard } = require('electron');
const { suiteLogger } = require('./engines/engine-utils');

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
  getMainWindow,
  deps
}) {
  const {
    systemInfo,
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

  // Live 100% user-mode foreground Game Profile Watcher
  const gameProfileWatcher = gameProfiles.createGameProfileWatcher({
    userDataPath,
    onApplyProfile: async (profile) => {
      const applied = [];
      const baseline = {};
      try {
        if (profile.powerPlan && profile.powerPlan !== 'unchanged') {
          const beforeGaming = await optimizer.getGamingUltraModeStatus().catch(() => ({ active: false }));
          baseline.gamingUltraActive = Boolean(beforeGaming?.active);
          if (profile.powerPlan === 'ultimate_performance' || profile.powerPlan === 'high_performance') {
            if (!baseline.gamingUltraActive) {
              await optimizer.setGamingUltraMode(true, { userDataPath, skipLedger: true }).catch(() => {});
              applied.push(`power:${profile.powerPlan}`);
            }
          }
        }
        if (profile.hudCorner && profile.hudCorner !== 'unchanged') {
          const curSettings = trayModule.loadSettings();
          baseline.hudCorner = curSettings.hudPosition || 'top-right';
          baseline.showStatsOverlay = Boolean(curSettings.showStatsOverlay);
          if (profile.hudCorner === 'hidden') {
            overlay.destroyOverlayWindow?.();
            applied.push('hud:hidden');
          } else {
            trayModule.saveSettings({ hudPosition: profile.hudCorner, _skipStartupSync: true });
            if (profile.autoShowHud) {
              overlay.createOverlayWindow?.();
            }
            applied.push(`hud:${profile.hudCorner}`);
          }
        }
      } catch (err) {
        suiteLogger.warn('game-watcher', `Partial profile apply error: ${err?.message || err}`);
      }
      return { applied, baseline };
    },
    onRevertProfile: async (_profile, baseline) => {
      try {
        if (baseline && typeof baseline.gamingUltraActive === 'boolean' && !baseline.gamingUltraActive) {
          await optimizer.setGamingUltraMode(false, { userDataPath, skipLedger: true }).catch(() => {});
        }
        if (baseline && baseline.hudCorner) {
          trayModule.saveSettings({ hudPosition: baseline.hudCorner, _skipStartupSync: true });
          if (baseline.showStatsOverlay === false) {
            overlay.destroyOverlayWindow?.();
          }
        }
      } catch (err) {
        suiteLogger.warn('game-watcher', `Profile revert error: ${err?.message || err}`);
      }
      return { reverted: true };
    },
    onStateChange: (status) => {
      try {
        getMainWindow()?.webContents?.send('gaming:watcherStatusChanged', status);
      } catch {}
    },
    onSessionDigest: (digest) => {
      try {
        getMainWindow()?.webContents?.send('gaming:sessionDigestRecorded', digest);
      } catch {}
    }
  });

  ipcMain.handle('system:getDiskSmartHealth', ipcValidator.guard('system:getDiskSmartHealth', async (_e, forceRefresh) => {
    return await diskHealth.getDiskSmartHealth({ forceRefresh: Boolean(forceRefresh) });
  }));
  ipcMain.handle('storage:analyzeDiskSpaceTree', ipcValidator.guard('storage:analyzeDiskSpaceTree', async (_e, rootPath, options) => {
    return await diskHealth.analyzeDiskSpaceTree(rootPath, options || {});
  }));
  ipcMain.handle('storage:abortDiskTreeScan', () => diskHealth.abortDiskTreeScan());
  ipcMain.handle('system:getBatteryHealth', ipcValidator.guard('system:getBatteryHealth', async (_e, forceRefresh) => {
    return await batteryHealth.getBatteryHealthReport({ forceRefresh: Boolean(forceRefresh) });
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

  // Per-game profiles, live watcher, .exe picker & post-game digests
  ipcMain.handle('gaming:getGameProfiles', () => gameProfiles.loadGameProfiles(userDataPath));
  ipcMain.handle('gaming:saveGameProfiles', ipcValidator.guard('gaming:saveGameProfiles', (_e, profiles) => {
    return gameProfiles.saveGameProfiles(profiles, userDataPath);
  }));
  ipcMain.handle('gaming:browseExe', async () => {
    const { dialog } = require('electron');
    const pathMod = require('path');
    const { isProtectedProcessName } = require('./engines/anticheat-guard');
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
    if (isProtectedProcessName(base)) {
      return { canceled: false, blocked: true, error: `${processName} is a protected system or anti-cheat process and cannot be profiled.` };
    }
    return {
      canceled: false,
      blocked: false,
      fullPath,
      processName,
      suggestedName: gameProfiles.suggestGameNameFromExe(processName)
    };
  });
  ipcMain.handle('gaming:detectInstalledGames', () => gameProfiles.detectInstalledGames());
  ipcMain.handle('gaming:listRunningProcesses', async () => await gameProfiles.listRunningUserProcesses());
  ipcMain.handle('gaming:getGameWatcherStatus', () => gameProfileWatcher.getStatus());
  ipcMain.handle('gaming:configureGameWatcher', ipcValidator.guard('gaming:configureGameWatcher', (_e, patch) => {
    return gameProfileWatcher.configure(patch || {});
  }));
  ipcMain.handle('gaming:getGameSessionDigests', () => gameProfileWatcher.getSessionDigests());
  ipcMain.handle('gaming:clearGameSessionDigests', () => gameProfileWatcher.clearSessionDigests());

  // Frame-time & thermal analytics
  ipcMain.handle('hardware:getFrameTimeSession', () => hardware.getFrameTimeSessionSummary());
  ipcMain.handle('hardware:resetFrameTimeSession', () => hardware.resetFrameTimeSession());
  ipcMain.handle('hardware:exportFrameTimeCsv', () => {
    const csv = hardware.exportFrameTimeCsv();
    if (csv) {
      try { clipboard.writeText(csv); } catch {}
    }
    return { success: true, csv };
  });

  // Network route diagnostics, Health Wizard, Profile Backup, Extensions, NextDNS Auto-Refresh
  ipcMain.handle('network:runRouteDiagnostics', ipcValidator.guard('network:runRouteDiagnostics', async (_e, targetHost, maxHops) => {
    return await network.runRouteDiagnostics(targetHost || '1.1.1.1', maxHops || 12);
  }));
  ipcMain.handle('system:getHealthWizardPlan', async () => {
    const [sysStats, drives, startups, smart, crashes, rp] = await Promise.all([
      systemInfo.getSystemStats().catch(() => ({})),
      optimizer.getDriveSpace().catch(() => []),
      optimizer.getStartupPrograms().catch(() => []),
      diskHealth.getDiskSmartHealth().catch(() => ({ drives: [] })),
      crashDoctor.analyzeSystemCrashes({ lookbackDays: 30 }).catch(() => ({ counts: {} })),
      restorePoint.getRestorePoints().catch(() => ({ points: [] }))
    ]);
    return healthWizard.computeSystemHealthScore({
      drives,
      startups,
      memUsagePercent: sysStats?.memUsagePercent || 0,
      smartDrives: smart?.drives || [],
      crashCounts: crashes?.counts || {},
      hasRecentRestorePoint: Array.isArray(rp?.points) && rp.points.length > 0
    });
  });
  ipcMain.handle('profile:exportSuiteProfile', ipcValidator.guard('profile:exportSuiteProfile', (_e, options) => {
    const payload = profileBackup.exportSuiteProfile(userDataPath, options || {});
    return { success: true, payload, json: JSON.stringify(payload, null, 2) };
  }));
  ipcMain.handle('profile:importSuiteProfile', ipcValidator.guard('profile:importSuiteProfile', (_e, payload) => {
    return profileBackup.importSuiteProfile(payload, userDataPath);
  }));
  ipcMain.handle('tools:auditBrowserExtensions', () => extensionsAudit.auditBrowserExtensions());
  ipcMain.handle('dns:getLinkedIpAutoRefresh', () => linkedIpRefresher.getStatus());
  ipcMain.handle('dns:setLinkedIpAutoRefresh', ipcValidator.guard('dns:setLinkedIpAutoRefresh', (_e, mins) => {
    return linkedIpRefresher.configure(mins);
  }));

  return {
    linkedIpRefresher,
    gameProfileWatcher
  };
}

module.exports = {
  registerExtendedIpcRoutes
};
