import React from 'react';
import { Loader2 } from 'lucide-react';
import { useTheme } from '../context/ThemeContext';
import { getThemeCollectorConfig } from '../themes/themeCollectorConfig.mjs';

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
 * Renders unique outer dial architecture per theme variant (18 distinct collector geometries).
 */
function renderVariantRingOverlay(variant, accent, secondary, isLight) {
  const subtle = isLight ? 'rgba(15, 23, 42, 0.22)' : 'rgba(255, 255, 255, 0.20)';
  switch (variant) {
    case 'arc-reactor':
      return (
        <g>
          <polygon points="50,15 80,68 20,68" fill="none" stroke={accent} strokeWidth="1.3" opacity="0.52" />
          <circle cx="50" cy="50" r="46" fill="none" stroke={secondary} strokeWidth="1.2" strokeDasharray="10 6" opacity="0.55" />
        </g>
      );
    case 'jarvis-reticle':
      return (
        <g>
          <circle cx="50" cy="50" r="46.5" fill="none" stroke={accent} strokeWidth="1.2" strokeDasharray="18 8 4 8" opacity="0.62" />
          <line x1="50" y1="2" x2="50" y2="11" stroke={accent} strokeWidth="1.5" />
          <line x1="50" y1="89" x2="50" y2="98" stroke={accent} strokeWidth="1.5" />
          <line x1="2" y1="50" x2="11" y2="50" stroke={accent} strokeWidth="1.5" />
          <line x1="89" y1="50" x2="98" y2="50" stroke={accent} strokeWidth="1.5" />
        </g>
      );
    case 'stark-cad':
      return (
        <g opacity="0.55">
          <rect x="13" y="13" width="74" height="74" fill="none" stroke={accent} strokeWidth="0.9" strokeDasharray="4 4" />
          <circle cx="50" cy="50" r="46" fill="none" stroke={secondary} strokeWidth="1" strokeDasharray="3 5" />
        </g>
      );
    case 'latverian-rune':
      return (
        <g>
          <polygon points="50,5 89,27 89,73 50,95 11,73 11,27" fill="none" stroke={accent} strokeWidth="1.4" opacity="0.58" />
          <circle cx="50" cy="50" r="46.5" fill="none" stroke={secondary} strokeWidth="1.1" strokeDasharray="6 6" opacity="0.5" />
        </g>
      );
    case 'volcanic-fissure':
      return (
        <g>
          <circle cx="50" cy="50" r="46" fill="none" stroke={secondary} strokeWidth="1.8" strokeDasharray="14 5 4 7" opacity="0.62" />
        </g>
      );
    case 'bunker-vault':
      return (
        <g>
          <circle cx="50" cy="50" r="46.5" fill="none" stroke={accent} strokeWidth="2" strokeDasharray="8 8" opacity="0.52" />
          {[0, 90, 180, 270].map((deg) => (
            <circle key={deg} cx="50" cy="6" r="2.2" fill={secondary} transform={`rotate(${deg} 50 50)`} opacity="0.8" />
          ))}
        </g>
      );
    case 'matrix-crt':
      return (
        <g>
          <circle cx="50" cy="50" r="46" fill="none" stroke={accent} strokeWidth="1.2" strokeDasharray="2 4" opacity="0.72" />
          <path d="M16,24 L16,16 L24,16 M76,16 L84,16 L84,24 M84,76 L84,84 L76,84 M24,84 L16,84 L16,76" fill="none" stroke={secondary} strokeWidth="1.4" opacity="0.7" />
        </g>
      );
    case 'cyberdeck-hex':
      return (
        <g>
          <polygon points="50,4 90,27 90,73 50,96 10,73 10,27" fill="none" stroke={secondary} strokeWidth="1.5" opacity="0.62" />
          <polygon points="50,9 85,29 85,71 50,91 15,71 15,29" fill="none" stroke={accent} strokeWidth="1" opacity="0.5" />
        </g>
      );
    case 'spider-web':
      return (
        <g stroke={subtle} strokeWidth="0.85">
          {[0, 45, 90, 135, 180, 225, 270, 315].map((deg) => (
            <line key={deg} x1="50" y1="6" x2="50" y2="16" transform={`rotate(${deg} 50 50)`} stroke={accent} opacity="0.6" />
          ))}
          <circle cx="50" cy="50" r="46.5" fill="none" stroke={secondary} strokeWidth="1.2" opacity="0.55" />
        </g>
      );
    case 'symbiote-tendril':
      return (
        <g>
          <circle cx="50" cy="50" r="46" fill="none" stroke="#f8fafc" strokeWidth="1.4" strokeDasharray="22 8 6 12" opacity="0.58" />
        </g>
      );
    case 'spiderverse-halftone':
      return (
        <g>
          <circle cx="49" cy="50" r="46" fill="none" stroke="#22d3ee" strokeWidth="1.3" strokeDasharray="10 6" opacity="0.6" />
          <circle cx="51" cy="50" r="46" fill="none" stroke="#f43f5e" strokeWidth="1.3" strokeDasharray="10 6" opacity="0.6" />
        </g>
      );
    case 'swiss-tourbillon':
      return (
        <g>
          <circle cx="50" cy="50" r="46.5" fill="none" stroke={accent} strokeWidth="1.6" strokeDasharray="4 3" opacity="0.68" />
          <circle cx="50" cy="8" r="2.2" fill="#e11d48" />
        </g>
      );
    case 'art-deco-crown':
      return (
        <g>
          <circle cx="50" cy="50" r="46.5" fill="none" stroke={accent} strokeWidth="1.5" opacity="0.62" />
          <polygon points="50,3 54,11 46,11" fill={secondary} opacity="0.85" />
          <polygon points="50,97 54,89 46,89" fill={secondary} opacity="0.85" />
        </g>
      );
    case 'ruby-facet':
      return (
        <g>
          <polygon points="30,6 70,6 94,30 94,70 70,94 30,94 6,70 6,30" fill="none" stroke={accent} strokeWidth="1.4" opacity="0.58" />
        </g>
      );
    case 'ice-prism':
      return (
        <g>
          <polygon points="50,5 89,73 11,73" fill="none" stroke={accent} strokeWidth="1.1" opacity="0.45" />
          <circle cx="50" cy="50" r="46" fill="none" stroke={secondary} strokeWidth="1.3" opacity="0.52" />
        </g>
      );
    case 'fluted-crystal':
      return (
        <g>
          <circle cx="50" cy="50" r="46.5" fill="none" stroke={accent} strokeWidth="1.5" strokeDasharray="2 3" opacity="0.55" />
        </g>
      );
    case 'mica-hex':
      return (
        <g>
          <polygon points="50,5 89,27 89,73 50,95 11,73 11,27" fill="none" stroke={accent} strokeWidth="1.3" opacity="0.55" />
        </g>
      );
    case 'forged-chrono':
    default:
      return (
        <g>
          <circle cx="50" cy="50" r="46.5" fill="none" stroke={accent} strokeWidth="1.2" strokeDasharray="28 12" opacity="0.48" />
        </g>
      );
  }
}

