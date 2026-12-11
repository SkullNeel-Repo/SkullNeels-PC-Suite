import React, { useState } from 'react';
import {
  Play,
  Loader2,
  CheckCircle2,
  AlertTriangle
} from 'lucide-react';
import Icon3D from '../Icon3D';
import SafetyTierBadge from '../SafetyTierBadge';

const PRESET_HOSTS = [
  { label: 'Cloudflare (1.1.1.1)', host: '1.1.1.1' },
  { label: 'Google (8.8.8.8)', host: '8.8.8.8' },
  { label: 'Quad9 (9.9.9.9)', host: '9.9.9.9' }
];

export default function RouteDiagnosticsPanel({ onLog }) {
  const [targetHost, setTargetHost] = useState('1.1.1.1');
  const [maxHops, setMaxHops] = useState(12);
  const [running, setRunning] = useState(false);
  const [report, setReport] = useState(null);
  const [error, setError] = useState('');

  const handleRunTrace = async (hostOverride) => {
    const host = String(hostOverride ?? targetHost).trim();
    if (!host || running) return;
    setRunning(true);
    setError('');
    onLog?.({
      title: `Route & Packet-Loss Diagnostics (${host})`,
      type: 'info',
      message: `Tracing up to ${maxHops} hops to ${host} via user-mode ICMP TTL probes...`
    });
    try {
      const res = await window.electronAPI?.runRouteDiagnostics?.(host, maxHops);
      if (res?.success) {
        setReport(res);
        onLog?.({
          title: 'Route Trace Completed',
          type: 'success',
          message: `Traced ${(res.hops || []).length} hop(s) to ${host}${res.reachedTarget ? ' (destination reached)' : ''}.`
        });
      } else {
        const errMsg = res?.error || 'Route diagnostics did not return hop telemetry.';
        setError(errMsg);
        onLog?.({ title: 'Route Trace Warning', type: 'warning', message: errMsg });
      }
    } catch (err) {
      setError(err?.message || 'Route trace error');
      onLog?.({ title: 'Route Trace Error', type: 'error', message: err?.message || 'Trace failed' });
    } finally {
      setRunning(false);
    }
  };

  const hops = Array.isArray(report?.hops) ? report.hops : [];
  const peakHopMs = Math.max(20, ...hops.map((h) => Number(h.avgMs) || 0));

  return (
    <div data-search-target="network-route" className="space-y-4">
      <div className="chrono-plate rounded-2xl p-4 sm:p-5 space-y-4 border-t border-t-cyan-400/40">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 border-b border-white/[0.08] pb-3">
          <div>
            <div className="flex items-center gap-2">
              <Icon3D name="network" size={20} active className="shrink-0" />
              <h3 className="text-xs font-extrabold text-white uppercase tracking-wider font-sans">
                Route &amp; Packet-Loss Diagnostics (MTR-Lite)
              </h3>
            </div>
            <p className="text-xs text-slate-400 mt-0.5">
              Pinpoints which router or ISP hop introduces latency spikes or packet loss between your PC and game/DNS servers.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <input
              type="text"
              value={targetHost}
              onChange={(e) => setTargetHost(e.target.value)}
              placeholder="1.1.1.1 or hostname"
              aria-label="Target host for route diagnostics"
              className="bg-[#07090e] border border-white/15 rounded-xl px-3 py-2 text-xs text-white font-mono w-44 focus:outline-none focus:border-[#ff5500]"
            />
            <select
              value={maxHops}
              onChange={(e) => setMaxHops(Number(e.target.value))}
              aria-label="Maximum hops"
              className="bg-[#07090e] border border-white/15 rounded-xl px-2.5 py-2 text-xs text-white font-mono focus:outline-none focus:border-[#ff5500]"
            >
              <option value={8}>8 Hops</option>
              <option value={12}>12 Hops</option>
              <option value={18}>18 Hops</option>
            </select>
            <button
              type="button"
              onClick={() => handleRunTrace()}
              disabled={running || !targetHost.trim()}
              className="px-4 py-2 rounded-xl chrono-btn text-xs font-mono font-bold uppercase tracking-wider flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              {running ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Play className="w-3.5 h-3.5 fill-current" />}
              <span>{running ? 'TRACING...' : 'TRACE ROUTE'}</span>
            </button>
          </div>
        </div>

        {/* Quick Presets */}
        <div className="flex flex-wrap items-center gap-2 font-mono text-[11px]">
          <span className="text-slate-500">QUICK TARGETS:</span>
          {PRESET_HOSTS.map((p) => (
            <button
              key={p.host}
              type="button"
              onClick={() => {
                setTargetHost(p.host);
                handleRunTrace(p.host);
              }}
              disabled={running}
              className="chrono-well px-2.5 py-1 rounded-lg border border-white/10 hover:border-[#ff5500]/50 text-slate-300 hover:text-white cursor-pointer transition"
            >
              {p.label}
            </button>
          ))}
        </div>

        <SafetyTierBadge
          variant="banner"
          title="Read-Only ICMP Route Probe"
          safety={{
            tier: 'safe_recommended',
            plainSummary: 'Sends standard user-mode ICMP echo packets with incremental TTL values to measure hop-by-hop latency and packet loss without altering network settings.',
            nativeMethod: 'User-mode .NET System.Net.NetworkInformation.Ping incremental TTL trace.'
          }}
        />

        {error && (
          <div className="chrono-well rounded-xl p-3 border border-rose-500/40 text-xs font-mono text-rose-300 flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        {hops.length === 0 ? (
          <div className="chrono-well rounded-xl p-8 text-center text-xs font-mono text-slate-400">
            {running ? 'Probing intermediate router hops...' : 'Enter a server IP or click a quick target above to run hop-by-hop route diagnostics.'}
          </div>
        ) : (
          <div className="space-y-2">
            <div className="flex items-center justify-between text-[11px] font-mono text-slate-400 px-1">
              <span>
                Target: <strong className="text-white">{report.targetHost}</strong> ({hops.length} hops)
              </span>
              <span className="inline-flex items-center gap-1 text-emerald-400">
                <CheckCircle2 className="w-3.5 h-3.5" />
                {report.reachedTarget ? 'Destination Reached' : 'Partial Route Captured'}
              </span>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left font-mono text-xs border-collapse">
                <thead>
                  <tr className="border-b border-white/10 text-[10px] text-slate-400 uppercase">
                    <th className="py-2 px-2.5">Hop</th>
                    <th className="py-2 px-2.5">Router IP</th>
                    <th className="py-2 px-2.5">Avg</th>
                    <th className="py-2 px-2.5">Peak</th>
                    <th className="py-2 px-2.5">Loss</th>
                    <th className="py-2 px-2.5 w-44">Latency Bar</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/[0.05]">
                  {hops.map((h) => {
                    const avg = typeof h.avgMs === 'number' ? h.avgMs : null;
                    const loss = Number(h.packetLoss) || 0;
                    const widthPct = avg !== null ? Math.max(4, Math.min(100, (avg / peakHopMs) * 100)) : 0;
                    const barColor = loss >= 25 || (avg !== null && avg >= 120)
                      ? 'bg-rose-500'
                      : loss > 0 || (avg !== null && avg >= 60)
                      ? 'bg-amber-400'
                      : 'bg-[#22f3c4]';

                    return (
                      <tr key={h.hop} className="hover:bg-white/[0.02]">
                        <td className="py-2 px-2.5 font-bold text-slate-300">#{h.hop}</td>
                        <td className="py-2 px-2.5 text-white">{h.ip || '* (Timed Out)'}</td>
                        <td className="py-2 px-2.5 text-cyan-300">{avg !== null ? `${avg} ms` : '—'}</td>
                        <td className="py-2 px-2.5 text-slate-300">{typeof h.maxMs === 'number' ? `${h.maxMs} ms` : '—'}</td>
                        <td className={`py-2 px-2.5 font-bold ${loss > 0 ? 'text-rose-400' : 'text-emerald-400'}`}>
                          {loss}%
                        </td>
                        <td className="py-2 px-2.5">
                          <div className="h-2 rounded-full bg-slate-900/90 overflow-hidden">
                            <div
                              className={`h-full rounded-full transition-all duration-300 ${barColor}`}
                              style={{ width: `${widthPct}%` }}
                            />
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
