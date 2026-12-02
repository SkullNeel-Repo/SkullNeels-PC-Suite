import React, { useState, useEffect } from 'react';
import ChronoGaugeCard from '../components/ChronoGaugeCard';
import ForgedIcon from '../components/ForgedIcon';
import { useActionModal } from '../context/ActionModalContext';
import { getTabCache, patchTabCache } from '../utils/tabDataCache';
import { 
  ShieldCheck, 
  RotateCcw, 
  Plus, 
  Trash2, 
  CheckCircle2, 
  AlertCircle, 
  Wifi, 
  Globe, 
  Loader2, 
  Edit2, 
  PowerOff,
  Zap,
  Activity,
  ExternalLink,
  RefreshCw,
  X,
  Play,
  Lock,
  ShieldAlert,
  Fingerprint
} from 'lucide-react';

function toArray(val) {
  if (!val) return [];
  if (Array.isArray(val)) return val;
  return [val];
}

export default function DNSChangerTab({ onLog, isAdmin, embedded = false }) {
  const { showToast } = useActionModal();
  const [adapters, setAdapters] = useState(() => getTabCache('dns')?.adapters || []);
  const [selectedAdapter, setSelectedAdapter] = useState(() => getTabCache('dns')?.selectedAdapter || '');
  const [presets, setPresets] = useState(() => getTabCache('dns')?.presets || {});
  const [customProfiles, setCustomProfiles] = useState(() => getTabCache('dns')?.customProfiles || []);
  const [currentDns, setCurrentDns] = useState(() => getTabCache('dns')?.currentDns || { 
    ipv4: [], 
    ipv6: [], 
    isDhcp: true,
    currentPreset: 'dhcp',
    presetName: 'Automatic (DHCP / Router Default)',
    dohActive: false,
    dohTemplate: null
  });
  const [benchmarkServers, setBenchmarkServers] = useState(() => getTabCache('dns')?.benchmarkServers || []);
  const [pingResults, setPingResults] = useState(() => getTabCache('dns')?.pingResults || {});
  const [isBenchmarking, setIsBenchmarking] = useState(false);
  const [isSyncingIp, setIsSyncingIp] = useState(false);
  const [syncMessage, setSyncMessage] = useState(null);
  const [isApplying, setIsApplying] = useState(false);
  const [confirmDeleteProfileId, setConfirmDeleteProfileId] = useState(null);
  const [profileFormError, setProfileFormError] = useState('');

  // DNS Leak & DoH Verification Audit state
  const [isAuditing, setIsAuditing] = useState(false);
  const [auditResult, setAuditResult] = useState(() => getTabCache('dns')?.auditResult || null);

  // Profile modal states
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingProfileId, setEditingProfileId] = useState(null);
  const [profileForm, setProfileForm] = useState({
    name: '',
    profileId: '',
    ipv4Primary: '',
    ipv4Secondary: '',
    ipv6Primary: '',
    ipv6Secondary: '',
    linkIpUrl: '',
    doh: '',
    description: '',
    provider: 'NextDNS'
  });

  const handleOpenAddModal = () => {
    setEditingProfileId(null);
    setProfileFormError('');
    setProfileForm({
      name: 'My NextDNS Profile',
      profileId: '',
      ipv4Primary: '45.90.28.0',
      ipv4Secondary: '45.90.30.0',
      ipv6Primary: '',
      ipv6Secondary: '',
      linkIpUrl: '',
      doh: '',
      description: 'Encrypted DNS-over-HTTPS profile with content & threat filtering.',
      provider: 'NextDNS'
    });
    setIsModalOpen(true);
  };

  const handleOpenEditModal = (profile) => {
    setEditingProfileId(profile.id);
    setProfileFormError('');
    const ipv4 = toArray(profile.ipv4);
    const ipv6 = toArray(profile.ipv6);
    setProfileForm({
      name: profile.name || '',
      profileId: profile.profileId || '',
      ipv4Primary: ipv4[0] || '',
      ipv4Secondary: ipv4[1] || '',
      ipv6Primary: ipv6[0] || '',
      ipv6Secondary: ipv6[1] || '',
      linkIpUrl: profile.linkIpUrl || '',
      doh: profile.doh || '',
      description: profile.description || '',
      provider: profile.provider || (profile.doh?.includes('nextdns') ? 'NextDNS' : profile.doh?.includes('controld') ? 'Control D' : 'Custom')
    });
    setIsModalOpen(true);
  };

  const handleApplyPresetTemplate = (type) => {
    if (type === 'NextDNS') {
      const id = profileForm.profileId || 'myprofile';
      setProfileForm(prev => ({
        ...prev,
        provider: 'NextDNS',
        name: prev.name.includes('Control') || prev.name.includes('AdGuard') ? `NextDNS (${id})` : prev.name || `NextDNS (${id})`,
        ipv4Primary: '45.90.28.0',
        ipv4Secondary: '45.90.30.0',
        ipv6Primary: `2a07:a8c0::${id}`,
        ipv6Secondary: `2a07:a8c1::${id}`,
        doh: `https://dns.nextdns.io/${id}`,
        linkIpUrl: prev.linkIpUrl || ''
      }));
    } else if (type === 'ControlD') {
      const id = profileForm.profileId || 'p0';
      setProfileForm(prev => ({
        ...prev,
        provider: 'Control D',
        name: `Control D (${id})`,
        ipv4Primary: '76.76.2.0',
        ipv4Secondary: '76.76.10.0',
        ipv6Primary: '2606:1a40::',
        ipv6Secondary: '2606:1a40:1::',
        doh: `https://freedns.controld.com/${id}`,
        linkIpUrl: ''
      }));
    } else if (type === 'AdGuard') {
      const id = profileForm.profileId || 'default';
      setProfileForm(prev => ({
        ...prev,
        provider: 'AdGuard',
        name: `AdGuard Private (${id})`,
        ipv4Primary: '94.140.14.14',
        ipv4Secondary: '94.140.15.15',
        ipv6Primary: '2a10:50c0::ad1:ff',
        ipv6Secondary: '2a10:50c0::ad2:ff',
        doh: `https://${id}.doh.adguard-dns.com/dns-query`,
        linkIpUrl: ''
      }));
    } else {
      setProfileForm(prev => ({
        ...prev,
        provider: 'Custom',
        name: prev.name || 'Custom Private DNS'
      }));
    }
  };

  const handleProfileIdChange = (newId) => {
    setProfileForm(prev => {
      const updated = { ...prev, profileId: newId };
      if (prev.provider === 'NextDNS' && newId) {
        updated.ipv6Primary = `2a07:a8c0::${newId}`;
        updated.ipv6Secondary = `2a07:a8c1::${newId}`;
        updated.doh = `https://dns.nextdns.io/${newId}`;
      }
      return updated;
    });
  };

  const handleSaveProfile = async () => {
    const trimmedName = profileForm.name.trim();
    if (!trimmedName) {
      setProfileFormError('Please enter a profile name before saving.');
      return;
    }

    const ipv4 = [profileForm.ipv4Primary.trim(), profileForm.ipv4Secondary.trim()].filter(Boolean);
    const ipv6 = [profileForm.ipv6Primary.trim(), profileForm.ipv6Secondary.trim()].filter(Boolean);
    const dohUrl = profileForm.doh.trim();
    const ipv4Re = /^(?:25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)(?:\.(?:25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)){3}$/;
    const ipv6Re = /^[0-9a-fA-F:]+$/;

    for (const ip of ipv4) {
      if (!ipv4Re.test(ip)) {
        setProfileFormError(`Invalid IPv4 resolver address: "${ip}". Expected dotted-quad e.g. 9.9.9.9`);
        return;
      }
    }
    for (const ip6 of ipv6) {
      if (!ip6.includes(':') || !ipv6Re.test(ip6)) {
        setProfileFormError(`Invalid IPv6 resolver address: "${ip6}".`);
        return;
      }
    }
    if (dohUrl && !/^https:\/\/[^\s/$.?#].[^\s]*$/i.test(dohUrl)) {
      setProfileFormError('Windows 11 Native DoH Template URL must start with https://');
      return;
    }
    if (ipv4.length === 0 && ipv6.length === 0 && !dohUrl) {
      setProfileFormError('Provide at least one IPv4/IPv6 resolver address or a DoH HTTPS template URL.');
      return;
    }
    setProfileFormError('');

    const newProfile = {
      id: editingProfileId || `profile_${Date.now()}`,
      name: trimmedName,
      profileId: profileForm.profileId.trim(),
      description: profileForm.description.trim(),
      provider: profileForm.provider,
      ipv4,
      ipv6,
      doh: dohUrl,
      linkIpUrl: profileForm.linkIpUrl.trim()
    };

    let updatedList;
    if (editingProfileId) {
      updatedList = customProfiles.map(p => (p && p.id === editingProfileId ? newProfile : p));
    } else {
      updatedList = [...customProfiles, newProfile];
    }

    setCustomProfiles(updatedList);
    setIsModalOpen(false);

    try {
      if (window.electronAPI) {
        await window.electronAPI.saveCustomProfiles(updatedList);
        const msg = `Saved profile "${newProfile.name}" (${ipv4.length} IPv4, ${ipv6.length} IPv6${newProfile.doh ? ', native DoH' : ''}). Click APPLY PROFILE to activate it.`;
        showToast?.({ title: editingProfileId ? 'DNS Profile Updated' : 'DNS Profile Saved', message: msg, type: 'success', statusLabel: 'SAVED' });
        onLog({
          title: editingProfileId ? 'DNS Profile Updated' : 'New DNS Profile Added',
          type: 'success',
          message: msg
        });
      }
    } catch (e) {
      showToast?.({ title: 'Profile Save Error', message: e.message, type: 'error', statusLabel: 'FAILED' });
      onLog({ title: 'Profile Save Error', type: 'error', message: e.message });
    }
  };

  const handleDeleteProfile = async (profileId, profileName) => {
    const updatedList = customProfiles.filter(p => p.id !== profileId);
    setCustomProfiles(updatedList);
    setConfirmDeleteProfileId(null);

    try {
      if (window.electronAPI) {
        await window.electronAPI.saveCustomProfiles(updatedList);
        const msg = `Deleted private DNS profile "${profileName}". Active network adapter DNS remains unchanged unless reverted.`;
        showToast?.({ title: `Deleted "${profileName}"`, message: msg, type: 'info', statusLabel: 'DELETED' });
        onLog({ title: 'DNS Profile Deleted', type: 'info', message: msg });
      }
    } catch (e) {
      showToast?.({ title: 'Delete Error', message: e.message, type: 'error', statusLabel: 'FAILED' });
      onLog({ title: 'Delete Error', type: 'error', message: e.message });
    }
  };

  useEffect(() => {
    initDnsData();
  }, []);

  useEffect(() => {
    if (adapters.length > 0 || Object.keys(presets).length > 0 || customProfiles.length > 0 || auditResult) {
      patchTabCache('dns', {
        adapters,
        selectedAdapter,
        presets,
        customProfiles,
        currentDns,
        benchmarkServers,
        pingResults,
        auditResult
      });
    }
  }, [adapters, selectedAdapter, presets, customProfiles, currentDns, benchmarkServers, pingResults, auditResult]);

  const initDnsData = async () => {
    try {
      if (window.electronAPI) {
        const pAdapters = Promise.resolve(window.electronAPI.getAdapters()).then(async (rawAdps) => {
          const adpList = Array.isArray(rawAdps) ? rawAdps.filter(Boolean) : [];
          setAdapters(adpList);
          const activeAdp = selectedAdapter || (adpList.length > 0 ? String(adpList[0]?.Name || '') : '');
          if (activeAdp) {
            setSelectedAdapter(prev => prev || activeAdp);
            const cur = await window.electronAPI.getCurrentDns(activeAdp).catch(() => null);
            if (cur && typeof cur === 'object') setCurrentDns(cur);
          }
        }).catch(() => {});

        const pPresets = Promise.resolve(window.electronAPI.getDnsPresets()).then((loadedPresets) => {
          setPresets(loadedPresets && typeof loadedPresets === 'object' && !Array.isArray(loadedPresets) ? loadedPresets : {});
        }).catch(() => {});

        const pBench = Promise.resolve(window.electronAPI.getBenchmarkDnsList()).then((benchList) => {
          setBenchmarkServers(Array.isArray(benchList) ? benchList.filter(Boolean) : []);
        }).catch(() => {});

        const pProfiles = Promise.resolve(window.electronAPI.loadCustomProfiles()).then((profiles) => {
          setCustomProfiles(Array.isArray(profiles) ? profiles.filter(Boolean) : []);
        }).catch(() => {});

        await Promise.all([pAdapters, pPresets, pBench, pProfiles]);
      }
    } catch (e) {
      console.error(e);
    }
  };

  const handleAdapterChange = async (adpName) => {
    setSelectedAdapter(adpName);
    try {
      if (window.electronAPI) {
        const cur = await window.electronAPI.getCurrentDns(adpName);
        if (cur && typeof cur === 'object') setCurrentDns(cur);
      }
    } catch {}
  };

  // Apply DNS with Windows 11 Native DoH support (inline confirmation, no modal popup)
  const applyDns = async (name, ipv4, ipv6, options = {}) => {
    if (!selectedAdapter) {
      const msg = 'No network adapter selected. Connect Ethernet/Wi-Fi and choose an active adapter first.';
      showToast?.({ title: 'No Active Adapter', message: msg, type: 'error', statusLabel: 'FAILED' });
      onLog({ title: 'DNS Error', type: 'error', message: msg });
      return;
    }

    setIsApplying(true);
    onLog({
      title: `Applying DNS: ${name}`,
      command: `Set-DnsClientServerAddress on "${selectedAdapter}"`,
      type: 'info',
      message: `Configuring IPv4: ${ipv4.join(', ')} | IPv6: ${ipv6.join(', ')}${options.dohTemplate ? ` | Windows 11 DoH: ${options.dohTemplate}` : ''}`
    });

    try {
      const res = await window.electronAPI.setDns(selectedAdapter, ipv4, ipv6, options);
      if (res?.success) {
        const msg = `Applied "${name}" on "${selectedAdapter}".${res.dohConfigured ? ` Native DoH active (${res.dohTemplate}).` : ''} Resolver cache flushed.`;
        showToast?.({ title: `DNS Updated: ${name}`, message: msg, type: 'success', statusLabel: 'APPLIED' });
        onLog({ title: `DNS Updated: ${name}`, type: 'success', message: msg });
        const cur = await window.electronAPI.getCurrentDns(selectedAdapter);
        if (cur && typeof cur === 'object') setCurrentDns(cur);
      } else {
        const errMsg = res?.error || 'Failed to update DNS. Administrator privileges required.';
        showToast?.({ title: 'DNS Update Failed', message: errMsg, type: 'error', requiresAdmin: true, statusLabel: 'ADMIN REQUIRED' });
        onLog({ title: 'DNS Update Failed', type: 'error', message: errMsg });
      }
    } catch (err) {
      showToast?.({ title: 'DNS Update Error', message: err.message, type: 'error', requiresAdmin: true, statusLabel: 'FAILED' });
      onLog({ title: 'DNS Update Error', type: 'error', message: err.message });
    } finally {
      setIsApplying(false);
    }
  };

  // Revert all DNS to DHCP
  const handleRevertToDefault = async () => {
    if (!selectedAdapter) return;
    setIsApplying(true);
    onLog({
      title: 'Reverting DNS to Default',
      command: `Set-DnsClientServerAddress -ResetServerAddresses on "${selectedAdapter}"`,
      type: 'info',
      message: `Resetting DNS to automatic DHCP assignment...`
    });

    try {
      const res = await window.electronAPI.revertToDefaultDns(selectedAdapter);
      if (res?.success) {
        const msg = `Reverted adapter "${selectedAdapter}" back to ISP / Router automatic DHCP DNS & flushed resolver cache.`;
        showToast?.({ title: 'DNS Reverted to DHCP', message: msg, type: 'success', statusLabel: 'REVERTED' });
        onLog({ title: 'DNS Restored to Default', type: 'success', message: msg });
        const cur = await window.electronAPI.getCurrentDns(selectedAdapter);
        if (cur && typeof cur === 'object') setCurrentDns(cur);
      } else {
        const errMsg = res?.error || 'Requires Administrator privileges.';
        showToast?.({ title: 'Revert DNS Failed', message: errMsg, type: 'error', requiresAdmin: true, statusLabel: 'ADMIN REQUIRED' });
        onLog({ title: 'Revert DNS Failed', type: 'error', message: errMsg });
      }
    } catch (err) {
      showToast?.({ title: 'Revert DNS Error', message: err.message, type: 'error', requiresAdmin: true, statusLabel: 'FAILED' });
      onLog({ title: 'Revert DNS Error', type: 'error', message: err.message });
    } finally {
      setIsApplying(false);
    }
  };

  // Run DNS Leak & DoH Verification Audit (results render inline below)
  const handleRunLeakTest = async () => {
    if (!selectedAdapter) return;
    setIsAuditing(true);
    onLog({
      title: 'DNS Leak & DoH Audit Initiated',
      type: 'info',
      message: `Auditing DNS encryption, DoH registry templates, and probing for DNS leak vectors on "${selectedAdapter}"...`
    });

    try {
      const res = await window.electronAPI?.runDnsLeakTest?.(selectedAdapter);
      setAuditResult(res);
      const verdictCode = res?.leakVerdict;
      if (verdictCode === 'SECURE_DOH_VERIFIED') {
        const msg = res.verdict || `Verified encrypted via Windows 11 Native DoH on "${selectedAdapter}".`;
        showToast?.({ title: 'DNS Leak Audit: SECURE DoH', message: msg, type: 'success', statusLabel: 'ENCRYPTED' });
        onLog({ title: 'DNS Leak Audit: SECURE DoH', type: 'success', message: msg });
      } else if (verdictCode === 'CUSTOM_PLAINTEXT_NO_LEAK') {
        const msg = res.verdict || `No ISP leak detected, but DoH is disabled (plaintext UDP 53) on "${selectedAdapter}".`;
        showToast?.({ title: 'DNS Leak Audit: Plaintext (No Leak)', message: msg, type: 'info', statusLabel: 'UDP 53' });
        onLog({ title: 'DNS Leak Audit: Plaintext (No Leak)', type: 'info', message: msg });
      } else if (verdictCode === 'OFFLINE_OR_INCONCLUSIVE') {
        const msg = res.verdict || 'OS resolver probes returned offline or inconclusive results.';
        showToast?.({ title: 'DNS Leak Audit: Inconclusive', message: msg, type: 'warning', statusLabel: 'INCONCLUSIVE' });
        onLog({ title: 'DNS Leak Audit: Inconclusive', type: 'warning', message: msg });
      } else {
        const msg = res?.verdict || `DNS leak detected on "${selectedAdapter}".`;
        showToast?.({
          title: 'DNS Leak Audit: LEAK DETECTED',
          message: msg,
          type: 'warning',
          statusLabel: verdictCode === 'MIXED_RESOLVER_LEAK' ? 'MIXED LEAK' : 'ISP LEAK'
        });
        onLog({ title: 'DNS Leak Audit: Leak Detected', type: 'warning', message: msg });
      }
    } catch (err) {
      showToast?.({ title: 'DNS Leak Audit Error', message: err.message, type: 'error', statusLabel: 'FAILED' });
      onLog({ title: 'DNS Leak Audit Error', type: 'error', message: err.message });
    } finally {
      setIsAuditing(false);
    }
  };

  // Sync NextDNS Linked IP (status renders inline + toast)
  const handleSyncLinkedIp = async (url) => {
    setIsSyncingIp(true);
    setSyncMessage(null);
    onLog({
      title: 'Syncing NextDNS Linked IP',
      type: 'info',
      message: 'Calling NextDNS dynamic IP sync endpoint...'
    });

    try {
      const res = await window.electronAPI.syncNextDnsLinkedIp(url);
      setSyncMessage(res);
      showToast?.({
        title: res?.success ? 'NextDNS Linked IP Updated' : 'NextDNS IP Sync Failed',
        message: res?.message || 'Checked NextDNS sync endpoint.',
        type: res?.success ? 'success' : 'error',
        statusLabel: res?.success ? 'SYNCED' : 'FAILED'
      });
      onLog({ title: 'NextDNS Linked IP Sync', type: res?.success ? 'success' : 'error', message: res?.message || 'Checked NextDNS sync endpoint.' });
    } catch (e) {
      setSyncMessage({ success: false, message: e.message });
      showToast?.({ title: 'NextDNS Sync Error', message: e.message, type: 'error', statusLabel: 'FAILED' });
    } finally {
      setIsSyncingIp(false);
    }
  };

  // Ping a single DNS host
  const handlePingHost = async (host, id) => {
    setPingResults(prev => ({ ...prev, [id]: { status: 'testing' } }));
    try {
      const res = await window.electronAPI.runPing(host, 3);
      const outcome = {
        status: res?.success ? 'success' : 'failed',
        latency: res?.avgLatency,
        loss: res?.packetLoss
      };
      setPingResults(prev => ({ ...prev, [id]: outcome }));
      return outcome;
    } catch (e) {
      const outcome = { status: 'failed' };
      setPingResults(prev => ({ ...prev, [id]: outcome }));
      return outcome;
    }
  };

  // Benchmark all top-ranking DNS servers (live latency updates inline on each provider card)
  const handleBenchmarkAll = async () => {
    if (!benchmarkServers.length) return;
    setIsBenchmarking(true);
    onLog({
      title: 'DNS Latency Benchmark Started',
      type: 'info',
      message: 'Testing roundtrip response times across top-ranking DNS providers...'
    });

    try {
      let fastest = null;
      for (let i = 0; i < benchmarkServers.length; i++) {
        const server = benchmarkServers[i];
        const outcome = await handlePingHost(server.host, server.id);
        if (outcome?.status === 'success' && (fastest === null || outcome.latency < fastest.latency)) {
          fastest = { name: server.name, latency: outcome.latency };
        }
      }
      const msg = fastest
        ? `Benchmark complete. Fastest resolver: ${fastest.name} (${fastest.latency} ms).`
        : 'All DNS provider latency scores updated.';
      showToast?.({ title: 'DNS Benchmark Complete', message: msg, type: 'success', statusLabel: 'DONE' });
      onLog({ title: 'DNS Benchmark Completed', type: 'success', message: msg });
    } finally {
      setIsBenchmarking(false);
    }
  };

  const activeIpv4 = toArray(currentDns?.ipv4);
  const activeIpv6 = toArray(currentDns?.ipv6);

  const matchedCustomProfile = customProfiles.find(p => {
    if (!p || typeof p !== 'object') return false;
    const pIpv4 = toArray(p.ipv4);
    const pIpv6 = toArray(p.ipv6);
    return (pIpv4.length > 0 && pIpv4.some(ip => activeIpv4.includes(ip))) ||
           (pIpv6.length > 0 && pIpv6.some(ip => activeIpv6.includes(ip))) ||
           (p.doh && currentDns?.dohTemplate && p.doh.toLowerCase() === currentDns.dohTemplate.toLowerCase());
  });

  const isNextDnsActive = Boolean(matchedCustomProfile?.doh?.includes('nextdns')) || 
    currentDns?.currentPreset === 'nextdns' || 
    activeIpv4.some(ip => ip.startsWith('45.90.')) ||
    activeIpv6.some(ip => ip.toLowerCase().startsWith('2a07:a8c'));

  const isCloudflareActive = currentDns?.currentPreset === 'cloudflare' || activeIpv4.includes('1.1.1.1');
  const isDefaultActive = Boolean(currentDns?.isDhcp);

  const validPings = Object.entries(pingResults).filter(([_, r]) => r.status === 'success' && r.latency != null);
  const fastestId = validPings.length > 0 
    ? validPings.reduce((min, cur) => cur[1].latency < min[1].latency ? cur : min)[0]
    : null;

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
            <ForgedIcon name="dns" size={34} active />
            <div>
              <div className="flex items-center space-x-2">
                <h2 className="text-base font-extrabold text-white tracking-wider uppercase">
                  DNS Engine & Native DoH Tunnel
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

        {/* Adapter Switcher */}
        <div className="flex items-center space-x-2 chrono-well border border-white/[0.1] px-3 py-1.5 rounded-xl text-xs shrink-0">
          <Wifi className="w-3.5 h-3.5 text-[#ff5500]" />
          <span className="text-slate-500 font-mono text-[11px] font-bold">ADAPTER:</span>
          <select
            value={selectedAdapter}
            onChange={(e) => handleAdapterChange(e.target.value)}
            className="bg-transparent text-slate-200 font-mono font-bold focus:outline-none cursor-pointer"
          >
            {adapters.map(a => (
              <option key={a.Name} value={a.Name} className="bg-[#0c0f16] text-slate-200">
                {a.Name}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* 1. Active Status Plate & Revert to DHCP */}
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

            {/* DoH Status Badge */}
            {(isNextDnsActive || currentDns.dohActive || isCloudflareActive) && (
              <span className="text-[11px] bg-[#141d2c] text-cyan-300 border border-cyan-500/50 px-2 py-0.5 rounded-lg font-mono font-bold flex items-center space-x-1 shadow-[0_0_8px_rgba(6,182,212,0.2)]">
                <Lock className="w-3 h-3 text-cyan-400" />
                <span>ENCRYPTED DOH TUNNEL</span>
              </span>
            )}
          </div>

          {/* Fully Visible Addresses inside Recessed Sunken Tray */}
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

          {/* DoH Template URL indicator */}
          {(isNextDnsActive || currentDns.dohTemplate) && (
            <div className="text-[11px] font-mono text-emerald-400/90 flex items-center space-x-1.5 pt-0.5">
              <Lock className="w-3.5 h-3.5 text-[#ff5500]" />
              <span className="text-slate-400">Windows 11 Native DoH Template:</span>
              <span className="text-white font-bold bg-black/60 px-1.5 py-0.5 rounded border border-white/10 select-all">
                {currentDns.dohTemplate || matchedCustomProfile?.doh || 'https://dns.nextdns.io/<profile-id>'}
              </span>
            </div>
          )}
          </div>
        </div>

        {/* Revert Action */}
        <button
          onClick={handleRevertToDefault}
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

      {/* 2. DNS LEAK & DOH INTEGRITY VERIFICATION AUDIT PANEL */}
      <div className="chrono-plate rounded-2xl p-5 shadow-2xl space-y-4 border-t border-t-cyan-500/40">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-white/[0.08] pb-3">
          <div className="flex items-center space-x-3">
            <div className="w-9 h-9 rounded-xl bg-cyan-500/15 border border-cyan-500/40 flex items-center justify-center text-cyan-400 shadow-[0_0_12px_rgba(6,182,212,0.25)]">
              <Fingerprint className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center space-x-2">
                <h3 className="font-extrabold text-white text-xs uppercase tracking-wider">
                  DNS Leak & DoH Tunnel Audit Engine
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
            onClick={handleRunLeakTest}
            disabled={isAuditing}
            className="flex items-center space-x-2 px-4 py-2 rounded-xl text-xs font-mono font-bold uppercase tracking-wider transition cursor-pointer chrono-btn"
          >
            {isAuditing ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Play className="w-3.5 h-3.5 fill-current" />}
            <span>{isAuditing ? 'PROBING TUNNELS...' : 'RUN ZERO-LEAK AUDIT'}</span>
          </button>
        </div>

        {/* Audit Results Dashboard */}
        {auditResult ? (
          <div className="space-y-3">
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs font-mono">
              {/* Box 1: Public Gateway IP & Client ISP */}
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

              {/* Box 2: Windows 11 DoH & AllowFallbackToUdp */}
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

              {/* Box 3: Expected vs Egress Provider */}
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

              {/* Box 4: OS Stub Probe Sources */}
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

            {/* Observed Egress Resolvers Table */}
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

            {/* Verdict Banner */}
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

      {/* 3. Private & Custom DNS Profiles Manager (Dynamic CRUD) */}
      <div className="space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-white/[0.08] pb-3">
          <div>
            <div className="flex items-center space-x-2">
              <ShieldCheck className="w-4 h-4 text-[#ff5500]" />
              <h3 className="text-xs font-extrabold text-white uppercase tracking-wider font-sans">
                Private & Custom DNS Profiles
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
            onClick={handleOpenAddModal}
            className="flex items-center space-x-2 px-3.5 py-2 rounded-xl text-xs font-mono font-bold uppercase tracking-wider transition cursor-pointer chrono-btn self-start sm:self-auto whitespace-nowrap"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>ADD PRIVATE PROFILE</span>
          </button>
        </div>

        {/* Render Dynamic Custom Profiles */}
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
            const isProfActive = (profIpv4.length > 0 && profIpv4.every(ip => activeIpv4.includes(ip))) || 
                                (profile.id && currentDns?.matchedProfileId === profile.id);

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
                        onClick={() => handleSyncLinkedIp(profile.linkIpUrl)}
                        disabled={isSyncingIp}
                        className="flex items-center space-x-1.5 px-3 py-2 rounded-xl chrono-btn-subtle text-xs font-mono font-bold text-slate-300 transition cursor-pointer"
                        title="Calls dynamic IP endpoint to link your current public IP"
                      >
                        <RefreshCw className={`w-3.5 h-3.5 ${isSyncingIp ? 'animate-spin text-[#ff5500]' : ''}`} />
                        <span>{isSyncingIp ? 'SYNCING...' : 'SYNC LINKED IP'}</span>
                      </button>
                    )}

                    <button
                      onClick={() => handleOpenEditModal(profile)}
                      className="flex items-center space-x-1 px-2.5 py-2 rounded-xl chrono-btn-subtle text-xs font-mono font-bold text-slate-300 hover:text-white transition cursor-pointer"
                      title="Edit Profile"
                    >
                      <Edit2 className="w-3.5 h-3.5 text-[#ff5500]" />
                      <span>EDIT</span>
                    </button>

                    {confirmDeleteProfileId === profile.id ? (
                      <div className="flex items-center space-x-1">
                        <button
                          onClick={() => handleDeleteProfile(profile.id, profile.name)}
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
                      onClick={() => applyDns(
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

                {/* Profile Addresses Grid */}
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
                    <span className="text-slate-500 text-[10px] uppercase font-sans font-bold block">IPv6 DNS Resolvers</span>
                    {profIpv6.length > 0 ? (
                      profIpv6.map((ip, i) => (
                        <span key={i} className="text-cyan-300 text-[11px] block select-all break-all font-bold">{ip}</span>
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

      {/* 4. Top Global Presets */}
      <div className="space-y-3">
        <div className="flex items-center justify-between">
          <h3 className="text-[10px] font-mono font-bold text-slate-500 uppercase tracking-widest">
            GLOBAL REPUTABLE PRESETS
          </h3>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          {Object.values(presets).map((preset) => {
            const isPresetActive = preset.ipv4?.some(ip => activeIpv4.includes(ip));
            return (
              <div 
                key={preset.id} 
                className={`chrono-plate rounded-xl p-3.5 flex flex-col justify-between space-y-3 transition ${
                  isPresetActive ? 'border-t-[#ff5500] shadow-[0_0_15px_rgba(255,85,0,0.2)]' : ''
                }`}
              >
                <div>
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-white text-xs">{preset.name}</span>
                    {isPresetActive && (
                      <span className="text-[9px] bg-[#ff5500]/15 text-[#ff5500] border border-[#ff5500]/40 px-1.5 py-0.2 rounded font-mono font-bold">
                        ACTIVE
                      </span>
                    )}
                  </div>
                  <p className="text-[11px] text-slate-400 leading-tight mt-1">{preset.description}</p>
                  <div className="font-mono text-[10px] text-slate-300 mt-2 bg-black/50 p-1.5 rounded border border-white/5">
                    {(preset.ipv4 || []).join(', ') || 'DoH Only'}
                  </div>
                </div>

                <button
                  onClick={() => applyDns(
                    preset.name, 
                    preset.ipv4, 
                    preset.ipv6 || [],
                    { dohTemplate: preset.doh }
                  )}
                  disabled={isApplying || isPresetActive}
                  className={`w-full py-1.5 rounded-lg text-xs font-mono font-bold transition cursor-pointer ${
                    isPresetActive
                      ? 'bg-[#0f141f] text-slate-500 border border-[#1b2230] cursor-default'
                      : 'chrono-btn-subtle text-slate-200 hover:text-white'
                  }`}
                >
                  {isPresetActive ? 'APPLIED' : 'APPLY PRESET'}
                </button>
              </div>
            );
          })}
        </div>
      </div>

      {/* 5. Live DNS Latency Benchmark */}
      <div className="chrono-plate rounded-2xl p-5 shadow-2xl space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-white/[0.08] pb-3">
          <div>
            <div className="flex items-center space-x-2">
              <Activity className="w-4 h-4 text-[#ff5500]" />
              <h3 className="text-xs font-extrabold text-white uppercase tracking-wider font-sans">
                Live DNS Latency & Speed Benchmark
              </h3>
            </div>
            <p className="text-xs text-slate-400 mt-0.5">
              Probe roundtrip response times across top-ranking DNS providers to pick the fastest resolver.
            </p>
          </div>

          <button
            onClick={handleBenchmarkAll}
            disabled={isBenchmarking}
            className="flex items-center space-x-2 px-4 py-2 rounded-xl text-xs font-mono font-bold uppercase tracking-wider transition cursor-pointer chrono-btn"
          >
            {isBenchmarking ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Play className="w-3.5 h-3.5 fill-current" />}
            <span>{isBenchmarking ? 'PROBING ALL RESOLVERS...' : 'BENCHMARK ALL DNS'}</span>
          </button>
        </div>

        {/* Server Latency Grid */}
        <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-3">
          {benchmarkServers.map((server) => {
            const result = pingResults[server.id];
            const isFastest = fastestId === server.id;
            const isServerActive = server.ipv4?.some(ip => activeIpv4.includes(ip));

            return (
              <div
                key={server.id}
                className={`p-3 rounded-xl border transition-all ${
                  isFastest
                    ? 'chrono-plate border-emerald-500/60 shadow-[0_0_12px_rgba(16,185,129,0.2)]'
                    : isServerActive
                    ? 'chrono-plate border-[#ff5500]/60'
                    : 'chrono-well border-white/[0.08]'
                }`}
              >
                <div className="flex items-start justify-between">
                  <div className="space-y-0.5">
                    <span className="text-xs font-bold text-white block">{server.name}</span>
                    <span className="text-[10px] text-slate-400 font-mono block">{server.host}</span>
                  </div>

                  {isFastest && (
                    <span className="text-[9px] bg-emerald-500/20 text-emerald-400 font-bold px-1.5 py-0.5 rounded font-mono border border-emerald-500/30">
                      FASTEST
                    </span>
                  )}
                  {isServerActive && !isFastest && (
                    <span className="text-[9px] bg-[#ff5500]/20 text-[#ff5500] font-bold px-1.5 py-0.5 rounded font-mono border border-[#ff5500]/30">
                      ACTIVE
                    </span>
                  )}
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
                      onClick={() => handlePingHost(server.host, server.id)}
                      disabled={result?.status === 'testing'}
                      className="p-1 rounded hover:bg-white/10 text-slate-400 hover:text-white transition cursor-pointer"
                      title="Test latency now"
                    >
                      <RefreshCw className={`w-3 h-3 ${result?.status === 'testing' ? 'animate-spin text-[#ff5500]' : ''}`} />
                    </button>

                    <button
                      onClick={() => applyDns(
                        server.name, 
                        server.ipv4 || [server.host], 
                        server.ipv6 || [],
                        { dohTemplate: server.doh }
                      )}
                      disabled={isApplying || isServerActive}
                      className={`px-2 py-0.5 rounded-lg text-[10px] font-mono font-bold transition cursor-pointer ${
                        isServerActive
                          ? 'bg-emerald-950 text-emerald-400 border border-emerald-800 cursor-default'
                          : 'chrono-btn-subtle text-slate-300'
                      }`}
                    >
                      {isServerActive ? 'ACTIVE' : 'APPLY'}
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Add / Edit Private DNS Profile Modal */}
      {isModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-md flex items-center justify-center p-4 animate-in fade-in duration-200">
          <div className="chrono-popover max-w-xl w-full p-6 rounded-2xl space-y-5 border-t-2 border-t-[#ff5500] relative max-h-[90vh] overflow-y-auto">
            {/* Modal Header */}
            <div className="flex items-center justify-between border-b border-white/[0.08] pb-3">
              <div className="flex items-center space-x-2.5">
                <ForgedIcon name="dns" size={28} active />
                <div>
                  <h3 className="text-sm font-extrabold text-white uppercase tracking-wider font-sans">
                    {editingProfileId ? 'Edit Private DNS Profile' : 'Add New Private DNS Profile'}
                  </h3>
                  <p className="text-[11px] text-slate-400">
                    Configure custom DoH endpoints and private IP resolvers.
                  </p>
                </div>
              </div>
              <button
                onClick={() => setIsModalOpen(false)}
                className="p-1 rounded-lg hover:bg-white/10 text-slate-400 hover:text-white transition cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Quick Provider Presets */}
            <div className="space-y-1.5">
              <label className="text-[10px] font-mono font-bold text-slate-500 uppercase tracking-widest block">
                QUICK-FILL PROVIDER TEMPLATE:
              </label>
              <div className="grid grid-cols-4 gap-2">
                {['NextDNS', 'ControlD', 'AdGuard', 'Custom'].map((prov) => (
                  <button
                    key={prov}
                    type="button"
                    onClick={() => handleApplyPresetTemplate(prov)}
                    className={`py-1.5 px-2 rounded-lg text-xs font-mono font-bold transition cursor-pointer ${
                      profileForm.provider === prov || (prov === 'ControlD' && profileForm.provider === 'Control D')
                        ? 'bg-[#ff5500]/20 border border-[#ff5500] text-white shadow-[0_0_10px_rgba(255,85,0,0.3)]'
                        : 'chrono-btn-subtle text-slate-300'
                    }`}
                  >
                    {prov === 'ControlD' ? 'Control D' : prov}
                  </button>
                ))}
              </div>
            </div>

            {/* Input Fields */}
            <div className="space-y-3 font-mono text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="text-slate-400 text-[11px]">Profile Name *</label>
                  <input
                    type="text"
                    value={profileForm.name}
                    onChange={(e) => setProfileForm(prev => ({ ...prev, name: e.target.value }))}
                    placeholder="e.g. My NextDNS Home"
                    className="w-full bg-[#07090e] border border-[#1b2230] rounded-xl px-3 py-2 text-white focus:outline-none focus:border-[#ff5500]"
                  />
                </div>

                <div className="space-y-1">
                  <label className="text-slate-400 text-[11px]">Profile / Account ID</label>
                  <input
                    type="text"
                    value={profileForm.profileId}
                    onChange={(e) => handleProfileIdChange(e.target.value)}
                    placeholder="e.g. abc123 or p0"
                    className="w-full bg-[#07090e] border border-[#1b2230] rounded-xl px-3 py-2 text-[#ff5500] font-bold focus:outline-none focus:border-[#ff5500]"
                  />
                </div>
              </div>

              {/* IPv4 Resolvers */}
              <div className="space-y-1">
                <label className="text-slate-400 text-[11px]">IPv4 DNS Resolvers (Primary / Secondary)</label>
                <div className="grid grid-cols-2 gap-2">
                  <input
                    type="text"
                    value={profileForm.ipv4Primary}
                    onChange={(e) => setProfileForm(prev => ({ ...prev, ipv4Primary: e.target.value }))}
                    placeholder="45.90.28.0"
                    className="bg-[#07090e] border border-[#1b2230] rounded-xl px-3 py-2 text-slate-200 focus:outline-none focus:border-[#ff5500]"
                  />
                  <input
                    type="text"
                    value={profileForm.ipv4Secondary}
                    onChange={(e) => setProfileForm(prev => ({ ...prev, ipv4Secondary: e.target.value }))}
                    placeholder="45.90.30.0"
                    className="bg-[#07090e] border border-[#1b2230] rounded-xl px-3 py-2 text-slate-200 focus:outline-none focus:border-[#ff5500]"
                  />
                </div>
              </div>

              {/* IPv6 Resolvers */}
              <div className="space-y-1">
                <label className="text-slate-400 text-[11px]">IPv6 DNS Resolvers (Primary / Secondary)</label>
                <div className="grid grid-cols-2 gap-2">
                  <input
                    type="text"
                    value={profileForm.ipv6Primary}
                    onChange={(e) => setProfileForm(prev => ({ ...prev, ipv6Primary: e.target.value }))}
                    placeholder="2a07:a8c0::11:f272"
                    className="bg-[#07090e] border border-[#1b2230] rounded-xl px-3 py-2 text-slate-200 focus:outline-none focus:border-[#ff5500] text-[11px]"
                  />
                  <input
                    type="text"
                    value={profileForm.ipv6Secondary}
                    onChange={(e) => setProfileForm(prev => ({ ...prev, ipv6Secondary: e.target.value }))}
                    placeholder="2a07:a8c1::11:f272"
                    className="bg-[#07090e] border border-[#1b2230] rounded-xl px-3 py-2 text-slate-200 focus:outline-none focus:border-[#ff5500] text-[11px]"
                  />
                </div>
              </div>

              {/* Native DoH Template URL */}
              <div className="space-y-1">
                <label className="text-slate-400 text-[11px] flex items-center justify-between">
                  <span>Windows 11 Native DoH Template URL</span>
                  <span className="text-[#ff5500] text-[10px]">Encrypted</span>
                </label>
                <input
                  type="text"
                  value={profileForm.doh}
                  onChange={(e) => setProfileForm(prev => ({ ...prev, doh: e.target.value }))}
                  placeholder="https://dns.nextdns.io/your-profile-id"
                  className="w-full bg-[#07090e] border border-[#1b2230] rounded-xl px-3 py-2 text-emerald-300 focus:outline-none focus:border-[#ff5500]"
                />
              </div>

              {/* Dynamic Linked IP URL */}
              <div className="space-y-1">
                <label className="text-slate-400 text-[11px]">Dynamic Linked IP Sync URL (Optional)</label>
                <input
                  type="text"
                  value={profileForm.linkIpUrl}
                  onChange={(e) => setProfileForm(prev => ({ ...prev, linkIpUrl: e.target.value }))}
                  placeholder="https://link-ip.nextdns.io/your-id/your-secret"
                  className="w-full bg-[#07090e] border border-[#1b2230] rounded-xl px-3 py-2 text-cyan-300 focus:outline-none focus:border-[#ff5500]"
                />
              </div>

              {/* Description */}
              <div className="space-y-1">
                <label className="text-slate-400 text-[11px]">Description / Tags</label>
                <input
                  type="text"
                  value={profileForm.description}
                  onChange={(e) => setProfileForm(prev => ({ ...prev, description: e.target.value }))}
                  placeholder="e.g. NextDNS with strict ad-blocking"
                  className="w-full bg-[#07090e] border border-[#1b2230] rounded-xl px-3 py-2 text-slate-300 focus:outline-none focus:border-[#ff5500]"
                />
              </div>
            </div>

            {/* Validation Notice */}
            {profileFormError && (
              <div className="p-2.5 rounded-xl bg-rose-950/60 border border-rose-500/50 text-rose-200 text-xs font-mono">
                {profileFormError}
              </div>
            )}

            {/* Modal Actions */}
            <div className="flex items-center justify-end space-x-3 pt-3 border-t border-[#1b2230]">
              <button
                type="button"
                onClick={() => {
                  setProfileFormError('');
                  setIsModalOpen(false);
                }}
                className="px-4 py-2 rounded-xl chrono-btn-subtle text-xs font-mono font-bold text-slate-300 transition cursor-pointer"
              >
                CANCEL
              </button>
              <button
                type="button"
                onClick={handleSaveProfile}
                className="px-5 py-2 rounded-xl chrono-btn text-xs font-mono font-bold uppercase tracking-wider transition cursor-pointer"
              >
                SAVE PROFILE
              </button>
            </div>
          </div>
        </div>
      )}

    </div>
  );
}
