import React from 'react';
import Icon3D from './Icon3D';
import { ActionStageOverlayHud } from './ActionStageCommon';
import { ACTION_STAGE_SCENES, resolveActionStageType } from '../utils/actionStageRegistry.mjs';

const HOROLOGY_TICKS = Array.from({ length: 36 }, (_, idx) => {
  const angle = (idx * 10 * Math.PI) / 180;
  const isMajor = idx % 3 === 0;
  const rOuter = 92;
  const rInner = isMajor ? 83 : 87.5;
  return {
    key: idx,
    isMajor,
    x1: (100 + Math.cos(angle) * rInner).toFixed(2),
    y1: (100 + Math.sin(angle) * rInner).toFixed(2),
    x2: (100 + Math.cos(angle) * rOuter).toFixed(2),
    y2: (100 + Math.sin(angle) * rOuter).toFixed(2)
  };
});

/**
 * Precision Horology GPU-composited CSS/SVG 3D stage used in Lite visual mode,
 * Suspense fallback, or whenever WebGPU/WebGL2 hardware contexts are unavailable.
 * Allocates 0 MB 3D VRAM.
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
  const clampedPct = Math.max(0, Math.min(100, Number(progressPct) || 0));
  const arcRadius = 74;
  const arcCircumference = 2 * Math.PI * arcRadius;
  const effectivePct = isSettling ? 100 : Math.max(12, clampedPct);
  const arcOffset = arcCircumference * (1 - effectivePct / 100);
  const activeStroke = isSettling ? 'var(--th-secondary)' : 'var(--th-accent)';

  return (
    <div
      data-stage-type={resolvedType}
      data-stage-backend="css-lite"
      className={`action-stage-oled relative w-full ${compact ? 'h-36' : 'h-44 sm:h-48'} rounded-2xl bg-[#04060a] border border-white/[0.13] overflow-hidden select-none shadow-[inset_0_1px_0_rgba(255,255,255,0.08),inset_0_0_34px_rgba(0,0,0,0.92)] ${className}`}
    >
      {/* Precision micro-dot architectural blueprint grid */}
      <div
        className="absolute inset-0 pointer-events-none opacity-35"
        style={{
          backgroundImage:
            'radial-gradient(rgba(255,255,255,0.14) 1px, transparent 1px)',
          backgroundSize: '18px 18px',
          maskImage: 'radial-gradient(ellipse 68% 72% at 50% 50%, black 20%, transparent 100%)',
          WebkitMaskImage: 'radial-gradient(ellipse 68% 72% at 50% 50%, black 20%, transparent 100%)'
        }}
      />

      {/* Ambient studio radial aura */}
      <div
        className="absolute inset-0 pointer-events-none transition-opacity duration-500"
        style={{
          opacity: isSettling ? 0.42 : 0.36,
          background: isSettling
            ? 'radial-gradient(circle at 50% 50%, color-mix(in srgb, var(--th-secondary) 34%, transparent), transparent 64%)'
            : 'radial-gradient(circle at 50% 50%, color-mix(in srgb, var(--th-accent) 34%, transparent), transparent 64%)'
        }}
      />

      {/* Machined Chronometer / Gyroscope 3D Stage */}
      <div className="absolute inset-0 flex items-center justify-center pointer-events-none" style={{ perspective: '680px' }}>
        <div
          className={`relative flex items-center justify-center ${
            compact ? 'w-32 h-32' : 'w-40 h-40'
          } ${reducedMotion ? '' : (isSettling ? 'stage-lite-settle' : 'stage-lite-active')}`}
        >
          {/* Lock-on completion sonar pulse */}
          {isSettling && !reducedMotion && (
            <span
              className="stage-lite-lock-burst absolute inset-3 rounded-full border-2 pointer-events-none"
              style={{ borderColor: 'var(--th-secondary)' }}
            />
          )}

          {/* Outer calibrated 36-tick machined bezel */}
          <svg
            viewBox="0 0 200 200"
            className={`absolute inset-0 w-full h-full ${!reducedMotion && !isSettling ? 'stage-lite-ring-cw' : ''}`}
            aria-hidden="true"
          >
            <circle
              cx="100"
              cy="100"
              r="95"
              fill="none"
              stroke="rgba(255,255,255,0.08)"
              strokeWidth="1"
            />
            {HOROLOGY_TICKS.map((tick) => (
              <line
                key={tick.key}
                x1={tick.x1}
                y1={tick.y1}
                x2={tick.x2}
                y2={tick.y2}
                stroke={tick.isMajor ? 'rgba(255,255,255,0.42)' : 'rgba(255,255,255,0.16)'}
                strokeWidth={tick.isMajor ? '1.6' : '1'}
                strokeLinecap="round"
              />
            ))}
          </svg>

          {/* Dynamic progress arc + counter-rotating precision rotor */}
          <svg viewBox="0 0 200 200" className="absolute inset-0 w-full h-full" aria-hidden="true">
            <circle
              cx="100"
              cy="100"
              r={arcRadius}
              fill="none"
              stroke="rgba(255,255,255,0.07)"
              strokeWidth="3.5"
            />
            <circle
              cx="100"
              cy="100"
              r={arcRadius}
              fill="none"
              stroke={activeStroke}
              strokeWidth="3.5"
              strokeLinecap="round"
              strokeDasharray={arcCircumference}
              strokeDashoffset={arcOffset}
              transform="rotate(-90 100 100)"
              style={{
                transition: reducedMotion ? 'none' : 'stroke-dashoffset 320ms cubic-bezier(0.16, 1, 0.3, 1), stroke 260ms ease',
                filter: `drop-shadow(0 0 6px ${activeStroke})`
              }}
            />
            <g className={!reducedMotion && !isSettling ? 'stage-lite-ring-ccw' : ''} style={{ transformOrigin: '100px 100px' }}>
              <circle
                cx="100"
                cy="100"
                r="60"
                fill="none"
                stroke="var(--th-secondary)"
                strokeWidth="1.4"
                strokeDasharray="24 18 8 18"
                opacity="0.72"
              />
              <circle
                cx="100"
                cy="40"
                r="2.6"
                fill={activeStroke}
                style={{ filter: `drop-shadow(0 0 5px ${activeStroke})` }}
              />
            </g>
          </svg>

          {/* Recessed center obsidian bezel housing the 3D icon */}
          <div
            className={`relative z-10 flex items-center justify-center rounded-full border border-white/[0.12] bg-[radial-gradient(circle_at_35%_28%,rgba(255,255,255,0.12),rgba(9,13,22,0.92)_68%)] shadow-[0_8px_24px_rgba(0,0,0,0.75),inset_0_1px_0_rgba(255,255,255,0.16)] ${
              compact ? 'w-16 h-16' : 'w-20 h-20'
            } ${!reducedMotion && !isSettling ? 'stage-lite-float' : ''}`}
          >
            <Icon3D name={sceneMeta.icon} size={compact ? 38 : 48} active />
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
        backendLabel="CHRONO STAGE"
        compact={compact}
        reducedMotion={reducedMotion}
      />
    </div>
  );
}
