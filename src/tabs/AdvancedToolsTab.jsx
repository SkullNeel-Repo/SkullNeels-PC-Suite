import React, { useState, useEffect, useRef } from 'react';
import RevoUninstallerModal from '../components/RevoUninstallerModal';
import Icon3D from '../components/Icon3D';
import SubTabBar from '../components/SubTabBar';
import { useActionModal } from '../context/ActionModalContext';
import { useSafetyAndRig, classifyWingetFallback } from '../hooks/useSafetyAndRig';
import { getTabCache, patchTabCache } from '../utils/tabDataCache';
import { useStorageTools } from '../hooks/useStorageTools';
import { useSchedulerTool } from '../hooks/useSchedulerTool';
import WifiKeysPanel from '../components/tools/WifiKeysPanel';
import AppUninstallerPanel from '../components/tools/AppUninstallerPanel';
import WingetUpdatesPanel from '../components/tools/WingetUpdatesPanel';
import OrphanShortcutsPanel from '../components/tools/OrphanShortcutsPanel';
import LargeFilesPanel from '../components/tools/LargeFilesPanel';
import DuplicateHunterPanel from '../components/tools/DuplicateHunterPanel';
import MaintenanceSchedulerPanel from '../components/tools/MaintenanceSchedulerPanel';
import DiskVisualizerPanel from '../components/tools/DiskVisualizerPanel';
import BrowserExtensionsPanel from '../components/tools/BrowserExtensionsPanel';
import GameCapturesPanel from '../components/tools/GameCapturesPanel';

