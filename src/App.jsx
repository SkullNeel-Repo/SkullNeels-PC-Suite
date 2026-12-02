import React, { useState, useEffect, useCallback, useRef, lazy, Suspense } from 'react';
import Header from './components/Header';
import Navigation from './components/Navigation';
import LogDrawer from './components/LogDrawer';
import { ForgedIconDefs } from './components/ForgedIcon';
import { ActionModalProvider } from './context/ActionModalContext';
import { ThemeProvider } from './context/ThemeContext';
import ActionExecutionModal from './components/ActionExecutionModal';
import SystemOverviewTab from './tabs/SystemOverviewTab';

const ThemePickerModal = lazy(() => import('./components/ThemePickerModal'));
const CleanerHub = lazy(() => import('./tabs/CleanerHub'));
const OptimisationTab = lazy(() => import('./tabs/OptimisationTab'));
const NetworkTroubleshootTab = lazy(() => import('./tabs/NetworkTroubleshootTab'));
const SpeedtestTab = lazy(() => import('./tabs/SpeedtestTab'));
const SecurityHub = lazy(() => import('./tabs/SecurityHub'));
const WindowsDebloaterTab = lazy(() => import('./tabs/WindowsDebloaterTab'));
const AdvancedToolsTab = lazy(() => import('./tabs/AdvancedToolsTab'));

class ErrorBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false, error: null, componentStack: '' };
  }
  static getDerivedStateFromError(error) {
    return { hasError: true, error };
  }
  componentDidCatch(error, errorInfo) {
    console.error("ErrorBoundary caught error:", error, errorInfo);
    this.setState({ componentStack: errorInfo?.componentStack || '' });
  }
  render() {
    if (this.state.hasError) {
      return (
        <div className="p-8 text-center space-y-4 max-w-2xl mx-auto mt-12 bg-slate-900 border border-slate-800 rounded-xl">
          <div className="text-rose-400 font-bold text-sm">
            A display error occurred in tab: {this.props.tabName || 'active'}
          </div>
          <div className="text-xs font-mono text-slate-400 bg-black/50 p-3 rounded overflow-x-auto text-left max-h-60 overflow-y-auto space-y-2">
            <div>{this.state.error?.toString()}</div>
            {this.state.componentStack && (
              <pre className="text-[10px] text-slate-500 whitespace-pre-wrap border-t border-white/10 pt-2">
                {this.state.componentStack.trim()}
              </pre>
            )}
          </div>
          <button
            onClick={() => this.setState({ hasError: false, error: null, componentStack: '' })}
            className="px-4 py-2 rounded bg-blue-600 hover:bg-blue-500 text-white text-xs font-bold cursor-pointer transition"
          >
            Reload Tab
          </button>
        </div>
      );
    }
    return this.props.children;
  }
}

