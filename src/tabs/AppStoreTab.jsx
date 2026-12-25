import React, { useState, useEffect, useRef, useMemo, useCallback } from 'react';
import { Search, X } from 'lucide-react';
import Icon3D from '../components/Icon3D';
import SubTabBar from '../components/SubTabBar';
import RevoUninstallerModal from '../components/RevoUninstallerModal';
import AppStoreBrowsePanel from '../components/appstore/AppStoreBrowsePanel';
import WingetUpdatesPanel from '../components/tools/WingetUpdatesPanel';
import AppUninstallerPanel from '../components/tools/AppUninstallerPanel';
import { useActionModal } from '../context/ActionModalContext';
import { useSafetyAndRig, classifyWingetFallback } from '../hooks/useSafetyAndRig';
import { getTabCache, patchTabCache } from '../utils/tabDataCache';
import { APPSTORE_CATALOG } from '../data/appStoreCatalog.mjs';

const VALID_SUBTABS = ['browse', 'updates', 'uninstall'];

const matchesStoreSearch = (fields, query) => {
  const q = String(query || '').trim().toLowerCase();
  if (!q) return true;
  const blob = fields.filter(Boolean).join(' ').toLowerCase();
  if (blob.includes(q)) return true;
  const compactQ = q.replace(/[^a-z0-9]/g, '');
  if (compactQ.length >= 2) {
    return blob.replace(/[^a-z0-9]/g, '').includes(compactQ);
  }
  return false;
};

const getAppKey = (app) =>
  app?.registryPath || app?.packageFullName || `${app?.name || ''}|${app?.version || ''}|${app?.scope || ''}`;

const getAppMonogram = (name = '') => {
  const words = name.replace(/[^a-zA-Z0-9\s]/g, ' ').trim().split(/\s+/).filter(Boolean);
  if (words.length >= 2) return (words[0][0] + words[1][0]).toUpperCase();
  return name.slice(0, 2).toUpperCase() || 'AP';
};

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

