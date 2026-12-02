import React, { lazy, Suspense, useEffect, useRef, useState } from 'react';
import { SETTLE_DURATION_MS, resolveActionStageType } from '../utils/actionStageRegistry.mjs';
import { useTheme } from '../context/ThemeContext';
import ActionStageLiteFallback from './ActionStageLiteFallback';

const LazyActionStage3D = lazy(() => import('./ActionStage3D'));

/**
 * Zero-VRAM Action Stage Host:
 * - Mounts ActionStage3D STRICTLY while `active` or during the 1.2s completion settle.
 * - Immediately tears down when `visualSleep` is true (tray/minimized/d3dFullscreen) or `visualMode === 'reduced_motion'`.
 * - In `lite` mode, renders pure CSS 3D fallback without loading the `vendor-3d` chunk.
 */
export default function ActionStageHost({
  active = false,
  actionType = 'clean',
  iconName = '',
  title = '',
  mode = '',
  items = [],
  progressPct = 0,
  speedMbps = 0,
  stage = 'running',
  outcomeCode = '',
  metricValue = null,
  metricUnit = '',
  metricLabel = '',
  metricDecimals = 0,
  statusLabel = '',
  compact = false,
  className = ''
}) {
  const { effectiveVisualMode, visualSleep } = useTheme();
  const [stagePhase, setStagePhase] = useState(active ? 'running' : 'idle');
  const prevActiveRef = useRef(active);
  const settleTimerRef = useRef(null);

  useEffect(() => {
    const clearSettle = () => {
      if (settleTimerRef.current) {
        clearTimeout(settleTimerRef.current);
        settleTimerRef.current = null;
      }
    };

    if (visualSleep || effectiveVisualMode === 'reduced_motion') {
      clearSettle();
      setStagePhase('idle');
      prevActiveRef.current = active;
      return undefined;
    }

    if (active) {
      clearSettle();
      setStagePhase('running');
    } else if (prevActiveRef.current && !active) {
      setStagePhase('settling');
      clearSettle();
      settleTimerRef.current = setTimeout(() => {
        settleTimerRef.current = null;
        setStagePhase('idle');
      }, SETTLE_DURATION_MS);
    }

    prevActiveRef.current = active;
    return clearSettle;
  }, [active, visualSleep, effectiveVisualMode]);

  if (visualSleep || effectiveVisualMode === 'reduced_motion' || stagePhase === 'idle') {
    return null;
  }

  const resolvedType = resolveActionStageType({ actionType, iconName, title, mode, items });

  if (effectiveVisualMode === 'lite') {
    return (
      <ActionStageLiteFallback
        actionType={resolvedType}
        phase={stagePhase}
        progressPct={progressPct}
        metricValue={metricValue}
        metricUnit={metricUnit}
        metricLabel={metricLabel}
        metricDecimals={metricDecimals}
        statusLabel={statusLabel}
        compact={compact}
        className={className}
      />
    );
  }

  return (
    <Suspense
      fallback={
        <ActionStageLiteFallback
          actionType={resolvedType}
          phase={stagePhase}
          progressPct={progressPct}
          metricValue={metricValue}
          metricUnit={metricUnit}
          metricLabel={metricLabel}
          metricDecimals={metricDecimals}
          statusLabel={statusLabel}
          compact={compact}
          className={className}
        />
      }
    >
      <LazyActionStage3D
        actionType={resolvedType}
        phase={stagePhase}
        progressPct={progressPct}
        speedMbps={speedMbps}
        stage={stage}
        outcomeCode={outcomeCode}
        metricValue={metricValue}
        metricUnit={metricUnit}
        metricLabel={metricLabel}
        metricDecimals={metricDecimals}
        statusLabel={statusLabel}
        compact={compact}
        className={className}
      />
    </Suspense>
  );
}
