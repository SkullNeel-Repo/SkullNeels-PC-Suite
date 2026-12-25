const { contextBridge, ipcRenderer } = require('electron');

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
  onHardwareStats: (callback) => {
    const listener = (_event, data) => callback(data);
    ipcRenderer.on('system:hardwareStats', listener);
    return () => ipcRenderer.removeListener('system:hardwareStats', listener);
  },
  toggleStatsOverlay: (enabled) => ipcRenderer.invoke('overlay:toggle', enabled),
  getOverlayState: () => ipcRenderer.invoke('overlay:getState'),
  onOverlayStateChanged: (callback) => {
    const listener = (_event, enabled) => callback(enabled);
    ipcRenderer.on('overlay:stateChanged', listener);
    return () => ipcRenderer.removeListener('overlay:stateChanged', listener);
  },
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
  onLiveBandwidth: (callback) => {
    const listener = (_event, data) => callback(data);
    ipcRenderer.on('network:liveBandwidth', listener);
    return () => ipcRenderer.removeListener('network:liveBandwidth', listener);
  },
  setAppBandwidthWatch: (active) => ipcRenderer.invoke('network:setAppBandwidthWatch', Boolean(active)),
  getAppBandwidth: () => ipcRenderer.invoke('network:getAppBandwidth'),
  onAppBandwidth: (callback) => {
    const listener = (_event, data) => callback(data);
    ipcRenderer.on('network:appBandwidth', listener);
    return () => ipcRenderer.removeListener('network:appBandwidth', listener);
  },
  onNetworkGuardBlocked: (callback) => {
    const listener = (_event, data) => callback(data);
    ipcRenderer.on('network:guardBlockedEvent', listener);
    return () => ipcRenderer.removeListener('network:guardBlockedEvent', listener);
  },

  // Speedtest (Ookla-Grade Bench)
  runSpeedtest: (options) => ipcRenderer.invoke('speedtest:run', options),
  getSpeedtestProviders: () => ipcRenderer.invoke('speedtest:getProviders'),
  abortSpeedtest: () => ipcRenderer.invoke('speedtest:abort'),
  getSpeedtestHistory: () => ipcRenderer.invoke('speedtest:getHistory'),
  clearSpeedtestHistory: () => ipcRenderer.invoke('speedtest:clearHistory'),
  onSpeedtestProgress: (callback) => {
    const listener = (_event, data) => callback(data);
    ipcRenderer.on('speedtest:progress', listener);
    return () => ipcRenderer.removeListener('speedtest:progress', listener);
  },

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
  onScheduledMaintenanceRun: (callback) => {
    const listener = (_event, data) => callback(data);
    ipcRenderer.on('scheduler:runCompleted', listener);
    return () => ipcRenderer.removeListener('scheduler:runCompleted', listener);
  },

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
  onUninstallProgress: (callback) => {
    const listener = (_event, data) => callback(data);
    ipcRenderer.on('tools:uninstallProgress', listener);
    return () => ipcRenderer.removeListener('tools:uninstallProgress', listener);
  },
  scanEmptyDirsAndBrokenShortcuts: () => ipcRenderer.invoke('tools:scanEmptyDirsAndBrokenShortcuts'),
  cleanEmptyDirsAndBrokenShortcuts: (paths) => ipcRenderer.invoke('tools:cleanEmptyDirsAndBrokenShortcuts', paths),
  getLargeFiles: (minSizeMB, options) => ipcRenderer.invoke('tools:getLargeFiles', minSizeMB, options),
  deleteFileSafely: (filePath, options) => ipcRenderer.invoke('tools:deleteFileSafely', filePath, options),
  deleteFilePermanently: (filePath) => ipcRenderer.invoke('tools:deleteFilePermanently', filePath),
  showItemInFolder: (filePath) => ipcRenderer.invoke('tools:showItemInFolder', filePath),
  findDuplicateFiles: (targetFolder, options) => ipcRenderer.invoke('tools:findDuplicateFiles', targetFolder, options),
  abortStorageScan: () => ipcRenderer.invoke('tools:abortStorageScan'),
  onStorageScanProgress: (callback) => {
    const listener = (_event, data) => callback(data);
    ipcRenderer.on('tools:storageScanProgress', listener);
    return () => ipcRenderer.removeListener('tools:storageScanProgress', listener);
  },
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
  onWingetProgress: (callback) => {
    const listener = (_event, data) => callback(data);
    ipcRenderer.on('tools:wingetProgress', listener);
    return () => ipcRenderer.removeListener('tools:wingetProgress', listener);
  },

  // Window & System Tray Controls
  minimizeWindow: () => ipcRenderer.send('window:minimize'),
  maximizeWindow: () => ipcRenderer.send('window:maximize'),
  closeWindow: () => ipcRenderer.send('window:close'),
  getTraySettings: () => ipcRenderer.invoke('tray:getSettings'),
  updateTraySettings: (partial) => ipcRenderer.invoke('tray:updateSettings', partial),
  hideToTray: () => ipcRenderer.send('tray:hideToTray'),
  quitApp: () => ipcRenderer.send('tray:quitApp'),
  onNavigateTab: (callback) => {
    const listener = (_event, tabId) => callback(tabId);
    ipcRenderer.on('app:navigate', listener);
    return () => ipcRenderer.removeListener('app:navigate', listener);
  },
  onTrayActionResult: (callback) => {
    const listener = (_event, data) => callback(data);
    ipcRenderer.on('app:trayActionResult', listener);
    return () => ipcRenderer.removeListener('app:trayActionResult', listener);
  },
  onTraySettingsChanged: (callback) => {
    const listener = (_event, settings) => callback(settings);
    ipcRenderer.on('app:traySettingsChanged', listener);
    return () => ipcRenderer.removeListener('app:traySettingsChanged', listener);
  },
  getVisualSleepState: () => ipcRenderer.invoke('app:getVisualSleepState'),
  onVisualSleep: (callback) => {
    const listener = (_event, state) => callback(state);
    ipcRenderer.on('app:visualSleep', listener);
    return () => ipcRenderer.removeListener('app:visualSleep', listener);
  },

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
  onUpdaterAvailable: (callback) => {
    const listener = (_event, payload) => callback(payload);
    ipcRenderer.on('updater:available', listener);
    return () => ipcRenderer.removeListener('updater:available', listener);
  },
  onUpdaterProgress: (callback) => {
    const listener = (_event, payload) => callback(payload);
    ipcRenderer.on('updater:progress', listener);
    return () => ipcRenderer.removeListener('updater:progress', listener);
  },
  onPostUpdateAvailable: (callback) => {
    const listener = (_event, payload) => callback(payload);
    ipcRenderer.on('updater:postUpdateAvailable', listener);
    return () => ipcRenderer.removeListener('updater:postUpdateAvailable', listener);
  },
  onOpenUpdateModal: (callback) => {
    const listener = () => callback();
    ipcRenderer.on('app:openUpdateModal', listener);
    return () => ipcRenderer.removeListener('app:openUpdateModal', listener);
  },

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
  onGameWatcherStatus: (callback) => {
    const listener = (_event, data) => callback(data);
    ipcRenderer.on('gaming:watcherStatusChanged', listener);
    return () => ipcRenderer.removeListener('gaming:watcherStatusChanged', listener);
  },
  onGameSessionDigest: (callback) => {
    const listener = (_event, data) => callback(data);
    ipcRenderer.on('gaming:sessionDigestRecorded', listener);
    return () => ipcRenderer.removeListener('gaming:sessionDigestRecorded', listener);
  },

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
  revertBrowserChanges: (browserId) => ipcRenderer.invoke('browsers:revertBrowser', browserId),
  revertAllBrowserChanges: () => ipcRenderer.invoke('browsers:revertAll'),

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

  // Floating Action Progress Widget (minimize running batch updates while in app or tray)
  updateProgressWidget: (payload) => ipcRenderer.invoke('progressWidget:update', payload),
  restoreProgressWidget: () => ipcRenderer.invoke('progressWidget:restore'),
  hideProgressWidget: () => ipcRenderer.invoke('progressWidget:hide'),
  onProgressWidgetRestore: (callback) => {
    const listener = () => callback();
    ipcRenderer.on('progressWidget:restoreRequested', listener);
    return () => ipcRenderer.removeListener('progressWidget:restoreRequested', listener);
  }
});
