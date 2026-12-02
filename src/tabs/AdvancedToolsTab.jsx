import React, { useState, useEffect } from 'react';
import { 
  Wrench, 
  Wifi, 
  Key, 
  Trash2, 
  Search, 
  FolderTree, 
  FileWarning, 
  Clock, 
  HardDrive, 
  Copy, 
  Check, 
  Eye, 
  EyeOff, 
  Calendar, 
  Sparkles, 
  Loader2, 
  ExternalLink,
  RefreshCw,
  FolderMinus,
  AlertTriangle,
  X,
  ArrowUpCircle,
  ShieldAlert
} from 'lucide-react';
import RevoUninstallerModal from '../components/RevoUninstallerModal';
import ForgedIcon from '../components/ForgedIcon';
import SubTabBar from '../components/SubTabBar';
import { useActionModal } from '../context/ActionModalContext';
import { getTabCache, patchTabCache } from '../utils/tabDataCache';

const SECTION_DEFAULT_SUBTAB = {
  storage: 'largefiles',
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
  const resolveValidSubTab = (candidate) => {
    const allowedByMode = {
      storage: ['largefiles', 'duplicates', 'shortcuts'],
      apps: ['uninstaller', 'updates', 'scheduler'],
      wifi: ['wifi'],
      all: ['wifi', 'uninstaller', 'updates', 'shortcuts', 'largefiles', 'duplicates', 'scheduler']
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
  const copyTimerRef = React.useRef(null);
  const lastCopyAnnouncementRef = React.useRef('');
  const [isWifiLoading, setIsWifiLoading] = useState(false);

  useEffect(() => () => {
    if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
  }, []);

  // Uninstaller state
  const [apps, setApps] = useState(() => getTabCache('tools:apps')?.apps || []);
  const [appIcons, setAppIcons] = useState(() => getTabCache('tools:apps')?.appIcons || {});
  const appIconsRef = React.useRef(appIcons);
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

  // Shortcuts & Empty Dirs state
  const [emptyDirs, setEmptyDirs] = useState(() => getTabCache('tools:storage')?.emptyDirs || []);
  const [brokenShortcuts, setBrokenShortcuts] = useState(() => getTabCache('tools:storage')?.brokenShortcuts || []);
  const [shortcutScanInfo, setShortcutScanInfo] = useState(() => getTabCache('tools:storage')?.shortcutScanInfo || { scannedShortcuts: 0, totalShortcuts: 0, truncated: false });
  const [isScanningShortcuts, setIsScanningShortcuts] = useState(false);
  const [isCleaningShortcuts, setIsCleaningShortcuts] = useState(false);

  // Winget App Updates state
  const [wingetStatus, setWingetStatus] = useState(() => getTabCache('tools:winget')?.wingetStatus || { available: null, version: '', error: null });
  const [outdatedApps, setOutdatedApps] = useState(() => getTabCache('tools:winget')?.outdatedApps || []);
  const [wingetHasScanned, setWingetHasScanned] = useState(() => getTabCache('tools:winget')?.wingetHasScanned || false);
  const [wingetSearch, setWingetSearch] = useState('');
  const [isScanningWinget, setIsScanningWinget] = useState(false);
  const [wingetError, setWingetError] = useState(null);
  const [updatingWingetId, setUpdatingWingetId] = useState(null);
  const [wingetProgress, setWingetProgress] = useState(null);

  // Large Files state
  const [largeFiles, setLargeFiles] = useState(() => getTabCache('tools:storage')?.largeFiles || []);
  const [isScanningFiles, setIsScanningFiles] = useState(false);
  const [confirmDeletePath, setConfirmDeletePath] = useState(null);
  const [deletingPath, setDeletingPath] = useState(null);

  // Duplicate Files state
  const [dupFolder, setDupFolder] = useState(() => getTabCache('tools:storage')?.dupFolder || 'Downloads');
  const [duplicateGroups, setDuplicateGroups] = useState(() => getTabCache('tools:storage')?.duplicateGroups || []);
  const [isScanningDups, setIsScanningDups] = useState(false);

  // Scheduler state
  const [taskStatus, setTaskStatus] = useState(() => getTabCache('tools:apps')?.taskStatus || { exists: false, state: 'Unknown' });
  const [scheduleFreq, setScheduleFreq] = useState(() => getTabCache('tools:apps')?.scheduleFreq || 'daily');
  const [scheduleTime, setScheduleTime] = useState(() => getTabCache('tools:apps')?.scheduleTime || '09:00');
  const [isUpdatingTask, setIsUpdatingTask] = useState(false);
  const [isRunningTaskNow, setIsRunningTaskNow] = useState(false);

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
      loadScheduler();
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
      patchTabCache('tools:apps', { apps, appIcons, taskStatus, scheduleFreq, scheduleTime });
      patchTabCache('tools:winget', { wingetStatus, outdatedApps, wingetHasScanned });
    }
  }, [sectionMode, apps, appIcons, taskStatus, scheduleFreq, scheduleTime, wingetStatus, outdatedApps, wingetHasScanned]);

  useEffect(() => {
    if (sectionMode === 'storage' || sectionMode === 'all') {
      patchTabCache('tools:storage', { emptyDirs, brokenShortcuts, shortcutScanInfo, largeFiles, dupFolder, duplicateGroups });
    }
  }, [sectionMode, emptyDirs, brokenShortcuts, shortcutScanInfo, largeFiles, dupFolder, duplicateGroups]);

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

    // Progressively resolve uncached Windows app icons in background without blocking the list or Refresh button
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

  const handleUninstall = (app) => {
    setSelectedUninstallApp(app);
  };

  // 2b. Winget Outdated-App Scanner & Updater
  const handleScanWinget = async () => {
    if (isScanningWinget) return;
    setIsScanningWinget(true);
    setWingetError(null);
    onLog?.({
      title: 'Scanning Outdated Applications (Winget)',
      type: 'info',
      message: 'Querying Windows Package Manager (winget.exe) for available package updates...'
    });
    try {
      const avail = await window.electronAPI?.checkWingetAvailable?.();
      if (avail && typeof avail === 'object') {
        setWingetStatus(avail);
        if (!avail.available) {
          setWingetError(avail.error || 'Windows Package Manager (winget.exe) is not installed.');
          setOutdatedApps([]);
          setWingetHasScanned(true);
          return;
        }
      }
      const res = await window.electronAPI?.scanOutdatedApps?.();
      if (res?.success) {
        const list = Array.isArray(res.apps) ? res.apps : [];
        setOutdatedApps(list);
        setWingetHasScanned(true);
        onLog?.({
          title: 'Winget Update Scan Completed',
          type: 'success',
          message: `Found ${list.length} outdated package(s).`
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

  const handleUpdateWingetPackage = async (pkg, interactive = false) => {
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
    setUpdatingWingetId(pkg.id);
    setWingetProgress({ id: pkg.id, stage: 'starting', percent: 0, line: `Starting update for ${pkg.name}...` });
    onLog?.({
      title: `Updating Package: ${pkg.name}`,
      type: 'info',
      message: `Running winget ${interactive ? 'interactive' : 'silent'} upgrade for ${pkg.id} (${pkg.version} -> ${pkg.available})...`
    });
    try {
      const res = await window.electronAPI?.updateWingetPackage?.(pkg.id, { interactive, name: pkg.name });
      if (res?.success) {
        setOutdatedApps(prev => prev.filter(a => a.id !== pkg.id));
        const msg = `Updated "${pkg.name}" (${pkg.id}) to v${pkg.available}.`;
        showToast?.({ title: 'Package Updated', statusLabel: 'UPDATED', type: 'success', message: msg });
        onLog?.({ title: `Updated: ${pkg.name}`, type: 'success', message: msg });
      } else if (res?.aborted) {
        showToast?.({ title: 'Update Aborted', statusLabel: 'ABORTED', type: 'info', message: `Aborted update for "${pkg.name}".` });
        onLog?.({ title: `Update Aborted: ${pkg.name}`, type: 'info', message: res.error || 'Aborted by user.' });
      } else {
        const errMsg = res?.error || `Failed to update "${pkg.name}".`;
        showToast?.({
          title: 'Package Update Failed',
          statusLabel: 'FAILED',
          type: 'error',
          message: errMsg,
          requiresAdmin: !isAdmin && /admin|elevat|access|permission/i.test(errMsg)
        });
        onLog?.({ title: `Update Failed: ${pkg.name}`, type: 'error', message: errMsg });
      }
    } catch (e) {
      showToast?.({ title: 'Update Error', statusLabel: 'ERROR', type: 'error', message: e?.message || 'Winget update error.' });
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
    const queue = outdatedApps.filter(a => !a.protected);
    if (queue.length === 0 || updatingWingetId) return;

    await runActionModal({
      title: 'Silent Batch Update via Winget',
      subtitle: `Updating ${queue.length} non-protected package(s) (--silent)`,
      iconName: 'updates',
      mode: 'actions',
      steps: queue.map(pkg => ({
        id: pkg.id,
        name: pkg.name,
        detailBadge: `${pkg.version} → ${pkg.available}`,
        pendingMessage: `Queued ${pkg.id} for silent Winget upgrade...`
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
            setUpdatingWingetId(pkg.id);
            startStep(i, `Updating (${i + 1}/${queue.length}): ${pkg.name} (${pkg.id})...`);
            try {
              const res = await window.electronAPI?.updateWingetPackage?.(pkg.id, { interactive: false, name: pkg.name });
              if (res?.success) {
                setOutdatedApps(prev => prev.filter(a => a.id !== pkg.id));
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

  // 3. Shortcuts Scanner
  const handleScanShortcuts = async () => {
    setIsScanningShortcuts(true);
    onLog?.({
      title: 'Scanning Empty Folders & Broken Shortcuts',
      type: 'info',
      message: 'Inspecting Desktop, Start Menu, and Temp folders for dead targets...'
    });

    try {
      const res = await window.electronAPI?.scanEmptyDirsAndBrokenShortcuts?.();
      if (res) {
        const dirs = res.emptyDirs || [];
        const links = res.brokenLinks || [];
        const scanInfo = {
          scannedShortcuts: Number(res.scannedShortcuts) || 0,
          totalShortcuts: Number(res.totalShortcuts) || 0,
          truncated: Boolean(res.truncated)
        };
        setEmptyDirs(dirs);
        setBrokenShortcuts(links);
        setShortcutScanInfo(scanInfo);
        onLog?.({
          title: 'Shortcut Scan Completed',
          type: 'success',
          message: `Found ${links.length} broken shortcut(s) and ${dirs.length} empty folder(s) (scanned ${scanInfo.scannedShortcuts}/${scanInfo.totalShortcuts} shortcuts${scanInfo.truncated ? ', truncated' : ''}).`
        });
      }
    } catch (e) {
      onLog?.({ title: 'Scan Error', type: 'error', message: e.message });
    } finally {
      setIsScanningShortcuts(false);
    }
  };

  const handleCleanShortcuts = async () => {
    const allPaths = [
      ...emptyDirs,
      ...brokenShortcuts.map(b => b.Path)
    ];
    if (allPaths.length === 0) return;

    setIsCleaningShortcuts(true);
    try {
      await runActionModal({
        title: 'Clean Orphans & Broken Shortcuts',
        subtitle: `Removing ${brokenShortcuts.length} broken shortcut(s) and ${emptyDirs.length} empty folder(s)`,
        iconName: 'shortcuts',
        mode: 'clean',
        steps: [{ id: 'orphans_all', name: `Remove ${allPaths.length} Dead Shortcuts & Empty Folders`, pendingMessage: 'Deleting orphaned items...' }],
        executor: async ({ startStep, finishStep }) => {
          startStep(0, `Purging ${allPaths.length} orphaned path(s)...`);
          try {
            const res = await window.electronAPI?.cleanEmptyDirsAndBrokenShortcuts?.(allPaths);
            if (res?.success) {
              const count = res.cleanedCount ?? allPaths.length;
              const msg = `Successfully removed ${count} broken shortcut(s) and empty folder(s).`;
              finishStep(0, {
                category: 'general',
                success: true,
                actionStatus: count > 0 ? 'CLEANED' : 'ALREADY CLEAN',
                message: msg,
                res: { freedSize: 0, freedSizeFormatted: '0 B', deletedCount: count, lockedCount: Math.max(0, allPaths.length - count) }
              });
              onLog?.({ title: 'Cleaned Orphans & Shortcuts', type: 'success', message: msg });
              setEmptyDirs([]);
              setBrokenShortcuts([]);
            } else {
              const errMsg = res?.error || 'Some shortcuts or folders could not be removed.';
              finishStep(0, { category: 'general', success: false, error: errMsg, requiresAdmin: !isAdmin });
              onLog?.({ title: 'Clean Failed', type: 'error', message: errMsg });
            }
          } catch (e) {
            finishStep(0, { category: 'general', success: false, error: e.message });
            onLog?.({ title: 'Clean Error', type: 'error', message: e.message });
          }
        }
      });
    } finally {
      setIsCleaningShortcuts(false);
    }
  };

  // 4. Large Files Scanner & Individual Permanent Deletion
  const handleScanLargeFiles = async () => {
    setIsScanningFiles(true);
    setConfirmDeletePath(null);
    onLog?.({
      title: 'Scanning Large Files (> 500 MB)',
      type: 'info',
      message: 'Inspecting user profile directories (Downloads, Videos, Documents)...'
    });

    try {
      const files = await window.electronAPI?.getLargeFiles?.(500);
      const list = files || [];
      setLargeFiles(list);
      onLog?.({
        title: 'Large Files Scan Completed',
        type: 'success',
        message: `Found ${list.length} large file(s) occupying drive space.`
      });
    } catch (e) {
      onLog?.({ title: 'Scan Error', type: 'error', message: e.message });
    } finally {
      setIsScanningFiles(false);
    }
  };

  const handlePermanentDeleteFile = async (filePath, fileName) => {
    setDeletingPath(filePath);
    onLog?.({
      title: `Permanently Deleting File: ${fileName}`,
      type: 'info',
      message: `Bypassing Recycle Bin and removing ${filePath}...`
    });

    try {
      await runActionModal({
        title: `Permanent File Deletion: "${fileName}"`,
        subtitle: `Direct unlink (bypassing Recycle Bin): ${filePath}`,
        iconName: 'largefiles',
        mode: 'clean',
        steps: [{ id: filePath, name: fileName, pendingMessage: `Unlinking ${fileName}...` }],
        executor: async ({ startStep, finishStep }) => {
          startStep(0, `Permanently erasing "${fileName}"...`);
          try {
            const res = await window.electronAPI?.deleteFilePermanently?.(filePath);
            if (res?.success) {
              setLargeFiles(prev => prev.filter(f => f.path !== filePath));
              setDuplicateGroups(prev =>
                prev
                  .map(g => ({ ...g, files: g.files.filter(f => f.path !== filePath) }))
                  .filter(g => g.files.length > 1)
              );
              setConfirmDeletePath(null);
              const bytesFreed = Math.round((res.freedMB || 0) * 1024 * 1024);
              const msg = `Permanently erased "${fileName}" and reclaimed ${res.freedMB || 0} MB directly to free space.`;
              finishStep(0, {
                category: 'general',
                success: true,
                actionStatus: 'CLEANED',
                message: msg,
                res: { freedSize: bytesFreed, freedSizeFormatted: `${res.freedMB || 0} MB`, deletedCount: 1, lockedCount: 0 }
              });
              onLog?.({ title: 'File Permanently Deleted', type: 'success', message: msg });
            } else {
              const errMsg = res?.error || 'Could not delete file. It may be locked by another process.';
              finishStep(0, { category: 'general', success: false, error: errMsg, requiresAdmin: !isAdmin });
              onLog?.({ title: 'Permanent Deletion Failed', type: 'error', message: errMsg });
            }
          } catch (e) {
            finishStep(0, { category: 'general', success: false, error: e.message });
            onLog?.({ title: 'Delete Error', type: 'error', message: e.message });
          }
        }
      });
    } finally {
      setDeletingPath(null);
    }
  };

  const handleDeleteSingleOrphan = async (targetPath, label) => {
    try {
      const res = await window.electronAPI?.cleanEmptyDirsAndBrokenShortcuts?.([targetPath]);
      if (res?.success && res.cleanedCount > 0) {
        setEmptyDirs(prev => prev.filter(d => d !== targetPath));
        setBrokenShortcuts(prev => prev.filter(b => b.Path !== targetPath));
        const msg = `Deleted "${label}" (${targetPath}).`;
        onLog?.({ title: 'Item Permanently Removed', type: 'success', message: msg });
        showToast({
          title: 'Orphan Item Removed',
          statusLabel: 'CLEANED',
          type: 'success',
          message: msg
        });
      } else {
        const errMsg = res?.error || `Could not remove "${label}".`;
        onLog?.({ title: 'Remove Failed', type: 'error', message: errMsg });
        showToast({
          title: 'Could Not Remove Orphan',
          statusLabel: 'FAILED',
          type: 'error',
          message: errMsg,
          requiresAdmin: !isAdmin
        });
      }
    } catch (e) {
      onLog?.({ title: 'Remove Error', type: 'error', message: e.message });
      showToast({
        title: 'Remove Error',
        statusLabel: 'ERROR',
        type: 'error',
        message: e.message || `Failed to remove "${label}".`
      });
    }
  };

  const handleScanDuplicates = async () => {
    setIsScanningDups(true);
    setConfirmDeletePath(null);
    onLog?.({
      title: `Scanning Duplicate Files in ${dupFolder}`,
      type: 'info',
      message: `Hashing matching-size files inside %USERPROFILE%\\${dupFolder}...`
    });

    try {
      const groups = await window.electronAPI?.findDuplicateFiles?.(dupFolder);
      const list = groups || [];
      setDuplicateGroups(list);
      onLog?.({
        title: 'Duplicate Scan Complete',
        type: 'success',
        message: `Found ${list.length} duplicate file group(s) in ${dupFolder}.`
      });
    } catch (e) {
      onLog?.({ title: 'Duplicate Scan Error', type: 'error', message: e.message });
    } finally {
      setIsScanningDups(false);
    }
  };

  // 5. Scheduler
  const loadScheduler = async () => {
    try {
      const status = await window.electronAPI?.getScheduledTaskStatus?.();
      if (status) {
        setTaskStatus(status);
        if (status.exists && status.frequency) {
          setScheduleFreq(status.frequency);
          if (status.time) setScheduleTime(status.time);
        }
      }
    } catch (e) {
      console.error(e);
    }
  };

  const handleRunTaskNow = async () => {
    setIsRunningTaskNow(true);
    try {
      const res = await window.electronAPI?.runScheduledTaskNow?.();
      if (res?.status) setTaskStatus(res.status);
      if (res?.success) {
        const sum = res.status?.lastSummary;
        const detail = sum
          ? `Swept ${sum.tempSweptItems ?? 0} temp item(s) and trimmed ${sum.trimmedProcs ?? 0} background process(es).`
          : 'Executed silent background RAM trim & temp sweep cleanly.';
        onLog?.({ title: 'Scheduled Maintenance Executed', type: 'success', message: detail });
        showToast({
          title: 'Maintenance Task Executed',
          statusLabel: 'COMPLETED',
          type: 'success',
          message: detail
        });
      } else {
        const errMsg = res?.error || 'Could not trigger scheduled maintenance task.';
        onLog?.({ title: 'Task Execution Failed', type: 'error', message: errMsg });
        showToast({
          title: 'Task Execution Failed',
          statusLabel: 'FAILED',
          type: 'error',
          message: errMsg,
          requiresAdmin: !isAdmin
        });
      }
    } catch (e) {
      showToast({
        title: 'Scheduler Error',
        statusLabel: 'ERROR',
        type: 'error',
        message: e?.message || 'Failed to run scheduled task.',
        requiresAdmin: !isAdmin
      });
    } finally {
      setIsRunningTaskNow(false);
    }
  };

  const handleCreateTask = async () => {
    if (scheduleFreq !== 'onlogon' && !/^\d{2}:\d{2}$/.test(scheduleTime || '')) {
      showToast({
        title: 'Invalid Schedule Time',
        statusLabel: 'VALIDATION',
        type: 'warning',
        message: 'Please select a valid 24-hour execution time (HH:MM) before registering.'
      });
      return;
    }
    setIsUpdatingTask(true);
    onLog?.({
      title: 'Configuring Scheduled Silent Maintenance',
      type: 'info',
      message: `Registering Windows Task Scheduler job for ${scheduleFreq} silent RAM trim & temp sweep...`
    });

    try {
      const res = await window.electronAPI?.createScheduledTask?.(scheduleFreq, scheduleTime);
      if (res?.success) {
        const msg = `Windows Task Scheduler job "SkullNeelMaintenance" registered (${scheduleFreq}${scheduleFreq !== 'onlogon' ? ` at ${scheduleTime}` : ''}).`;
        onLog?.({ title: 'Scheduled Task Activated', type: 'success', message: msg });
        showToast({
          title: 'Scheduled Maintenance Active',
          statusLabel: 'APPLIED',
          type: 'success',
          message: msg
        });
        loadScheduler();
      } else {
        const errMsg = res?.error || 'Requires Administrator privileges to register scheduled system tasks.';
        onLog?.({ title: 'Scheduled Task Failed', type: 'error', message: errMsg });
        showToast({
          title: 'Scheduled Task Failed',
          statusLabel: 'FAILED',
          type: 'error',
          message: errMsg,
          requiresAdmin: !isAdmin
        });
      }
    } catch (e) {
      onLog?.({ title: 'Scheduler Error', type: 'error', message: e.message });
      showToast({
        title: 'Scheduler Error',
        statusLabel: 'ERROR',
        type: 'error',
        message: e.message || 'Could not register scheduled task.',
        requiresAdmin: !isAdmin
      });
    } finally {
      setIsUpdatingTask(false);
    }
  };

  const handleRemoveTask = async () => {
    setIsUpdatingTask(true);
    try {
      const res = await window.electronAPI?.removeScheduledTask?.();
      if (res?.success) {
        const msg = 'Deleted automated maintenance task "SkullNeelMaintenance" from Windows Task Scheduler.';
        onLog?.({ title: 'Scheduled Task Removed', type: 'info', message: msg });
        showToast({
          title: 'Scheduled Task Removed',
          statusLabel: 'REVERTED',
          type: 'info',
          message: msg
        });
        loadScheduler();
      } else {
        const errMsg = res?.error || 'Could not delete scheduled task.';
        onLog?.({ title: 'Remove Task Failed', type: 'error', message: errMsg });
        showToast({
          title: 'Could Not Remove Task',
          statusLabel: 'FAILED',
          type: 'error',
          message: errMsg,
          requiresAdmin: !isAdmin
        });
      }
    } catch (e) {
      onLog?.({ title: 'Scheduler Error', type: 'error', message: e.message });
      showToast({
        title: 'Scheduler Error',
        statusLabel: 'ERROR',
        type: 'error',
        message: e.message || 'Could not delete scheduled task.',
        requiresAdmin: !isAdmin
      });
    } finally {
      setIsUpdatingTask(false);
    }
  };

  const filteredApps = apps.filter(a => {
    if (!a || typeof a !== 'object') return false;
    const q = (appSearch || '').toLowerCase();
    return (a.name || '').toLowerCase().includes(q) ||
      (a.publisher || '').toLowerCase().includes(q);
  });

  const filteredOutdatedApps = outdatedApps.filter(pkg => {
    if (!pkg || typeof pkg !== 'object') return false;
    const q = (wingetSearch || '').toLowerCase();
    return (pkg.name || '').toLowerCase().includes(q) ||
      (pkg.id || '').toLowerCase().includes(q);
  });
  const safeUpdatableCount = outdatedApps.filter(p => !p.protected).length;

  const allUtilityTabs = [
    { id: 'wifi', label: 'Wi-Fi Keys', icon: 'wifi', badge: `${wifiData.savedNetworks.length} SAVED` },
    { id: 'uninstaller', label: 'App Uninstaller', icon: 'uninstaller', badge: `${apps.length} APPS` },
    { id: 'updates', label: 'App Updates (Winget)', icon: 'updates', badge: wingetHasScanned ? `${outdatedApps.length} UPDATES` : 'WINGET' },
    { id: 'largefiles', label: 'Large Files', icon: 'largefiles', badge: largeFiles.length > 0 ? `${largeFiles.length}` : '>500MB' },
    { id: 'duplicates', label: 'Duplicate Hunter', icon: 'duplicates', badge: duplicateGroups.length > 0 ? `${duplicateGroups.length} SETS` : 'MD5' },
    { id: 'shortcuts', label: 'Orphans & Links', icon: 'shortcuts', badge: (brokenShortcuts.length + emptyDirs.length) > 0 ? `${brokenShortcuts.length + emptyDirs.length}` : 'READY' },
    { id: 'scheduler', label: 'Maintenance Scheduler', icon: 'scheduler', badge: taskStatus.exists ? 'ACTIVE' : 'STANDBY' }
  ];

  const modeTabs =
    sectionMode === 'storage'
      ? allUtilityTabs.filter(t => ['largefiles', 'duplicates', 'shortcuts'].includes(t.id))
      : sectionMode === 'apps'
      ? allUtilityTabs.filter(t => ['uninstaller', 'updates', 'scheduler'].includes(t.id))
      : sectionMode === 'wifi'
      ? allUtilityTabs.filter(t => t.id === 'wifi')
      : allUtilityTabs;

  const sectionMeta =
    sectionMode === 'storage'
      ? {
          icon: 'largefiles',
          title: 'Storage Analyzer & File Tools',
          badge: 'DISK UTILITIES',
          desc: 'Hunt >500 MB oversized files, bit-identical MD5 duplicates, dead shortcuts, and orphan directories.'
        }
      : sectionMode === 'apps'
      ? {
          icon: 'tools',
          title: 'Applications & Automated Maintenance',
          badge: '3 UTILITIES',
          desc: 'Deep application uninstaller, Winget silent package updates, and Windows Task Scheduler silent maintenance.'
        }
      : {
          icon: 'tools',
          title: 'Advanced System & Hardware Tools',
          badge: '7 UTILITIES',
          desc: 'Saved Wi-Fi key viewer, deep application uninstaller, Winget app updater, orphan sweeper, large file eraser, duplicate hunter, and scheduled maintenance.'
        };

  return (
    <div className="w-full max-w-[104rem] mx-auto space-y-5 lg:space-y-6 font-sans">
      {!embedded && (
        <>
          {/* Header Bar */}
          <div className="flex items-center justify-between border-b border-white/[0.08] pb-4">
            <div className="flex items-center space-x-3">
              <ForgedIcon name={sectionMeta.icon} size={36} active />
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

      {/* 1. WI-FI KEY REVEALER TAB */}
      {activeSubTab === 'wifi' && (
        <div className="space-y-4">
          <div className="chrono-plate rounded-2xl p-5 shadow-2xl space-y-4 border-t border-t-cyan-500/40">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-white/[0.08] pb-3">
              <div className="flex items-center space-x-3">
                <ForgedIcon name="wifi" size={30} active />
                <div>
                  <h3 className="text-xs font-extrabold text-white uppercase tracking-wider font-sans">
                    Wi-Fi Signal Analyzer & Saved Key Viewer
                  </h3>
                  <p className="text-xs text-slate-400">
                    Active interface: <strong className="text-white font-mono">{wifiData.currentSsid}</strong> • Signal: <strong className="text-emerald-400 font-mono">{wifiData.signalQuality}</strong>
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={() => loadWifi(true)}
                disabled={isWifiLoading}
                className="flex items-center space-x-1.5 px-3 py-1.5 rounded-xl chrono-btn-subtle text-xs font-mono font-bold text-slate-300 transition cursor-pointer self-start sm:self-auto"
              >
                <RefreshCw aria-hidden="true" className={`w-3.5 h-3.5 ${isWifiLoading ? 'animate-spin text-[#ff5500]' : ''}`} />
                <span>REFRESH NETWORKS</span>
              </button>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 2xl:grid-cols-3 gap-3">
              {wifiData.savedNetworks.length === 0 ? (
                <div className="chrono-well p-6 rounded-xl text-center text-xs text-slate-500 font-mono col-span-2">
                  No saved Wi-Fi profiles detected on this computer.
                </div>
              ) : (
                wifiData.savedNetworks.map((net) => {
                  const hasFetchedKey = Object.prototype.hasOwnProperty.call(revealedKeys, net.ssid);
                  const isVisible = Boolean(hasFetchedKey && visibleKeys[net.ssid]);
                  const isRevealing = revealingSsid === net.ssid;
                  const rowError = wifiKeyErrors[net.ssid];
                  const rowCopyState = copyStatus && copyStatus.ssid === net.ssid ? copyStatus : null;

                  return (
                    <div 
                      key={net.ssid} 
                      className={`p-4 rounded-xl border transition flex flex-col justify-between space-y-3 ${
                        net.isCurrent 
                          ? 'chrono-plate border-emerald-500/50 shadow-[0_0_12px_rgba(16,185,129,0.15)]' 
                          : 'chrono-well border-white/[0.08]'
                      }`}
                    >
                      <div className="flex items-start justify-between">
                        <div>
                          <div className="flex items-center space-x-2">
                            <span className="font-extrabold text-white text-xs font-mono">{net.ssid}</span>
                            {net.isCurrent && (
                              <span className="text-[9px] bg-emerald-950 text-emerald-400 border border-emerald-800 px-1.5 py-0.2 rounded font-mono font-bold">
                                CONNECTED
                              </span>
                            )}
                          </div>
                          <span className="text-[10px] text-slate-500 font-mono block mt-0.5">
                            Auth: {net.auth} ({net.cipher}){net.signal && net.signal !== 'N/A' ? ` • Signal: ${net.signal}` : ''}
                          </span>
                        </div>
                        <Key aria-hidden="true" className="w-4 h-4 text-slate-500" />
                      </div>

                      <div className="space-y-1.5">
                        <div className="chrono-well p-2.5 rounded-xl flex items-center justify-between gap-2 font-mono text-xs">
                          <span className="text-slate-300 select-all font-bold truncate">
                            {isVisible ? revealedKeys[net.ssid] : '••••••••••••'}
                          </span>

                          <div className="flex items-center space-x-1.5 shrink-0">
                            <button
                              type="button"
                              onClick={() => toggleRevealKey(net.ssid)}
                              disabled={isRevealing}
                              className="min-w-7 min-h-7 px-2 py-1 rounded chrono-btn-subtle text-[10px] font-mono font-bold text-slate-300 hover:text-white inline-flex items-center space-x-1 transition cursor-pointer"
                            >
                              {isRevealing ? (
                                <Loader2 aria-hidden="true" className="w-3 h-3 animate-spin" />
                              ) : isVisible ? (
                                <EyeOff aria-hidden="true" className="w-3 h-3" />
                              ) : (
                                <Eye aria-hidden="true" className="w-3 h-3" />
                              )}
                              <span>{isVisible ? 'Hide Key' : 'Reveal Key'}</span>
                            </button>
                            <span className="relative inline-flex items-center">
                              <button
                                type="button"
                                onClick={() => copyPassword(net.ssid)}
                                data-copied={rowCopyState?.ok ? '' : undefined}
                                data-failed={rowCopyState && !rowCopyState.ok ? '' : undefined}
                                className="min-w-7 min-h-7 p-1.5 rounded hover:bg-white/10 text-slate-400 hover:text-white inline-flex items-center justify-center transition cursor-pointer"
                                aria-label={`Copy Wi-Fi key for ${net.ssid}`}
                                title={`Copy Wi-Fi key for ${net.ssid}`}
                              >
                                {rowCopyState?.ok ? (
                                  <Check aria-hidden="true" className="w-3.5 h-3.5 text-emerald-400" />
                                ) : (
                                  <Copy aria-hidden="true" className="w-3.5 h-3.5" />
                                )}
                              </button>
                              <span
                                role="status"
                                className={`ml-1 text-[10px] font-mono transition-opacity ${
                                  rowCopyState
                                    ? (rowCopyState.ok ? 'opacity-100 text-emerald-400' : 'opacity-100 text-rose-400')
                                    : 'opacity-0 pointer-events-none w-0 overflow-hidden'
                                }`}
                              >
                                {rowCopyState ? rowCopyState.label : ''}
                              </span>
                            </span>
                          </div>
                        </div>
                        {rowError && (
                          <p className="text-[10px] font-mono text-rose-400 px-1">{rowError}</p>
                        )}
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        </div>
      )}

      {/* 2. APPLICATION UNINSTALLER TAB */}
      {activeSubTab === 'uninstaller' && (
        <div className="space-y-4">
          <div className="chrono-plate rounded-2xl p-5 shadow-2xl space-y-4 border-t border-t-[#ff5500]/40">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-white/[0.08] pb-3">
              <div>
                <h3 className="text-xs font-extrabold text-white uppercase tracking-wider font-sans">
                  Deep Application Uninstaller & Residue Sweeper
                </h3>
                <p className="text-xs text-slate-400">
                  {apps.length} programs registered in Windows registry.
                </p>
              </div>

              <div className="flex items-center space-x-2">
                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-slate-500 absolute left-3 top-2.5" />
                  <input
                    type="text"
                    value={appSearch}
                    onChange={(e) => setAppSearch(e.target.value)}
                    placeholder="Search apps..."
                    className="bg-[#07090e] border border-[#1b2230] rounded-xl pl-8 pr-3 py-1.5 text-xs text-white focus:outline-none focus:border-[#ff5500] font-mono"
                  />
                </div>

                <button
                  onClick={() => loadApps(true)}
                  disabled={isAppsLoading}
                  className="p-2 rounded-xl chrono-btn-subtle text-slate-400 hover:text-white transition cursor-pointer"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${isAppsLoading ? 'animate-spin text-[#ff5500]' : ''}`} />
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 xl:grid-cols-2 gap-2.5 max-h-[54vh] overflow-y-auto pr-1">
              {filteredApps.length === 0 ? (
                <div className="chrono-well p-6 text-center text-xs text-slate-500 font-mono rounded-xl xl:col-span-2">
                  No matching applications found.
                </div>
              ) : (
                filteredApps.map((app, i) => {
                  const appKey = getAppKey(app);
                  const iconUrl = appIcons[appKey];
                  const isStore = app.sourceType === 'appx';
                  const isMsi = !isStore && app.windowsInstaller;

                  return (
                    <div key={`${appKey}-${i}`} className="chrono-list-row chrono-well p-3 rounded-xl flex items-center justify-between gap-3 hover:border-white/15 transition">
                      {/* Left: Distinguishable App Logo / Monogram Pedestal + App Info */}
                      <div className="flex items-center space-x-3 min-w-0 flex-1">
                        <div
                          className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 overflow-hidden border shadow-[inset_0_1px_0_rgba(255,255,255,0.12),0_4px_12px_rgba(0,0,0,0.65)] ${
                            iconUrl
                              ? 'bg-black/55 border-white/15 p-1.5'
                              : isStore
                              ? 'bg-gradient-to-br from-cyan-500/20 to-teal-950/60 border-cyan-500/35 text-cyan-300'
                              : isMsi
                              ? 'bg-gradient-to-br from-sky-500/20 to-slate-900 border-sky-500/35 text-sky-300'
                              : 'bg-gradient-to-br from-[#ff5500]/20 to-slate-900 border-[#ff5500]/35 text-[#ff7733]'
                          }`}
                        >
                          {iconUrl ? (
                            <img
                              src={iconUrl}
                              alt=""
                              className="w-full h-full object-contain drop-shadow-[0_2px_6px_rgba(0,0,0,0.7)]"
                            />
                          ) : (
                            <span className="font-mono font-extrabold text-xs tracking-wider">
                              {getAppMonogram(app.name)}
                            </span>
                          )}
                        </div>

                        <div className="space-y-0.5 min-w-0 flex-1">
                          <div className="flex items-center space-x-2">
                            <span className="text-xs font-bold text-white truncate">{app.name}</span>
                            <span className={`text-[9px] font-mono font-bold px-1.5 py-0.5 rounded border shrink-0 ${
                              isStore
                                ? 'bg-cyan-950/60 border-cyan-500/35 text-cyan-300'
                                : isMsi
                                ? 'bg-sky-950/60 border-sky-500/35 text-sky-300'
                                : 'bg-white/5 border-white/10 text-slate-300'
                            }`}>
                              {isStore ? 'STORE' : isMsi ? 'MSI' : 'EXE'}
                            </span>
                          </div>
                          <div className="text-[10px] text-slate-400 font-mono truncate">
                            {(() => {
                              const metaParts = [];
                              if (app.publisher && app.publisher !== 'Unknown') metaParts.push(app.publisher);
                              if (app.version) metaParts.push(`v${app.version}`);
                              return metaParts.length > 0 ? <span>{metaParts.join(' • ')}</span> : <span>Registered Application</span>;
                            })()}
                            {app.sizeMB > 0 && <span className="text-[#ff5500] font-bold"> • {app.sizeMB} MB</span>}
                            {app.inferredInstallDir && <span className="text-slate-500"> • {app.inferredInstallDir}</span>}
                          </div>
                        </div>
                      </div>

                      {/* Right: Action Button */}
                      <button
                        onClick={() => handleUninstall(app)}
                        className="px-3 py-1.5 rounded-xl chrono-btn-subtle text-rose-400 hover:text-white hover:border-rose-500/50 text-xs font-mono font-bold transition flex items-center space-x-1.5 cursor-pointer shrink-0"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        <span>UNINSTALL</span>
                      </button>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        </div>
      )}

      {/* 2b. APP UPDATES (WINGET) TAB */}
      {activeSubTab === 'updates' && (
        <div className="space-y-4">
          <div className="chrono-plate rounded-2xl p-5 shadow-2xl space-y-4 border-t border-t-cyan-500/40">
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 border-b border-white/[0.08] pb-3">
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <h3 id="winget-updates-caption" className="text-xs font-extrabold text-white uppercase tracking-wider font-sans">
                    App Updates (Winget)
                  </h3>
                  {wingetStatus.version && (
                    <span className="text-[10px] font-mono font-bold px-2 py-0.5 rounded-full bg-cyan-950/60 border border-cyan-500/40 text-cyan-300">
                      WINGET {wingetStatus.version}
                    </span>
                  )}
                  {wingetHasScanned && (
                    <span className="text-[10px] font-mono font-bold px-2 py-0.5 rounded-full bg-[#ff5500]/15 border border-[#ff5500]/40 text-[#ff7029]">
                      {outdatedApps.length} OUTDATED
                    </span>
                  )}
                </div>
                <p className="text-xs text-slate-400 mt-0.5">
                  Scans outdated applications via Windows Package Manager (winget.exe). Anti-cheat and game launcher packages are protected automatically.
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-slate-500 absolute left-3 top-2.5" />
                  <input
                    type="text"
                    value={wingetSearch}
                    onChange={(e) => setWingetSearch(e.target.value)}
                    aria-label="Filter outdated Winget packages"
                    placeholder="Filter packages..."
                    className="bg-[#07090e] border border-[#1b2230] rounded-xl pl-8 pr-3 py-1.5 text-xs text-white focus:outline-none focus:border-[#ff5500] font-mono"
                  />
                </div>

                <button
                  type="button"
                  onClick={handleScanWinget}
                  disabled={isScanningWinget || Boolean(updatingWingetId)}
                  className="px-4 py-2 rounded-xl chrono-btn-subtle text-xs font-mono font-bold text-slate-200 transition cursor-pointer flex items-center space-x-1.5 disabled:opacity-50"
                >
                  {isScanningWinget ? <Loader2 className="w-3.5 h-3.5 animate-spin text-[#ff5500]" /> : <RefreshCw className="w-3.5 h-3.5" />}
                  <span>{isScanningWinget ? 'SCANNING...' : 'SCAN UPDATES'}</span>
                </button>

                {safeUpdatableCount > 0 && (
                  <button
                    type="button"
                    onClick={handleUpdateAllSafeWinget}
                    disabled={isScanningWinget || Boolean(updatingWingetId)}
                    className="px-4 py-2 rounded-xl chrono-btn text-xs font-mono font-bold uppercase tracking-wider transition cursor-pointer flex items-center space-x-1.5 disabled:opacity-50"
                  >
                    <ArrowUpCircle className="w-3.5 h-3.5" />
                    <span>UPDATE ALL SAFE ({safeUpdatableCount})</span>
                  </button>
                )}
              </div>
            </div>

            {wingetStatus.available === false && (
              <div className="chrono-well p-4 rounded-xl border border-amber-500/40 bg-amber-950/20 flex items-start space-x-3 text-xs">
                <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                <div>
                  <div className="font-bold text-amber-300">Windows Package Manager (winget.exe) Not Available</div>
                  <div className="text-slate-300 mt-0.5">{wingetStatus.error || 'Install Microsoft App Installer from Microsoft Store to enable Winget scanning.'}</div>
                </div>
              </div>
            )}

            {wingetError && wingetStatus.available !== false && (
              <div className="chrono-well p-3 rounded-xl border border-rose-500/40 bg-rose-950/25 text-xs font-mono text-rose-200">
                {wingetError}
              </div>
            )}

            {updatingWingetId && wingetProgress && (
              <div className="chrono-well p-3.5 rounded-xl border border-[#ff5500]/50 space-y-2 font-mono text-xs">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center space-x-2 min-w-0">
                    <Loader2 className="w-3.5 h-3.5 animate-spin text-[#ff661a] shrink-0" />
                    <span className="text-white font-bold truncate">
                      {wingetProgress.id}: {wingetProgress.line || wingetProgress.stage}
                    </span>
                  </div>
                  <div className="flex items-center space-x-2 shrink-0">
                    {typeof wingetProgress.percent === 'number' && (
                      <span className="text-[#ff7029] font-bold">{wingetProgress.percent}%</span>
                    )}
                    <button
                      type="button"
                      onClick={handleAbortWinget}
                      className="px-2.5 py-1 rounded-lg bg-rose-950/70 hover:bg-rose-600 border border-rose-500/45 text-rose-200 hover:text-white text-[10px] font-bold cursor-pointer flex items-center space-x-1"
                    >
                      <X className="w-3 h-3" />
                      <span>ABORT</span>
                    </button>
                  </div>
                </div>
                {typeof wingetProgress.percent === 'number' && (
                  <div className="w-full h-1.5 rounded-full bg-black/75 overflow-hidden">
                    <div
                      className="h-full bg-gradient-to-r from-[#ff5500] to-[#ff8533] transition-all duration-200"
                      style={{ width: `${Math.max(4, wingetProgress.percent)}%` }}
                    />
                  </div>
                )}
              </div>
            )}

            {!wingetHasScanned ? (
              <div className="chrono-well p-8 rounded-xl text-center text-xs text-slate-400 font-mono">
                Click SCAN UPDATES above to detect outdated packages installed on Windows.
              </div>
            ) : filteredOutdatedApps.length === 0 ? (
              <div className="chrono-well p-8 rounded-xl text-center text-xs text-emerald-300 font-mono">
                {outdatedApps.length === 0 ? 'All detected Winget packages are up to date.' : 'No packages match your filter.'}
              </div>
            ) : (
              <div
                tabIndex={0}
                role="region"
                aria-labelledby="winget-updates-caption"
                className="chrono-well rounded-xl overflow-auto max-h-[54vh] border border-white/[0.06]"
              >
                <table className="w-full text-left border-collapse text-xs">
                  <caption className="sr-only">Outdated Winget packages and update actions</caption>
                  <thead className="sticky top-0 z-10 bg-[#0b0f17]/95 backdrop-blur border-b border-white/10 text-[10px] font-mono uppercase tracking-wider text-slate-400">
                    <tr>
                      <th scope="col" className="px-4 py-3 font-bold">Application</th>
                      <th scope="col" className="px-4 py-3 font-bold">Package ID</th>
                      <th scope="col" className="px-4 py-3 font-bold">Installed</th>
                      <th scope="col" className="px-4 py-3 font-bold">Available</th>
                      <th scope="col" className="px-4 py-3 font-bold text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/[0.06]">
                    {filteredOutdatedApps.map((pkg) => {
                      const isUpdatingThis = updatingWingetId === pkg.id;
                      return (
                        <tr key={pkg.id} className="hover:bg-white/[0.02] transition">
                          <th scope="row" className="px-4 py-3 font-sans font-bold text-white align-middle">
                            <div className="flex items-center space-x-2">
                              <span className="truncate max-w-[260px]" title={pkg.name}>{pkg.name}</span>
                              {pkg.protected && (
                                <span className="inline-flex items-center space-x-1 text-[9px] font-mono font-bold px-2 py-0.5 rounded-full bg-amber-950/70 border border-amber-500/45 text-amber-300 shrink-0">
                                  <ShieldAlert className="w-2.5 h-2.5" />
                                  <span>PROTECTED</span>
                                </span>
                              )}
                            </div>
                          </th>
                          <td className="px-4 py-3 font-mono text-[11px] text-slate-300 align-middle">{pkg.id}</td>
                          <td className="px-4 py-3 font-mono text-[11px] text-slate-400 align-middle">{pkg.version}</td>
                          <td className="px-4 py-3 font-mono text-[11px] text-emerald-300 font-bold align-middle">{pkg.available}</td>
                          <td className="px-4 py-3 text-right align-middle">
                            {pkg.protected ? (
                              <span className="text-[10px] font-mono text-amber-300/80">
                                Anti-Cheat / Launcher Guard
                              </span>
                            ) : (
                              <div className="inline-flex items-center space-x-1.5">
                                <button
                                  type="button"
                                  aria-label={`Update ${pkg.name} silently`}
                                  onClick={() => handleUpdateWingetPackage(pkg, false)}
                                  disabled={Boolean(updatingWingetId)}
                                  className="px-3 py-1.5 rounded-xl chrono-btn text-[11px] font-mono font-bold transition inline-flex items-center space-x-1 cursor-pointer disabled:opacity-50"
                                >
                                  {isUpdatingThis ? <Loader2 className="w-3 h-3 animate-spin" /> : <ArrowUpCircle className="w-3 h-3" />}
                                  <span>UPDATE</span>
                                </button>
                                <button
                                  type="button"
                                  aria-label={`Update ${pkg.name} interactively`}
                                  onClick={() => handleUpdateWingetPackage(pkg, true)}
                                  disabled={Boolean(updatingWingetId)}
                                  className="px-2.5 py-1.5 rounded-xl chrono-btn-subtle text-[10px] font-mono font-bold text-slate-300 hover:text-white transition cursor-pointer disabled:opacity-50"
                                >
                                  INTERACTIVE
                                </button>
                              </div>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* 3. BROKEN SHORTCUTS & ORPHAN DIRECTORIES TAB */}
      {activeSubTab === 'shortcuts' && (
        <div className="space-y-4">
          <div className="chrono-plate rounded-2xl p-5 shadow-2xl space-y-4 border-t border-t-amber-500/40">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-white/[0.08] pb-3">
              <div>
                <h3 className="text-xs font-extrabold text-white uppercase tracking-wider font-sans">
                  Broken Shortcuts & Orphan Empty Folder Sweeper
                </h3>
                <p className="text-xs text-slate-400">
                  Scans Desktop and Start Menu for dead .lnk files and Temp for empty folders.
                  {shortcutScanInfo.totalShortcuts > 0 && (
                    <span className="ml-2 font-mono text-[11px] text-amber-300">
                      Scanned {shortcutScanInfo.scannedShortcuts}/{shortcutScanInfo.totalShortcuts} shortcuts{shortcutScanInfo.truncated ? ' (capped)' : ''}.
                    </span>
                  )}
                </p>
              </div>

              <div className="flex items-center space-x-2">
                <button
                  onClick={handleScanShortcuts}
                  disabled={isScanningShortcuts}
                  className="px-4 py-2 rounded-xl chrono-btn-subtle text-xs font-mono font-bold text-slate-200 transition cursor-pointer flex items-center space-x-1.5"
                >
                  {isScanningShortcuts ? <Loader2 className="w-3.5 h-3.5 animate-spin text-[#ff5500]" /> : <Search className="w-3.5 h-3.5" />}
                  <span>{isScanningShortcuts ? 'SCANNING...' : 'SCAN ORPHANS'}</span>
                </button>

                {(emptyDirs.length > 0 || brokenShortcuts.length > 0) && (
                  <button
                    onClick={handleCleanShortcuts}
                    disabled={isCleaningShortcuts}
                    className="px-4 py-2 rounded-xl chrono-btn text-xs font-mono font-bold uppercase tracking-wider transition cursor-pointer flex items-center space-x-1.5"
                  >
                    {isCleaningShortcuts ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Trash2 className="w-3.5 h-3.5" />}
                    <span>CLEAN ALL ({emptyDirs.length + brokenShortcuts.length})</span>
                  </button>
                )}
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-2">
                <span className="text-[10px] font-mono font-bold text-slate-500 uppercase tracking-widest block">
                  BROKEN SHORTCUTS ({brokenShortcuts.length})
                </span>
                <div className="chrono-well p-3 rounded-xl max-h-[52vh] overflow-y-auto space-y-2 font-mono text-xs">
                  {brokenShortcuts.length === 0 ? (
                    <div className="text-slate-500 text-center py-4">No broken shortcuts detected.</div>
                  ) : (
                    brokenShortcuts.map((b, i) => (
                      <div key={b.Path || i} className="border-b border-white/5 pb-2 flex items-center justify-between gap-2">
                        <div className="min-w-0 flex-1">
                          <div className="font-bold text-rose-300 truncate">{b.Name}</div>
                          <div className="text-[10px] text-slate-500 truncate" title={b.Target}>Target: {b.Target}</div>
                        </div>
                        <button
                          onClick={() => handleDeleteSingleOrphan(b.Path, b.Name)}
                          title="Permanently delete broken shortcut"
                          className="p-1.5 rounded-lg bg-rose-950/60 hover:bg-rose-600 border border-rose-500/40 text-rose-300 hover:text-white transition cursor-pointer shrink-0"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    ))
                  )}
                </div>
              </div>

              <div className="space-y-2">
                <span className="text-[10px] font-mono font-bold text-slate-500 uppercase tracking-widest block">
                  EMPTY ORPHAN DIRECTORIES ({emptyDirs.length})
                </span>
                <div className="chrono-well p-3 rounded-xl max-h-[52vh] overflow-y-auto space-y-1.5 font-mono text-xs">
                  {emptyDirs.length === 0 ? (
                    <div className="text-slate-500 text-center py-4">No empty directories found.</div>
                  ) : (
                    emptyDirs.map((d, i) => (
                      <div key={d || i} className="flex items-center justify-between gap-2 border-b border-white/5 pb-1.5">
                        <span className="text-[11px] text-slate-300 truncate" title={d}>
                          {d}
                        </span>
                        <button
                          onClick={() => handleDeleteSingleOrphan(d, d.split('\\').pop() || d)}
                          title="Permanently delete empty directory"
                          className="p-1.5 rounded-lg bg-rose-950/60 hover:bg-rose-600 border border-rose-500/40 text-rose-300 hover:text-white transition cursor-pointer shrink-0"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    ))
                  )}
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* 4. LARGE FILES & SPACE VISUALIZER */}
      {activeSubTab === 'largefiles' && (
        <div className="space-y-4">
          <div className="chrono-plate rounded-2xl p-5 shadow-2xl space-y-4 border-t border-t-purple-500/40">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-white/[0.08] pb-3">
              <div>
                <div className="flex items-center space-x-2">
                  <h3 className="text-xs font-extrabold text-white uppercase tracking-wider font-sans">
                    Large File & Drive Space Visualizer
                  </h3>
                  {largeFiles.length > 0 && (
                    <span className="chrono-badge bg-[#ff5500]/15 text-[#ff661a] border border-[#ff5500]/40 font-mono">
                      {(largeFiles.reduce((s, f) => s + (f.sizeMB || 0), 0) / 1024).toFixed(2)} GB TOTAL
                    </span>
                  )}
                </div>
                <p className="text-xs text-slate-400">
                  Finds large files (&gt; 500 MB) across user profile folders. Permanent deletion bypasses the Recycle Bin.
                </p>
              </div>

              <button
                onClick={handleScanLargeFiles}
                disabled={isScanningFiles}
                className="px-4 py-2 rounded-xl chrono-btn text-xs font-mono font-bold uppercase tracking-wider transition cursor-pointer flex items-center space-x-1.5 shrink-0"
              >
                {isScanningFiles ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <HardDrive className="w-3.5 h-3.5" />}
                <span>{isScanningFiles ? 'SCANNING STORAGE...' : 'SCAN LARGE FILES'}</span>
              </button>
            </div>

            <div className="grid grid-cols-1 2xl:grid-cols-2 gap-3 max-h-[56vh] overflow-y-auto pr-1">
              {largeFiles.length === 0 ? (
                <div className="chrono-well p-6 text-center text-xs text-slate-400 font-mono rounded-xl 2xl:col-span-2">
                  Click Scan Large Files above to discover files larger than 500 MB.
                </div>
              ) : (
                largeFiles.map((file) => {
                  const isConfirming = confirmDeletePath === file.path;
                  const isDeleting = deletingPath === file.path;

                  return (
                    <div
                      key={file.path}
                      className={`chrono-well p-3.5 rounded-xl flex flex-col sm:flex-row sm:items-center justify-between gap-3 transition ${
                        isConfirming ? 'border-rose-500/70 bg-rose-950/20' : 'hover:border-white/20'
                      }`}
                    >
                      <div className="min-w-0 flex-1 space-y-0.5">
                        <div className="text-xs font-bold text-white truncate">{file.name}</div>
                        <div className="text-[10px] text-slate-400 font-mono truncate select-all" title={file.path}>
                          {file.path}
                        </div>
                      </div>

                      <div className="flex items-center space-x-2 shrink-0 self-end sm:self-center">
                        <span className="font-mono text-xs font-bold text-[#ff661a] bg-[#ff5500]/10 px-2.5 py-1.5 rounded-lg border border-[#ff5500]/35">
                          {file.sizeMB >= 1024 ? `${(file.sizeMB / 1024).toFixed(2)} GB (${file.sizeMB} MB)` : `${file.sizeMB} MB`}
                        </span>

                        {!isConfirming ? (
                          <>
                            <button
                              onClick={() => window.electronAPI?.showItemInFolder?.(file.path)}
                              title="Show file in Windows Explorer"
                              className="p-2 rounded-lg chrono-btn-subtle text-slate-300 hover:text-white transition cursor-pointer"
                            >
                              <ExternalLink className="w-3.5 h-3.5" />
                            </button>

                            <button
                              onClick={() => setConfirmDeletePath(file.path)}
                              disabled={Boolean(deletingPath)}
                              title="Permanently delete this file (bypasses Recycle Bin)"
                              className="px-3 py-1.5 rounded-lg bg-rose-950/70 hover:bg-rose-600 border border-rose-500/50 text-rose-300 hover:text-white text-xs font-mono font-bold transition flex items-center space-x-1.5 cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                              <span>PERMANENT DELETE</span>
                            </button>
                          </>
                        ) : (
                          <div className="flex items-center space-x-1.5 animate-in fade-in duration-150">
                            <button
                              onClick={() => handlePermanentDeleteFile(file.path, file.name)}
                              disabled={isDeleting}
                              className="px-3 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-500 border border-rose-400 text-white text-xs font-mono font-extrabold uppercase transition flex items-center space-x-1.5 shadow-[0_0_16px_rgba(244,63,94,0.45)] cursor-pointer"
                            >
                              {isDeleting ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <AlertTriangle className="w-3.5 h-3.5" />}
                              <span>{isDeleting ? 'DELETING...' : 'CONFIRM DELETE'}</span>
                            </button>
                            <button
                              onClick={() => setConfirmDeletePath(null)}
                              disabled={isDeleting}
                              className="p-1.5 rounded-lg chrono-btn-subtle text-slate-300 hover:text-white transition cursor-pointer"
                              title="Cancel"
                            >
                              <X className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        </div>
      )}

      {/* 4B. DUPLICATE FILE HUNTER */}
      {activeSubTab === 'duplicates' && (
        <div className="space-y-4">
          <div className="chrono-plate rounded-2xl p-5 shadow-2xl space-y-4 border-t border-t-amber-500/40">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-white/[0.08] pb-3">
              <div>
                <h3 className="text-xs font-extrabold text-white uppercase tracking-wider font-sans">
                  Duplicate File Hunter (MD5 Verified)
                </h3>
                <p className="text-xs text-slate-400">
                  Detects bit-for-bit duplicate files inside user profile directories so you can safely delete extra copies permanently.
                </p>
              </div>

              <div className="flex items-center space-x-2 shrink-0">
                <select
                  value={dupFolder}
                  onChange={(e) => setDupFolder(e.target.value)}
                  className="bg-[#07090e] border border-white/15 rounded-xl px-3 py-2 text-xs text-white font-mono focus:outline-none focus:border-[#ff5500]"
                >
                  <option value="Downloads">Downloads</option>
                  <option value="Documents">Documents</option>
                  <option value="Desktop">Desktop</option>
                  <option value="Pictures">Pictures</option>
                </select>

                <button
                  onClick={handleScanDuplicates}
                  disabled={isScanningDups}
                  className="px-4 py-2 rounded-xl chrono-btn text-xs font-mono font-bold uppercase tracking-wider transition cursor-pointer flex items-center space-x-1.5"
                >
                  {isScanningDups ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Copy className="w-3.5 h-3.5" />}
                  <span>{isScanningDups ? 'HASHING...' : 'FIND DUPLICATES'}</span>
                </button>
              </div>
            </div>

            <div className="space-y-3 max-h-[56vh] overflow-y-auto pr-1">
              {duplicateGroups.length === 0 ? (
                <div className="chrono-well p-6 text-center text-xs text-slate-400 font-mono rounded-xl">
                  Select a folder and click Find Duplicates above to verify identical files by MD5 hash.
                </div>
              ) : (
                duplicateGroups.map((group) => (
                  <div key={group.hash} className="chrono-well p-3.5 rounded-xl space-y-2 font-mono text-xs">
                    <div className="flex items-center justify-between border-b border-white/[0.06] pb-1.5">
                      <span className="text-[10px] text-slate-400">
                        MD5: <strong className="text-cyan-400">{group.hash.slice(0, 12)}...</strong>
                      </span>
                      <span className="text-[10px] font-bold text-[#ff661a] bg-[#ff5500]/10 px-2 py-0.5 rounded border border-[#ff5500]/30">
                        {group.files.length} COPIES • {group.sizeMB} MB EACH
                      </span>
                    </div>

                    <div className="space-y-1.5">
                      {group.files.map((f, fIdx) => {
                        const isConfirming = confirmDeletePath === f.path;
                        const isDeleting = deletingPath === f.path;
                        return (
                          <div key={f.path} className="flex items-center justify-between gap-2 bg-black/40 p-2 rounded-lg border border-white/[0.05]">
                            <div className="min-w-0 flex-1">
                              <div className="flex items-center space-x-2">
                                <span className="text-white font-bold truncate">{f.name}</span>
                                {fIdx === 0 && (
                                  <span className="text-[9px] bg-emerald-950/70 text-emerald-300 border border-emerald-500/40 px-1.5 rounded">
                                    ORIGINAL
                                  </span>
                                )}
                              </div>
                              <div className="text-[10px] text-slate-500 truncate select-all">{f.path}</div>
                            </div>

                            {!isConfirming ? (
                              <button
                                onClick={() => setConfirmDeletePath(f.path)}
                                disabled={Boolean(deletingPath)}
                                className="px-2.5 py-1 rounded-lg bg-rose-950/70 hover:bg-rose-600 border border-rose-500/50 text-rose-300 hover:text-white text-[10px] font-bold transition flex items-center space-x-1 cursor-pointer shrink-0"
                              >
                                <Trash2 className="w-3 h-3" />
                                <span>DELETE</span>
                              </button>
                            ) : (
                              <div className="flex items-center space-x-1 shrink-0">
                                <button
                                  onClick={() => handlePermanentDeleteFile(f.path, f.name)}
                                  disabled={isDeleting}
                                  className="px-2.5 py-1 rounded-lg bg-rose-600 hover:bg-rose-500 text-white text-[10px] font-extrabold transition cursor-pointer"
                                >
                                  {isDeleting ? '...' : 'CONFIRM'}
                                </button>
                                <button
                                  onClick={() => setConfirmDeletePath(null)}
                                  disabled={isDeleting}
                                  className="p-1 rounded-lg chrono-btn-subtle text-slate-300 cursor-pointer"
                                >
                                  <X className="w-3 h-3" />
                                </button>
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {/* 5. SCHEDULED TASK AUTOMATION TAB */}
      {activeSubTab === 'scheduler' && (
        <div className="space-y-4">
          <div className="chrono-plate rounded-2xl p-5 shadow-2xl space-y-4 border-t border-t-emerald-500/40">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-white/[0.08] pb-3">
              <div>
                <h3 className="text-xs font-extrabold text-white uppercase tracking-wider font-sans">
                  Automated Silent Maintenance Task
                </h3>
                <p className="text-xs text-slate-400">
                  Background Task Scheduler job that silently sweeps %TEMP% cache & trims idle RAM without any popup window. (To launch the app UI on boot, use Settings → Launch on Windows Startup.)
                </p>
              </div>

              <div className="flex items-center space-x-2">
                <span className={`text-[10px] font-mono font-bold px-2.5 py-0.5 rounded-full border ${
                  taskStatus.exists 
                    ? 'bg-emerald-950 text-emerald-300 border-emerald-500/60' 
                    : 'bg-black/60 text-slate-400 border-white/10'
                }`}>
                  {taskStatus.exists
                    ? `REGISTERED (${taskStatus.frequency === 'onlogon' ? 'AT LOGON' : `${(taskStatus.frequency || 'daily').toUpperCase()} ${taskStatus.time || ''}`.trim()})`
                    : 'NOT SCHEDULED'}
                </span>
              </div>
            </div>

            {taskStatus.exists && (
              <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5 text-[11px] font-mono bg-[#07090e]/90 border border-[#1b2230] rounded-xl p-3">
                <div>
                  <div className="text-slate-500 uppercase text-[10px]">Active Schedule</div>
                  <div className="text-emerald-300 font-bold">
                    {taskStatus.frequency === 'onlogon'
                      ? 'At System Logon'
                      : taskStatus.frequency === 'weekly'
                        ? `Weekly (Sun @ ${taskStatus.time || scheduleTime})`
                        : `Daily (@ ${taskStatus.time || scheduleTime})`}
                    {taskStatus.runLevel ? ` • ${taskStatus.runLevel}` : ''}
                  </div>
                </div>
                <div>
                  <div className="text-slate-500 uppercase text-[10px]">Last Run</div>
                  <div className="text-slate-200 font-bold">
                    {taskStatus.lastRunTime
                      ? `${new Date(taskStatus.lastRunTime).toLocaleString()} (${taskStatus.lastTaskResult === 0 ? 'Success' : `Code ${taskStatus.lastTaskResult}`})`
                      : 'Pending next trigger'}
                  </div>
                </div>
                <div>
                  <div className="text-slate-500 uppercase text-[10px]">Last Sweep / Next Run</div>
                  <div className="text-cyan-300 font-bold">
                    {taskStatus.lastSummary
                      ? `${taskStatus.lastSummary.trimmedProcs ?? 0} procs • ${taskStatus.lastSummary.tempSweptItems ?? 0} temp items`
                      : (taskStatus.nextRunTime ? new Date(taskStatus.nextRunTime).toLocaleString() : 'Next logon / schedule')}
                  </div>
                </div>
              </div>
            )}

            <div className="chrono-well p-4 rounded-xl space-y-3 font-mono text-xs">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="space-y-1">
                    <label className="text-slate-400 text-[11px]">Execution Frequency</label>
                    <select
                      value={scheduleFreq}
                      onChange={(e) => setScheduleFreq(e.target.value)}
                      className="w-full bg-[#07090e] border border-white/[0.1] rounded-xl px-3 py-2 text-white font-mono focus:outline-none focus:border-[#ff5500]"
                    >
                      <option value="daily">Daily</option>
                      <option value="weekly">Weekly (Sundays)</option>
                      <option value="onlogon">At System Logon</option>
                    </select>
                  </div>

                  <div className="space-y-1">
                    <label className="text-slate-400 text-[11px]">Scheduled Time (24-Hour)</label>
                    <input
                      type="time"
                      value={scheduleTime}
                      onChange={(e) => setScheduleTime(e.target.value)}
                      disabled={scheduleFreq === 'onlogon'}
                      className="w-full bg-[#07090e] border border-white/[0.1] rounded-xl px-3 py-2 text-white font-mono focus:outline-none focus:border-[#ff5500]"
                    />
                  </div>
                </div>

              <div className="pt-2 flex flex-wrap items-center justify-end gap-2.5">
                {taskStatus.exists && (
                  <>
                    <button
                      onClick={handleRunTaskNow}
                      disabled={isUpdatingTask || isRunningTaskNow}
                      className="px-4 py-2 rounded-xl chrono-btn-subtle text-cyan-300 hover:text-white hover:border-cyan-500/50 text-xs font-mono font-bold transition cursor-pointer"
                    >
                      {isRunningTaskNow ? 'RUNNING...' : 'RUN TASK NOW'}
                    </button>
                    <button
                      onClick={handleRemoveTask}
                      disabled={isUpdatingTask || isRunningTaskNow}
                      className="px-4 py-2 rounded-xl chrono-btn-subtle text-rose-400 hover:text-white hover:border-rose-500/50 text-xs font-mono font-bold transition cursor-pointer"
                    >
                      REMOVE TASK
                    </button>
                  </>
                )}
                <button
                  onClick={handleCreateTask}
                  disabled={isUpdatingTask || isRunningTaskNow}
                  className="px-5 py-2 rounded-xl chrono-btn text-xs font-mono font-bold uppercase tracking-wider transition cursor-pointer"
                >
                  {isUpdatingTask
                    ? 'SAVING...'
                    : (taskStatus.exists ? 'UPDATE SCHEDULE' : 'REGISTER SCHEDULED TASK')}
                </button>
              </div>
            </div>
          </div>
        </div>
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
