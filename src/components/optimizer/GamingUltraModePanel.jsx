import React, { useState, useEffect } from 'react';
import { Flame, Check, Loader2, BatteryWarning, RefreshCw, CheckCircle2, AlertTriangle, ShieldCheck } from 'lucide-react';
import Icon3D from '../Icon3D';
import SafetyTierBadge from '../SafetyTierBadge';
import OptimizerInfoTooltip from './OptimizerInfoTooltip';
import { useActionModal } from '../../context/ActionModalContext';
import { useSafetyAndRig, isLaptopRig, isOnBatteryRig } from '../../hooks/useSafetyAndRig';
import { getTabCache, patchTabCache } from '../../utils/tabDataCache';

const GAMING_CHECK_TOOLTIPS = {
  power_plan: {
    tier: 'safe_recommended',
    recommendation: 'Safe on AC power & desktops. Revert to Balanced on battery to preserve runtime and keep laptop fans quiet.',
    osImpact: 'Locks AC minimum processor state to 100% and eliminates core-parking latency spikes, smoothing 1% low frametimes by ~3–10%.'
  },
  mmcss_network: {
    tier: 'safe_recommended',
    recommendation: 'Recommended for online competitive gaming. Fully reversible to Windows defaults.',
    osImpact: 'Removes Windows multimedia packet throttling and minimizes background CPU reservation for lower packet jitter.'
  },
  mmcss_games: {
    tier: 'safe_recommended',
    recommendation: 'Safe and ideal for DirectX/Vulkan titles. Uses Microsoft’s native Multimedia Class Scheduler Service.',
    osImpact: 'Elevates GPU Priority to 8, CPU Priority to 6, and Scheduling Category to High for active game render threads.'
  },
  priority_control: {
    tier: 'safe_recommended',
    recommendation: 'Safe OS-wide foreground boost. Ideal for competitive low-latency input; reverts automatically on Restore Balanced.',
    osImpact: 'Uses short, fixed CPU time slices with high foreground boost to sharpen mouse and keyboard input consistency.'
  },
  game_dvr: {
    tier: 'safe_recommended',
    recommendation: 'Recommended unless you actively rely on Xbox Game Bar background shadow recording.',
    osImpact: 'Stops silent GPU encoder & VRAM background capture overhead while keeping native Windows Game Mode ON (+2–6% 1% lows).'
  },
  wsearch: {
    tier: 'optional',
    recommendation: 'Safe temporary pause during gaming. Automatically restarted when restoring Balanced mode so Start search stays fresh.',
    osImpact: 'Prevents surprise background NVMe/SSD file-indexing I/O bursts that cause mid-match texture-streaming hitches.'
  }
};

const safeText = (v, fallback = '') => {
  if (v === null || v === undefined || typeof v === 'object') return fallback;
  const s = String(v).trim();
  return s === '[object Object]' ? fallback : s;
};

const plainSystemText = (v, fallback = '') => {
  const s = safeText(v, fallback);
  if (!s) return fallback;
  return s
    .replace(/Win32PrioritySeparation\s*=\s*0x26\s*\(\s*38[^)]*\)/gi, 'High Foreground (Short Quantum)')
    .replace(/Win32PrioritySeparation\s*=\s*0x26/gi, 'High Foreground')
    .replace(/Win32PrioritySeparation\s*=\s*0x0?2\s*\(\s*2[^)]*\)/gi, 'Balanced (Windows Default)')
    .replace(/Win32PrioritySeparation\s*=\s*0x0?2/gi, 'Balanced')
    .replace(/Win32PrioritySeparation\s*=\s*0x[0-9a-f]+(?:\s*\([^)]*\))?/gi, 'Custom Foreground Priority')
    .replace(/NetworkThrottlingIndex\s*=\s*0xFFFFFFFF/gi, 'Packet Throttling Off')
    .replace(/\(?\b0x26\b\)?/gi, 'High Foreground')
    .replace(/\(?\b0x0?2\b\)?/gi, 'Balanced')
    .replace(/\(?\b0xFFFFFFFF\b\)?/gi, 'Disabled')
    .replace(/\s*\([0-9a-fA-F-]{36}\)\s*/g, '')
    .replace(/\s+/g, ' ')
    .trim();
};