/**
 * Reusable Bespoke 18-Theme Collector Chronograph Telemetry Dial.
 * Adapts bezel geometry, tick styling, and center dial cap contrast to all 18 light & dark themes.
 */
export default React.memo(function ChronoGaugeCard({
  label = 'METRIC',
  valueText = '0%',
  subLabel = '',
  percent = 0,
  accentColor = '#ff661a',
  actionLabel = null,
  secondaryPill = null,
  onAction = null,
  actionLoading = false,
  actionBadge = null,
  size = 'lg',
  onClick = null
}) {
  const { themeId, theme } = useTheme();
  const collector = getThemeCollectorConfig(themeId);
  const isLightTheme = Boolean(theme?.isLight || collector.isLight);
  const effectiveAccent = accentColor || collector.gaugeAccent;

  const clamped = Math.max(0, Math.min(100, Number(percent) || 0));
  const r = 41;
  const c = 2 * Math.PI * r;
  const dashOffset = c - (c * clamped) / 100;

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
      <div
        data-gauge-variant={collector.gaugeVariant}
        className={`chrono-dial-face ${isLightTheme ? 'bg-white' : 'bg-[#090c12]'} rounded-full relative ${dialClass} flex items-center justify-center shrink-0`}
      >
        <div className="absolute inset-0 rounded-full chrono-bezel-ring p-[4px]">
          <div className={`w-full h-full rounded-full ${isLightTheme ? 'bg-slate-100' : 'bg-[#090c12] shadow-[inset_0_3px_8px_rgba(0,0,0,0.95)]'}`} />
        </div>
        <svg viewBox="0 0 100 100" className="w-full h-full -rotate-90 relative z-10 p-[5px]">
          <circle cx="50" cy="50" r={r} stroke={isLightTheme ? 'rgba(15,23,42,0.10)' : 'rgba(255,255,255,0.08)'} strokeWidth="6" fill="none" />
          <circle
            cx="50"
            cy="50"
            r={r}
            stroke={effectiveAccent}
            strokeWidth="6"
            strokeDasharray={c}
            strokeDashoffset={dashOffset}
            strokeLinecap="round"
            fill="none"
            className="transition-all duration-700 ease-out"
            style={{ filter: `drop-shadow(0 0 6px ${effectiveAccent}88)` }}
          />
        </svg>
        <div
          className={`chrono-dial-face ${isLightTheme ? 'bg-white/95' : 'bg-[#090c12]/95'} rounded-full m-[10px] absolute inset-0 flex flex-col items-center justify-center z-20 pointer-events-none select-none text-center`}
        >
          <span className={`${valueClass} ${isLightTheme ? 'text-slate-900' : 'text-white'} font-mono leading-none`}>{valueText}</span>
          {label && <span className={`text-[8px] font-mono ${isLightTheme ? 'text-slate-600' : 'text-slate-400'} uppercase mt-0.5`}>{label}</span>}
        </div>
      </div>
    );
  }

  return (
    <div
      onClick={onClick}
      data-gauge-variant={collector.gaugeVariant}
      className={`chrono-plate chrono-plate-hover rounded-[22px] p-5 sm:p-6 pb-7 flex flex-col items-center justify-center relative ${
        onClick ? 'cursor-pointer' : ''
      }`}
    >
      <div className={`relative ${dialClass} flex items-center justify-center`}>
        {/* Bezel Ring */}
        <div className="absolute inset-0 rounded-full chrono-bezel-ring p-[10px]">
          <div
            className={`w-full h-full rounded-full ${
              isLightTheme
                ? 'bg-gradient-to-b from-slate-100 via-white to-slate-200 shadow-[inset_0_3px_10px_rgba(15,23,42,0.14)]'
                : 'bg-gradient-to-b from-[#0b0e14] via-[#0e131b] to-[#080a0f] shadow-[inset_0_5px_14px_rgba(0,0,0,0.98),0_1px_1px_rgba(255,255,255,0.12)]'
            }`}
          />
        </div>

        {/* SVG Bespoke Theme Dial Geometry + 60 Ticks + Active Arc */}
        <svg viewBox="0 0 100 100" className="w-full h-full relative z-10 p-[11px] select-none">
          {renderVariantRingOverlay(collector.gaugeVariant, collector.gaugeAccent, collector.gaugeSecondary, isLightTheme)}
          <circle
            cx="50"
            cy="50"
            r={r}
            stroke={isLightTheme ? 'rgba(15,23,42,0.10)' : 'rgba(255,255,255,0.06)'}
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
              stroke={
                isLightTheme
                  ? (t.isMajor ? 'rgba(15,23,42,0.55)' : 'rgba(71,85,105,0.28)')
                  : (t.isMajor ? 'rgba(226,232,240,0.55)' : 'rgba(148,163,184,0.28)')
              }
              strokeWidth={t.isMajor ? '1.3' : '0.65'}
              strokeLinecap="round"
            />
          ))}

          <g transform="rotate(-90 50 50)">
            <circle
              cx="50"
              cy="50"
              r={r}
              stroke={effectiveAccent}
              strokeWidth="4.2"
              strokeDasharray={c}
              strokeDashoffset={dashOffset}
              strokeLinecap="round"
              fill="none"
              className="transition-all duration-700 ease-out"
              style={{
                filter: `drop-shadow(0 0 7px ${effectiveAccent}aa)`
              }}
            />
          </g>
        </svg>

        {/* Center Dial Cap (High-Contrast Dark & Light Theme Support) */}
        <div
          className={`chrono-dial-face absolute inset-[16%] rounded-full flex flex-col items-center justify-center z-20 px-2.5 text-center select-none ${
            isLightTheme
              ? 'bg-gradient-to-b from-white via-slate-50 to-slate-100 border shadow-[0_6px_14px_rgba(15,23,42,0.14),inset_0_1px_1px_rgba(255,255,255,0.95)]'
              : 'bg-gradient-to-b from-[#171c26] via-[#10141c] to-[#0a0d13] border shadow-[0_8px_18px_rgba(0,0,0,0.9),inset_0_1px_1px_rgba(255,255,255,0.12)]'
          }`}
          style={{
            borderColor: isLightTheme ? `${collector.gaugeAccent}44` : `${collector.gaugeAccent}42`
          }}
        >
          <span className={`text-[10.5px] font-sans font-bold tracking-[0.16em] uppercase ${isLightTheme ? 'text-slate-600' : 'text-slate-300'}`}>
            {label}
          </span>
          <span className={`${valueClass} tabular-nums tracking-tight leading-none mt-1 font-sans ${isLightTheme ? 'text-slate-900' : 'text-white'}`}>
            {valueText}
          </span>
          {subLabel && (
            <span className={`text-[9.5px] font-mono font-semibold tracking-tight mt-1.5 max-w-full whitespace-nowrap leading-tight ${isLightTheme ? 'text-slate-600' : 'text-slate-300/90'}`}>
              {subLabel}
            </span>
          )}
        </div>

        {/* Overlapping Bottom Action Pill */}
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

      {!actionLabel && actionBadge && (
        <div className={`mt-2.5 px-3 py-0.5 rounded-full border text-[10px] font-mono ${isLightTheme ? 'bg-slate-900/5 border-slate-900/15 text-slate-700' : 'bg-black/50 border-white/10 text-slate-300'}`}>
          {actionBadge}
        </div>
      )}
    </div>
  );
});
