import React, { useState, useEffect } from 'react';
import { 
  Cpu, 
  HardDrive, 
  ShieldCheck, 
  ShieldAlert, 
  Sparkles, 
  Server, 
  Globe, 
  Gauge, 
  Network,
  Gamepad2,
  Flame,
  Wrench,
  History,
  Loader2,
  CheckCircle2,
  Monitor,
  MemoryStick,
  Laptop,
  CircuitBoard,
  FileDown,
  Copy,
  RefreshCw,
  Box
} from 'lucide-react';
import ChronoGaugeCard from '../components/ChronoGaugeCard';
import Icon3D from '../components/Icon3D';
import ActionStageHost from '../components/ActionStageHost';
import { useActionModal } from '../context/ActionModalContext';
import { useSafetyAndRig } from '../hooks/useSafetyAndRig';
import { getTabCache, patchTabCache } from '../utils/tabDataCache';
import HealthWizardCard from '../components/overview/HealthWizardCard';
import HardwareHealthCards from '../components/overview/HardwareHealthCards';
import DecisionsTriagePanel from '../components/overview/DecisionsTriagePanel';
import SemanticMatchPanel from '../components/overview/SemanticMatchPanel';

export default function SystemOverviewTab({ sysStats, isAdmin, onSelectTab, onRestartAdmin, onLog, onRefreshStats, onOpenStudio3D }) {
  const { showToast } = useActionModal();
  const { rigProfile, refreshRigProfile } = useSafetyAndRig();
  const [gamingStatus, setGamingStatus] = useState(() => getTabCache('overview')?.gamingStatus || { active: false, powerPlan: 'Balanced' });
  const [drives, setDrives] = useState(() => getTabCache('overview')?.drives || []);
  const [debloaterStats, setDebloaterStats] = useState(() => getTabCache('overview')?.debloaterStats || { applied: 0, total: 10, percent: 0 });
  const [adapters, setAdapters] = useState(() => getTabCache('overview')?.adapters || []);

  const [isFlushingRam, setIsFlushingRam] = useState(false);
  const [ramFlashBadge, setRamFlashBadge] = useState(null);
  const [isQuickCleaning, setIsQuickCleaning] = useState(false);
  const [quickCleanBadge, setQuickCleanBadge] = useState(null);
  const [isTogglingGaming, setIsTogglingGaming] = useState(false);
  const [isRevertingDns, setIsRevertingDns] = useState(false);
  const [dnsBadge, setDnsBadge] = useState(null);
  const [isRefreshingRig, setIsRefreshingRig] = useState(false);
  const [includePublicIpInDiag, setIncludePublicIpInDiag] = useState(false);
  const [isExportingDiag, setIsExportingDiag] = useState(false);
  const [quickStage, setQuickStage] = useState({
    actionType: 'ram_trim',
    metricValue: 0,
    metricUnit: '%',
    metricLabel: 'Progress',
    metricDecimals: 0,
    statusLabel: ''
  });

  useEffect(() => {
    loadOverviewTelemetry();
  }, []);

  const loadOverviewTelemetry = async () => {
    try {
      let hasGaming = false;
      let hasDrives = false;
      let hasDebloat = false;
      let hasAdapters = false;

      // Single batched IPC call cuts cold-start PowerShell round-trips
      if (typeof window.electronAPI?.getOverviewSnapshot === 'function') {
        const snap = await window.electronAPI.getOverviewSnapshot().catch(() => null);
        if (snap && typeof snap === 'object') {
          const gm = snap.gamingStatus || snap.gaming;
          if (gm) {
            setGamingStatus(gm);
            patchTabCache('overview', { gamingStatus: gm });
            hasGaming = true;
          }
          if (Array.isArray(snap.drives)) {
            setDrives(snap.drives);
            patchTabCache('overview', { drives: snap.drives });
            hasDrives = true;
          }
          if (snap.debloaterStats) {
            setDebloaterStats(snap.debloaterStats);
            patchTabCache('overview', { debloaterStats: snap.debloaterStats });
            hasDebloat = true;
          }
          if (Array.isArray(snap.adapters)) {
            setAdapters(snap.adapters);
            patchTabCache('overview', { adapters: snap.adapters });
            hasAdapters = true;
          }
        }
      }

      const tasks = [];
      if (!hasGaming) {
        tasks.push(Promise.resolve(window.electronAPI?.getGamingUltraModeStatus?.()).then((gm) => {
          if (gm) {
            setGamingStatus(gm);
            patchTabCache('overview', { gamingStatus: gm });
          }
        }).catch(() => {}));
      }
      if (!hasDrives) {
        tasks.push(Promise.resolve(window.electronAPI?.getDriveSpace?.()).then((drv) => {
          if (Array.isArray(drv)) {
            setDrives(drv);
            patchTabCache('overview', { drives: drv });
          }
        }).catch(() => {}));
      }
      if (!hasDebloat) {
        tasks.push(Promise.resolve(window.electronAPI?.getDebloaterTweaks?.()).then((deb) => {
          if (Array.isArray(deb) && deb.length > 0) {
            const applied = deb.filter(d => d.isApplied).length;
            const stats = {
              applied,
              total: deb.length,
              percent: Math.round((applied / deb.length) * 100)
            };
            setDebloaterStats(stats);
            patchTabCache('overview', { debloaterStats: stats });
          }
        }).catch(() => {}));
      }
      if (!hasAdapters) {
        tasks.push(Promise.resolve(window.electronAPI?.getAdapters?.()).then((adps) => {
          if (Array.isArray(adps)) {
            setAdapters(adps);
            patchTabCache('overview', { adapters: adps });
          }
        }).catch(() => {}));
      }

      if (tasks.length > 0) await Promise.all(tasks);
    } catch (e) {
      console.warn('Overview telemetry load warning:', e);
    }
  };

  const handleTrimRam = async () => {
    if (isFlushingRam) return;
    setIsFlushingRam(true);
    setQuickStage({
      actionType: 'ram_trim',
      metricValue: sysStats?.memUsagePercent ?? 0,
      metricUnit: '%',
      metricLabel: 'Memory Load',
      metricDecimals: 0,
      statusLabel: 'Trimming idle working sets...'
    });
    try {
      const res = await window.electronAPI?.flushRamWorkingSet?.();
      if (res?.success) {
        const freedMb = typeof res.freedBytes === 'number' && res.freedBytes > 0 ? res.freedBytes / (1024 * 1024) : null;
        if (freedMb !== null) {
          setQuickStage({
            actionType: 'ram_trim',
            metricValue: freedMb,
            metricUnit: 'MB',
            metricLabel: 'Reclaimed',
            metricDecimals: 1,
            statusLabel: 'Working set trimmed'
          });
        }
        setRamFlashBadge(res.freedFormatted ? `-${res.freedFormatted}` : 'TRIMMED');
        const msg = `Reclaimed ${res.freedFormatted || 'idle cached memory'}. Available RAM: ${res.newFreeGB || sysStats?.freeMemGB || ''} GB.`;
        showToast?.({ title: 'Kernel RAM Working Set Trim', message: msg, type: 'success', statusLabel: 'COMPLETED' });
        onLog?.({ title: 'Kernel RAM Working Set Flush', type: 'success', message: msg });
        if (onRefreshStats) onRefreshStats();
        setTimeout(() => setRamFlashBadge(null), 3000);
      } else {
        showToast?.({ title: 'RAM Trim Notice', message: res?.error || 'Windows Memory Manager did not release additional working set pages.', type: 'warning' });
      }
    } catch (e) {
      showToast?.({ title: 'RAM Trim Failed', message: e.message, type: 'error', statusLabel: 'FAILED' });
      onLog?.({ title: 'RAM Trim Failed', type: 'error', message: e.message });
    } finally {
      setIsFlushingRam(false);
    }
  };

  const handleQuickCleanCache = async () => {
    if (isQuickCleaning) return;
    setIsQuickCleaning(true);
    setQuickStage({
      actionType: 'clean',
      metricValue: 0,
      metricUnit: 'MB',
      metricLabel: 'Purging Caches',
      metricDecimals: 1,
      statusLabel: 'Magnetic flux sweeping %TEMP% & Recycle Bin...'
    });
    onLog?.({
      title: 'Quick Clean Cache Sweep',
      type: 'info',
      message: 'Purging user %TEMP%, Windows temp caches, and Recycle Bin safely...'
    });

    try {
      const res = await window.electronAPI?.quickCleanCache?.();
      if (res?.success) {
        const freedMb = typeof res.freedBytes === 'number' ? res.freedBytes / (1024 * 1024) : 0;
        setQuickStage({
          actionType: 'clean',
          metricValue: freedMb,
          metricUnit: 'MB',
          metricLabel: 'Reclaimed',
          metricDecimals: 1,
          statusLabel: `Swept ${res.totalFiles || 0} item(s)`
        });
        setQuickCleanBadge(`Freed ${res.freedFormatted || '0 B'}`);
        const count = res.totalFiles || 0;
        const msg = `Swept ${res.freedFormatted || '0 B'} (${count.toLocaleString()} item(s) removed). Active app locks safely skipped.`;
        showToast?.({ title: 'Quick Clean Complete', message: msg, type: 'success', statusLabel: count > 0 ? 'CLEANED' : 'ALREADY CLEAN' });
        onLog?.({ title: 'Quick Clean Completed', type: 'success', message: msg });
        loadOverviewTelemetry();
        if (onRefreshStats) onRefreshStats();
        setTimeout(() => setQuickCleanBadge(null), 3500);
      } else {
        const err = res?.error || 'Could not clean some protected targets.';
        showToast?.({ title: 'Quick Clean Warning', message: err, type: 'error', requiresAdmin: !isAdmin, statusLabel: 'WARNING' });
        onLog?.({ title: 'Quick Clean Warning', type: 'error', message: err });
      }
    } catch (e) {
      showToast?.({ title: 'Quick Clean Error', message: e.message, type: 'error', statusLabel: 'FAILED' });
      onLog?.({ title: 'Quick Clean Error', type: 'error', message: e.message });
    } finally {
      setIsQuickCleaning(false);
    }
  };

  const handleToggleGamingUltra = async () => {
    if (isTogglingGaming) return;
    setIsTogglingGaming(true);
    const target = !gamingStatus.active;
    setQuickStage({
      actionType: 'gaming',
      metricValue: target ? 100 : 0,
      metricUnit: '%',
      metricLabel: 'Core Unpark',
      metricDecimals: 0,
      statusLabel: target ? 'Unparking cores & disabling throttling...' : 'Restoring balanced power plan...'
    });
    onLog?.({
      title: `${target ? 'Engaging' : 'Disengaging'} Gaming Ultra Mode`,
      type: 'info',
      message: target
        ? 'Unparking CPU cores, disabling network throttling, pausing indexing, and switching power scheme...'
        : 'Restoring balanced power profile and background services...'
    });

    try {
      const res = await window.electronAPI?.setGamingUltraMode?.(target);
      if (res?.success) {
        setGamingStatus({ active: target, powerPlan: target ? 'Ultimate Performance' : 'Balanced' });
        const msg = res.message || (target ? 'Ultimate Performance active and network throttling disabled.' : 'Standard balanced power plan restored.');
        showToast?.({ title: `Gaming Ultra Mode ${target ? 'Engaged' : 'Restored'}`, message: msg, type: 'success', statusLabel: target ? 'APPLIED' : 'REVERTED' });
        onLog?.({ title: `Gaming Ultra Mode ${target ? 'ENGAGED' : 'STANDBY'}`, type: 'success', message: msg });
        if (onRefreshStats) onRefreshStats();
      } else {
        const err = res?.error || 'Administrator privileges required to switch kernel power scheme & throttling.';
        showToast?.({ title: 'Gaming Mode Failed', message: err, type: 'error', requiresAdmin: true, statusLabel: 'ADMIN REQUIRED' });
        onLog?.({ title: 'Gaming Mode Failed', type: 'error', message: err });
      }
    } catch (e) {
      showToast?.({ title: 'Gaming Mode Error', message: e.message, type: 'error', requiresAdmin: true, statusLabel: 'FAILED' });
      onLog?.({ title: 'Gaming Mode Error', type: 'error', message: e.message });
    } finally {
      setIsTogglingGaming(false);
    }
  };

  const handleQuickRevertDns = async () => {
    if (isRevertingDns) return;
    const activeAdp = adapters.length > 0 ? adapters[0].Name : 'Ethernet';
    setIsRevertingDns(true);
    setQuickStage({
      actionType: 'dns',
      metricValue: 100,
      metricUnit: '%',
      metricLabel: 'DNS Revert',
      metricDecimals: 0,
      statusLabel: `Restoring DHCP DNS on ${activeAdp}...`
    });
    onLog?.({
      title: 'Reverting DNS to DHCP',
      type: 'info',
      message: `Resetting adapter "${activeAdp}" back to router automatic DHCP DNS...`
    });

    try {
      const res = await window.electronAPI?.revertToDefaultDns?.(activeAdp);
      if (res?.success) {
        setDnsBadge('DHCP RESTORED');
        const msg = `Restored automatic router DHCP DNS on "${activeAdp}" and flushed resolver cache.`;
        showToast?.({ title: 'DNS Reverted to DHCP', message: msg, type: 'success', statusLabel: 'REVERTED' });
        onLog?.({ title: 'DNS Reverted to DHCP', type: 'success', message: msg });
        setTimeout(() => setDnsBadge(null), 3500);
      } else {
        const err = res?.error || 'Administrator privileges required to reset network adapter DNS.';
        showToast?.({ title: 'DNS Reset Failed', message: err, type: 'error', requiresAdmin: true, statusLabel: 'ADMIN REQUIRED' });
        onLog?.({ title: 'DNS Reset Failed', type: 'error', message: err });
      }
    } catch (e) {
      showToast?.({ title: 'DNS Reset Error', message: e.message, type: 'error', requiresAdmin: true, statusLabel: 'FAILED' });
      onLog?.({ title: 'DNS Reset Error', type: 'error', message: e.message });
    } finally {
      setIsRevertingDns(false);
    }
  };

  const handleRefreshRig = async () => {
    if (isRefreshingRig) return;
    setIsRefreshingRig(true);
    try {
      await refreshRigProfile();
    } finally {
      setIsRefreshingRig(false);
    }
  };

  const handleCopyDiagnosticReport = async () => {
    if (isExportingDiag) return;
    setIsExportingDiag(true);
    try {
      const res = await window.electronAPI?.buildDiagnosticReport?.({
        format: 'markdown',
        includePublicIp: includePublicIpInDiag,
        copyToClipboard: true
      });
      if (res?.success) {
        const msg = includePublicIpInDiag
          ? 'Sanitized Markdown diagnostic report (with public IP) copied to clipboard.'
          : 'Privacy-sanitized Markdown diagnostic report copied to clipboard (Wi-Fi keys, NextDNS secrets, usernames, MAC suffixes & public IP redacted).';
        showToast?.({ title: 'Diagnostic Report Copied', message: msg, type: 'success', statusLabel: 'COPIED' });
        onLog?.({ title: 'Sanitized Diagnostic Report Copied', type: 'success', message: msg });
      } else {
        showToast?.({ title: 'Diagnostic Copy Failed', message: res?.error || 'Could not generate report.', type: 'error', statusLabel: 'FAILED' });
      }
    } catch (e) {
      showToast?.({ title: 'Diagnostic Copy Error', message: e.message, type: 'error', statusLabel: 'FAILED' });
    } finally {
      setIsExportingDiag(false);
    }
  };

  const handleSaveDiagnosticReport = async (format = 'markdown') => {
    if (isExportingDiag) return;
    setIsExportingDiag(true);
    try {
      const res = await window.electronAPI?.exportDiagnosticReport?.({
        format,
        includePublicIp: includePublicIpInDiag
      });
      if (res?.canceled) {
        return;
      }
      if (res?.success) {
        const msg = `Exported sanitized ${res.format?.toUpperCase() || format.toUpperCase()} diagnostic report safely.`;
        showToast?.({ title: 'Diagnostic Report Saved', message: msg, type: 'success', statusLabel: 'EXPORTED' });
        onLog?.({ title: 'Diagnostic Report Exported', type: 'success', message: `${msg} (${res.filePath || 'Saved'})` });
      } else {
        showToast?.({ title: 'Diagnostic Export Failed', message: res?.error || 'Save failed.', type: 'error', statusLabel: 'FAILED' });
      }
    } catch (e) {
      showToast?.({ title: 'Diagnostic Export Error', message: e.message, type: 'error', statusLabel: 'FAILED' });
    } finally {
      setIsExportingDiag(false);
    }
  };

  const ramPercent = sysStats?.memUsagePercent ?? 0;
  const primaryDrive = drives.find(d => (d.root || '').toUpperCase().startsWith('C')) || drives[0];
  const diskPercent = primaryDrive?.usedPercent ?? 0;
  const diskRoot = primaryDrive?.root ? primaryDrive.root.replace('\\', '') : 'C:';

  const realGpus = Array.isArray(rigProfile?.gpus)
    ? rigProfile.gpus.filter(g => g?.vendor && g.vendor !== 'Microsoft')
    : [];
  const gpuDisplayList = realGpus.length > 0 ? realGpus : (rigProfile?.gpus || []);
  const primaryGpu = gpuDisplayList.find(g => g.isDiscrete) || gpuDisplayList[0] || null;
  const secondaryGpu = gpuDisplayList.find(g => g !== primaryGpu) || null;
  const storageList = Array.isArray(rigProfile?.storage) ? rigProfile.storage : [];
  const nvmeCount = storageList.filter(d => d.mediaType === 'NVMe').length;
  const ssdCount = storageList.filter(d => d.mediaType === 'SSD').length;
  const hddCount = storageList.filter(d => d.mediaType === 'HDD').length;

  return (
    <div className="w-full max-w-[104rem] mx-auto space-y-5 lg:space-y-6 font-sans">
      
      {/* 1. Primary Trio of Circular Chronograph Telemetry Pods (Exact Concept A Layout) */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-5 pt-1">
        {/* Pod 1: RAM Working Set with Overlapping [ TRIM ] Pill */}
        <ChronoGaugeCard
          label="RAM"
          valueText={`${ramPercent}%`}
          subLabel={ramFlashBadge ? `FREED ${ramFlashBadge}` : (sysStats ? `${sysStats.usedMemGB} / ${sysStats.totalMemGB} GB` : 'Reading RAM...')}
          percent={ramPercent}
          accentColor={ramPercent > 85 ? '#ef4444' : '#ff661a'}
          actionLabel={isFlushingRam ? 'TRIMMING' : ramFlashBadge ? ramFlashBadge : 'TRIM'}
          actionLoading={isFlushingRam}
          onAction={handleTrimRam}
          size="lg"
        />

        {/* Pod 2: Primary System Drive (Disk C:) */}
        <ChronoGaugeCard
          label={`DISK ${diskRoot}`}
          valueText={`${diskPercent}%`}
          subLabel={primaryDrive ? `${primaryDrive.freeFormatted} FREE` : 'Scanning drives...'}
          percent={diskPercent}
          accentColor={diskPercent > 88 ? '#ef4444' : '#ff661a'}
          secondaryPill="DRIVES →"
          onClick={() => onSelectTab('optimizer')}
          size="lg"
        />

        {/* Pod 3: Kernel Debloat Optimization Gauge */}
        <ChronoGaugeCard
          label="DEBLOAT"
          valueText={`${debloaterStats.percent}%`}
          subLabel={`${debloaterStats.applied}/${debloaterStats.total} OPTIMIZED`}
          percent={debloaterStats.percent}
          accentColor="#22f3c4"
          secondaryPill="TWEAKS →"
          onClick={() => onSelectTab('debloaters')}
          size="lg"
        />
      </div>

      {/* Live 4K OLED 3D Action Stage (Only mounted during active quick actions + 1.2s settle) */}
      <ActionStageHost
        active={isFlushingRam || isQuickCleaning || isTogglingGaming || isRevertingDns}
        actionType={quickStage.actionType}
        progressPct={(isFlushingRam || isQuickCleaning || isTogglingGaming || isRevertingDns) ? 68 : 100}
        metricValue={quickStage.metricValue}
        metricUnit={quickStage.metricUnit}
        metricLabel={quickStage.metricLabel}
        metricDecimals={quickStage.metricDecimals}
        statusLabel={quickStage.statusLabel}
        compact
      />

      {/* 2. Raised 3D Frosted Glass Quick Action Pads */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 pt-1">
        {/* Tile 1: QUICK CLEAN */}
        <button
          onClick={handleQuickCleanCache}
          disabled={isQuickCleaning}
          className="glass-action-tile glass-action-ember rounded-2xl p-4 flex flex-col items-center justify-center text-center space-y-2.5 cursor-pointer group overflow-hidden"
        >
          <div className="w-11 h-11 flex items-center justify-center">
            {isQuickCleaning ? (
              <Loader2 className="w-7 h-7 animate-spin text-[#ff7029]" />
            ) : (
              <Icon3D name="general" size={34} active className="group-hover:scale-110 transition-transform" />
            )}
          </div>
          <div>
            <div className="text-xs font-extrabold tracking-[0.12em] text-white uppercase">
              {isQuickCleaning ? 'CLEANING...' : quickCleanBadge ? quickCleanBadge : 'QUICK CLEAN'}
            </div>
            <div className="text-[10px] font-mono text-slate-400 mt-0.5">
              Temp & Cache Sweep
            </div>
          </div>
          <div className="absolute bottom-0 inset-x-4 h-[2px] bg-gradient-to-r from-transparent via-[#ff621a]/80 to-transparent" />
        </button>

        {/* Tile 2: GAMING ULTRA */}
        <button
          onClick={handleToggleGamingUltra}
          disabled={isTogglingGaming}
          className={`glass-action-tile glass-action-ember rounded-2xl p-4 flex flex-col items-center justify-center text-center space-y-2.5 cursor-pointer group overflow-hidden ${
            gamingStatus.active ? 'border-[#ff661a]/60 bg-[#ff5500]/[0.08]' : ''
          }`}
        >
          <div className="w-11 h-11 flex items-center justify-center">
            {isTogglingGaming ? (
              <Loader2 className="w-7 h-7 animate-spin text-[#ff7029]" />
            ) : (
              <Icon3D name="gaming" size={34} active={gamingStatus.active} className="group-hover:scale-110 transition-transform" />
            )}
          </div>
          <div>
            <div className="text-xs font-extrabold tracking-[0.12em] text-white uppercase flex items-center justify-center space-x-1.5">
              <span>GAMING ULTRA</span>
              {gamingStatus.active && (
                <span className="w-1.5 h-1.5 rounded-full bg-[#ff661a] shadow-[0_0_8px_#ff5500]" />
              )}
            </div>
            <div className={`text-[10px] font-mono mt-0.5 ${gamingStatus.active ? 'text-[#ff7a2f] font-bold' : 'text-slate-400'}`}>
              {gamingStatus.active ? 'ENGAGED • 0% PARK' : '1-Click Boost Mode'}
            </div>
          </div>
          <div className={`absolute bottom-0 inset-x-4 h-[2px] bg-gradient-to-r from-transparent ${gamingStatus.active ? 'via-[#ff5500]' : 'via-[#ff621a]/75'} to-transparent`} />
        </button>

        {/* Tile 3: REVERT DNS */}
        <button
          onClick={handleQuickRevertDns}
          disabled={isRevertingDns}
          className="glass-action-tile glass-action-cyan rounded-2xl p-4 flex flex-col items-center justify-center text-center space-y-2.5 cursor-pointer group overflow-hidden"
        >
          <div className="w-11 h-11 flex items-center justify-center">
            {isRevertingDns ? (
              <Loader2 className="w-7 h-7 animate-spin text-cyan-300" />
            ) : (
              <Icon3D name="dns" size={34} className="group-hover:scale-110 transition-transform" />
            )}
          </div>
          <div>
            <div className="text-xs font-extrabold tracking-[0.12em] text-white uppercase">
              {isRevertingDns ? 'RESETTING...' : dnsBadge ? dnsBadge : 'REVERT DNS'}
            </div>
            <div className="text-[10px] font-mono text-slate-400 mt-0.5 truncate w-full">
              {adapters[0]?.Name || 'Adapter'} DHCP Reset
            </div>
          </div>
          <div className="absolute bottom-0 inset-x-4 h-[2px] bg-gradient-to-r from-transparent via-cyan-400/50 to-transparent" />
        </button>

        {/* Tile 4: RESTORE POINT */}
        <button
          onClick={() => onSelectTab('checkpoints')}
          className="glass-action-tile glass-action-mint rounded-2xl p-4 flex flex-col items-center justify-center text-center space-y-2.5 cursor-pointer group overflow-hidden"
        >
          <div className="w-11 h-11 flex items-center justify-center">
            <Icon3D name="checkpoints" size={34} active className="group-hover:scale-110 transition-transform" />
          </div>
          <div>
            <div className="text-xs font-extrabold tracking-[0.12em] text-white uppercase">
              RESTORE POINT
            </div>
            <div className="text-[10px] font-mono text-[#22f3c4]/90 mt-0.5">
              Snapshots & Rollback
            </div>
          </div>
          <div className="absolute bottom-0 inset-x-4 h-[2px] bg-gradient-to-r from-transparent via-[#22f3c4]/80 to-transparent" />
        </button>
      </div>

      {/* 3. Compact Hardware Spec & Access Telemetry Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 font-mono text-xs tabular-nums">
        <div className="chrono-plate rounded-2xl p-3.5 space-y-1">
          <div className="flex items-center justify-between text-[10px] text-slate-400">
            <span className="font-bold tracking-wider">PRIVILEGE</span>
            {isAdmin ? <ShieldCheck className="w-3.5 h-3.5 text-[#22f3c4]" /> : <ShieldAlert className="w-3.5 h-3.5 text-amber-400" />}
          </div>
          <div className="font-bold text-white text-[11px] truncate">
            {isAdmin ? 'ADMINISTRATOR' : 'STANDARD USER'}
          </div>
          {isAdmin ? (
            <div className="text-[10px] text-slate-400 truncate">
              Elevated UAC Session
            </div>
          ) : (
            <button onClick={onRestartAdmin} className="text-[10px] text-[#ff661a] underline font-sans font-bold hover:text-white cursor-pointer">
              Elevate Access
            </button>
          )}
        </div>

        <div className="chrono-plate rounded-2xl p-3.5 space-y-1">
          <div className="flex items-center justify-between text-[10px] text-slate-400">
            <span className="font-bold tracking-wider">PROCESSOR</span>
            <Cpu className="w-3.5 h-3.5 text-cyan-400" />
          </div>
          <div className="font-bold text-white text-[11px] truncate" title={sysStats?.cpuModel}>
            {sysStats?.cpuModel || 'Windows CPU'}
          </div>
          <div className="text-[10px] text-slate-400 truncate">
            {sysStats ? `${sysStats.cpuCores} Logical Threads` : '...'}
          </div>
        </div>

        <div className="chrono-plate rounded-2xl p-3.5 space-y-1">
          <div className="flex items-center justify-between text-[10px] text-slate-400">
            <span className="font-bold tracking-wider">OS KERNEL</span>
            <HardDrive className="w-3.5 h-3.5 text-[#ff661a]" />
          </div>
          <div className="font-bold text-white text-[11px] truncate">
            WINDOWS {sysStats?.arch?.toUpperCase() || 'X64'}
          </div>
          <div className="text-[10px] text-slate-400 truncate" title={`Build ${sysStats?.osRelease || '...'} (${sysStats?.uptimeHours || 0}h uptime)`}>
            Build {sysStats?.osRelease || '...'} · {sysStats?.uptimeHours || 0}h up
          </div>
        </div>

        <div className="chrono-plate chrono-plate-hover rounded-2xl p-3.5 space-y-1 cursor-pointer" onClick={() => onSelectTab('dns')}>
          <div className="flex items-center justify-between text-[10px] text-slate-400">
            <span className="font-bold tracking-wider">ACTIVE ADAPTER</span>
            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />
          </div>
          <div className="font-bold text-white text-[11px] truncate">
            {adapters[0]?.Name || 'Detecting...'}
          </div>
          <div className="text-[10px] text-cyan-300 truncate">
            Configure DoH &amp; DNS →
          </div>
        </div>
      </div>

      {/* 3b. Verified Hardware Rig Profile & Sanitized Diagnostic Export */}
      <div className="chrono-plate rounded-2xl p-4 space-y-3.5">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/[0.08] pb-3">
          <div className="flex items-center space-x-2.5">
            <Icon3D name="diag_export" size={26} active />
            <div>
              <div className="flex items-center gap-2">
                <h3 className="text-xs font-extrabold text-white uppercase tracking-[0.14em] font-mono">
                  Verified Rig Specs
                </h3>
                {rigProfile?.chassis?.formFactor && (
                  <span className="chrono-badge bg-cyan-500/15 text-cyan-300 border border-cyan-500/40">
                    {rigProfile.chassis.formFactor.toUpperCase()}
                    {rigProfile.power?.hasBattery
                      ? ` • ${rigProfile.power.onBattery ? 'BATTERY' : 'AC'}${rigProfile.power.estimatedChargeRemaining !== null ? ` ${rigProfile.power.estimatedChargeRemaining}%` : ''}`
                      : ''}
                  </span>
                )}
              </div>
              <p className="text-[10.5px] text-slate-400 font-sans mt-0.5">
                100% user-mode WMI/CIM hardware inventory &amp; privacy-redacted diagnostics export.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <label className="flex items-center gap-1.5 text-[10.5px] font-mono text-slate-300 px-2 py-1 rounded-lg chrono-well cursor-pointer select-none">
              <input
                type="checkbox"
                checked={includePublicIpInDiag}
                onChange={(e) => setIncludePublicIpInDiag(e.target.checked)}
                className="w-3.5 h-3.5 accent-[#ff5500] rounded cursor-pointer"
              />
              <span>Include Public IP</span>
            </label>

            <button
              type="button"
              onClick={handleRefreshRig}
              disabled={isRefreshingRig}
              title="Re-scan WMI/CIM rig specs"
              className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl chrono-btn-subtle text-[10.5px] font-mono font-bold text-slate-300 hover:text-white transition cursor-pointer disabled:opacity-50"
            >
              <RefreshCw className={`w-3 h-3 ${isRefreshingRig ? 'animate-spin text-[#ff661a]' : ''}`} />
              <span>RESCAN</span>
            </button>

            <button
              type="button"
              onClick={handleCopyDiagnosticReport}
              disabled={isExportingDiag}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl chrono-btn-subtle text-[10.5px] font-mono font-bold text-cyan-300 hover:text-white transition cursor-pointer disabled:opacity-50"
            >
              <Copy className="w-3 h-3" />
              <span>COPY DIAGNOSTIC MD</span>
            </button>

            {onOpenStudio3D && (
              <button
                type="button"
                onClick={onOpenStudio3D}
                aria-label="Open 3D Rig Studio"
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl chrono-btn-subtle text-[10.5px] font-mono font-bold text-[#ff7a33] hover:text-white border border-[#ff661a]/40 transition cursor-pointer"
              >
                <Box className="w-3.5 h-3.5" aria-hidden="true" />
                <span>3D RIG STUDIO</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => handleSaveDiagnosticReport('markdown')}
              disabled={isExportingDiag}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl chrono-btn text-[10.5px] font-mono font-extrabold uppercase tracking-wider transition cursor-pointer disabled:opacity-50"
            >
              <FileDown className="w-3.5 h-3.5" />
              <span>EXPORT REPORT</span>
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3 font-mono text-xs">
          {/* CPU */}
          <div className="chrono-well rounded-xl p-3 space-y-1">
            <div className="flex items-center justify-between text-[10px] text-slate-400">
              <span className="font-bold tracking-wider">CPU</span>
              <Cpu className="w-3.5 h-3.5 text-cyan-400" />
            </div>
            <div className="font-bold text-white text-[11px] truncate" title={rigProfile?.cpu?.name || sysStats?.cpuModel}>
              {rigProfile?.cpu?.name || sysStats?.cpuModel || 'Detecting CPU...'}
            </div>
            <div className="text-[10px] text-slate-400">
              {rigProfile?.cpu
                ? `${rigProfile.cpu.cores} Cores / ${rigProfile.cpu.logicalProcessors} Threads • ${rigProfile.cpu.architecture}`
                : (sysStats ? `${sysStats.cpuCores} Logical Threads` : 'Loading...')}
            </div>
          </div>

          {/* GPU */}
          <div className="chrono-well rounded-xl p-3 space-y-1">
            <div className="flex items-center justify-between text-[10px] text-slate-400">
              <span className="font-bold tracking-wider">GPU</span>
              <Monitor className="w-3.5 h-3.5 text-[#ff661a]" />
            </div>
            <div className="font-bold text-white text-[11px] truncate" title={primaryGpu?.name}>
              {primaryGpu?.name || 'Detecting Display Adapter...'}
            </div>
            <div className="text-[10px] text-slate-400 truncate">
              {primaryGpu
                ? `${primaryGpu.vendor}${primaryGpu.isDiscrete ? ' (Discrete)' : primaryGpu.isIntegrated ? ' (Integrated)' : ''}${primaryGpu.driverVersion ? ` • Drv ${primaryGpu.driverVersion}` : ''}${secondaryGpu ? ` + ${secondaryGpu.name}` : ''}`
                : 'Querying WMI VideoController...'}
            </div>
          </div>

          {/* RAM */}
          <div className="chrono-well rounded-xl p-3 space-y-1">
            <div className="flex items-center justify-between text-[10px] text-slate-400">
              <span className="font-bold tracking-wider">MEMORY (RAM)</span>
              <MemoryStick className="w-3.5 h-3.5 text-emerald-400" />
            </div>
            <div className="font-bold text-white text-[11px]">
              {rigProfile?.ram?.totalGB
                ? `${rigProfile.ram.totalGB} GB ${rigProfile.ram.memoryType && rigProfile.ram.memoryType !== 'Unknown' ? rigProfile.ram.memoryType : ''}`
                : (sysStats?.totalMemGB ? `${sysStats.totalMemGB} GB` : 'Detecting RAM...')}
            </div>
            <div className="text-[10px] text-slate-400">
              {rigProfile?.ram
                ? `${rigProfile.ram.speedMHz ? `${rigProfile.ram.speedMHz} MHz` : 'Clock N/A'} • ${rigProfile.ram.moduleCount || 0} DIMM(s)`
                : 'Reading SMBIOS memory table...'}
            </div>
          </div>

          {/* Storage NVMe/SSD vs HDD */}
          <div className="chrono-well rounded-xl p-3 space-y-1">
            <div className="flex items-center justify-between text-[10px] text-slate-400">
              <span className="font-bold tracking-wider">STORAGE MEDIA</span>
              <HardDrive className="w-3.5 h-3.5 text-[#22f3c4]" />
            </div>
            <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
              {nvmeCount > 0 && (
                <span className="safety-chip rounded-full border font-bold" data-chip-tone="keep">{nvmeCount} NVMe</span>
              )}
              {ssdCount > 0 && (
                <span className="safety-chip rounded-full border font-bold" data-chip-tone="keep">{ssdCount} SSD</span>
              )}
              {hddCount > 0 && (
                <span className="safety-chip rounded-full border font-bold" data-chip-tone="warning">{hddCount} HDD</span>
              )}
              {storageList.length === 0 && (
                <span className="font-bold text-white text-[11px]">Detecting Physical Disks...</span>
              )}
            </div>
            <div className="text-[10px] text-slate-400 truncate" title={storageList.map(d => `${d.friendlyName} (${d.mediaType}, ${d.sizeGB} GB)`).join(' • ')}>
              {storageList.length > 0
                ? storageList.map(d => `${d.friendlyName} (${d.mediaType} ${d.sizeGB}G)`).join(' · ')
                : 'NVMe / SSD / HDD classification'}
            </div>
          </div>

          {/* Motherboard & BIOS */}
          <div className="chrono-well rounded-xl p-3 space-y-1">
            <div className="flex items-center justify-between text-[10px] text-slate-400">
              <span className="font-bold tracking-wider">MOTHERBOARD &amp; BIOS</span>
              <CircuitBoard className="w-3.5 h-3.5 text-purple-400" />
            </div>
            <div className="font-bold text-white text-[11px] truncate" title={`${rigProfile?.motherboard?.vendor || ''} ${rigProfile?.motherboard?.product || ''}`}>
              {rigProfile?.motherboard
                ? `${rigProfile.motherboard.vendor} ${rigProfile.motherboard.product}`
                : 'Detecting BaseBoard...'}
            </div>
            <div className="text-[10px] text-slate-400 truncate">
              {rigProfile?.bios
                ? `BIOS ${rigProfile.bios.version}${rigProfile.bios.releaseDate ? ` (${rigProfile.bios.releaseDate})` : ''}`
                : 'Reading SMBIOS BIOS...'}
            </div>
          </div>

          {/* Form Factor & Power */}
          <div className="chrono-well rounded-xl p-3 space-y-1">
            <div className="flex items-center justify-between text-[10px] text-slate-400">
              <span className="font-bold tracking-wider">CHASSIS &amp; POWER</span>
              <Laptop className="w-3.5 h-3.5 text-amber-400" />
            </div>
            <div className="font-bold text-white text-[11px]">
              {rigProfile?.chassis?.formFactor || 'Detecting Chassis...'}
            </div>
            <div className="text-[10px] text-slate-400">
              {rigProfile
                ? (rigProfile.power?.hasBattery
                    ? `${rigProfile.power.onBattery ? 'On Battery' : 'AC Plugged In'}${rigProfile.power.estimatedChargeRemaining !== null ? ` (${rigProfile.power.estimatedChargeRemaining}%)` : ''}`
                    : 'Desktop AC Power (No Battery)')
                : 'Inspecting enclosure & power...'}
            </div>
          </div>
        </div>
      </div>

      {/* 3.5 Guided Health Wizard & Hardware Health Telemetry */}
      <HealthWizardCard
        onLog={onLog}
        onSelectTab={onSelectTab}
        onRefreshOverview={() => {
          loadOverviewTelemetry();
          if (onRefreshStats) onRefreshStats();
        }}
      />

      <HardwareHealthCards />

      {/* 3.75 Calibrated Triage (gemini-decision-1) & Semantic Search (gemini-embedding-2) */}
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-5 items-start">
        <DecisionsTriagePanel onSelectTab={onSelectTab} onLog={onLog} />
        <SemanticMatchPanel
          onSelectTab={onSelectTab}
          onOpenStudio3D={onOpenStudio3D}
          onLog={onLog}
        />
      </div>

      {/* 4. Suite Modules Glass Matrix */}
      <div className="space-y-2.5">
        <div className="flex items-center justify-between px-1">
          <span className="text-[10px] font-mono font-bold text-slate-400 uppercase tracking-[0.18em]">
            SUITE WORKSTATIONS
          </span>
          <span className="text-[10px] font-mono text-slate-500">CLICK TO LAUNCH MODULE</span>
        </div>
        <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
          {[
            { route: 'cleaner', sub: 'general', icon: 'general', title: 'Quick & Temp Clean', desc: 'Temp, Recycle & Logs' },
            { route: 'cleaner', sub: 'system', icon: 'system', title: 'Windows OS Clean', desc: 'DISM, Updates & Prefetch' },
            { route: 'storage', sub: 'visualizer', icon: 'storage', title: 'Storage Analyzer', desc: 'Sunburst, Large Files & Duplicates' },
            { route: 'optimizer', sub: 'memory', icon: 'optimizer', title: 'PC Optimization', desc: 'RAM, Startup & Services' },
            { route: 'debloaters', sub: null, icon: 'debloaters', title: 'Game & Debloater', desc: '10 Kernel Speed Tweaks' },
            { route: 'apps', sub: 'uninstaller', icon: 'apps', title: 'Apps & Scheduler', desc: 'Uninstaller & Scheduler' },
            { route: 'network', sub: 'sockets', icon: 'network', title: 'Network & Wi-Fi', desc: 'Sockets, Resets & Wi-Fi' },
            { route: 'security', sub: 'dns', icon: 'dns', title: 'DNS & Recovery', desc: 'DoH Shield & Rollback' }
          ].map(mod => (
              <button
                key={mod.title}
                onClick={() => onSelectTab(mod.route, mod.sub)}
                className="chrono-plate chrono-plate-hover p-3.5 rounded-2xl text-left cursor-pointer flex items-center space-x-3 group"
              >
                <Icon3D name={mod.icon} size={30} className="group-hover:scale-110 transition-transform shrink-0" />
                <div className="min-w-0 flex-1 space-y-0.5">
                  <div className="font-bold text-xs text-white group-hover:text-[#ff7029] transition truncate">
                    {mod.title}
                  </div>
                  <p className="text-[10px] text-slate-400 leading-snug font-sans truncate">
                    {mod.desc}
                  </p>
                </div>
              </button>
          ))}
        </div>
      </div>

    </div>
  );
}
