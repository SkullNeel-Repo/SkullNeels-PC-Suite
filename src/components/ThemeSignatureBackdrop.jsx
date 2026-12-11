import React, { useEffect, useRef, useState } from 'react';
import { useTheme } from '../context/ThemeContext';

const MATRIX_COLS = [
  { x: 1120, delay: '0s', dur: '14s', glyphs: '01ｱｶｻﾀﾅ9F7C2E10ﾏﾔﾗﾜ' },
  { x: 1185, delay: '-4s', dur: '17s', glyphs: '7A3Eﾊﾋﾌﾍﾎ01018D4C9B' },
  { x: 1250, delay: '-9s', dur: '13s', glyphs: 'F4C2ｱｲｳｴｵ1011A7E90F' },
  { x: 1315, delay: '-2s', dur: '19s', glyphs: '9C01ｻｼｽｾｿ3B8F2A11E4' },
  { x: 1380, delay: '-7s', dur: '15s', glyphs: 'E27Dﾀﾁﾂﾃﾄ0010F9A4C1' },
  { x: 84, delay: '-5s', dur: '18s', glyphs: '10F8ﾅﾆﾇﾈﾉ4E2C7B01A9' }
];

function ForgedCarbonBackdrop() {
  return (
    <svg viewBox="0 0 1440 900" preserveAspectRatio="xMidYMid slice" className="w-full h-full">
      <defs>
        <radialGradient id="fc-ember" cx="84%" cy="22%" r="36%">
          <stop offset="0%" stopColor="#ff5500" stopOpacity="0.16" />
          <stop offset="55%" stopColor="#ff5500" stopOpacity="0.04" />
          <stop offset="100%" stopColor="#ff5500" stopOpacity="0" />
        </radialGradient>
        <radialGradient id="fc-cyan" cx="14%" cy="88%" r="30%">
          <stop offset="0%" stopColor="#22f3c4" stopOpacity="0.09" />
          <stop offset="100%" stopColor="#22f3c4" stopOpacity="0" />
        </radialGradient>
      </defs>
      <rect width="1440" height="900" fill="url(#fc-ember)" />
      <rect width="1440" height="900" fill="url(#fc-cyan)" />
      {/* Aerospace hex-turbine impeller in subtle right-flank relief */}
      <g transform="translate(1245 225)" opacity="0.24">
        <circle r="190" fill="none" stroke="#94a3b8" strokeWidth="1" strokeDasharray="6 10" />
        <circle r="142" fill="none" stroke="#ff661a" strokeWidth="1.2" strokeOpacity="0.55" />
        <g className="theme-spin-slow">
          {[0, 30, 60, 90, 120, 150, 180, 210, 240, 270, 300, 330].map((deg) => (
            <path
              key={deg}
              d="M0,-34 C14,-68 38,-108 18,-138 L-4,-134 C8,-98 -4,-62 -8,-34 Z"
              fill="#cbd5e1"
              fillOpacity="0.10"
              stroke="#94a3b8"
              strokeWidth="0.7"
              strokeOpacity="0.35"
              transform={`rotate(${deg})`}
            />
          ))}
        </g>
        <circle r="34" fill="#090c12" stroke="#ff661a" strokeWidth="1.5" />
        <circle r="12" fill="#ff5500" fillOpacity="0.55" className="theme-arc-pulse" />
      </g>
      {/* Precision chassis frame corner brackets */}
      <path d="M1412 42 L1412 18 L1388 18 M1412 858 L1412 882 L1388 882" fill="none" stroke="#ff661a" strokeWidth="1.5" strokeOpacity="0.45" />
    </svg>
  );
}

function WhiteRubyBackdrop() {
  return (
    <svg viewBox="0 0 1440 900" preserveAspectRatio="xMidYMid slice" className="w-full h-full">
      <defs>
        <linearGradient id="wr-gem-face" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#ff4d6d" />
          <stop offset="48%" stopColor="#e11d48" />
          <stop offset="100%" stopColor="#881337" />
        </linearGradient>
        <linearGradient id="wr-gem-table" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#fda4af" stopOpacity="0.95" />
          <stop offset="45%" stopColor="#e11d48" stopOpacity="0.9" />
          <stop offset="100%" stopColor="#9f1239" />
        </linearGradient>
        <linearGradient id="wr-plat" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#e2e8f0" />
          <stop offset="50%" stopColor="#94a3b8" />
          <stop offset="100%" stopColor="#475569" />
        </linearGradient>
        <radialGradient id="wr-halo" cx="88%" cy="18%" r="32%">
          <stop offset="0%" stopColor="#e11d48" stopOpacity="0.13" />
          <stop offset="100%" stopColor="#e11d48" stopOpacity="0" />
        </radialGradient>
      </defs>
      <rect width="1440" height="900" fill="url(#wr-halo)" />

      {/* Subtle porcelain architectural platinum filigree */}
      <g stroke="#94a3b8" strokeOpacity="0.28" fill="none">
        <path d="M1040 0 L1440 400 M1140 0 L1440 300 M920 900 L1440 480" strokeWidth="1" />
        <circle cx="1310" cy="155" r="148" strokeDasharray="3 7" stroke="#be123c" strokeOpacity="0.22" />
        <circle cx="1310" cy="155" r="108" stroke="#64748b" strokeOpacity="0.22" />
      </g>

      {/* Primary Hero Faceted Emerald-Cut Ruby Gem — Top Right */}
      <g transform="translate(1310 155) rotate(-14)" className="theme-float-ambient">
        {/* Platinum bezel prongs */}
        <path d="M-46,-60 L46,-60 L64,-38 L64,38 L46,60 L-46,60 L-64,38 L-64,-38 Z" fill="none" stroke="url(#wr-plat)" strokeWidth="3.5" opacity="0.72" />
        <circle cx="-46" cy="-60" r="5" fill="url(#wr-plat)" />
        <circle cx="46" cy="-60" r="5" fill="url(#wr-plat)" />
        <circle cx="46" cy="60" r="5" fill="url(#wr-plat)" />
        <circle cx="-46" cy="60" r="5" fill="url(#wr-plat)" />
        {/* Crown facets */}
        <polygon points="-40,-52 40,-52 56,-32 56,32 40,52 -40,52 -56,32 -56,-32" fill="url(#wr-gem-face)" fillOpacity="0.34" stroke="#be123c" strokeWidth="1.2" strokeOpacity="0.65" />
        {/* Step-cut table */}
        <polygon points="-24,-34 24,-34 36,-20 36,20 24,34 -24,34 -36,20 -36,-20" fill="url(#wr-gem-table)" fillOpacity="0.42" stroke="#fda4af" strokeWidth="1" />
        {/* Inner crown facet diagonals */}
        <g stroke="#fff1f2" strokeWidth="0.9" strokeOpacity="0.7">
          <line x1="-40" y1="-52" x2="-24" y2="-34" />
          <line x1="40" y1="-52" x2="24" y2="-34" />
          <line x1="56" y1="-32" x2="36" y2="-20" />
          <line x1="56" y1="32" x2="36" y2="20" />
          <line x1="40" y1="52" x2="24" y2="34" />
          <line x1="-40" y1="52" x2="-24" y2="34" />
          <line x1="-56" y1="32" x2="-36" y2="20" />
          <line x1="-56" y1="-32" x2="-36" y2="-20" />
        </g>
        {/* Diamond glint star */}
        <path d="M-24,-34 L-24,-46 M-24,-34 L-24,-22 M-24,-34 L-36,-34 M-24,-34 L-12,-34" stroke="#ffffff" strokeWidth="1.8" strokeLinecap="round" className="theme-ruby-shimmer" />
      </g>

      {/* Secondary Marquise Ruby Gem — Bottom Right */}
      <g transform="translate(1335 765) rotate(22)" className="theme-float-ambient" style={{ animationDelay: '-2.6s' }}>
        <path d="M0,-58 C26,-30 26,30 0,58 C-26,30 -26,-30 0,-58 Z" fill="url(#wr-gem-face)" fillOpacity="0.30" stroke="#9f1239" strokeWidth="1.2" strokeOpacity="0.6" />
        <path d="M0,-36 C14,-18 14,18 0,36 C-14,18 -14,-18 0,-36 Z" fill="url(#wr-gem-table)" fillOpacity="0.38" stroke="#fecdd3" strokeWidth="0.9" />
        <line x1="0" y1="-58" x2="0" y2="58" stroke="#fff1f2" strokeWidth="0.8" strokeOpacity="0.65" />
        <line x1="-18" y1="0" x2="18" y2="0" stroke="#fff1f2" strokeWidth="0.8" strokeOpacity="0.65" />
        <circle cx="0" cy="-58" r="3.5" fill="url(#wr-plat)" />
        <circle cx="0" cy="58" r="3.5" fill="url(#wr-plat)" />
      </g>

      {/* Delicate Accent Ruby Stud — Bottom Left */}
      <g transform="translate(76 832) rotate(45)" opacity="0.55">
        <rect x="-14" y="-14" width="28" height="28" rx="3" fill="url(#wr-gem-face)" fillOpacity="0.32" stroke="#be123c" strokeWidth="1.2" />
        <rect x="-7" y="-7" width="14" height="14" rx="1" fill="#fda4af" fillOpacity="0.45" />
      </g>
    </svg>
  );
}

