import React, { useId } from 'react';
import { useTheme } from '../context/ThemeContext';

function buildDefs(prefix, palette) {
  const b = palette?.bright || ['#eef3f9', '#adb7c6', '#5d6778'];
  const m = palette?.mid || ['#b5bfcd', '#687283', '#2c3340'];
  const s = palette?.shadow || ['#566070', '#282f3c', '#10141c'];
  const a = palette?.accent || ['#ffb347', '#ff5a00', '#b32d00'];
  const glow = palette?.glowColor || '#ff5500';
  const glowOp = palette?.glowOpacity ?? 0.85;

  return (
    <defs>
      <linearGradient id={`${prefix}TiBright`} x1="0" y1="0" x2="0.8" y2="1">
        <stop offset="0%" stopColor={b[0]} />
        <stop offset="45%" stopColor={b[1]} />
        <stop offset="100%" stopColor={b[2]} />
      </linearGradient>
      <linearGradient id={`${prefix}TiMid`} x1="0.2" y1="0" x2="1" y2="1">
        <stop offset="0%" stopColor={m[0]} />
        <stop offset="55%" stopColor={m[1]} />
        <stop offset="100%" stopColor={m[2]} />
      </linearGradient>
      <linearGradient id={`${prefix}TiShadow`} x1="0" y1="0" x2="1" y2="1">
        <stop offset="0%" stopColor={s[0]} />
        <stop offset="50%" stopColor={s[1]} />
        <stop offset="100%" stopColor={s[2]} />
      </linearGradient>
      <linearGradient id={`${prefix}Ember`} x1="0" y1="0" x2="1" y2="1">
        <stop offset="0%" stopColor={a[0]} />
        <stop offset="45%" stopColor={a[1]} />
        <stop offset="100%" stopColor={a[2]} />
      </linearGradient>
      <filter id={`${prefix}MoltenGlow`} x="-45%" y="-45%" width="190%" height="190%">
        <feGaussianBlur stdDeviation="1.6" result="g1" />
        <feFlood floodColor={glow} floodOpacity={glowOp} result="c1" />
        <feComposite in="c1" in2="g1" operator="in" result="colored" />
        <feMerge>
          <feMergeNode in="colored" />
          <feMergeNode in="SourceGraphic" />
        </feMerge>
      </filter>
      <filter id={`${prefix}MetalDrop`} x="-25%" y="-25%" width="150%" height="150%">
        <feDropShadow dx="0" dy="1.8" stdDeviation="1.5" floodColor="#000000" floodOpacity="0.85" />
      </filter>
    </defs>
  );
}

/**
 * Shared SVG gradient/glow definitions reactive to the active UI theme.
 * Rendered once at root in App.jsx.
 */
export function ForgedIconDefs() {
  const { theme } = useTheme();
  return (
    <svg
      width="0"
      height="0"
      style={{ position: 'absolute', width: 0, height: 0, overflow: 'hidden', pointerEvents: 'none' }}
      aria-hidden="true"
    >
      {buildDefs('fi', theme?.iconPalette)}
    </svg>
  );
}

