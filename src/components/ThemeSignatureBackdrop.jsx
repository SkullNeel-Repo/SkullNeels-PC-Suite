import React, { useEffect, useRef, useState } from 'react';
import { useTheme } from '../context/ThemeContext';
import { getThemeCollectorConfig } from '../themes/themeCollectorConfig.mjs';
import { getThemeCollectorArtUrl } from '../themes/themeCollectorArt';
import ThemeKineticHeroLayer, { ThemeStaticEmblemGlow } from './ThemeKineticHeroLayer';

const MATRIX_STREAMS = [
  { x: 46, delay: '-2s', dur: '15s', op: 0.42, glyphs: '01ｱｲｳｴｵ9F2C7A10' },
  { x: 132, delay: '-7s', dur: '19s', op: 0.28, glyphs: 'ｶｷｸｹｺ7E4B018D3F' },
  { x: 248, delay: '-11s', dur: '16s', op: 0.24, glyphs: 'ｻｼｽｾｿ1011A9C4E2' },
  { x: 374, delay: '-4s', dur: '21s', op: 0.22, glyphs: 'ﾀﾁﾂﾃﾄ8B3F01C97A' },
  { x: 512, delay: '-9s', dur: '17s', op: 0.20, glyphs: 'ﾅﾆﾇﾈﾉ0010F4A7D6' },
  { x: 646, delay: '-1s', dur: '22s', op: 0.18, glyphs: 'ﾊﾋﾌﾍﾎ9E21C8B401' },
  { x: 786, delay: '-13s', dur: '18s', op: 0.22, glyphs: 'ﾏﾐﾑﾒﾓ4D7A01E93C' },
  { x: 924, delay: '-6s', dur: '15s', op: 0.30, glyphs: 'ﾔﾕﾖﾗﾘ1100B7F29E' },
  { x: 1038, delay: '-3s', dur: '13s', op: 0.45, glyphs: 'ﾙﾚﾛﾜﾝ01F9E4A27C' },
  { x: 1118, delay: '-8s', dur: '16s', op: 0.54, glyphs: '01ｱｶｻﾀﾅ9F7C2E10ﾏﾔﾗ' },
  { x: 1188, delay: '-1s', dur: '12s', op: 0.62, glyphs: '7A3Eﾊﾋﾌﾍﾎ01018D4C9' },
  { x: 1256, delay: '-10s', dur: '14s', op: 0.68, glyphs: 'F4C2ｱｲｳｴｵ1011A7E90' },
  { x: 1324, delay: '-5s', dur: '11s', op: 0.72, glyphs: '9C01ｻｼｽｾｿ3B8F2A11E' },
  { x: 1392, delay: '-12s', dur: '15s', op: 0.58, glyphs: 'E27Dﾀﾁﾂﾃﾄ0010F9A4C' }
];

/* 1. FORGED CARBON — Supercar Carbon Twill, Aero Louvers & Twin Ember Diffusers */
function ForgedCarbonBackdrop({ uid = 'fc' }) {
  return (
    <svg viewBox="0 0 1440 900" preserveAspectRatio="xMidYMid slice" className="w-full h-full">
      <defs>
        <pattern id={`${uid}-twill`} width="28" height="28" patternUnits="userSpaceOnUse" patternTransform="rotate(32)">
          <rect width="14" height="14" fill="#ffffff" fillOpacity="0.032" />
          <rect x="14" y="14" width="14" height="14" fill="#ffffff" fillOpacity="0.022" />
          <path d="M0,14 L14,0 M14,28 L28,14" stroke="#94a3b8" strokeOpacity="0.06" strokeWidth="1" />
        </pattern>
        <linearGradient id={`${uid}-louver`} x1="0%" y1="0%" x2="100%" y2="0%">
          <stop offset="0%" stopColor="#0f172a" stopOpacity="0.88" />
          <stop offset="65%" stopColor="#1e293b" stopOpacity="0.55" />
          <stop offset="100%" stopColor="#ff5500" stopOpacity="0.45" />
        </linearGradient>
        <radialGradient id={`${uid}-ember`} cx="86%" cy="78%" r="44%">
          <stop offset="0%" stopColor="#ff5500" stopOpacity="0.34" />
          <stop offset="48%" stopColor="#ff5500" stopOpacity="0.10" />
          <stop offset="100%" stopColor="#ff5500" stopOpacity="0" />
        </radialGradient>
        <radialGradient id={`${uid}-cyan`} cx="12%" cy="18%" r="36%">
          <stop offset="0%" stopColor="#22f3c4" stopOpacity="0.16" />
          <stop offset="100%" stopColor="#22f3c4" stopOpacity="0" />
        </radialGradient>
      </defs>

      <rect width="1440" height="900" fill={`url(#${uid}-twill)`} />
      <rect width="1440" height="900" fill={`url(#${uid}-ember)`} />
      <rect width="1440" height="900" fill={`url(#${uid}-cyan)`} />

      {/* Forged carbon geometric chiseled shards — top left & right */}
      <g opacity="0.52">
        <polygon points="0,0 320,0 190,115 0,165" fill="#111827" fillOpacity="0.65" stroke="#22f3c4" strokeOpacity="0.35" strokeWidth="1.2" />
        <polygon points="1040,0 1440,0 1440,260 1185,110" fill="#0f172a" fillOpacity="0.7" stroke="#ff661a" strokeOpacity="0.42" strokeWidth="1.4" />
      </g>

      {/* Supercar Aerodynamic Side Intake Louvers — Right Flank */}
      <g opacity="0.72">
        {[170, 236, 302, 368, 434].map((y, idx) => (
          <g key={y} transform={`translate(${1215 - idx * 14} ${y})`}>
            <polygon
              points="0,0 240,-28 240,14 26,38"
              fill={`url(#${uid}-louver)`}
              stroke="#94a3b8"
              strokeOpacity="0.36"
              strokeWidth="1.1"
            />
            <line x1="22" y1="34" x2="232" y2="10" stroke="#ff661a" strokeOpacity="0.68" strokeWidth="1.8" />
          </g>
        ))}
      </g>

      {/* Twin Glowing Molten Exhaust Diffuser Vents — Lower Right */}
      <g transform="translate(1050 690)" opacity="0.82">
        <path d="M0,120 L75,20 L390,20 L390,210 L0,210 Z" fill="#070a10" fillOpacity="0.72" stroke="#475569" strokeWidth="1.5" />
        {/* Vertical rear diffuser fins */}
        {[95, 165, 235, 305].map((fx) => (
          <line key={fx} x1={fx} y1="20" x2={fx - 26} y2="210" stroke="#94a3b8" strokeOpacity="0.45" strokeWidth="2.5" />
        ))}
        {/* Glowing twin exhaust ports */}
        <polygon points="112,72 192,72 182,124 102,124" fill="#ff5500" fillOpacity="0.28" stroke="#ff8844" strokeWidth="2" className="theme-arc-pulse" />
        <polygon points="222,72 302,72 292,124 212,124" fill="#ff5500" fillOpacity="0.28" stroke="#ff8844" strokeWidth="2" className="theme-arc-pulse" />
        <line x1="88" y1="36" x2="365" y2="36" stroke="#22f3c4" strokeOpacity="0.65" strokeWidth="1.8" />
      </g>

      {/* Carbon telemetry frame brackets */}
      <g stroke="#ff661a" strokeOpacity="0.55" strokeWidth="2" fill="none">
        <path d="M24,62 L24,22 L76,22 M1416,62 L1416,22 L1364,22" />
        <path d="M24,838 L24,878 L76,878 M1416,838 L1416,878 L1364,878" />
      </g>
    </svg>
  );
}

/* 2. WHITE RUBY — Carrara Marble Veins, Faceted Pigeon-Blood Rubies & Platinum Settings */
function WhiteRubyBackdrop({ uid = 'wr' }) {
  return (
    <svg viewBox="0 0 1440 900" preserveAspectRatio="xMidYMid slice" className="w-full h-full">
      <defs>
        <linearGradient id={`${uid}-gem`} x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#ff4d6d" />
          <stop offset="46%" stopColor="#e11d48" />
          <stop offset="100%" stopColor="#7f1d1d" />
        </linearGradient>
        <linearGradient id={`${uid}-table`} x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#ffe4e6" stopOpacity="0.95" />
          <stop offset="52%" stopColor="#e11d48" stopOpacity="0.88" />
          <stop offset="100%" stopColor="#881337" />
        </linearGradient>
        <linearGradient id={`${uid}-plat`} x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#f8fafc" />
          <stop offset="50%" stopColor="#94a3b8" />
          <stop offset="100%" stopColor="#334155" />
        </linearGradient>
        <radialGradient id={`${uid}-glow`} cx="85%" cy="22%" r="42%">
          <stop offset="0%" stopColor="#e11d48" stopOpacity="0.22" />
          <stop offset="55%" stopColor="#fda4af" stopOpacity="0.08" />
          <stop offset="100%" stopColor="#e11d48" stopOpacity="0" />
        </radialGradient>
      </defs>
      <rect width="1440" height="900" fill={`url(#${uid}-glow)`} />

      {/* Organic Carrara Marble Veining (Platinum + Rose-Gold Cracks) */}
      <g fill="none" strokeLinecap="round">
        <path d="M0,180 C160,210 290,115 470,175 C640,230 780,140 990,85 C1150,42 1280,90 1440,24" stroke="#94a3b8" strokeOpacity="0.34" strokeWidth="2.4" />
        <path d="M0,208 C190,235 330,145 510,198 C675,248 845,170 1055,105" stroke="#be123c" strokeOpacity="0.20" strokeWidth="1.1" />
        <path d="M0,740 C220,690 410,775 640,715 C885,650 1090,745 1440,615" stroke="#94a3b8" strokeOpacity="0.32" strokeWidth="2.2" />
        <path d="M180,900 C360,790 540,815 760,725 C980,635 1210,690 1440,545" stroke="#e11d48" strokeOpacity="0.18" strokeWidth="1.2" />
        <path d="M980,0 C1060,165 1120,295 1295,435 C1355,485 1405,540 1440,610" stroke="#64748b" strokeOpacity="0.25" strokeWidth="1.4" />
      </g>

      {/* Faceted Crystal Light Rays */}
      <g opacity="0.22" fill="#e11d48">
        <polygon points="1440,0 1080,0 1440,340" />
        <polygon points="0,900 340,900 0,580" fill="#be123c" opacity="0.55" />
      </g>

      {/* Primary Hero Emerald-Cut Pigeon-Blood Ruby — Top Right */}
      <g transform="translate(1275 215) rotate(-14)" className="theme-float-ambient">
        <polygon points="-76,-98 76,-98 104,-62 104,62 76,98 -76,98 -104,62 -104,-62" fill="none" stroke={`url(#${uid}-plat)`} strokeWidth="5" opacity="0.88" />
        {/* Platinum claw prongs */}
        {[[-76, -98], [76, -98], [76, 98], [-76, 98]].map(([px, py], i) => (
          <circle key={i} cx={px} cy={py} r="7.5" fill={`url(#${uid}-plat)`} stroke="#ffffff" strokeWidth="1.4" />
        ))}
        <polygon points="-66,-86 66,-86 92,-54 92,54 66,86 -66,86 -92,54 -92,-54" fill={`url(#${uid}-gem)`} fillOpacity="0.62" stroke="#9f1239" strokeWidth="1.6" />
        <polygon points="-40,-56 40,-56 58,-34 58,34 40,56 -40,56 -58,34 -58,-34" fill={`url(#${uid}-table)`} fillOpacity="0.72" stroke="#ffe4e6" strokeWidth="1.2" />
        <g stroke="#ffffff" strokeWidth="1.2" strokeOpacity="0.8">
          <line x1="-66" y1="-86" x2="-40" y2="-56" />
          <line x1="66" y1="-86" x2="40" y2="-56" />
          <line x1="92" y1="-54" x2="58" y2="-34" />
          <line x1="92" y1="54" x2="58" y2="34" />
          <line x1="66" y1="86" x2="40" y2="56" />
          <line x1="-66" y1="86" x2="-40" y2="56" />
          <line x1="-92" y1="54" x2="-58" y2="34" />
          <line x1="-92" y1="-54" x2="-58" y2="-34" />
        </g>
        {/* Diamond glint star */}
        <path d="M-40,-56 L-40,-78 M-40,-56 L-40,-34 M-40,-56 L-62,-56 M-40,-56 L-18,-56" stroke="#ffffff" strokeWidth="2.4" strokeLinecap="round" className="theme-ruby-shimmer" />
      </g>

      {/* Secondary Teardrop Pear-Cut Ruby — Bottom Right */}
      <g transform="translate(1310 730) rotate(18)" className="theme-float-ambient" style={{ animationDelay: '-2.2s' }}>
        <path d="M0,-96 C54,-24 64,46 0,92 C-64,46 -54,-24 0,-96 Z" fill={`url(#${uid}-gem)`} fillOpacity="0.54" stroke={`url(#${uid}-plat)`} strokeWidth="3.2" />
        <path d="M0,-58 C30,-10 34,26 0,56 C-34,26 -30,-10 0,-58 Z" fill={`url(#${uid}-table)`} fillOpacity="0.65" stroke="#fff1f2" strokeWidth="1.2" />
        <line x1="0" y1="-96" x2="0" y2="92" stroke="#ffffff" strokeOpacity="0.7" strokeWidth="1.1" />
        <line x1="-46" y1="16" x2="46" y2="16" stroke="#ffffff" strokeOpacity="0.7" strokeWidth="1.1" />
      </g>

      {/* Princess-Cut Ruby Stud — Bottom Left */}
      <g transform="translate(96 802) rotate(45)" opacity="0.72">
        <rect x="-32" y="-32" width="64" height="64" rx="5" fill={`url(#${uid}-gem)`} fillOpacity="0.52" stroke={`url(#${uid}-plat)`} strokeWidth="3" />
        <rect x="-16" y="-16" width="32" height="32" rx="2" fill="#fda4af" fillOpacity="0.62" stroke="#ffffff" strokeWidth="1" />
      </g>
    </svg>
  );
}

