import React, { useState, useEffect, useCallback } from 'react';
import {
  Thermometer,
  RefreshCw,
  AlertTriangle,
  CheckCircle2,
  Zap,
  Clock
} from 'lucide-react';
import Icon3D from '../Icon3D';

function getDiskTone(grade) {
  if (grade === 'Healthy') return 'keep';
  if (grade === 'Warning') return 'warning';
  if (grade === 'Critical') return 'danger';
  return 'info';
}

function getBatteryTone(grade) {
  if (grade === 'Excellent' || grade === 'Good') return 'keep';
  if (grade === 'Fair') return 'warning';
  if (grade === 'Replace Soon' || grade === 'Degraded') return 'danger';
  return 'info';
}

export default function HardwareHealthCards() {
  const [smartData, setSmartData] = useState(null);
  const [batteryData, setBatteryData] = useState(null);
  const [powerPlans, setPowerPlans] = useState([]);
  const [switchingGuid, setSwitchingGuid] = useState(null);
  const [powerFeedback, setPowerFeedback] = useState('');
  const [loading, setLoading] = useState(true);

  const loadHealth = useCallback(async (force = false) => {
    setLoading(true);
    try {
      const [smart, batt, plansRes] = await Promise.all([
        window.electronAPI?.getDiskSmartHealth?.(force).catch(() => null),
        window.electronAPI?.getBatteryHealth?.(force).catch(() => null),
        window.electronAPI?.listPowerPlans?.().catch(() => null)
      ]);
      if (smart) setSmartData(smart);
      if (batt) setBatteryData(batt);
      if (plansRes?.ok && Array.isArray(plansRes.plans)) {
        setPowerPlans(plansRes.plans);
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadHealth(false);
  }, [loadHealth]);

  const handleSwitchPowerPlan = async (guid, name) => {
    setSwitchingGuid(guid);
    setPowerFeedback('');
    try {
      const res = await window.electronAPI?.setActivePowerPlan?.(guid);
      if (res?.ok) {
        if (Array.isArray(res.plans)) setPowerPlans(res.plans);
        else setPowerPlans((prev) => prev.map((p) => ({ ...p, active: p.guid === guid })));
        setPowerFeedback(`Active Windows Power Plan switched to ${name}.`);
      } else {
        setPowerFeedback(res?.error || 'Could not switch power plan.');
      }
    } finally {
      setSwitchingGuid(null);
    }
  };

  const drives = Array.isArray(smartData?.drives) ? smartData.drives : [];

  return (
    <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
      {/* NVMe / SSD SMART Health & Wear Card */}
      <div className="chrono-plate rounded-2xl p-4 sm:p-5 space-y-3.5">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <Icon3D name="smart_drive" size={22} active className="shrink-0" />
            <div className="min-w-0">
              <h3 className="text-xs font-mono font-extrabold uppercase tracking-wider text-white truncate">
                NVMe / SSD SMART Health &amp; Wear Monitor
              </h3>
              <p className="text-[10px] font-mono text-slate-400">
                100% User-Mode Windows Storage Reliability · Early Failure Warnings
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => loadHealth(true)}
            disabled={loading}
            className="chrono-well px-2.5 py-1.5 rounded-lg text-[10px] font-mono font-bold text-slate-300 flex items-center gap-1 cursor-pointer hover:border-slate-500/60 disabled:opacity-50"
          >
            <RefreshCw className={`w-3 h-3 ${loading ? 'animate-spin' : ''}`} />
            <span>DEEP SCAN</span>
          </button>
        </div>

        {drives.length === 0 ? (
          <div className="chrono-well rounded-xl p-4 text-xs text-slate-400 font-mono">
            {loading ? 'Querying SMART storage reliability telemetry...' : 'No physical drive SMART counters exposed on this host.'}
          </div>
        ) : (
          <div className="space-y-2.5">
            {drives.map((drv, idx) => {
              const life = typeof drv.remainingLifePercent === 'number' ? drv.remainingLifePercent : null;
              const wear = typeof drv.wearPercent === 'number' ? drv.wearPercent : (life !== null ? 100 - life : null);
              const errors = (Number(drv.readErrorsTotal) || 0) + (Number(drv.writeErrorsTotal) || 0);
              const tempC = typeof drv.temperatureC === 'number' ? drv.temperatureC : null;
              const earlyWarnings = [];
              if (errors > 0) earlyWarnings.push(`${errors} media error(s) logged — back up files now.`);
              if (wear !== null && wear >= 70) earlyWarnings.push(`High flash wear (${wear}%) approaching rated TBW endurance.`);
              if (tempC !== null && tempC >= 65) earlyWarnings.push(`Elevated drive temperature (${tempC}°C) — check NVMe cooling.`);
              if (drv.grade === 'Critical') earlyWarnings.push('Windows Storage Reliability flagged degraded health.');

              return (
                <div key={drv.deviceId || `${drv.friendlyName}-${idx}`} className="chrono-well rounded-xl p-3 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <div className="text-xs font-bold text-white truncate" title={drv.friendlyName}>
                        {drv.friendlyName}
                      </div>
                      <div className="text-[10px] font-mono text-slate-400">
                        {drv.mediaType || 'Storage'} · {drv.busType || 'Bus N/A'} · {drv.sizeGB ? `${drv.sizeGB} GB` : 'Capacity N/A'}
                      </div>
                    </div>
                    <span
                      className="safety-chip rounded-full border font-mono font-bold text-[10px] px-2 py-0.5 shrink-0"
                      data-chip-tone={getDiskTone(drv.grade)}
                    >
                      {drv.grade || drv.healthStatus || 'Unknown'}
                    </span>
                  </div>

                  {life !== null && (
                    <div className="space-y-1">
                      <div className="flex items-center justify-between text-[10px] font-mono tabular-nums">
                        <span className="text-slate-400">DRIVE HEALTH / TBW LIFE REMAINING</span>
                        <span className="font-bold text-white">
                          {life}% <span className="text-slate-400">(Wear: {wear}%)</span>
                        </span>
                      </div>
                      <div className="h-1.5 rounded-full bg-slate-800/80 overflow-hidden">
                        <div
                          className={`h-full rounded-full transition-all duration-500 ${
                            life >= 70 ? 'bg-emerald-400' : life >= 35 ? 'bg-amber-400' : 'bg-rose-500'
                          }`}
                          style={{ width: `${Math.max(2, Math.min(100, life))}%` }}
                        />
                      </div>
                    </div>
                  )}

                  <div className="flex flex-wrap items-center gap-3 text-[10px] font-mono tabular-nums text-slate-300">
                    <span className={`inline-flex items-center gap-1 ${tempC !== null && tempC >= 65 ? 'text-rose-400 font-bold' : ''}`}>
                      <Thermometer className="w-3 h-3 text-[#ff661a]" />
                      {tempC != null ? `${tempC}°C (${tempC >= 70 ? 'Hot' : tempC >= 55 ? 'Warm' : 'Cool'})` : 'Temp N/A'}
                    </span>
                    <span className="inline-flex items-center gap-1">
                      <Clock className="w-3 h-3 text-cyan-400" />
                      {drv.powerOnHours != null ? `${Number(drv.powerOnHours).toLocaleString()} hrs` : 'Hours N/A'}
                    </span>
                    <span className={`inline-flex items-center gap-1 ${errors > 0 ? 'text-rose-400 font-bold' : 'text-emerald-400'}`}>
                      {errors > 0 ? <AlertTriangle className="w-3 h-3" /> : <CheckCircle2 className="w-3 h-3" />}
                      {errors} Media Error{errors === 1 ? '' : 's'}
                    </span>
                  </div>

                  {earlyWarnings.length > 0 && (
                    <div role="alert" className="rounded-lg px-2.5 py-2 border border-amber-400/45 bg-amber-950/50 text-amber-200 text-[10.5px] font-mono space-y-0.5">
                      <div className="font-bold flex items-center gap-1.5 text-amber-300">
                        <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                        <span>EARLY FAILURE ADVISORY</span>
                      </div>
                      {earlyWarnings.map((w, wi) => (
                        <div key={wi}>• {w}</div>
                      ))}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Battery Health & Windows Power Intelligence Card */}
      <div className="chrono-plate rounded-2xl p-4 sm:p-5 space-y-3.5 flex flex-col justify-between">
        <div className="space-y-3.5">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5 min-w-0">
              <Icon3D name="battery_health" size={22} active className="shrink-0" />
              <div className="min-w-0">
                <h3 className="text-xs font-mono font-extrabold uppercase tracking-wider text-white truncate">
                  Battery Health &amp; Power Plan Intelligence
                </h3>
                <p className="text-[10px] font-mono text-slate-400">
                  Design vs Full-Charge Capacity · Instant Windows Power Plan Switcher
                </p>
              </div>
            </div>
            {batteryData?.wearGrade && (
              <span
                className="safety-chip rounded-full border font-mono font-bold text-[10px] px-2 py-0.5 shrink-0"
                data-chip-tone={getBatteryTone(batteryData.wearGrade)}
              >
                {batteryData.hasBattery ? batteryData.wearGrade : 'AC DESKTOP'}
              </span>
            )}
          </div>

          {!batteryData ? (
            <div className="chrono-well rounded-xl p-4 text-xs font-mono text-slate-400">
              {loading ? 'Reading ACPI battery telemetry...' : 'Battery telemetry unavailable.'}
            </div>
          ) : !batteryData.hasBattery ? (
            <div className="chrono-well rounded-xl p-3.5 space-y-1.5">
              <div className="flex items-center gap-2 text-xs font-bold text-white">
                <Zap className="w-4 h-4 text-emerald-400" />
                <span>{batteryData.statusLabel || 'Desktop / AC Power'}</span>
              </div>
              <p className="text-xs text-slate-400 leading-relaxed">
                {batteryData.advisory || 'No internal laptop battery detected. Power plan tuning runs unrestricted on AC mains.'}
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              <div className="grid grid-cols-3 gap-2.5 font-mono tabular-nums">
                <div className="chrono-well rounded-xl p-3">
                  <div className="text-[10px] text-slate-400">HEALTH</div>
                  <div className="text-base font-black text-white mt-0.5">
                    {batteryData.healthPercent != null ? `${batteryData.healthPercent}%` : 'N/A'}
                  </div>
                  <div className="text-[10px] text-slate-400">
                    Wear: {batteryData.wearPercent != null ? `${batteryData.wearPercent}%` : '--'}
                  </div>
                </div>
                <div className="chrono-well rounded-xl p-3">
                  <div className="text-[10px] text-slate-400">CYCLES</div>
                  <div className="text-base font-black text-white mt-0.5">
                    {batteryData.cycleCount != null ? batteryData.cycleCount : 'N/A'}
                  </div>
                  <div className="text-[10px] text-slate-400">{batteryData.chemistry || 'Li-Ion'}</div>
                </div>
                <div className="chrono-well rounded-xl p-3">
                  <div className="text-[10px] text-slate-400">CHARGE</div>
                  <div className="text-base font-black text-white mt-0.5">
                    {batteryData.chargePercent != null ? `${batteryData.chargePercent}%` : 'N/A'}
                  </div>
                  <div className="text-[10px] text-slate-400 truncate">{batteryData.statusLabel || 'Active'}</div>
                </div>
              </div>

              <div className="chrono-well rounded-xl p-3 space-y-1.5 font-mono text-[11px] tabular-nums">
                <div className="flex justify-between">
                  <span className="text-slate-400">Design Capacity</span>
                  <span className="text-white font-bold">
                    {batteryData.designCapacityMwh ? `${batteryData.designCapacityMwh.toLocaleString()} mWh` : 'N/A'}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-400">Current Full Charge</span>
                  <span className="text-emerald-300 font-bold">
                    {batteryData.fullChargeCapacityMwh ? `${batteryData.fullChargeCapacityMwh.toLocaleString()} mWh` : 'N/A'}
                  </span>
                </div>
              </div>

              {batteryData.advisory && (
                <p className="text-xs text-slate-400 leading-relaxed">{batteryData.advisory}</p>
              )}
            </div>
          )}

          {/* Live Windows Power Plan Quick-Switcher (Also available in System Tray) */}
          {powerPlans.length > 0 && (
            <div className="chrono-well rounded-xl p-3 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[10px] font-mono font-bold uppercase tracking-wider text-slate-400">
                  Windows Power Plan Switcher (Also in Tray)
                </span>
                <span className="text-[10px] font-mono text-cyan-300">powercfg /setactive</span>
              </div>
              <div className="grid grid-cols-2 gap-2">
                {powerPlans.map((plan) => (
                  <button
                    key={plan.guid}
                    type="button"
                    disabled={switchingGuid !== null}
                    onClick={() => handleSwitchPowerPlan(plan.guid, plan.name)}
                    className={`px-2.5 py-2 rounded-lg text-left text-[11px] font-mono font-bold transition cursor-pointer border flex items-center justify-between gap-1.5 ${
                      plan.active
                        ? 'bg-emerald-950/60 border-emerald-400/60 text-emerald-200'
                        : 'bg-black/40 border-white/10 text-slate-300 hover:border-white/30 hover:text-white'
                    }`}
                  >
                    <span className="truncate">{plan.name}</span>
                    {plan.active && <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0" />}
                  </button>
                ))}
              </div>
              {powerFeedback && (
                <div className="text-[10.5px] font-mono text-emerald-300">{powerFeedback}</div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