function SpiderManSymbioteBackdrop() {
  return (
    <svg viewBox="0 0 1440 900" preserveAspectRatio="xMidYMid slice" className="w-full h-full">
      <defs>
        <radialGradient id="sym-sheen" cx="80%" cy="46%" r="42%">
          <stop offset="0%" stopColor="#ffffff" stopOpacity="0.09" />
          <stop offset="55%" stopColor="#94a3b8" stopOpacity="0.025" />
          <stop offset="100%" stopColor="#000000" stopOpacity="0" />
        </radialGradient>
      </defs>
      <rect width="1440" height="900" fill="url(#sym-sheen)" />

      {/* Top-Right Razor Symbiote Spider-Web */}
      <g stroke="#f8fafc" fill="none" opacity="0.22">
        <line x1="1440" y1="0" x2="1080" y2="340" strokeWidth="1.1" />
        <line x1="1440" y1="0" x2="1175" y2="415" strokeWidth="1.1" />
        <line x1="1440" y1="0" x2="1285" y2="455" strokeWidth="1.1" />
        <line x1="1440" y1="0" x2="1385" y2="465" strokeWidth="1.1" />
        <line x1="1440" y1="0" x2="1020" y2="215" strokeWidth="1.1" />
        <line x1="1440" y1="0" x2="990" y2="105" strokeWidth="1.1" />
        {[85, 160, 240, 330].map((r) => (
          <path
            key={r}
            d={`M${1440 - r},0 Q${1440 - r * 0.92},${r * 0.34} ${1440 - r * 0.72},${r * 0.68} Q${1440 - r * 0.42},${r * 0.88} ${1440},${r}`}
            strokeWidth="0.95"
          />
        ))}
      </g>

      {/* Bottom-Left Subtle Web Corner */}
      <g stroke="#f8fafc" fill="none" opacity="0.14">
        <line x1="0" y1="900" x2="290" y2="620" strokeWidth="1" />
        <line x1="0" y1="900" x2="355" y2="730" strokeWidth="1" />
        <line x1="0" y1="900" x2="200" y2="565" strokeWidth="1" />
        {[90, 175, 265].map((r) => (
          <path
            key={r}
            d={`M0,${900 - r} Q${r * 0.45},${900 - r * 0.75} ${r * 0.75},${900 - r * 0.42} Q${r * 0.9},${900 - r * 0.15} ${r},900`}
            strokeWidth="0.85"
          />
        ))}
      </g>

      {/* Iconic Stark-White Symbiote Spider Crest — Right-Flank Sculptural Relief */}
      <g transform="translate(1225 485) scale(1.12)" fill="#ffffff" fillOpacity="0.11" stroke="#ffffff" strokeOpacity="0.34" strokeWidth="1.4" className="theme-symbiote-pulse">
        {/* Sharp Venom/Symbiote Head + Torso + Elongated Abdomen */}
        <path d="M0,-82 L16,-56 L12,-34 L0,-24 L-12,-34 L-16,-56 Z" />
        <path d="M0,-22 L24,6 L14,52 L0,96 L-14,52 L-24,6 Z" />
        {/* 4 Left Sweeping Jagged Symbiote Legs */}
        <path d="M-12,-46 L-76,-124 L-146,-142 L-92,-98 L-20,-34 Z" />
        <path d="M-16,-24 L-112,-68 L-172,-44 L-104,-42 L-20,-10 Z" />
        <path d="M-20,6 L-118,22 L-168,86 L-102,42 L-16,22 Z" />
        <path d="M-14,34 L-86,104 L-118,176 L-64,114 L-8,50 Z" />
        {/* 4 Right Sweeping Jagged Symbiote Legs */}
        <path d="M12,-46 L76,-124 L146,-142 L92,-98 L20,-34 Z" />
        <path d="M16,-24 L112,-68 L172,-44 L104,-42 L20,-10 Z" />
        <path d="M20,6 L118,22 L168,86 L102,42 L16,22 Z" />
        <path d="M14,34 L86,104 L118,176 L64,114 L8,50 Z" />
      </g>

      {/* Organic Liquid Symbiote Tendril Veins — Edge Framing */}
      <g fill="none" stroke="#ffffff" strokeOpacity="0.16" strokeLinecap="round" className="theme-arc-pulse">
        <path d="M1440,560 C1380,585 1350,645 1295,675 C1240,705 1210,760 1165,815" strokeWidth="2.4" />
        <path d="M1440,605 C1390,635 1365,690 1320,740 C1285,780 1260,835 1235,900" strokeWidth="1.5" />
        <path d="M0,180 C65,165 110,120 165,92 C210,70 250,35 285,0" strokeWidth="1.6" />
      </g>
    </svg>
  );
}

