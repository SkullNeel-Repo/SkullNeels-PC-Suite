import React, { useState, useEffect, useMemo, lazy, Suspense } from 'react';
import { 
  Cpu, 
  Trash2, 
  CheckCircle2, 
  Loader2, 
  RefreshCw,
  CheckSquare,
  Square,
  Clock,
  ShieldCheck
} from 'lucide-react';
import CircularRamInstrument from '../components/CircularRamInstrument';
import ChronoGaugeCard from '../components/ChronoGaugeCard';
import Icon3D from '../components/Icon3D';
import SubTabBar from '../components/SubTabBar';
import SafetyTierBadge from '../components/SafetyTierBadge';
import StickyActionBar from '../components/StickyActionBar';
import OptimizerInfoTooltip from '../components/optimizer/OptimizerInfoTooltip';
import { useActionModal } from '../context/ActionModalContext';
import { useSafetyAndRig, isHddRig } from '../hooks/useSafetyAndRig';
import { getTabCache, patchTabCache } from '../utils/tabDataCache';
import WindowsDebloaterTab from './WindowsDebloaterTab';

const StartupTimelineCard = lazy(() => import('../components/tools/StartupTimelineCard'));

const getStartupStatus = (item) => {
  if (item?.Status === 'delayed' || Number(item?.DelayedSeconds) > 0) return 'delayed';
  if (item?.Status === 'paused' || item?.Enabled === false) return 'paused';
  return 'active';
};

