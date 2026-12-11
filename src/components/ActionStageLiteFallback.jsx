import React from 'react';
import Icon3D from './Icon3D';
import { ActionStageOverlayHud } from './ActionStageCommon';
import { ACTION_STAGE_SCENES, resolveActionStageType } from '../utils/actionStageRegistry.mjs';
import { useTheme } from '../context/ThemeContext';
import { getTheme3DProfile } from '../themes/theme3dProfiles.mjs';
import { computeStageBackdropStyle } from '../utils/stage3d/stageEnvironment.mjs';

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
  const { themeId } = useTheme();
  const profile = getTheme3DProfile(themeId);
  const resolvedType = resolveActionStageType({ actionType });
  const sceneMeta = ACTION_STAGE_SCENES[resolvedType] || ACTION_STAGE_SCENES.clean;
  const isSettling = phase === 'settling' || phase === 'completed';
  const clampedPct = Math.max(0, Math.min(100, Number(progressPct) || 0));
  const arcRadius = 74;
  const arcCircumference = 2 * Math.PI * arcRadius;
  const effectivePct = isSettling ? 100 : Math.max(12, clampedPct);
  const arcOffset = arcCircumference * (1 - effectivePct / 100);
  const activeStroke = isSettling ? 'var(--th-secondary)' : 'var(--th-accent)';
  const backdropStyle = computeStageBackdropStyle(profile, isSettling);
  const tickMajorStroke = profile.isLight ? 'rgba(15,23,42,0.44)' : 'rgba(255,255,255,0.44)';
  const tickMinorStroke = profile.isLight ? 'rgba(15,23,42,0.18)' : 'rgba(255,255,255,0.16)';

  return (
    <div
      data-stage-type={resolvedType}
      data-stage-backend="css-lite"
      style={{
        background: backdropStyle.background,
        borderColor: backdropStyle.borderColor,
        boxShadow: backdropStyle.boxShadow
      }}
      className={`action-stage-oled relative w-full ${compact ? 'h-40' : 'h-48 sm:h-52'} rounded-2xl border overflow-hidden select-none ${className}`}
    >
      {/* Precision micro-dot architectural blueprint grid */}
      <div
        className="absolute inset-0 pointer-events-none"
        style={{
          opacity: profile.isLight ? 0.24 : 0.30,
          backgroundImage: profile.isLight
            ? 'radial-gradient(rgba(15,23,42,0.16) 1px, transparent 1px)'
            : 'radial-gradient(rgba(255,255,255,0.14) 1px, transparent 1px)',
          backgroundSize: '18px 18px',
          maskImage: 'radial-gradient(ellipse 68% 72% at 50% 50%, black 20%, transparent 100%)',
          WebkitMaskImage: 'radial-gradient(ellipse 68% 72% at 50% 50%, black 20%, transparent 100%)'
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
              stroke={tickMinorStroke}
              strokeWidth="1"
            />
            {HOROLOGY_TICKS.map((tick) => (
              <line
                key={tick.key}
                x1={tick.x1}
                y1={tick.y1}
                x2={tick.x2}
                y2={tick.y2}
                stroke={tick.isMajor ? tickMajorStroke : tickMinorStroke}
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
              stroke={tickMinorStroke}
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
                transition: reducedMotion ? 'none' : 'stroke-dashoffset 320ms cubic-bezier(0.16, 1, 0.3, 1), stroke 260ms ease'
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
              />
            </g>
          </svg>

          {/* Recessed center bezel housing the 3D icon */}
          <div
            className={`relative z-10 flex items-center justify-center rounded-full border ${
              profile.isLight
                ? 'border-slate-900/15 bg-white/90 shadow-lg'
                : 'border-white/[0.14] bg-[radial-gradient(circle_at_35%_28%,rgba(255,255,255,0.14),rgba(9,13,22,0.92)_68%)] shadow-[0_8px_24px_rgba(0,0,0,0.75)]'
            } ${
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
        compact={compact}
        reducedMotion={reducedMotion}
        isLight={Boolean(profile.isLight)}
      />
    </div>
  );
}
