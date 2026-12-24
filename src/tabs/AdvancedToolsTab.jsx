import React, { useState, useEffect, useRef, lazy, Suspense } from 'react';
import Icon3D from '../components/Icon3D';
import SubTabBar from '../components/SubTabBar';
import { useActionModal } from '../context/ActionModalContext';
import { useSafetyAndRig } from '../hooks/useSafetyAndRig';
import { getTabCache, patchTabCache } from '../utils/tabDataCache';
import { useStorageTools } from '../hooks/useStorageTools';
import { useSchedulerTool } from '../hooks/useSchedulerTool';
import WifiKeysPanel from '../components/tools/WifiKeysPanel';
import OrphanShortcutsPanel from '../components/tools/OrphanShortcutsPanel';
import LargeFilesPanel from '../components/tools/LargeFilesPanel';
import DuplicateHunterPanel from '../components/tools/DuplicateHunterPanel';
import MaintenanceSchedulerPanel from '../components/tools/MaintenanceSchedulerPanel';
import DiskVisualizerPanel from '../components/tools/DiskVisualizerPanel';
import BrowserExtensionsPanel from '../components/tools/BrowserExtensionsPanel';
import GameCapturesPanel from '../components/tools/GameCapturesPanel';

const DevCacheAndInstallersPanel = lazy(() => import('../components/tools/DevCacheAndInstallersPanel'));
const StartupTimelineCard = lazy(() => import('../components/tools/StartupTimelineCard'));

const SECTION_DEFAULT_SUBTAB = {
  storage: 'visualizer',
  apps: 'extensions',
  wifi: 'wifi',
  all: 'wifi'
};

