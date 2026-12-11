import React from 'react';
import { ArrowUpDown, Lock } from 'lucide-react';
import Icon3D from '../Icon3D';
import SafetyTierBadge from '../SafetyTierBadge';

export default function AppBandwidthTable({
  enablePerAppBandwidth,
  appBandwidth,
  appBwSort,
  appBwSortStatus,
  sortedAppBandwidth,
  connPathByPid,
  killingPid,
  isAdmin,
  safety,
  onLog,
  onTogglePerAppBandwidth,
  onSortAppBw,
  onEnableStandaloneEtw,
  onKillConnection,
  onBlockAndPrevent
}) {
  return (
    <div className="chrono-well rounded-xl p-3.5 border border-white/[0.08] space-y-3">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
        <label className="inline-flex items-center gap-2.5 min-h-[36px] cursor-pointer select-none">
          <input
            type="checkbox"
            checked={Boolean(enablePerAppBandwidth)}
            onChange={onTogglePerAppBandwidth}
            className="w-4 h-4 accent-[#ff5500] rounded cursor-pointer focus-visible:outline-2 focus-visible:outline-[#ff5500] focus-visible:outline-offset-2"
          />
          <Icon3D name="network" size={18} active={Boolean(enablePerAppBandwidth)} className="shrink-0" />
          <span className="text-xs font-extrabold text-white uppercase tracking-wider">
            Live Per-App Bandwidth (User-Mode ETW)
          </span>
        </label>
        <span className={`text-[10px] font-mono px-2.5 py-1 rounded-lg border ${
          enablePerAppBandwidth
            ? 'bg-emerald-950/60 border-emerald-500/40 text-emerald-300'
            : 'bg-black/45 border-white/10 text-slate-400'
        }`}>
          {enablePerAppBandwidth
            ? `ETW ACTIVE • ${sortedAppBandwidth.length} APP${sortedAppBandwidth.length === 1 ? '' : 'S'}`
            : 'OFF (0% CPU) — Opt-in Microsoft-Windows-Kernel-Network'}
        </span>
      </div>

      <SafetyTierBadge
        compact
        safety={safety || {
          tier: 'optional',
          plainSummary: 'Opt-in user-mode Microsoft-Windows-Kernel-Network ETW tracker. Consumes 0% CPU when disabled and stops automatically when leaving Socket Guard.',
          expectedImpact: 'Measures live Download, Upload, and Session Total per PID without kernel drivers.',
          sideEffects: 'Requires Administrator or Performance Log Users membership.',
          nativeMethod: 'User-mode ETW Kernel-Network session in sn_telemetry.exe.',
          chips: []
        }}
        onLog={onLog}
      />

      {enablePerAppBandwidth && appBandwidth?.etwStatus === 5 && (
        <div className="bg-amber-950/45 border border-amber-500/45 rounded-xl p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs font-mono text-amber-200">
          <div>
            <div className="font-bold text-amber-300">
              ETW Access Denied (etwStatus: 5) — Administrator Required
            </div>
            <div className="text-[11px] text-amber-200/80 mt-0.5">
              Windows user-mode Microsoft-Windows-Kernel-Network ETW requires Administrator privileges to capture per-PID network byte counters.
            </div>
          </div>
          <button
            type="button"
            onClick={onEnableStandaloneEtw}
            className="px-3 py-1.5 rounded-lg bg-amber-500/20 hover:bg-amber-500/35 border border-amber-400/50 text-amber-200 text-[11px] font-bold cursor-pointer shrink-0"
          >
            {isAdmin ? 'Retry ETW Session' : 'Restart as Administrator'}
          </button>
        </div>
      )}

      {enablePerAppBandwidth && appBandwidth?.etwStatus !== 5 && (
        <>
          <div role="status" className="sr-only">{appBwSortStatus}</div>
          <div
            role="region"
            aria-labelledby="app-bw-caption"
            tabIndex={0}
            className="overflow-x-auto max-h-64 overflow-y-auto rounded-xl border border-white/[0.06] bg-black/35"
          >
            <table className="w-full min-w-[680px] text-left border-collapse font-mono text-xs">
              <caption id="app-bw-caption" className="sr-only">
                Live Per-App Bandwidth (User-Mode ETW)
              </caption>
              <thead className="sticky top-0 bg-[#0b1019] border-b border-white/10 text-[10px] uppercase text-slate-400 z-10">
                <tr>
                  {[
                    { key: 'name', label: 'Process', align: 'left' },
                    { key: 'pid', label: 'PID', align: 'right' },
                    { key: 'rxBps', label: 'Download', align: 'right' },
                    { key: 'txBps', label: 'Upload', align: 'right' },
                    { key: 'sessionTotal', label: 'Session Total', align: 'right' }
                  ].map((col) => {
                    const isSorted = appBwSort.key === col.key;
                    return (
                      <th
                        key={col.key}
                        scope="col"
                        aria-sort={isSorted ? (appBwSort.dir === 'asc' ? 'ascending' : 'descending') : undefined}
                        className="p-0"
                      >
                        <button
                          type="button"
                          aria-description="Sortable"
                          onClick={() => onSortAppBw(col.key, col.label)}
                          className={`w-full min-h-[32px] px-3 py-1.5 flex items-center gap-1.5 hover:text-white hover:bg-white/[0.04] transition cursor-pointer focus-visible:outline-2 focus-visible:outline-[#ff5500] focus-visible:outline-offset-[-2px] ${
                            col.align === 'right' ? 'justify-end' : 'justify-start'
                          } ${isSorted ? 'text-[#ff7029] font-extrabold' : 'text-slate-400 font-bold'}`}
                        >
                          <span>{col.label}</span>
                          <ArrowUpDown className="w-3 h-3 shrink-0 opacity-75" aria-hidden="true" />
                        </button>
                      </th>
                    );
                  })}
                  <th scope="col" className="px-3 py-1.5 text-right font-bold text-slate-400">
                    Actions
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/[0.05]">
                {sortedAppBandwidth.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="px-3 py-4 text-center text-slate-500 text-[11px]">
                      Listening on Microsoft-Windows-Kernel-Network ETW — network activity will appear here as apps send or receive packets.
                    </td>
                  </tr>
                ) : (
                  sortedAppBandwidth.map((row) => {
                    const isProtected = Boolean(row.protected || row.pid <= 4);
                    const resolvedPath = connPathByPid.get(row.pid) || '';
                    const syntheticConn = {
                      pid: row.pid,
                      processName: row.name,
                      processPath: resolvedPath,
                      classificationReason: 'Observed in Live Per-App Bandwidth (User-Mode ETW) monitor.'
                    };
                    return (
                      <tr key={row.pid} className="hover:bg-white/[0.03] transition">
                        <td className="px-3 py-2 text-white font-bold">
                          <div className="flex items-center gap-1.5">
                            <span className="truncate max-w-[180px]" title={resolvedPath || row.name}>
                              {row.name}
                            </span>
                            {isProtected && (
                              <span className="text-[9px] px-1.5 py-0.5 rounded bg-cyan-950/75 text-cyan-300 border border-cyan-500/40 uppercase shrink-0">
                                PROTECTED
                              </span>
                            )}
                          </div>
                        </td>
                        <td className="px-3 py-2 text-right text-slate-400">{row.pid}</td>
                        <td className="px-3 py-2 text-right text-[#22f3c4] font-bold">{row.downFormattedText}</td>
                        <td className="px-3 py-2 text-right text-[#ff7029] font-bold">{row.upFormattedText}</td>
                        <td className="px-3 py-2 text-right text-slate-200">{row.sessionTotalText}</td>
                        <td className="px-3 py-2 text-right">
                          {isProtected ? (
                            <button
                              type="button"
                              disabled
                              title="Protected OS, anti-cheat, or game launcher process — Kill & Block disabled"
                              className="inline-flex items-center gap-1 px-2 py-1 rounded bg-cyan-950/35 text-cyan-400/70 border border-cyan-500/25 text-[10px] font-bold uppercase cursor-not-allowed"
                            >
                              <Lock className="w-3 h-3" />
                              <span>PROTECTED</span>
                            </button>
                          ) : (
                            <div className="inline-flex items-center gap-1.5">
                              <button
                                type="button"
                                disabled={killingPid === row.pid}
                                onClick={() => onKillConnection(syntheticConn)}
                                title={`Terminate PID ${row.pid} (${row.name})`}
                                className="px-2 py-1 rounded bg-rose-950/50 hover:bg-rose-900/75 border border-rose-700/50 text-rose-300 hover:text-white text-[10px] font-bold uppercase cursor-pointer"
                              >
                                Kill
                              </button>
                              <button
                                type="button"
                                onClick={() => onBlockAndPrevent(syntheticConn)}
                                title={`Terminate & block ${row.name}`}
                                className="px-2 py-1 rounded bg-black/50 hover:bg-rose-950/75 border border-white/10 hover:border-rose-500/50 text-slate-300 hover:text-rose-200 text-[10px] font-bold uppercase cursor-pointer"
                              >
                                Block
                              </button>
                            </div>
                          )}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </>
      )}
    </div>
  );
}
