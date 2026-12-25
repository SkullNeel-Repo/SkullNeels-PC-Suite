import React, { useState, useEffect, useRef } from 'react';
import { 
  ShieldCheck, 
  ShieldAlert, 
  ShieldPlus, 
  RefreshCw, 
  Clock, 
  ExternalLink, 
  HardDrive, 
  Calendar, 
  CheckCircle2, 
  Loader2, 
  Plus,
  RotateCcw,
  AlertTriangle,
  Check
} from 'lucide-react';
import ChronoGaugeCard from '../components/ChronoGaugeCard';
import Icon3D from '../components/Icon3D';
import SafetyTierBadge from '../components/SafetyTierBadge';
import { useActionModal } from '../context/ActionModalContext';
import { useSafetyAndRig } from '../hooks/useSafetyAndRig';
import { getTabCache, patchTabCache } from '../utils/tabDataCache';
import SuiteProfileBackupCard from '../components/checkpoints/SuiteProfileBackupCard';
import SnapshotDiffModal from '../components/SnapshotDiffModal';

function formatLedgerState(kind, state) {
  if (!state || typeof state !== 'object') return 'Unknown';
  switch (kind) {
    case 'debloat_tweak': {
      const base = state.isApplied ? 'Applied (Debloated)' : 'Windows Default';
      if (state.ntfsDisableLastAccessUpdate !== undefined) {
        const hexLa = `0x${(Number(state.ntfsDisableLastAccessUpdate) >>> 0).toString(16)}`;
        return `${base} (8.3=${state.ntfsDisable8dot3NameCreation ?? '?'}, LastAccess=${hexLa})`;
      }
      return base;
    }
    case 'service_mode':
      return `${state.startType || 'Unknown'}${state.status ? ` (${state.status})` : ''}`;
    case 'gaming_ultra':
      return state.active ? 'Engaged (Max Performance)' : 'Balanced / Standby';
    case 'dns_adapter':
      if (state.isDhcp) return 'Automatic (DHCP)';
      return `${Array.isArray(state.ipv4) && state.ipv4.length > 0 ? state.ipv4.join(', ') : 'Custom'}${state.dohTemplate ? ' + DoH' : ''}`;
    case 'startup_item':
      return state.exists ? `Enabled (${state.command || state.path || 'Run Key'})` : 'Removed';
    default:
      return JSON.stringify(state);
  }
}

