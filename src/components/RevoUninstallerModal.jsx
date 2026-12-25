import React, { useEffect, useRef } from 'react';
import {
  X,
  Trash2,
  Search,
  CheckCircle2,
  Loader2,
  SkipForward,
  Play,
  Layers
} from 'lucide-react';
import { useRevoUninstaller } from '../hooks/useRevoUninstaller';
import Icon3D from './Icon3D';
import ActionStageHost from './ActionStageHost';
import RevoPrepareStage from './uninstaller/RevoPrepareStage';
import RevoReviewStage from './uninstaller/RevoReviewStage';
import RevoCompleteStage from './uninstaller/RevoCompleteStage';
import RevoConsoleLog from './uninstaller/RevoConsoleLog';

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
  const revo = useRevoUninstaller({ app, isOpen, onLog });
  const dialogRef = useRef(null);
  const shouldShow = Boolean(isOpen && app);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (shouldShow) {
      if (!dialog.open) {
        try { dialog.showModal(); } catch { dialog.setAttribute('open', ''); }
      }
    } else if (dialog.open) {
      dialog.returnValue = '';
      dialog.close();
    }
  }, [shouldShow]);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return undefined;
    const handleClose = () => {
      dialog.returnValue = '';
      if (shouldShow) onClose?.();
    };
    const handleCancel = (e) => {
      if (revo.isBusy) e.preventDefault();
    };
    dialog.addEventListener('close', handleClose);
    dialog.addEventListener('cancel', handleCancel);
    return () => {
      dialog.removeEventListener('close', handleClose);
      dialog.removeEventListener('cancel', handleCancel);
    };
  }, [shouldShow, revo.isBusy, onClose]);

  if (!shouldShow) return null;

  const {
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
  } = revo;

  return (
    <dialog
      ref={dialogRef}
      closedby={isBusy ? 'none' : 'any'}
      aria-label={`Uninstall ${app.name}`}
      className="sn-modal-dialog chrono-plate rounded-2xl max-w-4xl w-[min(56rem,calc(100vw-2rem))] max-h-[88vh] p-0 text-slate-100 shadow-[0_30px_90px_rgba(0,0,0,0.96)] border-t border-t-[#ff5500]/65 overflow-hidden font-sans m-auto"
    >
      <div className="flex flex-col max-h-[88vh]">

        {/* TOP HEADER */}
        <div className="px-5 py-4 border-b border-white/[0.08] bg-black/35 flex items-start justify-between gap-3 shrink-0">
          <div className="flex items-center space-x-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-black/60 border border-[#ff5500]/50 flex items-center justify-center text-[#ff661a] shadow-[0_0_16px_rgba(255,85,0,0.3)] shrink-0 overflow-hidden p-1.5">
              {appIcon ? (
                <img src={appIcon} alt="" className="w-full h-full object-contain" />
              ) : (
                <Icon3D name="uninstaller" size={26} active />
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
                onCompleted?.(buildCompletionPayload());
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

        {/* MAIN STAGE BODY */}
        <div className="flex-1 min-h-0 overflow-y-auto p-5 space-y-4">
          <ActionStageHost
            active={stage === 'creating_checkpoint' || stage === 'running_native' || stage === 'scanning' || stage === 'deleting'}
            actionType={stage === 'creating_checkpoint' ? 'checkpoint' : 'uninstaller'}
            progressPct={stage === 'deleting' ? 90 : stage === 'scanning' ? 65 : stage === 'running_native' ? 40 : 20}
            metricValue={stage === 'running_native' ? elapsedSeconds : (totalSelectedCount || registryItems.length + fileItems.length || 1)}
            metricUnit={stage === 'running_native' ? 's' : 'items'}
            metricLabel={stage === 'running_native' ? 'Elapsed' : 'Scanned'}
            statusLabel={`Pipeline stage: ${stage.replace('_', ' ')}`}
            compact
          />
          {stage === 'prepare' && (
            <RevoPrepareStage
              app={app}
              inspectInfo={inspectInfo}
              isInspecting={isInspecting}
              isClosingProcs={isClosingProcs}
              createCheckpoint={createCheckpoint}
              setCreateCheckpoint={setCreateCheckpoint}
              scanMode={scanMode}
              setScanMode={setScanMode}
              silentMode={silentMode}
              setSilentMode={setSilentMode}
              onCloseLockingProcesses={handleCloseLockingProcesses}
            />
          )}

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

          {stage === 'review' && (
            <RevoReviewStage
              nativeResult={nativeResult}
              verification={verification}
              leftoverViewTab={leftoverViewTab}
              setLeftoverViewTab={setLeftoverViewTab}
              registryItems={registryItems}
              fileItems={fileItems}
              onSelectAllCurrent={selectAllCurrent}
              onToggleRegItem={toggleRegItem}
              onToggleFileItem={toggleFileItem}
            />
          )}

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

          {stage === 'complete' && (
            <RevoCompleteStage
              app={app}
              verification={verification}
              deleteResult={deleteResult}
              onRetryLockedCleanup={handleRetryLockedCleanup}
            />
          )}
        </div>

        {/* LIVE OPERATION & VERIFICATION CONSOLE */}
        <RevoConsoleLog
          opLogs={opLogs}
          logsExpanded={logsExpanded}
          setLogsExpanded={setLogsExpanded}
          logEndRef={logEndRef}
        />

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
                  onClick={skipLeftovers}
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
                onClick={() => onCompleted?.(buildCompletionPayload())}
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
    </dialog>
  );
}
