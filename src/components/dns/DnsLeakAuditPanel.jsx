import React from 'react';
import {
  Fingerprint,
  Loader2,
  Play,
  CheckCircle2,
  ShieldAlert,
  AlertCircle,
  ShieldCheck,
  Lock
} from 'lucide-react';
import SafetyTierBadge from '../SafetyTierBadge';

export default function DnsLeakAuditPanel({
  selectedAdapter,
  isAuditing,
  auditResult,
  safety,
  onLog,
  onRunLeakTest
}) {
  return (
    <div className="chrono-plate rounded-2xl p-5 shadow-2xl space-y-4 border-t border-t-cyan-500/40">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-white/[0.08] pb-3">
        <div className="flex items-center space-x-3">
          <div className="w-9 h-9 rounded-xl bg-cyan-500/15 border border-cyan-500/40 flex items-center justify-center text-cyan-400 shadow-[0_0_12px_rgba(6,182,212,0.25)]">
            <Fingerprint className="w-5 h-5" />
          </div>
          <div>
            <div className="flex items-center space-x-2">
              <h3 className="font-extrabold text-white text-xs uppercase tracking-wider">
                DNS Leak &amp; DoH Tunnel Audit Engine
              </h3>
              <span className="chrono-badge bg-cyan-500/15 text-cyan-300 border border-cyan-500/40">
                SECURITY AUDIT
              </span>
            </div>
            <p className="text-xs text-slate-400 mt-0.5">
              Live verification of encrypted DNS packets, NextDNS profile matching, and ISP leak prevention.
            </p>
          </div>
        </div>

        <button
          onClick={onRunLeakTest}
          disabled={isAuditing}
          className="flex items-center space-x-2 px-4 py-2 rounded-xl text-xs font-mono font-bold uppercase tracking-wider transition cursor-pointer chrono-btn"
        >
          {isAuditing ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Play className="w-3.5 h-3.5 fill-current" />}
          <span>{isAuditing ? 'PROBING TUNNELS...' : 'RUN ZERO-LEAK AUDIT'}</span>
        </button>
      </div>

      <SafetyTierBadge
        compact
        safety={safety || {
          tier: 'safe_recommended',
          plainSummary: 'Queries your live Windows OS stub resolver through bash.ws, test.nextdns.io, and akahelp to prove whether DNS packets use encrypted DoH or leak to your ISP.',
          expectedImpact: 'Read-only verification showing real egress DNS IPs, ASNs, and AllowFallbackToUdp status.',
          sideEffects: 'None (diagnostic probe only).',
          nativeMethod: 'Windows OS stub DNS echo probes + Win11 DoH registry read.',
          chips: []
        }}
        onLog={onLog}
      />

      {auditResult ? (
        <div className="space-y-3">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs font-mono">
            <div className="chrono-well p-3 rounded-xl space-y-1">
              <span className="text-[10px] text-slate-500 uppercase tracking-widest font-sans font-bold block">
                Public Ingress IP
              </span>
              <span className="text-white font-bold text-sm block truncate">
                {auditResult.publicIp || 'Unknown'}
              </span>
              <span className="text-[10px] text-slate-400 block truncate">
                {auditResult.clientIspOrg
                  ? `${auditResult.clientIspOrg}${auditResult.clientIspAsn ? ` (${auditResult.clientIspAsn})` : ''}`
                  : `${auditResult.location || 'Global'} (${auditResult.datacenter || 'POP'})`}
              </span>
            </div>

            <div className="chrono-well p-3 rounded-xl space-y-1">
              <span className="text-[10px] text-slate-500 uppercase tracking-widest font-sans font-bold block">
                Windows 11 DoH &amp; Fallback
              </span>
              <div className="flex items-center space-x-1.5">
                <span className={`w-2 h-2 rounded-full shrink-0 ${auditResult.win11DohActive ? 'bg-emerald-400 shadow-[0_0_6px_#10b981]' : 'bg-amber-400'}`} />
                <span className={`font-bold truncate ${auditResult.win11DohActive ? 'text-emerald-300' : 'text-amber-300'}`}>
                  {auditResult.win11DohActive ? `WIN11 DOH (FLAGS=${auditResult.dohFlags ?? 1})` : 'DOH DISABLED (UDP 53)'}
                </span>
              </div>
              <span className="text-[10px] text-slate-400 block truncate">
                {auditResult.allowFallbackToUdp === true
                  ? 'AllowFallbackToUdp: True (Fallback Allowed)'
                  : auditResult.allowFallbackToUdp === false
                    ? 'AllowFallbackToUdp: False (Strict DoH)'
                    : 'AllowFallbackToUdp: Default / N/A'}
              </span>
            </div>

            <div className="chrono-well p-3 rounded-xl space-y-1">
              <span className="text-[10px] text-slate-500 uppercase tracking-widest font-sans font-bold block">
                Expected Resolver Profile
              </span>
              <div className="flex items-center space-x-1.5">
                <span className={`w-2 h-2 rounded-full shrink-0 ${!auditResult.isLeakDetected && (auditResult.observedResolvers || []).length > 0 ? 'bg-emerald-400 shadow-[0_0_6px_#10b981]' : 'bg-slate-500'}`} />
                <span className="font-bold text-white truncate">
                  {auditResult.expectedProviderLabel || auditResult.matchedProfileName || 'Router / DHCP'}
                </span>
              </div>
              <span className="text-[10px] text-slate-400 block truncate">
                {(auditResult.observedResolvers || []).length} egress IP{(auditResult.observedResolvers || []).length === 1 ? '' : 's'} observed
                {auditResult.nextDnsPop ? ` • PoP: ${auditResult.nextDnsPop}` : ''}
              </span>
            </div>

            <div className="chrono-well p-3 rounded-xl space-y-1">
              <span className="text-[10px] text-slate-500 uppercase tracking-widest font-sans font-bold block">
                OS Stub Probes
              </span>
              <div className="flex flex-wrap gap-1 pt-0.5">
                {[
                  ['bash.ws', auditResult.probeSummary?.bashWsOk],
                  ['nextdns', auditResult.probeSummary?.nextDnsEchoOk],
                  ['akahelp', auditResult.probeSummary?.akahelpOk]
                ].map(([label, ok]) => (
                  <span
                    key={label}
                    className={`px-1.5 py-0.5 rounded text-[10px] border ${
                      ok
                        ? 'bg-emerald-950/60 border-emerald-500/40 text-emerald-300'
                        : 'bg-black/40 border-white/10 text-slate-500'
                    }`}
                  >
                    {label}
                  </span>
                ))}
              </div>
              <span className="text-[10px] text-slate-400 block">
                Latency: {auditResult.latencyMs ?? '--'} ms • Nonce verified
              </span>
            </div>
          </div>

          <div
            tabIndex={0}
            role="region"
            aria-labelledby="dns-egress-table-caption"
            className="chrono-well rounded-xl overflow-x-auto border border-white/10 focus-visible:outline-2 focus-visible:outline-cyan-400"
          >
            <table className="w-full text-left border-collapse text-xs font-mono">
              <caption id="dns-egress-table-caption" className="sr-only">
                Observed OS-resolver egress DNS servers, ASNs, probe sources, and leak verification status
              </caption>
              <thead>
                <tr className="border-b border-white/10 text-[10px] uppercase tracking-wider text-slate-400 font-sans">
                  <th scope="col" className="px-3 py-2 font-bold whitespace-nowrap">Egress Resolver IP</th>
                  <th scope="col" className="px-3 py-2 font-bold whitespace-nowrap">ASN</th>
                  <th scope="col" className="px-3 py-2 font-bold whitespace-nowrap">Provider / Org</th>
                  <th scope="col" className="px-3 py-2 font-bold whitespace-nowrap">OS Probe Source</th>
                  <th scope="col" className="px-3 py-2 font-bold whitespace-nowrap">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/[0.06]">
                {(auditResult.observedResolvers || []).length === 0 ? (
                  <tr>
                    <td colSpan={5} className="px-3 py-3 text-center text-slate-400">
                      No egress DNS resolver observed through Windows OS stub probes (offline or blocked).
                    </td>
                  </tr>
                ) : (
                  (auditResult.observedResolvers || []).map((r) => (
                    <tr key={r.ip} className="hover:bg-white/[0.03]">
                      <th scope="row" className="px-3 py-2 font-bold text-white whitespace-nowrap">
                        {r.ip}
                      </th>
                      <td className="px-3 py-2 text-cyan-300 whitespace-nowrap">
                        {r.asn || 'Unknown'}
                      </td>
                      <td className="px-3 py-2 text-slate-300 max-w-[260px] truncate" title={`${r.providerName || ''}${r.org ? ` — ${r.org}` : ''}`}>
                        {r.providerName || 'Unknown'}
                        {r.org && r.org !== r.providerName ? ` (${r.org})` : ''}
                      </td>
                      <td className="px-3 py-2 text-slate-400 whitespace-nowrap">
                        {(r.sources || []).join(', ') || 'OS Stub'}
                      </td>
                      <td className="px-3 py-2 whitespace-nowrap">
                        {r.status === 'matched' ? (
                          <span className="inline-flex items-center space-x-1 px-2 py-0.5 rounded bg-emerald-950/60 border border-emerald-500/40 text-emerald-300 text-[10px] font-bold">
                            <CheckCircle2 className="w-3 h-3" />
                            <span>MATCHED</span>
                          </span>
                        ) : r.status === 'isp_leak' ? (
                          <span className="inline-flex items-center space-x-1 px-2 py-0.5 rounded bg-rose-950/60 border border-rose-500/40 text-rose-300 text-[10px] font-bold">
                            <ShieldAlert className="w-3 h-3" />
                            <span>ISP LEAK</span>
                          </span>
                        ) : (
                          <span className="inline-flex items-center space-x-1 px-2 py-0.5 rounded bg-amber-950/60 border border-amber-500/40 text-amber-300 text-[10px] font-bold">
                            <AlertCircle className="w-3 h-3" />
                            <span>UNEXPECTED</span>
                          </span>
                        )}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>

          {(() => {
            const v = auditResult.leakVerdict;
            const bannerStyle =
              v === 'SECURE_DOH_VERIFIED'
                ? 'bg-[#091a13] border-emerald-500/60 text-emerald-300 shadow-[0_0_15px_rgba(16,185,129,0.2)]'
                : v === 'CUSTOM_PLAINTEXT_NO_LEAK'
                  ? 'bg-cyan-950/40 border-cyan-500/50 text-cyan-300'
                  : v === 'LEAK_ISP_DETECTED' || v === 'MIXED_RESOLVER_LEAK'
                    ? 'bg-rose-950/50 border-rose-500/55 text-rose-200'
                    : 'bg-amber-950/40 border-amber-500/45 text-amber-200';
            const heading =
              v === 'SECURE_DOH_VERIFIED'
                ? 'SECURE DoH VERIFIED • OS EGRESS & WIN11 DoH MATCH'
                : v === 'CUSTOM_PLAINTEXT_NO_LEAK'
                  ? 'NO ISP LEAK • PLAINTEXT UDP 53 (DoH DISABLED)'
                  : v === 'MIXED_RESOLVER_LEAK'
                    ? 'MIXED RESOLVER LEAK DETECTED'
                    : v === 'LEAK_ISP_DETECTED'
                      ? 'ISP / UNEXPECTED DNS LEAK DETECTED'
                      : 'OFFLINE OR INCONCLUSIVE PROBE';
            const VerdictIcon =
              v === 'SECURE_DOH_VERIFIED'
                ? ShieldCheck
                : v === 'CUSTOM_PLAINTEXT_NO_LEAK'
                  ? Lock
                  : v === 'OFFLINE_OR_INCONCLUSIVE'
                    ? AlertCircle
                    : ShieldAlert;

            return (
              <div className={`p-3.5 rounded-xl border flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs ${bannerStyle}`}>
                <div className="flex items-start sm:items-center space-x-2.5">
                  <VerdictIcon className="w-5 h-5 shrink-0 mt-0.5 sm:mt-0" />
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono font-extrabold uppercase tracking-wider">
                        {heading}
                      </span>
                      <span className="px-1.5 py-0.5 rounded bg-black/35 border border-white/15 font-mono text-[10px]">
                        {v || 'AUDITED'}
                      </span>
                    </div>
                    <span className="text-slate-300 text-[11px] block mt-0.5">
                      {auditResult.verdict}
                    </span>
                  </div>
                </div>
                <span className="font-mono text-[10px] text-slate-400 whitespace-nowrap shrink-0">
                  AUDITED: {new Date(auditResult.timestamp).toLocaleTimeString()}
                </span>
              </div>
            );
          })()}
        </div>
      ) : (
        <div className="chrono-well p-4 rounded-xl text-center text-xs text-slate-400 font-mono">
          Click Run Zero-Leak Audit to execute an end-to-end cryptographic and leak audit on &ldquo;{selectedAdapter}&rdquo;.
        </div>
      )}
    </div>
  );
}
