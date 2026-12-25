import React, { useState, useRef, useEffect } from 'react';
import { Zap, Check, Loader2, RefreshCw, Info } from 'lucide-react';
import { useActionModal } from '../context/ActionModalContext';
import SafetyTierBadge from './SafetyTierBadge';
import OptimizerInfoTooltip from './optimizer/OptimizerInfoTooltip';
import Icon3D from './Icon3D';
import ActionStageHost from './ActionStageHost';
import { useSafetyAndRig, getRamTrimRigGuidance } from '../hooks/useSafetyAndRig';

const STATIC_RAM_TICKS = Array.from({ length: 60 }, (_, idx) => {
  const isMajor = idx % 5 === 0;
  const rad = ((idx * 6 - 90) * Math.PI) / 180;
  const rOut = 47;
  const rIn = isMajor ? 42.5 : 44.5;
  return {
    x1: 50 + rOut * Math.cos(rad),
    y1: 50 + rOut * Math.sin(rad),
    x2: 50 + rIn * Math.cos(rad),
    y2: 50 + rIn * Math.sin(rad),
    isMajor
  };
});

export default React.memo(function CircularRamInstrument({ 
  sysStats, 
  onRefresh, 
  onLog,
  rigProfile: rigProfileProp = null,
  safety: safetyProp = null,
  title = "WORKING SET TELEMETRY",
  subtitle = "Directly forces Windows Memory Manager to trim idle working sets and cache pages."
}) {
  const { showToast } = useActionModal();
  const { rigProfile: hookRig, resolveSafety } = useSafetyAndRig();
  const activeRig = rigProfileProp || hookRig;
  const ramSafety = safetyProp || resolveSafety('ram_trim');
  const rigGuidance = getRamTrimRigGuidance(activeRig, sysStats);
  const [isFlushing, setIsFlushing] = useState(false);
  const [flushResult, setFlushResult] = useState(null);
  const [lastFreedMB, setLastFreedMB] = useState(null);
  const flushTimerRef = useRef(null);

  useEffect(() => {
    return () => {
      if (flushTimerRef.current) clearTimeout(flushTimerRef.current);
    };
  }, []);

  const ramPercent = sysStats?.memUsagePercent || 0;

  const handleFlush = async () => {
    if (isFlushing) return;
    setIsFlushing(true);
    setLastFreedMB(null);
    try {
      const res = await window.electronAPI?.flushRamWorkingSet?.();
      if (res && res.success) {
        if (typeof res.freedBytes === 'number' && res.freedBytes > 0) {
          setLastFreedMB(res.freedBytes / (1024 * 1024));
        }
        setFlushResult(`-${res.freedFormatted || 'Trimmed'}`);
        const msg = `Reclaimed ${res.freedFormatted || 'idle cached memory'}. Available memory: ${res.newFreeGB || sysStats?.freeMemGB || ''} GB.`;
        showToast?.({ title: 'RAM Working Set Trimmed', message: msg, type: 'success', statusLabel: 'COMPLETED' });
        if (onLog) {
          onLog({
            title: 'Kernel RAM Working Set Flush',
            type: 'success',
            message: msg
          });
        }
        if (onRefresh) onRefresh();
        if (flushTimerRef.current) clearTimeout(flushTimerRef.current);
        flushTimerRef.current = setTimeout(() => setFlushResult(null), 3500);
      } else {
        const err = res?.error || 'Windows Memory Manager did not free additional pages.';
        showToast?.({ title: 'RAM Trim Notice', message: err, type: 'warning' });
      }
    } catch (e) {
      showToast?.({ title: 'RAM Flush Failed', message: e.message, type: 'error', statusLabel: 'FAILED' });
      if (onLog) {
        onLog({ title: 'Flush Failed', type: 'error', message: e.message });
      }
    } finally {
      setIsFlushing(false);
    }
  };

  const getMeterColor = (pct) => {
    if (pct > 85) return '#ef4444'; // Red
    if (pct > 70) return '#f59e0b'; // Amber
    return 'var(--th-accent)';
  };

  const strokeColor = getMeterColor(ramPercent);

  return (
    <div className="chrono-plate rounded-[22px] p-6 relative overflow-hidden transition-all">
      {/* Subtle theme ambient halo */}
      <div
        className="absolute -top-12 -right-12 w-52 h-52 rounded-full blur-3xl pointer-events-none opacity-20"
        style={{ background: 'var(--th-accent)' }}
      />

      <div className="flex flex-col md:flex-row md:items-center justify-between gap-6 relative z-10">
        
        {/* Left: Machined Stainless Bezel Chrono Dial + Ticks */}
        <div className="flex items-center space-x-6">
          <div className="relative w-32 h-32 flex items-center justify-center shrink-0">
            <div className="absolute inset-0 rounded-full chrono-bezel-ring p-[8px]">
              <div className="w-full h-full rounded-full bg-gradient-to-b from-[#0b0e14] to-[#07090d] shadow-[inset_0_4px_12px_rgba(0,0,0,0.95)]" />
            </div>

            <svg viewBox="0 0 100 100" className="w-full h-full relative z-10 p-[9px]">
              <circle cx="50" cy="50" r="41" stroke="rgba(255,255,255,0.06)" strokeWidth="3.2" fill="none" />
              {STATIC_RAM_TICKS.map((t, idx) => (
                <line
                  key={idx}
                  x1={t.x1}
                  y1={t.y1}
                  x2={t.x2}
                  y2={t.y2}
                  stroke={t.isMajor ? 'rgba(226,232,240,0.55)' : 'rgba(148,163,184,0.28)'}
                  strokeWidth={t.isMajor ? '1.3' : '0.65'}
                />
              ))}
              <g transform="rotate(-90 50 50)">
                <circle
                  cx="50"
                  cy="50"
                  r="41"
                  stroke={strokeColor}
                  strokeWidth="4.4"
                  strokeDasharray={2 * Math.PI * 41}
                  strokeDashoffset={(2 * Math.PI * 41) - ((2 * Math.PI * 41) * (ramPercent / 100))}
                  strokeLinecap="round"
                  fill="none"
                  className="transition-all duration-700 ease-out"
                  style={{ filter: `drop-shadow(0 0 7px ${strokeColor})` }}
                />
              </g>
            </svg>

            {/* Raised Matte Center Cap */}
            <div className="chrono-dial-face absolute inset-[1.3rem] rounded-full bg-gradient-to-b from-[#171c26] to-[#0a0d13] border border-white/[0.08] shadow-[0_6px_14px_rgba(0,0,0,0.9),inset_0_1px_0_rgba(255,255,255,0.12)] flex flex-col items-center justify-center z-20 select-none">
              <span className="text-[9px] font-sans font-bold text-slate-300 tracking-[0.16em] uppercase">
                RAM
              </span>
              <span className="text-xl font-black text-white tracking-tight leading-none mt-0.5 font-sans">
                {ramPercent}%
              </span>
            </div>
          </div>

          {/* Telemetry Numbers & Label */}
          <div className="space-y-1.5">
            <div className="flex items-center space-x-2">
              <Icon3D name="ram" size={18} active={isFlushing} />
              <span className="text-[10px] font-mono font-bold text-cyan-400 tracking-widest uppercase">
                {title}
              </span>
              <span className="chrono-badge bg-[#ff5500]/15 text-[#ff5500] border border-[#ff5500]/40 font-mono text-[9px]">
                SAFE WORKINGSET API
              </span>
            </div>

            <div className="flex items-baseline space-x-2 font-mono">
              <span className="text-xl font-extrabold text-white tracking-tight">
                {sysStats?.usedMemGB || '0.0'}
              </span>
              <span className="text-sm font-semibold text-slate-500">
                / {sysStats?.totalMemGB || '0.0'} GB
              </span>
              <span className="text-xs font-mono text-emerald-400 font-bold ml-2">
                ({sysStats?.freeMemGB || '0.0'} GB Available)
              </span>
            </div>

            <p className="text-xs text-slate-400 font-sans max-w-md leading-relaxed">
              {subtitle}
            </p>

            <div className="safety-clarity-banner rounded-xl border px-3 py-2 max-w-xl space-y-1.5">
              <div className="flex items-start gap-2 text-[11px]">
                <Info className="w-3.5 h-3.5 text-cyan-400 shrink-0 mt-0.5" />
                <div>
                  <div className="safety-clarity-title font-bold">{rigGuidance.headline}</div>
                  <div className="safety-clarity-summary leading-snug mt-0.5">{rigGuidance.detail}</div>
                </div>
              </div>
              <SafetyTierBadge compact safety={ramSafety} onLog={onLog} showToast={showToast} />
            </div>

            {flushResult && (
              <div className="text-xs font-mono text-emerald-400 font-bold flex items-center space-x-1.5 pt-0.5 animate-in fade-in">
                <Check className="w-3.5 h-3.5" />
                <span>Working set trimmed! Reclaimed {flushResult} RAM.</span>
              </div>
            )}
          </div>
        </div>

        {/* Right: Tactile Knurled Mechanical Flush Button */}
        <div className="flex items-center space-x-2.5 shrink-0">
          <OptimizerInfoTooltip
            title="Trim Idle RAM Working Sets"
            safetyTier={ramPercent >= 70 ? 'safe_recommended' : 'optional'}
            recommendation="Best run before launching a heavy game or when RAM exceeds 70%. Never runs automatically during gameplay so active textures stay warm."
            osImpact={`Safely compacts idle background process working sets (typically reclaims 500 MB–2.5 GB of standby pages). Currently ${ramPercent}% RAM used (${sysStats?.freeMemGB || '0.0'} GB free).`}
            subsystem="Win32 EmptyWorkingSet / SetProcessWorkingSetSizeEx (user-mode)"
            reversibility="Non-destructive — Windows faults pages back automatically if an app needs them"
            compact={false}
          />
          {onRefresh && (
            <button
              onClick={onRefresh}
              title="Refresh Hardware Telemetry"
              className="p-3 rounded-xl chrono-btn-subtle text-slate-400 hover:text-white transition cursor-pointer"
            >
              <RefreshCw className="w-4 h-4" />
            </button>
          )}

          <button
            onClick={handleFlush}
            disabled={isFlushing}
            className={`min-w-[180px] px-5 py-3.5 rounded-xl font-mono text-xs font-extrabold tracking-wider uppercase transition flex items-center justify-center space-x-2.5 cursor-pointer shadow-lg select-none ${
              flushResult 
                ? 'bg-emerald-950/90 border border-emerald-500 text-emerald-300 shadow-[0_0_16px_rgba(16,185,129,0.35)]'
                : isFlushing
                ? 'bg-[#e04b00] text-white cursor-wait opacity-90'
                : 'bg-gradient-to-b from-[#ff6600] to-[#e64700] hover:from-[#ff771a] hover:to-[#f05000] text-white border-t border-white/25 border-b border-black/80 shadow-[0_4px_16px_rgba(255,85,0,0.5),inset_0_1px_0_rgba(255,255,255,0.25)] active:scale-95'
            }`}
          >
            {isFlushing ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                <span>TRIMMING SET...</span>
              </>
            ) : flushResult ? (
              <>
                <Check className="w-4 h-4 text-emerald-300" />
                <span>TRIMMED {flushResult}</span>
              </>
            ) : (
              <>
                <Zap className="w-4 h-4 fill-current" />
                <span>TRIM WORKING SET</span>
              </>
            )}
          </button>
        </div>

      </div>

      <ActionStageHost
        active={isFlushing}
        actionType="ram_trim"
        progressPct={isFlushing ? 62 : 100}
        metricValue={lastFreedMB !== null ? lastFreedMB : ramPercent}
        metricUnit={lastFreedMB !== null ? 'MB' : '%'}
        metricLabel={lastFreedMB !== null ? 'Reclaimed' : 'Memory Load'}
        metricDecimals={lastFreedMB !== null ? 1 : 0}
        statusLabel={isFlushing ? 'Compressing idle working-set pages...' : (flushResult || 'Working set compacted')}
        compact
        className="mt-4 relative z-10"
      />
    </div>
  );
});
