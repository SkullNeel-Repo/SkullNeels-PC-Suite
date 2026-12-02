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
  backendLabel = 'WebGPU',
  compact = false,
  reducedMotion = false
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

  return (
    <div className="pointer-events-none absolute inset-0 flex flex-col justify-between p-3 sm:p-3.5 z-10">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <span
            className="w-2 h-2 rounded-full shrink-0"
            style={{
              backgroundColor: isSettling ? 'var(--th-secondary)' : 'var(--th-accent)',
              boxShadow: `0 0 10px ${isSettling ? 'var(--th-secondary)' : 'var(--th-accent)'}`
            }}
          />
          <span className="text-[10.5px] font-mono font-extrabold tracking-[0.14em] uppercase text-white truncate">
            {sceneMeta.name}
          </span>
        </div>
        <div className="flex items-center gap-1.5 shrink-0">
          <span className="px-2 py-0.5 rounded-full text-[9px] font-mono font-bold uppercase border border-white/15 bg-black/75 text-slate-200">
            {backendLabel}
          </span>
          <span
            className="px-2 py-0.5 rounded-full text-[9px] font-mono font-extrabold uppercase border bg-black/80"
            style={{
              borderColor: isSettling ? 'var(--th-secondary)' : 'var(--th-accent)',
              color: isSettling ? 'var(--th-secondary)' : 'var(--th-accent)'
            }}
          >
            {isSettling ? 'LOCKED' : (statusLabel || sceneMeta.badge)}
          </span>
        </div>
      </div>

      <div className="flex items-end justify-between gap-3">
        {!compact && (
          <div className="text-[10px] font-mono text-slate-300/90 max-w-[62%] truncate bg-black/55 px-2 py-1 rounded-lg border border-white/10">
            {statusLabel || sceneMeta.description}
          </div>
        )}

        <div className="ml-auto flex items-baseline gap-1.5 bg-black/78 px-2.5 py-1 rounded-xl border border-white/12">
          <span className="text-[9.5px] font-mono uppercase tracking-wider text-slate-400">
            {resolvedLabel}
          </span>
          <span className="text-base sm:text-lg font-black font-mono tabular-nums text-white leading-none">
            {animatedText}
          </span>
          <span
            className="text-[10.5px] font-mono font-bold"
            style={{ color: isSettling ? 'var(--th-secondary)' : 'var(--th-accent)' }}
          >
            {resolvedUnit}
          </span>
        </div>
      </div>
    </div>
  );
}
