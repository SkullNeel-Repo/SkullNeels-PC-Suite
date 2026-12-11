import React, { useState, useEffect, useCallback } from 'react';
import {
  RefreshCw,
  BellRing,
  ShieldAlert,
  CheckCircle2,
  Cpu,
  Timer
} from 'lucide-react';
import Icon3D from '../Icon3D';
import SafetyTierBadge from '../SafetyTierBadge';

export default function PowerWakeInspectorPanel({ onLog }) {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);

  const loadPowerReport = useCallback(async () => {
    setLoading(true);
    try {
      const res = await window.electronAPI?.inspectPowerAndWake?.();
      if (res && typeof res === 'object') {
        setData(res);
        onLog?.({
          title: 'Power & Wake Inspection Complete',
          type: 'info',
          message: `Sleep state: ${res.sleepStates?.sleepModeSummary || res.sleepStates?.recommendedLabel || 'Unknown'} • Drain risk: ${res.drainRiskLevel || res.drainRisk || 'Low'}.`
        });
      }
    } catch (e) {
      setData({ success: false, error: e.message });
    } finally {
      setLoading(false);
    }
  }, [onLog]);

  useEffect(() => {
    loadPowerReport();
  }, [loadPowerReport]);

  const drainRisk = data?.drainRiskLevel || data?.drainRisk || 'Low';
  const riskBadgeClass = drainRisk === 'High'
    ? 'bg-rose-950/70 text-rose-300 border-rose-500/45'
    : drainRisk === 'Moderate'
      ? 'bg-amber-950/60 text-amber-300 border-amber-500/45'
      : 'bg-emerald-950/60 text-emerald-300 border-emerald-500/45';

  const blockers = Array.isArray(data?.activeRequests)
    ? data.activeRequests
    : (Array.isArray(data?.powerRequests) ? data.powerRequests : []);
  const timers = Array.isArray(data?.wakeTimers) ? data.wakeTimers : [];
  const advisories = Array.isArray(data?.advisories) ? data.advisories : [];
  const sleepSummary = data?.sleepStates?.sleepModeSummary || data?.sleepStates?.recommendedLabel || 'Unknown';
  const isModernStandby = Boolean(data?.sleepStates?.modernStandbyS0 ?? data?.sleepStates?.supportsModernStandby);
  const lastWakeSource = data?.lastWake?.source || data?.lastWake?.summary || 'No wake event recorded';
  const wakeHistoryCount = data?.lastWake?.historyCount ?? data?.lastWake?.wakeHistoryCount ?? 0;

  return (
    <div data-search-target="checkpoints-power-wake" className="chrono-plate rounded-2xl p-4 sm:p-5 space-y-4 border-t border-t-cyan-400/40">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-white/[0.08] pb-3">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <Icon3D name="chassis_power" size={22} active className="shrink-0" />
            <h3 className="text-xs font-extrabold text-white uppercase tracking-wider font-sans">
              Sleep, Wake &amp; Power Drain Inspector
            </h3>
            <span className={`text-[10px] font-mono font-bold px-2 py-0.5 rounded-full border ${riskBadgeClass}`}>
              DRAIN RISK: {drainRisk.toUpperCase()}
            </span>
          </div>
          <p className="text-xs text-slate-400 mt-0.5">
            Diagnoses why your PC wakes unexpectedly or drains battery during sleep using native read-only <code className="text-cyan-300">powercfg</code> queries.
          </p>
        </div>

        <button
          type="button"
          onClick={loadPowerReport}
          disabled={loading}
          className="px-3.5 py-2 rounded-xl chrono-btn text-xs font-mono font-bold flex items-center gap-1.5 cursor-pointer shrink-0 disabled:opacity-50"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          <span>{loading ? 'INSPECTING...' : 'RE-SCAN POWER'}</span>
        </button>
      </div>

      <SafetyTierBadge
        variant="banner"
        title="100% Read-Only PowerCfg Diagnostics"
        safety={{
          tier: 'safe_recommended',
          plainSummary: 'Runs read-only Windows powercfg /lastwake, /waketimers, /requests, and /a commands without altering power plans or system policies.',
          nativeMethod: 'System32 powercfg.exe read-only queries (zero writes).'
        }}
      />

      {loading && !data ? (
        <div className="chrono-well rounded-xl p-8 text-center text-xs font-mono text-slate-400">
          Querying Windows sleep states, wake timers, and active sleep blockers...
        </div>
      ) : data?.error ? (
        <div className="chrono-well rounded-xl p-4 border border-rose-500/40 text-xs font-mono text-rose-300">
          Power inspection returned an error: {data.error}
        </div>
      ) : (
        <div className="space-y-4">
          {/* Summary KPI Grid */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3 font-mono">
            <div className="chrono-well rounded-xl p-3.5 space-y-1">
              <div className="text-[10px] text-slate-400 uppercase flex items-center gap-1.5">
                <Cpu className="w-3.5 h-3.5 text-cyan-400" />
                <span>Sleep Architecture</span>
              </div>
              <div className="text-xs font-bold text-white">
                {sleepSummary}
              </div>
              <div className="text-[10.5px] text-slate-400">
                {isModernStandby
                  ? 'Modern Standby (S0) keeps background network active unless restricted.'
                  : 'Classic S3 Suspend-to-RAM minimizes overnight standby draw.'}
              </div>
            </div>

            <div className="chrono-well rounded-xl p-3.5 space-y-1">
              <div className="text-[10px] text-slate-400 uppercase flex items-center gap-1.5">
                <BellRing className="w-3.5 h-3.5 text-amber-400" />
                <span>Last Wake Trigger</span>
              </div>
              <div className="text-xs font-bold text-white truncate" title={lastWakeSource}>
                {lastWakeSource}
              </div>
              <div className="text-[10.5px] text-slate-400">
                {data?.lastWake?.type ? `${data.lastWake.type} • ` : ''}Wake History Count: <strong className="text-slate-200">{wakeHistoryCount}</strong>
              </div>
            </div>

            <div className="chrono-well rounded-xl p-3.5 space-y-1">
              <div className="text-[10px] text-slate-400 uppercase flex items-center gap-1.5">
                <Timer className="w-3.5 h-3.5 text-[#ff661a]" />
                <span>Active Blockers &amp; Timers</span>
              </div>
              <div className="text-xs font-bold text-white">
                {blockers.length} Blocker(s) • {timers.length} Wake Timer(s)
              </div>
              <div className="text-[10.5px] text-slate-400">
                {blockers.length === 0 && timers.length === 0
                  ? 'Nothing is currently blocking Windows idle sleep.'
                  : 'Inspect items below to eliminate unexpected wakeups.'}
              </div>
            </div>
          </div>

          {/* Advisories */}
          {advisories.length > 0 && (
            <div className="chrono-well rounded-xl p-3.5 space-y-2">
              <div className="text-[10px] font-mono font-bold text-slate-400 uppercase tracking-wider">
                Plain-English Power Findings
              </div>
              <ul className="space-y-1.5 text-xs">
                {advisories.map((adv, idx) => (
                  <li key={`adv-${idx}`} className="flex items-start gap-2 text-slate-200">
                    {drainRisk === 'Low' ? (
                      <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                    ) : (
                      <ShieldAlert className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                    )}
                    <span>{adv}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}

          {/* Two-Column Details: Sleep Blockers + Wake Timers */}
          <div className="grid grid-cols-1 xl:grid-cols-2 gap-3 font-mono text-xs">
            <div className="chrono-well rounded-xl p-3.5 space-y-2">
              <div className="flex items-center justify-between border-b border-white/[0.06] pb-1.5">
                <span className="text-[10.5px] font-bold text-white uppercase">
                  Active Sleep Blockers (powercfg /requests)
                </span>
                <span className="text-[10px] text-slate-400">{blockers.length} ACTIVE</span>
              </div>
              {blockers.length === 0 ? (
                <div className="text-[11px] text-emerald-300 py-3">
                  No active processes, audio streams, or drivers are blocking system sleep.
                </div>
              ) : (
                <div className="space-y-2 max-h-52 overflow-y-auto pr-1">
                  {blockers.map((b, idx) => (
                    <div key={`blk-${idx}`} className="bg-black/35 rounded-lg p-2.5 border border-white/[0.06] space-y-0.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-white font-bold truncate">{b.source}</span>
                        <span className="text-[9.5px] px-1.5 py-0.5 rounded bg-amber-950/60 text-amber-300 border border-amber-500/40 shrink-0">
                          {b.category}
                        </span>
                      </div>
                      {b.reason && <div className="text-[10px] text-slate-400">{b.reason}</div>}
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="chrono-well rounded-xl p-3.5 space-y-2">
              <div className="flex items-center justify-between border-b border-white/[0.06] pb-1.5">
                <span className="text-[10.5px] font-bold text-white uppercase">
                  Scheduled Wake Timers (powercfg /waketimers)
                </span>
                <span className="text-[10px] text-slate-400">{timers.length} SCHEDULED</span>
              </div>
              {timers.length === 0 ? (
                <div className="text-[11px] text-emerald-300 py-3">
                  No scheduled wake timers are configured to wake this PC.
                </div>
              ) : (
                <div className="space-y-2 max-h-52 overflow-y-auto pr-1">
                  {timers.map((t, idx) => (
                    <div key={`wt-${idx}`} className="bg-black/35 rounded-lg p-2.5 border border-white/[0.06] space-y-0.5">
                      <div className="text-white font-bold truncate">{t.owner || 'Windows Scheduled Task'}</div>
                      <div className="text-[10px] text-cyan-300">Expires: {t.expiresAt || 'Scheduled'}</div>
                      {t.reason && <div className="text-[10px] text-slate-400">{t.reason}</div>}
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
