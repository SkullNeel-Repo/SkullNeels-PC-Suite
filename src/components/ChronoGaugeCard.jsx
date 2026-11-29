import React from 'react';
import { Loader2 } from 'lucide-react';

const STATIC_DIAL_TICKS = Array.from({ length: 60 }, (_, idx) => {
  const isMajor = idx % 5 === 0;
  const rad = ((idx * 6 - 90) * Math.PI) / 180;
  const rOuter = 47;
  const rInner = isMajor ? 42.5 : 44.5;
  return {
    x1: 50 + rOuter * Math.cos(rad),
    y1: 50 + rOuter * Math.sin(rad),
    x2: 50 + rInner * Math.cos(rad),
    y2: 50 + rInner * Math.sin(rad),
    isMajor
  };
});

/**
 * Reusable Forged-Carbon & Brushed Titanium Chronograph Telemetry Dial.
 * Matches Concept A visual styling: metallic machined outer ring, 60-tick dial scale,
 * glowing curved telemetry progress arc, and optional bottom-edge floating action pill.
 */
export default React.memo(function ChronoGaugeCard({
  label = 'METRIC',
  valueText = '0%',
  subLabel = '',
  percent = 0,
  accentColor = '#ff661a', // '#ff661a' ember orange, '#22f3c4' mint emerald, '#38bdf8' ice cyan
  actionLabel = null,
  secondaryPill = null,
  onAction = null,
  actionLoading = false,
  actionBadge = null,
  size = 'lg', // 'lg' | 'md' | 'sm'
  onClick = null
}) {
  const clamped = Math.max(0, Math.min(100, Number(percent) || 0));
  const r = 41;
  const c = 2 * Math.PI * r;
  const dashOffset = c - (c * clamped) / 100;

  // Dimensions tuned by card variant
  const dialClass =
    size === 'sm'
      ? 'w-20 h-20'
      : size === 'md'
      ? 'w-32 h-32'
      : 'w-44 h-44';

  const valueClass =
    size === 'sm'
      ? 'text-sm font-black'
      : size === 'md'
      ? 'text-2xl font-black'
      : 'text-3xl font-black';

  if (size === 'sm') {
    return (
      <div className={`chrono-dial-face bg-[#090c12] rounded-full relative ${dialClass} flex items-center justify-center shrink-0`}>
        <div className="absolute inset-0 rounded-full chrono-bezel-ring p-[4px]">
          <div className="w-full h-full rounded-full bg-[#090c12] shadow-[inset_0_3px_8px_rgba(0,0,0,0.95)]" />
        </div>
        <svg viewBox="0 0 100 100" className="w-full h-full -rotate-90 relative z-10 p-[5px]">
          <circle cx="50" cy="50" r={r} stroke="rgba(255,255,255,0.07)" strokeWidth="6" fill="none" />
          <circle
            cx="50"
            cy="50"
            r={r}
            stroke={accentColor}
            strokeWidth="6"
            strokeDasharray={c}
            strokeDashoffset={dashOffset}
            strokeLinecap="round"
            fill="none"
            className="transition-all duration-700 ease-out"
            style={{ filter: `drop-shadow(0 0 6px ${accentColor}99)` }}
          />
        </svg>
        <div className="chrono-dial-face bg-[#090c12]/95 rounded-full m-[10px] absolute inset-0 flex flex-col items-center justify-center z-20 pointer-events-none select-none text-center">
          <span className={`${valueClass} text-white font-mono leading-none`}>{valueText}</span>
          {label && <span className="text-[8px] font-mono text-slate-400 uppercase mt-0.5">{label}</span>}
        </div>
      </div>
    );
  }

  return (
    <div
      onClick={onClick}
      className={`chrono-plate chrono-plate-hover rounded-[22px] p-5 pb-6 flex flex-col items-center justify-center relative ${
        onClick ? 'cursor-pointer' : ''
      }`}
    >
      {/* Dial & Overlapping Bottom Action Pill Container */}
      <div className={`relative ${dialClass} flex items-center justify-center`}>
        {/* Brushed Stainless Titanium Bezel Ring */}
        <div className="absolute inset-0 rounded-full chrono-bezel-ring p-[10px]">
          {/* Deep Recessed Matte Dial Bed */}
          <div className="w-full h-full rounded-full bg-gradient-to-b from-[#0b0e14] via-[#0e131b] to-[#080a0f] shadow-[inset_0_5px_14px_rgba(0,0,0,0.98),0_1px_1px_rgba(255,255,255,0.12)]" />
        </div>

        {/* SVG Radial Scale Ticks + Glowing Arc */}
        <svg viewBox="0 0 100 100" className="w-full h-full relative z-10 p-[11px] select-none">
          {/* Dial Track & 60 Radial Chronometer Ticks */}
          <circle
            cx="50"
            cy="50"
            r={r}
            stroke="rgba(255,255,255,0.06)"
            strokeWidth="3.2"
            fill="none"
          />
          {STATIC_DIAL_TICKS.map((t, i) => (
            <line
              key={i}
              x1={t.x1}
              y1={t.y1}
              x2={t.x2}
              y2={t.y2}
              stroke={t.isMajor ? 'rgba(226,232,240,0.55)' : 'rgba(148,163,184,0.28)'}
              strokeWidth={t.isMajor ? '1.3' : '0.65'}
              strokeLinecap="round"
            />
          ))}

          {/* Active Luminous Arc (starts at 12 o'clock) */}
          <g transform="rotate(-90 50 50)">
            <circle
              cx="50"
              cy="50"
              r={r}
              stroke={accentColor}
              strokeWidth="4.2"
              strokeDasharray={c}
              strokeDashoffset={dashOffset}
              strokeLinecap="round"
              fill="none"
              className="transition-all duration-700 ease-out"
              style={{
                filter: `drop-shadow(0 0 8px ${accentColor}) drop-shadow(0 0 14px ${accentColor}66)`
              }}
            />
          </g>
        </svg>

        {/* Raised Dark Matte Inner Center Cap */}
        <div className="chrono-dial-face absolute inset-[15%] rounded-full bg-gradient-to-b from-[#171c26] via-[#10141c] to-[#0a0d13] border border-white/[0.08] shadow-[0_8px_18px_rgba(0,0,0,0.9),inset_0_1px_1px_rgba(255,255,255,0.12)] flex flex-col items-center justify-center z-20 px-2 text-center select-none">
          <span className="text-[11px] font-sans font-bold tracking-[0.16em] text-slate-300 uppercase">
            {label}
          </span>
          <span className={`${valueClass} tabular-nums text-white tracking-tight leading-none mt-1 font-sans`}>
            {valueText}
          </span>
          {subLabel && (
            <span className="text-[10px] font-mono text-slate-400 mt-1.5 truncate max-w-[95%]">
              {subLabel}
            </span>
          )}
        </div>

        {/* Optional Overlapping Pill Trigger Button (Exact match to Concept A "TRIM" pill) */}
        {actionLabel ? (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onAction?.();
            }}
            disabled={actionLoading}
            className="chrono-dial-pill absolute -bottom-2.5 left-1/2 -translate-x-1/2 z-30 px-5 py-1.5 rounded-full bg-gradient-to-b from-[#2c3442] via-[#181d26] to-[#10141b] border border-white/20 text-white text-[11px] font-sans font-bold tracking-[0.12em] uppercase shadow-[0_8px_18px_rgba(0,0,0,0.92),inset_0_1px_0_rgba(255,255,255,0.28)] active:translate-y-0.5 transition cursor-pointer flex items-center space-x-1.5 whitespace-nowrap"
            style={{
              borderBottomColor: 'rgba(var(--th-accent-rgb), 0.78)',
              boxShadow: '0 8px 18px rgba(0,0,0,0.92), 0 4px 14px rgba(var(--th-accent-rgb), 0.35), inset 0 1px 0 rgba(255,255,255,0.28)'
            }}
          >
            {actionLoading && <Loader2 className="w-3 h-3 animate-spin" style={{ color: 'var(--th-accent)' }} />}
            <span>{actionLabel}</span>
          </button>
        ) : secondaryPill ? (
          <span className="chrono-dial-pill absolute -bottom-2.5 left-1/2 -translate-x-1/2 z-30 px-4 py-1 rounded-full bg-gradient-to-b from-[#242b38] to-[#12161e] border border-white/15 text-slate-200 text-[10px] font-mono font-bold tracking-[0.12em] uppercase shadow-[0_6px_14px_rgba(0,0,0,0.88),inset_0_1px_0_rgba(255,255,255,0.2)] whitespace-nowrap pointer-events-none">
            {secondaryPill}
          </span>
        ) : null}
      </div>

      {/* Optional Footer Badge when no overlapping button */}
      {!actionLabel && actionBadge && (
        <div className="mt-2.5 px-3 py-0.5 rounded-full bg-black/50 border border-white/10 text-[10px] font-mono text-slate-300">
          {actionBadge}
        </div>
      )}
    </div>
  );
});
