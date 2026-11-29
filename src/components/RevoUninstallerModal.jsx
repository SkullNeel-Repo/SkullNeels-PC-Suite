import React, { useState, useEffect, useRef } from 'react';
import {
  X,
  Trash2,
  ShieldCheck,
  ShieldAlert,
  Terminal,
  Search,
  FolderOpen,
  Database,
  CheckCircle2,
  AlertTriangle,
  Loader2,
  PowerOff,
  ExternalLink,
  RefreshCw,
  ChevronDown,
  ChevronUp,
  SkipForward,
  Play,
  Layers
} from 'lucide-react';

const STAGES = [
  { id: 'prepare', label: '1. Prepare' },
  { id: 'running_native', label: '2. Uninstaller' },
  { id: 'scanning', label: '3. Deep Scan' },
  { id: 'review', label: '4. Leftovers' },
  { id: 'complete', label: '5. Verified' }
];

export default function RevoUninstallerModal({
  app,
  appIcon,
  isOpen,
  isAdmin,
  onClose,
  onCompleted,
  onLog
}) {
  const [stage, setStage] = useState('prepare'); // 'prepare' | 'creating_checkpoint' | 'running_native' | 'scanning' | 'review' | 'deleting' | 'complete'
  const [inspectInfo, setInspectInfo] = useState(null);
  const [isInspecting, setIsInspecting] = useState(false);
  const [isClosingProcs, setIsClosingProcs] = useState(false);

  // User Options
  const [createCheckpoint, setCreateCheckpoint] = useState(false);
  const [scanMode, setScanMode] = useState('moderate'); // 'safe' | 'moderate' | 'advanced'
  const [silentMode, setSilentMode] = useState(false);

  // Execution state
  const [nativeResult, setNativeResult] = useState(null);
  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const [activePid, setActivePid] = useState(null);

  // Leftovers & review state
  const [leftoverViewTab, setLeftoverViewTab] = useState('registry'); // 'registry' | 'files'
  const [registryItems, setRegistryItems] = useState([]);
  const [fileItems, setFileItems] = useState([]);
  const [verification, setVerification] = useState(null);
  const [deleteResult, setDeleteResult] = useState(null);

  // Live operation log inside the modal
  const [opLogs, setOpLogs] = useState([]);
  const [logsExpanded, setLogsExpanded] = useState(true);
  const logEndRef = useRef(null);

  const appendOpLog = (phase, level, message) => {
    const time = new Date().toLocaleTimeString('en-US', { hour12: false });
    setOpLogs(prev => [...prev.slice(-180), { time, phase, level, message }]);
  };

  // Subscribe to backend progress stream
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
  }, [isOpen, app]);

  // Auto-scroll live console
  useEffect(() => {
    logEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [opLogs]);

  // Timer while native uninstaller is active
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

  // Reset & inspect whenever a new app modal opens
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
  }, [isOpen, app]);

  const runInspection = async (targetApp) => {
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
  };

  if (!isOpen || !app) return null;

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
      setStage('review');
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

      // Record initial action log (updated again if user purges leftovers)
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

  return (
    <div className="fixed inset-0 bg-black/85 backdrop-blur-md z-50 flex items-center justify-center p-3 sm:p-5">
      <div className="chrono-plate rounded-2xl max-w-4xl w-full max-h-[92vh] flex flex-col shadow-[0_30px_90px_rgba(0,0,0,0.96)] border-t border-t-[#ff5500]/65 overflow-hidden animate-in fade-in zoom-in-95 duration-150 font-sans">

        {/* TOP HEADER */}
        <div className="px-5 py-4 border-b border-white/[0.08] bg-black/35 flex items-start justify-between gap-3 shrink-0">
          <div className="flex items-center space-x-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-black/60 border border-[#ff5500]/50 flex items-center justify-center text-[#ff661a] shadow-[0_0_16px_rgba(255,85,0,0.3)] shrink-0 overflow-hidden p-1.5">
              {appIcon ? (
                <img src={appIcon} alt="" className="w-full h-full object-contain" />
              ) : (
                <Trash2 className="w-5 h-5" />
              )}
            </div>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="text-sm font-extrabold text-white uppercase tracking-wider truncate">
                  {app.name}
                </h3>
                <span className="chrono-badge bg-[#ff5500]/15 text-[#ff661a] border border-[#ff5500]/40 font-mono">
                  {app.sourceType === 'appx' ? 'STORE APP' : app.windowsInstaller ? 'MSI' : 'WIN32 EXE'}
                </span>
                {app.sizeMB > 0 && (
                  <span className="chrono-badge bg-white/5 text-slate-300 border border-white/10 font-mono">
                    {app.sizeMB} MB
                  </span>
                )}
              </div>
              <p className="text-[11px] text-slate-400 font-mono truncate mt-0.5">
                {app.publisher && app.publisher !== 'Unknown' ? `${app.publisher} • ` : ''}{app.version ? `v${app.version} • ` : ''}Revo-Method Deep Uninstaller & Verifier
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => {
              if (stage === 'complete') {
                onCompleted?.({
                  appName: app.name,
                  success: Boolean(!verification?.registryExists && !verification?.installDirExists && !(deleteResult?.failedFiles?.length)),
                  deletedRegistryCount: deleteResult?.deletedRegistryCount ?? 0,
                  deletedFileCount: deleteResult?.deletedFileCount ?? 0,
                  freedMB: deleteResult?.freedMB ?? 0
                });
              } else if (!isBusy) {
                onClose?.();
              }
            }}
            disabled={isBusy}
            className={`p-1.5 rounded-xl transition cursor-pointer shrink-0 ${
              isBusy ? 'text-slate-600 cursor-not-allowed' : 'text-slate-400 hover:text-white hover:bg-white/10'
            }`}
            title={isBusy ? 'Operation in progress' : 'Close'}
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* 5-STAGE REVO PIPELINE STEPPER */}
        <div className="px-5 py-2.5 bg-black/50 border-b border-white/[0.06] grid grid-cols-5 gap-2 shrink-0">
          {STAGES.map((st, idx) => {
            const isDone = idx < activeStageIdx || stage === 'complete';
            const isCurr = idx === activeStageIdx && stage !== 'complete';
            return (
              <div
                key={st.id}
                className={`px-2.5 py-1.5 rounded-lg border text-[10px] font-mono font-bold flex items-center justify-center space-x-1.5 transition ${
                  isDone
                    ? 'bg-emerald-950/50 border-emerald-500/40 text-emerald-300'
                    : isCurr
                    ? 'bg-[#ff5500]/20 border-[#ff5500]/70 text-[#ff7733] shadow-[0_0_12px_rgba(255,85,0,0.25)]'
                    : 'bg-white/[0.02] border-white/[0.06] text-slate-500'
                }`}
              >
                {isDone ? (
                  <CheckCircle2 className="w-3 h-3 shrink-0" />
                ) : isCurr && isBusy ? (
                  <Loader2 className="w-3 h-3 animate-spin shrink-0" />
                ) : (
                  <span className="w-1.5 h-1.5 rounded-full bg-current shrink-0" />
                )}
                <span className="truncate">{st.label}</span>
              </div>
            );
          })}
        </div>

        {/* MAIN STAGE BODY (SCROLLABLE) */}
        <div className="flex-1 overflow-y-auto p-5 space-y-4">

          {/* STAGE 1: PREPARE & INSPECT */}
          {stage === 'prepare' && (
            <div className="space-y-4">
              {isInspecting || !inspectInfo ? (
                <div className="chrono-well p-6 rounded-xl flex items-center justify-center space-x-3 text-xs font-mono text-slate-300">
                  <Loader2 className="w-4 h-4 animate-spin text-[#ff5500]" />
                  <span>Inspecting registry uninstall targets, install directory, and active process locks...</span>
                </div>
              ) : (
                <>
                  {/* Telemetry Proof Grid */}
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3 font-mono text-xs">
                    <div className="chrono-well p-3 rounded-xl space-y-1">
                      <div className="flex items-center justify-between">
                        <span className="text-[10px] text-slate-500 uppercase font-bold">Registry Target</span>
                        <span className={`text-[10px] font-bold px-2 py-0.5 rounded ${
                          inspectInfo.registryExists ? 'bg-emerald-950 text-emerald-300 border border-emerald-500/40' : 'bg-slate-900 text-slate-400'
                        }`}>
                          {inspectInfo.registryExists ? 'REGISTERED' : app.sourceType === 'appx' ? 'APPX PACKAGE' : 'NOT FOUND'}
                        </span>
                      </div>
                      <div className="text-[11px] text-slate-300 break-all select-all">
                        {inspectInfo.registryPath || app.packageFullName || 'No registry key path'}
                      </div>
                    </div>

                    <div className="chrono-well p-3 rounded-xl space-y-1">
                      <div className="flex items-center justify-between">
                        <span className="text-[10px] text-slate-500 uppercase font-bold">Install Directory</span>
                        <span className={`text-[10px] font-bold px-2 py-0.5 rounded ${
                          inspectInfo.installDirExists ? 'bg-[#ff5500]/15 text-[#ff661a] border border-[#ff5500]/40' : 'bg-slate-900 text-slate-400'
                        }`}>
                          {inspectInfo.installDirExists ? 'ON DISK' : 'UNSPECIFIED / MISSING'}
                        </span>
                      </div>
                      <div className="text-[11px] text-slate-300 break-all select-all">
                        {inspectInfo.inferredInstallDir || 'Will scan AppData / ProgramData / Shortcuts by app signature'}
                      </div>
                    </div>
                  </div>

                  {/* Uninstall Command Box */}
                  <div className="chrono-well p-3 rounded-xl space-y-1.5 font-mono text-xs">
                    <div className="flex items-center justify-between">
                      <span className="text-[10px] text-slate-500 uppercase font-bold">Native Uninstaller Command</span>
                      <span className={`text-[10px] font-bold px-2 py-0.5 rounded ${
                        inspectInfo.binaryExists
                          ? 'bg-cyan-950/70 text-cyan-300 border border-cyan-500/40'
                          : 'bg-rose-950/70 text-rose-300 border border-rose-500/40'
                      }`}>
                        {inspectInfo.binaryExists ? `VERIFIED (${inspectInfo.strategy.toUpperCase()})` : 'UNINSTALLER BINARY MISSING'}
                      </span>
                    </div>
                    <div className="bg-black/60 border border-white/5 rounded-lg p-2 text-[11px] text-slate-200 break-all select-all">
                      {silentMode && inspectInfo.quietDisplayCommand ? inspectInfo.quietDisplayCommand : inspectInfo.displayCommand}
                    </div>
                    {!inspectInfo.binaryExists && (
                      <p className="text-[11px] text-amber-300 font-sans pt-1">
                        The built-in uninstaller file is missing or corrupt. Use Forced Revo Scan below to remove the leftover entry, files, and shortcuts cleanly.
                      </p>
                    )}
                  </div>

                  {/* Active Process Locks Warning */}
                  {inspectInfo.runningProcesses?.length > 0 && (
                    <div className="p-3.5 rounded-xl bg-amber-950/35 border border-amber-500/50 space-y-2.5">
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                        <div className="flex items-center space-x-2">
                          <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0" />
                          <span className="text-xs font-extrabold text-amber-200 uppercase">
                            {inspectInfo.runningProcesses.length} Active Process(es) Locking App Files
                          </span>
                        </div>
                        <button
                          type="button"
                          onClick={handleCloseLockingProcesses}
                          disabled={isClosingProcs}
                          className="px-3 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-black text-[11px] font-mono font-extrabold flex items-center space-x-1.5 transition cursor-pointer shrink-0"
                        >
                          {isClosingProcs ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <PowerOff className="w-3.5 h-3.5" />}
                          <span>CLOSE RUNNING PROCESSES</span>
                        </button>
                      </div>
                      <div className="flex flex-wrap gap-1.5 font-mono text-[10px]">
                        {inspectInfo.runningProcesses.map(p => (
                          <span key={p.pid} className="bg-black/60 border border-amber-500/30 text-amber-200 px-2 py-0.5 rounded">
                            {p.name}.exe (PID {p.pid})
                          </span>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Revo Options Grid */}
                  <div className="chrono-well p-4 rounded-xl space-y-3">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-white/[0.06] pb-3">
                      <div>
                        <div className="text-xs font-extrabold text-white uppercase tracking-wide">
                          Revo Leftover Scan Depth
                        </div>
                        <div className="text-[11px] text-slate-400">
                          Executed automatically right after the built-in uninstaller finishes.
                        </div>
                      </div>

                      <div className="grid grid-cols-3 gap-1.5 bg-black/60 p-1 rounded-xl border border-white/10 font-mono text-[11px]">
                        {[
                          { id: 'safe', label: 'SAFE' },
                          { id: 'moderate', label: 'MODERATE' },
                          { id: 'advanced', label: 'ADVANCED' }
                        ].map(m => (
                          <button
                            key={m.id}
                            type="button"
                            onClick={() => setScanMode(m.id)}
                            className={`px-3 py-1.5 rounded-lg font-bold transition cursor-pointer ${
                              scanMode === m.id
                                ? 'chrono-btn'
                                : 'text-slate-400 hover:text-white'
                            }`}
                          >
                            {m.label}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                      {/* Optional Restore Point Checkbox */}
                      <label className="flex items-start space-x-2.5 p-2.5 rounded-xl bg-black/35 border border-white/10 cursor-pointer hover:border-[#ff5500]/40 transition">
                        <input
                          type="checkbox"
                          checked={createCheckpoint}
                          onChange={(e) => setCreateCheckpoint(e.target.checked)}
                          className="mt-0.5 accent-[#ff5500] w-4 h-4 cursor-pointer"
                        />
                        <div>
                          <div className="font-bold text-slate-200">Create System Restore Point First</div>
                          <div className="text-[10px] text-slate-400">
                            Optional Revo Stage-1 safety snapshot (adds ~15-30s before uninstall).
                          </div>
                        </div>
                      </label>

                      {/* Quiet vs Interactive Toggle */}
                      <label className={`flex items-start space-x-2.5 p-2.5 rounded-xl bg-black/35 border border-white/10 transition ${
                        inspectInfo.hasQuietOption ? 'cursor-pointer hover:border-cyan-500/40' : 'opacity-50 cursor-not-allowed'
                      }`}>
                        <input
                          type="checkbox"
                          checked={silentMode}
                          disabled={!inspectInfo.hasQuietOption}
                          onChange={(e) => setSilentMode(e.target.checked)}
                          className="mt-0.5 accent-cyan-400 w-4 h-4 cursor-pointer"
                        />
                        <div>
                          <div className="font-bold text-slate-200">Quiet / Unattended Native Uninstall</div>
                          <div className="text-[10px] text-slate-400">
                            {inspectInfo.hasQuietOption
                              ? 'Unchecked = shows native uninstaller window so you can watch/confirm.'
                              : 'Not supported by this installer — interactive window will open.'}
                          </div>
                        </div>
                      </label>
                    </div>
                  </div>
                </>
              )}
            </div>
          )}

          {/* STAGE 2A: CREATING CHECKPOINT */}
          {stage === 'creating_checkpoint' && (
            <div className="chrono-well p-8 rounded-xl text-center space-y-3">
              <Loader2 className="w-8 h-8 animate-spin text-[#ff5500] mx-auto" />
              <div className="text-sm font-extrabold text-white uppercase tracking-wider">
                Capturing Windows System Restore Point...
              </div>
              <p className="text-xs text-slate-400 font-mono">
                Creating pre-uninstall safety snapshot before launching "{app.name}" uninstaller.
              </p>
            </div>
          )}

          {/* STAGE 2B: RUNNING NATIVE UNINSTALLER */}
          {stage === 'running_native' && (
            <div className="chrono-well p-6 rounded-xl space-y-4 text-center">
              <div className="w-12 h-12 rounded-2xl bg-[#ff5500]/15 border border-[#ff5500]/50 flex items-center justify-center text-[#ff661a] mx-auto">
                <Loader2 className="w-6 h-6 animate-spin" />
              </div>
              <div className="space-y-1">
                <div className="text-sm font-extrabold text-white uppercase tracking-wider">
                  Running Built-In Uninstaller
                </div>
                <p className="text-xs text-slate-300 max-w-lg mx-auto">
                  Follow any prompts in the application&apos;s own uninstaller window (if shown). Removal will be verified automatically when it exits.
                </p>
              </div>
              <div className="flex items-center justify-center space-x-3 font-mono text-xs">
                {activePid && (
                  <span className="px-2.5 py-1 rounded-lg bg-emerald-950/60 border border-emerald-500/40 text-emerald-300 font-bold">
                    PID: {activePid} ACTIVE
                  </span>
                )}
                <span className="px-2.5 py-1 rounded-lg bg-black/60 border border-white/10 text-slate-300">
                  ELAPSED: {elapsedSeconds}s
                </span>
              </div>

              <div className="pt-2">
                <button
                  type="button"
                  onClick={handleForceAdvanceScan}
                  className="px-4 py-2 rounded-xl chrono-btn-subtle text-amber-300 hover:text-white border border-amber-500/40 text-xs font-mono font-bold transition cursor-pointer inline-flex items-center space-x-1.5"
                >
                  <SkipForward className="w-3.5 h-3.5" />
                  <span>UNINSTALLER ALREADY FINISHED? SCAN LEFTOVERS NOW</span>
                </button>
              </div>
            </div>
          )}

          {/* STAGE 3: SCANNING LEFTOVERS */}
          {stage === 'scanning' && (
            <div className="chrono-well p-8 rounded-xl text-center space-y-3">
              <Loader2 className="w-8 h-8 animate-spin text-cyan-400 mx-auto" />
              <div className="text-sm font-extrabold text-white uppercase tracking-wider">
                Revo Deep Scanner Active [{scanMode.toUpperCase()} MODE]
              </div>
              <p className="text-xs text-slate-400 font-mono">
                Auditing HKLM/HKCU Registry hives, Run startup entries, App Paths, Services, Install folders, AppData, and Desktop/Start Menu shortcuts...
              </p>
            </div>
          )}

          {/* STAGE 4: REVIEW & SELECT LEFTOVERS */}
          {stage === 'review' && (
            <div className="space-y-4">
              {/* Verification Scorecard */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 font-mono text-xs">
                <div className="chrono-well p-3 rounded-xl">
                  <div className="text-[10px] text-slate-500 uppercase font-bold">Built-in Uninstaller</div>
                  <div className={`text-xs font-extrabold mt-1 ${
                    nativeResult?.skippedNative
                      ? 'text-amber-300'
                      : nativeResult?.exitCode === 0 || nativeResult?.exitCode === 3010
                      ? 'text-emerald-400'
                      : 'text-rose-400'
                  }`}>
                    {nativeResult?.skippedNative
                      ? 'SKIPPED / BINARY MISSING'
                      : `EXIT CODE: ${nativeResult?.exitCode ?? '0'}`}
                  </div>
                </div>

                <div className="chrono-well p-3 rounded-xl">
                  <div className="text-[10px] text-slate-500 uppercase font-bold">Registry Uninstall Entry</div>
                  <div className={`text-xs font-extrabold mt-1 ${
                    verification?.registryExists ? 'text-rose-400' : 'text-emerald-400'
                  }`}>
                    {verification?.registryExists ? 'STILL PRESENT (PURGEABLE)' : 'REMOVED ✓'}
                  </div>
                </div>

                <div className="chrono-well p-3 rounded-xl">
                  <div className="text-[10px] text-slate-500 uppercase font-bold">Install Directory</div>
                  <div className={`text-xs font-extrabold mt-1 ${
                    verification?.installDirExists ? 'text-amber-300' : 'text-emerald-400'
                  }`}>
                    {verification?.installDirExists ? 'LEFTOVERS DETECTED' : 'CLEAN ✓'}
                  </div>
                </div>
              </div>

              {/* Leftover Sub-Tabs + Select All Controls */}
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-white/[0.08] pb-2">
                <div className="flex items-center space-x-2">
                  <button
                    type="button"
                    onClick={() => setLeftoverViewTab('registry')}
                    className={`px-3 py-1.5 rounded-xl text-xs font-mono font-bold transition flex items-center space-x-1.5 cursor-pointer ${
                      leftoverViewTab === 'registry'
                        ? 'bg-[#ff5500]/20 border border-[#ff5500]/70 text-[#ff7733]'
                        : 'chrono-btn-subtle text-slate-400 hover:text-white'
                    }`}
                  >
                    <Database className="w-3.5 h-3.5" />
                    <span>REGISTRY ({registryItems.length})</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setLeftoverViewTab('files')}
                    className={`px-3 py-1.5 rounded-xl text-xs font-mono font-bold transition flex items-center space-x-1.5 cursor-pointer ${
                      leftoverViewTab === 'files'
                        ? 'bg-[#ff5500]/20 border border-[#ff5500]/70 text-[#ff7733]'
                        : 'chrono-btn-subtle text-slate-400 hover:text-white'
                    }`}
                  >
                    <FolderOpen className="w-3.5 h-3.5" />
                    <span>FILES &amp; SHORTCUTS ({fileItems.length})</span>
                  </button>
                </div>

                <div className="flex items-center space-x-2 text-[11px] font-mono">
                  <button
                    type="button"
                    onClick={() => selectAllCurrent(true)}
                    className="text-cyan-400 hover:text-cyan-300 font-bold hover:underline cursor-pointer"
                  >
                    [ SELECT ALL ]
                  </button>
                  <span className="text-slate-700">|</span>
                  <button
                    type="button"
                    onClick={() => selectAllCurrent(false)}
                    className="text-slate-400 hover:text-white font-bold hover:underline cursor-pointer"
                  >
                    [ DESELECT ALL ]
                  </button>
                </div>
              </div>

              {/* Leftover Items List */}
              {leftoverViewTab === 'registry' && (
                <div className="space-y-2 max-h-60 overflow-y-auto pr-1 font-mono text-xs">
                  {registryItems.length === 0 ? (
                    <div className="chrono-well p-6 rounded-xl text-center text-emerald-400 text-xs">
                      Zero leftover registry entries found in this scan mode.
                    </div>
                  ) : (
                    registryItems.map(item => (
                      <label
                        key={item.id}
                        className={`p-3 rounded-xl border flex items-start space-x-3 cursor-pointer transition ${
                          item.checked ? 'bg-[#ff5500]/10 border-[#ff5500]/45' : 'chrono-well opacity-70'
                        }`}
                      >
                        <input
                          type="checkbox"
                          checked={item.checked}
                          onChange={() => toggleRegItem(item.id)}
                          className="mt-1 accent-[#ff5500] w-4 h-4 shrink-0 cursor-pointer"
                        />
                        <div className="min-w-0 flex-1 space-y-0.5">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="text-[10px] font-bold bg-black/70 text-cyan-300 border border-cyan-500/30 px-1.5 py-0.5 rounded">
                              {item.hive} • {item.kind}
                            </span>
                            <span className="text-[10px] font-bold text-[#ff7733]">
                              {item.reason}
                            </span>
                          </div>
                          <div className="text-[11px] text-white break-all select-all">
                            {item.displayPath}
                            {item.valueName ? ` -> [${item.valueName}]` : ''}
                          </div>
                          {item.preview && (
                            <div className="text-[10px] text-slate-400 truncate">
                              Value: {item.preview}
                            </div>
                          )}
                        </div>
                      </label>
                    ))
                  )}
                </div>
              )}

              {leftoverViewTab === 'files' && (
                <div className="space-y-2 max-h-60 overflow-y-auto pr-1 font-mono text-xs">
                  {fileItems.length === 0 ? (
                    <div className="chrono-well p-6 rounded-xl text-center text-emerald-400 text-xs">
                      Zero leftover folders, files, or dead shortcuts found in this scan mode.
                    </div>
                  ) : (
                    fileItems.map(item => (
                      <div
                        key={item.id}
                        className={`p-3 rounded-xl border flex items-start justify-between gap-2 transition ${
                          item.checked ? 'bg-[#ff5500]/10 border-[#ff5500]/45' : 'chrono-well opacity-70'
                        }`}
                      >
                        <label className="flex items-start space-x-3 min-w-0 flex-1 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={item.checked}
                            onChange={() => toggleFileItem(item.id)}
                            className="mt-1 accent-[#ff5500] w-4 h-4 shrink-0 cursor-pointer"
                          />
                          <div className="min-w-0 flex-1 space-y-0.5">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className="text-[10px] font-bold bg-black/70 text-amber-300 border border-amber-500/30 px-1.5 py-0.5 rounded">
                                {item.kind}
                              </span>
                              <span className="text-[10px] text-slate-300">{item.reason}</span>
                              <span className="text-[10px] font-bold text-[#ff661a]">
                                ({item.itemCount} item{item.itemCount === 1 ? '' : 's'} • {item.sizeMB} MB)
                              </span>
                            </div>
                            <div className="text-[11px] text-white break-all select-all">
                              {item.path}
                            </div>
                          </div>
                        </label>

                        <button
                          type="button"
                          onClick={() => window.electronAPI?.showItemInFolder?.(item.path)}
                          title="Inspect folder/file in Windows Explorer"
                          className="p-1.5 rounded-lg chrono-btn-subtle text-slate-300 hover:text-white transition cursor-pointer shrink-0"
                        >
                          <ExternalLink className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    ))
                  )}
                </div>
              )}
            </div>
          )}

          {/* STAGE 4B: DELETING LEFTOVERS */}
          {stage === 'deleting' && (
            <div className="chrono-well p-8 rounded-xl text-center space-y-3">
              <Loader2 className="w-8 h-8 animate-spin text-rose-400 mx-auto" />
              <div className="text-sm font-extrabold text-white uppercase tracking-wider">
                Purging {totalSelectedCount} Selected Leftover Item(s)...
              </div>
              <p className="text-xs text-slate-400 font-mono">
                Erasing registry keys, files, folders, and re-verifying clean system state.
              </p>
            </div>
          )}

          {/* STAGE 5: VERIFIED COMPLETE */}
          {stage === 'complete' && (
            <div className="space-y-4">
              <div className={`p-4 rounded-xl border flex items-start space-x-3 ${
                !verification?.registryExists && !verification?.installDirExists && !(deleteResult?.failedFiles?.length)
                  ? 'bg-emerald-950/35 border-emerald-500/50'
                  : 'bg-amber-950/35 border-amber-500/50'
              }`}>
                {!verification?.registryExists && !verification?.installDirExists && !(deleteResult?.failedFiles?.length) ? (
                  <CheckCircle2 className="w-6 h-6 text-emerald-400 shrink-0 mt-0.5" />
                ) : (
                  <AlertTriangle className="w-6 h-6 text-amber-400 shrink-0 mt-0.5" />
                )}
                <div className="space-y-1">
                  <h4 className="text-sm font-extrabold text-white uppercase">
                    {!verification?.registryExists && !verification?.installDirExists && !(deleteResult?.failedFiles?.length)
                      ? `Verified Removed: "${app.name}"`
                      : `Partial Cleanup Completed for "${app.name}"`}
                  </h4>
                  <p className="text-xs text-slate-300">
                    Post-uninstall system verification has completed. Inspect every status metric below and in the live console.
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 font-mono text-xs">
                <div className="chrono-well p-3 rounded-xl">
                  <div className="text-[10px] text-slate-500">REGISTRY ENTRY</div>
                  <div className={`font-extrabold mt-1 ${verification?.registryExists ? 'text-rose-400' : 'text-emerald-400'}`}>
                    {verification?.registryExists ? 'STILL PRESENT' : 'VERIFIED GONE ✓'}
                  </div>
                </div>
                <div className="chrono-well p-3 rounded-xl">
                  <div className="text-[10px] text-slate-500">INSTALL FOLDER</div>
                  <div className={`font-extrabold mt-1 ${verification?.installDirExists ? 'text-amber-300' : 'text-emerald-400'}`}>
                    {verification?.installDirExists ? 'REMAINS LOCKED' : 'VERIFIED GONE ✓'}
                  </div>
                </div>
                <div className="chrono-well p-3 rounded-xl">
                  <div className="text-[10px] text-slate-500">REGISTRY PURGED</div>
                  <div className="font-extrabold text-cyan-300 mt-1">
                    {deleteResult?.deletedRegistryCount ?? 0} Items
                  </div>
                </div>
                <div className="chrono-well p-3 rounded-xl">
                  <div className="text-[10px] text-slate-500">DISK RECLAIMED</div>
                  <div className="font-extrabold text-[#ff661a] mt-1">
                    {deleteResult?.deletedFileCount ?? 0} Paths ({deleteResult?.freedMB ?? 0} MB)
                  </div>
                </div>
              </div>

              {/* Show Failed / Locked Items clearly if any */}
              {((deleteResult?.failedFiles?.length || 0) > 0 || (deleteResult?.failedRegistry?.length || 0) > 0) && (
                <div className="p-3.5 rounded-xl bg-rose-950/30 border border-rose-500/40 space-y-2.5 font-mono text-xs">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <span className="text-rose-300 font-bold uppercase text-[11px]">
                      Locked or Access-Denied Leftovers
                    </span>
                    {deleteResult?.failedFiles?.length > 0 && (
                      <button
                        type="button"
                        onClick={handleRetryLockedCleanup}
                        className="px-3 py-1 rounded-lg bg-rose-600 hover:bg-rose-500 text-white text-[10px] font-bold flex items-center space-x-1 transition cursor-pointer"
                      >
                        <RefreshCw className="w-3 h-3" />
                        <span>KILL LOCKS &amp; RETRY DELETE</span>
                      </button>
                    )}
                  </div>
                  <div className="space-y-1 max-h-28 overflow-y-auto text-[11px]">
                    {deleteResult?.failedFiles?.map((f, i) => (
                      <div key={i} className="text-rose-200 truncate">
                        • {f.path} — {f.error}
                      </div>
                    ))}
                    {deleteResult?.failedRegistry?.map((r, i) => (
                      <div key={`reg-${i}`} className="text-rose-200 truncate">
                        • {r.path} — {r.error}
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}

        </div>

        {/* LIVE OPERATION & VERIFICATION CONSOLE (ALWAYS VISIBLE SO USER SEES EVERYTHING HAPPENING) */}
        <div className="border-t border-white/[0.08] bg-[#05070b] shrink-0">
          <button
            type="button"
            onClick={() => setLogsExpanded(v => !v)}
            className="w-full px-5 py-2 flex items-center justify-between text-[10px] font-mono font-bold uppercase tracking-wider text-slate-400 hover:text-white transition cursor-pointer bg-white/[0.02]"
          >
            <span className="flex items-center space-x-2">
              <Terminal className="w-3.5 h-3.5 text-[#ff661a]" />
              <span>Live Operation &amp; Verification Log ({opLogs.length} events)</span>
            </span>
            {logsExpanded ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronUp className="w-3.5 h-3.5" />}
          </button>

          {logsExpanded && (
            <div className="px-5 pb-3 pt-1 max-h-32 overflow-y-auto font-mono text-[11px] space-y-1">
              {opLogs.map((l, idx) => (
                <div key={idx} className="flex items-start space-x-2 leading-snug">
                  <span className="text-slate-600 shrink-0">[{l.time}]</span>
                  <span className={`uppercase font-bold shrink-0 ${
                    l.level === 'success' ? 'text-emerald-400' :
                    l.level === 'error' ? 'text-rose-400' :
                    l.level === 'warn' ? 'text-amber-300' :
                    'text-cyan-400'
                  }`}>
                    [{l.phase}]
                  </span>
                  <span className="text-slate-300 break-all">{l.message}</span>
                </div>
              ))}
              <div ref={logEndRef} />
            </div>
          )}
        </div>

        {/* MODAL ACTION FOOTER */}
        <div className="px-5 py-3.5 border-t border-white/[0.08] bg-black/50 flex flex-wrap items-center justify-between gap-2 shrink-0 font-mono text-xs">
          {stage === 'prepare' && (
            <>
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 rounded-xl chrono-btn-subtle text-slate-300 hover:text-white font-bold transition cursor-pointer"
              >
                CANCEL
              </button>

              <div className="flex flex-wrap items-center gap-2">
                {inspectInfo && (
                  <button
                    type="button"
                    onClick={() => handleStartUninstall(true)}
                    className="px-3.5 py-2 rounded-xl chrono-btn-subtle text-amber-300 hover:text-white border border-amber-500/35 font-bold transition flex items-center space-x-1.5 cursor-pointer"
                  >
                    <Search className="w-3.5 h-3.5" />
                    <span>FORCED LEFTOVER SCAN ONLY</span>
                  </button>
                )}

                <button
                  type="button"
                  disabled={isInspecting || !inspectInfo}
                  onClick={() => handleStartUninstall(!inspectInfo?.binaryExists)}
                  className="px-5 py-2 rounded-xl chrono-btn font-extrabold uppercase tracking-wider flex items-center space-x-2 cursor-pointer"
                >
                  <Play className="w-3.5 h-3.5" />
                  <span>
                    {inspectInfo?.binaryExists ? 'UNINSTALL & SCAN LEFTOVERS' : 'RUN FORCED REVO CLEANUP'}
                  </span>
                </button>
              </div>
            </>
          )}

          {stage === 'review' && (
            <>
              <div className="flex items-center space-x-2">
                {scanMode !== 'advanced' && (
                  <button
                    type="button"
                    onClick={() => {
                      setScanMode('advanced');
                      runLeftoverScan('advanced');
                    }}
                    className="px-3.5 py-2 rounded-xl chrono-btn-subtle text-cyan-300 hover:text-white border border-cyan-500/35 font-bold transition flex items-center space-x-1.5 cursor-pointer"
                  >
                    <Layers className="w-3.5 h-3.5" />
                    <span>RE-SCAN (ADVANCED MODE)</span>
                  </button>
                )}
              </div>

              <div className="flex items-center space-x-2">
                <button
                  type="button"
                  onClick={() => {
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
                  }}
                  className="px-4 py-2 rounded-xl chrono-btn-subtle text-slate-300 hover:text-white font-bold transition cursor-pointer"
                >
                  SKIP LEFTOVERS
                </button>

                <button
                  type="button"
                  onClick={handlePurgeSelected}
                  disabled={totalSelectedCount === 0}
                  className={`px-5 py-2 rounded-xl font-extrabold uppercase tracking-wider flex items-center space-x-2 transition cursor-pointer ${
                    totalSelectedCount > 0
                      ? 'bg-rose-600 hover:bg-rose-500 border border-rose-400 text-white shadow-[0_0_18px_rgba(244,63,94,0.45)]'
                      : 'bg-white/5 border border-white/10 text-slate-500 cursor-not-allowed'
                  }`}
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>
                    DELETE SELECTED ({totalSelectedCount}{selectedFileMB > 0 ? ` • ${selectedFileMB.toFixed(1)} MB` : ''})
                  </span>
                </button>
              </div>
            </>
          )}

          {stage === 'complete' && (
            <>
              <div className="text-[11px] text-slate-400">
                {!isAdmin && (deleteResult?.failedRegistry?.length > 0 || deleteResult?.failedFiles?.length > 0) && (
                  <span className="text-amber-300">Tip: Restart as Administrator for HKLM / Program Files removal.</span>
                )}
              </div>
              <button
                type="button"
                onClick={() => onCompleted?.({
                  appName: app.name,
                  success: Boolean(!verification?.registryExists && !verification?.installDirExists && !(deleteResult?.failedFiles?.length)),
                  deletedRegistryCount: deleteResult?.deletedRegistryCount ?? 0,
                  deletedFileCount: deleteResult?.deletedFileCount ?? 0,
                  freedMB: deleteResult?.freedMB ?? 0
                })}
                className="px-6 py-2 rounded-xl chrono-btn font-extrabold uppercase tracking-wider flex items-center space-x-2 cursor-pointer"
              >
                <CheckCircle2 className="w-4 h-4" />
                <span>FINISH &amp; REFRESH APP LIST</span>
              </button>
            </>
          )}

          {isBusy && (
            <div className="w-full text-center text-[11px] text-slate-400">
              Executing Revo Uninstaller pipeline step... Watch the Live Operation Log above for real-time status.
            </div>
          )}
        </div>

      </div>
    </div>
  );
}
