import React, { useState, useEffect, useCallback, useMemo, lazy, Suspense } from 'react';
const TrendHistoryCharts = lazy(() => import('../components/tools/TrendHistoryCharts'));
import {
  Thermometer,
  RefreshCw,
  AlertTriangle,
  CheckCircle2,
  Clock,
  HardDrive,
  ShieldAlert,
  ShieldCheck,
  Copy,
  Check,
  Activity
} from 'lucide-react';
import Icon3D from '../components/Icon3D';

function getHealthTone(lifePct, grade) {
  if (grade === 'Critical' || (lifePct !== null && lifePct < 35)) {
    return {
      chipTone: 'danger',
      barColor: '#ef4444',
      ringStroke: '#ef4444',
      textClass: 'text-rose-400',
      label: 'Critical'
    };
  }
  if (grade === 'Warning' || (lifePct !== null && lifePct < 70)) {
    return {
      chipTone: 'warning',
      barColor: '#f59e0b',
      ringStroke: '#f59e0b',
      textClass: 'text-amber-300',
      label: 'Warning'
    };
  }
  return {
    chipTone: 'keep',
    barColor: '#22c55e',
    ringStroke: '#22c55e',
    textClass: 'text-emerald-400',
    label: 'Healthy'
  };
}

function getTempTone(tempC) {
  if (tempC == null) return { color: '#94a3b8', label: 'Sensor N/A', badgeClass: 'text-slate-400' };
  if (tempC >= 70) return { color: '#ef4444', label: 'Hot — Throttling Risk', badgeClass: 'text-rose-400 font-bold' };
  if (tempC >= 60) return { color: '#f59e0b', label: 'Warm Under Load', badgeClass: 'text-amber-300 font-bold' };
  return { color: '#22c55e', label: 'Cool & Optimal', badgeClass: 'text-emerald-400' };
}

function estimateTbwStats(sizeGB, wearPercent) {
  if (!sizeGB || wearPercent == null) return null;
  // Industry-standard TLC NVMe/SSD endurance baseline (~600 TBW per 1 TB capacity)
  const ratedTbw = Math.max(150, Math.round((sizeGB / 1000) * 600));
  const estimatedWrittenTbw = Math.round(((ratedTbw * wearPercent) / 100) * 10) / 10;
  return { ratedTbw, estimatedWrittenTbw };
}

function buildEarlyFailureWarnings(drv) {
  const warnings = [];
  const life = typeof drv.remainingLifePercent === 'number' ? drv.remainingLifePercent : null;
  const wear = typeof drv.wearPercent === 'number' ? drv.wearPercent : (life !== null ? 100 - life : null);
  const errors = (Number(drv.readErrorsTotal) || 0) + (Number(drv.writeErrorsTotal) || 0);
  const tempC = typeof drv.temperatureC === 'number' ? drv.temperatureC : null;

  if (drv.grade === 'Critical' || /unhealthy|failed|degraded/i.test(String(drv.healthStatus || ''))) {
    warnings.push({
      severity: 'critical',
      title: 'Windows Storage Reliability Flagged Degraded Health',
      detail: 'Back up critical files immediately and prepare a replacement drive.'
    });
  }
  if (errors > 0) {
    warnings.push({
      severity: errors >= 5 ? 'critical' : 'warning',
      title: `${errors} S.M.A.R.T. Media Error${errors === 1 ? '' : 's'} Recorded`,
      detail: `Detected ${drv.readErrorsTotal || 0} read and ${drv.writeErrorsTotal || 0} write errors. Run backups and monitor for rising counts.`
    });
  }
  if (wear !== null && wear >= 85) {
    warnings.push({
      severity: 'critical',
      title: `Critical Flash Wear (${wear}% TBW Consumed)`,
      detail: `Only ${100 - wear}% endurance remains. Schedule SSD migration before write-lock protection triggers.`
    });
  } else if (wear !== null && wear >= 65) {
    warnings.push({
      severity: 'warning',
      title: `Elevated Flash Wear (${wear}% TBW Used)`,
      detail: `${100 - wear}% estimated rated write endurance remaining. Reduce unnecessary swap/capture writes on this volume.`
    });
  }
  if (tempC !== null && tempC >= 70) {
    warnings.push({
      severity: 'critical',
      title: `High NVMe / SSD Temperature (${tempC}°C)`,
      detail: 'Sustained temps above 70°C accelerate NAND degradation and cause PCIe thermal throttling. Inspect heatsink contact and case airflow.'
    });
  } else if (tempC !== null && tempC >= 60) {
    warnings.push({
      severity: 'warning',
      title: `Warm Drive Temperature (${tempC}°C)`,
      detail: 'Within rated operating ceiling, though sustained heavy writes could benefit from an M.2 thermal pad or improved intake airflow.'
    });
  }
  return warnings;
}

