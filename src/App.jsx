import React, { useState, useEffect, useCallback, useRef, lazy, Suspense } from 'react';
import { Download, Monitor, Sparkles, Wrench, X } from 'lucide-react';
import Header from './components/Header';
import Navigation from './components/Navigation';
import LogDrawer from './components/LogDrawer';
import { ForgedIconDefs } from './components/ForgedIcon';
import { ActionModalProvider, useActionModal } from './context/ActionModalContext';
import { ThemeProvider } from './context/ThemeContext';
import RawActionExecutionModal from './components/ActionExecutionModal';
import RawCommandPaletteModal from './components/CommandPaletteModal';
import RawUpdateModal from './components/UpdateModal';
import ThemeSignatureBackdrop from './components/ThemeSignatureBackdrop';
import RawSystemOverviewTab from './tabs/SystemOverviewTab';
import { patchTabCache } from './utils/tabDataCache';

const ActionExecutionModal = React.memo(RawActionExecutionModal);
const CommandPaletteModal = React.memo(RawCommandPaletteModal);
const UpdateModal = React.memo(RawUpdateModal);
const SystemOverviewTab = React.memo(RawSystemOverviewTab);

const loadThemePickerModal = () => import('./components/ThemePickerModal');
const loadAppGuideModal = () => import('./components/AppGuideModal');
const loadCleanerHub = () => import('./tabs/CleanerHub');
const loadOptimisationTab = () => import('./tabs/OptimisationTab');
const loadGamingHubTab = () => import('./tabs/GamingHubTab');
const loadNetworkTroubleshootTab = () => import('./tabs/NetworkTroubleshootTab');
const loadSpeedtestTab = () => import('./tabs/SpeedtestTab');
const loadSecurityHub = () => import('./tabs/SecurityHub');
const loadAdvancedToolsTab = () => import('./tabs/AdvancedToolsTab');
const loadAppStoreTab = () => import('./tabs/AppStoreTab');
const loadSmartHealthTab = () => import('./tabs/SmartHealthTab');
const loadBrowsersTab = () => import('./tabs/BrowsersTab');

const ThemePickerModal = lazy(loadThemePickerModal);
const AppGuideModal = lazy(loadAppGuideModal);
const CleanerHub = lazy(loadCleanerHub);
const OptimisationTab = lazy(loadOptimisationTab);
const GamingHubTab = lazy(loadGamingHubTab);
const NetworkTroubleshootTab = lazy(loadNetworkTroubleshootTab);
const SpeedtestTab = lazy(loadSpeedtestTab);
const SecurityHub = lazy(loadSecurityHub);
const AdvancedToolsTab = lazy(loadAdvancedToolsTab);
const AppStoreTab = lazy(loadAppStoreTab);
const SmartHealthTab = lazy(loadSmartHealthTab);
const BrowsersTab = lazy(loadBrowsersTab);

const IDLE_PRELOAD_QUEUE = [
  loadCleanerHub,
  loadSmartHealthTab,
  loadOptimisationTab,
  loadBrowsersTab,
  loadGamingHubTab,
  loadAppStoreTab,
  loadNetworkTroubleshootTab,
  loadAdvancedToolsTab,
  loadSpeedtestTab,
  loadSecurityHub
];

function TabLoadingSkeleton() {
  return (
    <div className="w-full max-w-[104rem] mx-auto space-y-5 py-2" aria-busy="true" aria-label="Loading section">
      <div className="h-12 rounded-2xl chrono-plate opacity-70 animate-pulse" />
      <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
        <div className="h-44 rounded-2xl chrono-plate opacity-65 animate-pulse" />
        <div className="h-44 rounded-2xl chrono-plate opacity-65 animate-pulse" />
        <div className="h-44 rounded-2xl chrono-plate opacity-65 animate-pulse" />
      </div>
      <div className="h-56 rounded-2xl chrono-plate opacity-55 animate-pulse" />
    </div>
  );
}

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

function ConnectedLogDrawer({ isOpen, onClose, logStore }) {
  const [logs, setLogs] = useState(() => logStore.getLogs());

  useEffect(() => {
    setLogs(logStore.getLogs());
    return logStore.subscribe(setLogs);
  }, [logStore]);

  return (
    <LogDrawer
      isOpen={isOpen}
      onClose={onClose}
      logs={logs}
      onClearLogs={logStore.clear}
    />
  );
}

