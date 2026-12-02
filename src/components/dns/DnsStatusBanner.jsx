import React from 'react';
import { CheckCircle2, Globe, Zap, Lock, PowerOff } from 'lucide-react';
import ChronoGaugeCard from '../ChronoGaugeCard';
import SafetyTierBadge from '../SafetyTierBadge';

export default function DnsStatusBanner({
  currentDns,
  activeIpv4,
  activeIpv6,
  matchedCustomProfile,
  isNextDnsActive,
  isCloudflareActive,
  isDefaultActive,
  isApplying,
  safety,
  onLog,
  onRevertToDefault
}) {
  return (
    <div className={`chrono-plate rounded-2xl p-5 shadow-2xl flex flex-col md:flex-row items-start md:items-center justify-between gap-5 transition-all relative overflow-hidden ${
      (matchedCustomProfile || isNextDnsActive) ? 'border-t-[#ff5500] border-l-[#ff5500]/50' : ''
    }`}>
      <div className="flex items-center gap-4 flex-1 min-w-0">
        <ChronoGaugeCard
          size="sm"
          percent={(matchedCustomProfile || isNextDnsActive || isCloudflareActive || currentDns.dohActive) ? 100 : isDefaultActive ? 45 : 80}
          valueText={(matchedCustomProfile || isNextDnsActive || isCloudflareActive || currentDns.dohActive) ? 'DoH' : isDefaultActive ? 'DHCP' : 'DNS'}
          label={isDefaultActive ? 'AUTO' : 'SHIELD'}
          accentColor={(matchedCustomProfile || isNextDnsActive || isCloudflareActive || currentDns.dohActive) ? '#22f3c4' : '#ff661a'}
        />
        <div className="space-y-2.5 flex-1 min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-[10px] font-mono font-bold text-slate-500 uppercase tracking-widest">
              ACTIVE RESOLVER:
            </span>
            {matchedCustomProfile ? (
              <span className="text-xs bg-[#091a13] text-emerald-300 border border-emerald-500/60 px-2.5 py-0.5 rounded-lg font-bold flex items-center space-x-1.5 shadow-[0_0_10px_rgba(16,185,129,0.2)] font-mono">
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />
                <span>{String(matchedCustomProfile.name || 'Custom').toUpperCase()} (ACTIVE)</span>
              </span>
            ) : isNextDnsActive ? (
              <span className="text-xs bg-[#091a13] text-emerald-300 border border-emerald-500/60 px-2.5 py-0.5 rounded-lg font-bold flex items-center space-x-1.5 shadow-[0_0_10px_rgba(16,185,129,0.2)] font-mono">
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />
                <span>NEXTDNS ACTIVE</span>
              </span>
            ) : isCloudflareActive ? (
              <span className="text-xs bg-blue-950/80 text-blue-300 border border-blue-500/60 px-2.5 py-0.5 rounded-lg font-bold flex items-center space-x-1.5 font-mono">
                <CheckCircle2 className="w-3.5 h-3.5 text-blue-400" />
                <span>CLOUDFLARE 1.1.1.1 (ACTIVE)</span>
              </span>
            ) : isDefaultActive ? (
              <span className="text-xs bg-slate-900 text-slate-300 border border-slate-700 px-2.5 py-0.5 rounded-lg font-semibold flex items-center space-x-1.5 font-mono">
                <Globe className="w-3.5 h-3.5 text-slate-400" />
                <span>DEFAULT DHCP (ROUTER: {currentDns.defaultGateway || activeIpv4[0] || '192.168.1.1'})</span>
              </span>
            ) : (
              <span className="text-xs bg-purple-950/80 text-purple-300 border border-purple-700 px-2.5 py-0.5 rounded-lg font-bold flex items-center space-x-1.5 font-mono">
                <Zap className="w-3.5 h-3.5 text-purple-400" />
                <span>{currentDns.presetName || 'CUSTOM OVERRIDE'}</span>
              </span>
            )}

            {(isNextDnsActive || currentDns.dohActive || isCloudflareActive) && (
              <span className="text-[11px] bg-[#141d2c] text-cyan-300 border border-cyan-500/50 px-2 py-0.5 rounded-lg font-mono font-bold flex items-center space-x-1 shadow-[0_0_8px_rgba(6,182,212,0.2)]">
                <Lock className="w-3 h-3 text-cyan-400" />
                <span>ENCRYPTED DOH TUNNEL</span>
              </span>
            )}
          </div>

          <div className="chrono-well p-3 rounded-xl flex flex-wrap gap-x-6 gap-y-2 text-xs font-mono">
            <div className="flex items-center space-x-2">
              <span className="text-slate-500 text-[10px] uppercase font-sans font-bold">IPv4:</span>
              <div className="flex flex-wrap gap-1.5">
                {activeIpv4.length > 0 ? (
                  activeIpv4.map((ip, i) => (
                    <span key={i} className="bg-black/80 px-2 py-0.5 rounded-md text-emerald-300 border border-emerald-500/30 font-bold">
                      {ip}
                    </span>
                  ))
                ) : (
                  <span className="text-slate-500 italic">DHCP Assigned</span>
                )}
              </div>
            </div>

            {activeIpv6.length > 0 && (
              <div className="flex items-center space-x-2">
                <span className="text-slate-500 text-[10px] uppercase font-sans font-bold">IPv6:</span>
                <div className="flex flex-wrap gap-1.5">
                  {activeIpv6.map((ip, i) => (
                    <span key={i} className="bg-black/80 px-2 py-0.5 rounded-md text-cyan-300 border border-cyan-500/30 font-bold break-all">
                      {ip}
                    </span>
                  ))}
                </div>
              </div>
            )}
          </div>

          {(isNextDnsActive || currentDns.dohTemplate) && (
            <div className="text-[11px] font-mono text-emerald-400/90 flex items-center space-x-1.5 pt-0.5">
              <Lock className="w-3.5 h-3.5 text-[#ff5500]" />
              <span className="text-slate-400">Windows 11 Native DoH Template:</span>
              <span className="text-white font-bold bg-black/60 px-1.5 py-0.5 rounded border border-white/10 select-all">
                {currentDns.dohTemplate || matchedCustomProfile?.doh || 'https://dns.nextdns.io/<profile-id>'}
              </span>
            </div>
          )}

          <SafetyTierBadge
            compact
            safety={safety || {
              tier: 'safe_recommended',
              plainSummary: 'Applies Windows 11 Native DNS-over-HTTPS (DoH) on the selected adapter and saves your original DHCP/DNS baseline in Suite Config Ledger.',
              expectedImpact: 'Encrypts DNS queries against ISP monitoring; click REVERT TO DHCP anytime for captive portals.',
              sideEffects: 'Hotel/airport captive portals may require temporarily reverting to DHCP.',
              nativeMethod: 'Set-DnsClientServerAddress + Add-DnsClientDohServerAddress + Config Ledger.',
              chips: []
            }}
            onLog={onLog}
          />
        </div>
      </div>

      <button
        onClick={onRevertToDefault}
        disabled={isApplying || isDefaultActive}
        className={`flex items-center space-x-2 px-4 py-2.5 rounded-xl text-xs font-mono font-bold tracking-wider uppercase transition cursor-pointer shrink-0 ${
          isDefaultActive
            ? 'bg-[#0f141f] border border-[#1b2230] text-slate-600 cursor-not-allowed'
            : 'chrono-btn-subtle text-rose-400 hover:text-white hover:border-rose-500/60 active:scale-95'
        }`}
      >
        <PowerOff className="w-3.5 h-3.5" />
        <span>REVERT TO DHCP</span>
      </button>
    </div>
  );
}