export default function App() {
  const [activeTab, setActiveTab] = useState('overview'); // default to system overview flight controls
  const [subTabNav, setSubTabNav] = useState({ target: null, seq: 0 });

  const navigateTo = useCallback((tabOrAlias, explicitSubTab = null) => {
    const routeMap = {
      overview: ['overview', null],
      cleaner: ['cleaner', 'general'],
      general: ['cleaner', 'general'],
      system: ['cleaner', 'system'],
      browser: ['cleaner', 'browser'],
      storage: ['storage', 'largefiles'],
      largefiles: ['storage', 'largefiles'],
      duplicates: ['storage', 'duplicates'],
      shortcuts: ['storage', 'shortcuts'],
      optimizer: ['optimizer', 'memory'],
      memory: ['optimizer', 'memory'],
      startup: ['optimizer', 'startup'],
      services: ['optimizer', 'services'],
      debloaters: ['debloaters', null],
      apps: ['apps', 'uninstaller'],
      tools: ['apps', 'uninstaller'],
      uninstaller: ['apps', 'uninstaller'],
      updates: ['apps', 'updates'],
      winget: ['apps', 'updates'],
      scheduler: ['apps', 'scheduler'],
      network: ['network', 'sockets'],
      sockets: ['network', 'sockets'],
      repair: ['network', 'repair'],
      wifi: ['network', 'wifi'],
      speedtest: ['speedtest', null],
      security: ['security', 'dns'],
      dns: ['security', 'dns'],
      checkpoints: ['security', 'checkpoints']
    };
    const [resolvedTab, defaultSub] = routeMap[tabOrAlias] || [tabOrAlias || 'overview', null];
    setActiveTab(resolvedTab);
    const nextSub = explicitSubTab ?? defaultSub;
    if (nextSub !== null && nextSub !== undefined) {
      setSubTabNav((prev) => ({ target: nextSub, seq: prev.seq + 1 }));
    }
  }, []);
  const [isAdmin, setIsAdmin] = useState(false);
  const [sysStats, setSysStats] = useState(null);
  const [isLogOpen, setIsLogOpen] = useState(false);
  const [logs, setLogs] = useState([]);
  const [isOverlayEnabled, setIsOverlayEnabled] = useState(false);
  const [isThemePickerOpen, setIsThemePickerOpen] = useState(false);
  const [traySettings, setTraySettings] = useState({
    closeToTray: true,
    runAtStartup: false,
    startMinimized: false,
    showTraySpeedWidget: true,
    showStatsOverlay: false,
    hudFontSize: 'medium',
    statsHudCorner: 'top-right',
    netHudCorner: 'bottom-left',
    hudOpacity: 1.0,
    hudToggleHotkey: 'Alt+Shift+O',
    statsHudMetrics: {
      fps: true,
      fps1Low: true,
      fps01Low: false,
      frameTimeMs: true,
      cpuUsage: true,
      cpuTemp: true,
      gpuUsage: true,
      gpuTemp: true
    },
    netHudMetrics: {
      download: true,
      upload: true,
      sessionTotal: true
    },
    enablePerAppBandwidth: false
  });

  const hasInitializedRef = useRef(false);

  useEffect(() => {
    if (!hasInitializedRef.current) {
      hasInitializedRef.current = true;
      initApp();
    }
    // Lightweight stats refresh only while window is visible (zero idle background spikes)
    const interval = setInterval(() => {
      if (!document.hidden) fetchStats();
    }, 15000);
    const onVisibilityChange = () => {
      if (!document.hidden) fetchStats();
    };
    document.addEventListener('visibilitychange', onVisibilityChange);

    const unsubNav = window.electronAPI?.onNavigateTab?.((tabId) => {
      if (tabId) navigateTo(tabId);
    });
    const unsubTrayAction = window.electronAPI?.onTrayActionResult?.((item) => {
      if (item) addLog(item);
      fetchStats();
    });
    const unsubTraySettings = window.electronAPI?.onTraySettingsChanged?.((next) => {
      if (next) {
        setTraySettings(next);
        if (typeof next.showStatsOverlay === 'boolean') {
          setIsOverlayEnabled(next.showStatsOverlay);
        }
      }
    });
    const unsubOverlay = window.electronAPI?.onOverlayStateChanged?.((flag) => {
      setIsOverlayEnabled(Boolean(flag));
    });

    return () => {
      clearInterval(interval);
      document.removeEventListener('visibilitychange', onVisibilityChange);
      if (typeof unsubNav === 'function') unsubNav();
      if (typeof unsubTrayAction === 'function') unsubTrayAction();
      if (typeof unsubTraySettings === 'function') unsubTraySettings();
      if (typeof unsubOverlay === 'function') unsubOverlay();
    };
  }, []);

  const initApp = async () => {
    await checkAdminStatus();
    await fetchStats();
    try {
      const [ts, ov] = await Promise.all([
        window.electronAPI?.getTraySettings?.(),
        window.electronAPI?.getOverlayState?.()
      ]);
      if (ts) setTraySettings(ts);
      if (typeof ov === 'boolean') setIsOverlayEnabled(ov);
    } catch {}
    addLog({
      title: 'PC Cleaner & Network Suite Started',
      type: 'info',
      message: 'Initialized system engines, live hardware sensors, Windows System Tray mode, and telemetry.'
    });
  };

  const handleToggleOverlay = useCallback(async () => {
    try {
      const curState = await window.electronAPI?.getOverlayState?.();
      const target = typeof curState === 'boolean' ? !curState : !isOverlayEnabled;
      const next = await window.electronAPI?.toggleStatsOverlay?.(target);
      const active = typeof next === 'boolean' ? next : target;
      setIsOverlayEnabled(active);
      setLogs(prev => [...prev.slice(-150), {
        title: `Real-Time Game HUD ${active ? 'Enabled' : 'Disabled'}`,
        type: 'info',
        message: active
          ? 'Click-through always-on-top In-Game Stats HUD active (FPS, Frame-Time, 1%/0.1% Lows, CPU, GPU).'
          : 'Closed real-time in-game/app stats overlay.',
        time: new Date().toLocaleTimeString('en-US', { hour12: false })
      }]);
    } catch {}
  }, [isOverlayEnabled]);

  const handleUpdateTraySetting = useCallback(async (partial) => {
    try {
      const updated = await window.electronAPI?.updateTraySettings?.(partial);
      if (updated) {
        setTraySettings(prev => ({ ...prev, ...updated }));
        if (updated.startupError) {
          setLogs(prev => [...prev.slice(-150), {
            title: 'Windows Logon Startup Registration Failed',
            type: 'error',
            message: updated.startupError,
            time: new Date().toLocaleTimeString('en-US', { hour12: false })
          }]);
        } else if (typeof partial?.runAtStartup === 'boolean') {
          setLogs(prev => [...prev.slice(-150), {
            title: partial.runAtStartup ? 'Windows Startup Enabled' : 'Windows Startup Disabled',
            type: 'success',
            message: partial.runAtStartup
              ? 'Registered Windows Task Scheduler logon task (runs elevated cleanly without UAC blocks).'
              : 'Removed Windows logon startup task.',
            time: new Date().toLocaleTimeString('en-US', { hour12: false })
          }]);
        }
        return updated;
      }
    } catch {}
    return null;
  }, []);

  const isNetOverlayEnabled = traySettings.showTraySpeedWidget !== false;
  const handleToggleNetOverlay = useCallback(() => {
    setTraySettings(prev => {
      const cur = prev.showTraySpeedWidget !== false;
      const next = !cur;
      handleUpdateTraySetting({ showTraySpeedWidget: next });
      return { ...prev, showTraySpeedWidget: next };
    });
  }, [handleUpdateTraySetting]);

  const checkAdminStatus = async () => {
    if (window.electronAPI) {
      try {
        const admin = await window.electronAPI.checkIsAdmin();
        setIsAdmin(admin);
      } catch (e) {
        console.error(e);
      }
    }
  };

  const fetchStats = useCallback(async () => {
    if (window.electronAPI) {
      try {
        const stats = await window.electronAPI.getSystemStats();
        setSysStats(prev => {
          if (prev && prev.usedMemGB === stats.usedMemGB && prev.memUsagePercent === stats.memUsagePercent && prev.uptimeHours === stats.uptimeHours) {
            return prev;
          }
          return stats;
        });
      } catch (e) {
        console.error(e);
      }
    }
  }, []);

  const addLog = useCallback((logItem) => {
    const time = new Date().toLocaleTimeString('en-US', { hour12: false });
    setLogs(prev => [...prev.slice(-150), { ...logItem, time }]);
  }, []);

  const handleRestartAdmin = useCallback(() => {
    if (window.electronAPI) {
      addLog({
        title: 'Restarting as Administrator',
        type: 'info',
        message: 'Spawning elevated process via UAC prompt...'
      });
      window.electronAPI.restartAsAdmin();
    }
  }, [addLog]);

  const handleToggleLogs = useCallback(() => setIsLogOpen(v => !v), []);
  const handleHideToTray = useCallback(() => window.electronAPI?.hideToTray?.(), []);
  const handleQuitApp = useCallback(() => window.electronAPI?.quitApp?.(), []);
  const handleOpenThemePicker = useCallback(() => setIsThemePickerOpen(true), []);

  const clearLogs = useCallback(() => {
    setLogs([]);
  }, []);

  return (
    <ThemeProvider>
      <ActionModalProvider isAdmin={isAdmin} onRestartAdmin={handleRestartAdmin}>
        <div className="flex flex-col h-screen w-screen chrono-bg text-slate-100 select-none overflow-hidden font-sans border border-white/[0.1]">
          <ForgedIconDefs />
          {/* Top Header & Window Controls */}
          <Header
            isAdmin={isAdmin}
            onRestartAdmin={handleRestartAdmin}
            sysStats={sysStats}
            isLogOpen={isLogOpen}
            onToggleLogs={handleToggleLogs}
            onRefreshStats={fetchStats}
            onLog={addLog}
            traySettings={traySettings}
            onUpdateTraySetting={handleUpdateTraySetting}
            onHideToTray={handleHideToTray}
            onQuitApp={handleQuitApp}
            isOverlayEnabled={isOverlayEnabled}
            onToggleOverlay={handleToggleOverlay}
            isNetOverlayEnabled={isNetOverlayEnabled}
            onToggleNetOverlay={handleToggleNetOverlay}
            onOpenThemePicker={handleOpenThemePicker}
          />

          {/* Main App Workspace */}
          <div className="flex flex-1 overflow-hidden relative bg-transparent">
            {/* Floating Frosted Glass Navigation Dock */}
            <Navigation 
              activeTab={activeTab} 
              onSelectTab={navigateTo}
              sysStats={sysStats}
              isAdmin={isAdmin}
              isLogOpen={isLogOpen}
              onToggleLogs={handleToggleLogs}
              isOverlayEnabled={isOverlayEnabled}
              onToggleOverlay={handleToggleOverlay}
              isNetOverlayEnabled={isNetOverlayEnabled}
              onToggleNetOverlay={handleToggleNetOverlay}
            />

          {/* Transparent Frosted Card Viewport */}
          <main className="flex-1 bg-transparent overflow-hidden flex flex-col relative">
            <div className="flex-1 overflow-y-auto px-5 md:px-7 lg:px-9 py-5 md:py-6">
              <ErrorBoundary key={activeTab} tabName={activeTab}>
                <Suspense fallback={<div className="p-8 text-xs font-mono text-slate-400">Loading module...</div>}>
                  {activeTab === 'cleaner' && (
                    <CleanerHub
                      onLog={addLog}
                      isAdmin={isAdmin}
                      onRestartAdmin={handleRestartAdmin}
                      initialSubTab={subTabNav.target || 'general'}
                      subTabKey={subTabNav.seq}
                    />
                  )}
                  {activeTab === 'storage' && (
                    <AdvancedToolsTab
                      key="storage"
                      sectionMode="storage"
                      onLog={addLog}
                      isAdmin={isAdmin}
                      initialSubTab={subTabNav.target || 'largefiles'}
                      subTabKey={subTabNav.seq}
                    />
                  )}
                  {activeTab === 'optimizer' && (
                    <OptimisationTab 
                      onLog={addLog} 
                      isAdmin={isAdmin} 
                      onRestartAdmin={handleRestartAdmin}
                      sysStats={sysStats} 
                      onRefreshStats={fetchStats}
                      initialSubTab={subTabNav.target || 'memory'}
                      subTabKey={subTabNav.seq}
                    />
                  )}
                  {activeTab === 'debloaters' && (
                    <WindowsDebloaterTab onLog={addLog} isAdmin={isAdmin} onRestartAdmin={handleRestartAdmin} />
                  )}
                  {activeTab === 'apps' && (
                    <AdvancedToolsTab
                      key="apps"
                      sectionMode="apps"
                      onLog={addLog}
                      isAdmin={isAdmin}
                      initialSubTab={subTabNav.target || 'uninstaller'}
                      subTabKey={subTabNav.seq}
                    />
                  )}
                  {activeTab === 'network' && (
                    <NetworkTroubleshootTab
                      onLog={addLog}
                      isAdmin={isAdmin}
                      initialSubTab={subTabNav.target || 'sockets'}
                      subTabKey={subTabNav.seq}
                    />
                  )}
                  {activeTab === 'speedtest' && (
                    <SpeedtestTab
                      onLog={addLog}
                      isAdmin={isAdmin}
                      isNetOverlayEnabled={isNetOverlayEnabled}
                      onToggleNetOverlay={handleToggleNetOverlay}
                    />
                  )}
                  {activeTab === 'security' && (
                    <SecurityHub
                      onLog={addLog}
                      isAdmin={isAdmin}
                      onRestartAdmin={handleRestartAdmin}
                      initialSubTab={subTabNav.target || 'dns'}
                      subTabKey={subTabNav.seq}
                    />
                  )}
                  {activeTab === 'overview' && (
                    <SystemOverviewTab 
                      sysStats={sysStats} 
                      isAdmin={isAdmin} 
                      onSelectTab={navigateTo} 
                      onRestartAdmin={handleRestartAdmin}
                      onLog={addLog}
                      onRefreshStats={fetchStats}
                    />
                  )}
                </Suspense>
              </ErrorBoundary>
            </div>

            {/* Collapsible Execution Console */}
            <LogDrawer
              isOpen={isLogOpen}
              onClose={() => setIsLogOpen(false)}
              logs={logs}
              onClearLogs={clearLogs}
            />
          </main>
        </div>

          {/* Global Action Progress & Confirmation Popup Modal */}
          <ActionExecutionModal />
          {isThemePickerOpen && (
            <Suspense fallback={null}>
              <ThemePickerModal isOpen={isThemePickerOpen} onClose={() => setIsThemePickerOpen(false)} />
            </Suspense>
          )}
        </div>
      </ActionModalProvider>
    </ThemeProvider>
  );
}