function SpiderManClassicBackdrop() {
  return (
    <svg viewBox="0 0 1440 900" preserveAspectRatio="xMidYMid slice" className="w-full h-full">
      <defs>
        <radialGradient id="smc-red" cx="85%" cy="16%" r="36%">
          <stop offset="0%" stopColor="#ef233c" stopOpacity="0.22" />
          <stop offset="100%" stopColor="#ef233c" stopOpacity="0" />
        </radialGradient>
        <radialGradient id="smc-blue" cx="15%" cy="84%" r="38%">
          <stop offset="0%" stopColor="#2563eb" stopOpacity="0.22" />
          <stop offset="100%" stopColor="#2563eb" stopOpacity="0" />
        </radialGradient>
      </defs>
      <rect width="1440" height="900" fill="url(#smc-red)" />
      <rect width="1440" height="900" fill="url(#smc-blue)" />

      {/* Crisp Tensile Radial Spider-Web Top-Right */}
      <g stroke="#ffffff" fill="none" opacity="0.18">
        <line x1="1440" y1="0" x2="1040" y2="380" strokeWidth="1.2" />
        <line x1="1440" y1="0" x2="1150" y2="450" strokeWidth="1.2" />
        <line x1="1440" y1="0" x2="1275" y2="480" strokeWidth="1.2" />
        <line x1="1440" y1="0" x2="1380" y2="490" strokeWidth="1.2" />
        <line x1="1440" y1="0" x2="980" y2="235" strokeWidth="1.2" />
        <line x1="1440" y1="0" x2="960" y2="110" strokeWidth="1.2" />
        {[80, 155, 240, 335, 430].map((r) => (
          <path
            key={r}
            d={`M${1440 - r},0 Q${1440 - r * 0.88},${r * 0.42} ${1440 - r * 0.65},${r * 0.72} Q${1440 - r * 0.35},${r * 0.90} 1440,${r}`}
            strokeWidth="1"
          />
        ))}
      </g>

      {/* Classic Spider Emblem Medallion — Right Canvas */}
      <g transform="translate(1255 565)" opacity="0.22">
        <circle r="118" fill="none" stroke="#ef233c" strokeWidth="2" />
        <circle r="102" fill="none" stroke="#ffffff" strokeWidth="0.9" strokeDasharray="4 6" />
        <g fill="#08122b" stroke="#ffffff" strokeWidth="1.8">
          <ellipse cx="0" cy="-24" rx="14" ry="18" />
          <ellipse cx="0" cy="18" rx="22" ry="32" />
        </g>
        <g fill="none" stroke="#ffffff" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
          <path d="M-12,-28 L-52,-68 L-76,-42" />
          <path d="M12,-28 L52,-68 L76,-42" />
          <path d="M-16,-10 L-72,-28 L-88,8" />
          <path d="M16,-10 L72,-28 L88,8" />
          <path d="M-18,12 L-74,24 L-76,66" />
          <path d="M18,12 L74,24 L76,66" />
          <path d="M-14,34 L-48,74 L-36,96" />
          <path d="M14,34 L48,74 L36,96" />
        </g>
      </g>

      {/* Subtle White Optic Eye-Lens Accent — Bottom-Left */}
      <path d="M46 844 C82 790 144 786 178 824 C132 848 82 854 46 844 Z" fill="#ffffff" fillOpacity="0.10" stroke="#08122b" strokeWidth="3" strokeOpacity="0.45" />
    </svg>
  );
}

function SpiderVerseBackdrop() {
  return (
    <svg viewBox="0 0 1440 900" preserveAspectRatio="xMidYMid slice" className="w-full h-full">
      <defs>
        <pattern id="sv-halftone" width="16" height="16" patternUnits="userSpaceOnUse">
          <circle cx="4" cy="4" r="1.9" fill="#ff1744" fillOpacity="0.18" />
          <circle cx="12" cy="12" r="1.4" fill="#00e5ff" fillOpacity="0.15" />
        </pattern>
      </defs>
      {/* Comic Halftone Corner Bursts */}
      <polygon points="940,0 1440,0 1440,420" fill="url(#sv-halftone)" />
      <polygon points="0,560 360,900 0,900" fill="url(#sv-halftone)" />

      {/* Chromatic-Offset Glitch Spider-Web (Cyan + Red Layer Split) */}
      <g transform="translate(-4 -3)" stroke="#00e5ff" strokeOpacity="0.22" fill="none">
        <line x1="1440" y1="0" x2="1080" y2="330" strokeWidth="1.4" />
        <line x1="1440" y1="0" x2="1200" y2="410" strokeWidth="1.4" />
        <line x1="1440" y1="0" x2="1340" y2="440" strokeWidth="1.4" />
        <path d="M1190,0 Q1245,140 1440,250" strokeWidth="1.2" />
        <path d="M1080,0 Q1170,210 1440,360" strokeWidth="1.2" />
      </g>
      <g transform="translate(4 3)" stroke="#ff1744" strokeOpacity="0.26" fill="none">
        <line x1="1440" y1="0" x2="1080" y2="330" strokeWidth="1.4" />
        <line x1="1440" y1="0" x2="1200" y2="410" strokeWidth="1.4" />
        <line x1="1440" y1="0" x2="1340" y2="440" strokeWidth="1.4" />
        <path d="M1190,0 Q1245,140 1440,250" strokeWidth="1.2" />
        <path d="M1080,0 Q1170,210 1440,360" strokeWidth="1.2" />
      </g>

      {/* Spray-Stencil Glitch Spider — Right Canvas */}
      <g transform="translate(1245 535)" className="theme-float-ambient">
        <g transform="translate(-5 -3)" opacity="0.24" stroke="#00e5ff" strokeWidth="3" fill="none" strokeLinecap="round" className="theme-glitch-shift">
          <path d="M0,-34 L16,0 L0,46 L-16,0 Z" />
          <path d="M-12,-14 L-68,-54 L-92,-16 M12,-14 L68,-54 L92,-16 M-16,4 L-84,18 L-74,64 M16,4 L84,18 L74,64 M-10,24 L-52,78 M10,24 L52,78" />
        </g>
        <g transform="translate(4 2)" opacity="0.28" stroke="#ff1744" strokeWidth="3" fill="#ff1744" fillOpacity="0.16" strokeLinecap="round">
          <path d="M0,-34 L16,0 L0,46 L-16,0 Z" />
          <path fill="none" d="M-12,-14 L-68,-54 L-92,-16 M12,-14 L68,-54 L92,-16 M-16,4 L-84,18 L-74,64 M16,4 L84,18 L74,64 M-10,24 L-52,78 M10,24 L52,78" />
        </g>
      </g>

      {/* Diagonal Comic Speed Lines */}
      <g stroke="#ffffff" strokeOpacity="0.09" strokeWidth="1.2">
        <line x1="1380" y1="680" x2="1440" y2="620" />
        <line x1="1340" y1="740" x2="1440" y2="640" />
        <line x1="1290" y1="810" x2="1440" y2="660" />
      </g>
    </svg>
  );
}

