import React, { useState, useEffect } from 'react';
import { Flame, Check, Loader2, BatteryWarning, RefreshCw } from 'lucide-react';
import Icon3D from '../Icon3D';
import SafetyTierBadge from '../SafetyTierBadge';
import { useActionModal } from '../../context/ActionModalContext';
import { useSafetyAndRig, isLaptopRig, isOnBatteryRig } from '../../hooks/useSafetyAndRig';
import { getTabCache, patchTabCache } from '../../utils/tabDataCache';

const safeText = (v, fallback = '') => {
  if (v === null || v === undefined || typeof v === 'object') return fallback;
  const s = String(v).trim();
  return s === '[object Object]' ? fallback : s;
};

export default function GamingUltraModePanel({ onLog }) {
  const { showToast } = useActionModal();
  const { rigProfile, refreshRigProfile, resolveSafety } = useSafetyAndRig();
  const isLaptop = isLaptopRig(rigProfile);
  const onBattery = isOnBatteryRig(rigProfile);
  const [gamingMode, setGamingMode] = useState(
    () => getTabCache('debloaters')?.gamingMode || { active: false, powerScheme: '' }
  );
  const [isToggling, setIsToggling] = useState(false);
  const [isRefreshing, setIsRefreshing] = useState(false);

  const loadGamingStatus = async (force = false) => {
    if (force) setIsRefreshing(true);
    try {
      const status = await window.electronAPI?.getGamingUltraModeStatus?.();
      if (status && typeof status === 'object') {
        setGamingMode(status);
        patchTabCache('debloaters', { gamingMode: status });
      }
      if (force) await refreshRigProfile();
    } catch {
      // ignore transient poll errors
    } finally {
      setIsRefreshing(false);
    }
  };

  useEffect(() => {
    loadGamingStatus(false);
  }, []);

  const handleToggleGamingMode = async () => {
    if (isToggling) return;
    setIsToggling(true);
    const targetState = !gamingMode.active;
    onLog?.({
      title: `${targetState ? 'Activating' : 'Deactivating'} Gaming Ultra Mode`,
      type: 'info',
      message: targetState
        ? 'Engaging 0% CPU core parking, disabling packet throttling, suspending background indexing, and trimming RAM...'
        : 'Restoring standard balanced power plan and background services...'
    });

    try {
      const res = await window.electronAPI?.setGamingUltraMode?.(targetState);
      const status = await window.electronAPI?.getGamingUltraModeStatus?.();
      if (status && typeof status === 'object') {
        setGamingMode(status);
        patchTabCache('debloaters', { gamingMode: status });
      }

      const reachedTarget = Boolean(res?.success) && (status ? Boolean(status.active) === targetState : true);
      if (reachedTarget) {
        setGamingMode((prev) => ({ ...prev, active: targetState }));
        const msg = targetState
          ? `Active power scheme: ${safeText(status?.powerScheme || 'Maximum Performance')}. Network throttling disabled and RAM trimmed.`
          : 'Balanced power scheme, network responsiveness, and background search indexer restored.';
        onLog?.({
          title: `Gaming Ultra Mode ${targetState ? 'ENGAGED' : 'RESTORED'}`,
          type: 'success',
          message: msg
        });
        showToast?.({
          title: targetState ? 'Gaming Ultra Mode Engaged' : 'Balanced Mode Restored',
          statusLabel: targetState ? 'ACTIVE' : 'REVERTED',
          type: targetState ? 'success' : 'info',
          message: msg
        });
      } else {
        const errMsg = safeText(res?.error) || "Could not verify Gaming Ultra Mode change (Run SkullNeel's PC Suite as Administrator).";
        onLog?.({ title: 'Gaming Mode Failed', type: 'error', message: errMsg });
        showToast?.({
          title: 'Gaming Ultra Mode Failed',
          statusLabel: 'FAILED',
          type: 'error',
          message: errMsg,
          requiresAdmin: true
        });
      }
    } catch (e) {
      const errMsg = safeText(e?.message) || 'Unknown error toggling Gaming Ultra Mode';
      onLog?.({ title: 'Gaming Mode Error', type: 'error', message: errMsg });
      showToast?.({
        title: 'Gaming Mode Error',
        statusLabel: 'ERROR',
        type: 'error',
        message: errMsg,
        requiresAdmin: true
      });
    } finally {
      setIsToggling(false);
    }
  };

  const gamingSafety = resolveSafety('gaming_ultra');

  return (
    <div className="space-y-4">
      <div
        data-search-target="gaming-ultra-panel"
        className={`chrono-plate rounded-2xl p-6 shadow-2xl border transition-all relative overflow-hidden ${
          gamingMode.active
            ? 'border-[#ff5500] shadow-[0_0_30px_rgba(255,85,0,0.22)]'
            : 'border-white/[0.08]'
        }`}
      >
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-5 relative z-10">
          <div className="flex items-start sm:items-center gap-4">
            <div
              className={`w-14 h-14 rounded-2xl flex items-center justify-center shrink-0 transition-all ${
                gamingMode.active
                  ? 'bg-[#ff5500]/18 border border-[#ff5500] shadow-[0_0_20px_rgba(255,85,0,0.32)]'
                  : 'chrono-well border border-white/[0.1]'
              }`}
            >
              <Icon3D name="gaming" size={32} active={gamingMode.active} />
            </div>

            <div className="space-y-2">
              <div className="flex flex-wrap items-center gap-2.5">
                <h3 className="text-sm font-extrabold text-white uppercase tracking-wider font-sans">
                  One-Click &ldquo;Gaming Ultra Mode&rdquo;
                </h3>
                <span
                  className={`text-[10px] font-mono font-bold px-2.5 py-0.5 rounded-full border ${
                    gamingMode.active
                      ? 'bg-emerald-950 text-emerald-300 border-emerald-500/60'
                      : 'bg-black/60 text-slate-400 border-white/10'
                  }`}
                >
                  {gamingMode.active ? 'ACTIVE & ENGAGED' : 'STANDBY'}
                </span>
                {gamingMode.powerScheme && (
                  <span className="text-[10px] font-mono text-cyan-300 bg-cyan-950/50 border border-cyan-500/35 px-2 py-0.5 rounded-full">
                    Plan: {safeText(gamingMode.powerScheme)}
                  </span>
                )}
              </div>

              <p className="text-xs text-slate-400 leading-relaxed font-sans max-w-2xl">
                Unlocks 0% CPU core parking (Ultimate Performance), pauses Windows Search disk indexing, disables background Game DVR capture, removes Network Gaming Throttling, and trims idle RAM working sets — 100% user-mode and anti-cheat safe.
              </p>

              {(isLaptop || onBattery) && (
                <div
                  className="safety-chip inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border font-sans text-[11px] font-semibold"
                  data-chip-tone="warning"
                >
                  <BatteryWarning className="w-3.5 h-3.5 shrink-0" />
                  <span>
                    {onBattery
                      ? 'On Battery Now: Gaming Ultra locks CPU clocks high and will drain battery rapidly & increase fan noise.'
                      : 'Laptop Detected: Keep plugged into AC power while Gaming Ultra Mode is active to avoid thermal/battery drain.'}
                  </span>
                </div>
              )}

              <SafetyTierBadge compact safety={gamingSafety} onLog={onLog} showToast={showToast} />
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={() => loadGamingStatus(true)}
              disabled={isRefreshing}
              className="px-3 py-2.5 rounded-xl chrono-btn-subtle text-xs font-mono font-bold text-slate-300 hover:text-white flex items-center gap-1.5 cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isRefreshing ? 'animate-spin text-[#ff5500]' : ''}`} />
              <span>CHECK</span>
            </button>

            <button
              type="button"
              onClick={handleToggleGamingMode}
              disabled={isToggling}
              className={`px-5 py-3 rounded-xl font-mono text-xs font-extrabold uppercase tracking-wider transition flex items-center gap-2 shrink-0 cursor-pointer ${
                gamingMode.active
                  ? 'bg-emerald-950/90 border border-emerald-500 text-emerald-300 hover:bg-emerald-900'
                  : 'chrono-btn'
              }`}
            >
              {isToggling ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>SWITCHING...</span>
                </>
              ) : gamingMode.active ? (
                <>
                  <Check className="w-4 h-4 text-emerald-400" />
                  <span>GAMING ULTRA: ENGAGED</span>
                </>
              ) : (
                <>
                  <Flame className="w-4 h-4 text-white fill-current" />
                  <span>ENGAGE GAMING ULTRA</span>
                </>
              )}
            </button>
          </div>
        </div>
      </div>

      {/* What Gaming Ultra Mode Tunes — Clear User-Mode Breakdown */}
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-3.5">
        {[
          {
            icon: 'cpu_chip',
            title: '0% CPU Core Parking',
            desc: 'Switches Windows power plan to High / Ultimate Performance so cores never stall during frame bursts.'
          },
          {
            icon: 'network',
            title: 'Zero Packet Throttling',
            desc: 'Clears Windows Multimedia Class Scheduler network throttling for lower online ping variance.'
          },
          {
            icon: 'ram',
            title: 'Pre-Launch RAM Trim',
            desc: 'Safely trims standby working sets before you enter a match — never touches active game processes.'
          },
          {
            icon: 'security',
            title: '100% Anti-Cheat Safe',
            desc: 'Zero kernel drivers, zero memory hooks, zero DLL injection. Fully reversible in one click.'
          }
        ].map((card) => (
          <div key={card.title} className="chrono-plate rounded-2xl p-4 space-y-2 border border-white/[0.06]">
            <div className="flex items-center gap-2.5">
              <Icon3D name={card.icon} size={20} active />
              <div className="text-xs font-extrabold uppercase tracking-wider text-white font-sans">
                {card.title}
              </div>
            </div>
            <p className="text-[11px] text-slate-400 leading-relaxed">{card.desc}</p>
          </div>
        ))}
      </div>
    </div>
  );
}