export default function AppStoreTab({
  onLog,
  isAdmin,
  initialSubTab = 'browse',
  subTabKey = 0
}) {
  const { runActionModal, showToast } = useActionModal();
  const { rigProfile, resolveSafety } = useSafetyAndRig();

  const resolveSubTab = (cand) => {
    if (cand === 'installed') return 'uninstall';
    return cand && VALID_SUBTABS.includes(cand) ? cand : 'browse';
  };
  const [activeSubTab, setActiveSubTab] = useState(() => resolveSubTab(initialSubTab));

  useEffect(() => {
    setActiveSubTab(resolveSubTab(initialSubTab));
  }, [initialSubTab, subTabKey]);

  const [catalog, setCatalog] = useState(APPSTORE_CATALOG);
  const [apps, setApps] = useState(() => getTabCache('tools:apps')?.apps || []);
  const [appIcons, setAppIcons] = useState(() => getTabCache('tools:apps')?.appIcons || {});
  const appIconsRef = useRef(appIcons);
  appIconsRef.current = appIcons;
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const [isAppsLoading, setIsAppsLoading] = useState(false);
  const [storeSearch, setStoreSearch] = useState('');
  const [selectedUninstallApp, setSelectedUninstallApp] = useState(null);

  // Winget Updates & AppStore Install shared progress state
  const [wingetStatus, setWingetStatus] = useState(() => getTabCache('tools:winget')?.wingetStatus || { available: null, version: '', error: null });
  const [outdatedApps, setOutdatedApps] = useState(() => getTabCache('tools:winget')?.outdatedApps || []);
  const [wingetScanMeta, setWingetScanMeta] = useState(() => getTabCache('tools:winget')?.wingetScanMeta || { lowDiskSpace: false, freeDiskGB: null });
  const [selectedWingetIds, setSelectedWingetIds] = useState(() => new Set(getTabCache('tools:winget')?.selectedWingetIds || []));
  const [wingetCategoryFilter, setWingetCategoryFilter] = useState('all');
  const [wingetHasScanned, setWingetHasScanned] = useState(() => getTabCache('tools:winget')?.wingetHasScanned || false);
  const [isScanningWinget, setIsScanningWinget] = useState(false);
  const [wingetError, setWingetError] = useState(null);
  const [wingetFailedMap, setWingetFailedMap] = useState({});
  const [updatingWingetId, setUpdatingWingetId] = useState(null);
  const [isInstallingStoreItem, setIsInstallingStoreItem] = useState(false);
  const [wingetProgress, setWingetProgress] = useState(null);
  const [loadingChangelogId, setLoadingChangelogId] = useState(null);
  const progressThrottleTimerRef = useRef(null);
  const pendingProgressRef = useRef(null);
  const lastProgressTsRef = useRef(0);

  const clearWingetProgress = useCallback(() => {
    if (progressThrottleTimerRef.current) {
      clearTimeout(progressThrottleTimerRef.current);
      progressThrottleTimerRef.current = null;
    }
    pendingProgressRef.current = null;
    lastProgressTsRef.current = 0;
    setWingetProgress(null);
  }, []);

  useEffect(() => {
    const THROTTLE_MS = 120;
    const unsub = window.electronAPI?.onWingetProgress?.((prog) => {
      if (!prog || typeof prog !== 'object') return;
      const now = Date.now();
      const isBoundary =
        prog.percent >= 100 ||
        prog.stage === 'done' ||
        prog.stage === 'error' ||
        prog.stage === 'complete' ||
        lastProgressTsRef.current === 0;
      const elapsed = now - lastProgressTsRef.current;

      pendingProgressRef.current = prog;

      if (isBoundary || elapsed >= THROTTLE_MS) {
        if (progressThrottleTimerRef.current) {
          clearTimeout(progressThrottleTimerRef.current);
          progressThrottleTimerRef.current = null;
        }
        lastProgressTsRef.current = now;
        pendingProgressRef.current = null;
        setWingetProgress(prog);
      } else if (!progressThrottleTimerRef.current) {
        progressThrottleTimerRef.current = setTimeout(() => {
          progressThrottleTimerRef.current = null;
          if (!mountedRef.current) return;
          const next = pendingProgressRef.current;
          pendingProgressRef.current = null;
          if (next) {
            lastProgressTsRef.current = Date.now();
            setWingetProgress(next);
          }
        }, Math.max(0, THROTTLE_MS - elapsed));
      }
    });
    return () => {
      if (progressThrottleTimerRef.current) {
        clearTimeout(progressThrottleTimerRef.current);
        progressThrottleTimerRef.current = null;
      }
      pendingProgressRef.current = null;
      if (typeof unsub === 'function') unsub();
    };
  }, []);

  const loadApps = useCallback(async (force = false) => {
    const cachedApps = getTabCache('tools:apps')?.apps;
    if (force || !cachedApps?.length) setIsAppsLoading(true);
    let normalizedList = [];
    try {
      const list = await window.electronAPI?.getInstalledApplications?.(Boolean(force));
      normalizedList = Array.isArray(list) ? list.filter(Boolean) : [];
      if (mountedRef.current) setApps(normalizedList);
    } catch (e) {
      console.error(e);
    } finally {
      if (mountedRef.current) setIsAppsLoading(false);
    }

    if (mountedRef.current && normalizedList.length > 0 && window.electronAPI?.getApplicationIcons) {
      try {
        const knownIcons = appIconsRef.current || {};
        const missing = force ? normalizedList : normalizedList.filter((a) => !knownIcons[getAppKey(a)]);
        const chunkSize = 24;
        for (let i = 0; i < missing.length; i += chunkSize) {
          if (!mountedRef.current) break;
          const chunk = missing.slice(i, i + chunkSize).map((a) => ({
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
          if (!mountedRef.current) break;
          if (iconsMap && Object.keys(iconsMap).length > 0) {
            setAppIcons((prev) => ({ ...prev, ...iconsMap }));
          }
        }
      } catch (e) {
        console.error(e);
      }
    }
  }, []);

  useEffect(() => {
    window.electronAPI?.getAppStoreCatalog?.().then((data) => {
      if (data && Array.isArray(data.apps)) setCatalog(data);
    }).catch(() => {});
    loadApps(false);
    if (wingetStatus.available === null) {
      window.electronAPI?.checkWingetAvailable?.().then((status) => {
        if (status && typeof status === 'object') setWingetStatus(status);
      }).catch(() => {});
    }
  }, [loadApps]);

  useEffect(() => {
    patchTabCache('tools:apps', { apps, appIcons });
  }, [apps, appIcons]);

  useEffect(() => {
    patchTabCache('tools:winget', {
      wingetStatus,
      outdatedApps,
      wingetScanMeta,
      selectedWingetIds: Array.from(selectedWingetIds),
      wingetHasScanned
    });
  }, [wingetStatus, outdatedApps, wingetScanMeta, selectedWingetIds, wingetHasScanned]);

  const handleOpenOfficialUrl = useCallback(async (url, label = 'App') => {
    if (!url) return;
    try {
      const res = await window.electronAPI?.openExternalUrl?.(url);
      if (res && res.success === false) {
        showToast?.({
          title: 'Could Not Open Download Link',
          statusLabel: 'BLOCKED',
          type: 'warning',
          message: res.error || `Blocked external link for ${label}.`
        });
      } else {
        onLog?.({ title: `Opened Official Portal: ${label}`, type: 'info', message: url });
      }
    } catch (err) {
      showToast?.({
        title: 'External Link Error',
        statusLabel: 'ERROR',
        type: 'error',
        message: err?.message || 'Could not launch external browser.'
      });
    }
  }, [onLog, showToast]);

  const handleInstallCatalogApp = useCallback(async ({ app, installPath, interactive }) => {
    if (!app || isInstallingStoreItem || updatingWingetId) return;
    setIsInstallingStoreItem(true);
    setWingetProgress({
      phase: 'appstore',
      id: app.wingetId || app.id,
      name: app.name,
      stage: 'starting',
      percent: 5,
      line: installPath
        ? `Preparing install for ${app.name} in ${installPath}...`
        : `Preparing install for ${app.name} (default path)...`
    });
    onLog?.({
      title: `AppStore Install: ${app.name}`,
      type: 'info',
      message: installPath
        ? `Installing ${app.name} (${app.wingetId}) into custom path "${installPath}"...`
        : `Installing ${app.name} (${app.wingetId}) using default path...`
    });

    try {
      const res = await window.electronAPI?.installAppStoreApp?.({
        appId: app.id,
        wingetId: app.wingetId || '',
        name: app.name,
        installPath: installPath || '',
        interactive: Boolean(interactive)
      });

      if (res?.useVendorPortal && res.officialUrl) {
        await handleOpenOfficialUrl(res.officialUrl, app.name);
        return;
      }

      if (res?.success) {
        const msg = res.alreadyInstalled
          ? `"${app.name}" is already installed.`
          : res.usedFallbackDefaultPath
          ? `Installed "${app.name}" at default location (vendor installer does not support custom folder overrides).`
          : res.rebootRequired
          ? `Installed "${app.name}" — Windows reboot recommended.`
          : `Installed "${app.name}" cleanly.`;

        showToast?.({
          title: res.rebootRequired ? 'Reboot Recommended' : 'App Installed',
          statusLabel: res.alreadyInstalled ? 'ALREADY PRESENT' : 'INSTALLED',
          type: res.rebootRequired ? 'warning' : 'success',
          message: msg
        });
        onLog?.({ title: `Installed: ${app.name}`, type: 'success', message: msg });
        await loadApps(true);
      } else if (res?.aborted) {
        showToast?.({
          title: 'Installation Cancelled',
          statusLabel: 'ABORTED',
          type: 'info',
          message: `Aborted installation of "${app.name}".`
        });
      } else {
        const errMsg = res?.error || `Failed to install "${app.name}".`;
        showToast?.({
          title: 'Installation Failed',
          statusLabel: 'FAILED',
          type: 'error',
          message: errMsg,
          requiresAdmin: !isAdmin && (Boolean(res?.requiresAdmin) || /admin|elevat|access|permission/i.test(errMsg))
        });
        onLog?.({ title: `Install Failed: ${app.name}`, type: 'error', message: errMsg });
      }
    } catch (e) {
      const errMsg = e?.message || `Failed to install ${app.name}.`;
      showToast?.({ title: 'Install Error', statusLabel: 'ERROR', type: 'error', message: errMsg });
      onLog?.({ title: `Install Error: ${app.name}`, type: 'error', message: errMsg });
    } finally {
      setIsInstallingStoreItem(false);
      clearWingetProgress();
    }
  }, [clearWingetProgress, handleOpenOfficialUrl, isAdmin, isInstallingStoreItem, loadApps, onLog, showToast, updatingWingetId]);

  const handleInstallRuntimesPack = useCallback(async (packId = 'all') => {
    if (isInstallingStoreItem || updatingWingetId) return;
    setIsInstallingStoreItem(true);
    setWingetProgress({
      phase: 'runtimes',
      id: packId,
      name: 'Essential Windows Runtimes',
      stage: 'starting',
      percent: 4,
      line: 'Initializing mandatory .NET, VC++ & DirectX runtime installation...'
    });
    onLog?.({
      title: `1-Click Runtime Pack (${packId})`,
      type: 'info',
      message: 'Installing mandatory Microsoft .NET Desktop Runtimes, VC++ AIO, and DirectX components...'
    });

    try {
      const res = await window.electronAPI?.installRuntimesPack?.(packId);
      if (res?.success) {
        const msg = `Runtime pack ready (${res.installedCount || 0} installed, ${res.alreadyInstalledCount || 0} already present).`;
        showToast?.({
          title: res.rebootRequired ? 'Runtimes Installed (Reboot Suggested)' : 'Runtimes Installed',
          statusLabel: 'READY',
          type: res.rebootRequired ? 'warning' : 'success',
          message: msg
        });
        onLog?.({ title: 'Runtimes Pack Complete', type: 'success', message: msg });
        await loadApps(true);
      } else if (res?.aborted) {
        showToast?.({
          title: 'Runtime Setup Aborted',
          statusLabel: 'ABORTED',
          type: 'info',
          message: 'Aborted mandatory runtime installation.'
        });
      } else {
        const errMsg = res?.error || `Completed with ${res?.failedCount || 1} runtime error(s).`;
        showToast?.({
          title: 'Runtime Pack Warning',
          statusLabel: 'CHECK DETAILS',
          type: 'warning',
          message: errMsg,
          requiresAdmin: !isAdmin && /admin|elevat|access|permission/i.test(errMsg)
        });
        onLog?.({ title: 'Runtimes Pack Warning', type: 'error', message: errMsg });
        await loadApps(true);
      }
    } catch (e) {
      const errMsg = e?.message || 'Runtime installation error.';
      showToast?.({ title: 'Runtime Setup Error', statusLabel: 'ERROR', type: 'error', message: errMsg });
      onLog?.({ title: 'Runtime Setup Error', type: 'error', message: errMsg });
    } finally {
      setIsInstallingStoreItem(false);
      clearWingetProgress();
    }
  }, [clearWingetProgress, isAdmin, isInstallingStoreItem, loadApps, onLog, showToast, updatingWingetId]);

  const handleScanWinget = useCallback(async () => {
    if (isScanningWinget) return;
    setIsScanningWinget(true);
    setWingetError(null);
    setWingetFailedMap({});
    onLog?.({
      title: 'Scanning Available Updates (Winget)',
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
        const list = Array.isArray(res.apps) ? res.apps : (Array.isArray(res.packages) ? res.packages : []);
        const initialSelected = new Set(list.filter(isWingetSafeAutoTick).map((p) => p.id));
        const hasLowDisk = Boolean(res.lowDiskSpace || list.some((p) => p?.lowDiskSpace));
        setOutdatedApps(list);
        setSelectedWingetIds(initialSelected);
        setWingetScanMeta({ lowDiskSpace: hasLowDisk, freeDiskGB: res.freeDiskGB ?? null });
        setWingetHasScanned(true);
        onLog?.({
          title: 'AppStore Updates Scan Completed',
          type: 'success',
          message: `Found ${list.length} app update(s) available (${initialSelected.size} safe pre-selected).`
        });
      } else {
        const errMsg = res?.error || 'Could not scan Winget updates.';
        setWingetError(errMsg);
        onLog?.({ title: 'Updates Scan Failed', type: 'error', message: errMsg });
      }
    } catch (e) {
      const errMsg = e?.message || 'Winget scan failed.';
      setWingetError(errMsg);
      onLog?.({ title: 'Updates Scan Error', type: 'error', message: errMsg });
    } finally {
      setIsScanningWinget(false);
    }
  }, [isScanningWinget, onLog]);

  const handleToggleWingetSelect = useCallback((pkg) => {
    if (!pkg || pkg.protected || pkg.holdOff) return;
    setSelectedWingetIds((prev) => {
      const next = new Set(prev);
      if (next.has(pkg.id)) next.delete(pkg.id);
      else next.add(pkg.id);
      return next;
    });
  }, []);

  const handleSelectSafeStableWinget = useCallback(() => {
    setSelectedWingetIds(new Set(outdatedApps.filter(isWingetSafeStableCandidate).map((p) => p.id)));
  }, [outdatedApps]);

  const handleClearWingetSelection = useCallback(() => {
    setSelectedWingetIds(new Set());
  }, []);

  const handleOpenPackageReleaseNotes = useCallback(async (pkg) => {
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
          message: res?.error || `Winget metadata for "${pkg.name}" did not include a vendor release notes URL.`
        });
        return;
      }
      await handleOpenOfficialUrl(url, pkg.name);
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
  }, [handleOpenOfficialUrl, loadingChangelogId, showToast]);

  const handleUpdateWingetPackage = useCallback(async (pkg, interactive = false, extraOptions = {}) => {
    if (!pkg || updatingWingetId || isInstallingStoreItem) return;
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
    setWingetProgress({ id: pkg.id, stage: 'starting', percent: 0, line: `Updating ${pkg.name} in-place...` });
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
        setWingetFailedMap((prev) => {
          const next = { ...prev };
          delete next[pkg.id];
          return next;
        });
        setOutdatedApps((prev) => prev.filter((a) => a.id !== pkg.id));
        setSelectedWingetIds((prev) => {
          const next = new Set(prev);
          next.delete(pkg.id);
          return next;
        });
        const msg = res.rebootRequired
          ? `"${pkg.name}" (${pkg.id}) updated — Windows reboot required to finish.`
          : `Updated "${pkg.name}" (${pkg.id}) to v${pkg.available}.`;
        showToast?.({
          title: res.rebootRequired ? 'Reboot Required' : 'Package Updated',
          statusLabel: res.rebootRequired ? 'REBOOT' : 'UPDATED',
          type: res.rebootRequired ? 'warning' : 'success',
          message: msg
        });
        onLog?.({ title: `Updated: ${pkg.name}`, type: 'success', message: msg });
        loadApps(true);
      } else if (res?.aborted) {
        showToast?.({ title: 'Update Aborted', statusLabel: 'ABORTED', type: 'info', message: `Aborted update for "${pkg.name}".` });
      } else {
        const errMsg = res?.error || `Failed to update "${pkg.name}".`;
        setWingetFailedMap((prev) => ({ ...prev, [pkg.id]: errMsg }));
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
      setWingetFailedMap((prev) => ({ ...prev, [pkg.id]: errMsg }));
      showToast?.({ title: 'Update Error', statusLabel: 'ERROR', type: 'error', message: errMsg });
    } finally {
      setUpdatingWingetId(null);
      clearWingetProgress();
    }
  }, [clearWingetProgress, isAdmin, isInstallingStoreItem, loadApps, onLog, showToast, updatingWingetId]);

  const handleAbortWinget = useCallback(async () => {
    try {
      await window.electronAPI?.abortWingetUpdate?.();
    } catch {}
  }, []);

  const handleUpdateAllSafeWinget = useCallback(async () => {
    const queue = outdatedApps.filter((a) => selectedWingetIds.has(a.id) && !a.protected && !a.holdOff);
    if (queue.length === 0 || updatingWingetId || isInstallingStoreItem) {
      showToast?.({
        title: 'No Eligible Packages Checked',
        statusLabel: 'SELECT PACKAGES',
        type: 'info',
        message: 'Check one or more eligible packages before running batch updates.'
      });
      return;
    }

    await runActionModal({
      title: 'Checked Batch Update via Winget',
      subtitle: `Updating ${queue.length} checked package(s) at existing install locations`,
      iconName: 'winget',
      mode: 'actions',
      steps: queue.map((pkg) => ({
        id: pkg.id,
        name: pkg.name,
        detailBadge: `${pkg.version} → ${pkg.available}`,
        pendingMessage: `Queued ${pkg.id} for in-place upgrade...`
      })),
      executor: async ({ startStep, finishStep, setNote, signal }) => {
        const abortListener = () => { window.electronAPI?.abortWingetUpdate?.(); };
        signal?.addEventListener?.('abort', abortListener, { once: true });
        try {
          for (let i = 0; i < queue.length; i++) {
            if (signal?.aborted) break;
            const pkg = queue[i];
            const cat = classifyWingetFallback(pkg);
            const useInteractive = Boolean(pkg.interactiveRecommended || cat === 'drivers_hardware');
            setUpdatingWingetId(pkg.id);
            startStep(i, `Updating (${i + 1}/${queue.length}): ${pkg.name}...`);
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
                setOutdatedApps((prev) => prev.filter((a) => a.id !== pkg.id));
                setSelectedWingetIds((prev) => {
                  const next = new Set(prev);
                  next.delete(pkg.id);
                  return next;
                });
                finishStep(i, {
                  category: 'system',
                  name: pkg.name,
                  success: true,
                  actionStatus: 'COMPLETED',
                  detailBadge: `${pkg.version} → ${pkg.available}`,
                  message: `Updated "${pkg.name}" to ${pkg.available}.`
                });
              } else if (res?.aborted) {
                finishStep(i, { category: 'system', name: pkg.name, success: false, actionStatus: 'SKIPPED', message: 'Aborted by user.' });
                break;
              } else {
                const errMsg = res?.error || `Winget upgrade failed for ${pkg.id}.`;
                finishStep(i, { category: 'system', name: pkg.name, success: false, error: errMsg, requiresAdmin: !isAdmin && /admin|elevat|access|permission/i.test(errMsg) });
              }
            } catch (err) {
              finishStep(i, { category: 'system', name: pkg.name, success: false, error: err?.message || 'Unexpected Winget error.', requiresAdmin: !isAdmin });
            } finally {
              setUpdatingWingetId(null);
            }
          }
          setNote('Refreshing installed packages...');
          loadApps(true);
        } finally {
          signal?.removeEventListener?.('abort', abortListener);
          setUpdatingWingetId(null);
          clearWingetProgress();
        }
      }
    });
  }, [clearWingetProgress, isAdmin, isInstallingStoreItem, loadApps, outdatedApps, runActionModal, selectedWingetIds, showToast, updatingWingetId]);

  const personaSearchIndex = useMemo(() => {
    const map = new Map();
    for (const p of (catalog?.personas || [])) {
      map.set(p.id, `${p.label || ''} ${p.description || ''}`.toLowerCase());
    }
    return map;
  }, [catalog?.personas]);

  const categorySearchIndex = useMemo(() => {
    const map = new Map();
    for (const c of (catalog?.categories || [])) {
      map.set(c.id, `${c.label || ''} ${c.description || ''}`.toLowerCase());
    }
    return map;
  }, [catalog?.categories]);

  const browseMatchCount = useMemo(() => {
    const q = storeSearch.trim().toLowerCase();
    const list = catalog?.apps || [];
    if (!q) return list.length;
    const runtimeMatches = (catalog?.runtimePacks || []).filter((pack) =>
      matchesStoreSearch([pack.id, pack.name, pack.subtitle, pack.description], q)
    ).length;
    const appMatches = list.filter((app) => {
      if (!app || typeof app !== 'object') return false;
      const roleBlob = (app.roles || []).map((r) => personaSearchIndex.get(r) || r).join(' ');
      const catBlob = categorySearchIndex.get(app.category) || app.category || '';
      return matchesStoreSearch(
        [app.id, app.name, app.publisher, app.description, app.wingetId, catBlob, roleBlob, ...(app.tags || [])],
        q
      );
    }).length;
    return runtimeMatches + appMatches;
  }, [catalog?.apps, catalog?.runtimePacks, categorySearchIndex, personaSearchIndex, storeSearch]);

  const filteredApps = useMemo(() => {
    const q = storeSearch.trim().toLowerCase();
    if (!q) return apps.filter((a) => a && typeof a === 'object');
    return apps.filter((a) => {
      if (!a || typeof a !== 'object') return false;
      return matchesStoreSearch(
        [a.name, a.publisher, a.version, a.installLocation, a.inferredInstallDir, a.sourceType],
        q
      );
    });
  }, [apps, storeSearch]);

  const wingetCategoryCounts = useMemo(
    () =>
      outdatedApps.reduce(
        (acc, pkg) => {
          if (!pkg || typeof pkg !== 'object') return acc;
          const cat = classifyWingetFallback(pkg);
          acc.all += 1;
          if (acc[cat] !== undefined) acc[cat] += 1;
          return acc;
        },
        { all: 0, third_party: 0, system_runtime: 0, drivers_hardware: 0, games_launchers: 0 }
      ),
    [outdatedApps]
  );

  const updatesQueryMatchCount = useMemo(() => {
    const q = storeSearch.trim().toLowerCase();
    if (!q) return outdatedApps.length;
    return outdatedApps.filter((pkg) => {
      if (!pkg || typeof pkg !== 'object') return false;
      return matchesStoreSearch([pkg.name, pkg.id, pkg.publisher, pkg.category], q);
    }).length;
  }, [outdatedApps, storeSearch]);

  const filteredOutdatedApps = useMemo(() => {
    const q = storeSearch.trim().toLowerCase();
    return outdatedApps.filter((pkg) => {
      if (!pkg || typeof pkg !== 'object') return false;
      const cat = classifyWingetFallback(pkg);
      if (wingetCategoryFilter !== 'all' && cat !== wingetCategoryFilter) return false;
      if (!q) return true;
      return matchesStoreSearch([pkg.name, pkg.id, pkg.publisher, pkg.category], q);
    });
  }, [outdatedApps, wingetCategoryFilter, storeSearch]);

  const checkedSafeUpdatableCount = useMemo(
    () => outdatedApps.filter((p) => selectedWingetIds.has(p.id) && !p.protected && !p.holdOff).length,
    [outdatedApps, selectedWingetIds]
  );
  const safeUpdatableCount = useMemo(
    () => outdatedApps.filter(isWingetSafeStableCandidate).length,
    [outdatedApps]
  );

  const hasSearch = storeSearch.trim().length > 0;

  const subTabs = useMemo(
    () => [
      {
        id: 'browse',
        label: 'Browse',
        icon: 'apps',
        badge: hasSearch ? `${browseMatchCount} MATCHES` : `${catalog?.apps?.length || 0} APPS`
      },
      {
        id: 'updates',
        label: 'Updates',
        icon: 'winget',
        badge: wingetHasScanned
          ? hasSearch
            ? `${updatesQueryMatchCount} MATCHES`
            : `${outdatedApps.length} UPDATES`
          : 'SCAN'
      },
      {
        id: 'uninstall',
        label: 'Uninstall',
        icon: 'uninstaller',
        badge: hasSearch ? `${filteredApps.length} MATCHES` : `${apps.length} INSTALLED`
      }
    ],
    [
      apps.length,
      browseMatchCount,
      catalog?.apps?.length,
      filteredApps.length,
      hasSearch,
      outdatedApps.length,
      updatesQueryMatchCount,
      wingetHasScanned
    ]
  );

  return (
    <div className="w-full max-w-[104rem] mx-auto space-y-5 lg:space-y-6 font-sans">
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 border-b border-white/[0.08] pb-4">
        <div className="flex items-center space-x-3">
          <Icon3D name="apps" size={36} active />
          <div>
            <div className="flex items-center space-x-2">
              <h2 className="text-base font-extrabold text-white tracking-wider uppercase font-sans">
                AppStore &amp; Runtime Center
              </h2>
              <span className="chrono-badge bg-[#ff5500]/15 text-[#ff661a] border border-[#ff5500]/40 font-mono rounded-full">
                3 SECTIONS
              </span>
            </div>
            <p className="text-xs text-slate-400 mt-0.5">
              Smart categories for every workflow &amp; role, 1-click .NET/VC++/DirectX runtimes, in-place updates &amp; Revo-grade uninstaller.
            </p>
          </div>
        </div>

        {/* Real-Time Global Search Filter Across Browse, Updates & Uninstall */}
        <div className="w-full lg:w-[29rem] space-y-1.5">
          <div className="relative">
            <Search className="w-4 h-4 text-[#ff7029] absolute left-3.5 top-2.5" aria-hidden="true" />
            <input
              type="text"
              data-testid="appstore-global-search"
              value={storeSearch}
              onChange={(e) => setStoreSearch(e.target.value)}
              aria-label="Search across all AppStore sections (Browse, Updates, and Uninstall)"
              placeholder="Search apps, drivers, roles, or updates..."
              className="w-full bg-[#07090e] border border-[#1b2230] focus:border-[#ff5500] rounded-xl pl-10 pr-9 py-2 text-xs text-white focus:outline-none font-mono shadow-inner"
            />
            {hasSearch && (
              <button
                type="button"
                onClick={() => setStoreSearch('')}
                aria-label="Clear AppStore search"
                className="absolute right-2.5 top-2 p-0.5 rounded-lg text-slate-400 hover:text-white hover:bg-white/10 cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
          {hasSearch && (
            <div className="flex flex-wrap items-center gap-1.5 text-[10px] font-mono text-slate-400">
              <span>Live filter across sections:</span>
              <button
                type="button"
                onClick={() => setActiveSubTab('browse')}
                className={`px-2 py-0.5 rounded-md border cursor-pointer transition ${
                  activeSubTab === 'browse'
                    ? 'bg-[#ff5500]/20 border-[#ff5500]/60 text-[#ff8844]'
                    : 'bg-white/[0.04] border-white/10 text-slate-300 hover:text-white'
                }`}
              >
                Browse ({browseMatchCount})
              </button>
              <button
                type="button"
                onClick={() => setActiveSubTab('updates')}
                className={`px-2 py-0.5 rounded-md border cursor-pointer transition ${
                  activeSubTab === 'updates'
                    ? 'bg-[#ff5500]/20 border-[#ff5500]/60 text-[#ff8844]'
                    : 'bg-white/[0.04] border-white/10 text-slate-300 hover:text-white'
                }`}
              >
                Updates ({wingetHasScanned ? updatesQueryMatchCount : 'Scan'})
              </button>
              <button
                type="button"
                onClick={() => setActiveSubTab('uninstall')}
                className={`px-2 py-0.5 rounded-md border cursor-pointer transition ${
                  activeSubTab === 'uninstall'
                    ? 'bg-[#ff5500]/20 border-[#ff5500]/60 text-[#ff8844]'
                    : 'bg-white/[0.04] border-white/10 text-slate-300 hover:text-white'
                }`}
              >
                Uninstall ({filteredApps.length})
              </button>
            </div>
          )}
        </div>
      </div>

      <SubTabBar
        tabs={subTabs}
        activeId={activeSubTab}
        onChange={setActiveSubTab}
        ariaLabel="AppStore Sections"
      />

      {activeSubTab === 'browse' && (
        <AppStoreBrowsePanel
          catalog={catalog}
          installedApps={apps}
          searchQuery={storeSearch}
          onClearSearch={() => setStoreSearch('')}
          hideInlineSearch
          isBusy={isInstallingStoreItem || Boolean(updatingWingetId)}
          activeProgress={wingetProgress}
          onInstallApp={handleInstallCatalogApp}
          onInstallRuntimesPack={handleInstallRuntimesPack}
          onPickInstallDirectory={() => window.electronAPI?.pickInstallDirectory?.()}
          onOpenOfficialUrl={handleOpenOfficialUrl}
          onAbortOperation={handleAbortWinget}
        />
      )}

      {activeSubTab === 'updates' && (
        <WingetUpdatesPanel
          wingetStatus={wingetStatus}
          outdatedApps={outdatedApps}
          filteredOutdatedApps={filteredOutdatedApps}
          wingetHasScanned={wingetHasScanned}
          wingetSearch={storeSearch}
          setWingetSearch={setStoreSearch}
          hideInlineSearch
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

      {activeSubTab === 'uninstall' && (
        <AppUninstallerPanel
          apps={apps}
          filteredApps={filteredApps}
          appIcons={appIcons}
          appSearch={storeSearch}
          setAppSearch={setStoreSearch}
          hideInlineSearch
          isAppsLoading={isAppsLoading}
          safety={resolveSafety('app_uninstaller')}
          onLog={onLog}
          showToast={showToast}
          getAppKey={getAppKey}
          getAppMonogram={getAppMonogram}
          onRefresh={() => loadApps(true)}
          onOpenFolder={(folder) => window.electronAPI?.showItemInFolder?.(folder)}
          onUninstall={(app) => setSelectedUninstallApp(app)}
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
