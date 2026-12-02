import React from 'react';
import SafetyTierBadge from '../SafetyTierBadge';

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
  return (
    <div className="space-y-4">
      <div className="chrono-plate rounded-2xl p-5 shadow-2xl space-y-4 border-t border-t-emerald-500/40">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-white/[0.08] pb-3">
          <div>
            <h3 className="text-xs font-extrabold text-white uppercase tracking-wider font-sans">
              Automated Silent Maintenance Task
            </h3>
            <p className="text-xs text-slate-400">
              Background Task Scheduler job that silently sweeps %TEMP% cache &amp; trims idle RAM without any popup window. (To launch the app UI on boot, use Settings → Launch on Windows Startup.)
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
                  onClick={onRunTaskNow}
                  disabled={isUpdatingTask || isRunningTaskNow}
                  className="px-4 py-2 rounded-xl chrono-btn-subtle text-cyan-300 hover:text-white hover:border-cyan-500/50 text-xs font-mono font-bold transition cursor-pointer"
                >
                  {isRunningTaskNow ? 'RUNNING...' : 'RUN TASK NOW'}
                </button>
                <button
                  onClick={onRemoveTask}
                  disabled={isUpdatingTask || isRunningTaskNow}
                  className="px-4 py-2 rounded-xl chrono-btn-subtle text-rose-400 hover:text-white hover:border-rose-500/50 text-xs font-mono font-bold transition cursor-pointer"
                >
                  REMOVE TASK
                </button>
              </>
            )}
            <button
              onClick={onCreateTask}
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
  );
}