/* 3. GOLD BRONZE (ROSE TOURBILLON) — Exposed Swiss Skeleton Mechanical Watch Movement */
function GoldBronzeBackdrop({ uid = 'gb' }) {
  return (
    <svg viewBox="0 0 1440 900" preserveAspectRatio="xMidYMid slice" className="w-full h-full">
      <defs>
        <linearGradient id={`${uid}-rose`} x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#ffe5c4" />
          <stop offset="48%" stopColor="#d99352" />
          <stop offset="100%" stopColor="#7c4316" />
        </linearGradient>
        <linearGradient id={`${uid}-bridge`} x1="0%" y1="0%" x2="100%" y2="0%">
          <stop offset="0%" stopColor="#261912" stopOpacity="0.88" />
          <stop offset="50%" stopColor="#5a361d" stopOpacity="0.65" />
          <stop offset="100%" stopColor="#261912" stopOpacity="0.88" />
        </linearGradient>
        <radialGradient id={`${uid}-ruby`} cx="35%" cy="35%" r="65%">
          <stop offset="0%" stopColor="#ff8fa3" />
          <stop offset="50%" stopColor="#e11d48" />
          <stop offset="100%" stopColor="#590d22" />
        </radialGradient>
        <radialGradient id={`${uid}-glow`} cx="82%" cy="46%" r="48%">
          <stop offset="0%" stopColor="#d99352" stopOpacity="0.28" />
          <stop offset="100%" stopColor="#d99352" stopOpacity="0" />
        </radialGradient>
      </defs>
      <rect width="1440" height="900" fill={`url(#${uid}-glow)`} />

      {/* Côtes de Genève Striping on Watch Mainplate Corners */}
      <g stroke="#d99352" strokeOpacity="0.10" strokeWidth="10">
        {[980, 1020, 1060, 1100, 1140, 1180, 1220, 1260, 1300, 1340, 1380, 1420].map((x) => (
          <line key={x} x1={x} y1="0" x2={x - 160} y2="900" />
        ))}
      </g>

      {/* Large Mainspring Barrel Gear — Bottom Right */}
      <g transform="translate(1310 735)" opacity="0.56">
        <g className="theme-spin-reverse">
          <circle r="158" fill="none" stroke={`url(#${uid}-rose)`} strokeWidth="9" strokeDasharray="16 12" />
          <circle r="138" fill="#18100c" fillOpacity="0.55" stroke={`url(#${uid}-rose)`} strokeWidth="2.2" />
          {[0, 60, 120, 180, 240, 300].map((d) => (
            <path key={d} d="M-8,-28 L-14,-132 L14,-132 L8,-28 Z" fill={`url(#${uid}-rose)`} fillOpacity="0.35" stroke="#fae0c3" strokeWidth="0.9" transform={`rotate(${d})`} />
          ))}
        </g>
        <circle r="28" fill="#120c09" stroke="#fae0c3" strokeWidth="2" />
        <circle r="12" fill={`url(#${uid}-ruby)`} stroke="#ffe5c4" strokeWidth="1.2" />
      </g>

      {/* Secondary Meshing Escapement Gear — Upper Center-Right */}
      <g transform="translate(1070 190)" opacity="0.52">
        <g className="theme-spin-slow">
          <circle r="108" fill="none" stroke="#f0b87d" strokeWidth="7" strokeDasharray="11 9" />
          <circle r="92" fill="none" stroke="#d99352" strokeWidth="1.8" />
          {[0, 72, 144, 216, 288].map((d) => (
            <line key={d} x1="0" y1="0" x2="0" y2="-92" stroke="#f0b87d" strokeWidth="5" transform={`rotate(${d})`} />
          ))}
        </g>
        <circle r="18" fill="#18100c" stroke="#fae0c3" strokeWidth="1.5" />
        <circle r="8" fill={`url(#${uid}-ruby)`} />
      </g>

      {/* Primary Hero Flying Tourbillon Cage — Right Flank */}
      <g transform="translate(1255 410)" opacity="0.72">
        {/* Outer Roman Chapter Ring Arc */}
        <circle r="205" fill="none" stroke={`url(#${uid}-rose)`} strokeWidth="2.5" strokeOpacity="0.65" />
        <circle r="188" fill="none" stroke="#fae0c3" strokeWidth="1" strokeDasharray="3 8" strokeOpacity="0.55" />
        {/* Rotating Tourbillon Carriage */}
        <g className="theme-spin-slow">
          <circle r="154" fill="none" stroke={`url(#${uid}-rose)`} strokeWidth="6" strokeDasharray="12 10" />
          <circle r="136" fill="none" stroke="#fae0c3" strokeWidth="2" />
          <circle r="94" fill="none" stroke="#d99352" strokeWidth="3" />
          {[0, 120, 240].map((d) => (
            <path key={d} d="M-7,-24 L-3,-136 L3,-136 L7,-24 Z" fill={`url(#${uid}-rose)`} transform={`rotate(${d})`} />
          ))}
        </g>
        {/* Chamfered Skeleton Horology Bridge Across Tourbillon */}
        <path d="M-215,-14 L-52,-14 C-32,-34 32,-34 52,-14 L215,-14 L215,14 L52,14 C32,34 -32,34 -52,14 L-215,14 Z" fill={`url(#${uid}-bridge)`} stroke={`url(#${uid}-rose)`} strokeWidth="2" />
        {/* Blued Steel Bridge Screws */}
        <circle cx="-176" cy="0" r="7" fill="#38bdf8" fillOpacity="0.7" stroke="#bae6fd" strokeWidth="1" />
        <circle cx="176" cy="0" r="7" fill="#38bdf8" fillOpacity="0.7" stroke="#bae6fd" strokeWidth="1" />
        {/* Center Ruby Jewel Pivot */}
        <circle r="22" fill="#120c09" stroke="#ffe5c4" strokeWidth="2.2" />
        <circle r="11" fill={`url(#${uid}-ruby)`} />
      </g>

      {/* Bottom-Left Small Balance Wheel Peek */}
      <g transform="translate(88 815)" opacity="0.48">
        <g className="theme-spin-reverse">
          <circle r="76" fill="none" stroke="#d99352" strokeWidth="5" strokeDasharray="9 8" />
          <circle r="58" fill="none" stroke="#fae0c3" strokeWidth="1.4" />
        </g>
        <circle r="9" fill={`url(#${uid}-ruby)`} />
      </g>
    </svg>
  );
}

/* 4. GOLD SOVEREIGN — Art-Deco Great Gatsby 24K Sunburst Palace & Imperial Crown */
function GoldSovereignBackdrop({ uid = 'gs' }) {
  return (
    <svg viewBox="0 0 1440 900" preserveAspectRatio="xMidYMid slice" className="w-full h-full">
      <defs>
        <linearGradient id={`${uid}-gold`} x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#fff8d6" />
          <stop offset="45%" stopColor="#e5be48" />
          <stop offset="100%" stopColor="#7a5808" />
        </linearGradient>
        <radialGradient id={`${uid}-sun`} cx="50%" cy="0%" r="72%">
          <stop offset="0%" stopColor="#f5d469" stopOpacity="0.28" />
          <stop offset="55%" stopColor="#c8a23c" stopOpacity="0.08" />
          <stop offset="100%" stopColor="#000000" stopOpacity="0" />
        </radialGradient>
      </defs>
      <rect width="1440" height="900" fill={`url(#${uid}-sun)`} />

      {/* Art-Deco Imperial Sunburst Fan Rays Radiating From Top Center */}
      <g stroke={`url(#${uid}-gold)`} strokeOpacity="0.28" fill="none">
        {Array.from({ length: 19 }).map((_, i) => {
          const angle = (-85 + i * 9.5) * (Math.PI / 180);
          const x2 = 720 + Math.sin(angle) * 1150;
          const y2 = Math.cos(angle) * 900;
          return <line key={i} x1="720" y1="-20" x2={x2} y2={y2} strokeWidth={i % 2 === 0 ? '1.6' : '0.8'} />;
        })}
        {/* Concentric Art-Deco Fan Arches */}
        <path d="M260,0 A460,460 0 0,0 1180,0" strokeWidth="1.8" />
        <path d="M400,0 A320,320 0 0,0 1040,0" strokeWidth="1.2" strokeDasharray="8 8" />
      </g>

      {/* Stepped Art-Deco Ziggurat Pillars Framing Left & Right Edges */}
      <g fill="none" stroke={`url(#${uid}-gold)`} strokeOpacity="0.46" strokeWidth="1.8">
        <path d="M18,882 L18,92 L48,92 L48,58 L84,58 L84,26 L160,26" />
        <path d="M32,882 L32,110 L62,110 L62,74 L98,74 L98,42 L160,42" strokeOpacity="0.28" />
        <path d="M1422,882 L1422,92 L1392,92 L1392,58 L1356,58 L1356,26 L1280,26" />
        <path d="M1408,882 L1408,110 L1378,110 L1378,74 L1342,74 L1342,42 L1280,42" strokeOpacity="0.28" />
      </g>

      {/* Art-Deco Geometric Chevron & Diamond Lattice — Lower Band */}
      <g stroke="#e5be48" strokeOpacity="0.22" fill="none" strokeWidth="1.3">
        {[120, 360, 600, 840, 1080, 1320].map((cx) => (
          <g key={cx} transform={`translate(${cx} 825)`}>
            <polygon points="0,-54 54,0 0,54 -54,0" />
            <polygon points="0,-32 32,0 0,32 -32,0" strokeOpacity="0.5" />
          </g>
        ))}
      </g>

      {/* Sovereign 24K Imperial Crown Crest — Right Canvas Sculpture */}
      <g transform="translate(1255 440)" opacity="0.62">
        <polygon points="0,-168 140,0 0,168 -140,0" fill="#090805" fillOpacity="0.58" stroke={`url(#${uid}-gold)`} strokeWidth="2.4" />
        <polygon points="0,-146 118,0 0,146 -118,0" fill="none" stroke="#fff4cc" strokeOpacity="0.45" strokeWidth="1" />
        {/* Imperial 5-Peak Sovereign Crown */}
        <path
          d="M-78,36 L-94,-32 L-42,6 L0,-68 L42,6 L94,-32 L78,36 Z"
          fill={`url(#${uid}-gold)`}
          fillOpacity="0.46"
          stroke="#fff8d6"
          strokeWidth="2.2"
          strokeLinejoin="round"
        />
        <rect x="-78" y="38" width="156" height="18" rx="4" fill={`url(#${uid}-gold)`} fillOpacity="0.62" stroke="#fff8d6" strokeWidth="1.5" />
        {/* Crown Jewels */}
        <circle cx="0" cy="-74" r="7" fill="#fff8d6" />
        <circle cx="-94" cy="-38" r="5.5" fill="#f5d469" />
        <circle cx="94" cy="-38" r="5.5" fill="#f5d469" />
        <polygon points="0,42 10,47 0,52 -10,47" fill="#fff8d6" />
      </g>
    </svg>
  );
}