function IronManMark85Backdrop() {
  return (
    <svg viewBox="0 0 1440 900" preserveAspectRatio="xMidYMid slice" className="w-full h-full">
      <defs>
        <radialGradient id="im85-arc-glow" cx="50%" cy="50%" r="50%">
          <stop offset="0%" stopColor="#ffffff" stopOpacity="0.92" />
          <stop offset="28%" stopColor="#7df9ff" stopOpacity="0.58" />
          <stop offset="60%" stopColor="#00c8ff" stopOpacity="0.18" />
          <stop offset="100%" stopColor="#00c8ff" stopOpacity="0" />
        </radialGradient>
        <linearGradient id="im85-gold" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#fff3b0" />
          <stop offset="50%" stopColor="#d4af37" />
          <stop offset="100%" stopColor="#8a6510" />
        </linearGradient>
        <radialGradient id="im85-crimson-depth" cx="20%" cy="20%" r="70%">
          <stop offset="0%" stopColor="#b91c1c" stopOpacity="0.22" />
          <stop offset="100%" stopColor="#260609" stopOpacity="0" />
        </radialGradient>
      </defs>

      <rect width="1440" height="900" fill="url(#im85-crimson-depth)" />

      {/* Mark 85 Chamfered Crimson-Gold Armor Plate Seams */}
      <g fill="none" stroke="url(#im85-gold)" strokeOpacity="0.32" strokeWidth="1.4">
        <path d="M0,78 L110,78 L142,46 L420,46" />
        <path d="M1020,46 L1298,46 L1330,78 L1440,78" />
        <path d="M0,842 L130,842 L168,874 L480,874" />
        <path d="M980,874 L1272,874 L1310,842 L1440,842" />
      </g>

      {/* ICONIC IRON MAN MARK 85 ARC REACTOR ("HEART") — Right Canvas Depth */}
      <g transform="translate(1235 450)">
        {/* Soft Plasma Aura */}
        <circle r="210" fill="url(#im85-arc-glow)" opacity="0.45" className="theme-arc-pulse" />
        {/* Outer Gold-Titanium Hexagonal Armor Bezel */}
        <polygon
          points="0,-142 123,-71 123,71 0,142 -123,71 -123,-71"
          fill="#1b0507"
          fillOpacity="0.58"
          stroke="url(#im85-gold)"
          strokeWidth="2.5"
          strokeOpacity="0.62"
        />
        <polygon
          points="0,-124 107,-62 107,62 0,124 -107,62 -107,-62"
          fill="none"
          stroke="#7df9ff"
          strokeWidth="1"
          strokeOpacity="0.42"
        />
        {/* Rotating Repulsor Emitter Turbine Ring */}
        <g className="theme-spin-slow">
          <circle r="96" fill="none" stroke="#7df9ff" strokeWidth="2.2" strokeDasharray="18 12" strokeOpacity="0.55" />
          {[0, 36, 72, 108, 144, 180, 216, 252, 288, 324].map((deg) => (
            <rect
              key={deg}
              x="-5"
              y="-108"
              width="10"
              height="18"
              rx="2"
              fill="url(#im85-gold)"
              fillOpacity="0.55"
              transform={`rotate(${deg})`}
            />
          ))}
        </g>
        {/* Counter-Rotating Inner Plasma Coil */}
        <g className="theme-spin-reverse">
          <circle r="70" fill="none" stroke="#e0faff" strokeWidth="1.4" strokeDasharray="8 8" strokeOpacity="0.55" />
        </g>
        {/* Signature Mark 85 Inverted Triangular Arc Reactor Core */}
        <polygon
          points="-56,-36 56,-36 0,66"
          fill="#7df9ff"
          fillOpacity="0.22"
          stroke="#b8fdff"
          strokeWidth="3"
          strokeLinejoin="round"
          strokeOpacity="0.78"
        />
        <polygon
          points="-34,-22 34,-22 0,38"
          fill="#ffffff"
          fillOpacity="0.52"
          stroke="#7df9ff"
          strokeWidth="1.6"
          strokeLinejoin="round"
          className="theme-arc-pulse"
        />
      </g>

      {/* REPULSOR STABILIZER TURBINE PROPELLER #1 — Top-Right */}
      <g transform="translate(1332 132)" opacity="0.45">
        <circle r="68" fill="#1d0507" fillOpacity="0.5" stroke="url(#im85-gold)" strokeWidth="2" />
        <circle r="54" fill="none" stroke="#7df9ff" strokeWidth="1" strokeDasharray="6 6" />
        <g className="theme-spin-slow">
          {[0, 45, 90, 135, 180, 225, 270, 315].map((deg) => (
            <path
              key={deg}
              d="M-3,-14 L8,-50 L16,-44 L6,-12 Z"
              fill="url(#im85-gold)"
              fillOpacity="0.65"
              stroke="#fff3b0"
              strokeWidth="0.6"
              transform={`rotate(${deg})`}
            />
          ))}
        </g>
        <circle r="15" fill="#7df9ff" fillOpacity="0.45" stroke="#ffffff" strokeWidth="1.2" />
      </g>

      {/* REPULSOR STABILIZER TURBINE PROPELLER #2 — Bottom-Right */}
      <g transform="translate(1332 768)" opacity="0.42">
        <circle r="62" fill="#1d0507" fillOpacity="0.5" stroke="url(#im85-gold)" strokeWidth="1.8" />
        <circle r="48" fill="none" stroke="#7df9ff" strokeWidth="1" strokeDasharray="5 5" />
        <g className="theme-spin-reverse">
          {[0, 45, 90, 135, 180, 225, 270, 315].map((deg) => (
            <path
              key={deg}
              d="M-3,-12 L-8,-44 L-15,-38 L-5,-10 Z"
              fill="url(#im85-gold)"
              fillOpacity="0.62"
              stroke="#fff3b0"
              strokeWidth="0.6"
              transform={`rotate(${deg})`}
            />
          ))}
        </g>
        <circle r="13" fill="#7df9ff" fillOpacity="0.45" stroke="#ffffff" strokeWidth="1.2" />
      </g>
    </svg>
  );
}

