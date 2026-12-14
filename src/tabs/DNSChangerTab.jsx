import React from 'react';
import { Wifi } from 'lucide-react';
import Icon3D from '../components/Icon3D';
import ActionStageHost from '../components/ActionStageHost';
import { useDnsChanger } from '../hooks/useDnsChanger';
import { useSafetyAndRig } from '../hooks/useSafetyAndRig';
import DnsStatusBanner from '../components/dns/DnsStatusBanner';
import DnsLeakAuditPanel from '../components/dns/DnsLeakAuditPanel';
import DnsProfilesSection from '../components/dns/DnsProfilesSection';
import DnsPresetsAndBenchmark from '../components/dns/DnsPresetsAndBenchmark';
import DnsProfileModal from '../components/dns/DnsProfileModal';
import NextDnsAutoRefreshBar from '../components/dns/NextDnsAutoRefreshBar';

export default function DNSChangerTab({ onLog, isAdmin, embedded = false }) {
  const dns = useDnsChanger({ onLog, isAdmin });
  const { resolveSafety } = useSafetyAndRig();

  return (
    <div className="w-full max-w-[104rem] mx-auto space-y-5 lg:space-y-6 font-sans">
      {/* Header Bar */}
      <div className={`flex flex-col sm:flex-row sm:items-center justify-between gap-4 ${embedded ? '' : 'border-b border-[#1b2230] pb-4'}`}>
        {embedded ? (
          <p className="text-xs text-slate-400">
            Windows 11 Native DNS-over-HTTPS (DoH), customizable private profiles, and zero-leak verification.
          </p>
        ) : (
          <div>
            <div className="flex items-center space-x-3">
              <Icon3D name="dns" size={34} active />
              <div>
                <div className="flex items-center space-x-2">
                  <h2 className="text-base font-extrabold text-white tracking-wider uppercase">
                    DNS Engine &amp; Native DoH Tunnel
                  </h2>
                  <span className="chrono-badge bg-[#ff5500]/15 text-[#ff5500] border border-[#ff5500]/40">
                    KERNEL DOH
                  </span>
                </div>
                <p className="text-xs text-slate-400 mt-0.5">
                  Windows 11 Native DNS-over-HTTPS (DoH), customizable private profiles, and zero-leak verification.
                </p>
              </div>
            </div>
          </div>
        )}

        <div className="flex items-center space-x-2 chrono-well border border-white/[0.1] px-3 py-1.5 rounded-xl text-xs shrink-0">
          <Wifi className="w-3.5 h-3.5 text-[#ff5500]" />
          <span className="text-slate-500 font-mono text-[11px] font-bold">ADAPTER:</span>
          <select
            value={dns.selectedAdapter}
            onChange={(e) => dns.handleAdapterChange(e.target.value)}
            className="bg-transparent text-slate-200 font-mono font-bold focus:outline-none cursor-pointer"
          >
            {dns.adapters.map(a => (
              <option key={a.Name} value={a.Name} className="bg-[#0c0f16] text-slate-200">
                {a.Name}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Live 3D Armor Vault Lock Stage while applying DNS or auditing DoH leaks + 1.2s settle */}
      <ActionStageHost
        active={dns.isApplying || dns.isAuditing}
        actionType="dns"
        outcomeCode={dns.auditResult?.leakVerdict || ''}
        progressPct={(dns.isApplying || dns.isAuditing) ? 68 : 100}
        metricValue={(dns.isApplying || dns.isAuditing) ? 68 : 100}
        metricUnit="%"
        metricLabel="DoH Armor Lock"
        statusLabel={dns.isAuditing ? 'Probing OS-stub DNS egress...' : (dns.auditResult?.leakVerdict || 'Applying Windows 11 Native DoH profile...')}
        compact
      />

      {/* 1. Active Status Plate & Revert to DHCP */}
      <DnsStatusBanner
        currentDns={dns.currentDns}
        activeIpv4={dns.activeIpv4}
        activeIpv6={dns.activeIpv6}
        matchedCustomProfile={dns.matchedCustomProfile}
        isNextDnsActive={dns.isNextDnsActive}
        isCloudflareActive={dns.isCloudflareActive}
        ipv4IsDhcp={dns.ipv4IsDhcp}
        ipv6IsDhcp={dns.ipv6IsDhcp}
        isDefaultActive={dns.isDefaultActive}
        applyIpv6={dns.applyIpv6}
        onToggleApplyIpv6={dns.setApplyIpv6}
        isApplying={dns.isApplying}
        safety={resolveSafety('dns_doh')}
        onLog={onLog}
        onRevertToDefault={dns.handleRevertToDefault}
      />

      {/* 2. DNS Leak & DoH Integrity Verification Audit Panel */}
      <div data-search-target="security-dns-leak">
        <DnsLeakAuditPanel
          selectedAdapter={dns.selectedAdapter}
          isAuditing={dns.isAuditing}
          auditResult={dns.auditResult}
          safety={resolveSafety('dns_leak_audit')}
          onLog={onLog}
          onRunLeakTest={dns.handleRunLeakTest}
        />
      </div>

      {/* 3. Private & Custom DNS Profiles Manager */}
      <DnsProfilesSection
        customProfiles={dns.customProfiles}
        activeIpv4={dns.activeIpv4}
        activeIpv6={dns.activeIpv6}
        applyIpv6={dns.applyIpv6}
        currentDns={dns.currentDns}
        isSyncingIp={dns.isSyncingIp}
        isApplying={dns.isApplying}
        confirmDeleteProfileId={dns.confirmDeleteProfileId}
        setConfirmDeleteProfileId={dns.setConfirmDeleteProfileId}
        safety={resolveSafety('dns_custom_profiles')}
        onLog={onLog}
        onOpenAddModal={dns.handleOpenAddModal}
        onOpenEditModal={dns.handleOpenEditModal}
        onSyncLinkedIp={dns.handleSyncLinkedIp}
        onDeleteProfile={dns.handleDeleteProfile}
        onApplyDns={dns.applyDns}
      />

      {/* 3.5 NextDNS Linked-IP Scheduled Auto-Refresh */}
      <NextDnsAutoRefreshBar onLog={onLog} />

      {/* 4 & 5. Top Global Presets & Live DNS Latency Benchmark */}
      <DnsPresetsAndBenchmark
        presets={dns.presets}
        benchmarkServers={dns.benchmarkServers}
        pingResults={dns.pingResults}
        currentDns={dns.currentDns}
        activeIpv4={dns.activeIpv4}
        activeIpv6={dns.activeIpv6}
        applyIpv6={dns.applyIpv6}
        fastestId={dns.fastestId}
        isApplying={dns.isApplying}
        isBenchmarking={dns.isBenchmarking}
        safety={resolveSafety('dns_doh')}
        onLog={onLog}
        onApplyDns={dns.applyDns}
        onPingHost={dns.handlePingHost}
        onBenchmarkAll={dns.handleBenchmarkAll}
      />

      {/* Add / Edit Private DNS Profile Modal */}
      <DnsProfileModal
        isOpen={dns.isModalOpen}
        editingProfileId={dns.editingProfileId}
        profileForm={dns.profileForm}
        setProfileForm={dns.setProfileForm}
        profileFormError={dns.profileFormError}
        setProfileFormError={dns.setProfileFormError}
        onClose={() => dns.setIsModalOpen(false)}
        onApplyPresetTemplate={dns.handleApplyPresetTemplate}
        onProfileIdChange={dns.handleProfileIdChange}
        onSaveProfile={dns.handleSaveProfile}
      />
    </div>
  );
}