function HealthRingGauge({ pct, strokeColor }) {
  const safePct = pct == null ? 100 : Math.max(0, Math.min(100, Math.round(pct)));
  const r = 30;
  const circ = 2 * Math.PI * r;
  const dashOffset = circ * (1 - safePct / 100);

  return (
    <div className="relative w-[76px] h-[76px] shrink-0 flex items-center justify-center">
      <svg viewBox="0 0 76 76" className="w-full h-full -rotate-90">
        <circle
          cx="38"
          cy="38"
          r={r}
          fill="none"
          stroke="rgba(255,255,255,0.12)"
          strokeWidth="6"
        />
        <circle
          cx="38"
          cy="38"
          r={r}
          fill="none"
          stroke={strokeColor}
          strokeWidth="6"
          strokeLinecap="round"
          strokeDasharray={circ}
          strokeDashoffset={dashOffset}
          style={{ transition: 'stroke-dashoffset 400ms ease' }}
        />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center font-mono tabular-nums">
        <span className="text-sm font-black text-white leading-none">
          {pct == null ? 'N/A' : `${safePct}%`}
        </span>
        <span className="text-[8.5px] font-bold text-slate-400 uppercase mt-0.5">HEALTH</span>
      </div>
    </div>
  );
}

function CapacityProgressTrack({ label, pct, fillColor, rightLabel, ariaLabel }) {
  const safePct = Math.max(0, Math.min(100, Math.round(pct)));
  const freePct = 100 - safePct;

  return (
    <div className="space-y-1.5" title={`${label}: ${safePct}% filled · ${freePct}% available`}>
      <div className="flex items-center justify-between gap-2 text-[10.5px] font-mono tabular-nums">
        <span className="text-slate-400 font-bold uppercase tracking-wide">{label}</span>
        <span className="text-white font-bold">{rightLabel}</span>
      </div>
      <div
        role="progressbar"
        aria-label={ariaLabel || label}
        aria-valuenow={safePct}
        aria-valuemin={0}
        aria-valuemax={100}
        className="relative h-2.5 w-full rounded-full border border-white/25 overflow-hidden"
        style={{
          background: 'repeating-linear-gradient(90deg, rgba(255,255,255,0.11) 0px, rgba(255,255,255,0.11) 7px, rgba(6,10,18,0.85) 7px, rgba(6,10,18,0.85) 10px)'
        }}
      >
        <div
          className="h-full transition-[width] duration-300"
          style={{
            width: `${safePct}%`,
            backgroundColor: fillColor,
            borderRight: safePct > 0 && safePct < 100 ? '1.5px solid rgba(255,255,255,0.88)' : 'none',
            boxShadow: `0 0 8px ${fillColor}88`
          }}
        />
      </div>
    </div>
  );
}