/* 5. GLASS CLEAR MILK — Alpine Glacial Ice Mountain Facets, Sun Caustics & Frost Crystals */
function GlassClearMilkBackdrop({ uid = 'gc' }) {
  return (
    <svg viewBox="0 0 1440 900" preserveAspectRatio="xMidYMid slice" className="w-full h-full">
      <defs>
        <linearGradient id={`${uid}-ice`} x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#ffffff" stopOpacity="0.78" />
          <stop offset="48%" stopColor="#7dd3fc" stopOpacity="0.34" />
          <stop offset="100%" stopColor="#0284c7" stopOpacity="0.22" />
        </linearGradient>
        <linearGradient id={`${uid}-peak`} x1="0%" y1="0%" x2="0%" y2="100%">
          <stop offset="0%" stopColor="#38bdf8" stopOpacity="0.36" />
          <stop offset="55%" stopColor="#bae6fd" stopOpacity="0.22" />
          <stop offset="100%" stopColor="#ffffff" stopOpacity="0.06" />
        </linearGradient>
        <linearGradient id={`${uid}-ray`} x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#ffffff" stopOpacity="0.62" />
          <stop offset="100%" stopColor="#7dd3fc" stopOpacity="0" />
        </linearGradient>
      </defs>

      {/* Diagonal Refracted Alpine Sunlight Caustic Beams */}
      <g opacity="0.65">
        <polygon points="740,0 880,0 1440,560 1440,420" fill={`url(#${uid}-ray)`} />
        <polygon points="990,0 1120,0 1440,320 1440,190" fill={`url(#${uid}-ray)`} />
        <polygon points="440,0 530,0 1160,630 1070,630" fill={`url(#${uid}-ray)`} opacity="0.55" />
      </g>

      {/* Glacial Crystalline Alpine Mountain Range Across Lower Horizon */}
      <g>
        <polygon points="0,900 180,695 360,810 560,645 780,790 1010,615 1245,740 1440,580 1440,900" fill={`url(#${uid}-peak)`} stroke="#ffffff" strokeOpacity="0.75" strokeWidth="1.6" />
        {/* Lit crystal facet planes */}
        <polygon points="560,645 645,745 480,765" fill="#ffffff" fillOpacity="0.45" />
        <polygon points="1010,615 1130,765 925,790" fill="#ffffff" fillOpacity="0.48" />
        <polygon points="1010,615 1245,740 1130,765" fill="#0284c7" fillOpacity="0.16" />
        <polygon points="1440,580 1310,770 1440,900" fill="#0284c7" fillOpacity="0.18" />
      </g>

      {/* Giant Floating Faceted Ice-Sapphire Crystal Prism — Upper Right */}
      <g transform="translate(1255 245)" className="theme-float-ambient">
        <polygon points="0,-148 112,-58 84,104 -54,126 -122,12 -74,-114" fill={`url(#${uid}-ice)`} stroke="#ffffff" strokeWidth="2" />
        <polygon points="0,-148 28,-12 84,104" fill="#ffffff" fillOpacity="0.42" />
        <polygon points="0,-148 112,-58 28,-12" fill="#0ea5e9" fillOpacity="0.24" />
        <polygon points="-122,12 -74,-114 28,-12" fill="#e0f2fe" fillOpacity="0.38" />
        <g stroke="#ffffff" strokeWidth="1.4" strokeOpacity="0.88">
          <line x1="-122" y1="12" x2="28" y2="-12" />
          <line x1="-54" y1="126" x2="28" y2="-12" />
          <line x1="112" y1="-58" x2="28" y2="-12" />
        </g>
      </g>

      {/* Geometric Frost Snowflake Lattice — Top Left */}
      <g transform="translate(128 165)" stroke="#0284c7" strokeOpacity="0.34" strokeWidth="1.8" fill="none">
        {[0, 60, 120, 180, 240, 300].map((d) => (
          <g key={d} transform={`rotate(${d})`}>
            <line x1="0" y1="0" x2="0" y2="-76" />
            <path d="M-16,-42 L0,-56 L16,-42 M-10,-22 L0,-32 L10,-22" />
          </g>
        ))}
        <polygon points="0,-24 21,-12 21,12 0,24 -21,12 -21,-12" fill="#ffffff" fillOpacity="0.6" />
      </g>
    </svg>
  );
}

/* 6. GLASS SMOKED SATIN — Fluted Architectural Smoked-Glass Colonnade & Moonlit Caustic Waves */
function GlassSmokedSatinBackdrop({ uid = 'gsm' }) {
  return (
    <svg viewBox="0 0 1440 900" preserveAspectRatio="xMidYMid slice" className="w-full h-full">
      <defs>
        <linearGradient id={`${uid}-rib`} x1="0%" y1="0%" x2="100%" y2="0%">
          <stop offset="0%" stopColor="#0f172a" stopOpacity="0.45" />
          <stop offset="38%" stopColor="#93ddff" stopOpacity="0.16" />
          <stop offset="56%" stopColor="#f8fafc" stopOpacity="0.22" />
          <stop offset="100%" stopColor="#0f172a" stopOpacity="0.45" />
        </linearGradient>
        <radialGradient id={`${uid}-moon`} cx="78%" cy="22%" r="42%">
          <stop offset="0%" stopColor="#bae6fd" stopOpacity="0.28" />
          <stop offset="50%" stopColor="#38bdf8" stopOpacity="0.10" />
          <stop offset="100%" stopColor="#0f172a" stopOpacity="0" />
        </radialGradient>
      </defs>
      <rect width="1440" height="900" fill={`url(#${uid}-moon)`} />

      {/* Architectural Fluted Glass Ribs — Left & Right Colonnade */}
      <g opacity="0.82">
        {[0, 36, 72, 108, 1080, 1116, 1152, 1188, 1224, 1260, 1296, 1332, 1368, 1404].map((x) => (
          <rect key={x} x={x} y="0" width="28" height="900" fill={`url(#${uid}-rib)`} />
        ))}
      </g>

      {/* Moonlit Satin Liquid Caustic Ribbons Sweeping Across Canvas */}
      <g fill="none" strokeLinecap="round">
        <path d="M0,310 C280,220 520,390 820,285 C1060,200 1240,260 1440,185" stroke="#bae6fd" strokeOpacity="0.34" strokeWidth="3.5" />
        <path d="M0,348 C300,255 540,425 840,320 C1080,235 1260,295 1440,220" stroke="#ffffff" strokeOpacity="0.24" strokeWidth="1.6" />
        <path d="M0,690 C320,610 620,765 940,665 C1150,600 1300,660 1440,610" stroke="#7dd3fc" strokeOpacity="0.30" strokeWidth="3" />
        <path d="M0,722 C320,645 620,795 940,695 C1150,630 1300,690 1440,642" stroke="#e2e8f0" strokeOpacity="0.20" strokeWidth="1.4" />
      </g>

      {/* Faceted Smoked Moonstone Diamond Monolith — Right Flank */}
      <g transform="translate(1245 450)" className="theme-float-ambient" opacity="0.72">
        <polygon points="0,-168 118,0 0,168 -118,0" fill="#172a45" fillOpacity="0.58" stroke="#e2e8f0" strokeWidth="2" />
        <polygon points="0,-168 118,0 0,0" fill="#bae6fd" fillOpacity="0.18" />
        <polygon points="0,168 -118,0 0,0" fill="#0284c7" fillOpacity="0.18" />
        <polygon points="0,-96 66,0 0,96 -66,0" fill="none" stroke="#93ddff" strokeWidth="1.5" />
        <line x1="-118" y1="0" x2="118" y2="0" stroke="#ffffff" strokeOpacity="0.55" strokeWidth="1.2" />
        <line x1="0" y1="-168" x2="0" y2="168" stroke="#ffffff" strokeOpacity="0.55" strokeWidth="1.2" />
      </g>

      {/* Frosted Moonstone Bokeh Orbs */}
      <g opacity="0.45">
        <circle cx="1110" cy="175" r="38" fill="#bae6fd" fillOpacity="0.16" stroke="#ffffff" strokeOpacity="0.4" />
        <circle cx="1350" cy="765" r="52" fill="#7dd3fc" fillOpacity="0.14" stroke="#bae6fd" strokeOpacity="0.35" />
      </g>
    </svg>
  );
}

/* 7. GLASS MICA MILK — Layered Iridescent Hexagonal Mica Mineral Strata & Cobalt Cleavage */
function GlassMicaMilkBackdrop({ uid = 'gm' }) {
  return (
    <svg viewBox="0 0 1440 900" preserveAspectRatio="xMidYMid slice" className="w-full h-full">
      <defs>
        <linearGradient id={`${uid}-mica1`} x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#ffffff" stopOpacity="0.78" />
          <stop offset="48%" stopColor="#93c5fd" stopOpacity="0.36" />
          <stop offset="100%" stopColor="#1d4ed8" stopOpacity="0.24" />
        </linearGradient>
        <linearGradient id={`${uid}-mica2`} x1="100%" y1="0%" x2="0%" y2="100%">
          <stop offset="0%" stopColor="#e0e7ff" stopOpacity="0.65" />
          <stop offset="55%" stopColor="#60a5fa" stopOpacity="0.28" />
          <stop offset="100%" stopColor="#312e81" stopOpacity="0.18" />
        </linearGradient>
      </defs>

      {/* Diagonal Opalescent Mineral Cleavage Bands */}
      <g opacity="0.62">
        <polygon points="0,0 440,0 260,340 0,240" fill={`url(#${uid}-mica2)`} stroke="#ffffff" strokeWidth="1.4" />
        <polygon points="940,0 1440,0 1440,390 1080,280" fill={`url(#${uid}-mica1)`} stroke="#ffffff" strokeWidth="1.6" />
        <polygon points="1030,115 1440,210 1370,545 975,445" fill={`url(#${uid}-mica2)`} stroke="#93c5fd" strokeWidth="1.4" />
        <polygon points="1085,540 1440,625 1440,900 990,900" fill={`url(#${uid}-mica1)`} stroke="#ffffff" strokeWidth="1.6" />
        <polygon points="0,635 390,740 315,900 0,900" fill={`url(#${uid}-mica1)`} stroke="#93c5fd" strokeWidth="1.3" />
      </g>

      {/* Overlapping Hexagonal Muscovite Mica Crystal Plates — Right Hero Cluster */}
      <g transform="translate(1245 435)" className="theme-float-ambient">
        <polygon points="0,-138 120,-69 120,69 0,138 -120,69 -120,-69" fill={`url(#${uid}-mica1)`} stroke="#1d4ed8" strokeOpacity="0.45" strokeWidth="1.8" />
        <g transform="translate(-42 -36)">
          <polygon points="0,-96 84,-48 84,48 0,96 -84,48 -84,-48" fill={`url(#${uid}-mica2)`} stroke="#ffffff" strokeWidth="1.8" />
        </g>
        <g transform="translate(38 42)">
          <polygon points="0,-82 72,-41 72,41 0,82 -72,41 -72,-41" fill="#ffffff" fillOpacity="0.54" stroke="#2563eb" strokeOpacity="0.6" strokeWidth="1.6" />
          <polygon points="0,-42 36,-21 36,21 0,42 -36,21 -36,-21" fill="#2563eb" fillOpacity="0.22" stroke="#ffffff" strokeWidth="1.1" />
        </g>
      </g>

      {/* Fine Geological Cleavage Stress Lines */}
      <g stroke="#1d4ed8" strokeOpacity="0.22" strokeWidth="1">
        <line x1="920" y1="0" x2="1440" y2="520" />
        <line x1="840" y1="900" x2="1440" y2="380" />
      </g>
    </svg>
  );
}

