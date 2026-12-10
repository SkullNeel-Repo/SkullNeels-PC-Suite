import React from 'react';
import { CheckCircle2, AlertTriangle, ShieldAlert, Clock, History, Sparkles } from 'lucide-react';
import SafetyTierBadge from '../SafetyTierBadge';

function formatBytesShort(bytes) {
  const n = Math.max(0, Number(bytes) || 0);
  if (n < 1024) return `${Math.round(n)} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  if (n < 1024 * 1024 * 1024) return `${(n / (1024 * 1024)).toFixed(1)} MB`;
  return `${(n / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}

function formatDurationShort(ms) {
  const n = Math.max(0, Number(ms) || 0);
  if (n <= 0) return '< 1s';
  if (n < 1000) return `${Math.round(n)} ms`;
  return `${(n / 1000).toFixed(1)}s`;
}

function formatSkipReason(reason) {
  switch (String(reason || '').trim()) {
    case 'gaming_ultra_mode':
      return 'Gaming Ultra Mode active';
    case 'fullscreen_app':
      return 'Fullscreen app/game active';
    case 'anticheat_or_game_running':
      return 'Protected game / anti-cheat running';
    default:
      return 'Active game or fullscreen session';
  }
}

function getRunStatusMeta(run) {
  if (!run) {
    return {
      label: 'PENDING',
      badgeClass: 'bg-slate-900/80 text-slate-300 border-white/15',
      Icon: Clock
    };
  }
  const hasWarnings = Number(run.tempErrors) > 0 && Number(run.tempSweptItems) === 0;
  if (run.status === 'error' || hasWarnings) {
    return {
      label: 'WARNING',
      badgeClass: 'bg-amber-950/75 text-amber-200 border-amber-500/50',
      Icon: AlertTriangle
    };
  }
  if (run.skippedTrim) {
    return {
      label: 'TRIM SKIPPED',
      badgeClass: 'bg-cyan-950/75 text-cyan-200 border-cyan-500/45',
      Icon: ShieldAlert
    };
  }
  return {
    label: 'COMPLETED',
    badgeClass: 'bg-emerald-950/75 text-emerald-200 border-emerald-500/50',
    Icon: CheckCircle2
  };
}

function formatTimestampSafe(iso) {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return String(iso);
  return d.toLocaleString();
}

export default function MaintenanceSchedulerPanel({
  taskStatus,
  scheduleFreq,
  setScheduleFreq,
  scheduleTime,
  setScheduleTime,
  isUpdatingTask,
  isRunningTaskNow,
  safety,
  onLog,
  showToast,
  onRunTaskNow,
  onRemoveTask,
  onCreateTask
}) {
  const status = taskStatus || { exists: false };
  const lastSummary = status.lastSummary || null;
  const history = Array.isArray(status.history) ? status.history : (lastSummary ? [lastSummary] : []);
  const latestMeta = getRunStatusMeta(lastSummary);
  const LatestIcon = latestMeta.Icon;

  return (
    <div className="space-y-4">
      <div className="chrono-plate rounded-2xl p-5 shadow-2xl space-y-4 border-t border-t-emerald-500/40">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-white/[0.08] pb-3">
          <div className="space-y-1">
            <h3 className="text-xs font-extrabold text-white uppercase tracking-wider font-sans">
              Automated Silent Maintenance Task
            </h3>
            <p className="text-xs text-slate-300 leading-relaxed">
              Background Task Scheduler job that silently sweeps %TEMP% cache &amp; trims idle RAM without any popup window. Persists across Suite updates automatically and reports every run&apos;s outcome via notification &amp; run history.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {status.restoredAfterUpdate && (
              <span className="inline-flex items-center gap-1 text-[10px] font-mono font-bold px-2.5 py-0.5 rounded-full border bg-cyan-950/80 text-cyan-200 border-cyan-500/50">
                <Sparkles className="w-3 h-3" aria-hidden="true" />
                <span>AUTO-RESTORED</span>
              </span>
            )}
            <span className={`text-[10px] font-mono font-bold px-2.5 py-0.5 rounded-full border ${
              status.exists
                ? 'bg-emerald-950 text-emerald-300 border-emerald-500/60'
                : 'bg-black/60 text-slate-300 border-white/15'
            }`}>
              {status.exists
                ? `REGISTERED (${String(status.frequency || 'daily').toLowerCase() === 'onlogon' ? 'AT LOGON' : `${String(status.frequency || 'daily').toUpperCase()} ${status.time || ''}`.trim()})`
                : 'NOT SCHEDULED'}
            </span>
          </div>
        </div>

        <SafetyTierBadge
          variant="banner"
          title="Scheduled Maintenance Safety"
          safety={safety || {
            tier: 'safe_recommended',
            plainSummary: 'Runs under Limited privilege, enforces ProgramData ACLs, and automatically skips RAM working-set trimming whenever a fullscreen app or protected game is active.',
            expectedImpact: 'Automates %TEMP% hygiene with zero background idle CPU between triggers.',
            sideEffects: 'None during gameplay — protected games and fullscreen apps prevent RAM trimming.',
            nativeMethod: 'Windows Task Scheduler (RunLevel Limited).',
            chips: []
          }}
          onLog={onLog}
          showToast={showToast}
        />

        {status.exists && (
          <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5 text-[11px] font-mono bg-[#07090e]/90 border border-[#1b2230] rounded-xl p-3">
            <div>
              <div className="text-slate-400 uppercase text-[10px]">Active Schedule</div>
              <div className="text-emerald-300 font-bold mt-0.5">
                {String(status.frequency || '').toLowerCase() === 'onlogon'
                  ? 'At System Logon'
                  : String(status.frequency || '').toLowerCase() === 'weekly'
                    ? `Weekly (Sun @ ${status.time || scheduleTime})`
                    : `Daily (@ ${status.time || scheduleTime})`}
                {status.runLevel ? ` • ${status.runLevel}` : ''}
              </div>
            </div>
            <div>
              <div className="text-slate-400 uppercase text-[10px]">Last Triggered</div>
              <div className="text-slate-100 font-bold mt-0.5">
                {status.lastRunTime
                  ? `${formatTimestampSafe(status.lastRunTime)} (${Number(status.lastTaskResult) === 0 ? 'Exit 0' : `Code ${status.lastTaskResult}`})`
                  : (lastSummary?.ranAt ? formatTimestampSafe(lastSummary.ranAt) : 'Pending next trigger')}
              </div>
            </div>
            <div>
              <div className="text-slate-400 uppercase text-[10px]">Next Scheduled Run</div>
              <div className="text-cyan-300 font-bold mt-0.5">
                {status.nextRunTime ? formatTimestampSafe(status.nextRunTime) : 'At next logon / schedule'}
              </div>
            </div>
          </div>
        )}

        {/* Last Execution Result Card (visible immediately above the fold) */}
        <div className="chrono-well rounded-xl p-4 space-y-3 border border-white/[0.08]">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/[0.07] pb-2.5">
            <div className="flex items-center gap-2">
              <LatestIcon className="w-4 h-4 text-emerald-400 shrink-0" aria-hidden="true" />
              <h4 className="text-xs font-extrabold text-white uppercase tracking-wider font-mono">
                Last Execution Result
              </h4>
            </div>
            <div className="flex items-center gap-2">
              {lastSummary?.ranAt && (
                <span className="text-[10.5px] font-mono text-slate-300">
                  {formatTimestampSafe(lastSummary.ranAt)}
                </span>
              )}
              <span className={`inline-flex items-center gap-1 text-[10px] font-mono font-bold px-2.5 py-0.5 rounded-full border ${latestMeta.badgeClass}`}>
                <span>{latestMeta.label}</span>
              </span>
            </div>
          </div>

          {!lastSummary ? (
            <p className="text-xs text-slate-300 font-mono">
              No scheduled execution recorded yet. Register a schedule and click <span className="text-cyan-300 font-bold">RUN TASK NOW</span> to verify execution and see live results here.
            </p>
          ) : (
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5 font-mono text-[11px]">
              <div className="bg-black/40 border border-white/[0.07] rounded-lg p-2.5">
                <div className="text-slate-400 uppercase text-[10px]">Temp Swept</div>
                <div className="text-white font-bold text-sm mt-0.5">
                  {Number(lastSummary.tempSweptItems) || 0} item{Number(lastSummary.tempSweptItems) === 1 ? '' : 's'}
                </div>
                {Number(lastSummary.tempErrors) > 0 && (
                  <div className="text-[10px] text-amber-300 mt-0.5">
                    {lastSummary.tempErrors} locked / skipped
                  </div>
                )}
              </div>

              <div className="bg-black/40 border border-white/[0.07] rounded-lg p-2.5">
                <div className="text-slate-400 uppercase text-[10px]">Space Reclaimed</div>
                <div className="text-emerald-300 font-bold text-sm mt-0.5">
                  {formatBytesShort(lastSummary.freedBytes)}
                </div>
                <div className="text-[10px] text-slate-400 mt-0.5">%TEMP% safe sweep</div>
              </div>

              <div className="bg-black/40 border border-white/[0.07] rounded-lg p-2.5">
                <div className="text-slate-400 uppercase text-[10px]">RAM Working Set</div>
                <div className={`font-bold text-sm mt-0.5 ${lastSummary.skippedTrim ? 'text-cyan-300' : 'text-white'}`}>
                  {lastSummary.skippedTrim
                    ? 'Safely Skipped'
                    : `${Number(lastSummary.trimmedProcs) || 0} proc${Number(lastSummary.trimmedProcs) === 1 ? '' : 's'} trimmed`}
                </div>
                <div className="text-[10px] text-slate-300 mt-0.5 truncate" title={lastSummary.skippedTrim ? formatSkipReason(lastSummary.skipReason) : 'Idle background apps'}>
                  {lastSummary.skippedTrim ? formatSkipReason(lastSummary.skipReason) : 'Idle background apps'}
                </div>
              </div>

              <div className="bg-black/40 border border-white/[0.07] rounded-lg p-2.5">
                <div className="text-slate-400 uppercase text-[10px]">Run Duration</div>
                <div className="text-slate-100 font-bold text-sm mt-0.5">
                  {formatDurationShort(lastSummary.durationMs)}
                </div>
                <div className="text-[10px] text-slate-400 mt-0.5">RunLevel Limited</div>
              </div>
            </div>
          )}
        </div>

        {/* Schedule Editor */}
        <div className="chrono-well p-4 rounded-xl space-y-3 font-mono text-xs">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1">
              <label htmlFor="scheduler-freq-select" className="text-slate-300 text-[11px]">Execution Frequency</label>
              <select
                id="scheduler-freq-select"
                value={scheduleFreq}
                onChange={(e) => setScheduleFreq(e.target.value)}
                className="w-full bg-[#07090e] border border-white/[0.12] rounded-xl px-3 py-2 text-white font-mono focus:outline-none focus:border-[#ff5500]"
              >
                <option value="daily">Daily</option>
                <option value="weekly">Weekly (Sundays)</option>
                <option value="onlogon">At System Logon</option>
              </select>
            </div>

            <div className="space-y-1">
              <label htmlFor="scheduler-time-input" className="text-slate-300 text-[11px]">Scheduled Time (24-Hour)</label>
              <input
                id="scheduler-time-input"
                type="time"
                value={scheduleTime}
                onChange={(e) => setScheduleTime(e.target.value)}
                disabled={scheduleFreq === 'onlogon'}
                className="w-full bg-[#07090e] border border-white/[0.12] rounded-xl px-3 py-2 text-white font-mono focus:outline-none focus:border-[#ff5500] disabled:opacity-50"
              />
            </div>
          </div>

          <div className="pt-2 flex flex-wrap items-center justify-end gap-2.5">
            {status.exists && (
              <>
                <button
                  type="button"
                  onClick={onRunTaskNow}
                  disabled={isUpdatingTask || isRunningTaskNow}
                  className="px-4 py-2 rounded-xl chrono-btn-subtle text-cyan-300 hover:text-white hover:border-cyan-500/50 text-xs font-mono font-bold transition cursor-pointer disabled:opacity-50"
                >
                  {isRunningTaskNow ? 'RUNNING...' : 'RUN TASK NOW'}
                </button>
                <button
                  type="button"
                  onClick={onRemoveTask}
                  disabled={isUpdatingTask || isRunningTaskNow}
                  className="px-4 py-2 rounded-xl chrono-btn-subtle text-rose-400 hover:text-white hover:border-rose-500/50 text-xs font-mono font-bold transition cursor-pointer disabled:opacity-50"
                >
                  REMOVE TASK
                </button>
              </>
            )}
            <button
              type="button"
              onClick={onCreateTask}
              disabled={isUpdatingTask || isRunningTaskNow}
              className="px-5 py-2 rounded-xl chrono-btn text-xs font-mono font-bold uppercase tracking-wider transition cursor-pointer disabled:opacity-50"
            >
              {isUpdatingTask
                ? 'SAVING...'
                : (status.exists ? 'UPDATE SCHEDULE' : 'REGISTER SCHEDULED TASK')}
            </button>
          </div>
        </div>

        {/* Recent Scheduled Runs History */}
        {history.length > 0 && (
          <div className="chrono-well rounded-xl p-4 space-y-2.5 border border-white/[0.08]">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <History className="w-3.5 h-3.5 text-cyan-300 shrink-0" aria-hidden="true" />
                <h4 className="text-xs font-extrabold text-white uppercase tracking-wider font-mono">
                  Recent Scheduled Runs ({Math.min(history.length, 10)})
                </h4>
              </div>
              <span className="text-[10px] font-mono text-slate-400">
                NOTIFICATIONS ACTIVE (DEFERRED IN FULLSCREEN GAMES)
              </span>
            </div>

            <div className="divide-y divide-white/[0.06] font-mono text-[11px]">
              {history.slice(0, 10).map((run, idx) => {
                const meta = getRunStatusMeta(run);
                return (
                  <div
                    key={`${run.ranAt || 'run'}-${idx}`}
                    className="py-2 flex flex-col sm:flex-row sm:items-center justify-between gap-1.5"
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <span className={`text-[9.5px] font-bold px-2 py-0.5 rounded-full border shrink-0 ${meta.badgeClass}`}>
                        {meta.label}
                      </span>
                      <span className="text-slate-200 truncate">
                        {formatTimestampSafe(run.ranAt)}
                      </span>
                    </div>
                    <div className="text-slate-300 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[10.5px]">
                      <span>
                        <span className="text-emerald-300 font-bold">{formatBytesShort(run.freedBytes)}</span> ({Number(run.tempSweptItems) || 0} temp)
                      </span>
                      <span>
                        {run.skippedTrim
                          ? `RAM skipped: ${formatSkipReason(run.skipReason)}`
                          : `${Number(run.trimmedProcs) || 0} procs trimmed`}
                      </span>
                      <span className="text-slate-400">{formatDurationShort(run.durationMs)}</span>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