export default function SmartHealthTab({ onLog }) {
  const [smartData, setSmartData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [filterMode, setFilterMode] = useState('all');
  const [copiedReport, setCopiedReport] = useState(false);

  const scanDrives = useCallback(async (force = false) => {
    setLoading(true);
    try {
      const res = await window.electronAPI?.getDiskSmartHealth?.(force);
      if (res) {
        setSmartData(res);
        if (force) {
          onLog?.({
            title: 'SMART Drive Health Scanned',
            type: 'success',
            message: `Inspected ${Array.isArray(res.drives) ? res.drives.length : 0} physical storage drive(s) via user-mode WMI/CIM reliability counters.`
          });
        }
      }
    } catch (err) {
      onLog?.({
        title: 'SMART Telemetry Warning',
        type: 'warning',
        message: err?.message || 'Could not query Windows Storage Reliability counters.'
      });
    } finally {
      setLoading(false);
    }
  }, [onLog]);

  useEffect(() => {
    scanDrives(false);
  }, [scanDrives]);

  const drives = useMemo(
    () => (Array.isArray(smartData?.drives) ? smartData.drives : []),
    [smartData]
  );

  const enrichedDrives = useMemo(
    () =>
      drives.map((drv) => ({
        ...drv,
        warnings: buildEarlyFailureWarnings(drv)
      })),
    [drives]
  );

  const fleetStats = useMemo(() => {
    const count = enrichedDrives.length;
    const healthValues = enrichedDrives
      .map((d) => (typeof d.remainingLifePercent === 'number' ? d.remainingLifePercent : null))
      .filter((v) => v !== null);
    const avgHealth =
      healthValues.length > 0
        ? Math.round(healthValues.reduce((sum, v) => sum + v, 0) / healthValues.length)
        : null;
    const temps = enrichedDrives
      .map((d) => (typeof d.temperatureC === 'number' ? d.temperatureC : null))
      .filter((v) => v !== null);
    const peakTemp = temps.length > 0 ? Math.max(...temps) : null;
    const totalWarnings = enrichedDrives.reduce((sum, d) => sum + d.warnings.length, 0);
    const nvmeCount = enrichedDrives.filter((d) => /nvme/i.test(`${d.mediaType} ${d.busType}`)).length;
    return { count, avgHealth, peakTemp, totalWarnings, nvmeCount };
  }, [enrichedDrives]);

  const visibleDrives = useMemo(() => {
    if (filterMode === 'nvme') {
      return enrichedDrives.filter((d) => /nvme/i.test(`${d.mediaType} ${d.busType}`));
    }
    if (filterMode === 'warnings') {
      return enrichedDrives.filter((d) => d.warnings.length > 0);
    }
    return enrichedDrives;
  }, [enrichedDrives, filterMode]);

  const handleCopyReport = useCallback(async () => {
    const payload = {
      generatedAt: new Date().toISOString(),
      capturedAt: smartData?.capturedAt || null,
      fleetSummary: fleetStats,
      drives: enrichedDrives.map((d) => ({
        friendlyName: d.friendlyName,
        mediaType: d.mediaType,
        busType: d.busType,
        sizeGB: d.sizeGB,
        remainingLifePercent: d.remainingLifePercent,
        wearPercent: d.wearPercent,
        temperatureC: d.temperatureC,
        powerOnHours: d.powerOnHours,
        readErrorsTotal: d.readErrorsTotal,
        writeErrorsTotal: d.writeErrorsTotal,
        grade: d.grade,
        warnings: d.warnings
      }))
    };
    try {
      await navigator.clipboard?.writeText?.(JSON.stringify(payload, null, 2));
      setCopiedReport(true);
      window.setTimeout(() => setCopiedReport(false), 2200);
    } catch {
      // Clipboard blocked in restricted context
    }
  }, [enrichedDrives, fleetStats, smartData]);

  return (
    <div data-smart-health-tab="true" className="w-full max-w-[104rem] mx-auto space-y-5 font-sans">
      {/* Header */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 border-b border-white/[0.08] pb-4">
        <div className="flex items-center space-x-3">
          <Icon3D name="smart_drive" size={34} active />
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-base font-extrabold text-white tracking-wider uppercase font-sans">
                SSD / NVMe S.M.A.R.T. Health &amp; Wear Monitor
              </h2>
              <span className="chrono-badge bg-emerald-500/15 text-emerald-300 border border-emerald-400/40 font-mono">
                100% USER-MODE WMI/CIM
              </span>
            </div>
            <p className="text-xs text-slate-400 mt-0.5">
              Real-time drive health percentages, TBW flash wear level, NVMe thermal telemetry, power-on hours, and predictive early failure warnings.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleCopyReport}
            disabled={enrichedDrives.length === 0}
            className="chrono-btn-subtle px-3 py-2 rounded-xl text-[11px] font-mono font-bold text-slate-200 flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
          >
            {copiedReport ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
            <span>{copiedReport ? 'COPIED JSON' : 'COPY REPORT'}</span>
          </button>
          <button
            type="button"
            onClick={() => scanDrives(true)}
            disabled={loading}
            className="chrono-btn px-3.5 py-2 rounded-xl text-[11px] font-mono font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>{loading ? 'SCANNING...' : 'DEEP SMART RESCAN'}</span>
          </button>
        </div>
      </div>

      {/* Fleet KPI Summary Strip */}
      <div className="grid grid-cols-2 xl:grid-cols-4 gap-3.5 font-mono tabular-nums">
        <div className="chrono-plate rounded-2xl p-4 space-y-1">
          <div className="flex items-center justify-between text-[10px] text-slate-400 font-bold uppercase tracking-wider">
            <span>Monitored Drives</span>
            <HardDrive className="w-4 h-4 text-cyan-300" />
          </div>
          <div className="text-2xl font-black text-white">{fleetStats.count}</div>
          <div className="text-[11px] text-slate-400">
            {fleetStats.nvmeCount} NVMe · {Math.max(0, fleetStats.count - fleetStats.nvmeCount)} SATA / Other
          </div>
        </div>

        <div className="chrono-plate rounded-2xl p-4 space-y-1">
          <div className="flex items-center justify-between text-[10px] text-slate-400 font-bold uppercase tracking-wider">
            <span>Fleet Avg Health</span>
            <Activity className="w-4 h-4 text-emerald-400" />
          </div>
          <div
            className={`text-2xl font-black ${
              fleetStats.avgHealth == null
                ? 'text-slate-300'
                : fleetStats.avgHealth >= 75
                  ? 'text-emerald-400'
                  : fleetStats.avgHealth >= 45
                    ? 'text-amber-300'
                    : 'text-rose-400'
            }`}
          >
            {fleetStats.avgHealth != null ? `${fleetStats.avgHealth}%` : '--'}
          </div>
          <div className="text-[11px] text-slate-400">Remaining rated flash life</div>
        </div>

        <div className="chrono-plate rounded-2xl p-4 space-y-1">
          <div className="flex items-center justify-between text-[10px] text-slate-400 font-bold uppercase tracking-wider">
            <span>Peak NVMe / SSD Temp</span>
            <Thermometer className="w-4 h-4 text-[#ff661a]" />
          </div>
          <div
            className={`text-2xl font-black ${
              fleetStats.peakTemp == null
                ? 'text-slate-300'
                : fleetStats.peakTemp >= 70
                  ? 'text-rose-400'
                  : fleetStats.peakTemp >= 60
                    ? 'text-amber-300'
                    : 'text-emerald-400'
            }`}
          >
            {fleetStats.peakTemp != null ? `${fleetStats.peakTemp}°C` : 'N/A'}
          </div>
          <div className="text-[11px] text-slate-400">{getTempTone(fleetStats.peakTemp).label}</div>
        </div>

        <div className="chrono-plate rounded-2xl p-4 space-y-1">
          <div className="flex items-center justify-between text-[10px] text-slate-400 font-bold uppercase tracking-wider">
            <span>Early Failure Alerts</span>
            {fleetStats.totalWarnings > 0 ? (
              <ShieldAlert className="w-4 h-4 text-amber-400" />
            ) : (
              <ShieldCheck className="w-4 h-4 text-emerald-400" />
            )}
          </div>
          <div
            className={`text-2xl font-black ${
              fleetStats.totalWarnings > 0 ? 'text-amber-300' : 'text-emerald-400'
            }`}
          >
            {fleetStats.totalWarnings}
          </div>
          <div className="text-[11px] text-slate-400">
            {fleetStats.totalWarnings > 0 ? 'Inspect flagged drive advisories' : 'Zero predictive failure flags'}
          </div>
        </div>
      </div>

      {/* Filter Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div role="tablist" aria-label="Filter SMART drives" className="chrono-well p-1.5 rounded-2xl border border-white/[0.08] flex flex-wrap items-center gap-1.5">
          {[
            { id: 'all', label: `All Physical Drives (${enrichedDrives.length})` },
            { id: 'nvme', label: `NVMe SSDs (${fleetStats.nvmeCount})` },
            { id: 'warnings', label: `Early Warnings (${enrichedDrives.filter((d) => d.warnings.length > 0).length})` }
          ].map((tab) => {
            const active = filterMode === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setFilterMode(tab.id)}
                className={`px-3 py-1.5 rounded-xl text-[11px] font-mono font-bold transition cursor-pointer ${
                  active ? 'chrono-btn' : 'text-slate-300 hover:text-white hover:bg-white/[0.06]'
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>
        {smartData?.capturedAt && (
          <span className="text-[10.5px] font-mono text-slate-400">
            Last S.M.A.R.T. poll: {new Date(smartData.capturedAt).toLocaleTimeString()}
          </span>
        )}
      </div>

      {/* Drive Cards Grid */}
      {loading && visibleDrives.length === 0 ? (
        <div className="chrono-plate rounded-2xl p-8 text-center text-xs font-mono text-slate-300">
          Querying Windows Storage Reliability &amp; NVMe S.M.A.R.T. counters...
        </div>
      ) : visibleDrives.length === 0 ? (
        <div className="chrono-plate rounded-2xl p-8 text-center space-y-2">
          <CheckCircle2 className="w-7 h-7 text-emerald-400 mx-auto" />
          <div className="text-sm font-bold text-white">
            {filterMode === 'warnings'
              ? 'No Early Failure Warnings Detected'
              : 'No Matching Physical Drives Found'}
          </div>
          <p className="text-xs text-slate-400">
            {filterMode === 'warnings'
              ? 'All monitored SSD and NVMe drives report healthy S.M.A.R.T. metrics.'
              : 'Click Deep SMART Rescan to refresh WMI/CIM physical disk reliability telemetry.'}
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
          {visibleDrives.map((drv, idx) => {
            const life = typeof drv.remainingLifePercent === 'number' ? drv.remainingLifePercent : null;
            const wear = typeof drv.wearPercent === 'number' ? drv.wearPercent : (life !== null ? 100 - life : null);
            const tempC = typeof drv.temperatureC === 'number' ? drv.temperatureC : null;
            const errors = (Number(drv.readErrorsTotal) || 0) + (Number(drv.writeErrorsTotal) || 0);
            const healthTone = getHealthTone(life, drv.grade);
            const tempTone = getTempTone(tempC);
            const tbw = estimateTbwStats(drv.sizeGB, wear);
            const activeDays =
              drv.powerOnHours != null ? (Number(drv.powerOnHours) / 24).toFixed(1) : null;
            const tempPct = tempC != null ? Math.min(100, Math.max(4, Math.round((tempC / 85) * 100))) : 0;

            return (
              <div
                key={drv.deviceId || `${drv.friendlyName}-${idx}`}
                data-smart-drive-card={drv.deviceId || idx}
                className="chrono-plate rounded-2xl p-4 sm:p-5 space-y-4 flex flex-col justify-between"
              >
                <div className="space-y-4">
                  {/* Drive Header + Health % Ring */}
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-center gap-3.5 min-w-0">
                      <HealthRingGauge pct={life} strokeColor={healthTone.ringStroke} />
                      <div className="min-w-0 space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <h3 className="text-sm font-extrabold text-white truncate" title={drv.friendlyName}>
                            {drv.friendlyName}
                          </h3>
                          <span
                            className="safety-chip rounded-full border font-mono font-bold text-[10px] px-2 py-0.5 shrink-0"
                            data-chip-tone={healthTone.chipTone}
                          >
                            {drv.grade || drv.healthStatus || 'Unknown'}
                          </span>
                        </div>
                        <div className="text-[11px] font-mono text-slate-400 flex flex-wrap items-center gap-2">
                          <span className="px-1.5 py-0.5 rounded bg-white/[0.06] text-cyan-200 font-bold">
                            {drv.mediaType || 'SSD'}
                          </span>
                          <span>{drv.busType || 'Bus N/A'}</span>
                          <span>·</span>
                          <span>{drv.sizeGB ? `${drv.sizeGB.toLocaleString()} GB` : 'Capacity N/A'}</span>
                          <span>·</span>
                          <span>Status: {drv.operationalStatus || 'OK'}</span>
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* TBW Wear Level + Temperature Capacity Bars */}
                  <div className="chrono-well rounded-xl p-3.5 space-y-3.5">
                    {wear !== null ? (
                      <CapacityProgressTrack
                        label="TBW Wear Level Consumed"
                        ariaLabel={`${drv.friendlyName} TBW wear level`}
                        pct={wear}
                        fillColor={wear >= 85 ? '#ef4444' : wear >= 65 ? '#f59e0b' : '#22c55e'}
                        rightLabel={
                          tbw
                            ? `${wear}% Used · ~${tbw.estimatedWrittenTbw} / ${tbw.ratedTbw} TBW (${life}% Left)`
                            : `${wear}% Used · ${life}% Remaining`
                        }
                      />
                    ) : (
                      <div className="text-[11px] font-mono text-slate-400">
                        TBW wear counter not exposed by this controller.
                      </div>
                    )}

                    <CapacityProgressTrack
                      label="NVMe / SSD Operating Temperature"
                      ariaLabel={`${drv.friendlyName} temperature`}
                      pct={tempPct}
                      fillColor={tempTone.color}
                      rightLabel={tempC != null ? `${tempC}°C · ${tempTone.label}` : 'Temp Sensor N/A'}
                    />
                  </div>

                  {/* Power-On Hours & Media Error Counters */}
                  <div className="grid grid-cols-3 gap-2.5 font-mono tabular-nums">
                    <div className="chrono-well rounded-xl p-2.5">
                      <div className="text-[9.5px] text-slate-400 uppercase flex items-center gap-1">
                        <Clock className="w-3 h-3 text-cyan-400" />
                        <span>Power-On Hours</span>
                      </div>
                      <div className="text-sm font-black text-white mt-0.5">
                        {drv.powerOnHours != null ? `${Number(drv.powerOnHours).toLocaleString()}h` : 'N/A'}
                      </div>
                      <div className="text-[9.5px] text-slate-400">
                        {activeDays != null ? `≈ ${activeDays} days` : 'Uptime N/A'}
                      </div>
                    </div>

                    <div className="chrono-well rounded-xl p-2.5">
                      <div className="text-[9.5px] text-slate-400 uppercase flex items-center gap-1">
                        <Thermometer className="w-3 h-3 text-[#ff661a]" />
                        <span>Thermal Zone</span>
                      </div>
                      <div className={`text-sm font-black mt-0.5 ${tempTone.badgeClass}`}>
                        {tempC != null ? `${tempC}°C` : 'N/A'}
                      </div>
                      <div className="text-[9.5px] text-slate-400 truncate">
                        {tempC != null ? (tempC >= 70 ? 'Thermal Limit' : tempC >= 60 ? 'Warm' : 'Nominal') : 'No Probe'}
                      </div>
                    </div>

                    <div className="chrono-well rounded-xl p-2.5">
                      <div className="text-[9.5px] text-slate-400 uppercase flex items-center gap-1">
                        {errors > 0 ? (
                          <AlertTriangle className="w-3 h-3 text-rose-400" />
                        ) : (
                          <CheckCircle2 className="w-3 h-3 text-emerald-400" />
                        )}
                        <span>Media Errors</span>
                      </div>
                      <div className={`text-sm font-black mt-0.5 ${errors > 0 ? 'text-rose-400' : 'text-emerald-400'}`}>
                        {errors}
                      </div>
                      <div className="text-[9.5px] text-slate-400">
                        R:{drv.readErrorsTotal || 0} · W:{drv.writeErrorsTotal || 0}
                      </div>
                    </div>
                  </div>
                </div>

                {/* Early Failure Warnings / Predictive Diagnostic Footer */}
                {drv.warnings.length > 0 ? (
                  <div
                    role="alert"
                    data-smart-warning="true"
                    className="rounded-xl p-3 border border-amber-400/50 bg-amber-950/45 space-y-2"
                  >
                    <div className="flex items-center gap-1.5 text-[11px] font-mono font-extrabold text-amber-300 uppercase tracking-wider">
                      <AlertTriangle className="w-4 h-4 shrink-0" />
                      <span>Early Failure Warning ({drv.warnings.length})</span>
                    </div>
                    <div className="space-y-1.5">
                      {drv.warnings.map((w, wi) => (
                        <div key={wi} className="text-[11px] leading-snug">
                          <span className={w.severity === 'critical' ? 'font-bold text-rose-300' : 'font-bold text-amber-200'}>
                            {w.title}:
                          </span>{' '}
                          <span className="text-slate-200">{w.detail}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                ) : (
                  <div className="rounded-xl px-3 py-2.5 border border-emerald-500/30 bg-emerald-950/25 flex items-center gap-2 text-[11px] font-mono text-emerald-300">
                    <CheckCircle2 className="w-4 h-4 shrink-0" />
                    <span>{drv.advisory || 'S.M.A.R.T. health optimal — zero media errors or wear anomalies detected.'}</span>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
      <Suspense fallback={null}>
        <TrendHistoryCharts />
      </Suspense>
    </div>
  );
}
