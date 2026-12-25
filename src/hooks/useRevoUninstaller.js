import { useState, useEffect, useRef, useCallback } from 'react';

export function useRevoUninstaller({ app, isOpen, onLog }) {
  const [stage, setStage] = useState('prepare');
  const [inspectInfo, setInspectInfo] = useState(null);
  const [isInspecting, setIsInspecting] = useState(false);
  const [isClosingProcs, setIsClosingProcs] = useState(false);

  const [createCheckpoint, setCreateCheckpoint] = useState(false);
  const [scanMode, setScanMode] = useState('moderate');
  const [silentMode, setSilentMode] = useState(false);

  const [nativeResult, setNativeResult] = useState(null);
  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const [activePid, setActivePid] = useState(null);

  const [leftoverViewTab, setLeftoverViewTab] = useState('registry');
  const [registryItems, setRegistryItems] = useState([]);
  const [fileItems, setFileItems] = useState([]);
  const [verification, setVerification] = useState(null);
  const [deleteResult, setDeleteResult] = useState(null);

  const [opLogs, setOpLogs] = useState([]);
  const [logsExpanded, setLogsExpanded] = useState(true);
  const logEndRef = useRef(null);

  const appendOpLog = useCallback((phase, level, message) => {
    const time = new Date().toLocaleTimeString('en-US', { hour12: false });
    setOpLogs(prev => [...prev.slice(-180), { time, phase, level, message }]);
  }, []);

  const runInspection = useCallback(async (targetApp) => {
    setIsInspecting(true);
    appendOpLog('prepare', 'info', `Inspecting "${targetApp.name}" (${targetApp.sourceType === 'appx' ? 'Microsoft Store App' : 'Win32 Registry Entry'})...`);
    try {
      const info = await window.electronAPI?.inspectApplicationPreUninstall?.(targetApp);
      setInspectInfo(info);
      appendOpLog('prepare', 'info', `Uninstall strategy: ${(info?.strategy || 'unknown').toUpperCase()} | Binary present: ${info?.binaryExists ? 'YES' : 'NO'}`);
      if (info?.runningProcesses?.length > 0) {
        appendOpLog('prepare', 'warn', `Detected ${info.runningProcesses.length} active process(es) locking this application.`);
      }
    } catch (e) {
      appendOpLog('prepare', 'error', `Pre-uninstall inspection error: ${e.message}`);
    } finally {
      setIsInspecting(false);
    }
  }, [appendOpLog]);

  useEffect(() => {
    if (!isOpen || !app) return;
    const unsub = window.electronAPI?.onUninstallProgress?.((data) => {
      if (data?.pid) setActivePid(data.pid);
      if (data?.message) {
        appendOpLog(data.phase || 'engine', data.level || 'info', data.message);
      }
    });
    return () => {
      if (typeof unsub === 'function') unsub();
    };
  }, [isOpen, app, appendOpLog]);

  useEffect(() => {
    const id = requestAnimationFrame(() => {
      logEndRef.current?.scrollIntoView({ behavior: 'auto' });
    });
    return () => cancelAnimationFrame(id);
  }, [opLogs]);

  useEffect(() => {
    if (stage !== 'running_native') {
      setElapsedSeconds(0);
      return;
    }
    const timer = setInterval(() => {
      setElapsedSeconds(s => s + 1);
    }, 1000);
    return () => clearInterval(timer);
  }, [stage]);

  useEffect(() => {
    if (!isOpen || !app) return;
    setStage('prepare');
    setInspectInfo(null);
    setNativeResult(null);
    setActivePid(null);
    setRegistryItems([]);
    setFileItems([]);
    setVerification(null);
    setDeleteResult(null);
    setOpLogs([]);
    setLeftoverViewTab('registry');
    setCreateCheckpoint(false);
    setSilentMode(false);
    runInspection(app);
  }, [isOpen, app, runInspection]);

  const handleCloseLockingProcesses = async () => {
    const pids = (inspectInfo?.runningProcesses || []).map(p => p.pid);
    if (pids.length === 0) return;
    setIsClosingProcs(true);
    appendOpLog('prepare', 'info', `Terminating locking processes: PIDs ${pids.join(', ')}...`);
    try {
      const res = await window.electronAPI?.closeApplicationProcesses?.(pids);
      appendOpLog('prepare', 'success', `Closed ${res?.closedCount ?? 0} running process(es). Re-checking...`);
      await runInspection(app);
    } catch (e) {
      appendOpLog('prepare', 'error', `Could not terminate processes: ${e.message}`);
    } finally {
      setIsClosingProcs(false);
    }
  };

  const runLeftoverScan = async (overrideMode = scanMode) => {
    setStage('scanning');
    try {
      const scanRes = await window.electronAPI?.scanApplicationLeftovers?.(app, overrideMode);
      if (scanRes && scanRes.success === false) {
        appendOpLog('scan', 'error', `Leftover scan failed: ${scanRes.error || 'Unknown error'}`);
        onLog?.({ title: `Leftover Scan Failed: ${app.name}`, type: 'error', message: scanRes.error || 'Leftover scan returned an error.' });
        setStage('prepare');
        return;
      }
      const regs = scanRes?.registryItems || [];
      const files = scanRes?.fileItems || [];
      setRegistryItems(regs);
      setFileItems(files);
      setVerification(scanRes?.verification || null);

      if (regs.length === 0 && files.length > 0) {
        setLeftoverViewTab('files');
      } else {
        setLeftoverViewTab('registry');
      }

      setStage('review');
    } catch (e) {
      appendOpLog('scan', 'error', `Leftover scan error: ${e.message}`);
      onLog?.({ title: `Leftover Scan Error: ${app.name}`, type: 'error', message: e.message || 'Failed to scan application leftovers.' });
      setStage('prepare');
    }
  };

  const handleStartUninstall = async (skipNative = false) => {
    let checkpointCreated = false;
    const checkpointDesc = `Pre-Uninstall: ${app.name}`;

    if (createCheckpoint) {
      setStage('creating_checkpoint');
      appendOpLog('backup', 'info', `Creating Windows System Restore Point: "${checkpointDesc}"...`);
      try {
        const rp = await window.electronAPI?.createRestorePoint?.(checkpointDesc);
        if (rp?.success) {
          checkpointCreated = true;
          appendOpLog('backup', 'success', `System Restore Point captured cleanly.`);
        } else {
          appendOpLog('backup', 'warn', `Restore Point skipped/failed (${rp?.error || 'System Protection disabled or non-admin'}). Continuing...`);
        }
      } catch (e) {
        appendOpLog('backup', 'warn', `Restore Point error: ${e.message}. Continuing...`);
      }
    } else {
      appendOpLog('backup', 'info', 'Optional System Restore Point skipped by user choice.');
    }

    if (skipNative) {
      appendOpLog('native', 'warn', 'Skipping native uninstaller — running direct Revo Leftover Scanner.');
      setNativeResult({ skippedNative: true, exitCode: null });
      await runLeftoverScan(scanMode);
      return;
    }

    setStage('running_native');
    try {
      const res = await window.electronAPI?.runNativeUninstaller?.(app, { silentMode });
      setNativeResult(res);
      setVerification(res?.verification || null);

      onLog?.({
        title: `Uninstaller Sequence: ${app.name}`,
        type: res?.success ? 'success' : 'warning',
        message: `Exit code: ${res?.exitCode ?? 'N/A'} • Registry ${res?.verification?.registryExists ? 'still present' : 'removed'}`
      });

      await runLeftoverScan(scanMode);

      await window.electronAPI?.recordActionCheckpoint?.({
        actionName: `Uninstall ${app.name}`,
        actionCategory: 'App Uninstaller',
        actionDescription: `Ran built-in uninstaller (${silentMode ? 'Quiet' : 'Interactive'}) & ${scanMode} leftover scan.`,
        checkpointCreated,
        checkpointDescription: checkpointCreated ? checkpointDesc : null,
        status: res?.success ? 'Native Uninstalled' : 'Pending Leftover Clean'
      });
    } catch (e) {
      appendOpLog('native', 'error', `Uninstaller error: ${e.message}`);
      await runLeftoverScan(scanMode);
    }
  };

  const handleForceAdvanceScan = async () => {
    await window.electronAPI?.skipWaitingNativeUninstaller?.();
  };

  const toggleRegItem = (id) => {
    setRegistryItems(prev => prev.map(item => item.id === id ? { ...item, checked: !item.checked } : item));
  };

  const toggleFileItem = (id) => {
    setFileItems(prev => prev.map(item => item.id === id ? { ...item, checked: !item.checked } : item));
  };

  const selectAllCurrent = (checked) => {
    if (leftoverViewTab === 'registry') {
      setRegistryItems(prev => prev.map(i => ({ ...i, checked })));
    } else {
      setFileItems(prev => prev.map(i => ({ ...i, checked })));
    }
  };

  const handlePurgeSelected = async () => {
    const selectedRegs = registryItems.filter(r => r.checked);
    const selectedFiles = fileItems.filter(f => f.checked);

    setStage('deleting');
    try {
      const res = await window.electronAPI?.deleteApplicationLeftovers?.({
        app,
        registryItems: selectedRegs,
        fileItems: selectedFiles
      });
      setDeleteResult(res);
      setVerification(res?.verification || null);
      setStage('complete');

      onLog?.({
        title: `Revo Purge Completed: ${app.name}`,
        type: res?.success ? 'success' : 'warning',
        message: `Removed ${res?.deletedRegistryCount || 0} registry keys/values & ${res?.deletedFileCount || 0} files/folders (${res?.freedMB || 0} MB freed).`
      });

      await window.electronAPI?.recordActionCheckpoint?.({
        actionName: `Revo Leftover Purge: ${app.name}`,
        actionCategory: 'App Uninstaller',
        actionDescription: `Purged ${res?.deletedRegistryCount || 0} registry leftovers & ${res?.deletedFileCount || 0} leftover files/folders (${res?.freedMB || 0} MB). Verified removed: ${!res?.verification?.registryExists && !res?.verification?.installDirExists}`,
        checkpointCreated: false,
        checkpointDescription: null,
        status: res?.success ? 'Verified Clean' : 'Partial (Locked Items)'
      });
    } catch (e) {
      appendOpLog('purge', 'error', `Purge error: ${e.message}`);
      setStage('complete');
    }
  };

  const handleRetryLockedCleanup = async () => {
    setStage('deleting');
    try {
      const freshVerify = await window.electronAPI?.verifyApplicationRemoved?.(app);
      const pids = (freshVerify?.runningProcesses || []).map(p => p.pid);
      if (pids.length > 0) {
        appendOpLog('purge', 'info', `Terminating locking processes (PIDs: ${pids.join(', ')}) before retry...`);
        await window.electronAPI?.closeApplicationProcesses?.(pids);
      }
      const retryFiles = (deleteResult?.failedFiles || []).map(f => ({
        path: f.path,
        sizeBytes: 0,
        sizeMB: 0
      }));
      const retryRes = await window.electronAPI?.deleteApplicationLeftovers?.({
        app,
        registryItems: [],
        fileItems: retryFiles
      });
      if (retryRes && typeof retryRes === 'object') {
        setDeleteResult(prev => ({
          ...retryRes,
          deletedRegistryCount: prev?.deletedRegistryCount || 0,
          deletedFileCount: (prev?.deletedFileCount || 0) + (retryRes?.deletedFileCount || 0),
          freedMB: Number(((prev?.freedMB || 0) + (retryRes?.freedMB || 0)).toFixed(2))
        }));
      }
      setVerification(retryRes?.verification || freshVerify);
    } catch (e) {
      appendOpLog('purge', 'error', `Retry cleanup error: ${e.message}`);
    } finally {
      setStage('complete');
    }
  };

  const skipLeftovers = () => {
    setDeleteResult({
      success: true,
      deletedRegistryCount: 0,
      deletedFileCount: 0,
      freedMB: 0,
      failedFiles: [],
      failedRegistry: [],
      verification
    });
    setStage('complete');
  };

  const buildCompletionPayload = () => ({
    appName: app.name,
    success: Boolean(!verification?.registryExists && !verification?.installDirExists && !(deleteResult?.failedFiles?.length)),
    deletedRegistryCount: deleteResult?.deletedRegistryCount ?? 0,
    deletedFileCount: deleteResult?.deletedFileCount ?? 0,
    freedMB: deleteResult?.freedMB ?? 0
  });

  const selectedRegCount = registryItems.filter(r => r.checked).length;
  const selectedFileCount = fileItems.filter(f => f.checked).length;
  const selectedFileMB = fileItems.filter(f => f.checked).reduce((s, f) => s + (f.sizeMB || 0), 0);
  const totalSelectedCount = selectedRegCount + selectedFileCount;

  const activeStageIdx = (() => {
    if (stage === 'prepare') return 0;
    if (stage === 'creating_checkpoint' || stage === 'running_native') return 1;
    if (stage === 'scanning') return 2;
    if (stage === 'review' || stage === 'deleting') return 3;
    return 4;
  })();

  const isBusy = stage === 'creating_checkpoint' || stage === 'running_native' || stage === 'scanning' || stage === 'deleting';

  return {
    stage,
    inspectInfo,
    isInspecting,
    isClosingProcs,
    createCheckpoint,
    setCreateCheckpoint,
    scanMode,
    setScanMode,
    silentMode,
    setSilentMode,
    nativeResult,
    elapsedSeconds,
    activePid,
    leftoverViewTab,
    setLeftoverViewTab,
    registryItems,
    fileItems,
    verification,
    deleteResult,
    opLogs,
    logsExpanded,
    setLogsExpanded,
    logEndRef,
    selectedFileMB,
    totalSelectedCount,
    activeStageIdx,
    isBusy,
    handleCloseLockingProcesses,
    runLeftoverScan,
    handleStartUninstall,
    handleForceAdvanceScan,
    toggleRegItem,
    toggleFileItem,
    selectAllCurrent,
    handlePurgeSelected,
    handleRetryLockedCleanup,
    skipLeftovers,
    buildCompletionPayload
  };
}
