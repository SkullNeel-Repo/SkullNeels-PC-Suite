import React from 'react';
import {
  Plus,
  Globe,
  CheckCircle2,
  RefreshCw,
  Edit2,
  Trash2,
  X,
  Zap
} from 'lucide-react';
import { toArray } from '../../hooks/useDnsChanger';
import Icon3D from '../Icon3D';
import SafetyTierBadge from '../SafetyTierBadge';

export default function DnsProfilesSection({
  customProfiles,
  activeIpv4,
  activeIpv6 = [],
  applyIpv6 = true,
  currentDns,
  isSyncingIp,
  isApplying,
  confirmDeleteProfileId,
  setConfirmDeleteProfileId,
  safety,
  onLog,
  onOpenAddModal,
  onOpenEditModal,
  onSyncLinkedIp,
  onDeleteProfile,
  onApplyDns
}) {
  return (
    <div className="space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-white/[0.08] pb-3">
        <div>
          <div className="flex items-center space-x-2">
            <Icon3D name="dns" size={20} active className="shrink-0" />
            <h3 className="text-xs font-extrabold text-white uppercase tracking-wider font-sans">
              Private &amp; Custom DNS Profiles
            </h3>
            <span className="chrono-badge bg-[#ff5500]/15 text-[#ff5500] border border-[#ff5500]/40 font-mono">
              {customProfiles.length} CONFIGURED
            </span>
          </div>
          <p className="text-xs text-slate-400 mt-0.5">
            Encrypted DNS-over-HTTPS (DoH) profiles with custom ad-blocking, threat filtering, and linked IP synchronization.
          </p>
        </div>

        <button
          onClick={onOpenAddModal}
          className="flex items-center space-x-2 px-3.5 py-2 rounded-xl text-xs font-mono font-bold uppercase tracking-wider transition cursor-pointer chrono-btn self-start sm:self-auto whitespace-nowrap"
        >
          <Plus className="w-3.5 h-3.5" />
          <span>ADD PRIVATE PROFILE</span>
        </button>
      </div>

      <SafetyTierBadge
        compact
        safety={safety || {
          tier: 'optional',
          plainSummary: 'Custom NextDNS, Control D, and AdGuard DoH profiles let you apply personalized tracker/ad-block filtering and SSRF-validated Linked IP updates.',
          expectedImpact: 'Applies encrypted DoH filtering rules on the selected adapter.',
          sideEffects: 'Strict DNS blocklists may block specific ad/tracking links or analytics domains.',
          nativeMethod: 'Local encrypted profile store + strict HTTPS DoH & Linked IP URL validation.',
          chips: []
        }}
        onLog={onLog}
      />

      {customProfiles.length === 0 ? (
        <div className="chrono-well p-8 text-center rounded-2xl space-y-3">
          <Globe className="w-8 h-8 text-slate-500 mx-auto" />
          <div className="text-xs text-slate-400 font-mono">
            No private DNS profiles saved yet. Click Add Private Profile to configure NextDNS, Control D, or AdGuard.
          </div>
        </div>
      ) : (
        <div className={customProfiles.length > 1 ? 'grid grid-cols-1 2xl:grid-cols-2 gap-4' : 'space-y-4'}>
          {customProfiles.map((profile) => {
            const profIpv4 = toArray(profile.ipv4);
            const profIpv6 = toArray(profile.ipv6);
            const ipv4Match = profIpv4.length > 0 && profIpv4.every(ip => activeIpv4.includes(ip));
            const ipv6Match = !applyIpv6 || profIpv6.length === 0 || profIpv6.every(ip => activeIpv6.includes(ip));
            const isProfActive = (profIpv4.length > 0 ? (ipv4Match && ipv6Match) : (profIpv6.length > 0 && applyIpv6 && profIpv6.every(ip => activeIpv6.includes(ip)))) ||
                                (profile.id && currentDns?.matchedProfileId === profile.id && ipv6Match);

            const isNext = profile.provider === 'NextDNS' || profile.doh?.includes('nextdns');
            const isCtrl = profile.provider === 'Control D' || profile.doh?.includes('controld');
            const isAdg = profile.provider === 'AdGuard' || profile.doh?.includes('adguard');

            return (
              <div
                key={profile.id}
                className={`chrono-plate rounded-2xl p-5 shadow-2xl space-y-4 border-t transition ${
                  isProfActive ? 'border-t-[#ff5500] border-l-[#ff5500]/50' : 'border-t-white/10'
                }`}
              >
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-white/[0.08] pb-3">
                  <div className="flex items-center space-x-3">
                    <div className={`w-9 h-9 rounded-xl flex items-center justify-center text-white font-extrabold text-xs shadow-md font-mono ${
                      isProfActive ? 'bg-[#ff5500] shadow-[0_0_12px_#ff5500]' : 'bg-[#1b2230]'
                    }`}>
                      {isNext ? 'NEXT' : isCtrl ? 'CTRL' : isAdg ? 'ADG' : 'DNS'}
                    </div>
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <h4 className="font-extrabold text-white text-xs uppercase tracking-wider font-sans">
                          {profile.name}
                        </h4>
                        {profile.profileId && (
                          <span className="font-mono text-[10px] bg-[#07090e] text-[#ff5500] border border-[#ff5500]/40 px-2 py-0.5 rounded font-bold">
                            ID: {profile.profileId}
                          </span>
                        )}
                        <span className="text-[10px] font-mono text-slate-400 bg-black/50 px-2 py-0.5 rounded border border-white/5">
                          {profile.provider || 'Private DNS'}
                        </span>
                        {isProfActive && (
                          <span className="text-[10px] bg-emerald-950/80 text-emerald-300 border border-emerald-500/60 px-2 py-0.5 rounded font-bold flex items-center space-x-1 font-mono">
                            <CheckCircle2 className="w-3 h-3 text-emerald-400" />
                            <span>CURRENTLY ACTIVE</span>
                          </span>
                        )}
                      </div>
                      <p className="text-xs text-slate-400 mt-0.5">
                        {profile.description || 'Personal secure encrypted DNS-over-HTTPS configuration.'}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center space-x-2 shrink-0">
                    {profile.linkIpUrl && (
                      <button
                        onClick={() => onSyncLinkedIp(profile.linkIpUrl)}
                        disabled={isSyncingIp}
                        className="flex items-center space-x-1.5 px-3 py-2 rounded-xl chrono-btn-subtle text-xs font-mono font-bold text-slate-300 transition cursor-pointer"
                        title="Calls dynamic IP endpoint to link your current public IP"
                      >
                        <RefreshCw className={`w-3.5 h-3.5 ${isSyncingIp ? 'animate-spin text-[#ff5500]' : ''}`} />
                        <span>{isSyncingIp ? 'SYNCING...' : 'SYNC LINKED IP'}</span>
                      </button>
                    )}

                    <button
                      onClick={() => onOpenEditModal(profile)}
                      className="flex items-center space-x-1 px-2.5 py-2 rounded-xl chrono-btn-subtle text-xs font-mono font-bold text-slate-300 hover:text-white transition cursor-pointer"
                      title="Edit Profile"
                    >
                      <Edit2 className="w-3.5 h-3.5 text-[#ff5500]" />
                      <span>EDIT</span>
                    </button>

                    {confirmDeleteProfileId === profile.id ? (
                      <div className="flex items-center space-x-1">
                        <button
                          onClick={() => onDeleteProfile(profile.id, profile.name)}
                          className="px-2.5 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 border border-rose-400 text-white text-xs font-mono font-bold transition cursor-pointer"
                        >
                          CONFIRM DELETE
                        </button>
                        <button
                          onClick={() => setConfirmDeleteProfileId(null)}
                          className="p-2 rounded-xl chrono-btn-subtle text-slate-300 hover:text-white transition cursor-pointer"
                          title="Cancel"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    ) : (
                      <button
                        onClick={() => setConfirmDeleteProfileId(profile.id)}
                        className="flex items-center space-x-1 px-2.5 py-2 rounded-xl chrono-btn-subtle text-xs font-mono font-bold text-slate-300 hover:text-rose-400 hover:border-rose-500/40 transition cursor-pointer"
                        title="Delete Profile"
                      >
                        <Trash2 className="w-3.5 h-3.5 text-rose-400" />
                        <span>DELETE</span>
                      </button>
                    )}

                    <button
                      onClick={() => onApplyDns(
                        profile.name,
                        profIpv4,
                        profIpv6,
                        { dohTemplate: profile.doh }
                      )}
                      disabled={isApplying || isProfActive}
                      className={`px-4 py-2 rounded-xl text-xs font-mono font-bold transition flex items-center space-x-1.5 cursor-pointer ${
                        isProfActive
                          ? 'bg-emerald-950/80 border border-emerald-500/60 text-emerald-400 cursor-default'
                          : 'chrono-btn'
                      }`}
                    >
                      <Zap className="w-3.5 h-3.5" />
                      <span>{isProfActive ? 'PROFILE ACTIVE (DOH)' : 'APPLY PROFILE (DOH)'}</span>
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs font-mono">
                  <div className="chrono-well p-3 rounded-xl space-y-1">
                    <span className="text-slate-500 text-[10px] uppercase font-sans font-bold block">IPv4 DNS Resolvers</span>
                    {profIpv4.length > 0 ? (
                      profIpv4.map((ip, i) => (
                        <span key={i} className="text-[#ff5500] font-bold block select-all">{ip}</span>
                      ))
                    ) : (
                      <span className="text-slate-500 italic">None configured</span>
                    )}
                  </div>

                  <div className="chrono-well p-3 rounded-xl space-y-1">
                    <span className="text-slate-500 text-[10px] uppercase font-sans font-bold flex items-center justify-between">
                      <span>IPv6 DNS Resolvers</span>
                      {profIpv6.length > 0 && !applyIpv6 && (
                        <span className="text-amber-400/90 text-[9px] font-mono">SKIPPED</span>
                      )}
                    </span>
                    {profIpv6.length > 0 ? (
                      profIpv6.map((ip, i) => (
                        <span key={i} className={`text-[11px] block select-all break-all font-bold ${
                          applyIpv6 ? 'text-cyan-300' : 'text-slate-500 line-through'
                        }`}>{ip}</span>
                      ))
                    ) : (
                      <span className="text-slate-500 italic">None configured</span>
                    )}
                  </div>

                  <div className="chrono-well p-3 rounded-xl space-y-1">
                    <span className="text-slate-500 text-[10px] uppercase font-sans font-bold block flex items-center justify-between">
                      <span>Windows 11 Native DoH</span>
                      <span className="text-emerald-400 text-[9px]">ENCRYPTED</span>
                    </span>
                    <span className="text-emerald-300 text-[11px] block select-all break-all font-bold">
                      {profile.doh || 'Auto Fallback'}
                    </span>
                    <span className="text-[10px] font-sans text-slate-500 block">
                      Auto-configured into Windows 11 Interface Settings
                    </span>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
