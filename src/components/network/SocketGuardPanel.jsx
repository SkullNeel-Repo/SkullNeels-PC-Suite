import React from 'react';
import {
  Radio,
  Search,
  RefreshCw,
  ShieldCheck,
  CheckCircle2,
  Flame,
  ShieldAlert,
  ShieldBan,
  Loader2,
  Lock,
  Trash2,
  RotateCcw
} from 'lucide-react';
import { safeText, formatEndpoint, TIER_STYLES } from '../../utils/networkHelpers';
import AppBandwidthTable from './AppBandwidthTable';
import SafetyTierBadge from '../SafetyTierBadge';
import { useSafetyAndRig } from '../../hooks/useSafetyAndRig';

export default function SocketGuardPanel({
  filteredConnections,
  categoryCounts,
  categoryFilter,
  setCategoryFilter,
  includeListening,
  setIncludeListening,
  connFilter,
  setConnFilter,
  isLoadingConns,
  killingPid,
  securityPolicy,
  guardAlerts,
  setGuardAlerts,
  enablePerAppBandwidth,
  appBandwidth,
  appBwSort,
  appBwSortStatus,
  sortedAppBandwidth,
  connPathByPid,
  isAdmin,
  resolveSafety: resolveSafetyProp,
  onLog,
  onRefreshSockets,
  onKillConnection,
  onBlockAndPrevent,
  onMarkFalsePositive,
  onReenableFalsePositive,
  onRevokeTrust,
  onTogglePerAppBandwidth,
  onSortAppBw,
  onEnableStandaloneEtw
}) {
  const { resolveSafety: hookResolveSafety } = useSafetyAndRig();
  const resolveSafety = resolveSafetyProp || hookResolveSafety;
  const socketInspectorSafety = resolveSafety('network_sockets');
  const killSafety = resolveSafety('network_kill');
  const blockSafety = resolveSafety('network_block');
  const bwSafety = resolveSafety('network_app_bandwidth');

  return (
    <div className="chrono-plate rounded-2xl p-5 shadow-2xl space-y-4 border-t border-t-[#ff5500]/40">
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 border-b border-white/[0.08] pb-3.5">
        <div className="flex items-center space-x-3 min-w-0">
          <div className="w-9 h-9 rounded-xl bg-[#ff5500]/15 border border-[#ff5500]/40 flex items-center justify-center text-[#ff5500] shadow-[0_0_12px_rgba(255,85,0,0.25)] shrink-0">
            <Radio className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="font-extrabold text-white text-xs uppercase tracking-wider">
                Active Connections &amp; Socket Guard
              </h3>
              <span className="chrono-badge bg-[#ff5500]/15 text-[#ff5500] border border-[#ff5500]/40">
                {filteredConnections.length} ACTIVE
              </span>
            </div>
            <p className="text-xs text-slate-400 mt-0.5">
              Inspect outbound TCP sockets, correlate process PIDs, and terminate rogue network apps.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            onClick={() => setIncludeListening(!includeListening)}
            className={`px-3 py-1.5 rounded-xl text-xs font-mono font-bold transition cursor-pointer border whitespace-nowrap shrink-0 ${
              includeListening
                ? 'bg-[#15202d] border-cyan-500/60 text-cyan-300'
                : 'chrono-btn-subtle text-slate-300 hover:text-white'
            }`}
          >
            {includeListening ? 'All Sockets + Listen' : 'Established Only'}
          </button>

          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-500 absolute left-2.5 top-2.5" />
            <input
              type="text"
              value={connFilter}
              onChange={(e) => setConnFilter(e.target.value)}
              placeholder="Filter process or port..."
              className="bg-[#07090e] border border-white/10 rounded-xl pl-8 pr-3 py-1.5 text-xs font-mono text-slate-200 placeholder:text-slate-600 focus:outline-none focus:border-[#ff5500] w-44"
            />
          </div>

          <button
            onClick={onRefreshSockets}
            disabled={isLoadingConns}
            className="flex items-center space-x-1.5 px-3 py-1.5 rounded-xl chrono-btn-subtle text-xs font-mono font-bold text-slate-300 transition cursor-pointer whitespace-nowrap shrink-0"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isLoadingConns ? 'animate-spin text-[#ff5500]' : ''}`} />
            <span>SCAN</span>
          </button>
        </div>
      </div>

      <div className="space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setCategoryFilter('all')}
              className={`px-3 py-1.5 rounded-xl text-[11px] font-mono font-bold transition cursor-pointer border whitespace-nowrap shrink-0 ${
                categoryFilter === 'all'
                  ? 'bg-[#ff5500]/15 border-[#ff5500]/60 text-[#ff8844]'
                  : 'chrono-btn-subtle text-slate-400 hover:text-white'
              }`}
            >
              ALL SOCKETS ({categoryCounts.all})
            </button>

            <button
              type="button"
              onClick={() => setCategoryFilter('mandatory')}
              className={`px-3 py-1.5 rounded-xl text-[11px] font-mono font-bold transition cursor-pointer border flex items-center space-x-1.5 whitespace-nowrap shrink-0 ${
                categoryFilter === 'mandatory'
                  ? 'bg-cyan-950/80 border-cyan-400 text-cyan-200 shadow-[0_0_12px_rgba(34,211,238,0.2)]'
                  : 'bg-cyan-950/25 border-cyan-500/25 text-cyan-300/80 hover:border-cyan-400/60'
              }`}
            >
              <ShieldCheck className="w-3.5 h-3.5 text-cyan-400" />
              <span>OS REQUIRED ({categoryCounts.mandatory})</span>
            </button>

            <button
              type="button"
              onClick={() => setCategoryFilter('needed')}
              className={`px-3 py-1.5 rounded-xl text-[11px] font-mono font-bold transition cursor-pointer border flex items-center space-x-1.5 whitespace-nowrap shrink-0 ${
                categoryFilter === 'needed'
                  ? 'bg-emerald-950/80 border-emerald-400 text-emerald-200 shadow-[0_0_12px_rgba(16,185,129,0.2)]'
                  : 'bg-emerald-950/25 border-emerald-500/25 text-emerald-300/80 hover:border-emerald-400/60'
              }`}
            >
              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />
              <span>NEEDED ({categoryCounts.needed})</span>
            </button>

            <button
              type="button"
              onClick={() => setCategoryFilter('useless')}
              className={`px-3 py-1.5 rounded-xl text-[11px] font-mono font-bold transition cursor-pointer border flex items-center space-x-1.5 whitespace-nowrap shrink-0 ${
                categoryFilter === 'useless'
                  ? 'bg-amber-950/80 border-amber-400 text-amber-200 shadow-[0_0_12px_rgba(245,158,11,0.2)]'
                  : 'bg-amber-950/25 border-amber-500/25 text-amber-300/80 hover:border-amber-400/60'
              }`}
            >
              <Flame className="w-3.5 h-3.5 text-amber-400" />
              <span>BLOAT ({categoryCounts.useless})</span>
            </button>

            <button
              type="button"
              onClick={() => setCategoryFilter('malicious')}
              className={`px-3 py-1.5 rounded-xl text-[11px] font-mono font-bold transition cursor-pointer border flex items-center space-x-1.5 whitespace-nowrap shrink-0 ${
                categoryFilter === 'malicious'
                  ? 'bg-rose-950/90 border-rose-400 text-rose-200 shadow-[0_0_12px_rgba(244,63,94,0.28)]'
                  : categoryCounts.malicious > 0
                    ? 'bg-rose-950/45 border-rose-500/60 text-rose-200 animate-pulse'
                    : 'bg-rose-950/20 border-rose-500/25 text-rose-300/80 hover:border-rose-400/60'
              }`}
            >
              <ShieldAlert className="w-3.5 h-3.5 text-rose-400" />
              <span>HIGH RISK ({categoryCounts.malicious})</span>
            </button>
          </div>

          <div className="text-[10px] font-mono text-slate-400 flex items-center space-x-3">
            <span className="text-cyan-300">■ Keep (OS Core)</span>
            <span className="text-emerald-300">■ Keep (App)</span>
            <span className="text-amber-300">■ Safe to End (Bloat)</span>
            <span className="text-rose-300">■ Block &amp; Prevent</span>
          </div>
        </div>

        {guardAlerts.length > 0 && (
          <div className="bg-rose-950/45 border border-rose-500/45 rounded-xl p-2.5 flex items-center justify-between gap-2 text-xs font-mono text-rose-200">
            <div className="flex items-center space-x-2">
              <ShieldBan className="w-4 h-4 text-rose-400 shrink-0" />
              <span>{safeText(guardAlerts[0]?.text, 'Active Guard stopped a blocked process.')}</span>
            </div>
            <button
              type="button"
              onClick={() => setGuardAlerts([])}
              className="text-[10px] px-2 py-0.5 rounded bg-black/50 text-slate-300 hover:text-white cursor-pointer"
            >
              DISMISS
            </button>
          </div>
        )}

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-2.5">
          <SafetyTierBadge
            variant="banner"
            title="Socket Guard & Terminate Safety"
            safety={socketInspectorSafety}
            onLog={onLog}
          />
          <SafetyTierBadge
            variant="banner"
            title="Quarantine Block & Prevent Policy"
            safety={{
              ...blockSafety,
              plainSummary: `${killSafety.plainSummary} ${blockSafety.plainSummary}`
            }}
            onLog={onLog}
          />
        </div>
      </div>

      <AppBandwidthTable
        enablePerAppBandwidth={enablePerAppBandwidth}
        appBandwidth={appBandwidth}
        appBwSort={appBwSort}
        appBwSortStatus={appBwSortStatus}
        sortedAppBandwidth={sortedAppBandwidth}
        connPathByPid={connPathByPid}
        killingPid={killingPid}
        isAdmin={isAdmin}
        safety={bwSafety}
        onLog={onLog}
        onTogglePerAppBandwidth={onTogglePerAppBandwidth}
        onSortAppBw={onSortAppBw}
        onEnableStandaloneEtw={onEnableStandaloneEtw}
        onKillConnection={onKillConnection}
        onBlockAndPrevent={onBlockAndPrevent}
      />

      <div className="grid grid-cols-1 2xl:grid-cols-2 gap-2.5 max-h-[54vh] overflow-y-auto pr-1">
        {isLoadingConns ? (
          <div className="chrono-well p-6 rounded-xl text-center text-xs text-slate-400 font-mono flex items-center justify-center space-x-2 2xl:col-span-2">
            <Loader2 className="w-4 h-4 animate-spin text-[#ff5500]" />
            <span>Inspecting TCP Sockets, Digital Signatures &amp; Threat Signals...</span>
          </div>
        ) : filteredConnections.length === 0 ? (
          <div className="chrono-well p-6 rounded-xl text-center text-xs text-slate-500 font-mono 2xl:col-span-2">
            No active TCP connections matching current category or filter.
          </div>
        ) : (
          filteredConnections.map((conn, idx) => {
            const rawPid = conn.pid ?? conn.PID ?? conn.OwningProcess;
            const pid = typeof rawPid === 'number' || (typeof rawPid === 'string' && rawPid.trim() !== '') ? rawPid : '-';
            const numericPid = Number(pid) || 0;
            const procName = safeText(conn.processName, '') || safeText(conn.ProcessName, 'System');
            const localAddr = safeText(conn.localAddress, '') || safeText(conn.LocalAddress, '0.0.0.0');
            const localPort = safeText(conn.localPort, '') || safeText(conn.LocalPort, '0');
            const remoteAddr = safeText(conn.remoteAddress, '') || safeText(conn.RemoteAddress, '0.0.0.0');
            const remotePort = safeText(conn.remotePort, '') || safeText(conn.RemotePort, '0');
            const state = safeText(conn.state, '') || safeText(conn.State, 'ESTABLISHED');
            const memory = Number(conn.memoryMB || conn.MemoryMB) || 0;
            const procPath = safeText(conn.processPath, '') || safeText(conn.ProcessPath, '');
            const isLoopback = Boolean(conn.isLoopback || conn.IsLoopback);
            const isKilling = killingPid === pid;

            const cls = conn._cls;
            const tier = TIER_STYLES[cls.riskCategory] || TIER_STYLES.needed;
            const TierIcon = tier.icon;
            const isEstablished = String(state).toLowerCase() === 'established';
            const isListen = String(state).toLowerCase() === 'listen';

            return (
              <div
                key={`${localAddr}-${localPort}-${remoteAddr}-${remotePort}-${pid}-${idx}`}
                className={`chrono-list-row p-3.5 rounded-xl flex items-start justify-between gap-3 font-mono text-xs transition ${tier.card}`}
              >
                <div className="flex items-start space-x-3 min-w-0 flex-1">
                  <span className={`w-2.5 h-2.5 rounded-full shrink-0 mt-1.5 ${tier.dot}`} />
                  <div className="min-w-0 space-y-1.5 flex-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="font-bold text-white text-xs tracking-wide" title={procPath}>
                        {procName}
                      </span>
                      <span className="text-[10px] text-slate-400 bg-black/80 px-1.5 py-0.2 rounded border border-white/5 font-bold">
                        PID {pid}
                      </span>
                      <span className={`inline-flex items-center space-x-1 text-[9px] font-extrabold px-2 py-0.5 rounded uppercase ${tier.badge}`}>
                        <TierIcon className="w-2.5 h-2.5 shrink-0" />
                        <span>{cls.classificationLabel}</span>
                      </span>
                      {cls.isFalsePositiveTrusted && (
                        <span className="text-[9px] font-bold px-1.5 py-0.5 rounded bg-cyan-950/70 text-cyan-300 border border-cyan-500/40 uppercase">
                          TRUSTED FP
                        </span>
                      )}
                      <span className={`text-[9px] font-bold px-1.5 py-0.2 rounded uppercase ${
                        isEstablished
                          ? 'bg-emerald-950/60 text-emerald-400 border border-emerald-800/60'
                          : isListen
                          ? 'bg-cyan-950/60 text-cyan-400 border border-cyan-800/60'
                          : 'bg-amber-950/60 text-amber-400 border border-amber-800/60'
                      }`}>
                        {state}
                      </span>
                      {memory > 0 && (
                        <span className="text-[10px] text-slate-500">
                          ({memory} MB)
                        </span>
                      )}
                      {isLoopback && (
                        <span className="text-[9px] text-slate-500 bg-white/5 px-1 rounded">
                          LOOPBACK
                        </span>
                      )}
                    </div>

                    <div className="text-[11px] text-slate-300 truncate">
                      Local: <strong className="text-slate-100 select-all">{formatEndpoint(localAddr, localPort)}</strong>
                      <span className="mx-2 text-[#ff5500]">→</span>
                      Remote: <strong className="text-[#ff5500] select-all">{formatEndpoint(remoteAddr, remotePort)}</strong>
                      {cls.signerName && (
                        <span className="ml-2 text-[10px] text-slate-400">
                          • {cls.signerName}
                        </span>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-2 pt-0.5">
                      <span className={`text-[9px] font-extrabold px-1.5 py-0.5 rounded border uppercase shrink-0 ${tier.verdict}`}>
                        {cls.recommendedAction}
                      </span>
                      <span className="text-[10px] font-sans text-slate-400 leading-snug line-clamp-2" title={procPath || cls.classificationReason}>
                        {cls.classificationReason}
                      </span>
                    </div>
                  </div>
                </div>

                <div className="shrink-0 flex flex-col items-end space-y-1.5">
                  {cls.isCoreProtected || numericPid <= 4 ? (
                    <button
                      type="button"
                      disabled
                      title="Mandatorily Required Windows/System process — termination and blocking disabled to prevent system crash."
                      className="px-3 py-1.5 rounded-lg text-[10px] font-bold font-mono uppercase bg-cyan-950/35 text-cyan-400/70 border border-cyan-500/25 cursor-not-allowed flex items-center space-x-1"
                    >
                      <Lock className="w-3 h-3" />
                      <span>OS PROTECTED</span>
                    </button>
                  ) : (
                    <>
                      {cls.riskCategory === 'malicious' && !cls.isBlocked && (
                        <button
                          type="button"
                          onClick={() => onBlockAndPrevent(conn)}
                          title={`Terminate ${procName} and block its executable + network access`}
                          className="px-3 py-1.5 rounded-lg text-[10px] font-extrabold font-mono uppercase bg-rose-600 hover:bg-rose-500 text-white border border-rose-400/60 shadow-[0_0_12px_rgba(244,63,94,0.35)] transition cursor-pointer flex items-center space-x-1"
                        >
                          <ShieldBan className="w-3 h-3" />
                          <span>BLOCK &amp; PREVENT</span>
                        </button>
                      )}

                      <div className="flex items-center space-x-1.5">
                        <button
                          type="button"
                          onClick={() => onKillConnection(conn)}
                          disabled={isKilling}
                          title={`Terminate PID ${pid} (${procName})`}
                          className={`px-2.5 py-1 rounded-lg text-[10px] font-bold font-mono uppercase transition cursor-pointer flex items-center space-x-1 ${
                            cls.riskCategory === 'useless'
                              ? 'bg-amber-950/60 hover:bg-amber-900/80 border border-amber-500/50 text-amber-200 hover:text-white'
                              : 'bg-rose-950/45 hover:bg-rose-900/70 border border-rose-800/50 text-rose-300 hover:text-white'
                          }`}
                        >
                          {isKilling ? <Loader2 className="w-3 h-3 animate-spin" /> : <Trash2 className="w-3 h-3" />}
                          <span>{isKilling ? 'KILLING...' : 'TERMINATE'}</span>
                        </button>

                        {cls.riskCategory !== 'malicious' && (
                          <button
                            type="button"
                            onClick={() => onBlockAndPrevent(conn)}
                            title={`Terminate & prevent ${procName} from launching or connecting again`}
                            className="px-2 py-1 rounded-lg text-[10px] font-bold font-mono uppercase bg-black/50 hover:bg-rose-950/70 border border-white/10 hover:border-rose-500/50 text-slate-300 hover:text-rose-200 transition cursor-pointer flex items-center space-x-1"
                          >
                            <ShieldBan className="w-3 h-3" />
                            <span>BLOCK</span>
                          </button>
                        )}
                      </div>

                      {cls.riskCategory === 'malicious' && !cls.isBlocked && (
                        <button
                          type="button"
                          onClick={() => onMarkFalsePositive(conn)}
                          title="False Positive? Mark safe and reclassify as NEEDED"
                          className="px-2.5 py-1 rounded-lg text-[10px] font-bold font-mono uppercase bg-emerald-950/50 hover:bg-emerald-900/70 border border-emerald-500/40 text-emerald-300 hover:text-white transition cursor-pointer flex items-center space-x-1"
                        >
                          <CheckCircle2 className="w-3 h-3" />
                          <span>FALSE POSITIVE</span>
                        </button>
                      )}
                    </>
                  )}
                </div>
              </div>
            );
          })
        )}
      </div>

      <div className="pt-3 border-t border-[#1b2230] space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div className="flex items-center space-x-2">
            <ShieldBan className={`w-4 h-4 ${securityPolicy.blocked.length > 0 ? 'text-rose-400' : 'text-slate-500'}`} />
            <span className="text-[11px] font-mono font-bold uppercase tracking-wider text-white">
              Quarantine Prevention Policy &amp; False Positive Recovery
            </span>
            <span className={`text-[10px] font-mono font-bold px-2 py-0.5 rounded border ${
              securityPolicy.blocked.length > 0
                ? 'bg-rose-950/70 text-rose-200 border-rose-500/45'
                : 'bg-black/50 text-slate-400 border-white/10'
            }`}>
              {securityPolicy.blocked.length} PREVENTED
            </span>
            {securityPolicy.trustedFalsePositives.length > 0 && (
              <span className="text-[10px] font-mono font-bold px-2 py-0.5 rounded border bg-cyan-950/70 text-cyan-200 border-cyan-500/40">
                {securityPolicy.trustedFalsePositives.length} TRUSTED FP
              </span>
            )}
          </div>
          <span className="text-[10px] font-mono text-slate-400">
            {securityPolicy.blocked.length > 0
              ? 'Active Guard armed — blocked executables cannot run. Proved safe? Click RE-ENABLE.'
              : 'No executables currently prevented. Click BLOCK on harmful sockets to prevent relaunch.'}
          </span>
        </div>

        {securityPolicy.blocked.length > 0 && (
          <div className="grid grid-cols-1 xl:grid-cols-2 gap-2.5">
            {securityPolicy.blocked.map((blk) => (
              <div
                key={blk.id}
                className="bg-rose-950/20 border border-rose-500/35 rounded-xl p-3 flex items-center justify-between gap-3 font-mono text-xs"
              >
                <div className="min-w-0 space-y-1 flex-1">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="font-bold text-rose-100">{safeText(blk.fileName, blk.processName)}</span>
                    {blk.aclApplied && (
                      <span className="text-[9px] px-1.5 py-0.5 rounded bg-rose-950/80 text-rose-300 border border-rose-500/40">
                        DISK EXEC LOCKED
                      </span>
                    )}
                    {blk.firewallApplied && (
                      <span className="text-[9px] px-1.5 py-0.5 rounded bg-amber-950/80 text-amber-300 border border-amber-500/40">
                        FIREWALL BLOCKED
                      </span>
                    )}
                    <span className="text-[9px] px-1.5 py-0.5 rounded bg-black/60 text-slate-400 border border-white/10">
                      ACTIVE GUARD
                    </span>
                  </div>
                  {safeText(blk.processPath) && (
                    <div className="text-[10px] text-slate-400 truncate" title={blk.processPath}>
                      {blk.processPath}
                    </div>
                  )}
                  <div className="text-[10px] font-sans text-rose-200/80 truncate">
                    {safeText(blk.reason, 'Quarantined from Network Lab')}
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => onReenableFalsePositive(blk)}
                  className="shrink-0 px-3 py-1.5 rounded-lg text-[10px] font-extrabold font-mono uppercase bg-emerald-950/70 hover:bg-emerald-900 border border-emerald-500/60 text-emerald-200 hover:text-white transition cursor-pointer flex items-center space-x-1.5"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>RE-ENABLE (FALSE POSITIVE)</span>
                </button>
              </div>
            ))}
          </div>
        )}

        {securityPolicy.trustedFalsePositives.length > 0 && (
          <div className="flex flex-wrap gap-2">
            {securityPolicy.trustedFalsePositives.map((fp) => (
              <div
                key={fp.id}
                className="bg-cyan-950/20 border border-cyan-500/30 rounded-lg px-2.5 py-1.5 flex items-center space-x-2 text-[10px] font-mono"
              >
                <ShieldCheck className="w-3.5 h-3.5 text-cyan-400 shrink-0" />
                <span className="text-cyan-100 font-bold">{safeText(fp.fileName, fp.processName)}</span>
                <span className="text-cyan-400/70">(False Positive Trusted)</span>
                <button
                  type="button"
                  onClick={() => onRevokeTrust(fp)}
                  className="ml-1 px-1.5 py-0.5 rounded bg-black/50 hover:bg-rose-950/60 text-slate-300 hover:text-rose-200 border border-white/10 cursor-pointer"
                >
                  REVOKE
                </button>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