export default function App() {
  const [isAdmin, setIsAdmin] = useState(false);

  const logStoreRef = useRef(null);
  if (!logStoreRef.current) {
    let entries = [];
    const listeners = new Set();
    const notify = () => {
      for (const listener of listeners) {
        try { listener(entries); } catch {}
      }
    };
    logStoreRef.current = {
      getLogs: () => entries,
      subscribe: (listener) => {
        listeners.add(listener);
        return () => listeners.delete(listener);
      },
      push: (logItem) => {
        const time = new Date().toLocaleTimeString('en-US', { hour12: false });
        entries = [...entries.slice(-150), { ...logItem, time }];
        notify();
      },
      clear: () => {
        entries = [];
        notify();
      }
    };
  }

  const addLog = useCallback((logItem) => {
    logStoreRef.current.push(logItem);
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

  return (
    <ErrorBoundary tabName="application shell">
      <ThemeProvider>
        <ActionModalProvider isAdmin={isAdmin} onRestartAdmin={handleRestartAdmin}>
          <AppShell
            isAdmin={isAdmin}
            setIsAdmin={setIsAdmin}
            logStore={logStoreRef.current}
            addLog={addLog}
            handleRestartAdmin={handleRestartAdmin}
          />
        </ActionModalProvider>
      </ThemeProvider>
    </ErrorBoundary>
  );
}

function AppShell({ isAdmin, setIsAdmin, logStore, addLog, handleRestartAdmin }) {
  const { showToast } = useActionModal();
  const [activeTab, setActiveTab] = useState('overview'); // default to system overview flight controls
  const [subTabNav, setSubTabNav] = useState({ target: null, seq: 0 });
  const [searchFocus, setSearchFocus] = useState({ targetId: null, seq: 0 });
  const [autoPromptRevertAllSeq, setAutoPromptRevertAllSeq] = useState(0);
  const mainScrollRef = useRef(null);

  const navigateTo = useCallback((tabOrAlias, explicitSubTab = null, focusTargetId = null) => {
    const routeMap = {
      overview: ['overview', 'cockpit'],
      cockpit: ['overview', 'cockpit'],
      hardware: ['overview', 'hardware'],
      power: ['overview', 'hardware'],
      triage: ['overview', 'triage'],
      diagnostics: ['overview', 'triage'],
      cleaner: ['cleaner', 'general'],
      general: ['cleaner', 'general'],
      system: ['cleaner', 'system'],
      browser: ['cleaner', 'browser'],
      storage: ['storage', 'visualizer'],
      visualizer: ['storage', 'visualizer'],
      captures: ['storage', 'captures'],
      largefiles: ['storage', 'largefiles'],
      duplicates: ['storage', 'duplicates'],
      shortcuts: ['storage', 'shortcuts'],
      optimizer: ['optimizer', 'memory'],
      memory: ['optimizer', 'memory'],
      startup: ['optimizer', 'startup'],
      services: ['optimizer', 'services'],
      debloaters: ['optimizer', 'debloaters'],
      debloat: ['optimizer', 'debloaters'],
      browsers: ['browsers', null],
      'browser-optimizer': ['browsers', null],
      gaming: ['gaming', 'ultra'],
      'gaming-hub': ['gaming', 'ultra'],
      ultra: ['gaming', 'ultra'],
      hudstyles: ['gaming', 'hudstyles'],
      hud: ['gaming', 'hudstyles'],
      profiles: ['gaming', 'profiles'],
      framepacing: ['gaming', 'framepacing'],
      benchmark: ['gaming', 'benchmark'],
      appstore: ['appstore', 'browse'],
      browse: ['appstore', 'browse'],
      installed: ['appstore', 'uninstall'],
      runtimes: ['appstore', 'browse'],
      uninstall: ['appstore', 'uninstall'],
      uninstaller: ['appstore', 'uninstall'],
      tools: ['appstore', 'uninstall'],
      updates: ['appstore', 'updates'],
      winget: ['appstore', 'updates'],
      apps: ['apps', 'extensions'],
      extensions: ['apps', 'extensions'],
      scheduler: ['apps', 'scheduler'],
      'tools:scheduler': ['apps', 'scheduler'],
      network: ['network', 'sockets'],
      sockets: ['network', 'sockets'],
      dns: ['network', 'dns'],
      lan: ['network', 'lan'],
      repair: ['network', 'repair'],
      route: ['network', 'route'],
      wifi: ['network', 'wifi'],
      speedtest: ['speedtest', null],
      security: ['security', 'checkpoints'],
      checkpoints: ['security', 'checkpoints'],
      recovery: ['security', 'checkpoints']
    };
    let resolvedTab = null;
    let defaultSub = null;
    if (routeMap[tabOrAlias]) {
      [resolvedTab, defaultSub] = routeMap[tabOrAlias];
    } else if (typeof tabOrAlias === 'string' && tabOrAlias.includes(':')) {
      const [rawTab, rawSub] = tabOrAlias.split(':');
      const [mappedTab] = routeMap[rawTab] || [rawTab || 'overview', null];
      resolvedTab = mappedTab;
      defaultSub = rawSub || null;
    } else {
      resolvedTab = tabOrAlias || 'overview';
    }
    setActiveTab(resolvedTab);
    const nextSub = explicitSubTab ?? defaultSub;
    if (nextSub !== null && nextSub !== undefined) {
      setSubTabNav((prev) => ({ target: nextSub, seq: prev.seq + 1 }));
    }
    if (focusTargetId) {
      setSearchFocus((prev) => ({ targetId: focusTargetId, seq: prev.seq + 1 }));
    } else if (mainScrollRef.current) {
      mainScrollRef.current.scrollTop = 0;
    }
  }, []);

  useEffect(() => {
    if (!searchFocus.targetId) return undefined;
    let attempts = 0;
    let highlightTimer = null;
    let pollTimer = null;

    const tryFocus = () => {
      const el = document.querySelector(`[data-search-target="${searchFocus.targetId}"]`);
      if (el) {
        el.scrollIntoView({ behavior: 'smooth', block: 'center' });
        el.classList.remove('sn-search-highlight');
        void el.offsetWidth;
        el.classList.add('sn-search-highlight');
        highlightTimer = setTimeout(() => {
          el.classList.remove('sn-search-highlight');
        }, 1600);
        return true;
      }
      return false;
    };

    if (!tryFocus()) {
      pollTimer = setInterval(() => {
        attempts += 1;
        if (tryFocus() || attempts >= 15) {
          clearInterval(pollTimer);
          pollTimer = null;
        }
      }, 80);
    }

    return () => {
      if (pollTimer) clearInterval(pollTimer);
      if (highlightTimer) clearTimeout(highlightTimer);
    };
  }, [searchFocus]);
  const [sysStats, setSysStats] = useState(null);
  const [isLogOpen, setIsLogOpen] = useState(false);
  const [isOverlayEnabled, setIsOverlayEnabled] = useState(false);
  const [isThemePickerOpen, setIsThemePickerOpen] = useState(false);
  const [isCommandPaletteOpen, setIsCommandPaletteOpen] = useState(false);
  const [isUpdateModalOpen, setIsUpdateModalOpen] = useState(false);
  const [isGuideOpen, setIsGuideOpen] = useState(false);
  const [isOneClickUpdating, setIsOneClickUpdating] = useState(false);
  const [isUpdateBannerDismissed, setIsUpdateBannerDismissed] = useState(false);
  const [isPreviewBannerDismissed, setIsPreviewBannerDismissed] = useState(false);
  const isWebPreviewMode = Boolean(typeof window !== 'undefined' && window.electronAPI?.__isWebPreviewShim);
  const [postUpdateChangelog, setPostUpdateChangelog] = useState(null);
  const [appVersion, setAppVersion] = useState('');
  const [updaterState, setUpdaterState] = useState({
    currentVersion: '',
    checking: false,
    downloading: false,
    downloadProgress: null,
    availableUpdate: null,
    downloadedFilePath: '',
    verifiedSha256: '',
    lastCheckedAt: '',
    error: ''
  });
  const [traySettings, setTraySettings] = useState({
    closeToTray: true,
    runAtStartup: false,
    startMinimized: false,
    showTraySpeedWidget: true,
    showStatsOverlay: false,
    statsHudMode: 'compact',
    statsHudScale: 1.0,
    hudFontSize: 'medium',
    statsHudCorner: 'top-left',
    statsHudLayout: 'horizontal',
    netHudCorner: 'bottom-left',
    hudOpacity: 0.85,
    hudToggleHotkey: 'Alt+Shift+P',
    statsHudMetrics: {
      fps: true,
      fps1Low: true,
      fps01Low: false,
      frameTimeMs: true,
      cpuUsage: true,
      cpuTemp: true,
      gpuUsage: true,
      gpuTemp: true,
      ram: true,
      gameProfile: true,
      sparkline: true,
      microBars: true
    },
    netHudMetrics: {
      download: true,
      upload: true,
      sessionTotal: true,
      sparkline: true,
      autoDimIdle: true,
      ping: false
    },
    enablePerAppBandwidth: false,
    visualMode: 'full_3d',
    hibernateWindowInTray: false,
    autoCheckUpdatesWeekly: true
  });

  const hasInitializedRef = useRef(false);
  const inFlightTrayUpdatesRef = useRef(0);
  const trayUpdateSeqRef = useRef(0);
  const isOverlayEnabledRef = useRef(isOverlayEnabled);
  isOverlayEnabledRef.current = isOverlayEnabled;

  // Staggered idle preloading of lazy tab chunks so switching tabs is instantaneous with zero startup stall
  useEffect(() => {
    let cancelled = false;
    let index = 0;
    let idleHandle = null;
    let fallbackTimer = null;

    const preloadNext = () => {
      if (cancelled || index >= IDLE_PRELOAD_QUEUE.length) return;
      if (document.hidden) {
        fallbackTimer = window.setTimeout(scheduleNext, 2500);
        return;
      }
      const loader = IDLE_PRELOAD_QUEUE[index++];
      try {
        loader().catch(() => {});
      } catch {}
      if (index < IDLE_PRELOAD_QUEUE.length) {
        fallbackTimer = window.setTimeout(scheduleNext, 180);
      }
    };

    const scheduleNext = () => {
      if (cancelled || index >= IDLE_PRELOAD_QUEUE.length) return;
      if (typeof window.requestIdleCallback === 'function') {
        idleHandle = window.requestIdleCallback(preloadNext, { timeout: 2000 });
      } else {
        fallbackTimer = window.setTimeout(preloadNext, 350);
      }
    };

    fallbackTimer = window.setTimeout(scheduleNext, 900);
    return () => {
      cancelled = true;
      if (idleHandle && typeof window.cancelIdleCallback === 'function') {
        window.cancelIdleCallback(idleHandle);
      }
      if (fallbackTimer) window.clearTimeout(fallbackTimer);
    };
  }, []);

  // In-window Ctrl+K shortcut for Command Palette & Ctrl+1..9 tab switching (zero global OS hooks)
  useEffect(() => {
    const TAB_ORDER = ['overview', 'cleaner', 'storage', 'optimizer', 'gaming', 'appstore', 'browsers', 'network', 'checkpoints'];
    const handleGlobalKeyDown = (e) => {
      if ((e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey && e.key?.toLowerCase() === 'k') {
        e.preventDefault();
        setIsCommandPaletteOpen((prev) => !prev);
        return;
      }
      if ((e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey && /^[1-9]$/.test(e.key || '')) {
        const target = TAB_ORDER[Number(e.key) - 1];
        if (target) {
          e.preventDefault();
          navigateTo(target);
        }
      }
    };
    window.addEventListener('keydown', handleGlobalKeyDown);
    return () => window.removeEventListener('keydown', handleGlobalKeyDown);
  }, [navigateTo]);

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
      if (next && inFlightTrayUpdatesRef.current === 0) {
        setTraySettings(next);
        if (typeof next.showStatsOverlay === 'boolean') {
          setIsOverlayEnabled(next.showStatsOverlay);
        }
      }
    });
    const unsubOverlay = window.electronAPI?.onOverlayStateChanged?.((flag) => {
      setIsOverlayEnabled(Boolean(flag));
    });
    const unsubUpdaterAvail = window.electronAPI?.onUpdaterAvailable?.((release) => {
      if (release?.version) {
        setIsUpdateBannerDismissed(false);
        setUpdaterState((prev) => ({
          ...prev,
          availableUpdate: release,
          error: ''
        }));
      }
    });
    const unsubUpdaterProg = window.electronAPI?.onUpdaterProgress?.((progress) => {
      if (progress) {
        setUpdaterState((prev) => ({
          ...prev,
          downloadProgress: progress
        }));
      }
    });
    const unsubOpenUpdate = window.electronAPI?.onOpenUpdateModal?.(() => {
      setIsUpdateModalOpen(true);
    });
    const unsubPostUpdate = window.electronAPI?.onPostUpdateAvailable?.((postUpd) => {
      if (postUpd?.shouldShow) {
        setPostUpdateChangelog(postUpd);
      }
    });
    const unsubScheduledRun = window.electronAPI?.onScheduledMaintenanceRun?.((payload) => {
      if (!payload || payload.manual) return;
      const title = payload.title || 'Scheduled Maintenance Executed';
      const message = payload.body || 'Background maintenance completed.';
      const toastType = payload.type || 'success';
      const statusLabel = payload.statusLabel || 'COMPLETED';
      addLog({ title, type: toastType, message });
      showToast?.({
        title,
        statusLabel,
        type: toastType,
        message
      });
    });

    return () => {
      clearInterval(interval);
      document.removeEventListener('visibilitychange', onVisibilityChange);
      if (typeof unsubNav === 'function') unsubNav();
      if (typeof unsubTrayAction === 'function') unsubTrayAction();
      if (typeof unsubTraySettings === 'function') unsubTraySettings();
      if (typeof unsubOverlay === 'function') unsubOverlay();
      if (typeof unsubUpdaterAvail === 'function') unsubUpdaterAvail();
      if (typeof unsubUpdaterProg === 'function') unsubUpdaterProg();
      if (typeof unsubOpenUpdate === 'function') unsubOpenUpdate();
      if (typeof unsubPostUpdate === 'function') unsubPostUpdate();
      if (typeof unsubScheduledRun === 'function') unsubScheduledRun();
    };
  }, []);

  const initApp = async () => {
    await checkAdminStatus();
    await fetchStats();
    try {
      const [ts, ov, upStatus, postUpd, liveVer] = await Promise.all([
        window.electronAPI?.getTraySettings?.(),
        window.electronAPI?.getOverlayState?.(),
        window.electronAPI?.getUpdaterStatus?.(),
        window.electronAPI?.getPostUpdateChangelog?.(),
        window.electronAPI?.getAppVersion?.()
      ]);
      if (ts) setTraySettings(ts);
      if (typeof ov === 'boolean') setIsOverlayEnabled(ov);
      const resolvedLabel = (typeof liveVer === 'string' && liveVer.trim())
        ? liveVer.trim()
        : (upStatus?.currentVersion ? `v${String(upStatus.currentVersion).replace(/^v/i, '')}` : '');
      if (resolvedLabel) setAppVersion(resolvedLabel);
      if (upStatus && typeof upStatus === 'object') {
        setUpdaterState((prev) => ({
          ...prev,
          ...upStatus,
          ...(resolvedLabel ? { currentVersion: resolvedLabel.replace(/^v/i, '') } : {})
        }));
      } else if (resolvedLabel) {
        setUpdaterState((prev) => ({ ...prev, currentVersion: resolvedLabel.replace(/^v/i, '') }));
      }
      if (postUpd?.shouldShow) {
        setPostUpdateChangelog(postUpd);
      }
      if (upStatus?.lastInstallHandoffWarning) {
        addLog({
          title: 'Previous Update Install Incomplete',
          type: 'warning',
          message: upStatus.lastInstallHandoffWarning
        });
        showToast?.({
          title: 'Previous Update Did Not Finish',
          statusLabel: 'RETRY',
          type: 'warning',
          message: upStatus.lastInstallHandoffWarning
        });
      }
    } catch {}
    addLog({
      title: "SkullNeel's PC Suite Started",
      type: 'info',
      message: 'Initialized system engines, live hardware sensors, Windows System Tray mode, and telemetry.'
    });
  };

  const handleToggleOverlay = useCallback(async () => {
    try {
      const curState = await window.electronAPI?.getOverlayState?.();
      const target = typeof curState === 'boolean' ? !curState : !isOverlayEnabledRef.current;
      const next = await window.electronAPI?.toggleStatsOverlay?.(target);
      const active = typeof next === 'boolean' ? next : target;
      setIsOverlayEnabled(active);
      addLog({
        title: `Real-Time Game HUD ${active ? 'Enabled' : 'Disabled'}`,
        type: 'info',
        message: active
          ? 'Click-through always-on-top In-Game Stats HUD active (FPS, Frame-Time, 1%/0.1% Lows, CPU, GPU).'
          : 'Closed real-time in-game/app stats overlay.'
      });
    } catch {}
  }, [addLog]);

  const handleUpdateTraySetting = useCallback(async (partial) => {
    const seq = ++trayUpdateSeqRef.current;
    inFlightTrayUpdatesRef.current += 1;
    if (partial && typeof partial === 'object') {
      setTraySettings(prev => ({
        ...prev,
        ...partial,
        ...(partial.statsHudMetrics ? { statsHudMetrics: { ...(prev.statsHudMetrics || {}), ...partial.statsHudMetrics } } : {}),
        ...(partial.netHudMetrics ? { netHudMetrics: { ...(prev.netHudMetrics || {}), ...partial.netHudMetrics } } : {})
      }));
    }
    try {
      const updated = await window.electronAPI?.updateTraySettings?.(partial);
      if (updated) {
        if (seq === trayUpdateSeqRef.current) {
          setTraySettings(prev => ({ ...prev, ...updated }));
        }
        if (updated.startupError) {
          addLog({
            title: 'Windows Logon Startup Registration Failed',
            type: 'error',
            message: updated.startupError
          });
        } else if (typeof partial?.runAtStartup === 'boolean') {
          addLog({
            title: partial.runAtStartup ? 'Windows Startup Enabled' : 'Windows Startup Disabled',
            type: 'success',
            message: partial.runAtStartup
              ? 'Registered Windows Task Scheduler logon task (runs elevated cleanly without UAC blocks).'
              : 'Removed Windows logon startup task.'
          });
        }
        return updated;
      }
    } catch {} finally {
      inFlightTrayUpdatesRef.current = Math.max(0, inFlightTrayUpdatesRef.current - 1);
    }
    return null;
  }, [addLog]);

  const isNetOverlayEnabled = traySettings.showTraySpeedWidget !== false;
  const isNetOverlayEnabledRef = useRef(isNetOverlayEnabled);
  isNetOverlayEnabledRef.current = isNetOverlayEnabled;
  const handleToggleNetOverlay = useCallback(() => {
    const next = !isNetOverlayEnabledRef.current;
    handleUpdateTraySetting({ showTraySpeedWidget: next });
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

  const fetchStatsInFlightRef = useRef(false);
  const fetchStats = useCallback(async () => {
    if (fetchStatsInFlightRef.current || !window.electronAPI) return;
    fetchStatsInFlightRef.current = true;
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
    } finally {
      fetchStatsInFlightRef.current = false;
    }
  }, []);

  const handleToggleLogs = useCallback(() => setIsLogOpen(v => !v), []);
  const handleCloseLogs = useCallback(() => setIsLogOpen(false), []);
  const handleHideToTray = useCallback(() => window.electronAPI?.hideToTray?.(), []);
  const handleQuitApp = useCallback(() => window.electronAPI?.quitApp?.(), []);
  const handleOpenThemePicker = useCallback(() => setIsThemePickerOpen(true), []);
  const handleCloseThemePicker = useCallback(() => setIsThemePickerOpen(false), []);
  const handleOpenCommandPalette = useCallback(() => setIsCommandPaletteOpen(true), []);
  const handleCloseCommandPalette = useCallback(() => setIsCommandPaletteOpen(false), []);
  const handleOpenUpdateModal = useCallback(() => setIsUpdateModalOpen(true), []);
  const handleCloseUpdateModal = useCallback(() => setIsUpdateModalOpen(false), []);
  const handleOpenGuide = useCallback(() => setIsGuideOpen(true), []);
  const handleCloseGuide = useCallback(() => setIsGuideOpen(false), []);
  const handleOpenHudStudio = useCallback(() => navigateTo('gaming', 'hudstyles'), [navigateTo]);
  const handleToggleWeeklyCheck = useCallback((checked) => {
    handleUpdateTraySetting({ autoCheckUpdatesWeekly: checked });
  }, [handleUpdateTraySetting]);

  const handleCheckUpdates = useCallback(async () => {
    setUpdaterState((prev) => ({ ...prev, checking: true, error: '' }));
    try {
      const res = await window.electronAPI?.checkForUpdates?.({ manual: true });
      const status = await window.electronAPI?.getUpdaterStatus?.();
      if (status && typeof status === 'object') {
        setUpdaterState((prev) => ({ ...prev, ...status, checking: false, error: res?.error || status.error || '' }));
      } else {
        setUpdaterState((prev) => ({
          ...prev,
          checking: false,
          availableUpdate: res?.updateAvailable ? res.release : null,
          error: res?.error || ''
        }));
      }
      if (res?.updateAvailable && res?.release) {
        setIsUpdateBannerDismissed(false);
      }
      return res;
    } catch (e) {
      setUpdaterState((prev) => ({ ...prev, checking: false, error: e.message }));
      return { success: false, error: e.message };
    }
  }, []);

  const handleDownloadUpdate = useCallback(async () => {
    setUpdaterState((prev) => ({ ...prev, downloading: true, error: '' }));
    try {
      const res = await window.electronAPI?.downloadUpdate?.({});
      const status = await window.electronAPI?.getUpdaterStatus?.();
      if (status && typeof status === 'object') {
        setUpdaterState((prev) => ({ ...prev, ...status, downloading: false }));
      } else {
        setUpdaterState((prev) => ({ ...prev, downloading: false }));
      }
      if (res?.success) {
        showToast?.({
          title: 'Update Verified (SHA-256)',
          message: `${res.fileName} passed SHA256SUMS.txt verification. Click Launch Verified Installer when ready.`,
          type: 'success',
          statusLabel: 'VERIFIED'
        });
      } else if (res?.error) {
        showToast?.({
          title: 'Update Verification Failed',
          message: res.error,
          type: 'error',
          statusLabel: res.tampered ? 'DELETED' : 'FAILED'
        });
      }
    } catch (e) {
      setUpdaterState((prev) => ({ ...prev, downloading: false, error: e.message }));
    }
  }, [showToast]);

  const handleLaunchVerifiedInstaller = useCallback(async (filePath, options = {}) => {
    const launchOpts = { mode: 'interactive', ...(options && typeof options === 'object' ? options : {}) };
    setUpdaterState((prev) => ({
      ...prev,
      downloading: true,
      error: '',
      downloadProgress: {
        phase: 'installing',
        percent: 100,
        message: 'Closing Suite & launching visible Setup wizard. The Suite will reopen with What\'s New once installation completes.'
      }
    }));
    try {
      const res = await window.electronAPI?.launchVerifiedInstaller?.(filePath, launchOpts);
      if (!res?.success) {
        const errMsg = res?.error || 'Installer failed pre-launch SHA-256 verification.';
        showToast?.({
          title: 'Installer Launch Blocked',
          message: errMsg,
          type: 'error',
          statusLabel: 'BLOCKED'
        });
        const status = await window.electronAPI?.getUpdaterStatus?.().catch(() => null);
        setUpdaterState((prev) => ({
          ...prev,
          ...(status || {}),
          downloading: false,
          downloadProgress: null,
          error: status?.error || errMsg
        }));
      } else {
        showToast?.({
          title: 'Launching Verified Setup Wizard',
          message: 'Closing SkullNeel\'s PC Suite for installation. It will reopen automatically with the changelog when Setup finishes.',
          type: 'success',
          statusLabel: 'INSTALLING'
        });
        addLog({
          title: 'Launched Verified Suite Installer',
          type: 'success',
          message: `Verified SHA-256 (${res.sha256?.slice(0, 16)}...) — closing app for clean setup handoff (${launchOpts.mode} mode).`
        });
      }
    } catch (e) {
      const errMsg = e?.message || 'Failed to launch verified installer.';
      showToast?.({
        title: 'Installer Launch Error',
        message: errMsg,
        type: 'error',
        statusLabel: 'ERROR'
      });
      setUpdaterState((prev) => ({
        ...prev,
        downloading: false,
        downloadProgress: null,
        error: errMsg
      }));
    }
  }, [showToast, addLog]);

  const handleOneClickUpdate = useCallback(async () => {
    if (isOneClickUpdating) return;
    setIsOneClickUpdating(true);
    setUpdaterState((prev) => ({ ...prev, downloading: true, error: '' }));
    try {
      const res = await window.electronAPI?.oneClickUpdate?.({ mode: 'silent' });
      if (!res?.success) {
        const errMsg = res?.error || 'Automated 1-click update could not complete.';
        const status = await window.electronAPI?.getUpdaterStatus?.();
        setUpdaterState((prev) => ({
          ...prev,
          ...(status || {}),
          downloading: false,
          error: errMsg
        }));
        showToast?.({
          title: '1-Click Update Notice',
          message: errMsg,
          type: 'warning',
          statusLabel: 'FALLBACK'
        });
        setIsUpdateModalOpen(true);
      } else {
        showToast?.({
          title: `Installing v${res.version}...`,
          message: 'Closing Suite to install the verified update (will open the Setup wizard automatically if silent mode is blocked) and reopen with What\'s New.',
          type: 'success',
          statusLabel: 'INSTALLING'
        });
        addLog({
          title: '1-Click Update Started',
          type: 'success',
          message: `Verified SHA-256 (${res.sha256?.slice(0, 16)}...) — installing v${res.version} and relaunching with changelog.`
        });
      }
    } catch (e) {
      setUpdaterState((prev) => ({ ...prev, downloading: false, error: e.message }));
      setIsUpdateModalOpen(true);
    } finally {
      setIsOneClickUpdating(false);
    }
  }, [isOneClickUpdating, showToast, addLog]);

  const handleDismissPostUpdate = useCallback(async () => {
    setPostUpdateChangelog(null);
    try {
      await window.electronAPI?.dismissPostUpdateChangelog?.();
    } catch {}
  }, []);

  const handleExecutePaletteCommand = useCallback(async (item) => {
    if (!item) return;
    if (item.kind === 'navigate') {
      navigateTo(item.tab, item.subTab ?? null, item.focusTargetId ?? null);
      return;
    }

    try {
      switch (item.actionId) {
        case 'flushRam': {
        const res = await window.electronAPI?.flushRamWorkingSet?.();
        const msg = res?.success
          ? `Trimmed ${res.freedFormatted || 'idle memory'} cleanly.`
          : (res?.error || 'Windows Memory Manager did not release additional pages.');
        showToast?.({ title: 'Flush RAM Working Set', message: msg, type: res?.success ? 'success' : 'warning' });
        addLog({ title: 'Command Palette: Flush RAM', type: res?.success ? 'success' : 'warning', message: msg });
        fetchStats();
        break;
      }
      case 'quickClean': {
        const res = await window.electronAPI?.quickCleanCache?.();
        const msg = res?.success
          ? `Swept ${res.freedFormatted || '0 B'} (${res.totalFiles || 0} item(s) removed).`
          : (res?.error || 'Quick clean completed with locked items skipped.');
        showToast?.({ title: 'Quick Clean Complete', message: msg, type: res?.success ? 'success' : 'warning' });
        addLog({ title: 'Command Palette: Quick Clean', type: res?.success ? 'success' : 'warning', message: msg });
        fetchStats();
        break;
      }
      case 'toggleGameHud':
        await handleToggleOverlay();
        break;
      case 'toggleNetHud':
        handleToggleNetOverlay();
        break;
      case 'toggleGamingUltra': {
        const cur = await window.electronAPI?.getGamingUltraModeStatus?.().catch(() => ({ active: false }));
        const target = !cur?.active;
        const res = await window.electronAPI?.setGamingUltraMode?.(target);
        const msg = res?.success
          ? (res.message || `Gaming Ultra Mode ${target ? 'Engaged' : 'Restored'}.`)
          : (res?.error || 'Administrator privileges required to toggle Gaming Ultra Mode.');
        showToast?.({
          title: `Gaming Ultra ${res?.success ? (target ? 'Engaged' : 'Standby') : 'Failed'}`,
          message: msg,
          type: res?.success ? 'success' : 'error',
          requiresAdmin: !res?.success && !isAdmin
        });
        addLog({ title: 'Command Palette: Gaming Ultra Mode', type: res?.success ? 'success' : 'error', message: msg });
        break;
      }
      case 'flushDns': {
        const res = await window.electronAPI?.flushDns?.();
        const msg = res?.success ? 'Windows DNS resolver cache flushed cleanly.' : (res?.error || 'DNS flush failed.');
        showToast?.({ title: 'Flush DNS Cache', message: msg, type: res?.success ? 'success' : 'error' });
        addLog({ title: 'Command Palette: Flush DNS', type: res?.success ? 'success' : 'error', message: msg });
        break;
      }
      case 'runDnsLeakTest': {
        const adapters = await window.electronAPI?.getAdapters?.().catch(() => []);
        const targetAdapter = Array.isArray(adapters) && adapters[0]?.Name ? adapters[0].Name : '';
        if (!targetAdapter) {
          navigateTo('network', 'dns');
          showToast?.({ title: 'DNS Leak Test', message: 'No active adapter detected — open DNS & DoH Shield to select one.', type: 'warning' });
          break;
        }
        showToast?.({ title: 'Running DNS Leak Test...', message: `Probing OS-stub DNS egress on "${targetAdapter}"...`, type: 'info' });
        const res = await window.electronAPI?.runDnsLeakTest?.(targetAdapter);
        if (res?.success) {
          patchTabCache('dns', { auditResult: res });
          showToast?.({
            title: `DNS Leak Audit: ${res.leakVerdict || 'Complete'}`,
            message: res.message || `${res.protocolName || 'Audit finished'}`,
            type: res.isLeakDetected ? 'warning' : 'success'
          });
          addLog({ title: `DNS Leak Test (${targetAdapter})`, type: res.isLeakDetected ? 'warning' : 'success', message: res.message || res.leakVerdict });
        } else {
          showToast?.({ title: 'DNS Leak Test Failed', message: res?.error || 'Unable to complete OS-stub leak audit.', type: 'error' });
        }
        break;
      }
      case 'openThemePicker':
        setIsThemePickerOpen(true);
        break;
      case 'exportDiagnostics': {
        const res = await window.electronAPI?.exportDiagnosticReport?.({ format: 'markdown', includePublicIp: false });
        if (res && !res.canceled) {
          const msg = res.success
            ? `Saved sanitized diagnostic report to ${res.filePath}`
            : (res.error || 'Failed to save diagnostic report.');
          showToast?.({ title: res.success ? 'Diagnostic Report Saved' : 'Export Failed', message: msg, type: res.success ? 'success' : 'error' });
          addLog({ title: 'Diagnostic Report Export', type: res.success ? 'success' : 'error', message: msg });
        }
        break;
      }
      case 'copyDiagnostics': {
        const res = await window.electronAPI?.buildDiagnosticReport?.({ format: 'markdown', includePublicIp: false, copyToClipboard: true });
        const msg = res?.success
          ? 'Privacy-sanitized diagnostic report copied to clipboard.'
          : (res?.error || 'Failed to build diagnostic report.');
        showToast?.({ title: res?.success ? 'Diagnostic Report Copied' : 'Copy Failed', message: msg, type: res?.success ? 'success' : 'error' });
        addLog({ title: 'Diagnostic Report Clipboard', type: res?.success ? 'success' : 'error', message: msg });
        break;
      }
      case 'checkUpdates':
        setIsUpdateModalOpen(true);
        await handleCheckUpdates();
        break;
      case 'revertAllChanges': {
        const plan = await window.electronAPI?.revertAllSuiteChanges?.({ dryRun: true }).catch(() => null);
        if (!plan || !Array.isArray(plan.plan) || plan.plan.length === 0) {
          showToast?.({
            title: 'Nothing to Roll Back',
            message: 'All tracked suite modifications have already been reverted or none are active.',
            type: 'info',
            statusLabel: 'CLEAN'
          });
        } else {
          navigateTo('security', 'checkpoints');
          setAutoPromptRevertAllSeq((seq) => seq + 1);
        }
        break;
      }
        default:
          break;
      }
    } catch (e) {
      const msg = e?.message || 'Command failed unexpectedly.';
      showToast?.({ title: item.title || 'Command Error', message: msg, type: 'error', statusLabel: 'ERROR' });
      addLog({ title: `Command Palette Error: ${item.title || item.actionId}`, type: 'error', message: msg });
    }
  }, [navigateTo, showToast, addLog, fetchStats, handleToggleOverlay, handleToggleNetOverlay, isAdmin, handleCheckUpdates]);

  return (
    <div className="relative flex flex-col h-screen w-screen chrono-bg text-slate-100 select-none overflow-hidden font-sans border border-white/[0.1]">
      <ThemeSignatureBackdrop />
      <ForgedIconDefs />
      {/* Top Header & Window Controls */}
      <Header
        appVersion={appVersion || (updaterState.currentVersion ? `v${String(updaterState.currentVersion).replace(/^v/i, '')}` : '')}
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
        onOpenCommandPalette={handleOpenCommandPalette}
        onOpenGuide={handleOpenGuide}
        onOpenHudStudio={handleOpenHudStudio}
        availableUpdate={updaterState.availableUpdate}
        onOpenUpdateModal={handleOpenUpdateModal}
        onCheckUpdates={handleCheckUpdates}
        onOneClickUpdate={handleOneClickUpdate}
        isCheckingUpdates={updaterState.checking}
        isOneClickUpdating={isOneClickUpdating}
        updateProgress={updaterState.downloadProgress}
      />

      {/* Browser Preview Mode Indicator Banner (Shown only on non-Electron web shim) */}
      {isWebPreviewMode && !isPreviewBannerDismissed && (
        <div
          role="status"
          aria-label="Browser preview mode notice"
          className="px-5 py-1.5 bg-cyan-950/75 border-b border-cyan-500/35 flex items-center justify-between gap-3 text-[11px] font-mono shrink-0 z-30"
        >
          <div className="flex items-center gap-2 min-w-0">
            <Monitor className="w-3.5 h-3.5 text-cyan-300 shrink-0" aria-hidden="true" />
            <span className="text-cyan-100 truncate">
              <strong className="text-cyan-300 uppercase">Browser Preview Mode</strong> — Interactive sample telemetry &amp; diagnostics. Live ETW, WMI/CIM, and system controls run in the Windows Desktop app.
            </span>
          </div>
          <button
            type="button"
            onClick={() => setIsPreviewBannerDismissed(true)}
            aria-label="Dismiss preview mode banner"
            className="p-1 rounded-lg text-cyan-300 hover:text-white hover:bg-white/10 transition cursor-pointer shrink-0"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* In-App Top Update Banner (Zero Spam, Click to View Changes) */}
      {updaterState.availableUpdate?.version && !isUpdateBannerDismissed && (
        <div className="px-5 py-2 bg-emerald-950/75 border-b border-emerald-500/40 flex items-center justify-between gap-3 text-xs shrink-0 z-30">
          <div className="flex items-center gap-2.5 min-w-0">
            <Download className="w-3.5 h-3.5 text-emerald-400 shrink-0" aria-hidden="true" />
            <span className="font-bold text-emerald-200 truncate">
              Update v{updaterState.availableUpdate.version} Available — Stable Release Ready
            </span>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setIsUpdateModalOpen(true)}
              className="px-3 py-1 rounded-full chrono-btn text-[10.5px] font-mono font-extrabold uppercase tracking-wider cursor-pointer"
            >
              View Changes
            </button>
            <button
              type="button"
              onClick={() => setIsUpdateBannerDismissed(true)}
              aria-label="Dismiss update banner"
              className="p-1 rounded-lg text-emerald-300 hover:text-white hover:bg-white/10 transition cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      )}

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
      <main className="flex-1 bg-transparent overflow-hidden flex flex-col relative z-10">
        <div ref={mainScrollRef} className="flex-1 overflow-y-auto px-5 md:px-7 lg:px-9 py-5 md:py-6 space-y-5">
          {/* Post-Update 100% Offline Changelog Card (First Launch After Any Upgrade) */}
          {postUpdateChangelog?.shouldShow && (
            <section
              aria-label={`Updated to v${postUpdateChangelog.currentVersion} release notes`}
              className="w-full max-w-[104rem] mx-auto chrono-plate rounded-2xl p-4 border-l-4 border-l-[#22f3c4] space-y-3"
            >
              <div className="flex items-start justify-between gap-3">
                <div className="space-y-0.5">
                  <div className="flex items-center gap-2 flex-wrap">
                    <Sparkles className="w-4 h-4 text-[#22f3c4]" aria-hidden="true" />
                    <h2 className="text-sm font-extrabold text-white tracking-wide">
                      Updated to v{postUpdateChangelog.currentVersion} — What Changed &amp; What Was Fixed
                    </h2>
                    {postUpdateChangelog.previousVersion && (
                      <span className="chrono-badge bg-cyan-500/15 text-cyan-300 border border-cyan-500/40">
                        FROM v{postUpdateChangelog.previousVersion}
                      </span>
                    )}
                  </div>
                  <p className="text-[11px] font-mono text-slate-400">
                    Offline changelog summary bundled with SkullNeel&apos;s PC Suite.
                  </p>
                </div>

                <button
                  type="button"
                  onClick={handleDismissPostUpdate}
                  className="px-3 py-1 rounded-xl chrono-btn-subtle text-[10.5px] font-mono font-bold text-slate-200 hover:text-white cursor-pointer shrink-0"
                >
                  DISMISS
                </button>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-2 gap-3 text-xs">
                {postUpdateChangelog.changes?.length > 0 && (
                  <div className="chrono-well rounded-xl p-3 space-y-1.5">
                    <div className="flex items-center gap-1.5 text-[10.5px] font-mono font-bold text-[#ff7029] uppercase">
                      <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>What Changed</span>
                    </div>
                    <ul className="space-y-1 pl-4 list-disc text-slate-200">
                      {postUpdateChangelog.changes.map((item, idx) => (
                        <li key={`post-chg-${idx}`} className="leading-snug">{item}</li>
                      ))}
                    </ul>
                  </div>
                )}

                {postUpdateChangelog.fixes?.length > 0 && (
                  <div className="chrono-well rounded-xl p-3 space-y-1.5">
                    <div className="flex items-center gap-1.5 text-[10.5px] font-mono font-bold text-emerald-400 uppercase">
                      <Wrench className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>What Was Fixed</span>
                    </div>
                    <ul className="space-y-1 pl-4 list-disc text-slate-200">
                      {postUpdateChangelog.fixes.map((item, idx) => (
                        <li key={`post-fix-${idx}`} className="leading-snug">{item}</li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>
            </section>
          )}

          <ErrorBoundary key={activeTab} tabName={activeTab}>
            <div key={activeTab} className="sn-tab-enter">
              <Suspense fallback={<TabLoadingSkeleton />}>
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
                    initialSubTab={subTabNav.target || 'visualizer'}
                    subTabKey={subTabNav.seq}
                  />
                )}
                {activeTab === 'smart' && (
                  <SmartHealthTab onLog={addLog} />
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
                {activeTab === 'browsers' && (
                  <BrowsersTab
                    onLog={addLog}
                    initialSubTab={subTabNav.target || 'optimizer'}
                    subTabKey={subTabNav.seq}
                  />
                )}
                {activeTab === 'gaming' && (
                  <GamingHubTab
                    onLog={addLog}
                    isAdmin={isAdmin}
                    initialSubTab={subTabNav.target || 'ultra'}
                    subTabKey={subTabNav.seq}
                    traySettings={traySettings}
                    onUpdateTraySetting={handleUpdateTraySetting}
                    isOverlayEnabled={isOverlayEnabled}
                    onToggleOverlay={handleToggleOverlay}
                    isNetOverlayEnabled={isNetOverlayEnabled}
                    onToggleNetOverlay={handleToggleNetOverlay}
                  />
                )}
                {activeTab === 'appstore' && (
                  <AppStoreTab
                    onLog={addLog}
                    isAdmin={isAdmin}
                    initialSubTab={subTabNav.target || 'browse'}
                    subTabKey={subTabNav.seq}
                  />
                )}
                {activeTab === 'apps' && (
                  <AdvancedToolsTab
                    key="apps"
                    sectionMode="apps"
                    onLog={addLog}
                    isAdmin={isAdmin}
                    initialSubTab={subTabNav.target || 'extensions'}
                    subTabKey={subTabNav.seq}
                  />
                )}
                {activeTab === 'network' && (
                  <NetworkTroubleshootTab
                    onLog={addLog}
                    isAdmin={isAdmin}
                    onRestartAdmin={handleRestartAdmin}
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
                    initialSubTab={subTabNav.target || 'checkpoints'}
                    subTabKey={subTabNav.seq}
                    autoPromptRevertAllSeq={autoPromptRevertAllSeq}
                    focusTargetId={searchFocus.targetId}
                    focusSeq={searchFocus.seq}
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
                    initialSubTab={subTabNav.target || 'cockpit'}
                    subTabKey={subTabNav.seq}
                  />
                )}
              </Suspense>
            </div>
          </ErrorBoundary>
        </div>

        {/* Collapsible Execution Console (isolated from AppShell re-renders) */}
        <ConnectedLogDrawer
          isOpen={isLogOpen}
          onClose={handleCloseLogs}
          logStore={logStore}
        />
      </main>
    </div>

      {/* Global Action Progress & Confirmation Popup Modal */}
      <ActionExecutionModal />
      <CommandPaletteModal
        isOpen={isCommandPaletteOpen}
        onClose={handleCloseCommandPalette}
        onExecuteCommand={handleExecutePaletteCommand}
        availableUpdate={updaterState.availableUpdate}
      />
      <UpdateModal
        isOpen={isUpdateModalOpen}
        onClose={handleCloseUpdateModal}
        currentVersion={updaterState.currentVersion}
        updateState={updaterState}
        autoCheckUpdatesWeekly={traySettings.autoCheckUpdatesWeekly !== false}
        onToggleWeeklyCheck={handleToggleWeeklyCheck}
        onCheckUpdates={handleCheckUpdates}
        onDownloadUpdate={handleDownloadUpdate}
        onLaunchVerifiedInstaller={handleLaunchVerifiedInstaller}
      />
      {isThemePickerOpen && (
        <Suspense fallback={null}>
          <ThemePickerModal isOpen={isThemePickerOpen} onClose={handleCloseThemePicker} />
        </Suspense>
      )}
      {isGuideOpen && (
        <Suspense fallback={null}>
          <AppGuideModal
            isOpen={isGuideOpen}
            onClose={handleCloseGuide}
            onNavigate={navigateTo}
          />
        </Suspense>
      )}
    </div>
  );
}
