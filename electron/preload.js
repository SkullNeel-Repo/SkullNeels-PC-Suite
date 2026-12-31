const { contextBridge, ipcRenderer } = require('electron');

const activeChannelSubs = new Map();

function subscribeChannel(channel, callback, options) {
  if (typeof callback !== 'function') return () => {};
  const opts = options || {};
  const ignoreArgs = Boolean(opts.ignoreArgs);
  const batchPerFrame = Boolean(opts.batchPerFrame);

  let channelMap = activeChannelSubs.get(channel);
  if (!channelMap) {
    channelMap = new Map();
    activeChannelSubs.set(channel, channelMap);
  }
  // Prevent duplicate registration for the exact same callback reference during rapid mount cycles
  const existing = channelMap.get(callback);
  if (existing) {
    existing.refCount += 1;
    let released = false;
    return () => {
      if (released) return;
      released = true;
      existing.release();
    };
  }

  let active = true;
  let rafId = 0;
  let hasPending = false;
  let pendingData;

  const invokeSafe = (data) => {
    if (!active) return;
    try {
      if (ignoreArgs) callback();
      else callback(data);
    } catch {}
  };

  const flushPending = () => {
    rafId = 0;
    if (!active || !hasPending) return;
    const next = pendingData;
    hasPending = false;
    pendingData = undefined;
    invokeSafe(next);
  };

  const listener = (_event, data) => {
    if (!active) return;
    if (batchPerFrame && typeof requestAnimationFrame === 'function') {
      pendingData = data;
      hasPending = true;
      if (!rafId) {
        rafId = -1;
        const nextId = requestAnimationFrame(flushPending);
        if (rafId === -1) rafId = nextId;
      }
      return;
    }
    invokeSafe(data);
  };

  const entry = {
    refCount: 1,
    release: () => {
      if (!active) return;
      entry.refCount -= 1;
      if (entry.refCount > 0) return;
      active = false;
      hasPending = false;
      pendingData = undefined;
      if (rafId && rafId !== -1 && typeof cancelAnimationFrame === 'function') {
        try { cancelAnimationFrame(rafId); } catch {}
      }
      rafId = 0;
      try { ipcRenderer.removeListener(channel, listener); } catch {}
      const map = activeChannelSubs.get(channel);
      if (map && map.get(callback) === entry) {
        map.delete(callback);
        if (map.size === 0) activeChannelSubs.delete(channel);
      }
    }
  };

  channelMap.set(callback, entry);
  ipcRenderer.on(channel, listener);

  let released = false;
  return () => {
    if (released) return;
    released = true;
    entry.release();
  };
}

