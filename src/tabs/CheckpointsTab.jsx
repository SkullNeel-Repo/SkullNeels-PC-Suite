import React, { useState, useEffect } from 'react';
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
  History,
  RotateCcw
} from 'lucide-react';
import ChronoGaugeCard from '../components/ChronoGaugeCard';
import ForgedIcon from '../components/ForgedIcon';
import { useActionModal } from '../context/ActionModalContext';
import { getTabCache, patchTabCache } from '../utils/tabDataCache';

export default function CheckpointsTab({ onLog, isAdmin, embedded = false }) {
  const { runActionModal, showToast } = useActionModal();
  const [points, setPoints] = useState(() => getTabCache('checkpoints')?.points || []);
  const [actionHistory, setActionHistory] = useState(() => getTabCache('checkpoints')?.actionHistory || []);
  const [activeView, setActiveView] = useState('timeline'); // 'timeline' or 'actions'
  const [isEnabled, setIsEnabled] = useState(() => getTabCache('checkpoints')?.isEnabled ?? true);
  const [isLoading, setIsLoading] = useState(false);
  const [isCreating, setIsCreating] = useState(false);
  const [customDesc, setCustomDesc] = useState('');
  const [isFormOpen, setIsFormOpen] = useState(false);

  useEffect(() => {
    loadCheckpoints(false);
  }, []);

  const loadCheckpoints = async (force = true) => {
    const cached = getTabCache('checkpoints');
    if (force || !cached) setIsLoading(true);
    try {
      const pRp = window.electronAPI?.getRestorePoints
        ? Promise.resolve(window.electronAPI.getRestorePoints()).then((res) => {
            if (res && typeof res === 'object') {
              const enabledFlag = Boolean(res.enabled);
              const pts = Array.isArray(res.points) ? res.points : [];
              setIsEnabled(enabledFlag);
              setPoints(pts);
              patchTabCache('checkpoints', { isEnabled: enabledFlag, points: pts });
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

      await Promise.all([pRp, pHist]);
    } catch (e) {
      console.error(e);
    } finally {
      setIsLoading(false);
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
              const msg = `Restore point "${desc}" was registered into Windows System Protection.`;
              finishStep(0, { category: 'checkpoint', success: true, actionStatus: 'COMPLETED', message: msg });
              onLog({ title: 'Checkpoint Created', type: 'success', message: msg });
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
            <ForgedIcon name="checkpoints" size={34} active />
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
            onClick={loadCheckpoints}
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
      <div className="chrono-plate rounded-2xl p-4 shadow-xl flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 font-mono text-xs">
        <div className="flex items-center space-x-4">
          <ChronoGaugeCard
            size="sm"
            percent={isEnabled ? 100 : 15}
            valueText={`${points.length}`}
            label="POINTS"
            accentColor={isEnabled ? '#22f3c4' : '#ef4444'}
          />
          <div>
            <span className="font-bold text-white uppercase tracking-wider">
              Windows System Protection Status:
            </span>
            <span className={isEnabled ? 'text-[#22f3c4] font-bold ml-2' : 'text-rose-400 font-bold ml-2'}>
              {isEnabled ? 'ENABLED ON DRIVE C:' : 'DISABLED'}
            </span>
            <div className="text-[11px] text-slate-400 font-sans mt-0.5">
              Windows maintains shadow copies on disk to allow restoring system files, registry hives, and drivers.
            </div>
          </div>
        </div>

        <span className="text-[11px] bg-black/60 text-slate-400 border border-white/5 px-2.5 py-1 rounded-lg">
          TOTAL RECOVERY POINTS: <strong className="text-white">{points.length}</strong>
        </span>
      </div>

      {/* View Switcher: System Restore Points vs Action Audit Trail */}
      <div className="flex items-center space-x-2 border-b border-white/[0.08] pb-2 font-mono text-xs">
        <button
          onClick={() => setActiveView('timeline')}
          className={`px-3 py-1.5 rounded-xl font-bold transition cursor-pointer flex items-center space-x-2 ${
            activeView === 'timeline'
              ? 'bg-[#ff5500]/20 border border-[#ff5500] text-white shadow-[0_0_12px_rgba(255,85,0,0.3)]'
              : 'chrono-btn-subtle text-slate-400'
          }`}
        >
          <History className="w-3.5 h-3.5" />
          <span>WINDOWS RESTORE POINTS ({points.length})</span>
        </button>

        <button
          onClick={() => setActiveView('actions')}
          className={`px-3 py-1.5 rounded-xl font-bold transition cursor-pointer flex items-center space-x-2 ${
            activeView === 'actions'
              ? 'bg-[#ff5500]/20 border border-[#ff5500] text-white shadow-[0_0_12px_rgba(255,85,0,0.3)]'
              : 'chrono-btn-subtle text-slate-400'
          }`}
        >
          <ShieldCheck className="w-3.5 h-3.5" />
          <span>ACTION & CHECKPOINT TIMELINE ({actionHistory.length})</span>
        </button>
      </div>

      {activeView === 'timeline' ? (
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

    </div>
  );
}