export default function OptimisationTab({ onLog, isAdmin, onRestartAdmin, sysStats, onRefreshStats, initialSubTab = 'memory', subTabKey = 0 }) {
  const { showToast } = useActionModal();
  const { rigProfile, refreshRigProfile, resolveSafety } = useSafetyAndRig();
  const hasHdd = isHddRig(rigProfile);
  const [selectedStartupKeys, setSelectedStartupKeys] = useState(() => new Set());
  const [selectedServiceNames, setSelectedServiceNames] = useState(() => new Set());
  const [subTab, setSubTab] = useState(
    ['memory', 'startup', 'services', 'debloaters'].includes(initialSubTab) ? initialSubTab : 'memory'
  );

  useEffect(() => {
    if (['memory', 'startup', 'services', 'debloaters'].includes(initialSubTab)) {
      setSubTab(initialSubTab);
    }
  }, [initialSubTab, subTabKey]);
  const [startupItems, setStartupItems] = useState(() => getTabCache('optimizer')?.startupItems || []);
  const [services, setServices] = useState(() => getTabCache('optimizer')?.services || []);
  const [drives, setDrives] = useState(() => getTabCache('optimizer')?.drives || []);
  const [isLoading, setIsLoading] = useState(false);
  const [busyService, setBusyService] = useState(null);
  const [busyStartup, setBusyStartup] = useState(null);
  const [startupFilter, setStartupFilter] = useState('all');
  const [watchdog, setWatchdog] = useState(null);
  const [isSavingWatchdog, setIsSavingWatchdog] = useState(false);

  const startupCounts = useMemo(
    () =>
      startupItems.reduce(
        (acc, item) => {
          if (item.Protected) {
            acc.protected += 1;
            return acc;
          }
          acc.modifiable += 1;
          const st = getStartupStatus(item);
          acc[st] += 1;
          return acc;
        },
        { modifiable: 0, active: 0, delayed: 0, paused: 0, protected: 0 }
      ),
    [startupItems]
  );

  const visibleStartupItems = useMemo(() => {
    if (startupFilter === 'protected') return startupItems.filter((item) => Boolean(item.Protected));
    const actionable = startupItems.filter((item) => !item.Protected);
    if (startupFilter === 'all') return actionable;
    return actionable.filter((item) => getStartupStatus(item) === startupFilter);
  }, [startupItems, startupFilter]);

  const modifiableStartupKeys = useMemo(
    () => startupItems.filter((i) => !i.Protected).map((i) => i.Path || i.Name),
    [startupItems]
  );

  const loadStartupWatchdog = async () => {
    try {
      const res = await window.electronAPI?.getStartupWatchdog?.();
      if (res?.ok) setWatchdog(res);
    } catch {}
  };

  const handleApproveWatchdogBaseline = async () => {
    setIsSavingWatchdog(true);
    try {
      const res = await window.electronAPI?.saveStartupWatchdogBaseline?.();
      if (res?.ok) {
        setWatchdog(res);
        showToast?.({
          title: 'Startup Watchdog Baseline Updated',
          message: 'Approved current startup entries as the trusted baseline.',
          type: 'success',
          statusLabel: 'SAVED'
        });
      }
    } finally {
      setIsSavingWatchdog(false);
    }
  };

  useEffect(() => {
    loadOptData(false);
    loadStartupWatchdog();
  }, []);

  const loadOptData = async (force = true) => {
    const cached = getTabCache('optimizer');
    const hasWarm = Boolean(cached && (cached.drives?.length || cached.startupItems?.length || cached.services?.length));
    if (force || !hasWarm) setIsLoading(true);
    try {
      if (window.electronAPI) {
        const pDrives = Promise.resolve(window.electronAPI.getDriveSpace?.()).then((drvs) => {
          const safeDrvs = Array.isArray(drvs) ? drvs.filter(Boolean) : [];
          setDrives(safeDrvs);
          patchTabCache('optimizer', { drives: safeDrvs });
        }).catch(() => {});

        const pStartup = Promise.resolve(window.electronAPI.getStartupPrograms?.()).then((items) => {
          const safeItems = Array.isArray(items) ? items.filter(Boolean) : [];
          setStartupItems(safeItems);
          patchTabCache('optimizer', { startupItems: safeItems });
        }).catch(() => {});

        const pServices = Promise.resolve(window.electronAPI.getServicesStatus?.()).then((svcs) => {
          const safeSvcs = Array.isArray(svcs) ? svcs.filter(Boolean) : [];
          setServices(safeSvcs);
          patchTabCache('optimizer', { services: safeSvcs });
        }).catch(() => {});

        const pRig = force ? refreshRigProfile() : Promise.resolve();

        await Promise.all([pDrives, pStartup, pServices, pRig]);
      }
    } catch (e) {
      console.error(e);
    } finally {
      setIsLoading(false);
    }
  };

  const handleToggleService = async (service, { quiet = false } = {}) => {
    const newMode = service.isOptimized ? 'Automatic' : 'Disabled';
    setBusyService(service.name);
    onLog?.({
      title: `Configuring Service: ${service.name}`,
      type: 'info',
      message: `Setting start type to ${newMode}...`
    });

    try {
      const res = await window.electronAPI?.setServiceMode?.(service.name, newMode);
      if (res?.success) {
        const msg = `Service "${service.displayName}" (${service.name}) startup mode verified as ${newMode}.`;
        showToast?.({ title: `Service Updated: ${service.name}`, message: msg, type: 'success', statusLabel: newMode === 'Disabled' ? 'DISABLED' : 'AUTOMATIC' });
        onLog?.({ title: `Service Updated: ${service.name}`, type: 'success', message: msg });
        if (!quiet) {
          const svcs = await window.electronAPI?.getServicesStatus?.();
          const safeSvcs = Array.isArray(svcs) ? svcs.filter(Boolean) : [];
          setServices(safeSvcs);
          patchTabCache('optimizer', { services: safeSvcs });
        }
      } else {
        const errMsg = res?.error || 'Requires Administrator rights to modify Windows service startup mode.';
        showToast?.({ title: 'Service Update Failed', message: errMsg, type: 'error', requiresAdmin: true, statusLabel: 'ADMIN REQUIRED' });
        onLog?.({ title: 'Service Update Failed', type: 'error', message: errMsg });
      }
    } catch (e) {
      showToast?.({ title: 'Service Error', message: e.message, type: 'error', requiresAdmin: !isAdmin, statusLabel: 'FAILED' });
      onLog?.({ title: 'Service Error', type: 'error', message: e.message });
    } finally {
      setBusyService(null);
    }
  };

  const handleRemoveStartup = async (item, { quiet = false } = {}) => {
    setBusyStartup(item.Path || item.Name);
    onLog?.({
      title: `Removing Startup App: ${item.Name}`,
      type: 'info',
      message: `Deleting startup entry from ${item.Location}...`
    });

    try {
      const res = await window.electronAPI?.removeStartupProgram?.(item.Name, item.Path);
      if (res?.success) {
        const msg = `Removed "${item.Name}" from Windows auto-start (${item.Location || 'Startup Registry'}).`;
        showToast?.({ title: `Removed Startup: ${item.Name}`, message: msg, type: 'success', statusLabel: 'REMOVED' });
        onLog?.({ title: 'Startup App Removed', type: 'success', message: msg });
        if (!quiet) {
          const items = await window.electronAPI?.getStartupPrograms?.();
          const safeItems = Array.isArray(items) ? items.filter(Boolean) : [];
          setStartupItems(safeItems);
          patchTabCache('optimizer', { startupItems: safeItems });
        }
      } else {
        const errMsg = res?.error || 'Could not delete startup entry (may require Administrator rights for HKLM entries).';
        showToast?.({ title: 'Remove Startup Failed', message: errMsg, type: 'error', requiresAdmin: !isAdmin, statusLabel: 'FAILED' });
        onLog?.({ title: 'Failed to Remove', type: 'error', message: errMsg });
      }
    } catch (e) {
      showToast?.({ title: 'Startup Error', message: e.message, type: 'error', requiresAdmin: !isAdmin, statusLabel: 'FAILED' });
      onLog?.({ title: 'Startup Error', type: 'error', message: e.message });
    } finally {
      setBusyStartup(null);
    }
  };

  const handleToggleStartupEnabled = async (item, explicitTargetEnabled) => {
    const key = item.Path || item.Name;
    const isDelayed = item.Status === 'delayed' || Number(item.DelayedSeconds) > 0;
    const currentEnabled = item.Status ? item.Status === 'active' : (item.Enabled !== false && !isDelayed);
    const targetEnabled = typeof explicitTargetEnabled === 'boolean' ? explicitTargetEnabled : !currentEnabled;
    setBusyStartup(key);
    try {
      const res = await window.electronAPI?.setStartupProgramEnabled?.(item.Name, item.Path, targetEnabled);
      if (res?.success) {
        const msg = `${targetEnabled ? 'Resumed (Active)' : 'Paused'} "${item.Name}" via Windows StartupApproved (non-destructive).`;
        showToast?.({
          title: `Startup ${targetEnabled ? 'Active' : 'Paused'}: ${item.Name}`,
          message: msg,
          type: 'success',
          statusLabel: targetEnabled ? 'ACTIVE' : 'PAUSED'
        });
        onLog?.({ title: 'Startup Entry Updated', type: 'success', message: msg });
        const items = await window.electronAPI?.getStartupPrograms?.();
        const safeItems = Array.isArray(items) ? items.filter(Boolean) : [];
        setStartupItems(safeItems);
        patchTabCache('optimizer', { startupItems: safeItems });
      } else {
        const errMsg = res?.error || 'Could not update Windows StartupApproved state.';
        showToast?.({ title: 'Startup Update Blocked', message: errMsg, type: 'warning', requiresAdmin: !isAdmin, statusLabel: 'BLOCKED' });
        onLog?.({ title: 'Startup Update Blocked', type: 'warning', message: errMsg });
      }
    } catch (e) {
      showToast?.({ title: 'Startup Update Error', message: e.message, type: 'error', statusLabel: 'FAILED' });
      onLog?.({ title: 'Startup Update Error', type: 'error', message: e.message });
    } finally {
      setBusyStartup(null);
    }
  };

  const handleToggleDelayedStartup = async (item) => {
    const key = item.Path || item.Name;
    const isDelayed = Number(item.DelayedSeconds) > 0;
    setBusyStartup(key);
    try {
      const res = isDelayed
        ? await window.electronAPI?.cancelDelayedStartup?.(item.Name, item.Path)
        : await window.electronAPI?.scheduleDelayedStartup?.(item.Name, item.Path, item.Command, 45);
      if (res?.success) {
        const msg = isDelayed
          ? `Restored "${item.Name}" to immediate Windows logon startup.`
          : `Scheduled "${item.Name}" with a +45s logon delay to speed up Windows desktop boot.`;
        showToast?.({
          title: isDelayed ? 'Delayed Startup Cancelled' : 'Delayed Startup Scheduled (+45s)',
          message: msg,
          type: 'success',
          statusLabel: isDelayed ? 'INSTANT' : 'DELAYED +45S'
        });
        onLog?.({ title: 'Startup Boot Timing Updated', type: 'success', message: msg });
        const items = await window.electronAPI?.getStartupPrograms?.();
        const safeItems = Array.isArray(items) ? items.filter(Boolean) : [];
        setStartupItems(safeItems);
        patchTabCache('optimizer', { startupItems: safeItems });
      } else {
        const errMsg = res?.error || 'Could not update delayed startup schedule.';
        showToast?.({ title: 'Delayed Startup Blocked', message: errMsg, type: 'warning', requiresAdmin: !isAdmin, statusLabel: 'BLOCKED' });
        onLog?.({ title: 'Delayed Startup Blocked', type: 'warning', message: errMsg });
      }
    } catch (e) {
      showToast?.({ title: 'Delayed Startup Error', message: e.message, type: 'error', statusLabel: 'FAILED' });
      onLog?.({ title: 'Delayed Startup Error', type: 'error', message: e.message });
    } finally {
      setBusyStartup(null);
    }
  };

  const handleRemoveSelectedStartup = async () => {
    const targets = startupItems.filter((item) => selectedStartupKeys.has(item.Path || item.Name));
    for (const item of targets) {
      await handleRemoveStartup(item, { quiet: true });
    }
    if (targets.length > 0) {
      const items = await window.electronAPI?.getStartupPrograms?.();
      const safeItems = Array.isArray(items) ? items.filter(Boolean) : [];
      setStartupItems(safeItems);
      patchTabCache('optimizer', { startupItems: safeItems });
    }
    setSelectedStartupKeys(new Set());
  };

  const handleOptimizeSelectedServices = async () => {
    const targets = services.filter((svc) => selectedServiceNames.has(svc.name) && !svc.isOptimized);
    for (const svc of targets) {
      await handleToggleService(svc, { quiet: true });
    }
    if (targets.length > 0) {
      const svcs = await window.electronAPI?.getServicesStatus?.();
      const safeSvcs = Array.isArray(svcs) ? svcs.filter(Boolean) : [];
      setServices(safeSvcs);
      patchTabCache('optimizer', { services: safeSvcs });
    }
    setSelectedServiceNames(new Set());
  };

  return (
    <div className="w-full max-w-[104rem] mx-auto space-y-4 font-sans">
      {/* Header Bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-[#1b2230] pb-3">
        <div>
          <div className="flex items-center space-x-3">
            <Icon3D name="optimizer" size={34} active />
            <div>
              <div className="flex items-center space-x-2">
                <h2 className="text-base font-extrabold text-white tracking-wider uppercase font-sans">
                  PC Optimization & System Tuning
                </h2>
                <span className="chrono-badge bg-[#ff5500]/15 text-[#ff5500] border border-[#ff5500]/40 font-mono">
                  TUNING ENGINE
                </span>
              </div>
              <p className="text-xs text-slate-400 mt-0.5">
                Memory working set trimmer, drive telemetry, boot startup apps, background services, and reversible Windows debloater tweaks.
              </p>
            </div>
          </div>
        </div>

        <button
          onClick={() => loadOptData(true)}
          disabled={isLoading}
          className="flex items-center space-x-1.5 px-3 py-1.5 rounded-xl chrono-btn-subtle text-xs font-mono font-bold text-slate-300 transition cursor-pointer"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin text-[#ff5500]' : ''}`} />
          <span>REFRESH TELEMETRY</span>
        </button>
      </div>

      <SubTabBar
        tabs={[
          { id: 'memory', label: 'RAM & Storage Drives', icon: 'ram', badge: `${drives.length} DRIVES` },
          { id: 'startup', label: 'Boot Startup Apps', icon: 'startup', badge: startupItems.length },
          { id: 'services', label: 'Background Services', icon: 'services', badge: services.length },
          { id: 'debloaters', label: 'Windows Debloater', icon: 'debloaters', badge: 'OS TWEAKS' }
        ]}
        activeId={subTab}
        onChange={setSubTab}
        ariaLabel="PC Optimization views"
      />

      {subTab === 'memory' && (
        <div data-search-target="optimizer-memory" className="space-y-4">
          {/* 1. Circular 3D RAM Working Set Instrument */}
          <div data-search-target="optimizer-ram-trim">
            <CircularRamInstrument 
              sysStats={sysStats} 
              onRefresh={onRefreshStats} 
              onLog={onLog}
              rigProfile={rigProfile}
              safety={resolveSafety('ram_trim')}
            />
          </div>

          {/* 2. Storage Drive Space Visualizer */}
          <div className="chrono-plate rounded-2xl p-5 shadow-2xl space-y-3.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center space-x-2.5">
                <Icon3D name="storage" size={18} active />
                <h3 className="text-xs font-bold text-white uppercase tracking-widest font-mono">
                  Drive Storage Telemetry
                </h3>
              </div>
              {rigProfile && (
                <div className="flex flex-wrap items-center gap-1.5 text-[10px] font-mono">
                  {rigProfile.hasNvme && (
                    <span className="safety-chip rounded-full border font-bold" data-chip-tone="keep">NVMe Detected</span>
                  )}
                  {rigProfile.hasSsd && !rigProfile.hasNvme && (
                    <span className="safety-chip rounded-full border font-bold" data-chip-tone="keep">SSD Detected</span>
                  )}
                  {hasHdd && (
                    <span className="safety-chip rounded-full border font-bold" data-chip-tone="warning">HDD Detected</span>
                  )}
                </div>
              )}
            </div>

            <SafetyTierBadge
              variant="banner"
              title="Drive Space Guidance"
              safety={resolveSafety('drive_space')}
              onLog={onLog}
              showToast={showToast}
            />

            <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4 gap-3.5 font-mono">
              {drives.map((d, idx) => {
                const driveRoot = String(d?.root ?? d?.drive ?? `Drive ${idx}`);
                const driveTag = driveRoot.replace(/\\+$/, '');
                const pct = Number(d?.usedPercent) || 0;
                return (
                <div key={driveRoot || idx} className="chrono-well p-3.5 rounded-2xl flex items-center space-x-4">
                  <ChronoGaugeCard
                    size="sm"
                    percent={pct}
                    valueText={`${pct}%`}
                    label={driveTag}
                    accentColor={pct > 90 ? '#ef4444' : pct > 75 ? '#f59e0b' : '#ff661a'}
                  />
                  <div className="space-y-1 flex-1 min-w-0">
                    <div className="text-xs font-extrabold text-white tracking-wider uppercase">
                      Drive {driveRoot}
                    </div>
                    <div className="text-[11px] text-slate-300">
                      {d?.usedFormatted || `${d?.usedGB ?? 0} GB`} used / {d?.totalFormatted || `${d?.totalGB ?? 0} GB`}
                    </div>
                    <div className="text-[10px] text-[#22f3c4] font-bold">
                      {d?.freeFormatted || `${d?.freeGB ?? 0} GB`} Available
                    </div>
                  </div>
                </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* 3. Startup Applications Manager */}
      {subTab === 'startup' && (
        <div data-search-target="optimizer-startup" className="chrono-plate rounded-2xl p-4 shadow-2xl space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/[0.08] pb-3">
            <div className="flex items-center space-x-2">
              <Icon3D name="startup" size={20} active className="shrink-0" />
              <h3 className="text-xs font-bold text-white uppercase tracking-widest font-mono">
                Windows Boot Startup Registry
              </h3>
            </div>
            <div className="flex flex-wrap items-center gap-1.5 font-mono text-[10px]">
              {[
                { id: 'all', label: `ALL (${startupCounts.modifiable})`, activeCls: 'bg-white/15 border-white/30 text-white' },
                { id: 'active', label: `ACTIVE (${startupCounts.active})`, activeCls: 'bg-emerald-950/75 border-emerald-400/55 text-emerald-300' },
                { id: 'delayed', label: `DELAYED (${startupCounts.delayed})`, activeCls: 'bg-cyan-950/75 border-cyan-400/55 text-cyan-300' },
                { id: 'paused', label: `PAUSED (${startupCounts.paused})`, activeCls: 'bg-rose-950/70 border-rose-400/50 text-rose-300' },
                { id: 'protected', label: `PROTECTED (${startupCounts.protected})`, activeCls: 'bg-amber-950/70 border-amber-400/50 text-amber-300' }
              ].map((chip) => (
                <button
                  key={chip.id}
                  type="button"
                  onClick={() => setStartupFilter(chip.id)}
                  className={`px-2 py-0.5 rounded-lg border font-bold transition cursor-pointer ${
                    startupFilter === chip.id
                      ? chip.activeCls
                      : 'bg-black/50 border-white/10 text-slate-400 hover:text-white'
                  }`}
                >
                  {chip.label}
                </button>
              ))}
            </div>
          </div>

          <SafetyTierBadge
            variant="banner"
            title="Boot Startup Apps — 3 Distinct States"
            safety={{
              ...resolveSafety('startup_apps'),
              plainSummary: 'ACTIVE launches immediately at Windows sign-in. DELAYED (+45s) waits 45 seconds after logon via Task Scheduler so your desktop reaches idle faster. PAUSED disables auto-launch reversibly without deleting the app.'
            }}
            onLog={onLog}
            showToast={showToast}
          />

          {/* Startup Watchdog Persistence Guard Banner */}
          {watchdog && (
            <div
              className={`rounded-xl p-3.5 border flex flex-wrap items-center justify-between gap-3 ${
                (watchdog.newEntries?.length || 0) > 0
                  ? 'border-amber-400/55 bg-amber-950/45 text-amber-100'
                  : 'border-emerald-500/35 bg-emerald-950/30 text-emerald-100'
              }`}
            >
              <div className="space-y-1 min-w-0">
                <div className="text-xs font-mono font-extrabold uppercase tracking-wider flex items-center gap-2">
                  <span>
                    {(watchdog.newEntries?.length || 0) > 0
                      ? `Startup Watchdog Alert: ${watchdog.newEntries.length} New Entry Detected Since Last Snapshot`
                      : `Startup Watchdog Active — ${watchdog.totalTracked || startupItems.length} Entries Verified Clean`}
                  </span>
                </div>
                {(watchdog.newEntries?.length || 0) > 0 ? (
                  <div className="text-[11px] font-mono text-amber-200/90 space-y-0.5">
                    {watchdog.newEntries.slice(0, 3).map((ne, idx) => (
                      <div key={idx} className="truncate">
                        • NEW: <strong className="text-white">{ne.name}</strong> ({ne.location})
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="text-[11px] font-mono text-emerald-200/80">
                    No unauthorized programs have added themselves to Windows startup since your last snapshot.
                  </p>
                )}
              </div>
              <button
                type="button"
                disabled={isSavingWatchdog}
                onClick={handleApproveWatchdogBaseline}
                className="px-3 py-1.5 rounded-lg chrono-btn-subtle border border-white/20 text-[11px] font-mono font-bold text-white hover:border-white/40 cursor-pointer shrink-0 disabled:opacity-50"
              >
                {isSavingWatchdog ? 'Saving...' : (watchdog.newEntries?.length || 0) > 0 ? 'Approve & Update Baseline' : 'Refresh Snapshot'}
              </button>
            </div>
          )}

          <div className="grid grid-cols-1 xl:grid-cols-2 gap-2.5 max-h-[58vh] overflow-y-auto pr-1">
            {visibleStartupItems.length === 0 ? (
              <div className="chrono-well p-6 text-center text-xs text-slate-500 font-mono rounded-xl xl:col-span-2">
                {startupItems.length === 0
                  ? 'No startup apps registered in standard registry locations.'
                  : `No startup apps currently in the "${startupFilter.toUpperCase()}" state.`}
              </div>
            ) : (
              visibleStartupItems.map((item, idx) => {
                const key = item.Path || item.Name;
                const isProtected = Boolean(item.Protected);
                const isChecked = !isProtected && selectedStartupKeys.has(key);
                const status = getStartupStatus(item);
                const isDelayed = status === 'delayed';
                const isActive = status === 'active';
                const isPaused = status === 'paused';
                const delaySecs = Number(item.DelayedSeconds) || 45;
                const impact = item.BootImpact || 'Medium';
                const impactClasses = impact === 'High'
                  ? 'bg-rose-950/60 border-rose-500/40 text-rose-300'
                  : impact === 'Medium'
                    ? 'bg-amber-950/50 border-amber-500/40 text-amber-300'
                    : impact === 'Low'
                      ? 'bg-cyan-950/50 border-cyan-500/40 text-cyan-300'
                      : 'bg-slate-900/60 border-white/15 text-slate-400';
                const isBusy = busyStartup === key;
                const rowBorder = isChecked
                  ? 'border-[#ff5500]/55'
                  : isProtected
                    ? 'border-amber-500/25'
                    : isDelayed
                      ? 'border-cyan-500/35'
                      : isActive
                        ? 'border-emerald-500/25'
                        : 'border-white/5 opacity-75';

                return (
                  <div key={`${key}-${idx}`} className={`chrono-list-row chrono-well p-3 rounded-xl flex items-center justify-between gap-2 border transition ${rowBorder}`}>
                    <button
                      type="button"
                      disabled={isProtected}
                      onClick={() => !isProtected && setSelectedStartupKeys((prev) => {
                        const next = new Set(prev);
                        if (next.has(key)) next.delete(key);
                        else next.add(key);
                        return next;
                      })}
                      aria-label={`Select startup ${item.Name}`}
                      title={isProtected ? (item.ProtectedReason || 'Protected startup item cannot be modified') : `Select ${item.Name}`}
                      className={`shrink-0 ${isProtected ? 'opacity-30 cursor-not-allowed text-slate-600' : 'text-[#ff5500] cursor-pointer'}`}
                    >
                      {isChecked ? <CheckSquare className="w-4 h-4 text-[#ff5500]" /> : <Square className="w-4 h-4 text-slate-600" />}
                    </button>
                    <div className="truncate pr-2 space-y-0.5 flex-1 min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="text-xs font-bold text-white tracking-wide truncate">{item.Name}</span>
                        <span className={`text-[9px] font-mono font-bold px-1.5 py-0.5 rounded border inline-flex items-center gap-1 shrink-0 ${
                          isDelayed
                            ? 'bg-cyan-950/75 border-cyan-400/55 text-cyan-200'
                            : isActive
                              ? 'bg-emerald-950/70 border-emerald-400/45 text-emerald-300'
                              : 'bg-rose-950/60 border-rose-500/40 text-rose-300'
                        }`}>
                          {isDelayed && <Clock className="w-2.5 h-2.5" />}
                          {isDelayed ? `DELAYED +${delaySecs}s` : isActive ? 'ACTIVE' : 'PAUSED'}
                        </span>
                        {isProtected && (
                          <span
                            title={item.ProtectedReason || 'Protected by OS/security/anti-cheat policy — excluded from PC Health penalties'}
                            className="text-[9px] font-mono font-bold px-1.5 py-0.5 rounded border inline-flex items-center gap-1 shrink-0 bg-amber-950/60 border-amber-400/45 text-amber-200"
                          >
                            <ShieldCheck className="w-2.5 h-2.5" />
                            PROTECTED
                          </span>
                        )}
                        <span
                          title={item.BootImpactReason || `Estimated ${impact} boot impact`}
                          className={`text-[9px] font-mono font-bold px-1.5 py-0.5 rounded border shrink-0 ${impactClasses}`}
                        >
                          {impact.toUpperCase()} IMPACT
                        </span>
                      </div>
                      <div className="text-[10px] text-slate-500 font-mono truncate" title={item.Command}>{item.Command}</div>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      <OptimizerInfoTooltip
                        title={`Startup: ${item.Name}`}
                        safetyTier={isProtected ? 'caution' : (impact === 'High' ? 'safe_recommended' : 'optional')}
                        recommendation={
                          isProtected
                            ? (item.ProtectedReason || 'Protected system/security/anti-cheat entry — automatically excluded from PC Health penalties and preserved.')
                            : isDelayed
                              ? `Currently delayed +${delaySecs}s after sign-in — ideal balance keeping ${item.Name} available without slowing desktop boot.`
                              : isPaused
                                ? `Paused reversibly via Windows StartupApproved. Click RESUME or +45s DELAY anytime to restore.`
                                : impact === 'High'
                                  ? `Recommended: choose +45s DELAY or PAUSE for high-impact launchers/updaters to speed up Windows sign-in.`
                                  : `Optional: keep ACTIVE if you need ${item.Name} immediately at login (e.g., audio console/tray driver), or +45s DELAY to stagger boot.`
                        }
                        osImpact={
                          impact === 'High'
                            ? `High Boot Impact — delaying or pausing typically shaves 2–6 seconds off Windows desktop logon and reduces post-boot CPU/disk contention by ~15–25%.`
                            : impact === 'Medium'
                              ? `Medium Boot Impact — delaying or pausing saves ~1–3 seconds of logon initialization and ~40–120 MB of idle startup RAM.`
                              : `Low Boot Impact — minimal logon time savings (<1s); pausing keeps background tray memory free.`
                        }
                        subsystem={`${item.Location || 'Windows Startup Registry'} + Task Scheduler (+45s Delay) / StartupApproved`}
                      />
                      {isProtected ? (
                        <span
                          title={item.ProtectedReason || 'Protected Windows or anti-cheat startup entry'}
                          className="px-2.5 py-1 rounded-lg text-[10px] font-mono font-bold border sn-tone-warn whitespace-nowrap"
                        >
                          {item.ProtectedCategory === 'os_security' ? 'OS / DRIVER LOCKED' : 'POLICY PROTECTED'}
                        </span>
                      ) : (
                        <>
                          {isDelayed ? (
                            <>
                              <button
                                type="button"
                                onClick={() => handleToggleDelayedStartup(item)}
                                disabled={isBusy}
                                title="Cancel +45s delayed task and restore immediate startup"
                                className="px-2 py-1 rounded-lg text-[10px] font-mono font-bold border transition cursor-pointer disabled:opacity-50 sn-tone-info hover:opacity-90 whitespace-nowrap"
                              >
                                {isBusy ? '...' : 'RESTORE INSTANT'}
                              </button>
                              <button
                                type="button"
                                onClick={() => handleToggleStartupEnabled(item, false)}
                                disabled={isBusy}
                                title="Pause auto-start completely (cancels delayed task too)"
                                className="px-2.5 py-1 rounded-lg text-[10px] font-mono font-bold border transition cursor-pointer disabled:opacity-50 sn-tone-warn hover:opacity-90 whitespace-nowrap"
                              >
                                {isBusy ? '...' : 'PAUSE'}
                              </button>
                            </>
                          ) : isActive ? (
                            <>
                              <button
                                type="button"
                                onClick={() => handleToggleDelayedStartup(item)}
                                disabled={isBusy}
                                title="Move from immediate boot to +45s delayed logon task via Task Scheduler"
                                className="px-2 py-1 rounded-lg text-[10px] font-mono font-bold border transition cursor-pointer disabled:opacity-50 chrono-btn-subtle text-cyan-300 hover:text-white whitespace-nowrap"
                              >
                                {isBusy ? '...' : '+45s DELAY'}
                              </button>
                              <button
                                type="button"
                                onClick={() => handleToggleStartupEnabled(item, false)}
                                disabled={isBusy}
                                title="Pause startup via Windows StartupApproved (reversible)"
                                className="px-2.5 py-1 rounded-lg text-[10px] font-mono font-bold border transition cursor-pointer disabled:opacity-50 sn-tone-warn hover:opacity-90 whitespace-nowrap"
                              >
                                {isBusy ? '...' : 'PAUSE'}
                              </button>
                            </>
                          ) : (
                            <>
                              <button
                                type="button"
                                onClick={() => handleToggleStartupEnabled(item, true)}
                                disabled={isBusy}
                                title="Resume immediate startup via Windows StartupApproved"
                                className="px-2.5 py-1 rounded-lg text-[10px] font-mono font-bold border transition cursor-pointer disabled:opacity-50 sn-tone-success hover:opacity-90 whitespace-nowrap"
                              >
                                {isBusy ? '...' : 'RESUME'}
                              </button>
                              <button
                                type="button"
                                onClick={() => handleToggleDelayedStartup(item)}
                                disabled={isBusy}
                                title="Launch this paused app with a +45s post-logon delay"
                                className="px-2 py-1 rounded-lg text-[10px] font-mono font-bold border transition cursor-pointer disabled:opacity-50 chrono-btn-subtle text-cyan-300 hover:text-white whitespace-nowrap"
                              >
                                {isBusy ? '...' : '+45s DELAY'}
                              </button>
                            </>
                          )}

                          <button
                            onClick={() => handleRemoveStartup(item)}
                            disabled={isBusy}
                            className="p-1.5 hover:text-rose-400 text-slate-500 hover:bg-rose-950/40 rounded-lg transition shrink-0 cursor-pointer disabled:opacity-50"
                            title="Permanently remove from Startup Registry"
                            aria-label={`Remove startup ${item.Name}`}
                          >
                            {isBusy
                              ? <Loader2 className="w-3.5 h-3.5 animate-spin text-rose-400" />
                              : <Trash2 className="w-3.5 h-3.5" />}
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                );
              })
            )}
          </div>

          <StickyActionBar
            selectedCount={selectedStartupKeys.size}
            totalCount={modifiableStartupKeys.length}
            selectionLabel="modifiable startup apps selected"
            onSelectAll={modifiableStartupKeys.length > 0 ? () => setSelectedStartupKeys(new Set(modifiableStartupKeys)) : undefined}
            onClear={() => setSelectedStartupKeys(new Set())}
            primaryAction={{
              label: busyStartup ? 'REMOVING...' : 'REMOVE SELECTED',
              onClick: handleRemoveSelectedStartup,
              disabled: Boolean(busyStartup) || selectedStartupKeys.size === 0,
              icon: <Trash2 className="w-3.5 h-3.5" />
            }}
          />

          {/* Startup Change Timeline (Watchdog diff log) */}
          <Suspense fallback={null}>
            <StartupTimelineCard />
          </Suspense>
        </div>
      )}

      {/* 4. Windows Services Optimizer */}
      {subTab === 'services' && (
        <div data-search-target="optimizer-services" className="chrono-plate rounded-2xl p-4 shadow-2xl space-y-3">
          <div className="flex items-center justify-between border-b border-white/[0.08] pb-3">
            <div className="flex items-center space-x-2">
              <Icon3D name="services" size={20} active className="shrink-0" />
              <h3 className="text-xs font-bold text-white uppercase tracking-widest font-mono">
                Background Services Subsystem
              </h3>
            </div>
            <span className="text-[10px] text-slate-500 font-mono">SYSTEM SERVICES</span>
          </div>

          <SafetyTierBadge
            variant="banner"
            title="Background Services Guidance"
            safety={resolveSafety('services_panel')}
            onLog={onLog}
            showToast={showToast}
          />

          <div className="grid grid-cols-1 xl:grid-cols-2 gap-2.5 max-h-[58vh] overflow-y-auto pr-1">
            {services.map(svc => {
              const isBusy = busyService === svc.name;
              const svcSafety = resolveSafety(svc.name, svc);
              const isSysMainHddWarning =
                svc.name === 'SysMain' &&
                (hasHdd || svcSafety.chips.includes('HDD Detected — Keep Enabled'));
              const isChecked = selectedServiceNames.has(svc.name);

              return (
              <div
                key={svc.name}
                className={`chrono-list-row chrono-well p-3.5 rounded-xl flex items-start justify-between gap-3 ${
                  isSysMainHddWarning ? 'border-amber-500/60' : isChecked ? 'border-[#ff5500]/55' : ''
                }`}
              >
                <button
                  type="button"
                  disabled={svc.isOptimized}
                  onClick={() => setSelectedServiceNames((prev) => {
                    const next = new Set(prev);
                    if (next.has(svc.name)) next.delete(svc.name);
                    else next.add(svc.name);
                    return next;
                  })}
                  aria-label={`Select service ${svc.displayName}`}
                  className={`mt-0.5 shrink-0 ${svc.isOptimized ? 'opacity-30 cursor-not-allowed' : 'cursor-pointer text-[#ff5500]'}`}
                >
                  {isChecked ? <CheckSquare className="w-4 h-4 text-[#ff5500]" /> : <Square className="w-4 h-4 text-slate-600" />}
                </button>
                <div className="space-y-1.5 pr-2 min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-xs font-bold text-white">{svc.displayName}</span>
                    <span className="text-[10px] font-mono text-slate-500">({svc.name})</span>
                  </div>
                  <p className="text-[11px] text-slate-400 leading-tight">{svc.description}</p>
                  <div className="text-[10px] text-slate-500 font-mono">
                    State: <strong className={svc.status === 'Running' ? 'text-amber-400' : 'text-slate-400'}>{svc.status}</strong> ({svc.startType})
                  </div>
                  <SafetyTierBadge
                    compact
                    safety={svcSafety}
                    onLog={onLog}
                    showToast={showToast}
                  />
                </div>

                <div className="shrink-0 flex items-center gap-1.5">
                  <OptimizerInfoTooltip
                    title={`Service: ${svc.displayName} (${svc.name})`}
                    safetyTier={isSysMainHddWarning ? 'caution' : (svcSafety?.tier || 'optional')}
                    recommendation={
                      isSysMainHddWarning
                        ? 'Caution on HDD rigs: keep SysMain enabled on mechanical hard drives to avoid slower app launches. Safe to disable on NVMe/SSD-only rigs.'
                        : (svc.recommendation || svcSafety?.plainSummary || 'Reversible Windows service startup mode change. Re-enable to Automatic if you use its Windows feature.')
                    }
                    osImpact={
                      svc.name === 'DiagTrack'
                        ? 'Stops background telemetry upload threads & event buffering (saves ~15–40 MB RAM and eliminates periodic background disk/network pings).'
                        : svc.name === 'SysMain'
                          ? 'Eliminates background Superfetch prefetch disk reads on NVMe/SSD systems (reduces idle disk I/O spikes and frees ~50–200 MB standby RAM).'
                          : svc.name === 'Spooler'
                            ? 'Frees ~15–30 MB RAM and removes idle printer queue polling (disable only if you do not print or use Print-to-PDF).'
                            : `Stops idle background polling for ${svc.name} (${svc.status} · ${svc.startType}) and keeps CPU wakeups minimal.`
                    }
                    subsystem={`Windows Service Control Manager (HKLM\\SYSTEM\\CurrentControlSet\\Services\\${svc.name})`}
                  />
                  <button
                    onClick={() => handleToggleService(svc)}
                    disabled={Boolean(busyService)}
                    className={`px-3 py-1.5 rounded-xl text-xs font-mono font-bold transition cursor-pointer flex items-center space-x-1.5 disabled:opacity-60 ${
                      svc.isOptimized
                        ? 'bg-emerald-950/80 border border-emerald-500/60 text-emerald-300'
                        : 'chrono-btn-subtle text-slate-200'
                    }`}
                  >
                    {isBusy ? (
                      <>
                        <Loader2 className="w-3.5 h-3.5 animate-spin text-[#ff5500]" />
                        <span>APPLYING...</span>
                      </>
                    ) : svc.isOptimized ? (
                      <>
                        <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />
                        <span>OPTIMIZED</span>
                      </>
                    ) : (
                      <span>DEBLOAT</span>
                    )}
                  </button>
                </div>
              </div>
              );
            })}
          </div>

          <StickyActionBar
            selectedCount={selectedServiceNames.size}
            totalCount={services.length}
            selectionLabel="services selected"
            onSafeRecommended={() => {
              const safeSet = new Set(
                services
                  .filter((svc) => !svc.isOptimized && resolveSafety(svc.name, svc)?.tier === 'safe_recommended' && !(svc.name === 'SysMain' && hasHdd))
                  .map((svc) => svc.name)
              );
              setSelectedServiceNames(safeSet);
            }}
            onClear={() => setSelectedServiceNames(new Set())}
            primaryAction={{
              label: busyService ? 'APPLYING...' : 'APPLY SELECTED',
              onClick: handleOptimizeSelectedServices,
              disabled: Boolean(busyService) || selectedServiceNames.size === 0,
              icon: <Cpu className="w-3.5 h-3.5" />
            }}
          />
        </div>
      )}

      {/* 4. Reversible Windows OS Debloater Tweaks (Gaming Ultra & Profiles live in Gaming Hub) */}
      {subTab === 'debloaters' && (
        <WindowsDebloaterTab
          embedded
          hideGamingBanner
          onLog={onLog}
          isAdmin={isAdmin}
          onRestartAdmin={onRestartAdmin}
        />
      )}

    </div>
  );
}
