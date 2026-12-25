import { useState, useEffect, useRef } from 'react';
import { useActionModal } from '../context/ActionModalContext';
import { getTabCache, patchTabCache } from '../utils/tabDataCache';

export function toArray(val) {
  if (!val) return [];
  if (Array.isArray(val)) return val;
  return [val];
}

const DEFAULT_CURRENT_DNS = {
  ipv4: [],
  ipv6: [],
  isDhcp: true,
  ipv4IsDhcp: true,
  ipv6IsDhcp: true,
  currentPreset: 'dhcp',
  presetName: 'Automatic (DHCP / Router Default)',
  dohActive: false,
  doh4Active: false,
  doh6Active: false,
  dohTemplate: null
};

const APPLY_IPV6_STORAGE_KEY = 'skullneel_dns_apply_ipv6';

function readStoredApplyIpv6() {
  try {
    const raw = window.localStorage?.getItem(APPLY_IPV6_STORAGE_KEY);
    return raw === null ? true : raw !== 'false';
  } catch {
    return true;
  }
}

const INITIAL_PROFILE_FORM = {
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
};

export function useDnsChanger({ onLog }) {
  const { showToast } = useActionModal();
  const [adapters, setAdapters] = useState(() => getTabCache('dns')?.adapters || []);
  const [selectedAdapter, setSelectedAdapter] = useState(() => getTabCache('dns')?.selectedAdapter || '');
  const [presets, setPresets] = useState(() => getTabCache('dns')?.presets || {});
  const [customProfiles, setCustomProfiles] = useState(() => getTabCache('dns')?.customProfiles || []);
  const [currentDns, setCurrentDns] = useState(() => getTabCache('dns')?.currentDns || DEFAULT_CURRENT_DNS);
  const [benchmarkServers, setBenchmarkServers] = useState(() => getTabCache('dns')?.benchmarkServers || []);
  const [pingResults, setPingResults] = useState(() => getTabCache('dns')?.pingResults || {});
  const [isBenchmarking, setIsBenchmarking] = useState(false);
  const [isSyncingIp, setIsSyncingIp] = useState(false);
  const [syncMessage, setSyncMessage] = useState(null);
  const [isApplying, setIsApplying] = useState(false);
  const [applyIpv6, setApplyIpv6] = useState(() => readStoredApplyIpv6());
  const [confirmDeleteProfileId, setConfirmDeleteProfileId] = useState(null);
  const [profileFormError, setProfileFormError] = useState('');

  const [isAuditing, setIsAuditing] = useState(false);
  const [auditResult, setAuditResult] = useState(() => getTabCache('dns')?.auditResult || null);

  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingProfileId, setEditingProfileId] = useState(null);
  const [profileForm, setProfileForm] = useState(INITIAL_PROFILE_FORM);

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
    const ipv6Re = /^(?:(?:[0-9a-fA-F]{1,4}:){7}[0-9a-fA-F]{1,4}|(?:[0-9a-fA-F]{1,4}:){1,7}:|(?:[0-9a-fA-F]{1,4}:){1,6}:[0-9a-fA-F]{1,4}|(?:[0-9a-fA-F]{1,4}:){1,5}(?::[0-9a-fA-F]{1,4}){1,2}|(?:[0-9a-fA-F]{1,4}:){1,4}(?::[0-9a-fA-F]{1,4}){1,3}|(?:[0-9a-fA-F]{1,4}:){1,3}(?::[0-9a-fA-F]{1,4}){1,4}|(?:[0-9a-fA-F]{1,4}:){1,2}(?::[0-9a-fA-F]{1,4}){1,5}|[0-9a-fA-F]{1,4}:(?::[0-9a-fA-F]{1,4}){1,6}|:(?:(?::[0-9a-fA-F]{1,4}){1,7}|:))$/;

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

    const previousList = customProfiles;
    const updatedList = editingProfileId
      ? customProfiles.map(p => (p && p.id === editingProfileId ? newProfile : p))
      : [...customProfiles, newProfile];

    setCustomProfiles(updatedList);
    setIsModalOpen(false);

    try {
      if (window.electronAPI?.saveCustomProfiles) {
        const res = await window.electronAPI.saveCustomProfiles(updatedList);
        if (res && res.success === false) {
          throw new Error(res.error || 'Failed to persist custom DNS profile.');
        }
        const msg = `Saved profile "${newProfile.name}" (${ipv4.length} IPv4, ${ipv6.length} IPv6${newProfile.doh ? ', native DoH' : ''}). Click APPLY PROFILE to activate it.`;
        showToast?.({ title: editingProfileId ? 'DNS Profile Updated' : 'DNS Profile Saved', message: msg, type: 'success', statusLabel: 'SAVED' });
        onLog?.({
          title: editingProfileId ? 'DNS Profile Updated' : 'New DNS Profile Added',
          type: 'success',
          message: msg
        });
      }
    } catch (e) {
      setCustomProfiles(previousList);
      showToast?.({ title: 'Profile Save Error', message: e.message, type: 'error', statusLabel: 'FAILED' });
      onLog?.({ title: 'Profile Save Error', type: 'error', message: e.message });
    }
  };

  const handleDeleteProfile = async (profileId, profileName) => {
    const previousList = customProfiles;
    const updatedList = customProfiles.filter(p => p.id !== profileId);
    setCustomProfiles(updatedList);
    setConfirmDeleteProfileId(null);

    try {
      if (window.electronAPI?.saveCustomProfiles) {
        const res = await window.electronAPI.saveCustomProfiles(updatedList);
        if (res && res.success === false) {
          throw new Error(res.error || 'Failed to persist profile deletion.');
        }
        const msg = `Deleted private DNS profile "${profileName}". Active network adapter DNS remains unchanged unless reverted.`;
        showToast?.({ title: `Deleted "${profileName}"`, message: msg, type: 'info', statusLabel: 'DELETED' });
        onLog?.({ title: 'DNS Profile Deleted', type: 'info', message: msg });
      }
    } catch (e) {
      setCustomProfiles(previousList);
      showToast?.({ title: 'Delete Error', message: e.message, type: 'error', statusLabel: 'FAILED' });
      onLog?.({ title: 'Delete Error', type: 'error', message: e.message });
    }
  };

  const mountedRef = useRef(true);

  const initDnsData = async () => {
    try {
      if (window.electronAPI) {
        const pAdapters = Promise.resolve(window.electronAPI.getAdapters?.()).then(async (rawAdps) => {
          const adpList = Array.isArray(rawAdps) ? rawAdps.filter(Boolean) : [];
          if (!mountedRef.current) return;
          setAdapters(adpList);
          const activeAdp = selectedAdapter || (adpList.length > 0 ? String(adpList[0]?.Name || '') : '');
          if (activeAdp) {
            setSelectedAdapter(prev => prev || activeAdp);
            const cur = await window.electronAPI?.getCurrentDns?.(activeAdp)?.catch?.(() => null);
            if (mountedRef.current && cur && typeof cur === 'object') setCurrentDns(cur);
          }
        }).catch(() => {});

        const pPresets = Promise.resolve(window.electronAPI.getDnsPresets?.()).then((loadedPresets) => {
          if (!mountedRef.current) return;
          setPresets(loadedPresets && typeof loadedPresets === 'object' && !Array.isArray(loadedPresets) ? loadedPresets : {});
        }).catch(() => {});

        const pBench = Promise.resolve(window.electronAPI.getBenchmarkDnsList?.()).then((benchList) => {
          if (!mountedRef.current) return;
          setBenchmarkServers(Array.isArray(benchList) ? benchList.filter(Boolean) : []);
        }).catch(() => {});

        const pProfiles = Promise.resolve(window.electronAPI.loadCustomProfiles?.()).then((profiles) => {
          if (!mountedRef.current) return;
          setCustomProfiles(Array.isArray(profiles) ? profiles.filter(Boolean) : []);
        }).catch(() => {});

        await Promise.all([pAdapters, pPresets, pBench, pProfiles]);
      }
    } catch (e) {
      console.error(e);
    }
  };

  useEffect(() => {
    mountedRef.current = true;
    initDnsData();
    return () => {
      mountedRef.current = false;
    };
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

  const handleAdapterChange = async (adpName) => {
    setSelectedAdapter(adpName);
    try {
      if (window.electronAPI?.getCurrentDns) {
        const cur = await window.electronAPI.getCurrentDns(adpName);
        if (mountedRef.current && cur && typeof cur === 'object') setCurrentDns(cur);
      }
    } catch {}
  };

  const handleToggleApplyIpv6 = (nextValue) => {
    const enabled = Boolean(nextValue);
    setApplyIpv6(enabled);
    try {
      window.localStorage?.setItem(APPLY_IPV6_STORAGE_KEY, String(enabled));
    } catch {}
  };

  const applyDns = async (name, ipv4, ipv6, options = {}) => {
    if (!selectedAdapter) {
      const msg = 'No network adapter selected. Connect Ethernet/Wi-Fi and choose an active adapter first.';
      showToast?.({ title: 'No Active Adapter', message: msg, type: 'error', statusLabel: 'FAILED' });
      onLog({ title: 'DNS Error', type: 'error', message: msg });
      return;
    }

    const effectiveIpv4 = toArray(ipv4);
    const includeIpv6 = options.includeIpv6 !== undefined ? Boolean(options.includeIpv6) : applyIpv6;
    const effectiveIpv6 = includeIpv6 ? toArray(ipv6) : [];

    if (effectiveIpv4.length === 0 && effectiveIpv6.length === 0) {
      const msg = 'IPv6 DNS activation is disabled and this profile has no IPv4 addresses. Enable "Activate IPv6 DNS" or add IPv4 resolvers.';
      showToast?.({ title: 'No DNS Servers Selected', message: msg, type: 'warning', statusLabel: 'SKIPPED' });
      onLog({ title: 'DNS Apply Skipped', type: 'warning', message: msg });
      return;
    }

    setIsApplying(true);
    onLog({
      title: `Applying DNS: ${name}`,
      command: `Set-DnsClientServerAddress on "${selectedAdapter}"`,
      type: 'info',
      message: `Configuring IPv4: ${effectiveIpv4.length ? effectiveIpv4.join(', ') : 'Unchanged'} | IPv6: ${effectiveIpv6.length ? effectiveIpv6.join(', ') : (includeIpv6 ? 'None' : 'Skipped (IPv6 disabled)')}${options.dohTemplate ? ` | Windows 11 DoH: ${options.dohTemplate}` : ''}`
    });

    try {
      const res = await window.electronAPI?.setDns?.(selectedAdapter, effectiveIpv4, effectiveIpv6, options);
      if (res?.success) {
        const msg = `Applied "${name}" on "${selectedAdapter}" (${effectiveIpv4.length ? 'IPv4' : ''}${effectiveIpv4.length && effectiveIpv6.length ? ' + ' : ''}${effectiveIpv6.length ? 'IPv6' : ''}).${res.dohConfigured ? ` Native DoH active (${res.dohTemplate}).` : ''} Resolver cache flushed.`;
        showToast?.({ title: `DNS Updated: ${name}`, message: msg, type: 'success', statusLabel: 'APPLIED' });
        onLog?.({ title: `DNS Updated: ${name}`, type: 'success', message: msg });
        const cur = await window.electronAPI?.getCurrentDns?.(selectedAdapter);
        if (mountedRef.current && cur && typeof cur === 'object') setCurrentDns(cur);
      } else {
        const errMsg = res?.error || 'Failed to update DNS. Administrator privileges required.';
        showToast?.({ title: 'DNS Update Failed', message: errMsg, type: 'error', requiresAdmin: true, statusLabel: 'ADMIN REQUIRED' });
        onLog?.({ title: 'DNS Update Failed', type: 'error', message: errMsg });
      }
    } catch (err) {
      showToast?.({ title: 'DNS Update Error', message: err.message, type: 'error', requiresAdmin: true, statusLabel: 'FAILED' });
      onLog?.({ title: 'DNS Update Error', type: 'error', message: err.message });
    } finally {
      if (mountedRef.current) setIsApplying(false);
    }
  };

  const handleRevertToDefault = async (family = 'all') => {
    if (!selectedAdapter) return;
    const targetFamily = family === 'ipv4' || family === 'ipv6' ? family : 'all';
    const familyLabel = targetFamily === 'ipv4' ? 'IPv4 DNS' : targetFamily === 'ipv6' ? 'IPv6 DNS' : 'DNS (IPv4 & IPv6)';
    setIsApplying(true);
    onLog?.({
      title: `Reverting ${familyLabel} to DHCP`,
      command: targetFamily === 'all'
        ? `Set-DnsClientServerAddress -ResetServerAddresses on "${selectedAdapter}"`
        : `netsh interface ${targetFamily === 'ipv4' ? 'ip' : 'ipv6'} set dns "${selectedAdapter}" dhcp`,
      type: 'info',
      message: `Resetting ${familyLabel} to automatic DHCP assignment...`
    });

    try {
      const res = await window.electronAPI?.revertToDefaultDns?.(selectedAdapter, { family: targetFamily });
      if (res?.success) {
        const msg = `Reverted ${familyLabel} on "${selectedAdapter}" back to automatic DHCP & flushed resolver cache.`;
        showToast?.({ title: `${familyLabel} Reverted to DHCP`, message: msg, type: 'success', statusLabel: 'REVERTED' });
        onLog?.({ title: `${familyLabel} Restored to DHCP`, type: 'success', message: msg });
        const cur = await window.electronAPI?.getCurrentDns?.(selectedAdapter);
        if (mountedRef.current && cur && typeof cur === 'object') setCurrentDns(cur);
      } else {
        const errMsg = res?.error || 'Requires Administrator privileges.';
        showToast?.({ title: 'Revert DNS Failed', message: errMsg, type: 'error', requiresAdmin: true, statusLabel: 'ADMIN REQUIRED' });
        onLog?.({ title: 'Revert DNS Failed', type: 'error', message: errMsg });
      }
    } catch (err) {
      showToast?.({ title: 'Revert DNS Error', message: err.message, type: 'error', requiresAdmin: true, statusLabel: 'FAILED' });
      onLog?.({ title: 'Revert DNS Error', type: 'error', message: err.message });
    } finally {
      if (mountedRef.current) setIsApplying(false);
    }
  };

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

  const handleSyncLinkedIp = async (url) => {
    setIsSyncingIp(true);
    setSyncMessage(null);
    onLog({
      title: 'Syncing NextDNS Linked IP',
      type: 'info',
      message: 'Calling NextDNS dynamic IP sync endpoint...'
    });

    try {
      const res = await window.electronAPI?.syncNextDnsLinkedIp?.(url);
      if (mountedRef.current) setSyncMessage(res);
      showToast?.({
        title: res?.success ? 'NextDNS Linked IP Updated' : 'NextDNS IP Sync Failed',
        message: res?.message || 'Checked NextDNS sync endpoint.',
        type: res?.success ? 'success' : 'error',
        statusLabel: res?.success ? 'SYNCED' : 'FAILED'
      });
      onLog?.({ title: 'NextDNS Linked IP Sync', type: res?.success ? 'success' : 'error', message: res?.message || 'Checked NextDNS sync endpoint.' });
    } catch (e) {
      if (mountedRef.current) setSyncMessage({ success: false, message: e.message });
      showToast?.({ title: 'NextDNS Sync Error', message: e.message, type: 'error', statusLabel: 'FAILED' });
    } finally {
      if (mountedRef.current) setIsSyncingIp(false);
    }
  };

  const handlePingHost = async (host, id) => {
    if (mountedRef.current) setPingResults(prev => ({ ...prev, [id]: { status: 'testing' } }));
    try {
      const res = await window.electronAPI?.runPing?.(host, 3);
      const outcome = {
        status: res?.success ? 'success' : 'failed',
        latency: res?.avgLatency,
        loss: res?.packetLoss
      };
      if (mountedRef.current) setPingResults(prev => ({ ...prev, [id]: outcome }));
      return outcome;
    } catch {
      const outcome = { status: 'failed' };
      if (mountedRef.current) setPingResults(prev => ({ ...prev, [id]: outcome }));
      return outcome;
    }
  };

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
  const ipv4IsDhcp = currentDns?.ipv4IsDhcp !== undefined ? Boolean(currentDns.ipv4IsDhcp) : Boolean(currentDns?.isDhcp);
  const ipv6IsDhcp = currentDns?.ipv6IsDhcp !== undefined ? Boolean(currentDns.ipv6IsDhcp) : (activeIpv6.length === 0 || Boolean(currentDns?.isDhcp));
  const isDefaultActive = ipv4IsDhcp && ipv6IsDhcp;

  const validPings = Object.entries(pingResults).filter(([, r]) => r.status === 'success' && r.latency != null);
  const fastestId = validPings.length > 0
    ? validPings.reduce((min, cur) => cur[1].latency < min[1].latency ? cur : min)[0]
    : null;

  return {
    adapters,
    selectedAdapter,
    presets,
    customProfiles,
    currentDns,
    benchmarkServers,
    pingResults,
    isBenchmarking,
    isSyncingIp,
    syncMessage,
    isApplying,
    applyIpv6,
    setApplyIpv6: handleToggleApplyIpv6,
    confirmDeleteProfileId,
    setConfirmDeleteProfileId,
    profileFormError,
    setProfileFormError,
    isAuditing,
    auditResult,
    isModalOpen,
    setIsModalOpen,
    editingProfileId,
    profileForm,
    setProfileForm,
    activeIpv4,
    activeIpv6,
    matchedCustomProfile,
    isNextDnsActive,
    isCloudflareActive,
    ipv4IsDhcp,
    ipv6IsDhcp,
    isDefaultActive,
    fastestId,
    handleAdapterChange,
    applyDns,
    handleRevertToDefault,
    handleRunLeakTest,
    handleSyncLinkedIp,
    handlePingHost,
    handleBenchmarkAll,
    handleOpenAddModal,
    handleOpenEditModal,
    handleApplyPresetTemplate,
    handleProfileIdChange,
    handleSaveProfile,
    handleDeleteProfile
  };
}
