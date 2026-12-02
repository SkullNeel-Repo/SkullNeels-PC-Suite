import React from 'react';
import Icon3D from './Icon3D';
import { ActionStageOverlayHud } from './ActionStageCommon';
import { ACTION_STAGE_SCENES, resolveActionStageType } from '../utils/actionStageRegistry.mjs';

/**
 * Lightweight GPU-composited CSS 3D stage used in Lite visual mode, Suspense fallback,
 * or whenever WebGPU/WebGL2 contexts are unavailable. Allocates 0 MB 3D VRAM.
 */
export default function ActionStageLiteFallback({
  actionType = 'clean',
  phase = 'running',
  progressPct = 0,
  metricValue = null,
  metricUnit = '',
  metricLabel = '',
  metricDecimals = 0,
  statusLabel = '',
  compact = false,
  reducedMotion = false,
  className = ''
}) {
  const resolvedType = resolveActionStageType({ actionType });
  const sceneMeta = ACTION_STAGE_SCENES[resolvedType] || ACTION_STAGE_SCENES.clean;
  const isSettling = phase === 'settling' || phase === 'completed';

  return (
    <div
      data-stage-type={resolvedType}
      data-stage-backend="css-lite"
      className={`action-stage-oled relative w-full ${compact ? 'h-36' : 'h-44 sm:h-48'} rounded-2xl bg-black border border-white/[0.12] overflow-hidden select-none ${className}`}
    >
      {/* Radial OLED energy aura */}
      <div
        className="absolute inset-0 pointer-events-none opacity-35"
        style={{
          background: isSettling
            ? 'radial-gradient(circle at 50% 50%, color-mix(in srgb, var(--th-secondary) 32%, transparent), transparent 68%)'
            : 'radial-gradient(circle at 50% 50%, color-mix(in srgb, var(--th-accent) 34%, transparent), transparent 68%)'
        }}
      />

      {/* CSS 3D Mechanical Gyro Stage */}
      <div className="absolute inset-0 flex items-center justify-center pointer-events-none" style={{ perspective: '620px' }}>
        <div
          className={`relative flex items-center justify-center ${
            reducedMotion ? '' : (isSettling ? 'stage-lite-settle' : 'stage-lite-active')
          }`}
        >
          <div
            className="w-28 h-28 rounded-full border-2 opacity-65"
            style={{ borderColor: isSettling ? 'var(--th-secondary)' : 'var(--th-accent)' }}
          />
          <div
            className="absolute w-20 h-20 rounded-full border border-dashed opacity-70"
            style={{ borderColor: 'var(--th-secondary)' }}
          />
          <div className="relative z-10 flex items-center justify-center">
            <Icon3D name={sceneMeta.icon} size={compact ? 42 : 52} active />
          </div>
        </div>
      </div>

      <ActionStageOverlayHud
        actionType={resolvedType}
        phase={phase}
        progressPct={progressPct}
        metricValue={metricValue}
        metricUnit={metricUnit}
        metricLabel={metricLabel}
        metricDecimals={metricDecimals}
        statusLabel={statusLabel}
        backendLabel="CSS 3D LITE"
        compact={compact}
        reducedMotion={reducedMotion}
      />
    </div>
  );
}
