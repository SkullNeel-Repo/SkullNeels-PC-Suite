import React, { useState, useEffect, lazy, Suspense } from 'react';
import {
  Loader2,
  FileDown,
  Copy,
  RefreshCw,
  ArrowUpRight
} from 'lucide-react';
import ChronoGaugeCard from '../components/ChronoGaugeCard';
import Icon3D from '../components/Icon3D';
import SubTabBar from '../components/SubTabBar';
import ActionStageHost from '../components/ActionStageHost';
import { useActionModal } from '../context/ActionModalContext';
import { useSafetyAndRig } from '../hooks/useSafetyAndRig';
import { getTabCache, patchTabCache } from '../utils/tabDataCache';
import HealthWizardCard from '../components/overview/HealthWizardCard';
import FirstRunWizardModal from '../components/FirstRunWizardModal';

const HardwareHealthCards = lazy(() => import('../components/overview/HardwareHealthCards'));
const DecisionsTriagePanel = lazy(() => import('../components/overview/DecisionsTriagePanel'));
const SemanticMatchPanel = lazy(() => import('../components/overview/SemanticMatchPanel'));
const PowerWakeInspectorPanel = lazy(() => import('../components/checkpoints/PowerWakeInspectorPanel'));
const UpdateDriverAdvisorPanel = lazy(() => import('../components/checkpoints/UpdateDriverAdvisorPanel'));
const CrashDoctorPanel = lazy(() => import('../components/checkpoints/CrashDoctorPanel'));
const MaintenanceAlertsBar = lazy(() => import('../components/overview/MaintenanceAlertsBar'));
const BottleneckAuditPanel = lazy(() => import('../components/overview/BottleneckAuditPanel'));
const SystemHealthConfidenceCard = lazy(() => import('../components/overview/SystemHealthConfidenceCard'));
const LiveCulpritPanel = lazy(() => import('../components/overview/LiveCulpritPanel'));

function OverviewPanelFallback() {
  return (
    <div className="h-36 rounded-2xl chrono-plate opacity-60 animate-pulse" aria-busy="true" />
  );
}

const OVERVIEW_SUBTABS = [
  { id: 'cockpit', label: 'Cockpit & Health', icon: 'overview' },
  { id: 'hardware', label: 'Hardware, Power & Drivers', icon: 'cpu_chip' },
  { id: 'triage', label: 'Diagnostics & Triage', icon: 'triage_scorer' }
];

const VALID_OVERVIEW_SUBTABS = new Set(['cockpit', 'hardware', 'triage']);