export default function AdvancedToolsTab({
  onLog,
  isAdmin,
  sectionMode = 'all',
  initialSubTab = null,
  subTabKey = 0,
  embedded = false
}) {
  const { runActionModal, showToast } = useActionModal();
  const { resolveSafety } = useSafetyAndRig();
  const resolveValidSubTab = (candidate) => {
    const allowedByMode = {
      storage: ['visualizer', 'captures', 'largefiles', 'duplicates', 'shortcuts'],
      apps: ['extensions', 'scheduler'],
      wifi: ['wifi'],
      all: ['wifi', 'extensions', 'visualizer', 'captures', 'shortcuts', 'largefiles', 'duplicates', 'scheduler']
    };
    const allowed = allowedByMode[sectionMode] || allowedByMode.all;
    if (candidate && allowed.includes(candidate)) return candidate;
    return SECTION_DEFAULT_SUBTAB[sectionMode] || 'wifi';
  };
  const [activeSubTab, setActiveSubTab] = useState(() => resolveValidSubTab(initialSubTab));

  useEffect(() => {
    setActiveSubTab(resolveValidSubTab(initialSubTab));
  }, [sectionMode, initialSubTab, subTabKey]);

  // Wi-Fi state (keys are never fetched in bulk; only on explicit user click per SSID)
  const [wifiData, setWifiData] = useState(() => getTabCache('tools:wifi')?.wifiData || { currentSsid: '', signalQuality: '', savedNetworks: [] });
  const [revealedKeys, setRevealedKeys] = useState({});
  const [visibleKeys, setVisibleKeys] = useState({});
  const [revealingSsid, setRevealingSsid] = useState(null);
  const [wifiKeyErrors, setWifiKeyErrors] = useState({});
  const [copyStatus, setCopyStatus] = useState(null);
  const copyTimerRef = useRef(null);
  const lastCopyAnnouncementRef = useRef('');
  const [isWifiLoading, setIsWifiLoading] = useState(false);

  useEffect(() => () => {
    if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
  }, []);

  const storage = useStorageTools({ sectionMode, onLog, isAdmin, runActionModal, showToast });
  const scheduler = useSchedulerTool({ onLog, isAdmin, showToast });

  useEffect(() => {
    if (sectionMode === 'all' || sectionMode === 'wifi') loadWifi(false);
    if (sectionMode === 'all' || sectionMode === 'apps') {
      scheduler.loadScheduler();
    }
  }, [sectionMode]);

  useEffect(() => {
    if (sectionMode === 'wifi' || sectionMode === 'all') {
      if (wifiData.currentSsid || wifiData.savedNetworks?.length) {
        patchTabCache('tools:wifi', { wifiData });
      }
    }
  }, [sectionMode, wifiData]);

  useEffect(() => {
    if (sectionMode === 'apps' || sectionMode === 'all') {
      patchTabCache('tools:apps', {
        taskStatus: scheduler.taskStatus,
        scheduleFreq: scheduler.scheduleFreq,
        scheduleTime: scheduler.scheduleTime
      });
    }
  }, [sectionMode, scheduler.taskStatus, scheduler.scheduleFreq, scheduler.scheduleTime]);

  // 1. Wi-Fi Loader (metadata only; plaintext keys require explicit per-SSID click)
  const loadWifi = async (force = true) => {
    const cached = getTabCache('tools:wifi')?.wifiData;
    if (force || !cached?.savedNetworks?.length) setIsWifiLoading(true);
    try {
      const data = await window.electronAPI?.getWifiProfilesAndKey?.(Boolean(force));
      if (data) {
        setWifiData(data);
        if (force) {
          setRevealedKeys({});
          setVisibleKeys({});
          setWifiKeyErrors({});
        }
      }
    } catch (e) {
      console.error(e);
    } finally {
      setIsWifiLoading(false);
    }
  };

  const revealSingleWifiKey = async (ssid) => {
    if (Object.prototype.hasOwnProperty.call(revealedKeys, ssid)) {
      return revealedKeys[ssid];
    }
    setRevealingSsid(ssid);
    setWifiKeyErrors(prev => {
      const next = { ...prev };
      delete next[ssid];
      return next;
    });
    try {
      const res = await window.electronAPI?.revealWifiKey?.(ssid);
      if (res && res.success) {
        setRevealedKeys(prev => ({ ...prev, [ssid]: res.password || 'None / Open' }));
        return res.password || 'None / Open';
      }
      const errMsg = res?.error || 'Unable to reveal Wi-Fi key.';
      setWifiKeyErrors(prev => ({ ...prev, [ssid]: errMsg }));
      return null;
    } catch (e) {
      setWifiKeyErrors(prev => ({ ...prev, [ssid]: e?.message || 'Unable to reveal Wi-Fi key.' }));
      return null;
    } finally {
      setRevealingSsid(null);
    }
  };

  const toggleRevealKey = async (ssid) => {
    if (Object.prototype.hasOwnProperty.call(revealedKeys, ssid)) {
      setVisibleKeys(prev => ({ ...prev, [ssid]: !prev[ssid] }));
      return;
    }
    const pwd = await revealSingleWifiKey(ssid);
    if (pwd !== null) {
      setVisibleKeys(prev => ({ ...prev, [ssid]: true }));
    }
  };

  const getToggleKeyLabel = (isVisible) => (isVisible ? 'Hide Key' : 'Reveal Key');

  const legacyCopyText = (text) => {
    const previousFocus = document.activeElement;
    const field = Object.assign(document.createElement('textarea'), { value: text });
    field.setAttribute('readonly', '');
    field.style.cssText = 'position:fixed;inset-block-start:0;opacity:0';
    document.body.append(field);
    field.select();
    try {
      return document.execCommand('copy');
    } finally {
      field.remove();
      previousFocus?.focus?.({ preventScroll: true });
    }
  };

  const announceCopyFeedback = (ssid, ok) => {
    if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
    let label = ok ? 'Copied' : 'Copy failed';
    if (label === lastCopyAnnouncementRef.current) {
      label += '\u00A0';
    }
    lastCopyAnnouncementRef.current = label;
    setCopyStatus({ ssid, ok, label });
    copyTimerRef.current = setTimeout(() => {
      setCopyStatus(null);
    }, 2000);
  };

  const copyPassword = async (ssid) => {
    const pwd = Object.prototype.hasOwnProperty.call(revealedKeys, ssid)
      ? revealedKeys[ssid]
      : await revealSingleWifiKey(ssid);
    if (pwd == null) {
      announceCopyFeedback(ssid, false);
      return;
    }
    try {
      await navigator.clipboard.writeText(pwd);
      announceCopyFeedback(ssid, true);
    } catch {
      const ok = legacyCopyText(pwd);
      announceCopyFeedback(ssid, ok);
    }
  };

  const allUtilityTabs = [
    { id: 'wifi', label: 'Wi-Fi Keys', icon: 'wifi', badge: `${wifiData.savedNetworks.length} SAVED` },
    { id: 'extensions', label: 'Browser Extensions', icon: 'extensions', badge: 'AUDIT' },
    { id: 'visualizer', label: 'Space Visualizer', icon: 'storage', badge: 'SUNBURST' },
    { id: 'captures', label: 'Game Captures', icon: 'gaming', badge: 'CLIPS' },
    { id: 'largefiles', label: 'Large Files', icon: 'largefiles', badge: storage.largeFiles.length > 0 ? `${storage.largeFiles.length}` : '>500MB' },
    { id: 'duplicates', label: 'Duplicate Hunter', icon: 'duplicates', badge: storage.duplicateGroups.length > 0 ? `${storage.duplicateGroups.length} SETS` : 'SHA-256' },
    { id: 'shortcuts', label: 'Orphans & Links', icon: 'shortcuts', badge: (storage.brokenShortcuts.length + storage.emptyDirs.length) > 0 ? `${storage.brokenShortcuts.length + storage.emptyDirs.length}` : 'READY' },
    { id: 'scheduler', label: 'Maintenance Scheduler', icon: 'scheduler', badge: scheduler.taskStatus.exists ? 'ACTIVE' : 'STANDBY' }
  ];

  const modeTabs =
    sectionMode === 'storage'
      ? allUtilityTabs.filter(t => ['visualizer', 'captures', 'largefiles', 'duplicates', 'shortcuts'].includes(t.id))
      : sectionMode === 'apps'
      ? allUtilityTabs.filter(t => ['extensions', 'scheduler'].includes(t.id))
      : sectionMode === 'wifi'
      ? allUtilityTabs.filter(t => t.id === 'wifi')
      : allUtilityTabs;

  const sectionMeta =
    sectionMode === 'storage'
      ? {
          icon: 'storage',
          title: 'Storage Analyzer & File Tools',
          badge: '5 DISK TOOLS',
          desc: 'Interactive sunburst space visualizer, Xbox/ShadowPlay/OBS game clips manager, >500 MB large file scanner, SHA-256 duplicate hunter, and dead shortcut sweeper.'
        }
      : sectionMode === 'apps'
      ? {
          icon: 'apps',
          title: 'Apps & Automated Maintenance',
          badge: '2 UTILITIES',
          desc: 'Browser extension permission security audit and Windows Task Scheduler automation.'
        }
      : {
          icon: 'apps',
          title: 'Advanced System & Hardware Tools',
          badge: '8 UTILITIES',
          desc: 'Saved Wi-Fi key viewer, extension inspector, sunburst visualizer, game captures manager, large file eraser, SHA-256 duplicate hunter, and scheduler.'
        };

  return (
    <div className="w-full max-w-[104rem] mx-auto space-y-5 lg:space-y-6 font-sans">
      {!embedded && (
        <>
          <div className="flex items-center justify-between border-b border-white/[0.08] pb-4">
            <div className="flex items-center space-x-3">
              <Icon3D name={sectionMeta.icon} size={36} active />
              <div>
                <div className="flex items-center space-x-2">
                  <h2 className="text-base font-extrabold text-white tracking-wider uppercase font-sans">
                    {sectionMeta.title}
                  </h2>
                  <span className="chrono-badge bg-[#ff5500]/15 text-[#ff661a] border border-[#ff5500]/40 font-mono rounded-full">
                    {sectionMeta.badge}
                  </span>
                </div>
                <p className="text-xs text-slate-400 mt-0.5">
                  {sectionMeta.desc}
                </p>
              </div>
            </div>
          </div>

          {modeTabs.length > 1 && (
            <SubTabBar
              tabs={modeTabs}
              activeId={activeSubTab}
              onChange={setActiveSubTab}
              ariaLabel={sectionMeta.title}
            />
          )}
        </>
      )}

      {activeSubTab === 'wifi' && (
        <WifiKeysPanel
          wifiData={wifiData}
          revealedKeys={revealedKeys}
          visibleKeys={visibleKeys}
          revealingSsid={revealingSsid}
          wifiKeyErrors={wifiKeyErrors}
          copyStatus={copyStatus}
          isWifiLoading={isWifiLoading}
          safety={resolveSafety('network_wifi_keys')}
          onLog={onLog}
          showToast={showToast}
          onRefresh={() => loadWifi(true)}
          onToggleRevealKey={toggleRevealKey}
          onCopyPassword={copyPassword}
          getToggleKeyLabel={getToggleKeyLabel}
        />
      )}

      {activeSubTab === 'shortcuts' && (
        <OrphanShortcutsPanel
          emptyDirs={storage.emptyDirs}
          brokenShortcuts={storage.brokenShortcuts}
          shortcutScanInfo={storage.shortcutScanInfo}
          isScanningShortcuts={storage.isScanningShortcuts}
          isCleaningShortcuts={storage.isCleaningShortcuts}
          safety={resolveSafety('orphan_shortcuts')}
          onLog={onLog}
          showToast={showToast}
          onScanShortcuts={storage.handleScanShortcuts}
          onCleanShortcuts={storage.handleCleanShortcuts}
          onDeleteSingleOrphan={storage.handleDeleteSingleOrphan}
        />
      )}

      {activeSubTab === 'extensions' && (
        <BrowserExtensionsPanel onLog={onLog} />
      )}

      {activeSubTab === 'visualizer' && (
        <DiskVisualizerPanel onLog={onLog} />
      )}

      {activeSubTab === 'captures' && (
        <div className="space-y-4">
          <GameCapturesPanel onLog={onLog} />
          <Suspense fallback={null}>
            <DevCacheAndInstallersPanel onLog={onLog} />
          </Suspense>
        </div>
      )}

      {activeSubTab === 'largefiles' && (
        <LargeFilesPanel
          largeFiles={storage.largeFiles}
          largeRootPath={storage.largeRootPath}
          setLargeRootPath={storage.setLargeRootPath}
          largeMaxDepth={storage.largeMaxDepth}
          setLargeMaxDepth={storage.setLargeMaxDepth}
          deleteMode={storage.deleteMode}
          setDeleteMode={storage.setDeleteMode}
          isScanningFiles={storage.isScanningFiles}
          scanProgress={storage.scanProgress}
          confirmDeletePath={storage.confirmDeletePath}
          setConfirmDeletePath={storage.setConfirmDeletePath}
          deletingPath={storage.deletingPath}
          safety={resolveSafety('large_files')}
          onLog={onLog}
          showToast={showToast}
          onScanLargeFiles={storage.handleScanLargeFiles}
          onAbortScan={storage.handleAbortStorageScan}
          onPermanentDeleteFile={storage.handleDeleteFile}
        />
      )}

      {activeSubTab === 'duplicates' && (
        <DuplicateHunterPanel
          dupFolder={storage.dupFolder}
          setDupFolder={storage.setDupFolder}
          dupMaxDepth={storage.dupMaxDepth}
          setDupMaxDepth={storage.setDupMaxDepth}
          deleteMode={storage.deleteMode}
          setDeleteMode={storage.setDeleteMode}
          duplicateGroups={storage.duplicateGroups}
          isScanningDups={storage.isScanningDups}
          scanProgress={storage.scanProgress}
          confirmDeletePath={storage.confirmDeletePath}
          setConfirmDeletePath={storage.setConfirmDeletePath}
          deletingPath={storage.deletingPath}
          safety={resolveSafety('duplicate_hunter')}
          onLog={onLog}
          showToast={showToast}
          onScanDuplicates={storage.handleScanDuplicates}
          onAbortScan={storage.handleAbortStorageScan}
          onPermanentDeleteFile={storage.handleDeleteFile}
        />
      )}

      {activeSubTab === 'scheduler' && (
        <MaintenanceSchedulerPanel
          taskStatus={scheduler.taskStatus}
          scheduleFreq={scheduler.scheduleFreq}
          setScheduleFreq={scheduler.setScheduleFreq}
          scheduleTime={scheduler.scheduleTime}
          setScheduleTime={scheduler.setScheduleTime}
          isUpdatingTask={scheduler.isUpdatingTask}
          isRunningTaskNow={scheduler.isRunningTaskNow}
          safety={resolveSafety('maintenance_scheduler')}
          onLog={onLog}
          showToast={showToast}
          onRunTaskNow={scheduler.handleRunTaskNow}
          onRemoveTask={scheduler.handleRemoveTask}
          onCreateTask={scheduler.handleCreateTask}
        />
      )}

      {sectionMode === 'apps' && (
        <div className="mt-4">
          <Suspense fallback={null}>
            <StartupTimelineCard />
          </Suspense>
        </div>
      )}
    </div>
  );
}
