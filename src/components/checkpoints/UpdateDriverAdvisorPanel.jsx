import React, { useState, useEffect, useCallback } from 'react';
import {
  ShieldCheck,
  RefreshCw,
  AlertTriangle,
  CheckCircle2,
  Download
} from 'lucide-react';
import Icon3D from '../Icon3D';
import SafetyTierBadge from '../SafetyTierBadge';

function getAgeBadgeClasses(status) {
  if (status === 'Aging Driver') return 'bg-rose-950/70 text-rose-300 border-rose-500/45';
  if (status === 'Consider Updating') return 'bg-amber-950/60 text-amber-300 border-amber-500/45';
  if (status === 'Up to Date') return 'bg-emerald-950/60 text-emerald-300 border-emerald-500/45';
  return 'bg-slate-900/60 text-slate-400 border-white/15';
}

function formatDriverAge(drv) {
  if (Number.isFinite(drv?.ageDays)) {
    if (drv.ageDays < 60) return `${drv.ageDays}d old`;
    const months = Math.max(1, Math.round(drv.ageDays / 30.4375));
    return `${months} mo old`;
  }
  if (Number.isFinite(drv?.ageMonths)) {
    return `${Math.max(1, Math.round(drv.ageMonths))} mo old`;
  }
  return 'Unknown age';
}

