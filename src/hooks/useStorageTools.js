import { useState, useEffect } from 'react';
import { getTabCache, patchTabCache } from '../utils/tabDataCache';

export function useStorageTools({ sectionMode, onLog, isAdmin, runActionModal, showToast }) {
  const [emptyDirs, setEmptyDirs] = useState(() => getTabCache('tools:storage')?.emptyDirs || []);
  const [brokenShortcuts, setBrokenShortcuts] = useState(() => getTabCache('tools:storage')?.brokenShortcuts || []);
  const [shortcutScanInfo, setShortcutScanInfo] = useState(() => getTabCache('tools:storage')?.shortcutScanInfo || { scannedShortcuts: 0, totalShortcuts: 0, truncated: false });
  const [isScanningShortcuts, setIsScanningShortcuts] = useState(false);
  const [isCleaningShortcuts, setIsCleaningShortcuts] = useState(false);

  const [largeFiles, setLargeFiles] = useState(() => getTabCache('tools:storage')?.largeFiles || []);
  const [largeRootPath, setLargeRootPath] = useState(() => getTabCache('tools:storage')?.largeRootPath || '');
  const [largeMaxDepth, setLargeMaxDepth] = useState(() => getTabCache('tools:storage')?.largeMaxDepth || 6);
  const [isScanningFiles, setIsScanningFiles] = useState(false);
  const [confirmDeletePath, setConfirmDeletePath] = useState(null);
  const [deletingPath, setDeletingPath] = useState(null);

  const [dupFolder, setDupFolder] = useState(() => getTabCache('tools:storage')?.dupFolder || 'Downloads');
  const [dupMaxDepth, setDupMaxDepth] = useState(() => getTabCache('tools:storage')?.dupMaxDepth || 6);
  const [duplicateGroups, setDuplicateGroups] = useState(() => getTabCache('tools:storage')?.duplicateGroups || []);
  const [deleteMode, setDeleteMode] = useState(() => getTabCache('tools:storage')?.deleteMode || 'recycle');
  const [isScanningDups, setIsScanningDups] = useState(false);
  const [scanProgress, setScanProgress] = useState(null);

  useEffect(() => {
    const unsub = window.electronAPI?.onStorageScanProgress?.((evt) => {
      if (evt && typeof evt === 'object') setScanProgress(evt);
    });
    return () => {
      if (typeof unsub === 'function') unsub();
    };
  }, []);

  useEffect(() => {
    if (sectionMode === 'storage' || sectionMode === 'all') {
      patchTabCache('tools:storage', {
        emptyDirs,
        brokenShortcuts,
        shortcutScanInfo,
        largeFiles,
        largeRootPath,
        largeMaxDepth,
        dupFolder,
        dupMaxDepth,
        duplicateGroups,
        deleteMode
      });
    }
  }, [sectionMode, emptyDirs, brokenShortcuts, shortcutScanInfo, largeFiles, largeRootPath, largeMaxDepth, dupFolder, dupMaxDepth, duplicateGroups, deleteMode]);

  const handleAbortStorageScan = async () => {
    try {
      await window.electronAPI?.abortStorageScan?.();
      onLog?.({ title: 'Storage Scan Cancelled', type: 'warning', message: 'User aborted the active storage scan.' });
    } catch {
      // ignore abort error
    } finally {
      setIsScanningFiles(false);
      setIsScanningDups(false);
      setScanProgress(null);
    }
  };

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
    const allPaths = [...emptyDirs, ...brokenShortcuts.map(b => b.Path)];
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

  const handleDeleteSingleOrphan = async (targetPath, label) => {
    try {
      const res = await window.electronAPI?.cleanEmptyDirsAndBrokenShortcuts?.([targetPath]);
      if (res?.success && res.cleanedCount > 0) {
        setEmptyDirs(prev => prev.filter(d => d !== targetPath));
        setBrokenShortcuts(prev => prev.filter(b => b.Path !== targetPath));
        const msg = `Deleted "${label}" (${targetPath}).`;
        onLog?.({ title: 'Item Permanently Removed', type: 'success', message: msg });
        showToast({ title: 'Orphan Item Removed', statusLabel: 'CLEANED', type: 'success', message: msg });
      } else {
        const errMsg = res?.error || `Could not remove "${label}".`;
        onLog?.({ title: 'Remove Failed', type: 'error', message: errMsg });
        showToast({ title: 'Could Not Remove Orphan', statusLabel: 'FAILED', type: 'error', message: errMsg, requiresAdmin: !isAdmin });
      }
    } catch (e) {
      onLog?.({ title: 'Remove Error', type: 'error', message: e.message });
      showToast({ title: 'Remove Error', statusLabel: 'ERROR', type: 'error', message: e.message || `Failed to remove "${label}".` });
    }
  };

  const handleScanLargeFiles = async () => {
    setIsScanningFiles(true);
    setScanProgress(null);
    setConfirmDeletePath(null);
    onLog?.({
      title: 'Scanning Large Files (> 500 MB)',
      type: 'info',
      message: largeRootPath
        ? `Inspecting ${largeRootPath} (max depth ${largeMaxDepth})...`
        : `Inspecting user profile directories (max depth ${largeMaxDepth})...`
    });

    try {
      const opts = { maxDepth: largeMaxDepth };
      if (largeRootPath) opts.rootPath = largeRootPath;
      const files = await window.electronAPI?.getLargeFiles?.(500, opts);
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
      setScanProgress(null);
    }
  };

  const handleDeleteFile = async (filePath, fileName, modeOverride = null) => {
    const activeMode = (modeOverride || deleteMode) === 'permanent' ? 'permanent' : 'recycle';
    const isRecycle = activeMode === 'recycle';
    setDeletingPath(filePath);
    onLog?.({
      title: isRecycle ? `Moving to Recycle Bin: ${fileName}` : `Permanently Deleting File: ${fileName}`,
      type: 'info',
      message: isRecycle
        ? `Sending ${filePath} safely to Windows Recycle Bin...`
        : `Bypassing Recycle Bin and removing ${filePath}...`
    });

    try {
      await runActionModal({
        title: isRecycle ? `Move to Recycle Bin: "${fileName}"` : `Permanent File Deletion: "${fileName}"`,
        subtitle: isRecycle ? `Recoverable delete via Windows Recycle Bin: ${filePath}` : `Direct unlink (bypassing Recycle Bin): ${filePath}`,
        iconName: 'largefiles',
        mode: 'clean',
        steps: [{ id: filePath, name: fileName, pendingMessage: isRecycle ? `Moving ${fileName} to Recycle Bin...` : `Unlinking ${fileName}...` }],
        executor: async ({ startStep, finishStep }) => {
          startStep(0, isRecycle ? `Moving "${fileName}" to Recycle Bin...` : `Permanently erasing "${fileName}"...`);
          try {
            if (!window.electronAPI?.deleteFileSafely) {
              throw new Error('Safe deletion API (deleteFileSafely) is unavailable in this environment. Refusing permanent delete fallback.');
            }
            const res = await window.electronAPI.deleteFileSafely(filePath, { mode: activeMode });
            if (res?.success) {
              setLargeFiles(prev => prev.filter(f => f.path !== filePath));
              setDuplicateGroups(prev =>
                prev
                  .map(g => ({ ...g, files: g.files.filter(f => f.path !== filePath) }))
                  .filter(g => g.files.length > 1)
              );
              setConfirmDeletePath(null);
              const bytesFreed = Math.round((res.freedMB || 0) * 1024 * 1024);
              const msg = isRecycle
                ? `Moved "${fileName}" (${res.freedMB || 0} MB) to Windows Recycle Bin — recoverable if needed.`
                : `Permanently erased "${fileName}" and reclaimed ${res.freedMB || 0} MB directly to free space.`;
              finishStep(0, {
                category: 'general',
                success: true,
                actionStatus: isRecycle ? 'RECYCLED' : 'CLEANED',
                message: msg,
                res: { freedSize: bytesFreed, freedSizeFormatted: `${res.freedMB || 0} MB`, deletedCount: 1, lockedCount: 0 }
              });
              onLog?.({ title: isRecycle ? 'Moved to Recycle Bin' : 'File Permanently Deleted', type: 'success', message: msg });
            } else {
              const errMsg = res?.error || 'Could not remove file. It may be protected or locked by another process.';
              finishStep(0, { category: 'general', success: false, error: errMsg, requiresAdmin: !isAdmin });
              onLog?.({ title: isRecycle ? 'Recycle Bin Move Failed' : 'Permanent Deletion Failed', type: 'error', message: errMsg });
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

  const handlePermanentDeleteFile = handleDeleteFile;

  const handleScanDuplicates = async () => {
    setIsScanningDups(true);
    setScanProgress(null);
    setConfirmDeletePath(null);
    const isDrivePath = /^[A-Za-z]:\\/.test(dupFolder);
    onLog?.({
      title: `Scanning Duplicate Files in ${dupFolder}`,
      type: 'info',
      message: `Hashing matching-size files with SHA-256 inside ${isDrivePath ? dupFolder : `%USERPROFILE%\\${dupFolder}`} (depth ${dupMaxDepth})...`
    });

    try {
      const opts = { maxDepth: dupMaxDepth };
      if (isDrivePath) opts.rootPath = dupFolder;
      const groups = await window.electronAPI?.findDuplicateFiles?.(isDrivePath ? 'Downloads' : dupFolder, opts);
      const list = groups || [];
      setDuplicateGroups(list);
      onLog?.({
        title: 'Duplicate Scan Complete',
        type: 'success',
        message: `Found ${list.length} SHA-256 duplicate file group(s) in ${dupFolder}.`
      });
    } catch (e) {
      onLog?.({ title: 'Duplicate Scan Error', type: 'error', message: e.message });
    } finally {
      setIsScanningDups(false);
      setScanProgress(null);
    }
  };

  return {
    emptyDirs,
    brokenShortcuts,
    shortcutScanInfo,
    isScanningShortcuts,
    isCleaningShortcuts,
    largeFiles,
    largeRootPath,
    setLargeRootPath,
    largeMaxDepth,
    setLargeMaxDepth,
    isScanningFiles,
    confirmDeletePath,
    setConfirmDeletePath,
    deletingPath,
    dupFolder,
    setDupFolder,
    dupMaxDepth,
    setDupMaxDepth,
    duplicateGroups,
    deleteMode,
    setDeleteMode,
    isScanningDups,
    scanProgress,
    handleAbortStorageScan,
    handleScanShortcuts,
    handleCleanShortcuts,
    handleDeleteSingleOrphan,
    handleScanLargeFiles,
    handleDeleteFile,
    handlePermanentDeleteFile,
    handleScanDuplicates
  };
}