/* 8. DOOMSDAY LATVERIA — Iconic Doctor Doom Hooded Iron Mask, Glowing Emerald Eyes, Gold Cloak Clasps & Castle Spires */
function DoomsdayLatveriaBackdrop({ uid = 'dl' }) {
  return (
    <svg viewBox="0 0 1440 900" preserveAspectRatio="xMidYMid slice" className="w-full h-full">
      <defs>
        <radialGradient id={`${uid}-emerald`} cx="82%" cy="44%" r="46%">
          <stop offset="0%" stopColor="#10b981" stopOpacity="0.34" />
          <stop offset="52%" stopColor="#059669" stopOpacity="0.12" />
          <stop offset="100%" stopColor="#000000" stopOpacity="0" />
        </radialGradient>
        <linearGradient id={`${uid}-iron`} x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#e2e8f0" stopOpacity="0.72" />
          <stop offset="48%" stopColor="#64748b" stopOpacity="0.65" />
          <stop offset="100%" stopColor="#1e293b" stopOpacity="0.88" />
        </linearGradient>
        <linearGradient id={`${uid}-hood`} x1="0%" y1="0%" x2="0%" y2="100%">
          <stop offset="0%" stopColor="#065f46" stopOpacity="0.75" />
          <stop offset="65%" stopColor="#064e3b" stopOpacity="0.62" />
          <stop offset="100%" stopColor="#022c22" stopOpacity="0.85" />
        </linearGradient>
        <linearGradient id={`${uid}-clasp`} x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#fef08a" />
          <stop offset="55%" stopColor="#ca8a04" />
          <stop offset="100%" stopColor="#713f12" />
        </linearGradient>
      </defs>
      <rect width="1440" height="900" fill={`url(#${uid}-emerald)`} />

      {/* Gothic Castle Doomstadt / Latverian Citadel Spires Along Bottom Horizon */}
      <g fill="#07110e" fillOpacity="0.78" stroke="#10b981" strokeOpacity="0.34" strokeWidth="1.2">
        <path d="M0,900 L0,760 L38,760 L54,675 L70,760 L125,760 L125,720 L145,650 L165,720 L165,785 L260,785 L278,705 L296,785 L410,785 L410,835 L580,835 L595,770 L610,835 L860,835 L885,735 L910,835 L1035,835 L1058,690 L1082,835 L1440,835 L1440,900 Z" />
        {/* Lit emerald gothic castle windows */}
        <g fill="#34d399" fillOpacity="0.62" stroke="none">
          <rect x="50" y="728" width="8" height="22" rx="4" />
          <rect x="141" y="706" width="8" height="22" rx="4" />
          <rect x="274" y="752" width="8" height="20" rx="4" />
          <rect x="1054" y="742" width="8" height="24" rx="4" />
        </g>
      </g>

      {/* Mystic Emerald Latverian Arcane Seal Behind Hood */}
      <g transform="translate(1225 415)" opacity="0.44">
        <g className="theme-spin-slow">
          <circle r="228" fill="none" stroke="#10b981" strokeWidth="1.8" strokeDasharray="14 8" />
          <circle r="204" fill="none" stroke="#34d399" strokeWidth="1" strokeDasharray="4 10" />
          <polygon points="0,-196 170,98 -170,98" fill="none" stroke="#34d399" strokeWidth="1.5" />
          <polygon points="0,196 170,-98 -170,-98" fill="none" stroke="#34d399" strokeWidth="1.5" />
        </g>
      </g>

      {/* ICONIC DOCTOR DOOM HOODED IRON FACEPLATE & GOLDEN CLOAK CLASPS — Right Hero Sculpture */}
      <g transform="translate(1225 435)" opacity="0.78">
        {/* Emerald Royal Hood Drape */}
        <path
          d="M0,-212 C110,-206 176,-116 184,22 L205,198 L-205,198 L-184,22 C-176,-116 -110,-206 0,-212 Z"
          fill={`url(#${uid}-hood)`}
          stroke="#34d399"
          strokeOpacity="0.55"
          strokeWidth="2.2"
        />
        {/* Deep Hood Shadow Cavity */}
        <path
          d="M0,-168 C78,-162 126,-90 128,18 C122,92 78,142 0,154 C-78,142 -122,92 -128,18 C-126,-90 -78,-162 0,-168 Z"
          fill="#030a07"
          fillOpacity="0.92"
        />
        {/* Forged Iron Mask Faceplate */}
        <path
          d="M-84,-86 L0,-116 L84,-86 L96,24 L66,112 L0,136 L-66,112 L-96,24 Z"
          fill={`url(#${uid}-iron)`}
          stroke="#e2e8f0"
          strokeOpacity="0.72"
          strokeWidth="2.2"
        />
        {/* Sharp Furrowed Iron Brow Ridge */}
        <path d="M-84,-42 L-16,-16 L0,-24 L16,-16 L84,-42 L74,-18 L14,0 L0,-6 L-14,0 L-74,-18 Z" fill="#1e293b" stroke="#cbd5e1" strokeWidth="1.4" />
        {/* Piercing Glowing Emerald Doom Eyes */}
        <polygon points="-66,-18 -20,-4 -32,10 -60,2" fill="#34d399" stroke="#d1fae5" strokeWidth="1.4" className="theme-arc-pulse" />
        <polygon points="66,-18 20,-4 32,10 60,2" fill="#34d399" stroke="#d1fae5" strokeWidth="1.4" className="theme-arc-pulse" />
        {/* Riveted Metallic Cheek Seams */}
        <g fill="#f8fafc" stroke="#0f172a" strokeWidth="1">
          <circle cx="-72" cy="-64" r="4" />
          <circle cx="72" cy="-64" r="4" />
          <circle cx="-78" cy="24" r="4" />
          <circle cx="78" cy="24" r="4" />
          <circle cx="-54" cy="96" r="4" />
          <circle cx="54" cy="96" r="4" />
        </g>
        {/* Signature Slotted Vertical Metal Respirator Mouth Grille */}
        <polygon points="-50,48 50,48 40,104 -40,104" fill="#0f172a" stroke="#cbd5e1" strokeWidth="1.8" />
        {[-32, -16, 0, 16, 32].map((gx) => (
          <rect key={gx} x={gx - 3.5} y="55" width="7" height="42" rx="2" fill="#10b981" fillOpacity="0.55" stroke="#a7f3d0" strokeWidth="0.8" />
        ))}
        {/* Twin Iconic Gold Shoulder Cloak Medallion Clasps + Chain */}
        <path d="M-126,162 Q0,196 126,162" fill="none" stroke={`url(#${uid}-clasp)`} strokeWidth="6" strokeDasharray="10 6" />
        <circle cx="-132" cy="162" r="24" fill={`url(#${uid}-clasp)`} stroke="#fef9c3" strokeWidth="2" />
        <circle cx="-132" cy="162" r="12" fill="#064e3b" stroke="#fde047" strokeWidth="1.5" />
        <circle cx="132" cy="162" r="24" fill={`url(#${uid}-clasp)`} stroke="#fef9c3" strokeWidth="2" />
        <circle cx="132" cy="162" r="12" fill="#064e3b" stroke="#fde047" strokeWidth="1.5" />
      </g>

      {/* Riveted Iron Frame Borders */}
      <g stroke="#94a3b8" strokeOpacity="0.34" strokeWidth="1.8" fill="none">
        <path d="M18,74 L138,74 L168,104 M1422,74 L1302,74 L1272,104" />
      </g>
    </svg>
  );
}

/* 9. DOOMSDAY VOLCANIC — Jagged Obsidian Volcanic Caldera, Erupting Magma Rivers & Rising Embers */
function DoomsdayVolcanicBackdrop({ uid = 'dv' }) {
  return (
    <svg viewBox="0 0 1440 900" preserveAspectRatio="xMidYMid slice" className="w-full h-full">
      <defs>
        <radialGradient id={`${uid}-caldera`} cx="82%" cy="68%" r="54%">
          <stop offset="0%" stopColor="#ff4500" stopOpacity="0.44" />
          <stop offset="42%" stopColor="#dc2626" stopOpacity="0.18" />
          <stop offset="100%" stopColor="#000000" stopOpacity="0" />
        </radialGradient>
        <linearGradient id={`${uid}-magma`} x1="0%" y1="0%" x2="0%" y2="100%">
          <stop offset="0%" stopColor="#fef08a" />
          <stop offset="42%" stopColor="#f97316" />
          <stop offset="100%" stopColor="#b91c1c" />
        </linearGradient>
        <linearGradient id={`${uid}-basalt`} x1="0%" y1="0%" x2="0%" y2="100%">
          <stop offset="0%" stopColor="#261816" />
          <stop offset="100%" stopColor="#090505" />
        </linearGradient>
      </defs>
      <rect width="1440" height="900" fill={`url(#${uid}-caldera)`} />

      {/* Volcanic Ash Plume Glow Behind Main Peak */}
      <ellipse cx="1185" cy="420" rx="260" ry="180" fill="#ef4444" fillOpacity="0.14" className="theme-arc-pulse" />

      {/* Jagged Obsidian Mountain Range & Erupting Volcano Peak */}
      <g>
        {/* Far ridge */}
        <polygon points="0,900 180,680 390,775 640,625 890,750 1185,375 1235,375 1440,610 1440,900" fill={`url(#${uid}-basalt)`} stroke="#f97316" strokeOpacity="0.42" strokeWidth="1.8" />
        {/* Glowing Crater Vent */}
        <polygon points="1165,375 1255,375 1232,415 1188,415" fill={`url(#${uid}-magma)`} className="theme-arc-pulse" />
        {/* Near basalt cliff ridges */}
        <polygon points="0,900 0,745 265,830 510,735 790,855 1060,720 1440,805 1440,900" fill="#0d0707" stroke="#ef4444" strokeOpacity="0.34" strokeWidth="1.4" />
      </g>

      {/* Branching Molten Magma Rivers Cascading Down Obsidian Slopes */}
      <g fill="none" strokeLinecap="round" strokeLinejoin="round">
        <path
          d="M1210,395 L1175,475 L1225,535 L1135,615 L1195,695 L1085,785 L1145,900"
          stroke="#ef4444"
          strokeWidth="12"
          strokeOpacity="0.42"
          className="theme-arc-pulse"
        />
        <path
          d="M1210,395 L1175,475 L1225,535 L1135,615 L1195,695 L1085,785 L1145,900"
          stroke={`url(#${uid}-magma)`}
          strokeWidth="3.5"
        />
        <path d="M1225,535 L1315,590 L1375,685 L1440,740" stroke="#f97316" strokeWidth="4.5" strokeOpacity="0.72" />
        <path d="M1135,615 L1020,665 L945,745 L875,900" stroke="#ef4444" strokeWidth="3.5" strokeOpacity="0.62" />
        <path d="M640,625 L605,715 L665,780 L615,900" stroke="#fb923c" strokeWidth="2.8" strokeOpacity="0.55" />
        {/* Upper-right basalt tectonic fissure */}
        <path d="M1440,95 L1360,165 L1310,152 L1245,232 L1275,295" stroke="#f97316" strokeWidth="2.4" strokeOpacity="0.65" />
      </g>

      {/* Rising Glowing Volcanic Ember Sparks */}
      <g className="theme-float-ambient">
        {[
          [1160, 320, 4.5, '#fef08a'],
          [1235, 285, 3.8, '#fb923c'],
          [1110, 260, 3.2, '#ef4444'],
          [1295, 225, 4.2, '#fde047'],
          [1195, 195, 3.0, '#f97316'],
          [1355, 340, 3.5, '#fb923c'],
          [985, 480, 2.8, '#ef4444'],
          [1390, 465, 3.6, '#fef08a'],
          [145, 650, 3.0, '#f97316'],
          [660, 560, 3.2, '#fb923c']
        ].map(([cx, cy, r, fill], idx) => (
          <circle key={idx} cx={cx} cy={cy} r={r} fill={fill} fillOpacity="0.82" />
        ))}
      </g>
    </svg>
  );
}

/* 10. DOOMSDAY BUNKER (CITADEL VAULT) — Subterranean Armored Blast Door, Hazard Chevrons & Plasma Containment Core */
function DoomsdayBunkerBackdrop({ uid = 'db' }) {
  return (
    <svg viewBox="0 0 1440 900" preserveAspectRatio="xMidYMid slice" className="w-full h-full">
      <defs>
        <pattern id={`${uid}-hazard`} width="34" height="34" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
          <rect width="17" height="34" fill="#f59e0b" fillOpacity="0.32" />
          <rect x="17" width="17" height="34" fill="#090a10" fillOpacity="0.65" />
        </pattern>
        <radialGradient id={`${uid}-plasma`} cx="50%" cy="50%" r="50%">
          <stop offset="0%" stopColor="#f5d0fe" stopOpacity="0.92" />
          <stop offset="38%" stopColor="#a855f7" stopOpacity="0.62" />
          <stop offset="75%" stopColor="#6b21a8" stopOpacity="0.18" />
          <stop offset="100%" stopColor="#000000" stopOpacity="0" />
        </radialGradient>
        <linearGradient id={`${uid}-steel`} x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#475569" stopOpacity="0.58" />
          <stop offset="50%" stopColor="#1e293b" stopOpacity="0.72" />
          <stop offset="100%" stopColor="#0f172a" stopOpacity="0.86" />
        </linearGradient>
      </defs>

      {/* Industrial Bunker Hazard Chevron Trim Strips */}
      <rect x="1414" y="90" width="20" height="720" fill={`url(#${uid}-hazard)`} stroke="#f59e0b" strokeOpacity="0.55" strokeWidth="1" />
      <rect x="6" y="720" width="18" height="165" fill={`url(#${uid}-hazard)`} stroke="#f59e0b" strokeOpacity="0.45" strokeWidth="1" />
      <rect x="1080" y="878" width="320" height="16" fill={`url(#${uid}-hazard)`} stroke="#f59e0b" strokeOpacity="0.5" strokeWidth="1" />

      {/* Heavy Bolted Tungsten Bulkhead Seams */}
      <g stroke="#64748b" strokeOpacity="0.34" strokeWidth="2.2" fill="none">
        <path d="M0,120 L185,120 L235,170 L235,900" />
        <path d="M980,0 L980,145 L1045,210 L1440,210" />
        <path d="M980,900 L980,755 L1045,690 L1440,690" />
      </g>

      {/* MASSIVE SUBTERRANEAN BLAST-DOOR VAULT BULKHEAD — Right Hero Sculpture */}
      <g transform="translate(1235 450)" opacity="0.82">
        {/* Plasma glow behind door */}
        <circle r="215" fill={`url(#${uid}-plasma)`} opacity="0.52" className="theme-arc-pulse" />
        {/* Heavy Octagonal Vault Door Outer Frame */}
        <polygon points="-92,-220 92,-220 220,-92 220,92 92,220 -92,220 -220,92 -220,-92" fill={`url(#${uid}-steel)`} stroke="#94a3b8" strokeWidth="3" />
        {/* 8 Heavy Hydraulic Locking Piston Bolts */}
        {[0, 45, 90, 135, 180, 225, 270, 315].map((deg) => (
          <g key={deg} transform={`rotate(${deg})`}>
            <rect x="-14" y="-212" width="28" height="58" rx="4" fill="#334155" stroke="#cbd5e1" strokeWidth="1.6" />
            <rect x="-8" y="-178" width="16" height="12" fill="#f59e0b" fillOpacity="0.8" />
          </g>
        ))}
        {/* Rotating Mechanical Vault Wheel */}
        <g className="theme-spin-slow">
          <circle r="136" fill="none" stroke="#a855f7" strokeWidth="2.4" strokeDasharray="24 14" />
          <circle r="112" fill="#0d0f1a" fillOpacity="0.78" stroke="#f59e0b" strokeWidth="2.2" />
          {[0, 60, 120, 180, 240, 300].map((d) => (
            <line key={d} x1="0" y1="-44" x2="0" y2="-112" stroke="#94a3b8" strokeWidth="7" strokeLinecap="round" transform={`rotate(${d})`} />
          ))}
        </g>
        {/* Violet Plasma Containment Core */}
        <polygon points="0,-54 48,0 0,54 -48,0" fill={`url(#${uid}-plasma)`} stroke="#f5d0fe" strokeWidth="2" className="theme-arc-pulse" />
        <polygon points="0,-24 22,0 0,24 -22,0" fill="#ffffff" fillOpacity="0.82" />
      </g>
    </svg>
  );
}