const SECTION_DEFAULT_SUBTAB = {
  storage: 'visualizer',
  apps: 'uninstaller',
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
  const { rigProfile, resolveSafety } = useSafetyAndRig();
  const resolveValidSubTab = (candidate) => {
    const allowedByMode = {
      storage: ['visualizer', 'captures', 'largefiles', 'duplicates', 'shortcuts'],
      apps: ['uninstaller', 'updates', 'extensions', 'scheduler'],
      wifi: ['wifi'],
      all: ['wifi', 'uninstaller', 'updates', 'extensions', 'visualizer', 'captures', 'shortcuts', 'largefiles', 'duplicates', 'scheduler']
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

  // Uninstaller state
  const [apps, setApps] = useState(() => getTabCache('tools:apps')?.apps || []);
  const [appIcons, setAppIcons] = useState(() => getTabCache('tools:apps')?.appIcons || {});
  const appIconsRef = useRef(appIcons);
  appIconsRef.current = appIcons;
  const [appSearch, setAppSearch] = useState('');
  const [isAppsLoading, setIsAppsLoading] = useState(false);
  const [selectedUninstallApp, setSelectedUninstallApp] = useState(null);

  const getAppKey = (app) => app?.registryPath || app?.packageFullName || `${app?.name || ''}|${app?.version || ''}|${app?.scope || ''}`;

  const getAppMonogram = (name = '') => {
    const words = name.replace(/[^a-zA-Z0-9\s]/g, ' ').trim().split(/\s+/).filter(Boolean);
    if (words.length >= 2) return (words[0][0] + words[1][0]).toUpperCase();
    return name.slice(0, 2).toUpperCase() || 'AP';
  };

  // Winget App Updates state
  const [wingetStatus, setWingetStatus] = useState(() => getTabCache('tools:winget')?.wingetStatus || { available: null, version: '', error: null });
  const [outdatedApps, setOutdatedApps] = useState(() => getTabCache('tools:winget')?.outdatedApps || []);
  const [wingetScanMeta, setWingetScanMeta] = useState(() => getTabCache('tools:winget')?.wingetScanMeta || { lowDiskSpace: false, freeDiskGB: null });
  const [selectedWingetIds, setSelectedWingetIds] = useState(() => new Set(getTabCache('tools:winget')?.selectedWingetIds || []));
  const [wingetCategoryFilter, setWingetCategoryFilter] = useState('all');
  const [wingetHasScanned, setWingetHasScanned] = useState(() => getTabCache('tools:winget')?.wingetHasScanned || false);
  const [wingetSearch, setWingetSearch] = useState('');
  const [isScanningWinget, setIsScanningWinget] = useState(false);
  const [wingetError, setWingetError] = useState(null);
  const [wingetFailedMap, setWingetFailedMap] = useState({});
  const [updatingWingetId, setUpdatingWingetId] = useState(null);
  const [wingetProgress, setWingetProgress] = useState(null);
  const [loadingChangelogId, setLoadingChangelogId] = useState(null);

  const storage = useStorageTools({ sectionMode, onLog, isAdmin, runActionModal, showToast });
  const scheduler = useSchedulerTool({ onLog, isAdmin, showToast });

  useEffect(() => {
    const unsub = window.electronAPI?.onWingetProgress?.((prog) => {
      if (prog && typeof prog === 'object') {
        setWingetProgress(prog);
      }
    });
    return () => {
      if (typeof unsub === 'function') unsub();
    };
  }, []);

  useEffect(() => {
    if (sectionMode === 'all' || sectionMode === 'wifi') loadWifi(false);
    if (sectionMode === 'all' || sectionMode === 'apps') {
      loadApps(false);
      scheduler.loadScheduler();
      if (wingetStatus.available === null) {
        window.electronAPI?.checkWingetAvailable?.().then((status) => {
          if (status && typeof status === 'object') {
            setWingetStatus(status);
          }
        }).catch(() => {});
      }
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
        apps,
        appIcons,
        taskStatus: scheduler.taskStatus,
        scheduleFreq: scheduler.scheduleFreq,
        scheduleTime: scheduler.scheduleTime
      });
      patchTabCache('tools:winget', {
        wingetStatus,
        outdatedApps,
        wingetScanMeta,
        selectedWingetIds: Array.from(selectedWingetIds),
        wingetHasScanned
      });
    }
  }, [sectionMode, apps, appIcons, scheduler.taskStatus, scheduler.scheduleFreq, scheduler.scheduleTime, wingetStatus, outdatedApps, wingetScanMeta, selectedWingetIds, wingetHasScanned]);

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

  // 2. Apps Loader + Lazy Progressive Icon Resolution
  const loadApps = async (force = false) => {
    const cachedApps = getTabCache('tools:apps')?.apps;
    if (force || !cachedApps?.length) setIsAppsLoading(true);
    let normalizedList = [];
    try {
      const list = await window.electronAPI?.getInstalledApplications?.(Boolean(force));
      normalizedList = Array.isArray(list) ? list.filter(Boolean) : [];
      setApps(normalizedList);
    } catch (e) {
      console.error(e);
    } finally {
      setIsAppsLoading(false);
    }

    if (normalizedList.length > 0 && window.electronAPI?.getApplicationIcons) {
      try {
        const knownIcons = appIconsRef.current || {};
        const missing = force
          ? normalizedList
          : normalizedList.filter(a => !knownIcons[getAppKey(a)]);
        const chunkSize = 24;
        for (let i = 0; i < missing.length; i += chunkSize) {
          const chunk = missing.slice(i, i + chunkSize).map(a => ({
            name: a.name,
            version: a.version,
            scope: a.scope,
            registryPath: a.registryPath,
            packageFullName: a.packageFullName,
            sourceType: a.sourceType,
            displayIcon: a.displayIcon,
            installLocation: a.installLocation,
            inferredInstallDir: a.inferredInstallDir,
            uninstallString: a.uninstallString
          }));
          const iconsMap = await window.electronAPI.getApplicationIcons(chunk);
          if (iconsMap && Object.keys(iconsMap).length > 0) {
            setAppIcons(prev => ({ ...prev, ...iconsMap }));
          }
        }
      } catch (e) {
        console.error(e);
      }
    }
  };

  // 2b. Winget Outdated-App Scanner & Updater
  const isWingetSafeAutoTick = (pkg) => {
    if (!pkg || typeof pkg !== 'object') return false;
    const cat = classifyWingetFallback(pkg);
    if (pkg.holdOff || pkg.protected || pkg.pinned || pkg.isRunning) return false;
    if (cat === 'drivers_hardware' || cat === 'games_launchers') return false;
    return pkg.defaultSelected === true;
  };

  const isWingetSafeStableCandidate = (pkg) => {
    if (!pkg || typeof pkg !== 'object') return false;
    const cat = classifyWingetFallback(pkg);
    if (pkg.holdOff || pkg.protected || pkg.pinned || pkg.isRunning) return false;
    return cat === 'third_party' || cat === 'system_runtime' || pkg.tier === 'safe_recommended';
  };

  const handleScanWinget = async () => {
    if (isScanningWinget) return;
    setIsScanningWinget(true);
    setWingetError(null);
    setWingetFailedMap({});
    onLog?.({
      title: 'Scanning Outdated Applications (Winget)',
      type: 'info',
      message: 'Querying Windows Package Manager (winget.exe) for stable package updates...'
    });
    try {
      const avail = await window.electronAPI?.checkWingetAvailable?.();
      if (avail && typeof avail === 'object') {
        setWingetStatus(avail);
        if (!avail.available) {
          setWingetError(avail.error || 'Windows Package Manager (winget.exe) is not installed.');
          setOutdatedApps([]);
          setSelectedWingetIds(new Set());
          setWingetHasScanned(true);
          return;
        }
      }
      const res = await window.electronAPI?.scanOutdatedApps?.();
      if (res?.success) {
        const list = Array.isArray(res.apps) ? res.apps : [];
        const initialSelected = new Set(list.filter(isWingetSafeAutoTick).map(p => p.id));
        const hasLowDisk = Boolean(res.lowDiskSpace || list.some(p => p?.lowDiskSpace));
        setOutdatedApps(list);
        setSelectedWingetIds(initialSelected);
        setWingetScanMeta({
          lowDiskSpace: hasLowDisk,
          freeDiskGB: res.freeDiskGB ?? null
        });
        setWingetHasScanned(true);
        onLog?.({
          title: 'Winget Update Scan Completed',
          type: 'success',
          message: `Found ${list.length} outdated stable package(s) (${initialSelected.size} safe pre-selected).`
        });
      } else {
        const errMsg = res?.error || 'Could not scan Winget updates.';
        setWingetError(errMsg);
        onLog?.({ title: 'Winget Scan Failed', type: 'error', message: errMsg });
      }
    } catch (e) {
      const errMsg = e?.message || 'Winget scan failed.';
      setWingetError(errMsg);
      onLog?.({ title: 'Winget Scan Error', type: 'error', message: errMsg });
    } finally {
      setIsScanningWinget(false);
    }
  };

  const handleToggleWingetSelect = (pkg) => {
    if (!pkg || pkg.protected || pkg.holdOff) return;
    setSelectedWingetIds(prev => {
      const next = new Set(prev);
      if (next.has(pkg.id)) next.delete(pkg.id);
      else next.add(pkg.id);
      return next;
    });
  };

  const handleSelectSafeStableWinget = () => {
    setSelectedWingetIds(new Set(outdatedApps.filter(isWingetSafeStableCandidate).map(p => p.id)));
  };

  const handleClearWingetSelection = () => {
    setSelectedWingetIds(new Set());
  };

  const handleOpenPackageReleaseNotes = async (pkg) => {
    if (!pkg?.id || loadingChangelogId) return;
    setLoadingChangelogId(pkg.id);
    try {
      const res = await window.electronAPI?.getPackageReleaseNotesUrl?.(pkg.id);
      const url = res?.releaseNotesUrl || res?.packageUrl || res?.url || '';
      if (!res?.success || !url) {
        showToast?.({
          title: 'Changelog URL Unavailable',
          statusLabel: 'NOT PUBLISHED',
          type: 'info',
          message: res?.error || `Winget metadata for "${pkg.name}" did not include a vendor release notes or homepage URL.`
        });
        return;
      }
      const openRes = await window.electronAPI?.openExternalUrl?.(url);
      if (openRes && openRes.success === false) {
        showToast?.({
          title: 'Could Not Open Browser',
          statusLabel: 'BLOCKED',
          type: 'warning',
          message: openRes.error || 'Failed to launch external vendor URL.'
        });
      } else {
        onLog?.({
          title: `Opened Vendor Changelog: ${pkg.name}`,
          type: 'info',
          message: url
        });
      }
    } catch (e) {
      showToast?.({
        title: 'Changelog Lookup Error',
        statusLabel: 'ERROR',
        type: 'error',
        message: e?.message || 'Could not resolve package release notes URL.'
      });
    } finally {
      setLoadingChangelogId(null);
    }
  };

  const handleUpdateWingetPackage = async (pkg, interactive = false, extraOptions = {}) => {
    if (!pkg || updatingWingetId) return;
    if (pkg.protected) {
      showToast?.({
        title: 'Protected Package Refused',
        statusLabel: 'PROTECTED',
        type: 'warning',
        message: `"${pkg.name}" (${pkg.id}) is protected by anti-cheat/launcher safety policy.`
      });
      return;
    }
    if (pkg.holdOff && !extraOptions?.confirmHoldOff) {
      showToast?.({
        title: 'Hold-Off Advisory Active',
        statusLabel: 'HOLD OFF',
        type: 'warning',
        message: `"${pkg.name}" (${pkg.id}) has known issues reported on v${pkg.available}. Review the advisory & changelog first.`
      });
      return;
    }
    setUpdatingWingetId(pkg.id);
    setWingetProgress({ id: pkg.id, stage: 'starting', percent: 0, line: `Starting update for ${pkg.name}...` });
    onLog?.({
      title: `Updating Package: ${pkg.name}`,
      type: 'info',
      message: `Running winget ${interactive ? 'interactive' : 'silent'} upgrade for ${pkg.id} (${pkg.version} -> ${pkg.available})...`
    });
    try {
      const res = await window.electronAPI?.updateWingetPackage?.(pkg.id, {
        interactive,
        name: pkg.name,
        version: pkg.version || '',
        available: pkg.available || '',
        source: pkg.source || 'winget',
        confirmHoldOff: Boolean(extraOptions?.confirmHoldOff)
      });
      if (res?.success) {
        setWingetFailedMap(prev => {
          const next = { ...prev };
          delete next[pkg.id];
          return next;
        });
        setOutdatedApps(prev => prev.filter(a => a.id !== pkg.id));
        setSelectedWingetIds(prev => {
          const next = new Set(prev);
          next.delete(pkg.id);
          return next;
        });
        const msg = res.rebootRequired
          ? `"${pkg.name}" (${pkg.id}) updated — Windows reboot required to finish.`
          : `Updated "${pkg.name}" (${pkg.id}) to v${pkg.available}.`;
        showToast?.({ title: res.rebootRequired ? 'Reboot Required' : 'Package Updated', statusLabel: res.rebootRequired ? 'REBOOT' : 'UPDATED', type: res.rebootRequired ? 'warning' : 'success', message: msg });
        onLog?.({ title: `Updated: ${pkg.name}`, type: 'success', message: msg });
      } else if (res?.aborted) {
        showToast?.({ title: 'Update Aborted', statusLabel: 'ABORTED', type: 'info', message: `Aborted update for "${pkg.name}".` });
        onLog?.({ title: `Update Aborted: ${pkg.name}`, type: 'info', message: res.error || 'Aborted by user.' });
      } else {
        const errMsg = res?.error || `Failed to update "${pkg.name}".`;
        setWingetFailedMap(prev => ({ ...prev, [pkg.id]: errMsg }));
        showToast?.({
          title: 'Package Update Failed',
          statusLabel: 'FAILED',
          type: 'error',
          message: errMsg,
          requiresAdmin: !isAdmin && (Boolean(res?.requiresAdmin) || /admin|elevat|access|permission/i.test(errMsg))
        });
        onLog?.({ title: `Update Failed: ${pkg.name}`, type: 'error', message: errMsg });
      }
    } catch (e) {
      const errMsg = e?.message || 'Winget update error.';
      setWingetFailedMap(prev => ({ ...prev, [pkg.id]: errMsg }));
      showToast?.({ title: 'Update Error', statusLabel: 'ERROR', type: 'error', message: errMsg });
      onLog?.({ title: 'Winget Error', type: 'error', message: e?.message });
    } finally {
      setUpdatingWingetId(null);
      setWingetProgress(null);
    }
  };

  const handleAbortWinget = async () => {
    try {
      await window.electronAPI?.abortWingetUpdate?.();
    } catch {}
  };

  const handleUpdateAllSafeWinget = async () => {
    const queue = outdatedApps.filter(a => selectedWingetIds.has(a.id) && !a.protected && !a.holdOff);
    if (queue.length === 0 || updatingWingetId) {
      showToast?.({
        title: 'No Eligible Packages Checked',
        statusLabel: 'SELECT PACKAGES',
        type: 'info',
        message: 'Check one or more eligible packages (or click Select Safe & Stable Only) before running batch updates. Protected and Hold-Off packages are always excluded.'
      });
      return;
    }

    await runActionModal({
      title: 'Checked Batch Update via Winget',
      subtitle: `Updating ${queue.length} checked safe package(s)`,
      iconName: 'winget',
      mode: 'actions',
      steps: queue.map(pkg => ({
        id: pkg.id,
        name: pkg.name,
        detailBadge: `${pkg.version} → ${pkg.available}`,
        pendingMessage: `Queued ${pkg.id} for Winget upgrade...`
      })),
      executor: async ({ startStep, finishStep, setNote, signal }) => {
        const abortListener = () => {
          window.electronAPI?.abortWingetUpdate?.();
        };
        signal?.addEventListener?.('abort', abortListener, { once: true });

        try {
          for (let i = 0; i < queue.length; i++) {
            if (signal?.aborted) break;
            const pkg = queue[i];
            const cat = classifyWingetFallback(pkg);
            const useInteractive = Boolean(pkg.interactiveRecommended || cat === 'drivers_hardware');
            setUpdatingWingetId(pkg.id);
            startStep(i, `Updating (${i + 1}/${queue.length}): ${pkg.name} (${pkg.id})...`);
            try {
              const res = await window.electronAPI?.updateWingetPackage?.(pkg.id, {
                interactive: useInteractive,
                isBatch: true,
                name: pkg.name,
                version: pkg.version || '',
                available: pkg.available || '',
                source: pkg.source || 'winget'
              });
              if (res?.success) {
                setOutdatedApps(prev => prev.filter(a => a.id !== pkg.id));
                setSelectedWingetIds(prev => {
                  const next = new Set(prev);
                  next.delete(pkg.id);
                  return next;
                });
                const msg = `Successfully upgraded "${pkg.name}" to ${pkg.available}.`;
                finishStep(i, {
                  category: 'system',
                  name: pkg.name,
                  success: true,
                  actionStatus: 'COMPLETED',
                  detailBadge: `${pkg.version} → ${pkg.available}`,
                  message: msg
                });
                onLog?.({ title: `Updated: ${pkg.name}`, type: 'success', message: msg });
              } else if (res?.aborted) {
                finishStep(i, {
                  category: 'system',
                  name: pkg.name,
                  success: false,
                  actionStatus: 'SKIPPED',
                  message: 'Aborted by user.'
                });
                break;
              } else {
                const errMsg = res?.error || `Winget upgrade failed for ${pkg.id}.`;
                finishStep(i, {
                  category: 'system',
                  name: pkg.name,
                  success: false,
                  error: errMsg,
                  requiresAdmin: !isAdmin && /admin|elevat|access|permission/i.test(errMsg),
                  detailBadge: `${pkg.version} → ${pkg.available}`
                });
                onLog?.({ title: `Update Failed: ${pkg.name}`, type: 'error', message: errMsg });
              }
            } catch (err) {
              finishStep(i, {
                category: 'system',
                name: pkg.name,
                success: false,
                error: err?.message || 'Unexpected Winget error.',
                requiresAdmin: !isAdmin
              });
            } finally {
              setUpdatingWingetId(null);
            }
          }
          setNote('Refreshing Winget package state...');
        } finally {
          signal?.removeEventListener?.('abort', abortListener);
          setUpdatingWingetId(null);
          setWingetProgress(null);
        }
      }
    });
  };

  const filteredApps = apps.filter(a => {
    if (!a || typeof a !== 'object') return false;
    const q = (appSearch || '').toLowerCase();
    return (a.name || '').toLowerCase().includes(q) ||
      (a.publisher || '').toLowerCase().includes(q);
  });

  const wingetCategoryCounts = outdatedApps.reduce(
    (acc, pkg) => {
      if (!pkg || typeof pkg !== 'object') return acc;
      const cat = classifyWingetFallback(pkg);
      acc.all += 1;
      if (acc[cat] !== undefined) acc[cat] += 1;
      return acc;
    },
    { all: 0, third_party: 0, system_runtime: 0, drivers_hardware: 0, games_launchers: 0 }
  );

  const filteredOutdatedApps = outdatedApps.filter(pkg => {
    if (!pkg || typeof pkg !== 'object') return false;
    const cat = classifyWingetFallback(pkg);
    if (wingetCategoryFilter !== 'all' && cat !== wingetCategoryFilter) return false;
    const q = (wingetSearch || '').toLowerCase();
    return (pkg.name || '').toLowerCase().includes(q) ||
      (pkg.id || '').toLowerCase().includes(q);
  });
  const checkedSafeUpdatableCount = outdatedApps.filter(
    p => selectedWingetIds.has(p.id) && !p.protected && !p.holdOff
  ).length;
  const safeUpdatableCount = outdatedApps.filter(isWingetSafeStableCandidate).length;

  const allUtilityTabs = [
    { id: 'wifi', label: 'Wi-Fi Keys', icon: 'wifi', badge: `${wifiData.savedNetworks.length} SAVED` },
    { id: 'uninstaller', label: 'App Uninstaller', icon: 'uninstaller', badge: `${apps.length} APPS` },
    { id: 'updates', label: 'App Updates (Winget)', icon: 'winget', badge: wingetHasScanned ? `${outdatedApps.length} UPDATES` : 'WINGET' },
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
      ? allUtilityTabs.filter(t => ['uninstaller', 'updates', 'extensions', 'scheduler'].includes(t.id))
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
          title: 'Applications & Automated Maintenance',
          badge: '4 UTILITIES',
          desc: 'Deep application uninstaller, Winget silent package updates, browser extension permission audit, and Task Scheduler.'
        }
      : {
          icon: 'apps',
          title: 'Advanced System & Hardware Tools',
          badge: '9 UTILITIES',
          desc: 'Saved Wi-Fi key viewer, deep uninstaller, Winget updater, extension inspector, sunburst visualizer, large file eraser, SHA-256 duplicate hunter, and scheduler.'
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

      {activeSubTab === 'uninstaller' && (
        <AppUninstallerPanel
          apps={apps}
          filteredApps={filteredApps}
          appIcons={appIcons}
          appSearch={appSearch}
          setAppSearch={setAppSearch}
          isAppsLoading={isAppsLoading}
          safety={resolveSafety('app_uninstaller')}
          onLog={onLog}
          showToast={showToast}
          getAppKey={getAppKey}
          getAppMonogram={getAppMonogram}
          onRefresh={() => loadApps(true)}
          onUninstall={(app) => setSelectedUninstallApp(app)}
        />
      )}

      {activeSubTab === 'updates' && (
        <WingetUpdatesPanel
          wingetStatus={wingetStatus}
          outdatedApps={outdatedApps}
          filteredOutdatedApps={filteredOutdatedApps}
          wingetHasScanned={wingetHasScanned}
          wingetSearch={wingetSearch}
          setWingetSearch={setWingetSearch}
          isScanningWinget={isScanningWinget}
          wingetError={wingetError}
          wingetFailedMap={wingetFailedMap}
          updatingWingetId={updatingWingetId}
          wingetProgress={wingetProgress}
          safeUpdatableCount={safeUpdatableCount}
          checkedSafeUpdatableCount={checkedSafeUpdatableCount}
          selectedWingetIds={selectedWingetIds}
          wingetCategoryFilter={wingetCategoryFilter}
          setWingetCategoryFilter={setWingetCategoryFilter}
          wingetCategoryCounts={wingetCategoryCounts}
          wingetScanMeta={wingetScanMeta}
          loadingChangelogId={loadingChangelogId}
          rigProfile={rigProfile}
          resolveSafety={resolveSafety}
          onLog={onLog}
          showToast={showToast}
          onToggleWingetSelect={handleToggleWingetSelect}
          onSelectSafeStableWinget={handleSelectSafeStableWinget}
          onClearWingetSelection={handleClearWingetSelection}
          onOpenPackageReleaseNotes={handleOpenPackageReleaseNotes}
          onScanWinget={handleScanWinget}
          onUpdateAllSafeWinget={handleUpdateAllSafeWinget}
          onUpdateWingetPackage={handleUpdateWingetPackage}
          onAbortWinget={handleAbortWinget}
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
        <GameCapturesPanel onLog={onLog} />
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

      <RevoUninstallerModal
        app={selectedUninstallApp}
        appIcon={selectedUninstallApp ? appIcons[getAppKey(selectedUninstallApp)] : ''}
        isOpen={Boolean(selectedUninstallApp)}
        isAdmin={isAdmin}
        onClose={() => setSelectedUninstallApp(null)}
        onCompleted={() => {
          setSelectedUninstallApp(null);
          loadApps(true);
        }}
        onLog={onLog}
      />
    </div>
  );
}