function IronManJarvisBackdrop() {
  return (
    <svg viewBox="0 0 1440 900" preserveAspectRatio="xMidYMid slice" className="w-full h-full">
      <defs>
        <radialGradient id="jv-glow" cx="80%" cy="48%" r="40%">
          <stop offset="0%" stopColor="#00e5ff" stopOpacity="0.16" />
          <stop offset="60%" stopColor="#0284c7" stopOpacity="0.05" />
          <stop offset="100%" stopColor="#000000" stopOpacity="0" />
        </radialGradient>
      </defs>
      <rect width="1440" height="900" fill="url(#jv-glow)" />

      {/* Helmet Visor Curvature Arcs */}
      <g fill="none" stroke="#00e5ff" strokeOpacity="0.22">
        <path d="M64,120 C24,320 24,580 64,780" strokeWidth="1.6" />
        <path d="M1376,120 C1416,320 1416,580 1376,780" strokeWidth="1.6" />
        <path d="M84,180 C52,350 52,550 84,720" strokeWidth="0.9" strokeDasharray="4 8" />
        <path d="M1356,180 C1388,350 1388,550 1356,720" strokeWidth="0.9" strokeDasharray="4 8" />
      </g>

      {/* Concentric J.A.R.V.I.S. Orbital Targeting Reticle — Right Flank */}
      <g transform="translate(1225 450)" opacity="0.46">
        <g className="theme-spin-slow">
          <circle r="185" fill="none" stroke="#00e5ff" strokeWidth="1.2" strokeDasharray="42 18 8 18" />
          <circle r="146" fill="none" stroke="#ffb703" strokeWidth="1.8" strokeDasharray="24 44" />
        </g>
        <g className="theme-spin-reverse">
          <circle r="112" fill="none" stroke="#00e5ff" strokeWidth="2.2" strokeDasharray="65 25" />
          <circle r="76" fill="none" stroke="#67e8f9" strokeWidth="1" strokeDasharray="4 6" />
        </g>
        {/* Crosshair Ticks */}
        <line x1="-205" y1="0" x2="-156" y2="0" stroke="#00e5ff" strokeWidth="1.5" />
        <line x1="156" y1="0" x2="205" y2="0" stroke="#00e5ff" strokeWidth="1.5" />
        <line x1="0" y1="-205" x2="0" y2="-156" stroke="#ffb703" strokeWidth="1.5" />
        <line x1="0" y1="156" x2="0" y2="205" stroke="#ffb703" strokeWidth="1.5" />
        <circle r="22" fill="none" stroke="#ffb703" strokeWidth="1.6" />
        <circle r="6" fill="#00e5ff" className="theme-arc-pulse" />
      </g>

      {/* Top HUD Telemetry Bearing Scale */}
      <g stroke="#00e5ff" strokeOpacity="0.22" strokeWidth="1">
        {[520, 560, 600, 640, 680, 720, 760, 800, 840, 880, 920].map((x, idx) => (
          <line key={x} x1={x} y1="62" x2={x} y2={idx % 2 === 0 ? '74' : '69'} />
        ))}
      </g>
    </svg>
  );
}

function IronManStarkBackdrop() {
  return (
    <svg viewBox="0 0 1440 900" preserveAspectRatio="xMidYMid slice" className="w-full h-full">
      <defs>
        <radialGradient id="ims-glow" cx="82%" cy="28%" r="36%">
          <stop offset="0%" stopColor="#38bdf8" stopOpacity="0.14" />
          <stop offset="55%" stopColor="#d4af37" stopOpacity="0.06" />
          <stop offset="100%" stopColor="#000000" stopOpacity="0" />
        </radialGradient>
      </defs>
      <rect width="1440" height="900" fill="url(#ims-glow)" />

      {/* Malibu CAD Repulsor Blueprint Schematic */}
      <g transform="translate(1245 300)" opacity="0.34">
        <circle r="170" fill="none" stroke="#38bdf8" strokeWidth="1" strokeDasharray="6 6" />
        <circle r="128" fill="none" stroke="#e5be65" strokeWidth="1.3" />
        <g className="theme-spin-slow">
          {[0, 30, 60, 90, 120, 150, 180, 210, 240, 270, 300, 330].map((deg) => (
            <line key={deg} x1="0" y1="-128" x2="0" y2="-112" stroke="#e5be65" strokeWidth="2.2" transform={`rotate(${deg})`} />
          ))}
        </g>
        <polygon points="0,-78 68,39 -68,39" fill="none" stroke="#dc2626" strokeWidth="1.5" strokeOpacity="0.7" />
        <circle r="38" fill="none" stroke="#38bdf8" strokeWidth="1.8" />
        <line x1="-195" y1="0" x2="195" y2="0" stroke="#38bdf8" strokeWidth="0.7" strokeOpacity="0.45" />
        <line x1="0" y1="-195" x2="0" y2="195" stroke="#38bdf8" strokeWidth="0.7" strokeOpacity="0.45" />
      </g>

      {/* Vernier Caliper Ruler — Right Margin */}
      <g stroke="#e5be65" strokeOpacity="0.24" strokeWidth="1">
        {Array.from({ length: 24 }).map((_, i) => (
          <line key={i} x1="1426" y1={140 + i * 26} x2={i % 4 === 0 ? '1402' : '1414'} y2={140 + i * 26} />
        ))}
      </g>
    </svg>
  );
}

function DoomsdayLatveriaBackdrop() {
  return (
    <svg viewBox="0 0 1440 900" preserveAspectRatio="xMidYMid slice" className="w-full h-full">
      <defs>
        <radialGradient id="dl-emerald" cx="84%" cy="50%" r="38%">
          <stop offset="0%" stopColor="#10b981" stopOpacity="0.16" />
          <stop offset="100%" stopColor="#10b981" stopOpacity="0" />
        </radialGradient>
      </defs>
      <rect width="1440" height="900" fill="url(#dl-emerald)" />

      {/* Riveted Latverian Steel Armor Plate Borders */}
      <g fill="none" stroke="#cbd5e1" strokeOpacity="0.22" strokeWidth="1.4">
        <path d="M24,72 L132,72 L162,102 L162,155" />
        <path d="M1416,72 L1308,72 L1278,102 L1278,155" />
        <path d="M1416,845 L1296,845 L1266,815" />
      </g>
      {/* Armor Corner Hex Bolts */}
      {[
        [1392, 92], [1392, 825], [1355, 92], [1355, 825]
      ].map(([cx, cy], idx) => (
        <g key={idx} transform={`translate(${cx} ${cy})`} opacity="0.34">
          <polygon points="0,-7 6,-3.5 6,3.5 0,7 -6,3.5 -6,-3.5" fill="#94a3b8" stroke="#0f172a" strokeWidth="1" />
        </g>
      ))}

      {/* Mystic Emerald Arcane Seal — Right Flank */}
      <g transform="translate(1240 465)" opacity="0.34">
        <g className="theme-spin-slow">
          <circle r="158" fill="none" stroke="#10b981" strokeWidth="1.5" strokeDasharray="10 6" />
          <polygon points="0,-138 119,69 -119,69" fill="none" stroke="#34d399" strokeWidth="1.3" />
          <polygon points="0,138 119,-69 -119,-69" fill="none" stroke="#34d399" strokeWidth="1.3" />
        </g>
        <circle r="78" fill="none" stroke="#cbd5e1" strokeWidth="1.2" />
        <polygon points="0,-42 36,0 0,42 -36,0" fill="#10b981" fillOpacity="0.16" stroke="#6ee7b7" strokeWidth="1.4" />
      </g>
    </svg>
  );
}