/* 11. MATRIX — Full-Canvas Multi-Depth Digital Rain, Wireframe Corridor & CRT Phosphor Scanlines */
function MatrixBackdrop({ uid = 'mx' }) {
  return (
    <svg viewBox="0 0 1440 900" preserveAspectRatio="xMidYMid slice" className="w-full h-full">
      <defs>
        <linearGradient id={`${uid}-rain`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#22ff66" stopOpacity="0" />
          <stop offset="35%" stopColor="#22ff66" stopOpacity="0.58" />
          <stop offset="86%" stopColor="#86efac" stopOpacity="0.92" />
          <stop offset="96%" stopColor="#ffffff" stopOpacity="1" />
          <stop offset="100%" stopColor="#22ff66" stopOpacity="0" />
        </linearGradient>
        <pattern id={`${uid}-scan`} width="4" height="6" patternUnits="userSpaceOnUse">
          <rect width="4" height="2" fill="#22ff66" fillOpacity="0.06" />
        </pattern>
        <radialGradient id={`${uid}-source`} cx="50%" cy="50%" r="55%">
          <stop offset="0%" stopColor="#22ff66" stopOpacity="0.18" />
          <stop offset="100%" stopColor="#000000" stopOpacity="0" />
        </radialGradient>
      </defs>

      <rect width="1440" height="900" fill={`url(#${uid}-source)`} />
      <rect width="1440" height="900" fill={`url(#${uid}-scan)`} />

      {/* Wireframe Construct Perspective Tunnel Converging to The Source */}
      <g stroke="#22ff66" strokeOpacity="0.16" fill="none" strokeWidth="1.2">
        <rect x="520" y="320" width="400" height="260" />
        <rect x="340" y="210" width="760" height="480" strokeOpacity="0.12" />
        <rect x="140" y="90" width="1160" height="720" strokeOpacity="0.09" />
        <line x1="0" y1="0" x2="520" y2="320" />
        <line x1="1440" y1="0" x2="920" y2="320" />
        <line x1="0" y1="900" x2="520" y2="580" />
        <line x1="1440" y1="900" x2="920" y2="580" />
      </g>

      {/* Full-Canvas 14-Column Cascading Katakana & Hex Digital Rain */}
      <g fontFamily="monospace" fontWeight="800" fill={`url(#${uid}-rain)`}>
        {MATRIX_STREAMS.map((col, idx) => (
          <g
            key={idx}
            opacity={col.op}
            fontSize={idx >= 9 ? '16' : '13'}
            className="theme-matrix-fall"
            style={{ animationDuration: col.dur, animationDelay: col.delay }}
          >
            {col.glyphs.split('').map((ch, i) => (
              <text key={i} x={col.x} y={i * 25 - 140}>
                {ch}
              </text>
            ))}
          </g>
        ))}
      </g>

      {/* Terminal Root Brackets */}
      <g stroke="#22ff66" strokeOpacity="0.45" strokeWidth="1.8" fill="none">
        <path d="M18,54 L18,18 L54,18 M1422,54 L1422,18 L1386,18 M18,846 L18,882 L54,882 M1422,846 L1422,882 L1386,882" />
      </g>
    </svg>
  );
}

/* 12. CYBERPUNK — Night City Megacorporation Skyline, Neon Holo-Towers, Synthwave Sun & Highway Grid */
function CyberpunkBackdrop({ uid = 'cp' }) {
  return (
    <svg viewBox="0 0 1440 900" preserveAspectRatio="xMidYMid slice" className="w-full h-full">
      <defs>
        <linearGradient id={`${uid}-sun`} x1="0%" y1="0%" x2="0%" y2="100%">
          <stop offset="0%" stopColor="#fde047" />
          <stop offset="48%" stopColor="#ff2a85" />
          <stop offset="100%" stopColor="#7c3aed" />
        </linearGradient>
        <linearGradient id={`${uid}-grid`} x1="0%" y1="0%" x2="0%" y2="100%">
          <stop offset="0%" stopColor="#ff2a85" stopOpacity="0.28" />
          <stop offset="100%" stopColor="#00f0ff" stopOpacity="0.06" />
        </linearGradient>
        <radialGradient id={`${uid}-glow`} cx="75%" cy="52%" r="48%">
          <stop offset="0%" stopColor="#ff2a85" stopOpacity="0.30" />
          <stop offset="55%" stopColor="#00f0ff" stopOpacity="0.12" />
          <stop offset="100%" stopColor="#000000" stopOpacity="0" />
        </radialGradient>
      </defs>
      <rect width="1440" height="900" fill={`url(#${uid}-glow)`} />

      {/* Retro-Futuristic Sliced Neon Synthwave Sun Behind Night City */}
      <g transform="translate(1155 545)" opacity="0.58">
        <circle r="158" fill={`url(#${uid}-sun)`} />
        {[24, 52, 78, 102, 124].map((sy, idx) => (
          <rect key={sy} x="-165" y={sy} width="330" height={4 + idx * 2.5} fill="#0e061c" />
        ))}
      </g>

      {/* NIGHT CITY MEGACORPORATION ARCOLOGY SKYLINE */}
      <g fill="#090414" fillOpacity="0.88" stroke="#00f0ff" strokeOpacity="0.48" strokeWidth="1.4">
        {/* Left & Center Towers */}
        <path d="M0,710 L0,520 L58,520 L58,460 L122,460 L122,565 L186,565 L186,495 L248,495 L248,605 L360,605 L360,545 L420,545 L420,635 L680,635 L680,565 L752,565 L752,645 L915,645 L915,435 L985,395 L1045,435 L1045,620 L1100,620 L1100,320 L1178,275 L1225,320 L1225,585 L1272,585 L1272,215 L1342,168 L1392,215 L1392,510 L1440,510 L1440,710 Z" />
        {/* Rooftop Spire Antennas */}
        <line x1="1178" y1="275" x2="1178" y2="195" stroke="#ff2a85" strokeWidth="2.2" />
        <circle cx="1178" cy="195" r="4" fill="#ff2a85" className="theme-arc-pulse" />
        <line x1="1342" y1="168" x2="1342" y2="84" stroke="#00f0ff" strokeWidth="2.4" />
        <circle cx="1342" cy="84" r="4.5" fill="#00f0ff" className="theme-arc-pulse" />
      </g>

      {/* Glowing Holographic Neon Tower Billboards & Lit Windows */}
      <g>
        {/* Vertical Cyan Holo Sign */}
        <rect x="1295" y="255" width="22" height="148" rx="3" fill="#00f0ff" fillOpacity="0.24" stroke="#00f0ff" strokeWidth="1.8" />
        <text x="1306" y="282" fill="#00f0ff" fontFamily="monospace" fontSize="13" fontWeight="900" textAnchor="middle">NC</text>
        <text x="1306" y="308" fill="#00f0ff" fontFamily="monospace" fontSize="12" fontWeight="900" textAnchor="middle">77</text>
        <text x="1306" y="340" fill="#fde047" fontFamily="monospace" fontSize="12" fontWeight="900" textAnchor="middle">電</text>
        <text x="1306" y="366" fill="#fde047" fontFamily="monospace" fontSize="12" fontWeight="900" textAnchor="middle">脳</text>
        {/* Vertical Magenta Holo Sign */}
        <rect x="1132" y="350" width="26" height="128" rx="3" fill="#ff2a85" fillOpacity="0.28" stroke="#ff2a85" strokeWidth="1.8" />
        <line x1="1138" y1="376" x2="1152" y2="376" stroke="#fde047" strokeWidth="3" />
        <line x1="1138" y1="398" x2="1152" y2="398" stroke="#ffffff" strokeWidth="2.4" />
        <line x1="1138" y1="420" x2="1152" y2="420" stroke="#00f0ff" strokeWidth="3" />
        <line x1="1138" y1="444" x2="1152" y2="444" stroke="#fde047" strokeWidth="2.4" />
        {/* Yellow Cyber-Bar Accent */}
        <rect x="945" y="455" width="44" height="10" fill="#fde047" fillOpacity="0.72" />
        <rect x="74" y="485" width="32" height="8" fill="#ff2a85" fillOpacity="0.7" />
      </g>

      {/* Synthwave Perspective Highway Grid at Horizon */}
      <g stroke="#00f0ff" strokeOpacity="0.34" strokeWidth="1.2">
        <rect x="0" y="710" width="1440" height="190" fill={`url(#${uid}-grid)`} stroke="none" />
        <line x1="0" y1="710" x2="1440" y2="710" stroke="#ff2a85" strokeWidth="2.5" strokeOpacity="0.82" />
        <line x1="0" y1="736" x2="1440" y2="736" />
        <line x1="0" y1="772" x2="1440" y2="772" />
        <line x1="0" y1="820" x2="1440" y2="820" />
        <line x1="0" y1="874" x2="1440" y2="874" />
        {[-360, -180, 0, 180, 360, 540, 720, 900, 1080, 1260, 1440, 1620, 1800].map((x) => (
          <line key={x} x1="720" y1="710" x2={x} y2="900" />
        ))}
      </g>

      {/* Cybernetic Neural Circuit Conduits — Top Right */}
      <g fill="none" strokeWidth="2">
        <path d="M1440,68 L1260,68 L1215,112 L1130,112" stroke="#00f0ff" strokeOpacity="0.58" />
        <circle cx="1130" cy="112" r="5" fill="#00f0ff" />
        <path d="M1440,104 L1295,104 L1255,144 L1255,205" stroke="#ff2a85" strokeOpacity="0.62" />
        <circle cx="1255" cy="205" r="5" fill="#ff2a85" />
      </g>
    </svg>
  );
}

/* 13. SPIDER-MAN CLASSIC — Expressive Masked Webbed Lenses, Multi-Corner Tensile Webs, NYC Skyline & Chest Spider */
function SpiderManClassicBackdrop({ uid = 'smc' }) {
  return (
    <svg viewBox="0 0 1440 900" preserveAspectRatio="xMidYMid slice" className="w-full h-full">
      <defs>
        <radialGradient id={`${uid}-red`} cx="82%" cy="32%" r="46%">
          <stop offset="0%" stopColor="#ef233c" stopOpacity="0.34" />
          <stop offset="55%" stopColor="#b91c1c" stopOpacity="0.12" />
          <stop offset="100%" stopColor="#000000" stopOpacity="0" />
        </radialGradient>
        <radialGradient id={`${uid}-blue`} cx="16%" cy="84%" r="44%">
          <stop offset="0%" stopColor="#2563eb" stopOpacity="0.32" />
          <stop offset="100%" stopColor="#000000" stopOpacity="0" />
        </radialGradient>
      </defs>
      <rect width="1440" height="900" fill={`url(#${uid}-red)`} />
      <rect width="1440" height="900" fill={`url(#${uid}-blue)`} />

      {/* Multi-Corner Crisp Tensile Spider-Webs (Top-Right & Bottom-Left) */}
      <g stroke="#ffffff" fill="none" opacity="0.28">
        <line x1="1440" y1="0" x2="960" y2="410" strokeWidth="1.4" />
        <line x1="1440" y1="0" x2="1080" y2="490" strokeWidth="1.4" />
        <line x1="1440" y1="0" x2="1220" y2="540" strokeWidth="1.4" />
        <line x1="1440" y1="0" x2="1360" y2="560" strokeWidth="1.4" />
        <line x1="1440" y1="0" x2="900" y2="250" strokeWidth="1.4" />
        <line x1="1440" y1="0" x2="880" y2="110" strokeWidth="1.4" />
        {[95, 185, 285, 395, 510].map((r) => (
          <path
            key={r}
            d={`M${1440 - r},0 Q${1440 - r * 0.88},${r * 0.42} ${1440 - r * 0.64},${r * 0.72} Q${1440 - r * 0.34},${r * 0.90} 1440,${r}`}
            strokeWidth="1.1"
          />
        ))}
      </g>
      <g stroke="#60a5fa" fill="none" opacity="0.24">
        <line x1="0" y1="900" x2="360" y2="560" strokeWidth="1.3" />
        <line x1="0" y1="900" x2="430" y2="690" strokeWidth="1.3" />
        <line x1="0" y1="900" x2="245" y2="510" strokeWidth="1.3" />
        {[100, 200, 310].map((r) => (
          <path key={r} d={`M0,${900 - r} Q${r * 0.46},${900 - r * 0.76} ${r * 0.76},${900 - r * 0.42} Q${r * 0.92},${900 - r * 0.14} ${r},900`} strokeWidth="1" />
        ))}
      </g>

      {/* NYC Manhattan Skyline & Rooftop Water Tower Silhouette at Horizon */}
      <g fill="#060e24" fillOpacity="0.82" stroke="#3b82f6" strokeOpacity="0.34" strokeWidth="1.2">
        <path d="M0,900 L0,795 L68,795 L68,742 L132,742 L132,812 L225,812 L225,718 L272,682 L318,718 L318,822 L460,822 L460,765 L542,765 L542,835 L820,835 L820,768 L890,768 L890,824 L1045,824 L1045,745 L1120,745 L1120,810 L1440,810 L1440,900 Z" />
        {/* Empire State needle */}
        <line x1="272" y1="682" x2="272" y2="624" stroke="#60a5fa" strokeWidth="2" />
      </g>

      {/* ICONIC SPIDER-MAN MASKED FACE SILHOUETTE WITH EXPRESSIVE WHITE LENSES — Upper Right */}
      <g transform="translate(1225 320)" opacity="0.82">
        {/* Scarlet Webbed Mask Dome */}
        <path
          d="M0,-168 C94,-168 148,-96 140,12 C132,96 76,162 0,174 C-76,162 -132,96 -140,12 C-148,-96 -94,-168 0,-168 Z"
          fill="#b91c1c"
          fillOpacity="0.46"
          stroke="#ef233c"
          strokeWidth="2.5"
        />
        {/* Mask Web Lines Radiating from Nose Bridge */}
        <g stroke="#08122b" strokeOpacity="0.62" strokeWidth="1.6" fill="none">
          <line x1="0" y1="8" x2="0" y2="-168" />
          <line x1="0" y1="8" x2="0" y2="174" />
          <line x1="0" y1="8" x2="-122" y2="-98" />
          <line x1="0" y1="8" x2="122" y2="-98" />
          <line x1="0" y1="8" x2="-138" y2="18" />
          <line x1="0" y1="8" x2="138" y2="18" />
          <line x1="0" y1="8" x2="-102" y2="126" />
          <line x1="0" y1="8" x2="102" y2="126" />
          <ellipse cx="0" cy="8" rx="68" ry="82" />
          <ellipse cx="0" cy="8" rx="114" ry="132" />
        </g>
        {/* Expressive Classic Black-Rimmed Crisp White Spider-Man Eye Lenses */}
        <path
          d="M-112,-36 C-84,-68 -36,-38 -18,4 C-56,28 -102,16 -112,-36 Z"
          fill="#ffffff"
          fillOpacity="0.92"
          stroke="#050b18"
          strokeWidth="12"
          strokeLinejoin="round"
        />
        <path
          d="M112,-36 C84,-68 36,-38 18,4 C56,28 102,16 112,-36 Z"
          fill="#ffffff"
          fillOpacity="0.92"
          stroke="#050b18"
          strokeWidth="12"
          strokeLinejoin="round"
        />
      </g>

      {/* Classic Chest Spider Insignia — Lower Right */}
      <g transform="translate(1265 685) scale(0.95)" opacity="0.62">
        <g fill="#060d1f" stroke="#ffffff" strokeWidth="2.2">
          <ellipse cx="0" cy="-24" rx="14" ry="18" />
          <ellipse cx="0" cy="18" rx="22" ry="34" />
        </g>
        <g fill="none" stroke="#ffffff" strokeWidth="3.2" strokeLinecap="round" strokeLinejoin="round">
          <path d="M-12,-28 L-56,-72 L-82,-42 M12,-28 L56,-72 L82,-42" />
          <path d="M-16,-8 L-76,-28 L-94,12 M16,-8 L76,-28 L94,12" />
          <path d="M-18,14 L-78,28 L-80,74 M18,14 L78,28 L80,74" />
          <path d="M-14,38 L-52,82 L-38,108 M14,38 L52,82 L38,108" />
        </g>
      </g>
    </svg>
  );
}

/* 14. SPIDER-MAN SYMBIOTE — Writhing Liquid Oil Tendrils, Jagged Venom/Symbiote Eye Slits & Giant White Symbiote Spider */
function SpiderManSymbioteBackdrop({ uid = 'sym' }) {
  return (
    <svg viewBox="0 0 1440 900" preserveAspectRatio="xMidYMid slice" className="w-full h-full">
      <defs>
        <radialGradient id={`${uid}-sheen`} cx="82%" cy="46%" r="52%">
          <stop offset="0%" stopColor="#ffffff" stopOpacity="0.14" />
          <stop offset="55%" stopColor="#64748b" stopOpacity="0.04" />
          <stop offset="100%" stopColor="#000000" stopOpacity="0" />
        </radialGradient>
      </defs>
      <rect width="1440" height="900" fill={`url(#${uid}-sheen)`} />

      {/* Organic Writhing Liquid Black-Oil Symbiote Tendrils Gripping All 4 Screen Edges */}
      <g fill="none" strokeLinecap="round" className="theme-symbiote-pulse">
        {/* Top-Left & Bottom-Left Tendrils */}
        <path d="M0,130 C95,125 148,72 225,48 C280,32 340,18 410,0" stroke="#ffffff" strokeOpacity="0.30" strokeWidth="4" />
        <path d="M0,185 C72,175 135,135 190,148 C235,158 265,120 315,96" stroke="#cbd5e1" strokeOpacity="0.20" strokeWidth="2.2" />
        <path d="M0,740 C88,750 145,805 225,832 C285,852 345,876 420,900" stroke="#ffffff" strokeOpacity="0.28" strokeWidth="4.2" />
        <path d="M0,695 C72,715 112,775 182,790" stroke="#94a3b8" strokeOpacity="0.22" strokeWidth="2" />
        {/* Right-Edge Reaching Symbiote Strands */}
        <path d="M1440,80 C1340,95 1275,45 1170,58 C1095,66 1040,28 965,0" stroke="#ffffff" strokeOpacity="0.34" strokeWidth="4.5" />
        <path d="M1440,680 C1345,695 1288,760 1205,795 C1135,824 1075,868 1005,900" stroke="#ffffff" strokeOpacity="0.34" strokeWidth="4.8" />
        <path d="M1440,735 C1365,755 1315,820 1255,862" stroke="#cbd5e1" strokeOpacity="0.22" strokeWidth="2.2" />
      </g>

      {/* Menacing Jagged Sweeping White Symbiote / Venom Eye Lenses — Upper Right Shadow */}
      <g transform="translate(1225 182)" opacity="0.82" className="theme-symbiote-pulse">
        <path
          d="M-158,-68 C-112,-28 -78,-42 -26,22 C-58,48 -124,28 -164,-18 C-146,-28 -150,-50 -158,-68 Z"
          fill="#ffffff"
          fillOpacity="0.90"
          stroke="#cbd5e1"
          strokeWidth="2.2"
        />
        <path
          d="M158,-68 C112,-28 78,-42 26,22 C58,48 124,28 164,-18 C146,-28 150,-50 158,-68 Z"
          fill="#ffffff"
          fillOpacity="0.90"
          stroke="#cbd5e1"
          strokeWidth="2.2"
        />
      </g>

      {/* GIANT RAZOR-LEGGED STARK-WHITE SYMBIOTE CHEST SPIDER — Right Hero Relief */}
      <g transform="translate(1220 530) scale(1.28)" fill="#ffffff" fillOpacity="0.22" stroke="#ffffff" strokeOpacity="0.62" strokeWidth="1.8" className="theme-symbiote-pulse">
        <path d="M0,-82 L16,-56 L12,-34 L0,-24 L-12,-34 L-16,-56 Z" />
        <path d="M0,-22 L24,6 L14,52 L0,98 L-14,52 L-24,6 Z" />
        {/* 4 Left Sweeping Jagged Symbiote Legs */}
        <path d="M-12,-46 L-76,-124 L-150,-142 L-92,-98 L-20,-34 Z" />
        <path d="M-16,-24 L-114,-68 L-176,-42 L-104,-42 L-20,-10 Z" />
        <path d="M-20,6 L-120,24 L-172,90 L-102,42 L-16,22 Z" />
        <path d="M-14,34 L-88,106 L-122,182 L-64,114 L-8,50 Z" />
        {/* 4 Right Sweeping Jagged Symbiote Legs */}
        <path d="M12,-46 L76,-124 L150,-142 L92,-98 L20,-34 Z" />
        <path d="M16,-24 L114,-68 L176,-42 L104,-42 L20,-10 Z" />
        <path d="M20,6 L120,24 L172,90 L102,42 L16,22 Z" />
        <path d="M14,34 L88,106 L122,182 L64,114 L8,50 Z" />
      </g>
    </svg>
  );
}

/* 15. SPIDER-MAN SPIDER-VERSE — Comic Ben-Day Halftones, Miles Graffiti Spray Spider, Glitch RGB Webs & Panel Slashes */
function SpiderVerseBackdrop({ uid = 'sv' }) {
  return (
    <svg viewBox="0 0 1440 900" preserveAspectRatio="xMidYMid slice" className="w-full h-full">
      <defs>
        <pattern id={`${uid}-dots`} width="16" height="16" patternUnits="userSpaceOnUse">
          <circle cx="4" cy="4" r="2.6" fill="#ff1744" fillOpacity="0.34" />
          <circle cx="12" cy="12" r="2.0" fill="#00e5ff" fillOpacity="0.28" />
        </pattern>
        <pattern id={`${uid}-yellow`} width="14" height="14" patternUnits="userSpaceOnUse">
          <circle cx="7" cy="7" r="2.1" fill="#fde047" fillOpacity="0.28" />
        </pattern>
      </defs>

      {/* Bold Comic Book Ben-Day Halftone Corner Bursts */}
      <polygon points="820,0 1440,0 1440,480" fill={`url(#${uid}-dots)`} />
      <polygon points="0,480 460,900 0,900" fill={`url(#${uid}-dots)`} />
      <polygon points="0,0 290,0 0,240" fill={`url(#${uid}-yellow)`} />

      {/* Diagonal Comic Panel Gutter Slashes & Dimensional Glitch Bars */}
      <g opacity="0.52">
        <line x1="890" y1="0" x2="1440" y2="550" stroke="#ffffff" strokeWidth="3.5" />
        <line x1="882" y1="0" x2="1432" y2="550" stroke="#00e5ff" strokeWidth="2" />
        <line x1="898" y1="0" x2="1448" y2="550" stroke="#ff1744" strokeWidth="2" />
        <rect x="1040" y="76" width="148" height="10" fill="#00e5ff" fillOpacity="0.48" />
        <rect x="1054" y="81" width="148" height="10" fill="#ff1744" fillOpacity="0.48" />
        <rect x="92" y="816" width="132" height="9" fill="#fde047" fillOpacity="0.52" />
      </g>

      {/* Chromatic-Offset RGB Glitch Spider-Web — Top Right */}
      <g transform="translate(-6 -4)" stroke="#00e5ff" strokeOpacity="0.46" fill="none">
        <line x1="1440" y1="0" x2="1010" y2="395" strokeWidth="2" />
        <line x1="1440" y1="0" x2="1160" y2="475" strokeWidth="2" />
        <line x1="1440" y1="0" x2="1325" y2="515" strokeWidth="2" />
        <path d="M1185,0 Q1240,150 1440,260" strokeWidth="1.8" />
        <path d="M1045,0 Q1145,235 1440,395" strokeWidth="1.8" />
      </g>
      <g transform="translate(6 4)" stroke="#ff1744" strokeOpacity="0.52" fill="none">
        <line x1="1440" y1="0" x2="1010" y2="395" strokeWidth="2" />
        <line x1="1440" y1="0" x2="1160" y2="475" strokeWidth="2" />
        <line x1="1440" y1="0" x2="1325" y2="515" strokeWidth="2" />
        <path d="M1185,0 Q1240,150 1440,260" strokeWidth="1.8" />
        <path d="M1045,0 Q1145,235 1440,395" strokeWidth="1.8" />
      </g>

      {/* MILES MORALES GRAFFITI SPRAY-STENCIL SPIDER WITH PAINT DRIPS — Right Hero */}
      <g transform="translate(1225 495) scale(1.25)" className="theme-float-ambient">
        {/* Jagged Comic Action Starburst Behind Spider */}
        <polygon
          points="0,-138 28,-86 94,-112 72,-48 138,-24 84,22 126,88 56,74 36,138 -12,88 -78,124 -64,58 -134,34 -78,-16 -122,-84 -52,-68"
          fill="#ff1744"
          fillOpacity="0.14"
          stroke="#fde047"
          strokeOpacity="0.45"
          strokeWidth="2"
        />
        {/* Cyan RGB Glitch Shadow */}
        <g transform="translate(-8 -5)" opacity="0.55" stroke="#00e5ff" strokeWidth="5" fill="none" strokeLinecap="round" className="theme-glitch-shift">
          <path d="M0,-44 L20,0 L0,62 L-20,0 Z" />
          <path d="M-14,-18 L-76,-66 L-104,-20 M14,-18 L76,-66 L104,-20 M-20,6 L-96,22 L-84,78 M20,6 L96,22 L84,78 M-12,30 L-62,96 M12,30 L62,96" />
        </g>
        {/* Primary Spray-Red Graffiti Spider + Spray Drips */}
        <g transform="translate(5 3)" stroke="#ff1744" strokeWidth="5.5" fill="#ff1744" fillOpacity="0.48" strokeLinecap="round">
          <path d="M0,-44 L20,0 L0,62 L-20,0 Z" />
          <path fill="none" d="M-14,-18 L-76,-66 L-104,-20 M14,-18 L76,-66 L104,-20 M-20,6 L-96,22 L-84,78 M20,6 L96,22 L84,78 M-12,30 L-62,96 M12,30 L62,96" />
          {/* Paint drips */}
          <line x1="0" y1="62" x2="0" y2="112" strokeWidth="3.5" />
          <circle cx="0" cy="122" r="4" stroke="none" fill="#ff1744" />
          <line x1="-84" y1="78" x2="-84" y2="108" strokeWidth="2.5" />
          <line x1="84" y1="78" x2="84" y2="116" strokeWidth="2.5" />
          {/* Spray splatter dots */}
          <circle cx="-112" cy="-42" r="4" stroke="none" fill="#00e5ff" />
          <circle cx="116" cy="-32" r="5" stroke="none" fill="#fde047" />
          <circle cx="96" cy="108" r="3.5" stroke="none" fill="#ff1744" />
        </g>
      </g>
    </svg>
  );
}

/* 16. IRON MAN MARK 85 — Sculpted Crimson-Gold Mark 85 Helmet Faceplate, Glowing Cyan Eyes & Triangular Nanotech Arc Reactor */
function IronManMark85Backdrop({ uid = 'im85' }) {
  return (
    <svg viewBox="0 0 1440 900" preserveAspectRatio="xMidYMid slice" className="w-full h-full">
      <defs>
        <radialGradient id={`${uid}-arc`} cx="50%" cy="50%" r="50%">
          <stop offset="0%" stopColor="#ffffff" stopOpacity="0.98" />
          <stop offset="30%" stopColor="#7df9ff" stopOpacity="0.72" />
          <stop offset="65%" stopColor="#0284c7" stopOpacity="0.26" />
          <stop offset="100%" stopColor="#0284c7" stopOpacity="0" />
        </radialGradient>
        <linearGradient id={`${uid}-gold`} x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#fff4b8" />
          <stop offset="50%" stopColor="#e5be48" />
          <stop offset="100%" stopColor="#8a620b" />
        </linearGradient>
        <linearGradient id={`${uid}-crimson`} x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#dc2626" stopOpacity="0.72" />
          <stop offset="55%" stopColor="#991b1b" stopOpacity="0.62" />
          <stop offset="100%" stopColor="#450a0a" stopOpacity="0.82" />
        </linearGradient>
        <pattern id={`${uid}-nano`} width="44" height="38" patternUnits="userSpaceOnUse">
          <polygon points="22,2 42,12 42,26 22,36 2,26 2,12" fill="none" stroke="#e5be48" strokeOpacity="0.11" strokeWidth="1" />
        </pattern>
      </defs>

      {/* Nanotech Hexagonal Armor Micro-Weave */}
      <rect width="1440" height="900" fill={`url(#${uid}-nano)`} />

      {/* Mark 85 Chamfered Crimson-Gold Armor Panel Seams */}
      <g fill="none" stroke={`url(#${uid}-gold)`} strokeOpacity="0.46" strokeWidth="2">
        <path d="M0,78 L140,78 L178,42 L480,42" />
        <path d="M940,42 L1275,42 L1315,78 L1440,78" />
        <path d="M0,842 L150,842 L192,876 L510,876" />
        <path d="M930,876 L1248,876 L1290,842 L1440,842" />
      </g>

      {/* ICONIC IRON MAN MARK 85 HELMET FACEPLATE SILHOUETTE — Upper Right */}
      <g transform="translate(1235 235)" opacity="0.84">
        {/* Crimson Armor Helmet Shell */}
        <path
          d="M0,-168 L84,-142 L116,-64 L108,58 L62,138 L0,156 L-62,138 L-108,58 L-116,-64 L-84,-142 Z"
          fill={`url(#${uid}-crimson)`}
          stroke={`url(#${uid}-gold)`}
          strokeWidth="2.6"
        />
        {/* Iconic Sculpted Gold Titanium Faceplate */}
        <path
          d="M-34,-142 L-24,-104 L24,-104 L34,-142 L76,-116 L88,-42 L74,48 L42,118 L-42,118 L-74,48 L-88,-42 L-76,-116 Z"
          fill={`url(#${uid}-gold)`}
          fillOpacity="0.56"
          stroke="#fff4b8"
          strokeWidth="2.2"
        />
        {/* Cheek & Jaw Contour Lines */}
        <path d="M-84,-14 L-44,32 L-38,84 M84,-14 L44,32 L38,84 M-42,84 L42,84" fill="none" stroke="#450a0a" strokeWidth="3.2" strokeLinecap="round" />
        {/* Glowing Repulsor Cyan Eye Slits */}
        <polygon points="-70,-28 -18,-18 -26,-4 -66,-12" fill="#7df9ff" stroke="#ffffff" strokeWidth="1.5" className="theme-arc-pulse" />
        <polygon points="70,-28 18,-18 26,-4 66,-12" fill="#7df9ff" stroke="#ffffff" strokeWidth="1.5" className="theme-arc-pulse" />
      </g>

      {/* MARK 85 INVERTED-TRIANGULAR NANOTECH ARC REACTOR HEART — Lower Right */}
      <g transform="translate(1235 620)" opacity="0.88">
        <circle r="195" fill={`url(#${uid}-arc)`} opacity="0.62" className="theme-arc-pulse" />
        {/* Gold Armored Housing Bezel */}
        <polygon points="-132,-84 132,-84 0,152" fill="#2b0608" fillOpacity="0.72" stroke={`url(#${uid}-gold)`} strokeWidth="4" strokeLinejoin="round" />
        {/* Repulsor Plasma Veins radiating from core */}
        <g stroke="#7df9ff" strokeOpacity="0.52" strokeWidth="2">
          <line x1="-132" y1="-84" x2="-210" y2="-132" />
          <line x1="132" y1="-84" x2="210" y2="-132" />
          <line x1="0" y1="152" x2="0" y2="225" />
        </g>
        {/* Glowing Arc Core */}
        <polygon points="-98,-64 98,-64 0,114" fill="#7df9ff" fillOpacity="0.34" stroke="#e0faff" strokeWidth="3.5" strokeLinejoin="round" />
        <polygon points="-58,-38 58,-38 0,68" fill="#ffffff" fillOpacity="0.82" stroke="#7df9ff" strokeWidth="2" strokeLinejoin="round" className="theme-arc-pulse" />
      </g>
    </svg>
  );
}

/* 17. IRON MAN J.A.R.V.I.S. — Inside-Helmet Visor HUD, Pitch Ladder, Compass Tape, Golden AI Matrix & Audio Waveform */
function IronManJarvisBackdrop({ uid = 'jv' }) {
  return (
    <svg viewBox="0 0 1440 900" preserveAspectRatio="xMidYMid slice" className="w-full h-full">
      <defs>
        <radialGradient id={`${uid}-glow`} cx="78%" cy="48%" r="48%">
          <stop offset="0%" stopColor="#00e5ff" stopOpacity="0.28" />
          <stop offset="48%" stopColor="#ffb703" stopOpacity="0.10" />
          <stop offset="100%" stopColor="#000000" stopOpacity="0" />
        </radialGradient>
      </defs>
      <rect width="1440" height="900" fill={`url(#${uid}-glow)`} />

      {/* Inside-Helmet Curved Visor Telemetry Brackets (Left & Right) */}
      <g fill="none" stroke="#00e5ff" strokeOpacity="0.42">
        <path d="M68,95 C14,310 14,590 68,805" strokeWidth="2.6" />
        <path d="M1372,95 C1426,310 1426,590 1372,805" strokeWidth="2.6" />
        <path d="M96,155 C54,340 54,560 96,745" strokeWidth="1.2" strokeDasharray="6 10" stroke="#ffb703" />
        <path d="M1344,155 C1386,340 1386,560 1344,745" strokeWidth="1.2" strokeDasharray="6 10" stroke="#ffb703" />
      </g>

      {/* Top Visor Compass Heading Tape */}
      <g stroke="#00e5ff" strokeOpacity="0.48" fill="#67e8f9" fontFamily="monospace" fontSize="11" fontWeight="700">
        <line x1="420" y1="68" x2="1020" y2="68" strokeWidth="1.2" />
        {[
          [460, 'NW'], [540, '330'], [620, '345'], [720, 'N 000'], [820, '015'], [900, '030'], [980, 'NE']
        ].map(([x, lbl]) => (
          <g key={x}>
            <line x1={x} y1="54" x2={x} y2="68" strokeWidth="1.6" />
            <text x={x} y="47" textAnchor="middle" opacity="0.72">{lbl}</text>
          </g>
        ))}
        <polygon points="720,72 713,82 727,82" fill="#ffb703" stroke="none" />
      </g>

      {/* Center-Left Artificial Horizon Pitch Ladder */}
      <g stroke="#00e5ff" strokeOpacity="0.28" strokeWidth="1.5" fill="none">
        {[290, 355, 420, 485, 550].map((y, idx) => (
          <g key={y}>
            <line x1="165" y1={y} x2={idx === 2 ? '245' : '215'} y2={y} stroke={idx === 2 ? '#ffb703' : '#00e5ff'} />
            <line x1="165" y1={y} x2="165" y2={y + 8} />
          </g>
        ))}
      </g>

      {/* GOLDEN-AMBER J.A.R.V.I.S. HOLOGRAPHIC AI NEURAL MATRIX CORE — Right Flank */}
      <g transform="translate(1225 435)" opacity="0.76">
        <g className="theme-spin-slow">
          <circle r="196" fill="none" stroke="#00e5ff" strokeWidth="1.6" strokeDasharray="48 16 10 16" />
          <circle r="158" fill="none" stroke="#ffb703" strokeWidth="2.4" strokeDasharray="30 36" />
          {[0, 45, 90, 135, 180, 225, 270, 315].map((d) => (
            <line key={d} x1="0" y1="-158" x2="0" y2="-136" stroke="#ffb703" strokeWidth="2.2" transform={`rotate(${d})`} />
          ))}
        </g>
        <g className="theme-spin-reverse">
          <circle r="118" fill="none" stroke="#00e5ff" strokeWidth="2.4" strokeDasharray="64 24" />
          {/* Polyhedral AI Neural Mesh */}
          <polygon points="0,-84 73,-42 73,42 0,84 -73,42 -73,-42" fill="#ffb703" fillOpacity="0.14" stroke="#ffb703" strokeWidth="1.8" />
          <line x1="0" y1="-84" x2="0" y2="84" stroke="#fde68a" strokeOpacity="0.55" strokeWidth="1.2" />
          <line x1="-73" y1="-42" x2="73" y2="42" stroke="#fde68a" strokeOpacity="0.55" strokeWidth="1.2" />
          <line x1="73" y1="-42" x2="-73" y2="42" stroke="#fde68a" strokeOpacity="0.55" strokeWidth="1.2" />
        </g>
        <circle r="24" fill="#ffb703" fillOpacity="0.48" stroke="#ffffff" strokeWidth="1.8" className="theme-arc-pulse" />
      </g>

      {/* Live J.A.R.V.I.S. Voice Audio-Waveform Equalizer Strip — Bottom Right */}
      <g transform="translate(1065 760)" opacity="0.72">
        {[14, 26, 44, 22, 58, 36, 68, 42, 30, 52, 24, 38, 18, 48, 32, 16].map((h, i) => (
          <rect
            key={i}
            x={i * 18}
            y={-h / 2}
            width="9"
            height={h}
            rx="4"
            fill={i % 3 === 0 ? '#ffb703' : '#00e5ff'}
            fillOpacity="0.78"
            className="theme-arc-pulse"
          />
        ))}
        <text x="0" y="52" fill="#67e8f9" fontFamily="monospace" fontSize="11" fontWeight="700" letterSpacing="3">
          J.A.R.V.I.S // TELEMETRY ONLINE
        </text>
      </g>
    </svg>
  );
}

/* 18. IRON MAN STARK — Malibu CAD Blueprint Grid, Exploded Orthographic Repulsor Gauntlet Schematic & Dimension Callouts */
function IronManStarkBackdrop({ uid = 'ims' }) {
  return (
    <svg viewBox="0 0 1440 900" preserveAspectRatio="xMidYMid slice" className="w-full h-full">
      <defs>
        <pattern id={`${uid}-cad`} width="48" height="48" patternUnits="userSpaceOnUse">
          <path d="M48,0 L0,0 L0,48" fill="none" stroke="#38bdf8" strokeOpacity="0.14" strokeWidth="1" />
          <path d="M24,0 L24,48 M0,24 L48,24" fill="none" stroke="#38bdf8" strokeOpacity="0.06" strokeWidth="0.6" />
        </pattern>
        <radialGradient id={`${uid}-glow`} cx="80%" cy="42%" r="48%">
          <stop offset="0%" stopColor="#38bdf8" stopOpacity="0.22" />
          <stop offset="55%" stopColor="#e5be65" stopOpacity="0.09" />
          <stop offset="100%" stopColor="#000000" stopOpacity="0" />
        </radialGradient>
      </defs>

      {/* Malibu CAD Engineering Blueprint Grid */}
      <rect width="1440" height="900" fill={`url(#${uid}-cad)`} />
      <rect width="1440" height="900" fill={`url(#${uid}-glow)`} />

      {/* Drafting Coordinate Axes & Corner Blueprint Title Block */}
      <g stroke="#e5be65" strokeOpacity="0.36" fill="none" strokeWidth="1.2">
        <rect x="20" y="20" width="1400" height="860" rx="6" />
        <line x1="1030" y1="812" x2="1420" y2="812" />
        <line x1="1030" y1="812" x2="1030" y2="880" />
      </g>
      <g fill="#e5be65" fillOpacity="0.68" fontFamily="monospace" fontSize="11" fontWeight="700">
        <text x="1046" y="838" letterSpacing="2">STARK INDUSTRIES // MALIBU LAB</text>
        <text x="1046" y="860" fill="#38bdf8" letterSpacing="1.5">DWG: MK-85 REPULSOR ARRAY · REV 8.5</text>
      </g>

      {/* EXPLODED WIREFRAME ORTHOGRAPHIC REPULSOR GAUNTLET & PALM EMITTER — Right Canvas */}
      <g transform="translate(1225 420)" opacity="0.78">
        {/* Drafting Protractor Degree Arc */}
        <path d="M-215,0 A215,215 0 0,1 215,0" fill="none" stroke="#e5be65" strokeOpacity="0.52" strokeWidth="1.5" strokeDasharray="8 6" />
        {/* Exploded Gauntlet Forearm & Finger Wireframe Geometry */}
        <g fill="none" stroke="#38bdf8" strokeWidth="1.8">
          {/* Palm plate wireframe */}
          <polygon points="-76,-64 76,-64 96,42 54,116 -54,116 -96,42" fill="#38bdf8" fillOpacity="0.08" />
          {/* Articulated Finger Blueprints */}
          <rect x="-66" y="-158" width="24" height="78" rx="6" stroke="#e5be65" />
          <rect x="-30" y="-182" width="24" height="102" rx="6" stroke="#e5be65" />
          <rect x="6" y="-176" width="24" height="96" rx="6" stroke="#e5be65" />
          <rect x="42" y="-152" width="24" height="72" rx="6" stroke="#e5be65" />
          {/* Thumb assembly */}
          <polygon points="-96,24 -146,-18 -132,-44 -82,-8" stroke="#e5be65" />
          {/* Forearm Armor Cuff */}
          <polygon points="-58,128 58,128 74,232 -74,232" stroke="#dc2626" strokeOpacity="0.78" strokeWidth="2" />
        </g>
        {/* Central Palm Repulsor Emitter CAD Rings */}
        <g className="theme-spin-slow">
          <circle cx="0" cy="24" r="56" fill="none" stroke="#38bdf8" strokeWidth="2" strokeDasharray="12 6" />
        </g>
        <circle cx="0" cy="24" r="34" fill="#38bdf8" fillOpacity="0.22" stroke="#e0f2fe" strokeWidth="2" className="theme-arc-pulse" />
        <circle cx="0" cy="24" r="14" fill="#ffffff" fillOpacity="0.72" />

        {/* CAD Dimension Leader Callouts */}
        <g stroke="#e5be65" strokeWidth="1.2" fill="#e5be65" fontFamily="monospace" fontSize="10.5" fontWeight="700">
          <polyline points="56,24 118,-18 182,-18" fill="none" />
          <circle cx="56" cy="24" r="3" />
          <text x="122" y="-24">3.2 GJ PULSE</text>
          <polyline points="-74,175 -135,175 -185,135" fill="none" stroke="#dc2626" />
          <text x="-220" y="128" fill="#fca5a5">TI-GOLD ALLOY</text>
        </g>
      </g>

      {/* Vernier Caliper Metric Scale Along Far-Right Margin */}
      <g stroke="#e5be65" strokeOpacity="0.40" strokeWidth="1.3">
        {Array.from({ length: 24 }).map((_, i) => (
          <line key={i} x1="1420" y1={100 + i * 28} x2={i % 4 === 0 ? '1392' : '1406'} y2={100 + i * 28} />
        ))}
      </g>
    </svg>
  );
}

export const BACKDROP_RENDERERS = {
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

/**
 * Lightweight miniature world preview renderer for ThemePickerModal collector cards.
 * Layers the pre-rendered collector artwork + calibrated scrim + iconic architectural SVG + A1/S1 preview.
 */
export const ThemeBackdropPreview = React.memo(function ThemeBackdropPreview({
  themeId = 'forged-carbon',
  animated = false
}) {
  const collectorCfg = getThemeCollectorConfig(themeId);
  const artUrl = getThemeCollectorArtUrl(themeId);
  const accent = collectorCfg.gaugeAccent || '#ff661a';
  const secondary = collectorCfg.gaugeSecondary || '#22f3c4';

  return (
    <div
      className={`relative w-full h-full overflow-hidden ${animated ? 'theme-preview-animated' : 'theme-preview-static'}`}
      style={{ contain: 'strict' }}
    >
      {artUrl && (
        <img
          src={artUrl}
          alt=""
          decoding="async"
          loading="lazy"
          referrerPolicy="no-referrer"
          className="absolute inset-0 w-full h-full object-cover"
        />
      )}
      <div
        className="absolute inset-0"
        style={{
          background: collectorCfg.isLight
            ? 'linear-gradient(180deg, rgba(255,255,255,0.08) 0%, rgba(15,23,42,0.16) 100%)'
            : 'linear-gradient(180deg, rgba(4,6,12,0.10) 0%, rgba(4,6,12,0.52) 100%)'
        }}
      />
      {animated ? (
        <>
          <div
            aria-hidden="true"
            className="a1-breathe-strong absolute -top-4 -right-4 w-24 h-24 rounded-full pointer-events-none"
            style={{
              background: `radial-gradient(circle, ${accent}66 0%, ${secondary}28 45%, transparent 72%)`
            }}
          />
          <div
            aria-hidden="true"
            className="a1-sweep-x absolute inset-y-0 left-0 w-16 pointer-events-none"
            style={{
              background: `linear-gradient(90deg, transparent, ${secondary}44, transparent)`
            }}
          />
        </>
      ) : (
        <div
          aria-hidden="true"
          className="s1-emblem-breathe absolute -top-3 -right-3 w-20 h-20 rounded-full pointer-events-none"
          style={{
            background: `radial-gradient(circle, ${accent}66 0%, ${secondary}22 48%, transparent 72%)`
          }}
        />
      )}
    </div>
  );
});

export default React.memo(function ThemeSignatureBackdrop() {
  const {
    themeId,
    effectiveVisualMode,
    effectiveThemeMotion,
    prefersReducedMotion,
    visualSleep
  } = useTheme();
  const containerRef = useRef(null);
  const prevThemeRef = useRef(themeId);
  const [themePulse, setThemePulse] = useState(false);

  const isKineticAnimated =
    effectiveThemeMotion === 'animated' &&
    effectiveVisualMode !== 'reduced_motion' &&
    !prefersReducedMotion &&
    !visualSleep;

  useEffect(() => {
    if (prevThemeRef.current === themeId) return undefined;
    prevThemeRef.current = themeId;
    if (!isKineticAnimated) return undefined;
    setThemePulse(true);
    const timer = window.setTimeout(() => setThemePulse(false), 580);
    return () => window.clearTimeout(timer);
  }, [themeId, isKineticAnimated]);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return undefined;

    if (!isKineticAnimated) {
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
  }, [isKineticAnimated]);

  const Renderer = BACKDROP_RENDERERS[themeId] || ForgedCarbonBackdrop;
  const collectorCfg = getThemeCollectorConfig(themeId);
  const artUrl = getThemeCollectorArtUrl(themeId);

  return (
    <div
      ref={containerRef}
      aria-hidden="true"
      data-theme-backdrop={themeId}
      data-theme-motion-active={isKineticAnimated ? 'animated' : 'static'}
      data-theme-pulse={themePulse ? 'true' : 'false'}
      className="theme-signature-backdrop absolute inset-0 pointer-events-none overflow-hidden z-[1] select-none"
    >
      {/* Layer 1: Native S1 Pre-Rendered Collector Artwork Plate (zero CSS filter cost) */}
      {artUrl && (
        <img
          src={artUrl}
          alt=""
          decoding="async"
          referrerPolicy="no-referrer"
          className="theme-collector-art-plate absolute inset-0 w-full h-full object-cover"
          style={{
            opacity: isKineticAnimated ? collectorCfg.artOpacityAnimated : collectorCfg.artOpacityStatic
          }}
        />
      )}
      {/* Layer 2: Edge-Preserving Readability Vignette Scrim */}
      <div
        className="absolute inset-0"
        style={{ background: collectorCfg.scrimGradient }}
      />
      {/* Layer 3: Interactive Aura (Animated A1 only) */}
      {isKineticAnimated && <div className="theme-interactive-aura" />}
      {/* Layer 4: Bespoke 18-Theme Architectural World SVG (subtle accent layer in S1, parallax in A1) */}
      <div
        className="theme-parallax-layer relative w-full h-full"
        style={{ opacity: isKineticAnimated ? 0.88 : 0.46 }}
      >
        <Renderer uid={`bg-${themeId}`} />
      </div>
      {/* Layer 5: Animated A1 full kinetic world OR Static S1 iconic emblem breathing glow only */}
      {isKineticAnimated ? (
        <ThemeKineticHeroLayer themeId={themeId} />
      ) : (!visualSleep && !prefersReducedMotion && effectiveVisualMode !== 'reduced_motion' ? (
        <ThemeStaticEmblemGlow themeId={themeId} />
      ) : null)}
      <div className="theme-switch-wave" />
    </div>
  );
});