export default function SystemOverviewTab({
  sysStats,
  isAdmin,
  onSelectTab,
  onRestartAdmin,
  onLog,
  onRefreshStats,
  onOpenFirstRunWizard,
  initialSubTab = 'cockpit',
  subTabKey = 0
}) {
  const { showToast } = useActionModal();
  const { rigProfile, refreshRigProfile } = useSafetyAndRig();
  const [isLocalWizardOpen, setIsLocalWizardOpen] = useState(false);
  const [subTab, setSubTab] = useState(
    VALID_OVERVIEW_SUBTABS.has(initialSubTab) ? initialSubTab : 'cockpit'
  );

  useEffect(() => {
    if (VALID_OVERVIEW_SUBTABS.has(initialSubTab)) {
      setSubTab(initialSubTab);
    }
  }, [initialSubTab, subTabKey]);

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
      statusLabel: 'Sweeping %TEMP% & Recycle Bin safely...'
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
    <div className="w-full max-w-[104rem] mx-auto space-y-6 font-sans">
      {/* Structured Overview Navigation Bar — Eliminates vertical dumping */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <SubTabBar
          tabs={OVERVIEW_SUBTABS}
          activeId={subTab}
          onChange={setSubTab}
          ariaLabel="System overview sections"
        />
        <button
          type="button"
          data-testid="open-rig-check-wizard"
          onClick={() => (onOpenFirstRunWizard ? onOpenFirstRunWizard() : setIsLocalWizardOpen(true))}
          className="px-3 py-1.5 rounded-xl chrono-btn-subtle text-[11px] font-mono font-bold text-slate-200 hover:text-white transition cursor-pointer shrink-0 self-start sm:self-auto"
        >
          Rig Check Wizard
        </button>
      </div>

      {/* SUB-TAB 1: EXECUTIVE COCKPIT & HEALTH */}
      {subTab === 'cockpit' && (
        <div className="space-y-6">
          <Suspense fallback={null}>
            <MaintenanceAlertsBar onSelectTab={onSelectTab} />
          </Suspense>
          {/* Primary Trio of Circular Chronograph Telemetry Pods */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-5 lg:gap-6 pt-1">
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

            <ChronoGaugeCard
              label={`DISK ${diskRoot}`}
              valueText={`${diskPercent}%`}
              subLabel={primaryDrive ? `${primaryDrive.freeFormatted} FREE` : 'Scanning drives...'}
              percent={diskPercent}
              accentColor={diskPercent > 88 ? '#ef4444' : '#ff661a'}
              secondaryPill="STORAGE →"
              onClick={() => onSelectTab('storage', 'visualizer')}
              size="lg"
            />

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

          {/* Live 3D Action Stage (Mounted only during active quick actions + settle) */}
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

          {/* 4 Studio Quick Action Pads */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 lg:gap-5">
            <button
              type="button"
              onClick={handleQuickCleanCache}
              disabled={isQuickCleaning}
              className="glass-action-tile glass-action-ember rounded-2xl p-4 sm:p-5 flex flex-col items-center justify-center text-center space-y-3 cursor-pointer group overflow-hidden"
            >
              <div className="w-11 h-11 flex items-center justify-center">
                {isQuickCleaning ? (
                  <Loader2 className="w-7 h-7 animate-spin text-[#ff7029]" />
                ) : (
                  <Icon3D name="general" size={34} active className="group-hover:scale-110 transition-transform" />
                )}
              </div>
              <div className="space-y-0.5">
                <div className="text-[13px] font-extrabold tracking-[0.11em] text-white uppercase leading-snug">
                  {isQuickCleaning ? 'CLEANING...' : quickCleanBadge ? quickCleanBadge : 'QUICK CLEAN'}
                </div>
                <div className="text-[11px] font-mono text-slate-300/90 leading-snug">
                  Temp &amp; Cache Sweep
                </div>
              </div>
              <div className="absolute bottom-0 inset-x-4 h-[2px] bg-gradient-to-r from-transparent via-[#ff621a]/80 to-transparent" />
            </button>

            <button
              type="button"
              onClick={handleToggleGamingUltra}
              disabled={isTogglingGaming}
              className={`glass-action-tile glass-action-ember rounded-2xl p-4 sm:p-5 flex flex-col items-center justify-center text-center space-y-3 cursor-pointer group overflow-hidden ${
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
              <div className="space-y-0.5">
                <div className="text-[13px] font-extrabold tracking-[0.11em] text-white uppercase leading-snug flex items-center justify-center space-x-1.5">
                  <span>GAMING ULTRA</span>
                  {gamingStatus.active && (
                    <span className="w-1.5 h-1.5 rounded-full bg-[#ff661a] shadow-[0_0_8px_#ff5500]" />
                  )}
                </div>
                <div className={`text-[11px] font-mono leading-snug ${gamingStatus.active ? 'text-[#ff7a2f] font-bold' : 'text-slate-300/90'}`}>
                  {gamingStatus.active ? 'ENGAGED • 0% PARK' : '1-Click Boost Mode'}
                </div>
              </div>
              <div className={`absolute bottom-0 inset-x-4 h-[2px] bg-gradient-to-r from-transparent ${gamingStatus.active ? 'via-[#ff5500]' : 'via-[#ff621a]/75'} to-transparent`} />
            </button>

            <button
              type="button"
              onClick={handleQuickRevertDns}
              disabled={isRevertingDns}
              className="glass-action-tile glass-action-cyan rounded-2xl p-4 sm:p-5 flex flex-col items-center justify-center text-center space-y-3 cursor-pointer group overflow-hidden"
            >
              <div className="w-11 h-11 flex items-center justify-center">
                {isRevertingDns ? (
                  <Loader2 className="w-7 h-7 animate-spin text-cyan-300" />
                ) : (
                  <Icon3D name="dns" size={34} className="group-hover:scale-110 transition-transform" />
                )}
              </div>
              <div className="space-y-0.5 w-full min-w-0">
                <div className="text-[13px] font-extrabold tracking-[0.11em] text-white uppercase leading-snug">
                  {isRevertingDns ? 'RESETTING...' : dnsBadge ? dnsBadge : 'REVERT DNS'}
                </div>
                <div className="text-[11px] font-mono text-slate-300/90 leading-snug truncate w-full">
                  {adapters[0]?.Name || 'Adapter'} DHCP Reset
                </div>
              </div>
              <div className="absolute bottom-0 inset-x-4 h-[2px] bg-gradient-to-r from-transparent via-cyan-400/50 to-transparent" />
            </button>

            <button
              type="button"
              onClick={() => onSelectTab('checkpoints')}
              className="glass-action-tile glass-action-mint rounded-2xl p-4 sm:p-5 flex flex-col items-center justify-center text-center space-y-3 cursor-pointer group overflow-hidden"
            >
              <div className="w-11 h-11 flex items-center justify-center">
                <Icon3D name="checkpoints" size={34} active className="group-hover:scale-110 transition-transform" />
              </div>
              <div className="space-y-0.5">
                <div className="text-[13px] font-extrabold tracking-[0.11em] text-white uppercase leading-snug">
                  RESTORE POINT
                </div>
                <div className="text-[11px] font-mono text-[#22f3c4]/95 leading-snug">
                  Snapshots &amp; Rollback
                </div>
              </div>
              <div className="absolute bottom-0 inset-x-4 h-[2px] bg-gradient-to-r from-transparent via-[#22f3c4]/80 to-transparent" />
            </button>
          </div>

          {/* 4 Compact Live Status KPI Cards — Crisp 3-Tier Typographic Hierarchy */}
          <div className="grid grid-cols-2 lg:grid-cols-[0.95fr_1.55fr_1fr_1fr] gap-4 tabular-nums">
            <div className="chrono-plate rounded-2xl p-4 space-y-1.5">
              <div className="flex items-center justify-between text-[10.5px] font-mono text-slate-400">
                <span className="font-bold tracking-[0.12em]">PRIVILEGE</span>
                <Icon3D name="security" size={18} active={isAdmin} />
              </div>
              <div className="font-extrabold text-white text-sm tracking-tight truncate">
                {isAdmin ? 'ADMINISTRATOR' : 'STANDARD USER'}
              </div>
              {isAdmin ? (
                <div className="text-[11px] font-mono text-slate-300/90 truncate">
                  Elevated UAC Session
                </div>
              ) : (
                <button type="button" onClick={onRestartAdmin} className="text-[11px] text-[#ff661a] underline font-sans font-bold hover:text-white cursor-pointer">
                  Elevate Access
                </button>
              )}
            </div>

            <button
              type="button"
              onClick={() => setSubTab('hardware')}
              className="chrono-plate chrono-plate-hover rounded-2xl p-4 space-y-1.5 text-left cursor-pointer"
            >
              <div className="flex items-center justify-between text-[10.5px] font-mono text-slate-400">
                <span className="font-bold tracking-[0.12em]">PROCESSOR</span>
                <Icon3D name="cpu_chip" size={18} active />
              </div>
              <div className="font-extrabold text-white text-sm tracking-tight truncate" title={sysStats?.cpuModel}>
                {sysStats?.cpuModel || 'Windows CPU'}
              </div>
              <div className="text-[11px] font-mono text-slate-300/90 truncate flex items-center justify-between gap-2">
                <span className="truncate">{sysStats ? `${sysStats.cpuCores} Logical Threads` : '...'}</span>
                <span className="text-cyan-300 shrink-0">Specs →</span>
              </div>
            </button>

            <div className="chrono-plate rounded-2xl p-4 space-y-1.5">
              <div className="flex items-center justify-between text-[10.5px] font-mono text-slate-400">
                <span className="font-bold tracking-[0.12em]">OS KERNEL</span>
                <Icon3D name="system" size={18} active />
              </div>
              <div className="font-extrabold text-white text-sm tracking-tight truncate">
                WINDOWS {sysStats?.arch?.toUpperCase() || 'X64'}
              </div>
              <div className="text-[11px] font-mono text-slate-300/90 truncate" title={`Build ${sysStats?.osRelease || '...'} (${sysStats?.uptimeHours || 0}h uptime)`}>
                Build {sysStats?.osRelease || '...'} · {sysStats?.uptimeHours || 0}h up
              </div>
            </div>

            <button
              type="button"
              onClick={() => onSelectTab('dns')}
              className="chrono-plate chrono-plate-hover rounded-2xl p-4 space-y-1.5 text-left cursor-pointer"
            >
              <div className="flex items-center justify-between text-[10.5px] font-mono text-slate-400">
                <span className="font-bold tracking-[0.12em]">ACTIVE ADAPTER</span>
                <Icon3D name="network" size={18} active />
              </div>
              <div className="font-extrabold text-white text-sm tracking-tight truncate">
                {adapters[0]?.Name || 'Detecting...'}
              </div>
              <div className="text-[11px] font-mono text-cyan-300 truncate">
                Configure DoH &amp; DNS →
              </div>
            </button>
          </div>

          {/* Guided PC Health Score & Maintenance Checklist */}
          <HealthWizardCard
            onLog={onLog}
            onSelectTab={onSelectTab}
            onRefreshOverview={() => {
              loadOverviewTelemetry();
              if (onRefreshStats) onRefreshStats();
            }}
          />

          {/* Compact Jump Strip to Hardware & Diagnostics Sub-Views */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <button
              type="button"
              onClick={() => setSubTab('hardware')}
              className="chrono-plate chrono-plate-hover rounded-2xl p-4 sm:p-5 flex items-center justify-between gap-3.5 text-left cursor-pointer group"
            >
              <div className="flex items-center gap-3.5 min-w-0">
                <Icon3D name="smart_drive" size={28} active />
                <div className="min-w-0 space-y-0.5">
                  <div className="text-sm font-extrabold text-white uppercase tracking-wide leading-snug">
                    Hardware Inventory, SMART &amp; Power Report
                  </div>
                  <div className="text-xs text-slate-300/90 line-clamp-2 leading-relaxed">
                    Rig Specs, NVMe Wear, Battery Health, Sleep/Wake Drain &amp; Driver Age
                  </div>
                </div>
              </div>
              <ArrowUpRight className="w-4 h-4 text-slate-400 group-hover:text-[#ff7029] shrink-0 transition" />
            </button>

            <button
              type="button"
              onClick={() => setSubTab('triage')}
              className="chrono-plate chrono-plate-hover rounded-2xl p-4 sm:p-5 flex items-center justify-between gap-3.5 text-left cursor-pointer group"
            >
              <div className="flex items-center gap-3.5 min-w-0">
                <Icon3D name="triage_scorer" size={28} active />
                <div className="min-w-0 space-y-0.5">
                  <div className="text-sm font-extrabold text-white uppercase tracking-wide leading-snug">
                    AI Triage, Semantic Search &amp; Crash Doctor
                  </div>
                  <div className="text-xs text-slate-300/90 line-clamp-2 leading-relaxed">
                    Score crash/startup/extension logs, match symptoms &amp; inspect BSOD minidumps
                  </div>
                </div>
              </div>
              <ArrowUpRight className="w-4 h-4 text-slate-400 group-hover:text-[#ff7029] shrink-0 transition" />
            </button>
          </div>
        </div>
      )}

      {/* SUB-TAB 2: HARDWARE, POWER & DRIVERS */}
      {subTab === 'hardware' && (
        <div className="space-y-6">
          {/* Verified Hardware Rig Profile & Sanitized Diagnostic Export */}
          <div className="chrono-plate rounded-2xl p-5 sm:p-6 space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/[0.08] pb-3.5">
              <div className="flex items-center space-x-3">
                <Icon3D name="diag_export" size={28} active />
                <div>
                  <div className="flex items-center gap-2 flex-wrap">
                    <h3 className="text-sm font-extrabold text-white uppercase tracking-[0.12em] font-mono">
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
                  <p className="text-xs text-slate-300/90 font-sans mt-0.5 leading-relaxed">
                    100% user-mode WMI/CIM hardware inventory &amp; privacy-redacted diagnostics export.
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2.5">
                <label className="flex items-center gap-1.5 text-[11px] font-mono text-slate-200 px-2.5 py-1.5 rounded-lg chrono-well cursor-pointer select-none">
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
                  className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl chrono-btn-subtle text-[11px] font-mono font-bold text-slate-200 hover:text-white transition cursor-pointer disabled:opacity-50"
                >
                  <RefreshCw className={`w-3 h-3 ${isRefreshingRig ? 'animate-spin text-[#ff661a]' : ''}`} />
                  <span>RESCAN</span>
                </button>

                <button
                  type="button"
                  onClick={handleCopyDiagnosticReport}
                  disabled={isExportingDiag}
                  className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl chrono-btn-subtle text-[11px] font-mono font-bold text-cyan-300 hover:text-white transition cursor-pointer disabled:opacity-50"
                >
                  <Copy className="w-3 h-3" />
                  <span>COPY DIAGNOSTIC MD</span>
                </button>

                <button
                  type="button"
                  onClick={() => handleSaveDiagnosticReport('markdown')}
                  disabled={isExportingDiag}
                  className="flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl chrono-btn text-[11px] font-mono font-extrabold uppercase tracking-wider transition cursor-pointer disabled:opacity-50"
                >
                  <FileDown className="w-3.5 h-3.5" />
                  <span>EXPORT REPORT</span>
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
              <div className="chrono-well rounded-xl p-4 space-y-1.5">
                <div className="flex items-center justify-between text-[10.5px] font-mono text-slate-400">
                  <span className="font-bold tracking-wider">CPU</span>
                  <Icon3D name="cpu_chip" size={20} active />
                </div>
                <div className="font-extrabold text-white text-sm tracking-tight truncate" title={rigProfile?.cpu?.name || sysStats?.cpuModel}>
                  {rigProfile?.cpu?.name || sysStats?.cpuModel || 'Detecting CPU...'}
                </div>
                <div className="text-[11px] font-mono text-slate-300/90 leading-snug">
                  {rigProfile?.cpu
                    ? `${rigProfile.cpu.cores} Cores / ${rigProfile.cpu.logicalProcessors} Threads • ${rigProfile.cpu.architecture}`
                    : (sysStats ? `${sysStats.cpuCores} Logical Threads` : 'Loading...')}
                </div>
              </div>

              <div className="chrono-well rounded-xl p-4 space-y-1.5">
                <div className="flex items-center justify-between text-[10.5px] font-mono text-slate-400">
                  <span className="font-bold tracking-wider">GPU</span>
                  <Icon3D name="gpu_card" size={20} active />
                </div>
                <div className="font-extrabold text-white text-sm tracking-tight truncate" title={primaryGpu?.name}>
                  {primaryGpu?.name || 'Detecting Display Adapter...'}
                </div>
                <div className="text-[11px] font-mono text-slate-300/90 truncate leading-snug">
                  {primaryGpu
                    ? `${primaryGpu.vendor}${primaryGpu.isDiscrete ? ' (Discrete)' : primaryGpu.isIntegrated ? ' (Integrated)' : ''}${primaryGpu.driverVersion ? ` • Drv ${primaryGpu.driverVersion}` : ''}${secondaryGpu ? ` + ${secondaryGpu.name}` : ''}`
                    : 'Querying WMI VideoController...'}
                </div>
              </div>

              <div className="chrono-well rounded-xl p-4 space-y-1.5">
                <div className="flex items-center justify-between text-[10.5px] font-mono text-slate-400">
                  <span className="font-bold tracking-wider">MEMORY (RAM)</span>
                  <Icon3D name="ram" size={20} active />
                </div>
                <div className="font-extrabold text-white text-sm tracking-tight">
                  {rigProfile?.ram?.totalGB
                    ? `${rigProfile.ram.totalGB} GB ${rigProfile.ram.memoryType && rigProfile.ram.memoryType !== 'Unknown' ? rigProfile.ram.memoryType : ''}`
                    : (sysStats?.totalMemGB ? `${sysStats.totalMemGB} GB` : 'Detecting RAM...')}
                </div>
                <div className="text-[11px] font-mono text-slate-300/90 leading-snug">
                  {rigProfile?.ram
                    ? `${rigProfile.ram.speedMHz ? `${rigProfile.ram.speedMHz} MHz` : 'Clock N/A'} • ${rigProfile.ram.moduleCount || 0} DIMM(s)`
                    : 'Reading SMBIOS memory table...'}
                </div>
              </div>

              <div className="chrono-well rounded-xl p-4 space-y-1.5">
                <div className="flex items-center justify-between text-[10.5px] font-mono text-slate-400">
                  <span className="font-bold tracking-wider">STORAGE MEDIA</span>
                  <Icon3D name="storage" size={20} active />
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
                    <span className="font-extrabold text-white text-sm">Detecting Physical Disks...</span>
                  )}
                </div>
                <div className="text-[11px] font-mono text-slate-300/90 truncate leading-snug" title={storageList.map(d => `${d.friendlyName} (${d.mediaType}, ${d.sizeGB} GB)`).join(' • ')}>
                  {storageList.length > 0
                    ? storageList.map(d => `${d.friendlyName} (${d.mediaType} ${d.sizeGB}G)`).join(' · ')
                    : 'NVMe / SSD / HDD classification'}
                </div>
              </div>

              <div className="chrono-well rounded-xl p-4 space-y-1.5">
                <div className="flex items-center justify-between text-[10.5px] font-mono text-slate-400">
                  <span className="font-bold tracking-wider">MOTHERBOARD &amp; BIOS</span>
                  <Icon3D name="motherboard" size={20} active />
                </div>
                <div className="font-extrabold text-white text-sm tracking-tight truncate" title={`${rigProfile?.motherboard?.vendor || ''} ${rigProfile?.motherboard?.product || ''}`}>
                  {rigProfile?.motherboard
                    ? `${rigProfile.motherboard.vendor} ${rigProfile.motherboard.product}`
                    : 'Detecting BaseBoard...'}
                </div>
                <div className="text-[11px] font-mono text-slate-300/90 truncate leading-snug">
                  {rigProfile?.bios
                    ? `BIOS ${rigProfile.bios.version}${rigProfile.bios.releaseDate ? ` (${rigProfile.bios.releaseDate})` : ''}`
                    : 'Reading SMBIOS BIOS...'}
                </div>
              </div>

              <div className="chrono-well rounded-xl p-4 space-y-1.5">
                <div className="flex items-center justify-between text-[10.5px] font-mono text-slate-400">
                  <span className="font-bold tracking-wider">CHASSIS &amp; POWER</span>
                  <Icon3D name="chassis_power" size={20} active />
                </div>
                <div className="font-extrabold text-white text-sm tracking-tight">
                  {rigProfile?.chassis?.formFactor || 'Detecting Chassis...'}
                </div>
                <div className="text-[11px] font-mono text-slate-300/90 leading-snug">
                  {rigProfile
                    ? (rigProfile.power?.hasBattery
                        ? `${rigProfile.power.onBattery ? 'On Battery' : 'AC Plugged In'}${rigProfile.power.estimatedChargeRemaining !== null ? ` (${rigProfile.power.estimatedChargeRemaining}%)` : ''}`
                        : 'Desktop AC Power (No Battery)')
                    : 'Inspecting enclosure & power...'}
                </div>
              </div>
            </div>
          </div>

          {/* Battery Health & Power Plan Intelligence */}
          <Suspense fallback={<OverviewPanelFallback />}>
            <HardwareHealthCards onSelectTab={onSelectTab} />
          </Suspense>

          {/* Sleep / Wake Drain Inspector & Windows Driver Age Advisor */}
          <Suspense fallback={<OverviewPanelFallback />}>
            <PowerWakeInspectorPanel onLog={onLog} />
            <UpdateDriverAdvisorPanel onLog={onLog} />
          </Suspense>
          <Suspense fallback={null}>
            <BottleneckAuditPanel onSelectTab={onSelectTab} onLog={onLog} />
            <SystemHealthConfidenceCard onLog={onLog} />
          </Suspense>
        </div>
      )}

      {/* SUB-TAB 3: DIAGNOSTICS, AI TRIAGE & CRASH DOCTOR */}
      {subTab === 'triage' && (
        <div className="space-y-5">
          <Suspense fallback={null}>
            <LiveCulpritPanel onLog={onLog} />
          </Suspense>
          <Suspense fallback={<OverviewPanelFallback />}>
            <div className="grid grid-cols-1 xl:grid-cols-2 gap-5 items-start">
              <DecisionsTriagePanel onSelectTab={onSelectTab} onLog={onLog} />
              <SemanticMatchPanel
                onSelectTab={onSelectTab}
                onLog={onLog}
              />
            </div>
            <CrashDoctorPanel onLog={onLog} />
          </Suspense>
        </div>
      )}
      {!onOpenFirstRunWizard && (
        <FirstRunWizardModal
          isOpen={isLocalWizardOpen}
          onClose={() => setIsLocalWizardOpen(false)}
          onCompleted={() => loadOverviewTelemetry()}
        />
      )}
    </div>
  );
}