export default function GamingUltraModePanel({ onLog, isAdmin }) {
  const { showToast } = useActionModal();
  const { rigProfile, refreshRigProfile, resolveSafety } = useSafetyAndRig();
  const isLaptop = isLaptopRig(rigProfile);
  const onBattery = isOnBatteryRig(rigProfile);
  const [gamingMode, setGamingMode] = useState(
    () => getTabCache('debloaters')?.gamingMode || { active: false, powerScheme: '', checks: [], verifiedCount: 0, totalChecks: 6 }
  );
  const [isToggling, setIsToggling] = useState(false);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [lastActionNote, setLastActionNote] = useState('');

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
    const unsub = window.electronAPI?.onGameWatcherStatus?.((next) => {
      if (next && next.transitionState === 'idle') {
        void loadGamingStatus(false);
      }
    });
    return () => {
      if (typeof unsub === 'function') unsub();
    };
  }, []);

  const handleToggleGamingMode = async () => {
    if (isToggling) return;
    setIsToggling(true);
    setLastActionNote('');
    const targetState = !gamingMode.active;
    onLog?.({
      title: `${targetState ? 'Engaging' : 'Restoring'} Gaming Ultra Mode`,
      type: 'info',
      message: targetState
        ? 'Applying Windows Power Plan, Foreground Scheduler Priority, MMCSS Network & Games GPU Priority, disabling Game DVR, enabling Game Mode, and pausing WSearch...'
        : 'Restoring prior Windows Power Plan, Foreground Scheduler Priority, MMCSS defaults, Game DVR state, and WSearch service...'
    });

    try {
      const res = await window.electronAPI?.setGamingUltraMode?.(targetState);
      const hasInlineStatus = res && typeof res === 'object' && Array.isArray(res.checks) && res.checks.length > 0;
      const status = hasInlineStatus
        ? res
        : await window.electronAPI?.getGamingUltraModeStatus?.();
      const mergedStatus = (status && typeof status === 'object')
        ? { ...gamingMode, ...status }
        : (res && typeof res === 'object' ? { ...gamingMode, ...res } : gamingMode);

      setGamingMode(mergedStatus);
      patchTabCache('debloaters', { gamingMode: mergedStatus });

      const reachedTarget = Boolean(res?.success) && Boolean(mergedStatus?.active) === targetState;
      if (reachedTarget) {
        const verifiedSummary = mergedStatus.totalChecks
          ? `${mergedStatus.verifiedCount}/${mergedStatus.totalChecks} OS checks verified`
          : 'OS read-back verified';
        const noteText = safeText(res?.note);
        if (noteText) setLastActionNote(noteText);
        const msg = targetState
          ? `Verified active (${verifiedSummary}). Power Plan: ${safeText(mergedStatus?.powerScheme || 'High/Ultimate Performance')}.${noteText ? ` ${noteText}` : ''}`
          : `Restored Windows baseline (${safeText(mergedStatus?.powerScheme || 'Balanced')}).`;
        onLog?.({
          title: `Gaming Ultra Mode ${targetState ? 'VERIFIED ACTIVE' : 'RESTORED'}`,
          type: 'success',
          message: msg
        });
        showToast?.({
          title: targetState ? 'Gaming Ultra Verified on OS' : 'Windows Baseline Restored',
          statusLabel: targetState ? 'VERIFIED' : 'REVERTED',
          type: targetState ? 'success' : 'info',
          message: msg
        });
      } else {
        const errMsg = safeText(res?.error) || "OS read-back did not verify Gaming Ultra changes — run SkullNeel's PC Suite as Administrator.";
        setLastActionNote(errMsg);
        onLog?.({ title: 'Gaming Ultra Verification Failed', type: 'error', message: errMsg });
        showToast?.({
          title: 'OS Verification Failed',
          statusLabel: 'UNVERIFIED',
          type: 'error',
          message: errMsg,
          requiresAdmin: !isAdmin
        });
      }
    } catch (e) {
      const errMsg = safeText(e?.message) || 'Unknown error toggling Gaming Ultra Mode';
      setLastActionNote(errMsg);
      onLog?.({ title: 'Gaming Mode Error', type: 'error', message: errMsg });
      showToast?.({
        title: 'Gaming Mode Error',
        statusLabel: 'ERROR',
        type: 'error',
        message: errMsg,
        requiresAdmin: !isAdmin
      });
    } finally {
      setIsToggling(false);
    }
  };

  const gamingSafety = resolveSafety('gaming_ultra');
  const checks = Array.isArray(gamingMode.checks) ? gamingMode.checks : [];
  const verifiedCount = Number.isFinite(Number(gamingMode.verifiedCount))
    ? Number(gamingMode.verifiedCount)
    : checks.filter((c) => c?.verified).length;
  const totalChecks = checks.length || Number(gamingMode.totalChecks) || 6;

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
                  {gamingMode.active ? `OS VERIFIED (${verifiedCount}/${totalChecks})` : 'STANDBY'}
                </span>
                {gamingMode.powerScheme && (
                  <span className="text-[10px] font-mono text-cyan-300 bg-cyan-950/50 border border-cyan-500/35 px-2 py-0.5 rounded-full">
                    Active OS Plan: {plainSystemText(gamingMode.powerScheme)}
                  </span>
                )}
              </div>

              <p className="text-xs text-slate-400 leading-relaxed font-sans max-w-2xl">
                Applies and reads back real Windows settings: activates Ultimate/High Performance (or verified 100% AC CPU state on Modern Standby), boosts Foreground Process Scheduler Priority (High Foreground), tunes MMCSS Network &amp; Games GPU/Thread priority, disables Game DVR capture, enables Game Mode, and pauses WSearch — 100% user-mode and anti-cheat safe.
              </p>

              {!isAdmin && (
                <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-amber-950/55 border border-amber-500/45 text-amber-200 text-[11px] font-mono">
                  <AlertTriangle className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                  <span>Standard user session: HKLM PriorityControl, MMCSS &amp; WSearch changes require Administrator privileges.</span>
                </div>
              )}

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
              <span>VERIFY OS</span>
            </button>

            <OptimizerInfoTooltip
              title="One-Click Gaming Ultra Mode"
              safetyTier={onBattery ? 'caution' : 'safe_recommended'}
              recommendation={onBattery
                ? 'On battery now — plug into AC power before engaging to prevent rapid battery drain and high fan noise.'
                : 'Safe on AC desktops & plugged-in laptops. Restores your exact prior Windows power plan, registry keys, and WSearch service in one click.'}
              osImpact="Simultaneously applies & verifies 6 real Windows subsystems: Power Plan (0% core parking), High Foreground Scheduler Priority, MMCSS Network & Games GPU Priority, Game DVR off / Game Mode on, and temporary WSearch pause."
              subsystem="powercfg + HKLM PriorityControl + MMCSS + GameConfigStore + WSearch"
              compact={false}
            />

            <button
              key={gamingMode.active ? 'gaming-ultra-restore' : 'gaming-ultra-engage'}
              type="button"
              onClick={handleToggleGamingMode}
              disabled={isToggling}
              className={`px-5 py-3 rounded-xl font-mono text-xs font-extrabold uppercase tracking-wider transition flex items-center gap-2 shrink-0 cursor-pointer ${
                gamingMode.active
                  ? 'bg-[#063b2a] border border-emerald-400/85 text-emerald-100 hover:bg-[#084f38] shadow-[0_6px_20px_-4px_rgba(16,185,129,0.35)]'
                  : 'chrono-btn'
              }`}
            >
              {isToggling ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>APPLYING &amp; VERIFYING...</span>
                </>
              ) : gamingMode.active ? (
                <>
                  <Check className="w-4 h-4 text-emerald-300" />
                  <span className="text-emerald-100">RESTORE BALANCED</span>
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

        {lastActionNote && (
          <div className="mt-4 chrono-well rounded-xl px-3.5 py-2.5 text-[11px] font-mono text-cyan-200 border border-cyan-500/30">
            {lastActionNote}
          </div>
        )}
      </div>

      {/* Live OS-Level Read-Back Verification Matrix */}
      <div className="chrono-plate rounded-2xl p-4 sm:p-5 space-y-3 border border-white/[0.08]">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/[0.08] pb-2.5">
          <div className="flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 text-[#22f3c4]" />
            <h4 className="text-xs font-extrabold uppercase tracking-wider text-white font-sans">
              Live Windows OS Read-Back Verification ({verifiedCount}/{totalChecks} Active)
            </h4>
          </div>
          <span className="text-[10px] font-mono text-slate-400">
            Read directly from powercfg, HKLM/HKCU Registry &amp; Service Control Manager
          </span>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 xl:grid-cols-3 gap-2.5 font-mono">
          {(checks.length > 0 ? checks : [
            { id: 'power_plan', label: 'Windows Power Plan & CPU Min State', verified: false, current: gamingMode.powerScheme || 'Not queried', target: 'Ultimate / High Performance (or AC Min CPU 100%)', location: 'powercfg /getactivescheme' },
            { id: 'priority_control', label: 'Foreground Process Scheduler Priority', verified: false, current: 'Balanced (Windows Default)', target: 'High Foreground (Short, Fixed)', location: 'Windows Priority Control' },
            { id: 'mmcss_network', label: 'MMCSS Network Throttling & Responsiveness', verified: false, current: 'Windows Default', target: 'Packet Throttling Off · Responsiveness 0%', location: 'Windows Multimedia Profile' },
            { id: 'mmcss_games', label: 'MMCSS Games GPU & Thread Priority', verified: false, current: 'Windows Default', target: 'GPU Priority 8 · Priority 6 · High Scheduling', location: 'Windows Game Scheduling' },
            { id: 'game_dvr', label: 'Background Game DVR Capture & Game Mode', verified: false, current: 'Click VERIFY OS to inspect', target: 'Game DVR Off · Game Mode On', location: 'Windows Game Config' },
            { id: 'wsearch', label: 'Windows Search Disk Indexer (WSearch)', verified: false, current: 'Click VERIFY OS to inspect', target: 'Paused while gaming', location: 'Service: WSearch' }
          ]).map((chk) => (
            <div
              key={chk.id}
              className={`chrono-well rounded-xl p-3 space-y-1.5 border ${
                chk.verified ? 'border-emerald-500/40' : 'border-white/[0.07]'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-bold text-white font-sans truncate">{chk.label}</span>
                <div className="flex items-center gap-1.5 shrink-0">
                  <OptimizerInfoTooltip
                    title={chk.label}
                    safetyTier={GAMING_CHECK_TOOLTIPS[chk.id]?.tier || 'safe_recommended'}
                    recommendation={GAMING_CHECK_TOOLTIPS[chk.id]?.recommendation || 'Reversible OS-level optimization verified via read-back.'}
                    osImpact={GAMING_CHECK_TOOLTIPS[chk.id]?.osImpact || `Target: ${safeText(chk.target)}`}
                    subsystem={safeText(chk.location)}
                  />
                  <span
                    className={`text-[9px] font-bold px-2 py-0.5 rounded-full border shrink-0 inline-flex items-center gap-1 ${
                      chk.verified
                        ? 'bg-emerald-950/75 border-emerald-500/50 text-emerald-300'
                        : 'bg-slate-900/75 border-white/10 text-slate-400'
                    }`}
                  >
                    {chk.verified && <CheckCircle2 className="w-2.5 h-2.5" />}
                    {chk.verified ? 'VERIFIED' : 'DEFAULT'}
                  </span>
                </div>
              </div>
              <div className="text-[10px] text-cyan-300 truncate" title={plainSystemText(chk.current, 'Unknown')}>
                OS Now: {plainSystemText(chk.current, 'Unknown')}
              </div>
              <div className="text-[9.5px] text-slate-400 truncate" title={plainSystemText(chk.target)}>
                Target: {plainSystemText(chk.target)}
              </div>
              <div className="text-[9px] text-slate-500 truncate">{safeText(chk.location)}</div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
