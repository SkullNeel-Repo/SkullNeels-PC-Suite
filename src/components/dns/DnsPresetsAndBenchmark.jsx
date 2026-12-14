import React from 'react';
import { Loader2, Play, RefreshCw } from 'lucide-react';
import Icon3D from '../Icon3D';
import SafetyTierBadge from '../SafetyTierBadge';
import { matchDnsPresetToAdapter } from '../../utils/dnsMatch.mjs';

export default function DnsPresetsAndBenchmark({
  presets,
  benchmarkServers,
  pingResults,
  currentDns = null,
  activeIpv4,
  activeIpv6 = [],
  applyIpv6 = true,
  fastestId,
  isApplying,
  isBenchmarking,
  safety,
  onLog,
  onApplyDns,
  onPingHost,
  onBenchmarkAll
}) {
  return (
    <>
      <div className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-[10px] font-mono font-bold text-slate-500 uppercase tracking-widest">
            GLOBAL REPUTABLE PRESETS
          </h3>
          <SafetyTierBadge
            compact
            safety={safety || {
              tier: 'safe_recommended',
              plainSummary: 'Reputable public DoH presets (Cloudflare, Quad9, Google, AdGuard) switch encrypted DNS safely and remain one-click reversible via REVERT TO DHCP.',
              expectedImpact: 'Lowers DNS lookup latency and adds DoH privacy.',
              sideEffects: 'Can be reverted to DHCP or rolled back from Suite Config Ledger anytime.',
              nativeMethod: 'Windows 11 Native DoH template + adapter DNS assignment.',
              chips: []
            }}
            onLog={onLog}
          />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          {Object.values(presets).map((preset) => {
            const match = matchDnsPresetToAdapter(preset, currentDns, { activeIpv4, activeIpv6 });
            const isPresetActive = match.matched;
            const isPartialIpv4 = isPresetActive && match.scope === 'ipv4-only' && applyIpv6 && preset.ipv6?.length > 0;
            const badgeText = isPartialIpv4 ? 'ACTIVE (IPv4)' : 'ACTIVE';

            return (
              <div
                key={preset.id}
                className={`chrono-plate rounded-xl p-3.5 flex flex-col justify-between space-y-3 transition ${
                  isPresetActive ? 'border-t-[#ff5500] shadow-[0_0_15px_rgba(255,85,0,0.2)]' : ''
                }`}
              >
                <div>
                  <div className="flex items-center justify-between gap-1.5">
                    <span className="font-bold text-white text-xs truncate">{preset.name}</span>
                    {isPresetActive && (
                      <span className="text-[9px] bg-[#ff5500]/15 text-[#ff7029] border border-[#ff5500]/45 px-1.5 py-0.5 rounded font-mono font-bold shrink-0">
                        {badgeText}
                      </span>
                    )}
                  </div>
                  <p className="text-[11px] text-slate-400 leading-tight mt-1">{preset.description}</p>
                  <div className="font-mono text-[10px] text-slate-300 mt-2 bg-black/50 p-1.5 rounded border border-white/5 space-y-0.5">
                    <div>IPv4: {(preset.ipv4 || []).join(', ') || 'DoH Only'}</div>
                    {preset.ipv6?.length > 0 && (
                      <div className={applyIpv6 ? 'text-cyan-300/90 truncate' : 'text-slate-500 line-through truncate'} title={preset.ipv6.join(', ')}>
                        IPv6: {preset.ipv6.join(', ')}
                      </div>
                    )}
                  </div>
                </div>

                <button
                  onClick={() => onApplyDns(
                    preset.name,
                    preset.ipv4,
                    preset.ipv6 || [],
                    { dohTemplate: preset.doh }
                  )}
                  disabled={isApplying || (isPresetActive && !isPartialIpv4)}
                  className={`w-full py-1.5 rounded-lg text-xs font-mono font-bold transition cursor-pointer ${
                    isPresetActive && !isPartialIpv4
                      ? 'bg-[#0f141f] text-emerald-300/80 border border-emerald-500/30 cursor-default'
                      : isPartialIpv4
                        ? 'chrono-btn-subtle text-cyan-200 hover:text-white border-cyan-500/40'
                        : 'chrono-btn-subtle text-slate-200 hover:text-white'
                  }`}
                >
                  {isPresetActive ? (isPartialIpv4 ? 'ADD IPv6 + DoH' : 'APPLIED') : 'APPLY PRESET'}
                </button>
              </div>
            );
          })}
        </div>
      </div>

      <div className="chrono-plate rounded-2xl p-5 shadow-2xl space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-white/[0.08] pb-3">
          <div>
            <div className="flex items-center space-x-2">
              <Icon3D name="speedtest" size={20} active className="shrink-0" />
              <h3 className="text-xs font-extrabold text-white uppercase tracking-wider font-sans">
                Live DNS Latency &amp; Speed Benchmark
              </h3>
            </div>
            <p className="text-xs text-slate-400 mt-0.5">
              Probe roundtrip response times across top-ranking DNS providers to pick the fastest resolver.
            </p>
          </div>

          <button
            onClick={onBenchmarkAll}
            disabled={isBenchmarking}
            className="flex items-center space-x-2 px-4 py-2 rounded-xl text-xs font-mono font-bold uppercase tracking-wider transition cursor-pointer chrono-btn"
          >
            {isBenchmarking ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Play className="w-3.5 h-3.5 fill-current" />}
            <span>{isBenchmarking ? 'PROBING ALL RESOLVERS...' : 'BENCHMARK ALL DNS'}</span>
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-3">
          {benchmarkServers.map((server) => {
            const result = pingResults[server.id];
            const isFastest = fastestId === server.id;
            const match = matchDnsPresetToAdapter(server, currentDns, { activeIpv4, activeIpv6 });
            const isServerActive = match.matched;
            const isPartialIpv4 = isServerActive && match.scope === 'ipv4-only' && applyIpv6 && server.ipv6?.length > 0;

            return (
              <div
                key={server.id}
                className={`p-3 rounded-xl border transition-all ${
                  isFastest
                    ? 'chrono-plate border-emerald-500/60 shadow-[0_0_12px_rgba(16,185,129,0.2)]'
                    : isServerActive
                    ? 'chrono-plate border-[#ff5500]/60 shadow-[0_0_12px_rgba(255,85,0,0.16)]'
                    : 'chrono-well border-white/[0.08]'
                }`}
              >
                <div className="flex items-start justify-between gap-1.5">
                  <div className="space-y-0.5 min-w-0">
                    <span className="text-xs font-bold text-white block truncate">{server.name}</span>
                    <span className="text-[10px] text-slate-400 font-mono block">{server.host}</span>
                  </div>

                  <div className="flex items-center gap-1 shrink-0">
                    {isFastest && (
                      <span className="text-[9px] bg-emerald-500/20 text-emerald-400 font-bold px-1.5 py-0.5 rounded font-mono border border-emerald-500/30">
                        FASTEST
                      </span>
                    )}
                    {isServerActive && (
                      <span className="text-[9px] bg-[#ff5500]/20 text-[#ff7029] font-bold px-1.5 py-0.5 rounded font-mono border border-[#ff5500]/40">
                        {isPartialIpv4 ? 'ACTIVE v4' : 'ACTIVE'}
                      </span>
                    )}
                  </div>
                </div>

                <div className="mt-3 flex items-center justify-between border-t border-[#1b2230] pt-2">
                  <div className="font-mono">
                    {result ? (
                      result.status === 'testing' ? (
                        <div className="flex items-center space-x-1 text-slate-400 text-xs">
                          <Loader2 className="w-3 h-3 animate-spin text-[#ff5500]" />
                          <span>Pinging...</span>
                        </div>
                      ) : result.status === 'success' ? (
                        <span className={`text-xs font-bold ${
                          result.latency < 20 ? 'text-emerald-400' :
                          result.latency < 50 ? 'text-cyan-400' :
                          result.latency < 100 ? 'text-amber-400' : 'text-rose-400'
                        }`}>
                          {result.latency} ms
                        </span>
                      ) : (
                        <span className="text-xs text-rose-400 font-semibold">Timed out</span>
                      )
                    ) : (
                      <span className="text-xs text-slate-500 italic">Not tested</span>
                    )}
                  </div>

                  <div className="flex items-center space-x-1.5">
                    <button
                      onClick={() => onPingHost(server.host, server.id)}
                      disabled={result?.status === 'testing'}
                      className="p-1 rounded hover:bg-white/10 text-slate-400 hover:text-white transition cursor-pointer"
                      title="Test latency now"
                    >
                      <RefreshCw className={`w-3 h-3 ${result?.status === 'testing' ? 'animate-spin text-[#ff5500]' : ''}`} />
                    </button>

                    <button
                      onClick={() => onApplyDns(
                        server.name,
                        server.ipv4 || [server.host],
                        server.ipv6 || [],
                        { dohTemplate: server.doh }
                      )}
                      disabled={isApplying || (isServerActive && !isPartialIpv4)}
                      className={`px-2 py-0.5 rounded-lg text-[10px] font-mono font-bold transition cursor-pointer ${
                        isServerActive && !isPartialIpv4
                          ? 'bg-emerald-950 text-emerald-400 border border-emerald-800 cursor-default'
                          : isPartialIpv4
                            ? 'chrono-btn-subtle text-cyan-200 border-cyan-500/40'
                            : 'chrono-btn-subtle text-slate-300'
                      }`}
                    >
                      {isServerActive ? (isPartialIpv4 ? 'ACTIVE · +v6' : 'ACTIVE') : 'APPLY'}
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </>
  );
}
