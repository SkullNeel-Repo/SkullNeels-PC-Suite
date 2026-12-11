import React, { useState, useEffect } from 'react';
import { 
  Cpu, 
  Trash2, 
  CheckCircle2, 
  Loader2, 
  RefreshCw,
  CheckSquare,
  Square
} from 'lucide-react';
import CircularRamInstrument from '../components/CircularRamInstrument';
import ChronoGaugeCard from '../components/ChronoGaugeCard';
import Icon3D from '../components/Icon3D';
import SubTabBar from '../components/SubTabBar';
import SafetyTierBadge from '../components/SafetyTierBadge';
import StickyActionBar from '../components/StickyActionBar';
import { useActionModal } from '../context/ActionModalContext';
import { useSafetyAndRig, isHddRig } from '../hooks/useSafetyAndRig';
import { getTabCache, patchTabCache } from '../utils/tabDataCache';
import WindowsDebloaterTab from './WindowsDebloaterTab';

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

  useEffect(() => {
    loadOptData(false);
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

  const handleToggleService = async (service) => {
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
        const svcs = await window.electronAPI?.getServicesStatus?.();
        const safeSvcs = Array.isArray(svcs) ? svcs.filter(Boolean) : [];
        setServices(safeSvcs);
        patchTabCache('optimizer', { services: safeSvcs });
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

  const handleRemoveStartup = async (item) => {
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
        const items = await window.electronAPI?.getStartupPrograms?.();
        const safeItems = Array.isArray(items) ? items.filter(Boolean) : [];
        setStartupItems(safeItems);
        patchTabCache('optimizer', { startupItems: safeItems });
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

  const handleToggleStartupEnabled = async (item) => {
    const key = item.Path || item.Name;
    const currentEnabled = item.Enabled !== false;
    const targetEnabled = !currentEnabled;
    setBusyStartup(key);
    try {
      const res = await window.electronAPI?.setStartupProgramEnabled?.(item.Name, item.Path, targetEnabled);
      if (res?.success) {
        const msg = `${targetEnabled ? 'Enabled' : 'Disabled'} "${item.Name}" via Windows StartupApproved (non-destructive).`;
        showToast?.({
          title: `Startup ${targetEnabled ? 'Enabled' : 'Disabled'}: ${item.Name}`,
          message: msg,
          type: 'success',
          statusLabel: targetEnabled ? 'ENABLED' : 'DISABLED'
        });
        onLog?.({ title: 'Startup Entry Toggled', type: 'success', message: msg });
        const items = await window.electronAPI?.getStartupPrograms?.();
        const safeItems = Array.isArray(items) ? items.filter(Boolean) : [];
        setStartupItems(safeItems);
        patchTabCache('optimizer', { startupItems: safeItems });
      } else {
        const errMsg = res?.error || 'Could not update Windows StartupApproved state.';
        showToast?.({ title: 'Startup Toggle Blocked', message: errMsg, type: 'warning', requiresAdmin: !isAdmin, statusLabel: 'BLOCKED' });
        onLog?.({ title: 'Startup Toggle Blocked', type: 'warning', message: errMsg });
      }
    } catch (e) {
      showToast?.({ title: 'Startup Toggle Error', message: e.message, type: 'error', statusLabel: 'FAILED' });
      onLog?.({ title: 'Startup Toggle Error', type: 'error', message: e.message });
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
      await handleRemoveStartup(item);
    }
    setSelectedStartupKeys(new Set());
  };

  const handleOptimizeSelectedServices = async () => {
    const targets = services.filter((svc) => selectedServiceNames.has(svc.name) && !svc.isOptimized);
    for (const svc of targets) {
      await handleToggleService(svc);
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
          onClick={loadOptData}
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
          <div className="flex items-center justify-between border-b border-white/[0.08] pb-3">
            <div className="flex items-center space-x-2">
              <Icon3D name="startup" size={20} active className="shrink-0" />
              <h3 className="text-xs font-bold text-white uppercase tracking-widest font-mono">
                Windows Boot Startup Registry
              </h3>
            </div>
            <span className="text-[10px] bg-black/60 text-slate-400 border border-white/10 px-2 py-0.5 rounded font-mono">
              {startupItems.length} REGISTERED
            </span>
          </div>

          <SafetyTierBadge
            variant="banner"
            title="Boot Startup Apps Clarity Note"
            safety={resolveSafety('startup_apps')}
            onLog={onLog}
            showToast={showToast}
          />

          <div className="grid grid-cols-1 xl:grid-cols-2 gap-2.5 max-h-[58vh] overflow-y-auto pr-1">
            {startupItems.length === 0 ? (
              <div className="chrono-well p-6 text-center text-xs text-slate-500 font-mono rounded-xl xl:col-span-2">
                No startup apps registered in standard registry locations.
              </div>
            ) : (
              startupItems.map((item, idx) => {
                const key = item.Path || item.Name;
                const isChecked = selectedStartupKeys.has(key);
                const isEnabled = item.Enabled !== false;
                const isDelayed = Number(item.DelayedSeconds) > 0;
                const impact = item.BootImpact || 'Medium';
                const impactClasses = impact === 'High'
                  ? 'bg-rose-950/60 border-rose-500/40 text-rose-300'
                  : impact === 'Medium'
                    ? 'bg-amber-950/50 border-amber-500/40 text-amber-300'
                    : impact === 'Low'
                      ? 'bg-cyan-950/50 border-cyan-500/40 text-cyan-300'
                      : 'bg-slate-900/60 border-white/15 text-slate-400';
                const isBusy = busyStartup === key;
                return (
                  <div key={idx} className={`chrono-list-row chrono-well p-3 rounded-xl flex items-center justify-between gap-2 ${isChecked ? 'border-[#ff5500]/55' : ''} ${!isEnabled && !isDelayed ? 'opacity-75' : ''}`}>
                    <button
                      type="button"
                      onClick={() => setSelectedStartupKeys((prev) => {
                        const next = new Set(prev);
                        if (next.has(key)) next.delete(key);
                        else next.add(key);
                        return next;
                      })}
                      aria-label={`Select startup ${item.Name}`}
                      className="text-[#ff5500] shrink-0 cursor-pointer"
                    >
                      {isChecked ? <CheckSquare className="w-4 h-4 text-[#ff5500]" /> : <Square className="w-4 h-4 text-slate-600" />}
                    </button>
                    <div className="truncate pr-2 space-y-0.5 flex-1 min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="text-xs font-bold text-white tracking-wide truncate">{item.Name}</span>
                        <span className={`text-[9px] font-mono font-bold px-1.5 py-0.5 rounded border shrink-0 ${
                          isDelayed
                            ? 'bg-cyan-950/60 border-cyan-500/40 text-cyan-300'
                            : isEnabled
                              ? 'bg-emerald-950/60 border-emerald-500/35 text-emerald-300'
                              : 'bg-slate-900/80 border-slate-600/40 text-slate-400'
                        }`}>
                          {isDelayed ? `DELAYED +${item.DelayedSeconds}s` : isEnabled ? 'ENABLED' : 'DISABLED'}
                        </span>
                        <span
                          title={item.BootImpactReason || `Estimated ${impact} boot impact`}
                          className={`text-[9px] font-mono font-bold px-1.5 py-0.5 rounded border shrink-0 ${impactClasses}`}
                        >
                          {impact.toUpperCase()} IMPACT
                        </span>
                      </div>
                      <div className="text-[10px] text-slate-500 font-mono truncate">{item.Command}</div>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => handleToggleDelayedStartup(item)}
                        disabled={isBusy}
                        title={isDelayed ? 'Cancel delayed logon task and restore immediate startup' : 'Delay this startup app by +45 seconds after logon via Task Scheduler'}
                        className={`px-2 py-1 rounded-lg text-[10px] font-mono font-bold border transition cursor-pointer disabled:opacity-50 ${
                          isDelayed
                            ? 'bg-cyan-950/60 border-cyan-500/45 text-cyan-300 hover:bg-cyan-900/60'
                            : 'chrono-btn-subtle text-slate-300 hover:text-white'
                        }`}
                      >
                        {isBusy ? '...' : isDelayed ? 'INSTANT' : '+45s DELAY'}
                      </button>

                      <button
                        type="button"
                        onClick={() => handleToggleStartupEnabled(item)}
                        disabled={isBusy}
                        title={isEnabled ? 'Disable via Windows StartupApproved (reversible)' : 'Re-enable via Windows StartupApproved'}
                        className={`px-2.5 py-1 rounded-lg text-[10px] font-mono font-bold border transition cursor-pointer disabled:opacity-50 ${
                          isEnabled
                            ? 'bg-amber-950/50 border-amber-500/40 text-amber-300 hover:bg-amber-900/60'
                            : 'bg-emerald-950/50 border-emerald-500/40 text-emerald-300 hover:bg-emerald-900/60'
                        }`}
                      >
                        {isBusy ? '...' : isEnabled ? 'DISABLE' : 'ENABLE'}
                      </button>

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
                    </div>
                  </div>
                );
              })
            )}
          </div>

          <StickyActionBar
            selectedCount={selectedStartupKeys.size}
            totalCount={startupItems.length}
            selectionLabel="startup apps selected"
            onSelectAll={startupItems.length > 0 ? () => setSelectedStartupKeys(new Set(startupItems.map((i) => i.Path || i.Name))) : undefined}
            onClear={() => setSelectedStartupKeys(new Set())}
            primaryAction={{
              label: busyStartup ? 'REMOVING...' : 'REMOVE SELECTED',
              onClick: handleRemoveSelectedStartup,
              disabled: Boolean(busyStartup) || selectedStartupKeys.size === 0,
              icon: <Trash2 className="w-3.5 h-3.5" />
            }}
          />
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

                <div className="shrink-0">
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