function DoomsdayVolcanicBackdrop() {
  return (
    <svg viewBox="0 0 1440 900" preserveAspectRatio="xMidYMid slice" className="w-full h-full">
      <defs>
        <radialGradient id="dv-lava" cx="86%" cy="74%" r="42%">
          <stop offset="0%" stopColor="#ef4444" stopOpacity="0.22" />
          <stop offset="50%" stopColor="#ea580c" stopOpacity="0.08" />
          <stop offset="100%" stopColor="#000000" stopOpacity="0" />
        </radialGradient>
      </defs>
      <rect width="1440" height="900" fill="url(#dv-lava)" />

      {/* Molten Magma Fissures Cracking Across Dark Basalt */}
      <g fill="none" strokeLinecap="round" strokeLinejoin="round">
        <path
          d="M1440,145 L1365,210 L1320,202 L1255,286 L1285,365 L1215,440 L1250,535 L1170,630 L1215,745 L1140,860"
          stroke="#ef4444"
          strokeWidth="4.5"
          strokeOpacity="0.28"
          className="theme-arc-pulse"
        />
        <path
          d="M1440,145 L1365,210 L1320,202 L1255,286 L1285,365 L1215,440 L1250,535 L1170,630 L1215,745 L1140,860"
          stroke="#fb923c"
          strokeWidth="1.4"
          strokeOpacity="0.65"
        />
        <path
          d="M1255,286 L1165,305 L1115,265 M1250,535 L1345,560 L1410,615 M1215,745 L1320,780 L1390,855"
          stroke="#f97316"
          strokeWidth="1.2"
          strokeOpacity="0.45"
        />
        <path
          d="M0,740 L72,775 L125,845 L188,875"
          stroke="#ef4444"
          strokeWidth="2"
          strokeOpacity="0.30"
        />
      </g>
    </svg>
  );
}

function DoomsdayBunkerBackdrop() {
  return (
    <svg viewBox="0 0 1440 900" preserveAspectRatio="xMidYMid slice" className="w-full h-full">
      <defs>
        <pattern id="db-chevrons" width="28" height="28" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
          <rect width="12" height="28" fill="#f59e0b" fillOpacity="0.16" />
        </pattern>
      </defs>
      {/* Subtle Tactical Hazard Trim Strip on Far-Right Bulkhead */}
      <rect x="1420" y="140" width="12" height="620" fill="url(#db-chevrons)" />
      {/* Tactical Radar Arc & Tungsten Bulkhead Seams */}
      <g transform="translate(1250 450)" opacity="0.32">
        <circle r="175" fill="none" stroke="#a855f7" strokeWidth="1.2" strokeDasharray="8 8" />
        <circle r="115" fill="none" stroke="#f59e0b" strokeWidth="1.1" strokeOpacity="0.7" />
        <g className="theme-spin-slow">
          <path d="M0,0 L0,-175 A175,175 0 0,1 124,-124 Z" fill="#a855f7" fillOpacity="0.16" />
        </g>
        <line x1="-185" y1="0" x2="185" y2="0" stroke="#94a3b8" strokeWidth="0.8" />
        <line x1="0" y1="-185" x2="0" y2="185" stroke="#94a3b8" strokeWidth="0.8" />
      </g>
    </svg>
  );
}

function MatrixBackdrop() {
  return (
    <svg viewBox="0 0 1440 900" preserveAspectRatio="xMidYMid slice" className="w-full h-full">
      <defs>
        <linearGradient id="mx-fade" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#22ff66" stopOpacity="0" />
          <stop offset="45%" stopColor="#22ff66" stopOpacity="0.34" />
          <stop offset="92%" stopColor="#bbf7d0" stopOpacity="0.58" />
          <stop offset="100%" stopColor="#22ff66" stopOpacity="0" />
        </linearGradient>
      </defs>

      {/* Crisp Phosphor Vector Kernel Grid */}
      <g stroke="#22ff66" strokeOpacity="0.06" strokeWidth="1">
        {[180, 360, 540, 720, 900, 1080, 1260].map((x) => (
          <line key={x} x1={x} y1="0" x2={x} y2="900" />
        ))}
        {[180, 360, 540, 720].map((y) => (
          <line key={y} x1="0" y1={y} x2="1440" y2={y} />
        ))}
      </g>

      {/* Subtle Animated Digital Rain Glyph Streams (Right & Outer Margins) */}
      <g fontFamily="monospace" fontSize="14" fontWeight="700" fill="url(#mx-fade)">
        {MATRIX_COLS.map((col, idx) => (
          <g
            key={idx}
            className="theme-matrix-fall"
            style={{ animationDuration: col.dur, animationDelay: col.delay }}
          >
            {col.glyphs.split('').map((ch, i) => (
              <text key={i} x={col.x} y={i * 26 - 120}>
                {ch}
              </text>
            ))}
          </g>
        ))}
      </g>
    </svg>
  );
}