contextBridge.exposeInMainWorld('electronAPI', {
  // System & Real-Time Overlay / Theme
  getAppVersion: () => ipcRenderer.invoke('system:getAppVersion'),
  checkIsAdmin: () => ipcRenderer.invoke('system:checkIsAdmin'),
  restartAsAdmin: () => ipcRenderer.invoke('system:restartAsAdmin'),
  enableStandaloneTelemetry: () => ipcRenderer.invoke('system:enableStandaloneTelemetry'),
  getSystemStats: () => ipcRenderer.invoke('system:getSystemStats'),
  getRigProfile: (options) => ipcRenderer.invoke('system:getRigProfile', options),
  getSafetyMetadata: () => ipcRenderer.invoke('safety:getAllMetadata'),
  getHardwareStats: () => ipcRenderer.invoke('system:getHardwareStats'),
  onHardwareStats: (callback) => subscribeChannel('system:hardwareStats', callback, { batchPerFrame: true }),
  toggleStatsOverlay: (enabled) => ipcRenderer.invoke('overlay:toggle', enabled),
  getOverlayState: () => ipcRenderer.invoke('overlay:getState'),
  onOverlayStateChanged: (callback) => subscribeChannel('overlay:stateChanged', callback),
  getAppTheme: () => ipcRenderer.invoke('theme:get'),
  setAppTheme: (themeId) => ipcRenderer.invoke('theme:set', themeId),

  // Cleaner
  getTargets: (category) => ipcRenderer.invoke('cleaner:getTargets', category),
  analyzeTarget: (target) => ipcRenderer.invoke('cleaner:analyzeTarget', target),
  cleanTarget: (target) => ipcRenderer.invoke('cleaner:cleanTarget', target),
  abortActiveClean: () => ipcRenderer.invoke('cleaner:abortActiveClean'),
  isProcessRunning: (procName) => ipcRenderer.invoke('cleaner:isProcessRunning', procName),
  getConflictingApps: () => ipcRenderer.invoke('cleaner:getConflictingApps'),
  closeConflictingApps: (processNames) => ipcRenderer.invoke('cleaner:closeConflictingApps', processNames),
  quickCleanCache: () => ipcRenderer.invoke('cleaner:quickCleanCache'),
  analyzeDismStore: () => ipcRenderer.invoke('cleaner:analyzeDismStore'),

  // Network
  flushDns: () => ipcRenderer.invoke('network:flushDns'),
  releaseRenewIp: () => ipcRenderer.invoke('network:releaseRenewIp'),
  resetWinsock: () => ipcRenderer.invoke('network:resetWinsock'),
  resetTcpIp: () => ipcRenderer.invoke('network:resetTcpIp'),
  clearArp: () => ipcRenderer.invoke('network:clearArp'),
  resetFirewall: () => ipcRenderer.invoke('network:resetFirewall'),
  restartAdapter: (name) => ipcRenderer.invoke('network:restartAdapter', name),
  getAdapters: () => ipcRenderer.invoke('network:getAdapters'),
  getPublicIp: () => ipcRenderer.invoke('network:getPublicIp'),
  runPing: (host) => ipcRenderer.invoke('network:runPing', host),
  getActiveConnections: (options) => ipcRenderer.invoke('network:getActiveConnections', options),
  killProcess: (pid) => ipcRenderer.invoke('network:killProcess', pid),
  getSecurityPolicy: () => ipcRenderer.invoke('network:getSecurityPolicy'),
  blockProcess: (target) => ipcRenderer.invoke('network:blockProcess', target),
  unblockProcess: (target) => ipcRenderer.invoke('network:unblockProcess', target),
  markFalsePositive: (target) => ipcRenderer.invoke('network:markFalsePositive', target),
  revokeFalsePositive: (idOrTarget) => ipcRenderer.invoke('network:revokeFalsePositive', idOrTarget),
  getLiveBandwidth: () => ipcRenderer.invoke('network:getLiveBandwidth'),
  onLiveBandwidth: (callback) => subscribeChannel('network:liveBandwidth', callback, { batchPerFrame: true }),
  setAppBandwidthWatch: (active) => ipcRenderer.invoke('network:setAppBandwidthWatch', Boolean(active)),
  getAppBandwidth: () => ipcRenderer.invoke('network:getAppBandwidth'),
  onAppBandwidth: (callback) => subscribeChannel('network:appBandwidth', callback, { batchPerFrame: true }),
  onNetworkGuardBlocked: (callback) => subscribeChannel('network:guardBlockedEvent', callback),

  // Speedtest (Ookla-Grade Bench)
  runSpeedtest: (options) => ipcRenderer.invoke('speedtest:run', options),
  getSpeedtestProviders: () => ipcRenderer.invoke('speedtest:getProviders'),
  abortSpeedtest: () => ipcRenderer.invoke('speedtest:abort'),
  getSpeedtestHistory: () => ipcRenderer.invoke('speedtest:getHistory'),
  clearSpeedtestHistory: () => ipcRenderer.invoke('speedtest:clearHistory'),
  onSpeedtestProgress: (callback) => subscribeChannel('speedtest:progress', callback),

  // DNS
  getDnsPresets: () => ipcRenderer.invoke('dns:getPresets'),
  getBenchmarkDnsList: () => ipcRenderer.invoke('dns:getBenchmarkDnsList'),
  loadCustomProfiles: () => ipcRenderer.invoke('dns:loadCustomProfiles'),
  saveCustomProfiles: (profiles) => ipcRenderer.invoke('dns:saveCustomProfiles', profiles),
  syncNextDnsLinkedIp: (url) => ipcRenderer.invoke('dns:syncNextDnsLinkedIp', url),
  setDns: (adapterName, ipv4, ipv6, options) => ipcRenderer.invoke('dns:setDns', adapterName, ipv4, ipv6, options),
  revertToDefaultDns: (adapterName, options) => ipcRenderer.invoke('dns:revertToDefaultDns', adapterName, options),
  getCurrentDns: (adapterName) => ipcRenderer.invoke('dns:getCurrentDns', adapterName),
  runDnsLeakTest: (adapterName) => ipcRenderer.invoke('dns:runLeakTest', adapterName),

  // System Restore, Checkpoint History & Suite Config Ledger
  getRestorePoints: () => ipcRenderer.invoke('system:getRestorePoints'),
  createRestorePoint: (desc) => ipcRenderer.invoke('system:createRestorePoint', desc),
  openSystemRestoreWizard: () => ipcRenderer.invoke('system:openSystemRestoreWizard'),
  getActionHistory: () => ipcRenderer.invoke('system:getActionHistory'),
  recordActionCheckpoint: (entry) => ipcRenderer.invoke('system:recordActionCheckpoint', entry),
  getSuiteConfigLedger: () => ipcRenderer.invoke('ledger:getSuiteConfigLedger'),
  revertLedgerEntry: (id) => ipcRenderer.invoke('ledger:revertLedgerEntry', id),
  revertAllSuiteChanges: (options) => ipcRenderer.invoke('ledger:revertAllSuiteChanges', options),

  // Optimizer & Gaming Ultra Mode
  getStartupPrograms: () => ipcRenderer.invoke('optimizer:getStartupPrograms'),
  removeStartupProgram: (name, location) => ipcRenderer.invoke('optimizer:removeStartupProgram', name, location),
  setStartupProgramEnabled: (name, location, enabled) => ipcRenderer.invoke('optimizer:setStartupProgramEnabled', name, location, Boolean(enabled)),
  scheduleDelayedStartup: (name, location, command, delaySeconds = 45) => ipcRenderer.invoke('optimizer:scheduleDelayedStartup', name, location, command, delaySeconds),
  cancelDelayedStartup: (name, location) => ipcRenderer.invoke('optimizer:cancelDelayedStartup', name, location),
  getOverviewSnapshot: () => ipcRenderer.invoke('optimizer:getOverviewSnapshot'),
  getServicesStatus: () => ipcRenderer.invoke('optimizer:getServicesStatus'),
  setServiceMode: (name, mode) => ipcRenderer.invoke('optimizer:setServiceMode', name, mode),
  flushRamWorkingSet: () => ipcRenderer.invoke('optimizer:flushRamWorkingSet'),
  getRamTrimGuidance: () => ipcRenderer.invoke('optimizer:getRamTrimGuidance'),
  getDriveSpace: () => ipcRenderer.invoke('optimizer:getDriveSpace'),
  getDebloaterTweaks: () => ipcRenderer.invoke('optimizer:getDebloaterTweaks'),
  setDebloaterTweak: (id, enable) => ipcRenderer.invoke('optimizer:setDebloaterTweak', id, enable),
  getGamingUltraModeStatus: () => ipcRenderer.invoke('optimizer:getGamingUltraModeStatus'),
  setGamingUltraMode: (enable) => ipcRenderer.invoke('optimizer:setGamingUltraMode', enable),

  // Scheduler (Automated Silent Maintenance Task)
  getScheduledTaskStatus: () => ipcRenderer.invoke('scheduler:getStatus'),
  createScheduledTask: (freq, time) => ipcRenderer.invoke('scheduler:create', freq, time),
  runScheduledTaskNow: () => ipcRenderer.invoke('scheduler:runNow'),
  removeScheduledTask: () => ipcRenderer.invoke('scheduler:remove'),
  onScheduledMaintenanceRun: (callback) => subscribeChannel('scheduler:runCompleted', callback),

  // Advanced Tools (Revo-Style App Uninstaller, Broken Shortcuts, Large Files, Wi-Fi Keys)
  getInstalledApplications: (forceRefresh = false) => ipcRenderer.invoke('tools:getInstalledApplications', forceRefresh),
  getApplicationIcons: (apps) => ipcRenderer.invoke('tools:getApplicationIcons', apps),
  uninstallApplication: (appName, uninstallString) => ipcRenderer.invoke('tools:uninstallApplication', appName, uninstallString),
  inspectApplicationPreUninstall: (appObj) => ipcRenderer.invoke('tools:inspectApplicationPreUninstall', appObj),
  closeApplicationProcesses: (pids) => ipcRenderer.invoke('tools:closeApplicationProcesses', pids),
  runNativeUninstaller: (appObj, options) => ipcRenderer.invoke('tools:runNativeUninstaller', appObj, options),
  skipWaitingNativeUninstaller: () => ipcRenderer.invoke('tools:skipWaitingNativeUninstaller'),
  scanApplicationLeftovers: (appObj, scanMode) => ipcRenderer.invoke('tools:scanApplicationLeftovers', appObj, scanMode),
  deleteApplicationLeftovers: (payload) => ipcRenderer.invoke('tools:deleteApplicationLeftovers', payload),
  verifyApplicationRemoved: (appObj) => ipcRenderer.invoke('tools:verifyApplicationRemoved', appObj),
  onUninstallProgress: (callback) => subscribeChannel('tools:uninstallProgress', callback),
  scanEmptyDirsAndBrokenShortcuts: () => ipcRenderer.invoke('tools:scanEmptyDirsAndBrokenShortcuts'),
  cleanEmptyDirsAndBrokenShortcuts: (paths) => ipcRenderer.invoke('tools:cleanEmptyDirsAndBrokenShortcuts', paths),
  getLargeFiles: (minSizeMB, options) => ipcRenderer.invoke('tools:getLargeFiles', minSizeMB, options),
  deleteFileSafely: (filePath, options) => ipcRenderer.invoke('tools:deleteFileSafely', filePath, options),
  deleteFilePermanently: (filePath) => ipcRenderer.invoke('tools:deleteFilePermanently', filePath),
  showItemInFolder: (filePath) => ipcRenderer.invoke('tools:showItemInFolder', filePath),
  findDuplicateFiles: (targetFolder, options) => ipcRenderer.invoke('tools:findDuplicateFiles', targetFolder, options),
  abortStorageScan: () => ipcRenderer.invoke('tools:abortStorageScan'),
  onStorageScanProgress: (callback) => subscribeChannel('tools:storageScanProgress', callback),
  getWifiProfilesAndKey: (forceRefresh = false) => ipcRenderer.invoke('tools:getWifiProfilesAndKey', Boolean(forceRefresh)),
  revealWifiKey: (ssid) => ipcRenderer.invoke('tools:revealWifiKey', ssid),
  checkWingetAvailable: () => ipcRenderer.invoke('tools:checkWingetAvailable'),
  scanOutdatedApps: () => ipcRenderer.invoke('tools:scanOutdatedApps'),
  getPackageReleaseNotesUrl: (packageId) => ipcRenderer.invoke('tools:getPackageReleaseNotesUrl', packageId),
  openExternalUrl: (url) => ipcRenderer.invoke('tools:openExternalUrl', url),
  updateWingetPackage: (id, options) => ipcRenderer.invoke('tools:updateWingetPackage', id, options),
  abortWingetUpdate: () => ipcRenderer.invoke('tools:abortWingetUpdate'),
  getAppStoreCatalog: () => ipcRenderer.invoke('appstore:getCatalog'),
  pickInstallDirectory: () => ipcRenderer.invoke('appstore:pickInstallDirectory'),
  installAppStoreApp: (payload) => ipcRenderer.invoke('appstore:installApp', payload),
  installRuntimesPack: (packId) => ipcRenderer.invoke('appstore:installRuntimesPack', packId),
  onWingetProgress: (callback) => subscribeChannel('tools:wingetProgress', callback),

  // Window & System Tray Controls
  minimizeWindow: () => ipcRenderer.send('window:minimize'),
  maximizeWindow: () => ipcRenderer.send('window:maximize'),
  closeWindow: () => ipcRenderer.send('window:close'),
  getTraySettings: () => ipcRenderer.invoke('tray:getSettings'),
  updateTraySettings: (partial) => ipcRenderer.invoke('tray:updateSettings', partial),
  hideToTray: () => ipcRenderer.send('tray:hideToTray'),
  quitApp: () => ipcRenderer.send('tray:quitApp'),
  onNavigateTab: (callback) => subscribeChannel('app:navigate', callback),
  onTrayActionResult: (callback) => subscribeChannel('app:trayActionResult', callback),
  onTraySettingsChanged: (callback) => subscribeChannel('app:traySettingsChanged', callback),
  getVisualSleepState: () => ipcRenderer.invoke('app:getVisualSleepState'),
  onVisualSleep: (callback) => subscribeChannel('app:visualSleep', callback),

  // Diagnostics Export & Rig Reports
  buildDiagnosticReport: (options) => ipcRenderer.invoke('diagnostics:buildReport', options),
  exportDiagnosticReport: (options) => ipcRenderer.invoke('diagnostics:exportReport', options),

  // Stable-Only Self-Updater & Offline Changelog
  checkForUpdates: (options) => ipcRenderer.invoke('updater:check', options),
  getUpdaterStatus: () => ipcRenderer.invoke('updater:getStatus'),
  downloadUpdate: (options) => ipcRenderer.invoke('updater:download', options),
  launchVerifiedInstaller: (filePath, options) => ipcRenderer.invoke('updater:launchVerifiedInstaller', filePath, options),
  oneClickUpdate: (options) => ipcRenderer.invoke('updater:oneClickUpdate', options),
  getPostUpdateChangelog: () => ipcRenderer.invoke('updater:getPostUpdateChangelog'),
  dismissPostUpdateChangelog: () => ipcRenderer.invoke('updater:dismissPostUpdate'),
  onUpdaterAvailable: (callback) => subscribeChannel('updater:available', callback),
  onUpdaterProgress: (callback) => subscribeChannel('updater:progress', callback),
  onPostUpdateAvailable: (callback) => subscribeChannel('updater:postUpdateAvailable', callback),
  onOpenUpdateModal: (callback) => subscribeChannel('app:openUpdateModal', callback, { ignoreArgs: true }),

  // Phase 4: Hardware Health, Disk Visualizer, Crash Doctor, Game Profiles, Frame Analytics, Route Diagnostics, Health Wizard, Profile Backup, Extensions, NextDNS Auto-Refresh
  getDiskSmartHealth: (forceRefresh = false) => ipcRenderer.invoke('system:getDiskSmartHealth', Boolean(forceRefresh)),
  analyzeDiskSpaceTree: (rootPath, options) => ipcRenderer.invoke('storage:analyzeDiskSpaceTree', rootPath, options),
  abortDiskTreeScan: () => ipcRenderer.invoke('storage:abortDiskTreeScan'),
  getBatteryHealth: (forceRefresh = false) => ipcRenderer.invoke('system:getBatteryHealth', Boolean(forceRefresh)),
  analyzeCrashes: (options) => ipcRenderer.invoke('system:analyzeCrashes', options),
  getGameProfiles: () => ipcRenderer.invoke('gaming:getGameProfiles'),
  saveGameProfiles: (profiles) => ipcRenderer.invoke('gaming:saveGameProfiles', profiles),
  browseGameExecutable: () => ipcRenderer.invoke('gaming:browseExe'),
  detectInstalledGames: () => ipcRenderer.invoke('gaming:detectInstalledGames'),
  listRunningProcesses: () => ipcRenderer.invoke('gaming:listRunningProcesses'),
  getFrameTimeSession: () => ipcRenderer.invoke('hardware:getFrameTimeSession'),
  resetFrameTimeSession: () => ipcRenderer.invoke('hardware:resetFrameTimeSession'),
  exportFrameTimeCsv: () => ipcRenderer.invoke('hardware:exportFrameTimeCsv'),
  runRouteDiagnostics: (targetHost, maxHops) => ipcRenderer.invoke('network:runRouteDiagnostics', targetHost, maxHops),
  getHealthWizardPlan: () => ipcRenderer.invoke('system:getHealthWizardPlan'),
  applyHealthFix: (actionKind) => ipcRenderer.invoke('system:applyHealthFix', actionKind),
  exportSuiteProfile: (options) => ipcRenderer.invoke('profile:exportSuiteProfile', options),
  importSuiteProfile: (payload) => ipcRenderer.invoke('profile:importSuiteProfile', payload),
  auditBrowserExtensions: () => ipcRenderer.invoke('tools:auditBrowserExtensions'),
  getLinkedIpAutoRefresh: () => ipcRenderer.invoke('dns:getLinkedIpAutoRefresh'),
  setLinkedIpAutoRefresh: (intervalMinutes) => ipcRenderer.invoke('dns:setLinkedIpAutoRefresh', intervalMinutes),
  inspectPowerAndWake: (forceRefresh = false) => ipcRenderer.invoke('system:inspectPowerAndWake', Boolean(forceRefresh)),
  getUpdateAndDriverAdvisor: (forceRefresh = false) => ipcRenderer.invoke('system:getUpdateAndDriverAdvisor', Boolean(forceRefresh)),
  getGameWatcherStatus: () => ipcRenderer.invoke('gaming:getGameWatcherStatus'),
  configureGameWatcher: (patch) => ipcRenderer.invoke('gaming:configureGameWatcher', patch),
  engageGameProfileNow: (profileId) => ipcRenderer.invoke('gaming:engageProfileNow', profileId),
  disengageActiveGameProfile: () => ipcRenderer.invoke('gaming:disengageActiveProfile'),
  getGameSessionDigests: () => ipcRenderer.invoke('gaming:getGameSessionDigests'),
  clearGameSessionDigests: () => ipcRenderer.invoke('gaming:clearGameSessionDigests'),
  onGameWatcherStatus: (callback) => subscribeChannel('gaming:watcherStatusChanged', callback),
  onGameSessionDigest: (callback) => subscribeChannel('gaming:sessionDigestRecorded', callback),

  // Universal Suite: LAN Scanner, Startup Watchdog, Power Plans, Quick Rig Benchmark & Game Clips Manager
  scanLanDevices: () => ipcRenderer.invoke('network:scanLanDevices'),
  getStartupWatchdog: () => ipcRenderer.invoke('optimizer:getStartupWatchdog'),
  saveStartupWatchdogBaseline: () => ipcRenderer.invoke('optimizer:saveStartupWatchdogBaseline'),
  listPowerPlans: () => ipcRenderer.invoke('system:listPowerPlans'),
  setActivePowerPlan: (guid) => ipcRenderer.invoke('system:setActivePowerPlan', guid),
  getRigBenchmarkState: () => ipcRenderer.invoke('benchmark:getState'),
  runQuickRigBenchmark: () => ipcRenderer.invoke('benchmark:run'),
  saveRigBenchmarkBaseline: (run) => ipcRenderer.invoke('benchmark:saveBaseline', run),
  clearRigBenchmarkHistory: () => ipcRenderer.invoke('benchmark:clearHistory'),
  scanGameCaptures: () => ipcRenderer.invoke('storage:scanGameCaptures'),
  deleteGameCaptures: (paths, options) => ipcRenderer.invoke('storage:deleteGameCaptures', paths, options),

  // Milestone 3.5: Rig Bottlenecks, Culprit Triage, Latency Stack, Health Confidence, Work Profiles, Trends & Opt-In Scans
  runBottleneckAudit: () => ipcRenderer.invoke('system:runBottleneckAudit'),
  getLiveCulpritSnapshot: () => ipcRenderer.invoke('system:getLiveCulpritSnapshot'),
  stopCulpritTriage: () => ipcRenderer.invoke('system:stopCulpritTriage'),
  openCulpritFileLocation: (targetPath) => ipcRenderer.invoke('system:openCulpritFileLocation', targetPath),
  restartUserProcess: (payload) => ipcRenderer.invoke('system:restartUserProcess', payload),
  getMaintenanceAlerts: () => ipcRenderer.invoke('system:getMaintenanceAlerts'),
  runBackupAndDriverConfidenceCheck: () => ipcRenderer.invoke('system:runBackupAndDriverConfidenceCheck'),
  runReadOnlyComponentHealthCheck: () => ipcRenderer.invoke('system:runReadOnlyComponentHealthCheck'),
  runDisplayLatencyAudit: () => ipcRenderer.invoke('gaming:runDisplayLatencyAudit'),
  openWindowsSettings: (uri) => ipcRenderer.invoke('system:openWindowsSettings', uri),
  loadWorkProfiles: () => ipcRenderer.invoke('profiles:loadWorkProfiles'),
  saveWorkProfiles: (profiles) => ipcRenderer.invoke('profiles:saveWorkProfiles', profiles),
  applyWorkProfile: (profileId) => ipcRenderer.invoke('profiles:applyWorkProfile', profileId),
  revertWorkProfile: () => ipcRenderer.invoke('profiles:revertWorkProfile'),
  getRigTrends: () => ipcRenderer.invoke('system:getRigTrends'),
  clearRigTrends: (section = 'all') => ipcRenderer.invoke('system:clearRigTrends', section),
  scanOldInstallersInDownloads: (options = {}) => ipcRenderer.invoke('cleaner:scanOldInstallersInDownloads', options),
  scanDevCachesAndGuides: () => ipcRenderer.invoke('cleaner:scanDevCachesAndGuides'),

  // Browser Optimizer & Fault Doctor
  scanBrowsers: () => ipcRenderer.invoke('browsers:scanAll'),
  getBrowserCatalog: () => ipcRenderer.invoke('browsers:getCatalog'),
  applyBrowserPreset: (browserId, preset, options = {}) => ipcRenderer.invoke('browsers:applyPreset', browserId, preset, options),
  setBrowserToggle: (browserId, itemId, value) => ipcRenderer.invoke('browsers:setToggle', browserId, itemId, value),
  fixBrowserFaults: (browserId, faultIds) => ipcRenderer.invoke('browsers:fixFaults', browserId, faultIds),
  closeBrowserGracefully: (browserId, options = {}) => ipcRenderer.invoke('browsers:closeGracefully', browserId, options),
  relaunchBrowser: (browserId) => ipcRenderer.invoke('browsers:relaunch', browserId),
  scanDiscord: () => ipcRenderer.invoke('discord:scan'),
  setDiscordSetting: (payload) => ipcRenderer.invoke('discord:setSetting', payload),
  revertDiscordSetting: (payload) => ipcRenderer.invoke('discord:revertSetting', payload),
  revertAllDiscordChanges: (channel = '') => ipcRenderer.invoke('discord:revertAll', channel),
  cleanDiscordCache: (channel) => ipcRenderer.invoke('discord:cleanCache', channel),
  closeDiscordGracefully: (channel) => ipcRenderer.invoke('discord:closeGracefully', channel),
  relaunchDiscord: (channel) => ipcRenderer.invoke('discord:relaunch', channel),
  getAudioStatus: () => ipcRenderer.invoke('audio:getStatus'),
  setCommunicationsDucking: (value) => ipcRenderer.invoke('audio:setDucking', value),
  revertCommunicationsDucking: () => ipcRenderer.invoke('audio:revertDucking'),
  launchVoicemeeter: () => ipcRenderer.invoke('audio:launchVoicemeeter'),
  getVoiceModelStatus: () => ipcRenderer.invoke('audio:getVoiceModelStatus'),
  downloadVoiceModel: (modelId) => ipcRenderer.invoke('audio:downloadVoiceModel', modelId),
  deleteVoiceModel: (modelId) => ipcRenderer.invoke('audio:deleteVoiceModel', modelId),
  onVoiceModelProgress: (callback) => subscribeChannel('audio:voiceModelProgress', callback),
  sendAudioHostCommand: (command) => ipcRenderer.invoke('audio:hostCommand', command),
  onAudioHostEvent: (callback) => subscribeChannel('audio:hostEvent', callback),
  getAudioResourceUsage: () => ipcRenderer.invoke('audio:getResourceUsage'),
  saveWavFile: (payload) => ipcRenderer.invoke('audio:saveWavFile', payload),
  saveVoiceReport: (payload) => ipcRenderer.invoke('audio:saveVoiceReport', payload),
  setVoiceStudioActive: (active) => ipcRenderer.invoke('audio:setStudioActive', Boolean(active)),
  setVoiceStudioHotkeys: (enabled) => ipcRenderer.invoke('audio:setHotkeys', Boolean(enabled)),
  onVoiceStudioHotkey: (callback) => subscribeChannel('audio:hotkey', callback),
  revertBrowserChanges: (browserId) => ipcRenderer.invoke('browsers:revertBrowser', browserId),
  revertAllBrowserChanges: () => ipcRenderer.invoke('browsers:revertAll'),
  freeBrowserMemory: (browserIds, options = {}) => ipcRenderer.invoke('browsers:freeMemory', browserIds, options),

  // Phase 8: Gaming Session History, Offline Crash Log, Network Scorecard, Boot Impact, Dry-Run Preview & Unbuffered Disk Bench
  getGamingSessionHistory: (opts) => ipcRenderer.invoke('gaming:getSessionHistory', opts),
  setGamingSessionHistoryEnabled: (enabled) => ipcRenderer.invoke('gaming:setSessionHistoryEnabled', enabled),
  compareGamingSessions: (idA, idB) => ipcRenderer.invoke('gaming:compareSessions', idA, idB),
  clearGamingSessionHistory: () => ipcRenderer.invoke('gaming:clearSessionHistory'),
  getCrashLog: (opts) => ipcRenderer.invoke('diagnostics:getCrashLog', opts),
  clearCrashLog: () => ipcRenderer.invoke('diagnostics:clearCrashLog'),
  getNetworkScorecard: (opts) => ipcRenderer.invoke('network:getScorecard', opts),
  clearNetworkScorecard: () => ipcRenderer.invoke('network:clearScorecard'),
  getBootStartupImpact: () => ipcRenderer.invoke('optimizer:getBootStartupImpact'),
  previewDebloaterChanges: (ids) => ipcRenderer.invoke('debloater:previewChanges', ids),
  benchDiskUnbuffered: (opts) => ipcRenderer.invoke('storage:benchDiskUnbuffered', opts),

  // Flagship: Pre-Game Launchpad with One-Click Auto-Restore
  getLaunchpadState: () => ipcRenderer.invoke('launchpad:getState'),
  configureLaunchpad: (patch) => ipcRenderer.invoke('launchpad:configure', patch),
  runLaunchpad: (opts) => ipcRenderer.invoke('launchpad:run', opts),
  revertLaunchpadStep: (stepId) => ipcRenderer.invoke('launchpad:revertStep', stepId),
  revertLaunchpadAll: (reason) => ipcRenderer.invoke('launchpad:revertAll', reason),
  onLaunchpadProgress: (callback) => subscribeChannel('launchpad:progress', callback),
  previewRideTransition: (mode) => ipcRenderer.invoke('ride:preview', mode),
  getPendingRideTransition: () => ipcRenderer.invoke('ride:getPending'),
  notifyRideFinished: () => ipcRenderer.invoke('ride:finished'),
  onRideTransition: (callback) => subscribeChannel('gaming:rideTransition', callback),

  // Smart Automation Rules Builder (IF -> THEN)
  getAutomationState: () => ipcRenderer.invoke('automation:getState'),
  configureAutomation: (patch) => ipcRenderer.invoke('automation:configure', patch),
  saveAutomationRule: (rule) => ipcRenderer.invoke('automation:saveRule', rule),
  deleteAutomationRule: (ruleId) => ipcRenderer.invoke('automation:deleteRule', ruleId),
  dryRunAutomationRule: (ruleOrId, ctx) => ipcRenderer.invoke('automation:dryRun', ruleOrId, ctx),
  runAutomationRule: (ruleId, ctx) => ipcRenderer.invoke('automation:runRule', ruleId, ctx),
  undoAutomationExecution: (logId) => ipcRenderer.invoke('automation:undoExecution', logId),
  clearAutomationLog: () => ipcRenderer.invoke('automation:clearLog'),
  onAutomationUpdated: (callback) => subscribeChannel('automation:updated', callback),

  // Floating Action Progress Widget (minimize running batch updates while in app or tray)
  updateProgressWidget: (payload) => ipcRenderer.invoke('progressWidget:update', payload),
  restoreProgressWidget: () => ipcRenderer.invoke('progressWidget:restore'),
  hideProgressWidget: () => ipcRenderer.invoke('progressWidget:hide'),
  onProgressWidgetRestore: (callback) => subscribeChannel('progressWidget:restoreRequested', callback, { ignoreArgs: true })
});
