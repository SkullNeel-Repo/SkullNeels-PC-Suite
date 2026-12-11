import React, { useId } from 'react';
import { useTheme } from '../context/ThemeContext';

function buildDefs(prefix, palette, isLight = false) {
  const b = palette?.bright || ['#eef3f9', '#adb7c6', '#5d6778'];
  const m = palette?.mid || ['#b5bfcd', '#687283', '#2c3340'];
  const s = palette?.shadow || ['#566070', '#282f3c', '#10141c'];
  const a = palette?.accent || ['#ffb347', '#ff5a00', '#b32d00'];
  const glow = palette?.glowColor || '#ff5500';
  const glowOp = isLight ? Math.min(palette?.glowOpacity ?? 0.5, 0.55) : (palette?.glowOpacity ?? 0.85);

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
        <feGaussianBlur stdDeviation={isLight ? '1.0' : '1.5'} result="g1" />
        <feFlood floodColor={glow} floodOpacity={glowOp} result="c1" />
        <feComposite in="c1" in2="g1" operator="in" result="colored" />
        <feMerge>
          <feMergeNode in="colored" />
          <feMergeNode in="SourceGraphic" />
        </feMerge>
      </filter>
      <filter id={`${prefix}MetalDrop`} x="-25%" y="-25%" width="150%" height="150%">
        <feDropShadow
          dx="0"
          dy={isLight ? '1.1' : '1.6'}
          stdDeviation={isLight ? '1.0' : '1.4'}
          floodColor={isLight ? '#0f172a' : '#000000'}
          floodOpacity={isLight ? '0.28' : '0.78'}
        />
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
      {buildDefs('fi', theme?.iconPalette, Boolean(theme?.isLight))}
    </svg>
  );
}

const FORGED_ALIASES = {
  memory: 'ram',
  ram_trim: 'ram',
  gaming_ultra: 'gaming',
  winget: 'updates'
};