function CyberpunkBackdrop() {
  return (
    <svg viewBox="0 0 1440 900" preserveAspectRatio="xMidYMid slice" className="w-full h-full">
      <defs>
        <linearGradient id="cp-horizon" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#ff2a85" stopOpacity="0" />
          <stop offset="100%" stopColor="#ff2a85" stopOpacity="0.22" />
        </linearGradient>
      </defs>

      {/* Synthwave Perspective Horizon Grid at Bottom Edge */}
      <g stroke="#00f0ff" strokeOpacity="0.18" strokeWidth="1">
        <rect x="0" y="690" width="1440" height="210" fill="url(#cp-horizon)" stroke="none" />
        <line x1="0" y1="710" x2="1440" y2="710" stroke="#ff2a85" strokeOpacity="0.32" />
        <line x1="0" y1="742" x2="1440" y2="742" />
        <line x1="0" y1="786" x2="1440" y2="786" />
        <line x1="0" y1="844" x2="1440" y2="844" />
        {[-360, -180, 0, 180, 360, 540, 720, 900, 1080, 1260, 1440, 1620, 1800].map((x) => (
          <line key={x} x1="720" y1="690" x2={x} y2="900" />
        ))}
      </g>

      {/* Neural PCB Circuit Conduits — Right Flank */}
      <g fill="none" strokeWidth="1.5">
        <path d="M1440,120 L1320,120 L1275,165 L1275,285 L1235,325" stroke="#00f0ff" strokeOpacity="0.36" />
        <circle cx="1235" cy="325" r="4.5" fill="#00f0ff" fillOpacity="0.6" />
        <path d="M1440,168 L1350,168 L1315,203 L1315,380 L1360,425" stroke="#ff2a85" strokeOpacity="0.42" />
        <circle cx="1360" cy="425" r="4.5" fill="#ff2a85" fillOpacity="0.7" />
        <path d="M1440,540 L1340,540 L1295,585 L1295,650" stroke="#00f0ff" strokeOpacity="0.28" />
        <circle cx="1295" cy="650" r="4" fill="#00f0ff" fillOpacity="0.5" />
      </g>
    </svg>
  );
}

function GoldBronzeBackdrop() {
  return (
    <svg viewBox="0 0 1440 900" preserveAspectRatio="xMidYMid slice" className="w-full h-full">
      <defs>
        <radialGradient id="gb-warm" cx="84%" cy="32%" r="38%">
          <stop offset="0%" stopColor="#d99352" stopOpacity="0.16" />
          <stop offset="100%" stopColor="#d99352" stopOpacity="0" />
        </radialGradient>
      </defs>
      <rect width="1440" height="900" fill="url(#gb-warm)" />

      {/* Horology Sunburst Guilloché & Rose-Bronze Tourbillon Balance Wheel */}
      <g transform="translate(1250 320)" opacity="0.34">
        <circle r="196" fill="none" stroke="#d99352" strokeWidth="0.9" strokeDasharray="3 7" />
        <circle r="154" fill="none" stroke="#f0b87d" strokeWidth="1.4" />
        <g className="theme-spin-slow">
          {[0, 20, 40, 60, 80, 100, 120, 140, 160, 180, 200, 220, 240, 260, 280, 300, 320, 340].map((deg) => (
            <line key={deg} x1="0" y1="-154" x2="0" y2="-142" stroke="#f0b87d" strokeWidth="1.6" transform={`rotate(${deg})`} />
          ))}
          <circle r="92" fill="none" stroke="#c98a4b" strokeWidth="2" />
          {[0, 120, 240].map((deg) => (
            <line key={deg} x1="0" y1="0" x2="0" y2="-92" stroke="#e5b887" strokeWidth="2.4" transform={`rotate(${deg})`} />
          ))}
        </g>
        <circle r="24" fill="#120e0b" stroke="#fae0c3" strokeWidth="1.6" />
        <circle r="7" fill="#d99352" />
      </g>
    </svg>
  );
}

function GoldSovereignBackdrop() {
  return (
    <svg viewBox="0 0 1440 900" preserveAspectRatio="xMidYMid slice" className="w-full h-full">
      <defs>
        <linearGradient id="gs-gold" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#fff4cc" />
          <stop offset="50%" stopColor="#c8a23c" />
          <stop offset="100%" stopColor="#7a5c0e" />
        </linearGradient>
      </defs>
      {/* Double-Fillet 24K Electrum Architectural Crown Frame */}
      <rect x="18" y="64" width="1404" height="818" rx="22" fill="none" stroke="url(#gs-gold)" strokeWidth="1.1" strokeOpacity="0.28" />
      <rect x="26" y="72" width="1388" height="802" rx="18" fill="none" stroke="url(#gs-gold)" strokeWidth="0.6" strokeOpacity="0.20" />

      {/* Sovereign 8-Point Faceted Bullion Star — Right Flank */}
      <g transform="translate(1255 445)" opacity="0.28">
        <circle r="158" fill="none" stroke="url(#gs-gold)" strokeWidth="1" />
        <circle r="146" fill="none" stroke="url(#gs-gold)" strokeWidth="0.7" strokeDasharray="3 6" />
        <polygon
          points="0,-134 20,-26 134,0 20,26 0,134 -20,26 -134,0 -20,-26"
          fill="url(#gs-gold)"
          fillOpacity="0.22"
          stroke="#fff4cc"
          strokeWidth="1"
        />
        <polygon
          points="0,-86 14,-14 86,0 14,14 0,86 -14,14 -86,0 -14,-14"
          transform="rotate(45)"
          fill="none"
          stroke="#c8a23c"
          strokeWidth="1"
        />
        <circle r="14" fill="#050507" stroke="#fff4cc" strokeWidth="1.4" />
      </g>
    </svg>
  );
}

function GlassClearMilkBackdrop() {
  return (
    <svg viewBox="0 0 1440 900" preserveAspectRatio="xMidYMid slice" className="w-full h-full">
      <defs>
        <linearGradient id="gc-prism" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#ffffff" stopOpacity="0.58" />
          <stop offset="50%" stopColor="#7dd3fc" stopOpacity="0.22" />
          <stop offset="100%" stopColor="#0284c7" stopOpacity="0.14" />
        </linearGradient>
      </defs>
      {/* Refractive Frosted Sapphire Ice-Crystal Prisms */}
      <g transform="translate(1260 220)" opacity="0.65" className="theme-float-ambient">
        <polygon points="0,-125 96,-48 72,88 -42,108 -104,12 -64,-96" fill="url(#gc-prism)" stroke="#ffffff" strokeWidth="1.4" />
        <polygon points="0,-125 24,-10 72,88" fill="#ffffff" fillOpacity="0.22" />
        <polygon points="0,-125 96,-48 24,-10" fill="#38bdf8" fillOpacity="0.16" />
        <line x1="-104" y1="12" x2="24" y2="-10" stroke="#ffffff" strokeWidth="1.1" />
        <line x1="-42" y1="108" x2="24" y2="-10" stroke="#ffffff" strokeWidth="1.1" />
      </g>
      {/* Caustic Light Shafts */}
      <g stroke="#ffffff" strokeOpacity="0.45" strokeWidth="1.2">
        <line x1="980" y1="0" x2="1440" y2="460" />
        <line x1="1080" y1="0" x2="1440" y2="360" />
      </g>
    </svg>
  );
}

