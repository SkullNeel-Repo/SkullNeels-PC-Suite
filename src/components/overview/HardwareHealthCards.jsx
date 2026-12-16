import React, { useState, useEffect, useCallback } from 'react';
import {
  CheckCircle2,
  Zap,
  ArrowUpRight,
  RefreshCw
} from 'lucide-react';
import Icon3D from '../Icon3D';

function getBatteryTone(grade) {
  if (grade === 'Excellent' || grade === 'Good') return 'keep';
  if (grade === 'Fair') return 'warning';
  if (grade === 'Replace Soon' || grade === 'Degraded') return 'danger';
  return 'info';
}

export default function HardwareHealthCards({ onSelectTab }) {
  const [batteryData, setBatteryData] = useState(null);
  const [powerPlans, setPowerPlans] = useState([]);
  const [switchingGuid, setSwitchingGuid] = useState(null);
  const [powerFeedback, setPowerFeedback] = useState('');
  const [loading, setLoading] = useState(true);

  const loadHealth = useCallback(async (force = false) => {
    setLoading(true);
    try {
      const [batt, plansRes] = await Promise.all([
        window.electronAPI?.getBatteryHealth?.(force).catch(() => null),
        window.electronAPI?.listPowerPlans?.().catch(() => null)
      ]);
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

  return (
    <div className="space-y-5">
      {/* Battery Health & Windows Power Intelligence Card (SMART Drive Monitor lives canonically in SSD / NVMe SMART tab) */}
      <div className="chrono-plate rounded-2xl p-5 sm:p-6 space-y-4 flex flex-col justify-between">
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <Icon3D name="battery_health" size={24} active className="shrink-0" />
              <div className="min-w-0">
                <h3 className="text-sm font-mono font-extrabold uppercase tracking-wider text-white truncate">
                  Battery Health &amp; Power Plan Intelligence
                </h3>
                <p className="text-xs font-mono text-slate-300/90 mt-0.5">
                  Design vs Full-Charge Capacity · Instant Windows Power Plan Switcher
                </p>
              </div>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              {onSelectTab && (
                <button
                  type="button"
                  onClick={() => onSelectTab('smart')}
                  className="chrono-well hover:border-cyan-400/55 px-3 py-1.5 rounded-lg text-[10.5px] font-mono font-bold text-cyan-300 flex items-center gap-1 cursor-pointer"
                >
                  <span>SSD / NVMe SMART Monitor</span>
                  <ArrowUpRight className="w-3 h-3" />
                </button>
              )}
              <button
                type="button"
                onClick={() => loadHealth(true)}
                disabled={loading}
                className="chrono-well px-3 py-1.5 rounded-lg text-[10.5px] font-mono font-bold text-slate-200 flex items-center gap-1 cursor-pointer hover:border-slate-500/60 disabled:opacity-50"
              >
                <RefreshCw className={`w-3 h-3 ${loading ? 'animate-spin' : ''}`} />
                <span>RESCAN</span>
              </button>
              {batteryData?.wearGrade && (
                <span
                  className="safety-chip rounded-full border font-mono font-bold text-[10.5px] px-2.5 py-0.5 shrink-0"
                  data-chip-tone={getBatteryTone(batteryData.wearGrade)}
                >
                  {batteryData.hasBattery ? batteryData.wearGrade : 'AC DESKTOP'}
                </span>
              )}
            </div>
          </div>

          {!batteryData ? (
            <div className="chrono-well rounded-xl p-4 text-xs font-mono text-slate-300">
              {loading ? 'Reading ACPI battery telemetry...' : 'Battery telemetry unavailable.'}
            </div>
          ) : !batteryData.hasBattery ? (
            <div className="chrono-well rounded-xl p-4 space-y-1.5">
              <div className="flex items-center gap-2 text-sm font-bold text-white">
                <Zap className="w-4 h-4 text-emerald-400" />
                <span>{batteryData.statusLabel || 'Desktop / AC Power'}</span>
              </div>
              <p className="text-xs text-slate-300/90 leading-relaxed">
                {batteryData.advisory || 'No internal laptop battery detected. Power plan tuning runs unrestricted on AC mains.'}
              </p>
            </div>
          ) : (
            <div className="space-y-3.5">
              <div className="grid grid-cols-3 gap-3 font-mono tabular-nums">
                <div className="chrono-well rounded-xl p-3.5">
                  <div className="text-[10.5px] text-slate-400">HEALTH</div>
                  <div className="text-lg font-black text-white mt-0.5">
                    {batteryData.healthPercent != null ? `${batteryData.healthPercent}%` : 'N/A'}
                  </div>
                  <div className="text-[10.5px] text-slate-300/90">
                    Wear: {batteryData.wearPercent != null ? `${batteryData.wearPercent}%` : '--'}
                  </div>
                </div>
                <div className="chrono-well rounded-xl p-3.5">
                  <div className="text-[10.5px] text-slate-400">CYCLES</div>
                  <div className="text-lg font-black text-white mt-0.5">
                    {batteryData.cycleCount != null ? batteryData.cycleCount : 'N/A'}
                  </div>
                  <div className="text-[10.5px] text-slate-300/90">{batteryData.chemistry || 'Li-Ion'}</div>
                </div>
                <div className="chrono-well rounded-xl p-3.5">
                  <div className="text-[10.5px] text-slate-400">CHARGE</div>
                  <div className="text-lg font-black text-white mt-0.5">
                    {batteryData.chargePercent != null ? `${batteryData.chargePercent}%` : 'N/A'}
                  </div>
                  <div className="text-[10.5px] text-slate-300/90 truncate">{batteryData.statusLabel || 'Active'}</div>
                </div>
              </div>

              <div className="chrono-well rounded-xl p-3.5 space-y-2 font-mono text-xs tabular-nums">
                <div className="flex justify-between">
                  <span className="text-slate-300">Design Capacity</span>
                  <span className="text-white font-bold">
                    {batteryData.designCapacityMwh ? `${batteryData.designCapacityMwh.toLocaleString()} mWh` : 'N/A'}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-300">Current Full Charge</span>
                  <span className="text-emerald-300 font-bold">
                    {batteryData.fullChargeCapacityMwh ? `${batteryData.fullChargeCapacityMwh.toLocaleString()} mWh` : 'N/A'}
                  </span>
                </div>
              </div>

              {batteryData.advisory && (
                <p className="text-xs text-slate-300/90 leading-relaxed">{batteryData.advisory}</p>
              )}
            </div>
          )}

          {/* Live Windows Power Plan Quick-Switcher */}
          {powerPlans.length > 0 && (
            <div className="chrono-well rounded-xl p-4 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[10px] font-mono font-bold uppercase tracking-wider text-slate-400">
                  Windows Power Plan Switcher
                </span>
                <span className="text-[10px] font-mono text-cyan-300">powercfg /setactive</span>
              </div>
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-2">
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

