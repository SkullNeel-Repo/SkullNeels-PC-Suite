import React, { useEffect, useRef, useState } from 'react';
import { ACTION_STAGE_SCENES, resolveActionStageType } from '../utils/actionStageRegistry.mjs';

/**
 * Smoothly interpolates numeric readouts using compositor-friendly requestAnimationFrame
 * while honoring reduced-motion / visual-sleep modes cleanly.
 */
export function useAnimatedNumber(targetValue, { durationMs = 450, decimals = 0, immediate = false } = {}) {
  const numericTarget = Number.isFinite(Number(targetValue)) ? Number(targetValue) : 0;
  const [displayValue, setDisplayValue] = useState(numericTarget);
  const currentRef = useRef(numericTarget);

  useEffect(() => {
    if (immediate) {
      currentRef.current = numericTarget;
      setDisplayValue(numericTarget);
      return;
    }

    const startVal = currentRef.current;
    const delta = numericTarget - startVal;
    if (Math.abs(delta) < 0.0001) {
      currentRef.current = numericTarget;
      setDisplayValue(numericTarget);
      return;
    }

    let rafId = 0;
    const startTime = performance.now();
    const tick = (now) => {
      const elapsed = now - startTime;
      const t = Math.min(1, elapsed / Math.max(80, durationMs));
      const eased = 1 - Math.pow(1 - t, 3);
      const next = startVal + delta * eased;
      currentRef.current = next;
      setDisplayValue(next);
      if (t < 1) {
        rafId = requestAnimationFrame(tick);
      } else {
        currentRef.current = numericTarget;
        setDisplayValue(numericTarget);
      }
    };
    rafId = requestAnimationFrame(tick);
    return () => {
      if (rafId) cancelAnimationFrame(rafId);
    };
  }, [numericTarget, durationMs, immediate]);

  const factor = Math.pow(10, decimals);
  return (Math.round(displayValue * factor) / factor).toFixed(decimals);
}

export function readThemeStageColors() {
  if (typeof document === 'undefined') {
    return { accent: '#ff5500', secondary: '#22f3c4' };
  }
  try {
    const cs = getComputedStyle(document.documentElement);
    const accent = cs.getPropertyValue('--th-accent').trim() || '#ff5500';
    const secondary = cs.getPropertyValue('--th-secondary').trim() || '#22f3c4';
    return { accent, secondary };
  } catch {
    return { accent: '#ff5500', secondary: '#22f3c4' };
  }
}

export function ActionStageOverlayHud({
  actionType,
  phase = 'running',
  progressPct = 0,
  metricValue = null,
  metricUnit = '',
  metricLabel = '',
  metricDecimals = 0,
  statusLabel = '',
  compact = false,
  reducedMotion = false,
  isLight = false
}) {
  const sceneMeta = ACTION_STAGE_SCENES[resolveActionStageType({ actionType })] || ACTION_STAGE_SCENES.clean;
  const resolvedMetric = metricValue !== null && metricValue !== undefined ? Number(metricValue) : Number(progressPct || 0);
  const resolvedUnit = metricUnit || (metricValue !== null && metricValue !== undefined ? sceneMeta.metricUnit : '%');
  const resolvedLabel = metricLabel || (metricValue !== null && metricValue !== undefined ? sceneMeta.metricLabel : 'Progress');
  const animatedText = useAnimatedNumber(resolvedMetric, {
    durationMs: phase === 'settling' ? 520 : 280,
    decimals: metricDecimals,
    immediate: reducedMotion
  });

  const isSettling = phase === 'settling' || phase === 'completed';
  const clampedPct = isSettling ? 100 : Math.max(8, Math.min(100, Number(progressPct || 0)));
  const activeTone = isSettling ? 'var(--th-secondary)' : 'var(--th-accent)';

  const surfaceBg = isLight ? 'rgba(255, 255, 255, 0.88)' : 'rgba(9, 13, 22, 0.82)';
  const surfaceBorder = isLight ? 'rgba(15, 23, 42, 0.14)' : 'rgba(255, 255, 255, 0.12)';
  const primaryText = isLight ? '#0f172a' : '#f8fafc';
  const mutedText = isLight ? '#475569' : '#94a3b8';

  return (
    <div className="pointer-events-none absolute inset-0 flex flex-col justify-between p-3 sm:p-3.5 z-10">
      {/* Top Row: Clean Scene Title + Static Status Indicator (no raw WebGL telemetry pills, no backdrop-filter) */}
      <div className="flex items-center justify-between gap-2">
        <div
          className="flex items-center gap-2 min-w-0 px-2.5 py-1 rounded-lg border"
          style={{ backgroundColor: surfaceBg, borderColor: surfaceBorder }}
        >
          <span
            className="w-1.5 h-3 rounded-sm shrink-0"
            style={{ backgroundColor: activeTone }}
          />
          <span
            className="text-[10.5px] font-mono font-extrabold tracking-[0.14em] uppercase truncate"
            style={{ color: primaryText }}
          >
            {sceneMeta.name}
          </span>
        </div>

        <span
          className="px-2.5 py-1 rounded-lg text-[9.5px] font-mono font-extrabold uppercase tracking-[0.12em] border shrink-0"
          style={{
            backgroundColor: surfaceBg,
            borderColor: activeTone,
            color: activeTone
          }}
        >
          {isSettling ? 'COMPLETE' : (sceneMeta.badge || 'ACTIVE')}
        </span>
      </div>

      {/* Bottom Row: Activity Caption + Bold Tabular Metric Readout + Hairline Progress Track */}
      <div className="space-y-2">
        <div className="flex items-end justify-between gap-3">
          {!compact && (
            <div
              className="text-[10.5px] font-mono max-w-[60%] truncate px-2.5 py-1 rounded-lg border"
              style={{ backgroundColor: surfaceBg, borderColor: surfaceBorder, color: mutedText }}
            >
              {statusLabel || sceneMeta.description}
            </div>
          )}

          <div
            className="ml-auto flex items-baseline gap-1.5 px-3 py-1.5 rounded-xl border"
            style={{ backgroundColor: surfaceBg, borderColor: surfaceBorder }}
          >
            <span
              className="text-[9.5px] font-mono font-semibold uppercase tracking-wider"
              style={{ color: mutedText }}
            >
              {resolvedLabel}
            </span>
            <span
              className="text-base sm:text-lg font-black font-mono tabular-nums leading-none"
              style={{ color: primaryText }}
            >
              {animatedText}
            </span>
            <span
              className="text-[10.5px] font-mono font-bold"
              style={{ color: activeTone }}
            >
              {resolvedUnit}
            </span>
          </div>
        </div>

        {/* Sleek bottom progress hairline */}
        <div
          className="h-[3px] w-full rounded-full overflow-hidden"
          style={{ backgroundColor: isLight ? 'rgba(15,23,42,0.12)' : 'rgba(255,255,255,0.10)' }}
        >
          <div
            className="h-full rounded-full transition-all duration-300"
            style={{
              width: `${clampedPct}%`,
              background: 'linear-gradient(90deg, var(--th-accent), var(--th-secondary))'
            }}
          />
        </div>
      </div>
    </div>
  );
}