function renderSculptedGlyph(rawName, p, wellFill) {
  const key = FORGED_ALIASES[rawName] || rawName;
  const bright = `url(#${p}TiBright)`;
  const mid = `url(#${p}TiMid)`;
  const shadow = `url(#${p}TiShadow)`;
  const ember = `url(#${p}Ember)`;
  const glow = `url(#${p}MoltenGlow)`;

  switch (key) {
    // 5 Sidebar Section Crests
    case 'sec_cockpit':
      return (
        <>
          <polygon points="32,10 50,20 50,44 32,54 14,44 14,20" fill={shadow} stroke="#94a3b8" strokeOpacity="0.45" strokeWidth="1" />
          <polygon points="32,10 50,20 32,32 14,20" fill={bright} />
          <polygon points="14,20 32,32 32,54 14,44" fill={mid} />
          <polygon points="32,32 50,20 50,44 32,54" fill={shadow} />
          <polygon points="32,22 41,27 41,37 32,42 23,37 23,27" fill={wellFill} />
          <polygon points="27,30 31.5,32 27,34" fill={ember} filter={glow} />
          <polygon points="37,30 32.5,32 37,34" fill={ember} filter={glow} />
        </>
      );
    case 'sec_cleaner':
      return (
        <>
          <polygon points="32,11 49,36 39,36 32,24 25,36 15,36" fill={bright} />
          <polygon points="20,39 44,39 48,49 16,49" fill={mid} />
          <polygon points="23,42 41,42 43,46.5 21,46.5" fill={wellFill} />
          <rect x="25" y="42.6" width="14" height="3" rx="1" fill={ember} filter={glow} />
        </>
      );
    case 'sec_perf':
      return (
        <>
          <polygon points="35,10 17,34 31,34 28,54 47,29 33,29" fill={shadow} />
          <polygon points="35,10 17,34 31,34 33,29" fill={bright} />
          <polygon points="31,34 28,54 47,29 33,29" fill={mid} />
          <polygon points="33.5,23 26.5,32 32,32 30.5,41 38,31 32.5,31" fill={ember} filter={glow} />
        </>
      );
    case 'sec_apps':
      return (
        <>
          <rect x="13" y="13" width="16" height="16" rx="3.5" fill={bright} />
          <rect x="35" y="13" width="16" height="16" rx="3.5" fill={mid} />
          <rect x="13" y="35" width="16" height="16" rx="3.5" fill={mid} />
          <rect x="35" y="35" width="16" height="16" rx="3.5" fill={wellFill} stroke={ember} strokeWidth="2.2" />
          <rect x="39" y="39" width="8" height="8" rx="1.8" fill={ember} filter={glow} />
        </>
      );
    case 'sec_sec':
      return (
        <>
          <path d="M32 10L49 17V32C49 43 41 50 32 54C23 50 15 43 15 32V17L32 10Z" fill={shadow} />
          <path d="M32 10L15 17V32C15 43 23 50 32 54V10Z" fill={bright} />
          <path d="M32 14.5L44.5 19.5V31.5C44.5 40 38.6 46 32 49C25.4 46 19.5 40 19.5 31.5V19.5L32 14.5Z" fill={wellFill} />
          <polygon points="32,22 39.5,26.5 37.5,37.5 32,41 26.5,37.5 24.5,26.5" fill={ember} filter={glow} />
        </>
      );

    // Core Navigation & Module Icons
    case 'overview':
      return (
        <>
          <polygon points="13,16 51,16 54,21 54,43 49,49 15,49 10,43 10,21" fill={mid} stroke="#e2e8f0" strokeOpacity="0.35" strokeWidth="0.9" />
          <polygon points="13,16 51,16 47,20.5 17,20.5" fill={bright} />
          <polygon points="15,21 49,21 51,24.5 51,40.5 47,44.5 17,44.5 13,40.5 13,24.5" fill={wellFill} />
          <path d="M15 33H23L27.5 23.5L33 41.5L37.5 29.5L40.5 33H49" stroke={ember} strokeWidth="3.2" strokeLinecap="round" strokeLinejoin="round" fill="none" filter={glow} />
          <circle cx="46" cy="25" r="2" fill={ember} filter={glow} />
        </>
      );
    case 'cleaner':
      return (
        <>
          <path d="M35 10L41 13L31 32L25 29Z" fill={bright} />
          <path d="M18 30L42 36L47 50C37 53 23 51 13 45L18 30Z" fill={mid} stroke={bright} strokeWidth="1.2" />
          <path d="M17 39L43 45" stroke={wellFill} strokeWidth="2.5" />
          <path d="M22 45L26 51M31 46L34 52M39 46L42 51" stroke={ember} strokeWidth="2.4" strokeLinecap="round" filter={glow} />
          <polygon points="48,14 50.5,20 56,22.5 50.5,25 48,31 45.5,25 40,22.5 45.5,20" fill={ember} filter={glow} />
        </>
      );
    case 'general':
      return (
        <>
          <polygon points="32,9 37.5,24.5 53,30 37.5,35.5 32,51 26.5,35.5 11,30 26.5,24.5" fill={shadow} />
          <polygon points="32,9 32,30 26.5,24.5" fill={bright} />
          <polygon points="32,9 37.5,24.5 32,30" fill={mid} />
          <polygon points="11,30 26.5,24.5 32,30" fill={bright} />
          <polygon points="53,30 37.5,35.5 32,30" fill={shadow} />
          <polygon points="32,19 35,27 43,30 35,33 32,41 29,33 21,30 29,27" fill={ember} filter={glow} />
          <polygon points="47,13 49,18.5 54.5,20.5 49,22.5 47,28 45,22.5 39.5,20.5 45,18.5" fill={bright} />
        </>
      );
    case 'system':
      return (
        <>
          <polygon points="12,14 52,14 54,17 54,27 52,29 12,29 10,27 10,17" fill={bright} />
          <polygon points="12,20.5 52,20.5 52,29 12,29" fill={shadow} />
          <rect x="14.5" y="18.5" width="13" height="4.5" rx="1.2" fill={wellFill} />
          <rect x="15.8" y="19.5" width="10.4" height="2.6" rx="0.8" fill={ember} filter={glow} />
          <polygon points="34,19 49.5,19 49.5,24.5 34,24.5" fill={wellFill} />
          <polygon points="12,34 52,34 54,37 54,47 52,49 12,49 10,47 10,37" fill={mid} />
          <polygon points="12,40.5 52,40.5 52,49 12,49" fill={shadow} />
          <rect x="14.5" y="38.5" width="13" height="4.5" rx="1.2" fill={wellFill} />
          <rect x="15.8" y="39.5" width="10.4" height="2.6" rx="0.8" fill={ember} filter={glow} />
          <polygon points="34,39 49.5,39 49.5,44.5 34,44.5" fill={wellFill} />
        </>
      );
    case 'browser':
      return (
        <>
          <circle cx="32" cy="32" r="20" fill={shadow} stroke={bright} strokeWidth="2.4" />
          <circle cx="32" cy="32" r="14.5" fill={wellFill} />
          <ellipse cx="32" cy="32" rx="7.5" ry="19" fill="none" stroke={bright} strokeWidth="2.2" />
          <rect x="12" y="30.5" width="40" height="3" fill={mid} />
          <ellipse cx="32" cy="32" rx="18.5" ry="6.2" fill="none" stroke={ember} strokeWidth="2.1" filter={glow} />
          <circle cx="32" cy="32" r="4.2" fill={ember} filter={glow} />
        </>
      );
    case 'storage':
      return (
        <>
          <rect x="13" y="11" width="38" height="42" rx="6" fill={shadow} stroke={bright} strokeWidth="2.2" />
          <circle cx="32" cy="27" r="11.5" fill={wellFill} stroke={mid} strokeWidth="2" />
          <circle cx="32" cy="27" r="4.5" fill={ember} filter={glow} />
          <path d="M32 27L42 38" stroke={bright} strokeWidth="2.6" strokeLinecap="round" />
          <rect x="18" y="44" width="18" height="4" rx="1.5" fill={ember} filter={glow} />
          <circle cx="43" cy="46" r="2.2" fill={bright} />
        </>
      );
    case 'optimizer':
      return (
        <>
          <path d="M14 45 A20 20 0 1 1 50 45 L44.5 40.5 A13.5 13.5 0 1 0 19.5 40.5 Z" fill={bright} />
          <path d="M16.5 42.5 A17 17 0 1 1 47.5 42.5" stroke={wellFill} strokeWidth="3.2" fill="none" />
          <path d="M20 20L22.5 23M32 13V17.5M44 20L41.5 23M49 31H44.5M15 31H19.5" stroke="#e2e8f0" strokeWidth="1.9" strokeLinecap="round" />
          <path d="M36 14.5 A17.5 17.5 0 0 1 48.5 35.5" stroke={ember} strokeWidth="3.2" strokeLinecap="round" fill="none" filter={glow} />
          <polygon points="30,36 34.5,38.5 46,19.5" fill={ember} filter={glow} />
          <circle cx="32" cy="37" r="4.8" fill={bright} stroke={wellFill} strokeWidth="1.5" />
        </>
      );
    case 'ram':
      return (
        <>
          <rect x="10" y="19" width="44" height="22" rx="3.5" fill={shadow} stroke={bright} strokeWidth="2.2" />
          <rect x="15" y="24" width="8" height="12" rx="1.5" fill={wellFill} stroke={mid} strokeWidth="1" />
          <rect x="28" y="24" width="8" height="12" rx="1.5" fill={wellFill} stroke={ember} strokeWidth="1.4" />
          <rect x="41" y="24" width="8" height="12" rx="1.5" fill={wellFill} stroke={mid} strokeWidth="1" />
          <rect x="30" y="26.5" width="4" height="7" rx="0.8" fill={ember} filter={glow} />
          <path d="M15 41V47M22 41V47M29 41V47M35 41V47M42 41V47M49 41V47" stroke={bright} strokeWidth="2.5" strokeLinecap="round" />
        </>
      );
    case 'startup':
      return (
        <>
          <path d="M32 10C41 16 45 26 43 39L32 45L21 39C19 26 23 16 32 10Z" fill={bright} stroke={shadow} strokeWidth="1.4" />
          <path d="M21 33L12 41L19 42Z M43 33L52 41L45 42Z" fill={mid} />
          <circle cx="32" cy="25" r="5" fill={wellFill} stroke={ember} strokeWidth="1.6" />
          <circle cx="32" cy="25" r="2.2" fill={ember} filter={glow} />
          <path d="M27 45L32 54L37 45Z" fill={ember} filter={glow} />
        </>
      );
    case 'services':
      return (
        <>
          <circle cx="26" cy="27" r="11" fill="none" stroke={bright} strokeWidth="4.2" strokeDasharray="5.2 3.2" />
          <circle cx="26" cy="27" r="6.5" fill={wellFill} stroke={mid} strokeWidth="1.5" />
          <circle cx="26" cy="27" r="2.8" fill={ember} filter={glow} />
          <circle cx="43" cy="41" r="8.5" fill="none" stroke={mid} strokeWidth="3.8" strokeDasharray="4.4 2.8" />
          <circle cx="43" cy="41" r="4.5" fill={wellFill} />
          <circle cx="43" cy="41" r="2.2" fill={ember} filter={glow} />
        </>
      );
    case 'debloaters':
      return (
        <>
          <path d="M33 9C41.5 18.5 49 26 49 36.5A17 17 0 1 1 15 36.5C15 28 20.5 21.5 24.5 17.5C24.5 22.5 27.5 25.5 31 25.5C31 18.5 32 13.5 33 9Z" fill={shadow} />
          <path d="M33 9C29 15.5 27 21.5 27 27.5C23 25.5 20 21.5 20 21.5C16.5 25.5 15 31 15 36.5C15 45.8 22.6 53.5 32 53.5V9Z" fill={bright} />
          <path d="M32 23.5C36.8 28.8 40 33 40 38.8A8 8 0 1 1 24 38.8C24 33 27.2 28.8 32 23.5Z" fill={wellFill} />
          <path d="M32 26.8C35.2 31 37.4 34.4 37.4 38.8A5.4 5.4 0 1 1 26.6 38.8C26.6 34.4 28.8 31 32 26.8Z" fill={ember} filter={glow} />
        </>
      );
    case 'gaming':
      return (
        <>
          <path d="M16 21H48C52 21 55 25 54 31L51 45C50 49 46 50 43 47L38 41H26L21 47C18 50 14 49 13 45L10 31C9 25 12 21 16 21Z" fill={shadow} stroke={bright} strokeWidth="2.2" />
          <path d="M21 27V35M17 31H25" stroke={bright} strokeWidth="2.8" strokeLinecap="round" />
          <circle cx="42" cy="29" r="2.3" fill={ember} filter={glow} />
          <circle cx="47" cy="33" r="2.3" fill={ember} filter={glow} />
          <circle cx="38" cy="33" r="2.1" fill={bright} />
          <rect x="28" y="30" width="8" height="2.4" rx="1" fill={mid} />
        </>
      );
    case 'apps':
      return (
        <>
          <rect x="11" y="11" width="18" height="18" rx="4" fill={bright} />
          <rect x="35" y="11" width="18" height="18" rx="4" fill={mid} />
          <rect x="11" y="35" width="18" height="18" rx="4" fill={mid} />
          <rect x="35" y="35" width="18" height="18" rx="4" fill={wellFill} stroke={ember} strokeWidth="2.2" />
          <polygon points="44,39 48.5,44 44,49 39.5,44" fill={ember} filter={glow} />
        </>
      );
    case 'tools':
    case 'settings':
      return (
        <>
          <circle cx="32" cy="32" r="16.5" fill="none" stroke={mid} strokeWidth="5.4" strokeDasharray="6.8 4.2" />
          <circle cx="32" cy="32" r="11.5" fill={shadow} stroke={bright} strokeWidth="2" />
          <circle cx="32" cy="32" r="6" fill={wellFill} />
          <circle cx="32" cy="32" r="3.2" fill={ember} filter={glow} />
        </>
      );
    case 'network':
      return (
        <>
          <circle cx="32" cy="32" r="18" fill="none" stroke={mid} strokeWidth="1.6" strokeDasharray="3.5 3.5" />
          <path d="M32 18L18 43M32 18L46 43M18 43H46" stroke={bright} strokeWidth="2.6" strokeLinecap="round" />
          <polygon points="32,11 38.5,15 38.5,22 32,26 25.5,22 25.5,15" fill={bright} />
          <circle cx="32" cy="18.5" r="2.8" fill={ember} filter={glow} />
          <polygon points="18,36 24.5,40 24.5,47 18,51 11.5,47 11.5,40" fill={mid} />
          <circle cx="18" cy="43.5" r="2.4" fill={ember} filter={glow} />
          <polygon points="46,36 52.5,40 52.5,47 46,51 39.5,47 39.5,40" fill={mid} />
          <circle cx="46" cy="43.5" r="2.4" fill={ember} filter={glow} />
          <polygon points="32,28 36.5,31.5 36.5,35.5 32,39 27.5,35.5 27.5,31.5" fill={ember} filter={glow} />
        </>
      );
    case 'sockets':
      return (
        <>
          <circle cx="32" cy="32" r="19" fill={wellFill} stroke={bright} strokeWidth="2.2" />
          <circle cx="32" cy="32" r="12" fill="none" stroke={mid} strokeWidth="1.6" strokeDasharray="4 4" />
          <path d="M32 13V21M32 43V51M13 32H21M43 32H51" stroke={bright} strokeWidth="2.2" strokeLinecap="round" />
          <path d="M32 32L44 21" stroke={ember} strokeWidth="2.8" strokeLinecap="round" filter={glow} />
          <circle cx="32" cy="32" r="3.8" fill={ember} filter={glow} />
        </>
      );
    case 'repair':
      return (
        <>
          <path d="M44 14C39 13 34 16 33 21L16 38C13.5 40.5 13.5 44.5 16 47C18.5 49.5 22.5 49.5 25 47L42 30C47 29 50 24 49 19L43 25L38 20L44 14Z" fill={bright} stroke={shadow} strokeWidth="1.4" />
          <circle cx="20.5" cy="42.5" r="3" fill={ember} filter={glow} />
        </>
      );
    case 'speedtest':
      return (
        <>
          <circle cx="32" cy="33" r="19.5" fill={shadow} stroke={bright} strokeWidth="2.4" />
          <circle cx="32" cy="33" r="14.5" fill={wellFill} />
          <path d="M18 41 A16 16 0 1 1 46 41" fill="none" stroke={mid} strokeWidth="3.2" strokeLinecap="round" />
          <path d="M21 21 A16 16 0 0 1 46 41" fill="none" stroke={ember} strokeWidth="3.4" strokeLinecap="round" filter={glow} />
          <polygon points="30,36 33.8,38.2 45.5,19.5" fill={ember} filter={glow} />
          <circle cx="32" cy="35" r="3.8" fill={bright} stroke={wellFill} strokeWidth="1.2" />
          <path d="M26 48.5H38" stroke={bright} strokeWidth="2.4" strokeLinecap="round" />
        </>
      );
    case 'security':
    case 'dns':
      return (
        <>
          <path d="M32 9L51 16.5V32.5C51 44.2 42.4 52 32 55.5C21.6 52 13 44.2 13 32.5V16.5L32 9Z" fill={shadow} />
          <path d="M32 9L13 16.5V32.5C13 44.2 21.6 52 32 55.5V9Z" fill={bright} />
          <path d="M32 15L45 20V32C45 40.2 39 46.5 32 49.5C25 46.5 19 40.2 19 32V20L32 15Z" fill={wellFill} />
          <polygon points="24,26 31,29 29,34.5 24,31.5" fill={ember} filter={glow} />
          <polygon points="40,26 33,29 35,34.5 40,31.5" fill={ember} filter={glow} />
          <polygon points="32,34.5 36.5,39.5 32,44.5 27.5,39.5" fill={bright} />
        </>
      );
    case 'checkpoints':
    case 'ledger_rollback':
      return (
        <>
          <path d="M32 12A20 20 0 1 1 15 42L20.8 38.2A13 13 0 1 0 32 19V24L19.5 16.5L32 9Z" fill={bright} />
          <circle cx="32" cy="32" r="10" fill={wellFill} stroke={mid} strokeWidth="1.6" />
          <path d="M32 24.5V32.5L38 35.8" stroke={ember} strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" fill="none" filter={glow} />
        </>
      );
    case 'wifi':
      return (
        <>
          <path d="M12 25A26 26 0 0 1 52 25L47.5 29.5A20 20 0 0 0 16.5 29.5Z" fill={bright} />
          <path d="M19.5 33.5A15.5 15.5 0 0 1 44.5 33.5L40 38A10 10 0 0 0 24 38Z" fill={mid} />
          <polygon points="32,39 37.5,44.5 32,50 26.5,44.5" fill={ember} filter={glow} />
        </>
      );
    case 'uninstaller':
      return (
        <>
          <polygon points="17,15 47,15 49,21.5 15,21.5" fill={bright} />
          <polygon points="19,23 45,23 43,51 21,51" fill={mid} />
          <polygon points="25.5,28 32,34.5 38.5,28 40.8,30.3 34.3,36.8 40.8,43.3 38.5,45.6 32,39.1 25.5,45.6 23.2,43.3 29.7,36.8 23.2,30.3" fill={ember} filter={glow} />
        </>
      );
    case 'updates':
    case 'suite_update':
      return (
        <>
          <rect x="13" y="14" width="38" height="36" rx="6.5" fill={shadow} stroke={bright} strokeWidth="2.2" />
          <path d="M32 20L43 31.5H36.5V43.5H27.5V31.5H21L32 20Z" fill={ember} filter={glow} />
          <path d="M21 46.5H43" stroke={bright} strokeWidth="2.6" strokeLinecap="round" />
        </>
      );
    case 'shortcuts':
      return (
        <>
          <rect x="12" y="25" width="23" height="14" rx="7" transform="rotate(-35 23.5 32)" fill="none" stroke={bright} strokeWidth="4.6" />
          <rect x="29" y="25" width="23" height="14" rx="7" transform="rotate(-35 40.5 32)" fill="none" stroke={mid} strokeWidth="4.6" />
          <circle cx="32" cy="32" r="4.2" fill={ember} filter={glow} />
        </>
      );
    case 'largefiles':
      return (
        <>
          <polygon points="14,14 50,14 54,42 10,42" fill={bright} />
          <polygon points="10,42 54,42 52,51 12,51" fill={shadow} />
          <rect x="16.5" y="44.2" width="21" height="3.5" rx="1.2" fill={ember} filter={glow} />
          <circle cx="44.5" cy="46" r="2.2" fill={bright} />
        </>
      );
    case 'duplicates':
      return (
        <>
          <polygon points="13,20 38,20 38,50 13,50" fill={shadow} stroke={mid} strokeWidth="1.6" />
          <polygon points="24,13 49,13 49,43 24,43" fill={bright} />
          <polygon points="28,18.5 45,18.5 45,37.5 28,37.5" fill={wellFill} />
          <rect x="31" y="23.5" width="11" height="3.2" rx="1" fill={ember} filter={glow} />
          <rect x="31" y="29.8" width="8" height="3" rx="1" fill={mid} />
        </>
      );
    case 'scheduler':
      return (
        <>
          <rect x="13" y="15" width="38" height="36" rx="5.5" fill={shadow} stroke={bright} strokeWidth="2.2" />
          <rect x="13" y="15" width="38" height="10.5" rx="4.5" fill={bright} />
          <circle cx="32" cy="37.5" r="8" fill={wellFill} stroke={mid} strokeWidth="1.6" />
          <path d="M32 32.5V37.5L36.5 40" stroke={ember} strokeWidth="2.6" strokeLinecap="round" fill="none" filter={glow} />
        </>
      );
    case 'diag_export':
      return (
        <>
          <path d="M16 11H38L48 21V52H16V11Z" fill={shadow} stroke={bright} strokeWidth="2.2" />
          <polygon points="38,11 48,21 38,21" fill={bright} />
          <path d="M24 34L32 26L40 34M32 26V44" stroke={ember} strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" fill="none" filter={glow} />
        </>
      );

    // Upgraded Panel Icons (Replacing Basic Flat Lucide Icons)
    case 'smart_drive':
      return (
        <>
          {/* Sculpted NVMe M.2 / SSD Silicon Blade */}
          <rect x="10" y="18" width="44" height="28" rx="4.5" fill={shadow} stroke={bright} strokeWidth="2.2" />
          <rect x="15" y="23" width="13" height="18" rx="2" fill={wellFill} stroke={mid} strokeWidth="1.3" />
          <rect x="31" y="23" width="17" height="18" rx="2" fill={wellFill} stroke={ember} strokeWidth="1.5" />
          <path d="M34 32H37.5L39.5 27.5L42 36.5L44 32H46" stroke={ember} strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" fill="none" filter={glow} />
          <rect x="17.5" y="26.5" width="8" height="3" rx="0.8" fill={bright} />
          <rect x="17.5" y="33.5" width="8" height="3" rx="0.8" fill={mid} />
          {/* M.2 Connector Gold Pins */}
          <path d="M15 46V50M21 46V50M27 46V50M37 46V50M43 46V50M49 46V50" stroke={ember} strokeWidth="2.4" strokeLinecap="round" />
        </>
      );
    case 'battery_health':
      return (
        <>
          {/* Sculpted Precision Power Cell */}
          <rect x="10" y="19" width="39" height="26" rx="5" fill={shadow} stroke={bright} strokeWidth="2.4" />
          <rect x="49" y="26" width="5" height="12" rx="2" fill={bright} />
          <rect x="14.5" y="23.5" width="30" height="17" rx="2.5" fill={wellFill} />
          {/* Glowing Power Core Bolt */}
          <polygon points="31.5,24 23.5,33 29.5,33 27.5,40.5 36.5,31 30.5,31" fill={ember} filter={glow} />
        </>
      );
    case 'triage_scorer':
      return (
        <>
          {/* Sculpted Calibrated Balance Prism & Beam */}
          <path d="M32 11V48M22 50H42" stroke={bright} strokeWidth="3" strokeLinecap="round" />
          <path d="M14 21H50" stroke={bright} strokeWidth="2.6" strokeLinecap="round" />
          <polygon points="16,22 10,36 22,36" fill={mid} stroke={bright} strokeWidth="1.2" />
          <polygon points="48,22 42,36 54,36" fill={mid} stroke={bright} strokeWidth="1.2" />
          <polygon points="32,14 37.5,21 32,28 26.5,21" fill={ember} filter={glow} />
          <rect x="11" y="35.5" width="10" height="2.6" rx="1" fill={ember} filter={glow} />
          <rect x="43" y="35.5" width="10" height="2.6" rx="1" fill={ember} filter={glow} />
        </>
      );
    case 'semantic_match':
      return (
        <>
          {/* Sculpted Vector Lens & Semantic Star */}
          <circle cx="29" cy="29" r="16.5" fill={shadow} stroke={bright} strokeWidth="2.4" />
          <circle cx="29" cy="29" r="11.5" fill={wellFill} />
          <path d="M41 41L53 53" stroke={bright} strokeWidth="4.6" strokeLinecap="round" />
          <polygon points="29,19 31.8,26.2 39,29 31.8,31.8 29,39 26.2,31.8 19,29 26.2,26.2" fill={ember} filter={glow} />
        </>
      );
    case 'extensions':
      return (
        <>
          {/* Sculpted Interlocking Extension Cartridge */}
          <path
            d="M15 22H25C25 18 28 15 32 15C36 15 39 18 39 22H47V31C51 31 54 34 54 38C54 42 51 45 47 45V51H15V22Z"
            fill={shadow}
            stroke={bright}
            strokeWidth="2.2"
            strokeLinejoin="round"
          />
          <rect x="21" y="28" width="20" height="17" rx="3" fill={wellFill} />
          <polygon points="31,31 37,36.5 31,42 25,36.5" fill={ember} filter={glow} />
        </>
      );
    default:
      return (
        <>
          <polygon points="32,12 49,22 49,42 32,52 15,42 15,22" fill={shadow} stroke={bright} strokeWidth="2" />
          <polygon points="32,22 40,27 40,37 32,42 24,37 24,27" fill={ember} filter={glow} />
        </>
      );
  }
}

/**
 * Theme-adaptive Chiseled Sculpted Icon matching the selected cockpit theme.
 */
export default function ForgedIcon({ name, size = 24, active = false, className = '', paletteOverride = null }) {
  const uid = useId().replace(/:/g, '');
  const { theme } = useTheme();
  const activePalette = paletteOverride || theme?.iconPalette;
  const isLight = Boolean(theme?.isLight && !paletteOverride);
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
      {paletteOverride && buildDefs(prefix, paletteOverride, isLight)}
      {active && <circle cx="32" cy="32" r="26" fill={halo} fillOpacity={isLight ? '0.14' : '0.20'} />}
      <g transform="translate(32,32) scale(1.06) translate(-32,-32)" filter={`url(#${prefix}MetalDrop)`}>
        {renderSculptedGlyph(name, prefix, wellFill)}
      </g>
    </svg>
  );
}