export default function CheckpointsTab({ onLog, isAdmin, embedded = false, autoPromptRevertAllSeq = 0, focusTargetId = null, focusSeq = 0 }) {
  const { runActionModal, showToast } = useActionModal();
  const { resolveSafety } = useSafetyAndRig();
  const restoreSafety = resolveSafety('checkpoints_restore_point');
  const ledgerSafety = resolveSafety('checkpoints_config_ledger');
  const revertAllSafety = resolveSafety('checkpoints_revert_all');
  const [points, setPoints] = useState(() => getTabCache('checkpoints')?.points || []);
  const [actionHistory, setActionHistory] = useState(() => getTabCache('checkpoints')?.actionHistory || []);
  const [ledger, setLedger] = useState(() => getTabCache('checkpoints')?.ledger || {
    entries: [],
    totalCount: 0,
    activeCount: 0,
    reversibleActiveCount: 0,
    revertedCount: 0,
    recoveredFromBackup: false
  });
  const [activeView, setActiveView] = useState('timeline'); // 'timeline' | 'ledger' | 'actions'
  const [isEnabled, setIsEnabled] = useState(() => {
    const cached = getTabCache('checkpoints');
    return cached && 'isEnabled' in cached ? cached.isEnabled : true;
  });
  const [restoreError, setRestoreError] = useState(() => getTabCache('checkpoints')?.restoreError || null);
  const [isLoading, setIsLoading] = useState(false);
  const [isCreating, setIsCreating] = useState(false);
  const [customDesc, setCustomDesc] = useState('');
  const [isFormOpen, setIsFormOpen] = useState(false);
  const [revertingId, setRevertingId] = useState(null);
  const [revertPlan, setRevertPlan] = useState(null);
  const [isPreparingRollback, setIsPreparingRollback] = useState(false);
  const [isRollingBackAll, setIsRollingBackAll] = useState(false);
  const [isDiffModalOpen, setIsDiffModalOpen] = useState(false);
  const [crashLogs, setCrashLogs] = useState([]);
  const [isLoadingCrashLog, setIsLoadingCrashLog] = useState(false);
  const lastHandledRevertSeqRef = useRef(0);

  const loadCrashLog = async () => {
    if (typeof window.electronAPI?.getCrashLog !== 'function') return;
    setIsLoadingCrashLog(true);
    try {
      const res = await window.electronAPI.getCrashLog();
      if (Array.isArray(res)) setCrashLogs(res);
      else if (res && Array.isArray(res.entries)) setCrashLogs(res.entries);
      else setCrashLogs([]);
    } catch {
      setCrashLogs([]);
    } finally {
      setIsLoadingCrashLog(false);
    }
  };

  useEffect(() => {
    loadCheckpoints(false);
    loadCrashLog();
  }, []);

  useEffect(() => {
    if (autoPromptRevertAllSeq > 0 && autoPromptRevertAllSeq !== lastHandledRevertSeqRef.current) {
      lastHandledRevertSeqRef.current = autoPromptRevertAllSeq;
      handleRequestRevertAll();
    }
  }, [autoPromptRevertAllSeq]);

  useEffect(() => {
    if (!focusTargetId) return;
    const targetToView = {
      'checkpoints-profile-backup': 'backup',
      'security-config-ledger': 'ledger',
      'security-restore-points': 'timeline'
    };
    if (targetToView[focusTargetId]) {
      setActiveView(targetToView[focusTargetId]);
    }
  }, [focusTargetId, focusSeq]);

  useEffect(() => {
    if (!revertPlan) return undefined;
    const onKeyDown = (e) => {
      if (e.key === 'Escape' && !isRollingBackAll) {
        setRevertPlan(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [revertPlan, isRollingBackAll]);

  const loadCheckpoints = async (force = true) => {
    const cached = getTabCache('checkpoints');
    if (force || !cached) setIsLoading(true);
    try {
      const pRp = window.electronAPI?.getRestorePoints
        ? Promise.resolve(window.electronAPI.getRestorePoints()).then((res) => {
            if (res && typeof res === 'object') {
              const enabledFlag = (res.enabled === null || res.enabled === undefined) ? null : Boolean(res.enabled);
              const errMsg = res.error ? String(res.error) : null;
              const pts = Array.isArray(res.points) ? res.points : [];
              setIsEnabled(enabledFlag);
              setRestoreError(errMsg);
              setPoints(pts);
              patchTabCache('checkpoints', { isEnabled: enabledFlag, restoreError: errMsg, points: pts });
            } else {
              setPoints([]);
              patchTabCache('checkpoints', { points: [] });
            }
          }).catch(() => {})
        : Promise.resolve();

      const pHist = window.electronAPI?.getActionHistory
        ? Promise.resolve(window.electronAPI.getActionHistory()).then((history) => {
            const safeHist = Array.isArray(history) ? history : [];
            setActionHistory(safeHist);
            patchTabCache('checkpoints', { actionHistory: safeHist });
          }).catch(() => {})
        : Promise.resolve();

      const pLedger = window.electronAPI?.getSuiteConfigLedger
        ? Promise.resolve(window.electronAPI.getSuiteConfigLedger()).then((data) => {
            if (data && typeof data === 'object') {
              const normalized = {
                entries: Array.isArray(data.entries) ? data.entries : [],
                totalCount: Number(data.totalCount) || 0,
                activeCount: Number(data.activeCount) || 0,
                reversibleActiveCount: Number(data.reversibleActiveCount) || 0,
                revertedCount: Number(data.revertedCount) || 0,
                recoveredFromBackup: Boolean(data.recoveredFromBackup)
              };
              setLedger(normalized);
              patchTabCache('checkpoints', { ledger: normalized });
            }
          }).catch(() => {})
        : Promise.resolve();

      await Promise.all([pRp, pHist, pLedger]);
    } catch (e) {
      console.error(e);
    } finally {
      setIsLoading(false);
    }
  };

  const handleRevertSingleEntry = async (entry) => {
    if (!entry || revertingId || isRollingBackAll) return;
    setRevertingId(entry.id);
    onLog?.({
      title: `Reverting Suite Change: ${entry.label}`,
      type: 'info',
      message: `Restoring ${entry.label} back to original pre-suite baseline...`
    });
    try {
      const res = await window.electronAPI?.revertLedgerEntry?.(entry.id);
      if (res?.success) {
        const msg = `Restored "${entry.label}" to its original pre-suite baseline.`;
        showToast?.({
          title: 'Configuration Reverted',
          statusLabel: 'REVERTED',
          type: 'success',
          message: msg
        });
        onLog?.({ title: 'Suite Change Reverted', type: 'success', message: msg });
        await loadCheckpoints(true);
      } else {
        const errMsg = res?.error || `Failed to revert "${entry.label}".`;
        showToast?.({
          title: 'Revert Failed',
          statusLabel: 'FAILED',
          type: 'error',
          message: errMsg,
          requiresAdmin: !isAdmin
        });
        onLog?.({ title: 'Revert Failed', type: 'error', message: errMsg });
      }
    } catch (err) {
      showToast?.({
        title: 'Revert Error',
        statusLabel: 'ERROR',
        type: 'error',
        message: err?.message || 'Unexpected error reverting configuration.',
        requiresAdmin: !isAdmin
      });
      onLog?.({ title: 'Revert Error', type: 'error', message: err?.message });
    } finally {
      setRevertingId(null);
    }
  };

  const handleRequestRevertAll = async () => {
    if (isPreparingRollback || isRollingBackAll) return;
    setIsPreparingRollback(true);
    try {
      const planRes = await window.electronAPI?.revertAllSuiteChanges?.({ dryRun: true });
      if (!planRes || !Array.isArray(planRes.plan) || planRes.plan.length === 0) {
        showToast?.({
          title: 'Nothing to Roll Back',
          statusLabel: 'CLEAN',
          type: 'info',
          message: 'All tracked suite modifications have already been reverted or none are active.'
        });
        return;
      }
      setActiveView('ledger');
      setRevertPlan(planRes);
    } catch (err) {
      showToast?.({
        title: 'Dry-Run Failed',
        statusLabel: 'ERROR',
        type: 'error',
        message: err?.message || 'Could not preview rollback plan.'
      });
    } finally {
      setIsPreparingRollback(false);
    }
  };

  const handleConfirmRevertAll = async () => {
    if (!revertPlan || !Array.isArray(revertPlan.plan) || revertPlan.plan.length === 0) return;
    const planItems = revertPlan.plan;
    setRevertPlan(null);
    setIsRollingBackAll(true);

    try {
      await runActionModal({
        title: 'Revert All Suite Changes',
        subtitle: `Rolling back ${planItems.length} tracked suite modification(s) to original baseline`,
        iconName: 'ledger_rollback',
        mode: 'actions',
        steps: planItems.map(item => ({
          id: item.id,
          name: item.label,
          detailBadge: item.category,
          pendingMessage: item.reversible
            ? `Queued to restore ${item.label} to original state...`
            : 'Non-reversible item (will skip safely)...'
        })),
        executor: async ({ startStep, finishStep, setNote, signal }) => {
          for (let i = 0; i < planItems.length; i++) {
            if (signal?.aborted) break;
            const item = planItems[i];
            startStep(i, `Reverting (${i + 1}/${planItems.length}): ${item.label}...`);

            if (!item.reversible) {
              finishStep(i, {
                category: 'debloater',
                name: item.label,
                success: true,
                actionStatus: 'SKIPPED',
                detailBadge: item.category,
                message: item.revertReason || 'Requires manual restoration.'
              });
              continue;
            }

            try {
              const res = await window.electronAPI?.revertLedgerEntry?.(item.id);
              if (res?.success) {
                const msg = `Restored "${item.label}" to original baseline (${formatLedgerState(item.kind, item.toState)}).`;
                finishStep(i, {
                  category: 'debloater',
                  name: item.label,
                  success: true,
                  actionStatus: 'REVERTED',
                  reverted: true,
                  detailBadge: item.category,
                  message: msg
                });
                onLog?.({ title: `Reverted: ${item.label}`, type: 'success', message: msg });
              } else {
                const errMsg = res?.error || `Could not revert "${item.label}".`;
                finishStep(i, {
                  category: 'debloater',
                  name: item.label,
                  success: false,
                  error: errMsg,
                  requiresAdmin: !isAdmin,
                  detailBadge: item.category
                });
                onLog?.({ title: `Revert Failed: ${item.label}`, type: 'error', message: errMsg });
              }
            } catch (err) {
              finishStep(i, {
                category: 'debloater',
                name: item.label,
                success: false,
                error: err?.message || 'Unexpected rollback error.',
                requiresAdmin: !isAdmin,
                detailBadge: item.category
              });
            }
          }
          setNote('Refreshing Config Ledger & Restore telemetry...');
          await loadCheckpoints(true);
        }
      });
    } finally {
      setIsRollingBackAll(false);
    }
  };

  const handleCreateManualCheckpoint = async (e) => {
    e.preventDefault();
    const desc = customDesc.trim() || `Manual Checkpoint (${new Date().toLocaleDateString()})`;
    setIsCreating(true);
    onLog({
      title: 'Creating System Restore Point',
      type: 'info',
      message: `Creating Windows System Protection checkpoint: "${desc}"...`
    });

    try {
      await runActionModal({
        title: `Create System Restore Point: "${desc}"`,
        subtitle: 'Registering shadow-copy snapshot via Windows System Protection',
        iconName: 'checkpoints',
        mode: 'actions',
        steps: [{ id: 'create_rp', name: `Snapshot: "${desc}"`, pendingMessage: 'Writing restore point on drive C:...' }],
        executor: async ({ startStep, finishStep }) => {
          startStep(0, `Creating Windows restore point "${desc}"...`);
          try {
            const res = await window.electronAPI.createRestorePoint(desc);
            if (res && res.success) {
              const isCapped = Boolean(res.throttledByFrequencyCap);
              const msg = isCapped
                ? (res.warning || 'Windows skipped creating a second restore point because one was already created within the last 24 hours (SystemRestorePointCreationFrequency cap).')
                : `Restore point "${desc}" was registered into Windows System Protection.`;
              finishStep(0, {
                category: 'checkpoint',
                success: true,
                actionStatus: isCapped ? '24H CAP ACTIVE' : 'COMPLETED',
                message: msg
              });
              onLog({
                title: isCapped ? 'Restore Point 24h Frequency Cap' : 'Checkpoint Created',
                type: isCapped ? 'warning' : 'success',
                message: msg
              });
              if (isCapped) {
                showToast?.({
                  title: 'Windows 24-Hour Restore Cap',
                  statusLabel: 'CAPPED',
                  type: 'warning',
                  message: msg
                });
              }
              setCustomDesc('');
              setIsFormOpen(false);
              await loadCheckpoints();
            } else {
              const errMsg = res?.error || 'Requires Administrator rights and Windows System Restore enabled on drive C:.';
              finishStep(0, { category: 'checkpoint', success: false, error: errMsg, requiresAdmin: !isAdmin });
              onLog({ title: 'Checkpoint Failed', type: 'error', message: errMsg });
            }
          } catch (err) {
            finishStep(0, { category: 'checkpoint', success: false, error: err.message, requiresAdmin: !isAdmin });
            onLog({ title: 'Checkpoint Error', type: 'error', message: err.message });
          }
        }
      });
    } finally {
      setIsCreating(false);
    }
  };

  const handleLaunchWindowsRestore = async () => {
    onLog({
      title: 'Launching Windows System Restore',
      type: 'info',
      message: 'Spawning Windows System Restore Wizard (rstrui.exe)...'
    });
    try {
      await window.electronAPI?.openSystemRestoreWizard?.();
      onLog({
        title: 'System Restore Wizard Opened',
        type: 'success',
        message: 'Windows System Restore Wizard (rstrui.exe) launched cleanly.'
      });
      showToast({
        title: 'System Restore Wizard Launched',
        statusLabel: 'LAUNCHED',
        type: 'success',
        message: 'Microsoft System Restore (rstrui.exe) opened in a separate window.'
      });
    } catch (err) {
      onLog({ title: 'Wizard Launch Error', type: 'error', message: err.message });
      showToast({
        title: 'Wizard Launch Error',
        statusLabel: 'FAILED',
        type: 'error',
        message: err.message || 'Could not launch rstrui.exe.'
      });
    }
  };

  const formatCreationTime = (timeStr) => {
    if (!timeStr) return 'Unknown Date';
    // Format if e.g. 20261124114205.000000-000 or ISO
    if (typeof timeStr === 'string' && timeStr.length >= 14 && /^\d{14}/.test(timeStr)) {
      const year = timeStr.substring(0, 4);
      const month = timeStr.substring(4, 6);
      const day = timeStr.substring(6, 8);
      const hour = timeStr.substring(8, 10);
      const min = timeStr.substring(10, 12);
      const sec = timeStr.substring(12, 14);
      return `${day}/${month}/${year} at ${hour}:${min}:${sec}`;
    }
    try {
      const d = new Date(timeStr);
      if (!isNaN(d.getTime())) {
        return d.toLocaleString();
      }
    } catch {}
    return String(timeStr);
  };

  return (
    <div className="w-full max-w-[104rem] mx-auto space-y-5 lg:space-y-6 font-sans">
      
      {/* Header Bar */}
      <div className={`flex flex-col sm:flex-row sm:items-center justify-between gap-4 ${embedded ? '' : 'border-b border-[#1b2230] pb-4'}`}>
        {embedded ? (
          <p className="text-xs text-slate-400">
            Timeline of Windows System Protection restore points, pre-action snapshots, and recovery rollback.
          </p>
        ) : (
        <div>
          <div className="flex items-center space-x-3">
            <Icon3D name="checkpoints" size={34} active />
            <div>
              <div className="flex items-center space-x-2">
                <h2 className="text-base font-extrabold text-white tracking-wider uppercase font-sans">
                  Safety Checkpoints & System Restore History
                </h2>
                <span className="chrono-badge bg-[#ff5500]/15 text-[#ff5500] border border-[#ff5500]/40">
                  {points.length} SNAPSHOTS
                </span>
              </div>
              <p className="text-xs text-slate-400 mt-0.5">
                Timeline of all Windows System Protection restore points, pre-action snapshots, and recovery rollback.
              </p>
            </div>
          </div>
        </div>
        )}

        {/* Top Actions */}
        <div className="flex items-center space-x-2.5">
          <button
            onClick={() => setIsFormOpen(!isFormOpen)}
            className="flex items-center space-x-1.5 px-3 py-1.5 rounded-xl chrono-btn text-xs font-mono font-bold uppercase tracking-wider transition cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>CREATE CHECKPOINT</span>
          </button>

          <button
            onClick={handleLaunchWindowsRestore}
            title="Launch Windows System Restore recovery wizard"
            className="flex items-center space-x-1.5 px-3 py-1.5 rounded-xl chrono-btn-subtle text-xs font-mono font-bold text-slate-200 transition cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5 text-[#ff5500]" />
            <span>LAUNCH RESTORE WIZARD</span>
          </button>

          <button
            onClick={() => loadCheckpoints(true)}
            disabled={isLoading}
            className="p-2 rounded-xl chrono-btn-subtle text-slate-400 hover:text-white transition cursor-pointer"
            title="Refresh history"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin text-[#ff5500]' : ''}`} />
          </button>
        </div>
      </div>

      {/* Manual Checkpoint Creation Drawer */}
      {isFormOpen && (
        <form onSubmit={handleCreateManualCheckpoint} className="chrono-plate rounded-2xl p-5 shadow-2xl space-y-3 animate-in fade-in slide-in-from-top-2 duration-150">
          <div className="flex items-center justify-between border-b border-[#1b2230] pb-2">
            <span className="text-xs font-mono font-bold text-white uppercase tracking-wider">
              CREATE WINDOWS RESTORE POINT
            </span>
            <button type="button" onClick={() => setIsFormOpen(false)} className="text-slate-400 hover:text-white text-xs">
              Cancel
            </button>
          </div>

          <div className="flex flex-col sm:flex-row gap-3">
            <input
              type="text"
              value={customDesc}
              onChange={(e) => setCustomDesc(e.target.value)}
              placeholder="e.g. PC Suite: Manual Snapshot before major app install"
              className="flex-1 bg-[#07090e] border border-[#1b2230] rounded-xl px-3.5 py-2 text-xs font-mono text-slate-100 placeholder:text-slate-600 focus:outline-none focus:border-[#ff5500]"
              required
            />
            <button
              type="submit"
              disabled={isCreating}
              className="px-5 py-2 rounded-xl chrono-btn text-xs font-mono font-bold uppercase tracking-wider transition cursor-pointer shrink-0 flex items-center space-x-1.5"
            >
              {isCreating ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <ShieldPlus className="w-3.5 h-3.5" />}
              <span>{isCreating ? 'CREATING...' : 'SAVE CHECKPOINT'}</span>
            </button>
          </div>
        </form>
      )}

      {/* System Protection Health Banner */}
      <div className="chrono-plate rounded-2xl p-4 shadow-xl space-y-3 font-mono text-xs">
        <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
          <div className="flex items-center space-x-4">
            <ChronoGaugeCard
              size="sm"
              percent={isEnabled === true ? 100 : isEnabled === null ? 50 : 15}
              valueText={isEnabled === null ? '?' : `${points.length}`}
              label="POINTS"
              accentColor={isEnabled === true ? '#22f3c4' : isEnabled === null ? '#f59e0b' : '#ef4444'}
            />
            <div>
              <span className="font-bold text-white uppercase tracking-wider">
                Windows System Protection Status:
              </span>
              <span className={
                isEnabled === true
                  ? 'text-[#22f3c4] font-bold ml-2'
                  : isEnabled === null
                    ? 'text-amber-400 font-bold ml-2'
                    : 'text-rose-400 font-bold ml-2'
              }>
                {isEnabled === true ? 'ENABLED ON DRIVE C:' : isEnabled === null ? 'STATUS UNAVAILABLE' : 'DISABLED'}
              </span>
              <div className="text-[11px] text-slate-400 font-sans mt-0.5">
                {restoreError
                  ? `System Restore query reported: ${restoreError}${!isAdmin ? ' (Run as Administrator to inspect Windows Shadow Copies.)' : ''}`
                  : 'Windows maintains shadow copies on disk to allow restoring system files, registry hives, and drivers.'}
              </div>
            </div>
          </div>

          <span className="text-[11px] bg-black/60 text-slate-400 border border-white/5 px-2.5 py-1 rounded-lg">
            TOTAL RECOVERY POINTS: <strong className="text-white">{points.length}</strong>
          </span>
        </div>

        <SafetyTierBadge
          compact
          safety={restoreSafety}
          onLog={onLog}
          showToast={showToast}
        />
      </div>

      {/* Suite Config Ledger & Instant Rollback Banner */}
      <div data-search-target="security-config-ledger" className="chrono-plate rounded-2xl p-4 shadow-xl border-t border-t-cyan-500/40 space-y-3">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="flex items-start space-x-3">
            <div className="w-10 h-10 rounded-xl bg-cyan-950/50 border border-cyan-500/40 flex items-center justify-center shrink-0">
              <Icon3D name="ledger_rollback" size={26} active />
            </div>
            <div className="space-y-0.5">
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="text-xs font-extrabold text-white uppercase tracking-wider font-sans">
                  Suite Config Ledger &amp; Instant Rollback
                </h3>
                <span className={`text-[10px] font-mono font-bold px-2 py-0.5 rounded-full border ${
                  ledger.activeCount > 0
                    ? 'bg-amber-950/70 text-amber-300 border-amber-500/45'
                    : 'bg-emerald-950/70 text-emerald-300 border-emerald-500/45'
                }`}>
                  {ledger.activeCount} ACTIVE MODIFICATION(S)
                </span>
                {ledger.recoveredFromBackup && (
                  <span className="text-[10px] font-mono font-bold px-2 py-0.5 rounded-full border bg-cyan-950/70 text-cyan-300 border-cyan-500/40">
                    RECOVERED FROM .BAK
                  </span>
                )}
              </div>
              <p className="text-xs text-slate-400 font-sans">
                First-touch baseline snapshot of every debloat tweak, service mode, Gaming Ultra, DNS override, and startup change made by this suite.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setIsDiffModalOpen(true)}
              data-testid="open-snapshot-diff"
              className="px-3.5 py-2 rounded-xl chrono-btn-subtle text-xs font-mono font-bold text-slate-200 hover:text-white transition cursor-pointer"
            >
              VIEW BEFORE VS. CURRENT DIFF
            </button>
            <button
              type="button"
              onClick={() => setActiveView('ledger')}
              className="px-3.5 py-2 rounded-xl chrono-btn-subtle text-xs font-mono font-bold text-cyan-300 hover:text-white transition cursor-pointer"
            >
              INSPECT LEDGER ({ledger.totalCount})
            </button>
            <button
              type="button"
              onClick={handleRequestRevertAll}
              disabled={ledger.reversibleActiveCount === 0 || isPreparingRollback || isRollingBackAll}
              className={`px-4 py-2 rounded-xl text-xs font-mono font-extrabold uppercase tracking-wider transition flex items-center space-x-1.5 ${
                ledger.reversibleActiveCount === 0 || isPreparingRollback || isRollingBackAll
                  ? 'chrono-well border border-white/[0.06] text-slate-500 cursor-not-allowed'
                  : 'chrono-btn cursor-pointer'
              }`}
            >
              {isPreparingRollback || isRollingBackAll ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <RotateCcw className="w-3.5 h-3.5" />
              )}
              <span>REVERT ALL SUITE CHANGES ({ledger.reversibleActiveCount})</span>
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-2.5">
          <SafetyTierBadge
            variant="banner"
            title="Config Ledger Tracking"
            safety={ledgerSafety}
            onLog={onLog}
            showToast={showToast}
          />
          <SafetyTierBadge
            variant="banner"
            title="Guarded Revert All Action"
            safety={revertAllSafety}
            restoreLabel="Revert All Suite Changes"
            onLog={onLog}
            showToast={showToast}
          />
        </div>
      </div>

      {/* Guarded Dry-Run Confirmation Strip */}
      {revertPlan && (
        <div
          role="alertdialog"
          aria-labelledby="revert-all-guard-title"
          className="chrono-plate rounded-2xl p-5 border-2 sn-tone-warn shadow-2xl space-y-3"
        >
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-amber-500/25 pb-3">
            <div className="flex items-center space-x-2.5">
              <AlertTriangle className="w-5 h-5 text-amber-400 shrink-0" />
              <div>
                <h4 id="revert-all-guard-title" className="text-xs font-extrabold text-white uppercase tracking-wider">
                  Confirm Rollback Dry-Run Preview
                </h4>
                <p className="text-xs opacity-90">
                  {revertPlan.reversibleCount} setting(s) will be restored to their captured pre-suite original baselines
                  {revertPlan.nonReversibleCount > 0 ? `, and ${revertPlan.nonReversibleCount} non-reversible shortcut entry(s) will be skipped.` : '.'}
                </p>
              </div>
            </div>
            <div className="flex items-center space-x-2 shrink-0">
              <button
                type="button"
                onClick={() => setRevertPlan(null)}
                className="px-3.5 py-2 rounded-xl chrono-btn-subtle text-xs font-mono font-bold text-slate-300 cursor-pointer"
              >
                CANCEL
              </button>
              <button
                type="button"
                onClick={handleConfirmRevertAll}
                className="px-4 py-2 rounded-xl chrono-btn text-xs font-mono font-extrabold uppercase tracking-wider flex items-center space-x-1.5 cursor-pointer"
              >
                <Check className="w-3.5 h-3.5" />
                <span>CONFIRM &amp; ROLLBACK ({revertPlan.reversibleCount})</span>
              </button>
            </div>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-2 max-h-48 overflow-y-auto pr-1 font-mono text-[11px]">
            {revertPlan.plan.map((item) => (
              <div key={item.id} className="chrono-well p-2.5 rounded-xl flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <div className="text-white font-bold truncate">{item.label}</div>
                  <div className="text-[10px] text-slate-400 truncate">
                    {formatLedgerState(item.kind, item.fromState)} → <span className="text-emerald-300">{formatLedgerState(item.kind, item.toState)}</span>
                  </div>
                </div>
                <span className={`text-[9px] px-1.5 py-0.5 rounded border shrink-0 ${
                  item.reversible
                    ? 'bg-cyan-950/60 border-cyan-500/40 text-cyan-300'
                    : 'bg-slate-900 border-white/10 text-slate-400'
                }`}>
                  {item.reversible ? 'REVERT' : 'SKIP'}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* View Switcher: System Restore Points vs Suite Config Ledger vs Action Audit Trail */}
      <div
        role="tablist"
        aria-label="Recovery and rollback views"
        className="flex flex-wrap items-center gap-2 border-b border-white/[0.08] pb-2 font-mono text-xs"
      >
        <button
          type="button"
          role="tab"
          id="tab-restore-timeline"
          aria-selected={activeView === 'timeline'}
          onClick={() => setActiveView('timeline')}
          className={`px-3 py-1.5 rounded-xl font-bold transition cursor-pointer flex items-center space-x-2 ${
            activeView === 'timeline'
              ? 'bg-[#ff5500]/20 border border-[#ff5500] text-white shadow-[0_0_12px_rgba(255,85,0,0.3)]'
              : 'chrono-btn-subtle text-slate-400'
          }`}
        >
          <Icon3D name="checkpoints" size={14} active={activeView === 'timeline'} />
          <span>WINDOWS RESTORE POINTS ({points.length})</span>
        </button>

        <button
          type="button"
          role="tab"
          id="tab-config-ledger"
          aria-selected={activeView === 'ledger'}
          onClick={() => setActiveView('ledger')}
          className={`px-3 py-1.5 rounded-xl font-bold transition cursor-pointer flex items-center space-x-2 ${
            activeView === 'ledger'
              ? 'bg-[#ff5500]/20 border border-[#ff5500] text-white shadow-[0_0_12px_rgba(255,85,0,0.3)]'
              : 'chrono-btn-subtle text-slate-400'
          }`}
        >
          <Icon3D name="ledger_rollback" size={14} active={activeView === 'ledger'} />
          <span>SUITE CONFIG LEDGER ({ledger.activeCount}/{ledger.totalCount})</span>
        </button>

        <button
          type="button"
          role="tab"
          id="tab-action-audit"
          aria-selected={activeView === 'actions'}
          onClick={() => setActiveView('actions')}
          className={`px-3 py-1.5 rounded-xl font-bold transition cursor-pointer flex items-center space-x-2 ${
            activeView === 'actions'
              ? 'bg-[#ff5500]/20 border border-[#ff5500] text-white shadow-[0_0_12px_rgba(255,85,0,0.3)]'
              : 'chrono-btn-subtle text-slate-400'
          }`}
        >
          <Icon3D name="overview" size={14} active={activeView === 'actions'} />
          <span>ACTION TIMELINE ({actionHistory.length})</span>
        </button>

        <button
          type="button"
          role="tab"
          id="tab-profile-backup"
          aria-selected={activeView === 'backup'}
          onClick={() => setActiveView('backup')}
          className={`px-3 py-1.5 rounded-xl font-bold transition cursor-pointer flex items-center space-x-2 ${
            activeView === 'backup'
              ? 'bg-[#ff5500]/20 border border-[#ff5500] text-white shadow-[0_0_12px_rgba(255,85,0,0.3)]'
              : 'chrono-btn-subtle text-slate-400'
          }`}
        >
          <Icon3D name="diag_export" size={14} active={activeView === 'backup'} />
          <span>SUITE PROFILE BACKUP</span>
        </button>
      </div>

      {activeView === 'backup' ? (
        <SuiteProfileBackupCard onLog={onLog} />
      ) : activeView === 'ledger' ? (
        <div role="tabpanel" aria-labelledby="tab-config-ledger" className="space-y-3 font-mono">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span id="config-ledger-caption" className="text-[10px] font-bold text-slate-400 uppercase tracking-widest">
              ATOMIC SUITE CONFIGURATION BASELINE LEDGER ({ledger.totalCount} ENTRIES)
            </span>
            <span className="text-[10px] text-slate-500">
              ORIGINAL BASELINE LOCKED ON FIRST MODIFICATION
            </span>
          </div>

          {ledger.entries.length === 0 ? (
            <div className="chrono-well p-8 rounded-2xl text-center text-xs text-slate-400 space-y-2">
              <div>No suite configuration modifications recorded in ledger yet.</div>
              <div className="text-[11px] text-slate-500 font-sans">
                When you toggle Windows Debloaters, Background Services, Gaming Ultra Mode, DNS Profiles, or Startup items, their pre-suite baseline is captured here automatically.
              </div>
            </div>
          ) : (
            <div
              tabIndex={0}
              role="region"
              aria-labelledby="config-ledger-caption"
              className="chrono-plate rounded-2xl overflow-auto max-h-[54vh] border border-white/[0.08]"
            >
              <table className="w-full text-left border-collapse text-xs">
                <caption className="sr-only">Suite Config Ledger entries and rollback controls</caption>
                <thead className="sticky top-0 z-10 bg-[#0b0f17]/95 backdrop-blur border-b border-white/10 text-[10px] uppercase tracking-wider text-slate-400">
                  <tr>
                    <th scope="col" className="px-4 py-3 font-bold">Setting / Target</th>
                    <th scope="col" className="px-4 py-3 font-bold">Original Baseline</th>
                    <th scope="col" className="px-4 py-3 font-bold">Current State</th>
                    <th scope="col" className="px-4 py-3 font-bold">Status</th>
                    <th scope="col" className="px-4 py-3 font-bold text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/[0.06]">
                  {ledger.entries.map((entry) => {
                    const isModified = entry.status !== 'reverted';
                    const isBusy = revertingId === entry.id;
                    return (
                      <tr key={entry.id} className="hover:bg-white/[0.02] transition">
                        <th scope="row" className="px-4 py-3 font-sans font-bold text-white align-top">
                          <div className="text-xs font-bold text-white">{entry.label}</div>
                          <div className="text-[10px] font-mono text-slate-400 mt-0.5">
                            {entry.category} • {entry.updatedAt ? new Date(entry.updatedAt).toLocaleString() : ''}
                          </div>
                        </th>
                        <td className="px-4 py-3 text-[11px] text-emerald-300 align-top">
                          {formatLedgerState(entry.kind, entry.originalState)}
                        </td>
                        <td className="px-4 py-3 text-[11px] text-slate-200 align-top">
                          {formatLedgerState(entry.kind, entry.currentState)}
                        </td>
                        <td className="px-4 py-3 align-top">
                          <span className={`inline-block text-[10px] font-bold px-2 py-0.5 rounded-full border ${
                            !isModified
                              ? 'bg-cyan-950/60 text-cyan-300 border-cyan-500/45'
                              : entry.reversible
                                ? 'bg-amber-950/60 text-amber-300 border-amber-500/45'
                                : 'bg-slate-900 text-slate-400 border-white/15'
                          }`}>
                            {!isModified ? 'REVERTED' : entry.reversible ? 'MODIFIED' : 'MANUAL'}
                          </span>
                        </td>
                        <td className="px-4 py-3 text-right align-top">
                          {isModified && entry.reversible ? (
                            <button
                              type="button"
                              aria-label={`Revert ${entry.label}`}
                              onClick={() => handleRevertSingleEntry(entry)}
                              disabled={Boolean(revertingId) || isRollingBackAll}
                              className="px-3 py-1.5 rounded-xl chrono-btn-subtle text-[11px] font-bold text-amber-300 hover:text-white hover:border-amber-500/50 transition inline-flex items-center space-x-1.5 cursor-pointer disabled:opacity-50"
                            >
                              {isBusy ? <Loader2 className="w-3 h-3 animate-spin" /> : <RotateCcw className="w-3 h-3" />}
                              <span>REVERT</span>
                            </button>
                          ) : (
                            <span className="text-[10px] text-slate-500">
                              {!isModified ? 'At Baseline' : 'Manual Only'}
                            </span>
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
      ) : activeView === 'timeline' ? (
        /* Checkpoint History Timeline */
        <div className="space-y-3 font-mono">
          <div className="flex items-center justify-between">
            <span className="text-[10px] font-bold text-slate-500 uppercase tracking-widest">
              RESTORE POINT AUDIT TIMELINE
            </span>
            <span className="text-[10px] text-slate-500">
              ORDERED BY CREATION SEQUENCE
            </span>
          </div>

          {isLoading ? (
            <div className="chrono-well p-8 rounded-2xl text-center text-xs text-slate-400 flex items-center justify-center space-x-2">
              <Loader2 className="w-4 h-4 animate-spin text-[#ff5500]" />
              <span>Querying Windows System Restore sequence table...</span>
            </div>
          ) : points.length === 0 ? (
            <div className="chrono-well p-8 rounded-2xl text-center text-xs text-slate-500 space-y-2">
              <div>No previous restore points found in Windows System Protection history.</div>
              <div className="text-[11px] text-slate-400 font-sans">
                Click Create Checkpoint above to generate your first baseline system snapshot.
              </div>
            </div>
          ) : (
            <div className="grid grid-cols-1 xl:grid-cols-2 gap-3">
              {points.map((p, idx) => (
                <div 
                  key={p.sequenceNumber || idx}
                  className="chrono-plate rounded-xl p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:border-slate-700 transition"
                >
                  <div className="space-y-1">
                    <div className="flex items-center space-x-2.5">
                      <span className="text-xs font-bold text-[#ff5500] bg-[#ff5500]/10 px-2 py-0.5 rounded border border-[#ff5500]/30">
                        #{typeof p.sequenceNumber === 'number' || typeof p.sequenceNumber === 'string' ? p.sequenceNumber : (points.length - idx)}
                      </span>
                      <h3 className="text-xs font-bold text-white tracking-wide font-sans">
                        {typeof p.description === 'string' ? p.description : 'System Restore Snapshot'}
                      </h3>
                      <span className="text-[9px] bg-black/80 text-cyan-400 border border-cyan-800/40 px-1.5 py-0.2 rounded uppercase">
                        {typeof p.restorePointType === 'string' || typeof p.restorePointType === 'number' ? p.restorePointType : 'MODIFY_SETTINGS'}
                      </span>
                    </div>

                    <div className="flex items-center space-x-3 text-[11px] text-slate-400 pl-8">
                      <div className="flex items-center space-x-1">
                        <Clock className="w-3 h-3 text-slate-500" />
                        <span>Created: <strong className="text-slate-300">{formatCreationTime(p.creationTime)}</strong></span>
                      </div>
                    </div>
                  </div>

                  <div className="shrink-0 flex items-center space-x-2 self-end sm:self-center">
                    <span className="text-[10px] text-emerald-400 bg-emerald-950/60 border border-emerald-500/40 px-2 py-0.5 rounded font-bold">
                      VALID SNAPSHOT
                    </span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      ) : (
        /* Action Audit Log: Before/After Which Actions Checkpoints Were Created */
        <div className="space-y-3 font-mono">
          <div className="flex items-center justify-between">
            <span className="text-[10px] font-bold text-slate-500 uppercase tracking-widest">
              ACTIONS EXECUTED & ASSOCIATED CHECKPOINTS
            </span>
            <span className="text-[10px] text-slate-500">
              AUDITED LOG OF SUITE ACTIONS
            </span>
          </div>

          <SafetyTierBadge
            variant="banner"
            title="Action & Checkpoint Audit Trail"
            safety={{
              tier: 'safe_recommended',
              plainSummary: 'Read-only log showing every high-impact action executed by the suite and whether you opted to capture a Windows System Restore Point beforehand.',
              expectedImpact: 'Full auditability of system changes and restore points.',
              sideEffects: 'None (read-only audit timeline).',
              nativeMethod: 'Local JSON checkpoint history store.',
              chips: []
            }}
            onLog={onLog}
            showToast={showToast}
          />

          {actionHistory.length === 0 ? (
            <div className="chrono-well p-8 rounded-2xl text-center text-xs text-slate-500 space-y-2">
              <div>No safety actions logged in this session yet.</div>
              <div className="text-[11px] text-slate-600 font-sans">
                When you perform high-impact optimizations, debloats, or network resets, each action and its restore checkpoint decision is recorded here.
              </div>
            </div>
          ) : (
            <div className="grid grid-cols-1 xl:grid-cols-2 gap-3">
              {actionHistory.map((act) => (
                <div 
                  key={act.id}
                  className="chrono-plate rounded-xl p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:border-slate-700 transition"
                >
                  <div className="space-y-1">
                    <div className="flex items-center space-x-2.5">
                      <span className={`text-[10px] font-bold px-2 py-0.5 rounded border ${
                        act.checkpointCreated
                          ? 'bg-emerald-950/60 text-emerald-400 border-emerald-500/50'
                          : 'bg-amber-950/60 text-amber-400 border-amber-500/50'
                      }`}>
                        {act.checkpointCreated ? '🛡️ CHECKPOINT CREATED' : '⚡ DIRECT PROCEED'}
                      </span>
                      <h3 className="text-xs font-bold text-white tracking-wide font-sans">
                        {typeof act.actionName === 'string' ? act.actionName : 'System Action'}
                      </h3>
                      <span className="text-[9px] bg-black/80 text-slate-400 border border-white/10 px-1.5 py-0.2 rounded uppercase">
                        {typeof act.actionCategory === 'string' ? act.actionCategory : 'System'}
                      </span>
                    </div>

                    <div className="text-[11px] text-slate-400 pl-2 space-y-0.5">
                      {typeof act.checkpointDescription === 'string' && act.checkpointDescription && (
                        <div>
                          Snapshot: <strong className="text-slate-200">{act.checkpointDescription}</strong>
                        </div>
                      )}
                      <div className="flex items-center space-x-2 text-[10px] text-slate-500">
                        <Clock className="w-3 h-3" />
                        <span>Timestamp: {new Date(act.timestamp).toLocaleString()}</span>
                        <span>•</span>
                        <span className="text-emerald-400">{typeof act.status === 'string' ? act.status : 'Completed'}</span>
                      </div>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Offline Crash Log Summary */}
      <div data-testid="offline-crash-log-card" className="chrono-plate rounded-2xl p-4 shadow-xl space-y-3 font-mono text-xs">
        <div className="flex items-center justify-between gap-3">
          <div className="space-y-0.5 min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <h3 className="text-xs font-extrabold text-white uppercase tracking-wider font-sans">
                Offline Crash Log
              </h3>
              <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full border ${
                crashLogs.length > 0 ? 'sn-tone-warn' : 'sn-tone-success'
              }`}>
                {crashLogs.length === 0 ? 'CLEAN · 0 CRASHES' : `${crashLogs.length} RECORDED`}
              </span>
            </div>
            <p className="text-[11px] text-slate-400 font-sans">
              Local-only crash reports captured offline for troubleshooting. Nothing is ever uploaded automatically.
            </p>
          </div>
          <button
            type="button"
            onClick={loadCrashLog}
            disabled={isLoadingCrashLog}
            className="p-2 rounded-xl chrono-btn-subtle text-slate-300 hover:text-white transition cursor-pointer disabled:opacity-50 shrink-0"
            title="Refresh offline crash log"
            aria-label="Refresh offline crash log"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isLoadingCrashLog ? 'animate-spin' : ''}`} />
          </button>
        </div>

        {crashLogs.length === 0 ? (
          <div className="chrono-well rounded-xl px-4 py-3 text-[11px] text-slate-400 font-sans">
            No offline crashes recorded — suite is running cleanly.
          </div>
        ) : (
          <div className="space-y-2 max-h-56 overflow-y-auto pr-1">
            {crashLogs.slice(0, 10).map((entry, idx) => (
              <details
                key={entry.id || `${entry.timestamp || idx}-${idx}`}
                className="chrono-well rounded-xl border border-white/[0.08] p-3"
              >
                <summary className="cursor-pointer flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-200 list-none">
                  <span className="font-bold truncate">
                    {entry.source || entry.process || 'App Process'}: {entry.message || entry.error || 'Unexpected error'}
                  </span>
                  <span className="text-[10px] text-slate-400 shrink-0">
                    {entry.timestamp ? new Date(entry.timestamp).toLocaleString() : 'Unknown time'}
                  </span>
                </summary>
                {(entry.stack || entry.details) && (
                  <pre className="mt-2 pt-2 border-t border-white/[0.08] text-[10px] text-slate-400 whitespace-pre-wrap break-words max-h-36 overflow-y-auto">
                    {String(entry.stack || entry.details)}
                  </pre>
                )}
              </details>
            ))}
          </div>
        )}
      </div>

      <SnapshotDiffModal
        isOpen={isDiffModalOpen}
        onClose={() => setIsDiffModalOpen(false)}
        ledgerEntries={ledger.entries}
        onRevertEntry={handleRevertSingleEntry}
        revertingId={revertingId}
        onRefresh={() => loadCheckpoints(true)}
      />

    </div>
  );
}