function GlassSmokedSatinBackdrop() {
  return (
    <svg viewBox="0 0 1440 900" preserveAspectRatio="xMidYMid slice" className="w-full h-full">
      <defs>
        <linearGradient id="gsm-rib" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0%" stopColor="#7dd3fc" stopOpacity="0.02" />
          <stop offset="50%" stopColor="#e2e8f0" stopOpacity="0.11" />
          <stop offset="100%" stopColor="#7dd3fc" stopOpacity="0.02" />
        </linearGradient>
      </defs>
      {/* Architectural Vertical Fluted Smoked-Crystal Glass Ribs */}
      {[1140, 1184, 1228, 1272, 1316, 1360, 1404].map((x) => (
        <rect key={x} x={x} y="0" width="26" height="900" fill="url(#gsm-rib)" />
      ))}
      <circle cx="1270" cy="240" r="165" fill="none" stroke="#7dd3fc" strokeOpacity="0.18" strokeWidth="1.2" />
      <circle cx="1270" cy="240" r="112" fill="none" stroke="#f8fafc" strokeOpacity="0.14" strokeWidth="0.9" />
    </svg>
  );
}

function GlassMicaMilkBackdrop() {
  return (
    <svg viewBox="0 0 1440 900" preserveAspectRatio="xMidYMid slice" className="w-full h-full">
      <defs>
        <linearGradient id="gm-sheet" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#ffffff" stopOpacity="0.52" />
          <stop offset="55%" stopColor="#93c5fd" stopOpacity="0.22" />
          <stop offset="100%" stopColor="#2563eb" stopOpacity="0.12" />
        </linearGradient>
      </defs>
      {/* Layered Silver-Cobalt Mica Mineral Cleavage Planes */}
      <g opacity="0.65">
        <polygon points="1080,68 1405,135 1340,395 1030,320" fill="url(#gm-sheet)" stroke="#ffffff" strokeWidth="1.2" />
        <polygon points="1145,148 1440,210 1385,465 1095,392" fill="url(#gm-sheet)" stroke="#93c5fd" strokeWidth="1" />
        <polygon points="1160,640 1425,688 1390,870 1125,820" fill="url(#gm-sheet)" stroke="#ffffff" strokeWidth="1" />
      </g>
    </svg>
  );
}

const BACKDROP_RENDERERS = {
  'forged-carbon': ForgedCarbonBackdrop,
  'white-ruby': WhiteRubyBackdrop,
  'gold-bronze': GoldBronzeBackdrop,
  'gold-sovereign': GoldSovereignBackdrop,
  'glass-clear-milk': GlassClearMilkBackdrop,
  'glass-smoked-satin': GlassSmokedSatinBackdrop,
  'glass-mica-milk': GlassMicaMilkBackdrop,
  'doomsday-latveria': DoomsdayLatveriaBackdrop,
  'doomsday-volcanic': DoomsdayVolcanicBackdrop,
  'doomsday-bunker': DoomsdayBunkerBackdrop,
  'matrix': MatrixBackdrop,
  'cyberpunk': CyberpunkBackdrop,
  'spiderman-classic': SpiderManClassicBackdrop,
  'spiderman-symbiote': SpiderManSymbioteBackdrop,
  'spiderman-spiderverse': SpiderVerseBackdrop,
  'ironman-mark85': IronManMark85Backdrop,
  'ironman-jarvis': IronManJarvisBackdrop,
  'ironman-stark': IronManStarkBackdrop
};

export default React.memo(function ThemeSignatureBackdrop() {
  const { themeId, effectiveVisualMode, prefersReducedMotion, visualSleep } = useTheme();
  const containerRef = useRef(null);
  const prevThemeRef = useRef(themeId);
  const [themePulse, setThemePulse] = useState(false);

  const allowInteractiveMotion =
    effectiveVisualMode !== 'reduced_motion' && !prefersReducedMotion && !visualSleep;

  useEffect(() => {
    if (prevThemeRef.current === themeId) return undefined;
    prevThemeRef.current = themeId;
    if (!allowInteractiveMotion) return undefined;
    setThemePulse(true);
    const timer = window.setTimeout(() => setThemePulse(false), 580);
    return () => window.clearTimeout(timer);
  }, [themeId, allowInteractiveMotion]);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return undefined;

    if (!allowInteractiveMotion) {
      el.style.setProperty('--theme-px', '0');
      el.style.setProperty('--theme-py', '0');
      el.style.setProperty('--theme-mx', '78%');
      el.style.setProperty('--theme-my', '26%');
      return undefined;
    }

    let rafId = 0;
    let nextX = 0.78;
    let nextY = 0.26;
    let lastCommittedX = 0.78;
    let lastCommittedY = 0.26;
    let lastCommitTs = 0;

    const commitPointer = (ts) => {
      rafId = 0;
      const node = containerRef.current;
      if (!node || document.hidden) return;
      if (ts && lastCommitTs && (ts - lastCommitTs) < 32) {
        return;
      }
      if (
        Math.abs(nextX - lastCommittedX) < 0.008 &&
        Math.abs(nextY - lastCommittedY) < 0.008
      ) {
        return;
      }
      lastCommitTs = ts || performance.now();
      lastCommittedX = nextX;
      lastCommittedY = nextY;
      const px = ((nextX - 0.5) * 2).toFixed(3);
      const py = ((nextY - 0.5) * 2).toFixed(3);
      node.style.setProperty('--theme-px', px);
      node.style.setProperty('--theme-py', py);
      node.style.setProperty('--theme-mx', `${(nextX * 100).toFixed(1)}%`);
      node.style.setProperty('--theme-my', `${(nextY * 100).toFixed(1)}%`);
    };

    const handlePointerMove = (event) => {
      if (document.hidden || (typeof document.hasFocus === 'function' && !document.hasFocus())) {
        return;
      }
      const vw = window.innerWidth || 1440;
      const vh = window.innerHeight || 900;
      nextX = Math.max(0, Math.min(1, event.clientX / vw));
      nextY = Math.max(0, Math.min(1, event.clientY / vh));
      if (!rafId) {
        rafId = window.requestAnimationFrame(commitPointer);
      }
    };

    window.addEventListener('pointermove', handlePointerMove, { passive: true });
    return () => {
      window.removeEventListener('pointermove', handlePointerMove);
      if (rafId) window.cancelAnimationFrame(rafId);
    };
  }, [allowInteractiveMotion]);

  const Renderer = BACKDROP_RENDERERS[themeId] || ForgedCarbonBackdrop;

  return (
    <div
      ref={containerRef}
      aria-hidden="true"
      data-theme-backdrop={themeId}
      data-theme-pulse={themePulse ? 'true' : 'false'}
      className="theme-signature-backdrop absolute inset-0 pointer-events-none overflow-hidden z-[1] select-none"
    >
      <div className="theme-interactive-aura" />
      <div className="theme-parallax-layer w-full h-full">
        <Renderer />
      </div>
      <div className="theme-switch-wave" />
    </div>
  );
});