function renderSculptedGlyph(name, p, wellFill) {
  const bright = `url(#${p}TiBright)`;
  const mid = `url(#${p}TiMid)`;
  const shadow = `url(#${p}TiShadow)`;
  const ember = `url(#${p}Ember)`;
  const glow = `url(#${p}MoltenGlow)`;

  switch (name) {
    // 4 Sidebar Section Crests
    case 'sec_cockpit':
      return (
        <>
          <polygon points="32,12 49,21 49,43 32,52 15,43 15,21" fill={shadow} stroke="#94a3b8" strokeOpacity="0.45" strokeWidth="1" />
          <polygon points="32,12 49,21 32,32 15,21" fill={bright} />
          <polygon points="15,21 32,32 32,52 15,43" fill={mid} />
          <polygon points="32,32 49,21 49,43 32,52" fill={shadow} />
          <polygon points="32,23 41,28 41,36 32,41 23,36 23,28" fill={wellFill} />
          <polygon points="27,30 31,32 27,34" fill={ember} filter={glow} />
          <polygon points="37,30 33,32 37,34" fill={ember} filter={glow} />
        </>
      );
    case 'sec_cleaner':
      return (
        <>
          <polygon points="32,12 48,36 39,36 32,24 25,36 16,36" fill={bright} />
          <polygon points="21,39 43,39 47,48 17,48" fill={mid} />
          <polygon points="24,42 40,42 42,46 22,46" fill={wellFill} />
          <rect x="26" y="42.5" width="12" height="2.8" rx="1" fill={ember} filter={glow} />
        </>
      );
    case 'sec_perf':
      return (
        <>
          <polygon points="35,11 18,34 31,34 28,53 46,29 33,29" fill={shadow} />
          <polygon points="35,11 18,34 31,34 33,29" fill={bright} />
          <polygon points="31,34 28,53 46,29 33,29" fill={mid} />
          <polygon points="33.5,24 27,32 32,32 30.5,40 37.5,31 32.5,31" fill={ember} filter={glow} />
        </>
      );
    case 'sec_sec':
      return (
        <>
          <path d="M32 12L48 18V32C48 42.5 40.5 49.5 32 53C23.5 49.5 16 42.5 16 32V18L32 12Z" fill={shadow} />
          <path d="M32 12L16 18V32C16 42.5 23.5 49.5 32 53V12Z" fill={bright} />
          <path d="M32 15L44 19.6V31.5C44 39.8 38.4 45.6 32 48.6C25.6 45.6 20 39.8 20 31.5V19.6L32 15Z" fill={wellFill} />
          <polygon points="32,22 39,26 37,37 32,40 27,37 25,26" fill={ember} filter={glow} />
        </>
      );

    // Main Tabs
    case 'overview':
      return (
        <>
          <polygon points="14,18 50,18 53,23 53,41 48,47 16,47 11,41 11,23" fill={mid} stroke="#e2e8f0" strokeOpacity="0.3" strokeWidth="0.8" />
          <polygon points="14,18 50,18 46,22 18,22" fill={bright} />
          <polygon points="16,22 48,22 50,25 50,39 46,43 18,43 14,39 14,25" fill={wellFill} />
          <path d="M16 33H24L28 24L33 40L37 30L40 33H48" stroke={ember} strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" fill="none" filter={glow} />
          <circle cx="45.5" cy="25.5" r="1.8" fill={ember} filter={glow} />
        </>
      );
    case 'general':
      return (
        <>
          <polygon points="32,10 37,25 52,30 37,35 32,50 27,35 12,30 27,25" fill={shadow} />
          <polygon points="32,10 32,30 27,25" fill={bright} />
          <polygon points="32,10 37,25 32,30" fill={mid} />
          <polygon points="12,30 27,25 32,30" fill={bright} />
          <polygon points="52,30 37,35 32,30" fill={shadow} />
          <polygon points="32,20 34.5,27.5 42,30 34.5,32.5 32,40 29.5,32.5 22,30 29.5,27.5" fill={ember} filter={glow} />
          <polygon points="46,14 48,19 53,21 48,23 46,28 44,23 39,21 44,19" fill={bright} />
        </>
      );
    case 'system':
      return (
        <>
          <polygon points="13,15 51,15 53,18 53,27 51,29 13,29 11,27 11,18" fill={bright} />
          <polygon points="13,21 51,21 51,29 13,29" fill={shadow} />
          <rect x="15" y="19" width="12" height="4" rx="1" fill={wellFill} />
          <rect x="16" y="19.8" width="10" height="2.4" rx="0.8" fill={ember} filter={glow} />
          <polygon points="34,19.5 49,19.5 49,24.5 34,24.5" fill={wellFill} />
          <polygon points="13,34 51,34 53,37 53,46 51,48 13,48 11,46 11,37" fill={mid} />
          <polygon points="13,40 51,40 51,48 13,48" fill={shadow} />
          <rect x="15" y="38.5" width="12" height="4" rx="1" fill={wellFill} />
          <rect x="16" y="39.3" width="10" height="2.4" rx="0.8" fill={ember} filter={glow} />
          <polygon points="34,39 49,39 49,44 34,44" fill={wellFill} />
        </>
      );
    case 'browser':
      return (
        <>
          <circle cx="32" cy="32" r="19" fill={shadow} stroke={bright} strokeWidth="2.5" />
          <circle cx="32" cy="32" r="14" fill={wellFill} />
          <ellipse cx="32" cy="32" rx="7" ry="18.5" fill="none" stroke={bright} strokeWidth="2.4" />
          <rect x="13" y="30.5" width="38" height="3" fill={mid} />
          <ellipse cx="32" cy="32" rx="18" ry="6" fill="none" stroke={ember} strokeWidth="2" filter={glow} />
          <circle cx="32" cy="32" r="4" fill={ember} filter={glow} />
        </>
      );
    case 'optimizer':
      return (
        <>
          <path d="M15 44 A19 19 0 1 1 49 44 L44 40 A13 13 0 1 0 20 40 Z" fill={bright} />
          <path d="M17 42 A16.5 16.5 0 1 1 47 42" stroke={wellFill} strokeWidth="3" fill="none" />
          <path d="M21 20L23 23M32 14V18M43 20L41 23M48 31H44M16 31H20" stroke="#e2e8f0" strokeWidth="1.8" strokeLinecap="round" />
          <path d="M36 15 A17 17 0 0 1 48 35" stroke={ember} strokeWidth="3" strokeLinecap="round" fill="none" filter={glow} />
          <polygon points="30,36 34,38 45,20" fill={ember} filter={glow} />
          <circle cx="32" cy="37" r="4.5" fill={bright} stroke={wellFill} strokeWidth="1.5" />
        </>
      );
    case 'debloaters':
      return (
        <>
          <path d="M33 10C41 19 48 26 48 36A16 16 0 1 1 16 36C16 28 21 22 25 18C25 23 28 26 31 26C31 19 32 14 33 10Z" fill={shadow} />
          <path d="M33 10C29 16 27 22 27 28C23 26 20 22 20 22C17 26 16 31 16 36C16 44.8 23.2 52 32 52V10Z" fill={bright} />
          <path d="M32 24C36.5 29 39.5 33 39.5 38.5A7.5 7.5 0 1 1 24.5 38.5C24.5 33 27.5 29 32 24Z" fill={wellFill} />
          <path d="M32 27C35 31 37 34.2 37 38.5A5 5 0 1 1 27 38.5C27 34.2 29 31 32 27Z" fill={ember} filter={glow} />
        </>
      );
    case 'tools':
      return (
        <>
          <circle cx="32" cy="32" r="15.5" fill="none" stroke={mid} strokeWidth="5" strokeDasharray="6.5 4.2" />
          <circle cx="32" cy="32" r="11" fill={shadow} stroke={bright} strokeWidth="1.8" />
          <polygon points="18,16 24,14 48,38 45,46 37,48 15,24" fill={bright} stroke={wellFill} strokeWidth="1" />
          <circle cx="32" cy="32" r="5" fill={wellFill} />
          <circle cx="32" cy="32" r="2.6" fill={ember} filter={glow} />
        </>
      );
    case 'network':
      return (
        <>
          <circle cx="32" cy="32" r="17" fill="none" stroke={mid} strokeWidth="1.5" strokeDasharray="3 3" />
          <path d="M32 19L19 42M32 19L45 42M19 42H45" stroke={bright} strokeWidth="2.5" strokeLinecap="round" />
          <polygon points="32,12 38,16 38,22 32,26 26,22 26,16" fill={bright} />
          <circle cx="32" cy="19" r="2.6" fill={ember} filter={glow} />
          <polygon points="19,36 25,40 25,46 19,50 13,46 13,40" fill={mid} />
          <circle cx="19" cy="43" r="2.3" fill={ember} filter={glow} />
          <polygon points="45,36 51,40 51,46 45,50 39,46 39,40" fill={mid} />
          <circle cx="45" cy="43" r="2.3" fill={ember} filter={glow} />
          <polygon points="32,28 36,31 36,35 32,38 28,35 28,31" fill={ember} filter={glow} />
        </>
      );
    case 'speedtest':
      return (
        <>
          <circle cx="32" cy="33" r="19" fill={shadow} stroke={bright} strokeWidth="2.2" />
          <circle cx="32" cy="33" r="14.5" fill={wellFill} />
          <path d="M18 41 A16 16 0 1 1 46 41" fill="none" stroke={mid} strokeWidth="3" strokeLinecap="round" />
          <path d="M21 21 A16 16 0 0 1 46 41" fill="none" stroke={ember} strokeWidth="3.2" strokeLinecap="round" filter={glow} />
          <polygon points="30,36 33.5,38 45,20" fill={ember} filter={glow} />
          <circle cx="32" cy="35" r="3.6" fill={bright} stroke={wellFill} strokeWidth="1.2" />
          <path d="M26 48H38" stroke={bright} strokeWidth="2.4" strokeLinecap="round" />
        </>
      );
    case 'dns':
      return (
        <>
          <path d="M32 10L50 17V32.5C50 43.8 41.8 51.5 32 55C22.2 51.5 14 43.8 14 32.5V17L32 10Z" fill={shadow} />
          <path d="M32 10L14 17V32.5C14 43.8 22.2 51.5 32 55V10Z" fill={bright} />
          <path d="M32 15.5L44.5 20.5V32C44.5 40 38.8 46.2 32 49C25.2 46.2 19.5 40 19.5 32V20.5L32 15.5Z" fill={wellFill} />
          <polygon points="24,26 31,29 29,34 24,31" fill={ember} filter={glow} />
          <polygon points="40,26 33,29 35,34 40,31" fill={ember} filter={glow} />
          <polygon points="32,34 36,39 32,44 28,39" fill={bright} />
        </>
      );
    case 'checkpoints':
      return (
        <>
          <path d="M32 13A19 19 0 1 1 15.5 41.5L21 38A12.5 12.5 0 1 0 32 19.5V24L20 17L32 10Z" fill={bright} />
          <circle cx="32" cy="32" r="9.5" fill={wellFill} stroke={mid} strokeWidth="1.5" />
          <path d="M32 25V32.5L37.5 35.5" stroke={ember} strokeWidth="2.8" strokeLinecap="round" strokeLinejoin="round" fill="none" filter={glow} />
        </>
      );

    // 6 System Tools Sub-Sections
    case 'wifi':
      return (
        <>
          <path d="M14 26A24 24 0 0 1 50 26L46 30A18.5 18.5 0 0 0 18 30Z" fill={bright} />
          <path d="M21 34A14 14 0 0 1 43 34L39 38A9 9 0 0 0 25 38Z" fill={mid} />
          <polygon points="32,39 37,44 32,49 27,44" fill={ember} filter={glow} />
        </>
      );
    case 'uninstaller':
      return (
        <>
          <polygon points="18,16 46,16 48,22 16,22" fill={bright} />
          <polygon points="20,23 44,23 42,50 22,50" fill={mid} />
          <polygon points="26,28 32,34 38,28 40,30 34,36 40,42 38,44 32,38 26,44 24,42 30,36 24,30" fill={ember} filter={glow} />
        </>
      );
    case 'updates':
      return (
        <>
          <rect x="14" y="16" width="36" height="34" rx="6" fill={shadow} stroke={bright} strokeWidth="2" />
          <path d="M32 22L42 32H36V44H28V32H22L32 22Z" fill={ember} filter={glow} />
          <path d="M22 46H42" stroke={bright} strokeWidth="2.4" strokeLinecap="round" />
        </>
      );
    case 'shortcuts':
      return (
        <>
          <rect x="13" y="25" width="22" height="14" rx="7" transform="rotate(-35 24 32)" fill="none" stroke={bright} strokeWidth="4.5" />
          <rect x="29" y="25" width="22" height="14" rx="7" transform="rotate(-35 40 32)" fill="none" stroke={mid} strokeWidth="4.5" />
          <circle cx="32" cy="32" r="4" fill={ember} filter={glow} />
        </>
      );
    case 'largefiles':
      return (
        <>
          <polygon points="15,15 49,15 53,42 11,42" fill={bright} />
          <polygon points="11,42 53,42 51,50 13,50" fill={shadow} />
          <rect x="17" y="44" width="20" height="3.2" rx="1" fill={ember} filter={glow} />
          <circle cx="44" cy="45.6" r="2" fill={bright} />
        </>
      );
    case 'duplicates':
      return (
        <>
          <polygon points="14,20 38,20 38,49 14,49" fill={shadow} stroke={mid} strokeWidth="1.5" />
          <polygon points="24,14 48,14 48,43 24,43" fill={bright} />
          <polygon points="28,19 44,19 44,37 28,37" fill={wellFill} />
          <rect x="31" y="24" width="10" height="3" fill={ember} filter={glow} />
          <rect x="31" y="30" width="7" height="3" fill={mid} />
        </>
      );
    case 'scheduler':
      return (
        <>
          <rect x="14" y="16" width="36" height="34" rx="5" fill={shadow} stroke={bright} strokeWidth="2" />
          <rect x="14" y="16" width="36" height="10" rx="4" fill={bright} />
          <circle cx="32" cy="37" r="7.5" fill={wellFill} stroke={mid} strokeWidth="1.5" />
          <path d="M32 32.5V37.2L36 39.5" stroke={ember} strokeWidth="2.4" strokeLinecap="round" fill="none" filter={glow} />
        </>
      );
    default:
      return null;
  }
}

/**
 * Theme-adaptive Chiseled Sculpted Icon matching the selected cockpit theme.
 */
export default function ForgedIcon({ name, size = 24, active = false, className = '', paletteOverride = null }) {
  const uid = useId().replace(/:/g, '');
  const { theme } = useTheme();
  const activePalette = paletteOverride || theme?.iconPalette;
  const prefix = paletteOverride ? `ov${uid}` : 'fi';
  const wellFill = activePalette?.wellFill || '#090c12';
  const halo = activePalette?.activeHalo || '#ff5500';

  const remSize = ((Number(size) || 24) * 1.24) / 16;
  const dim = `${remSize.toFixed(3)}rem`;

  return (
    <svg
      viewBox="0 0 64 64"
      style={{ width: dim, height: dim }}
      className={`shrink-0 ${className}`}
      aria-hidden="true"
    >
      {paletteOverride && buildDefs(prefix, paletteOverride)}
      {active && <circle cx="32" cy="32" r="26" fill={halo} fillOpacity="0.16" />}
      <g transform="translate(32,32) scale(1.06) translate(-32,-32)" filter={`url(#${prefix}MetalDrop)`}>
        {renderSculptedGlyph(name, prefix, wellFill)}
      </g>
    </svg>
  );
}