export default function UpdateDriverAdvisorPanel({ onLog }) {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [filterAgingOnly, setFilterAgingOnly] = useState(false);

  const loadAdvisor = useCallback(async () => {
    setLoading(true);
    try {
      const res = await window.electronAPI?.getUpdateAndDriverAdvisor?.();
      if (res && typeof res === 'object') {
        setData(res);
        const agingCount = res.agingDriversCount ?? res.driverSummary?.aging ?? 0;
        const pendingCount = res.pendingUpdatesCount ?? res.pendingUpdates?.length ?? 0;
        onLog?.({
          title: 'Windows Update & Driver Audit Complete',
          type: 'info',
          message: `Status: ${res.overallStatus || 'Checked'} • ${agingCount} aging driver(s), ${pendingCount} pending update(s).`
        });
      }
    } catch (e) {
      setData({ success: false, error: e.message });
    } finally {
      setLoading(false);
    }
  }, [onLog]);

  useEffect(() => {
    loadAdvisor();
  }, [loadAdvisor]);

  const drivers = Array.isArray(data?.drivers) ? data.drivers : [];
  const visibleDrivers = filterAgingOnly
    ? drivers.filter((d) => d.status === 'Aging Driver' || d.status === 'Consider Updating')
    : drivers;
  const pendingUpdates = Array.isArray(data?.pendingUpdates) ? data.pendingUpdates : [];

  const hotfixId = data?.lastHotfixId || data?.lastHotFix?.hotFixId || 'Unknown';
  const hotfixDate = data?.lastHotfixDate || data?.lastHotFix?.installedOn || '';
  const hotfixAgeDays = data?.hotfixAgeDays ?? data?.lastHotFix?.ageDays ?? null;

  const agingCount = data?.agingDriversCount ?? data?.driverSummary?.aging ?? drivers.filter((d) => d.status === 'Aging Driver').length;
  const considerCount = data?.considerDriversCount ?? data?.driverSummary?.considerUpdating ?? drivers.filter((d) => d.status === 'Consider Updating').length;
  const upToDateCount = data?.upToDateDriversCount ?? data?.driverSummary?.upToDate ?? drivers.filter((d) => d.status === 'Up to Date').length;
  const totalDriversCount = data?.driversCount ?? data?.driverSummary?.total ?? drivers.length;

  const statusTone = data?.overallStatus === 'Up to Date'
    ? 'bg-emerald-950/60 text-emerald-300 border-emerald-500/45'
    : 'bg-amber-950/60 text-amber-300 border-amber-500/45';

  return (
    <div data-search-target="checkpoints-update-advisor" className="chrono-plate rounded-2xl p-4 sm:p-5 space-y-4 border-t border-t-emerald-400/40">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-white/[0.08] pb-3">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <Icon3D name="cpu_chip" size={22} active className="shrink-0" />
            <h3 className="text-xs font-extrabold text-white uppercase tracking-wider font-sans">
              Windows Update &amp; Driver Age Advisor
            </h3>
            {data?.overallStatus && (
              <span className={`text-[10px] font-mono font-bold px-2 py-0.5 rounded-full border ${statusTone}`}>
                {data.overallStatus.toUpperCase()}
              </span>
            )}
          </div>
          <p className="text-xs text-slate-400 mt-0.5">
            Read-only audit of GPU, Network, Storage, Audio &amp; Chipset driver ages plus Windows security patch currency. Never downloads unofficial drivers.
          </p>
        </div>

        <button
          type="button"
          onClick={loadAdvisor}
          disabled={loading}
          className="px-3.5 py-2 rounded-xl chrono-btn text-xs font-mono font-bold flex items-center gap-1.5 cursor-pointer shrink-0 disabled:opacity-50"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          <span>{loading ? 'AUDITING...' : 'RE-SCAN DRIVERS'}</span>
        </button>
      </div>

      <SafetyTierBadge
        variant="banner"
        title="Read-Only WMI/CIM Driver & Update Audit"
        safety={{
          tier: 'safe_recommended',
          plainSummary: 'Strictly read-only inspection via Win32_PnPSignedDriver, Get-HotFix, and Microsoft.Update.Session. Always download vendor drivers directly from NVIDIA, AMD, Intel, or Windows Update.',
          nativeMethod: 'Read-only WMI/CIM + Windows Update COM search (zero downloads or installs).'
        }}
      />

      {loading && !data ? (
        <div className="chrono-well rounded-xl p-8 text-center text-xs font-mono text-slate-400">
          Auditing signed hardware drivers and Windows Update patch age...
        </div>
      ) : data?.error ? (
        <div className="chrono-well rounded-xl p-4 border border-rose-500/40 text-xs font-mono text-rose-300">
          Driver &amp; Update advisor error: {data.error}
        </div>
      ) : (
        <div className="space-y-4">
          {/* Top KPI Summary */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3 font-mono">
            <div className="chrono-well rounded-xl p-3.5 space-y-1">
              <div className="text-[10px] text-slate-400 uppercase flex items-center gap-1.5">
                <ShieldCheck className="w-3.5 h-3.5 text-emerald-400" />
                <span>Latest Security HotFix</span>
              </div>
              <div className="text-xs font-bold text-white">
                {hotfixId} {hotfixDate && hotfixDate !== 'Unknown' && hotfixDate !== 'N/A' ? `(${hotfixDate})` : ''}
              </div>
              <div className="text-[10.5px] text-slate-400">
                {hotfixAgeDays != null
                  ? `Installed ${hotfixAgeDays} day(s) ago`
                  : 'Install date unavailable'}
              </div>
            </div>

            <div className="chrono-well rounded-xl p-3.5 space-y-1">
              <div className="text-[10px] text-slate-400 uppercase flex items-center gap-1.5">
                <Download className="w-3.5 h-3.5 text-cyan-400" />
                <span>Pending Windows Updates</span>
              </div>
              <div className="text-xs font-bold text-white">
                {pendingUpdates.length} Pending Update(s)
              </div>
              <div className="text-[10.5px] text-slate-400">
                {pendingUpdates.length === 0
                  ? 'No pending security or cumulative updates detected.'
                  : 'Open Windows Update in Settings to install officially.'}
              </div>
            </div>

            <div className="chrono-well rounded-xl p-3.5 space-y-1">
              <div className="text-[10px] text-slate-400 uppercase flex items-center gap-1.5">
                <AlertTriangle className="w-3.5 h-3.5 text-amber-400" />
                <span>Driver Currency Summary</span>
              </div>
              <div className="text-xs font-bold text-white">
                {upToDateCount} Current • {considerCount} Consider • {agingCount} Aging
              </div>
              <div className="text-[10.5px] text-slate-400">
                Total audited core hardware drivers: <strong className="text-slate-200">{totalDriversCount}</strong>
              </div>
            </div>
          </div>

          {/* Pending Windows Updates List */}
          {pendingUpdates.length > 0 && (
            <div className="chrono-well rounded-xl p-3.5 space-y-2 font-mono text-xs">
              <div className="text-[10.5px] font-bold text-amber-300 uppercase">
                Pending Official Windows Updates
              </div>
              <div className="space-y-1.5">
                {pendingUpdates.map((u, idx) => (
                  <div key={`pu-${idx}`} className="flex flex-wrap items-center justify-between gap-2 bg-black/35 rounded-lg p-2 border border-white/[0.06]">
                    <span className="text-white truncate">{u.title}</span>
                    <div className="flex items-center gap-1.5 shrink-0">
                      {u.kb && (
                        <span className="text-[9.5px] px-1.5 py-0.5 rounded bg-black/50 text-cyan-300 border border-white/10">
                          {u.kb}
                        </span>
                      )}
                      {u.sizeMB > 0 && (
                        <span className="text-[9.5px] text-slate-400">
                          {u.sizeMB} MB
                        </span>
                      )}
                      <span
                        className={`text-[9.5px] px-2 py-0.5 rounded border ${
                          u.isSecurity
                            ? 'bg-rose-950/60 text-rose-300 border-rose-500/40'
                            : 'bg-amber-950/60 text-amber-300 border-amber-500/40'
                        }`}
                      >
                        {u.isSecurity ? 'SECURITY' : (u.severity || 'CUMULATIVE')}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Signed Driver Age Table */}
          <div className="chrono-well rounded-xl p-3.5 space-y-2.5 font-mono text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/[0.06] pb-2">
              <span className="text-[10.5px] font-bold text-white uppercase">
                Core Hardware Signed Drivers ({visibleDrivers.length})
              </span>
              <button
                type="button"
                onClick={() => setFilterAgingOnly((v) => !v)}
                aria-pressed={filterAgingOnly}
                className={`px-2.5 py-1 rounded-lg text-[10px] font-bold border transition cursor-pointer ${
                  filterAgingOnly
                    ? 'bg-amber-950/60 border-amber-500/45 text-amber-300'
                    : 'chrono-btn-subtle text-slate-300'
                }`}
              >
                {filterAgingOnly ? 'SHOWING AGING ONLY' : 'FILTER: AGING / CONSIDER'}
              </button>
            </div>

            {visibleDrivers.length === 0 ? (
              <div className="py-4 text-center text-emerald-300 flex items-center justify-center gap-2">
                <CheckCircle2 className="w-4 h-4" />
                <span>All inspected hardware drivers are within recommended age thresholds.</span>
              </div>
            ) : (
              <div className="space-y-2 max-h-72 overflow-y-auto pr-1">
                {visibleDrivers.map((drv, idx) => (
                  <div
                    key={`${drv.deviceName}-${idx}`}
                    className="bg-black/35 rounded-lg p-2.5 border border-white/[0.06] flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                  >
                    <div className="min-w-0 space-y-0.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-white font-bold truncate">{drv.deviceName}</span>
                        <span className="text-[9.5px] px-1.5 py-0.5 rounded bg-black/50 text-cyan-300 border border-white/10">
                          {drv.deviceClass}
                        </span>
                      </div>
                      <div className="text-[10px] text-slate-400">
                        Provider: <strong className="text-slate-200">{drv.provider}</strong> • Version: <strong className="text-slate-200">{drv.version}</strong> • Date: <strong className="text-slate-200">{drv.driverDate}</strong>
                      </div>
                    </div>
                    <div className="flex items-center gap-2 shrink-0 self-end sm:self-center">
                      <span className="text-[10px] text-slate-400">
                        {formatDriverAge(drv)}
                      </span>
                      <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full border ${getAgeBadgeClasses(drv.status)}`}>
                        {drv.status}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
