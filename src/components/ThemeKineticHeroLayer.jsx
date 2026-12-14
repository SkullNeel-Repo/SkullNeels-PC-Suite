import React from 'react';

/**
 * Animated Option A1 — Full Iconic Character & Origin Kinetic Overhaul Layer.
 * 100% GPU-composited transform/opacity keyframes only; completely unmounted in Static (S1)
 * and automatically frozen during visualSleep (in-game = 0.0% GPU).
 */
function renderKineticWorld(themeId) {
  switch (themeId) {
    case 'ironman-mark85':
      return (
        <g>
          {/* Triangular Mark 85 Arc Reactor with counter-rotating plasma turbines */}
          <g transform="translate(1190 250)">
            <circle r="210" fill="none" stroke="#38bdf8" strokeWidth="1.5" strokeDasharray="10 14" opacity="0.45" className="a1-spin-med" />
            <circle r="158" fill="none" stroke="#fbbf24" strokeWidth="2.5" strokeDasharray="24 12 6 12" opacity="0.58" className="a1-spin-ccw-fast" />
            <circle r="118" fill="none" stroke="#7dd3fc" strokeWidth="3" strokeDasharray="16 8" opacity="0.72" className="a1-spin-fast" />
            <polygon points="0,-78 72,52 -72,52" fill="#38bdf8" fillOpacity="0.16" stroke="#bae6fd" strokeWidth="3" className="a1-breathe-strong" />
            <circle r="92" fill="none" stroke="#38bdf8" strokeWidth="2" opacity="0.55" className="a1-ripple-ring" />
            <circle r="136" fill="none" stroke="#fbbf24" strokeWidth="1.4" opacity="0.4" className="a1-ripple-ring" style={{ animationDelay: '-2.1s' }} />
          </g>
          {/* Nanotech hexagonal armor plating assembly wave */}
          <g opacity="0.48" className="a1-sweep-x">
            <polygon points="180,680 218,658 256,680 256,724 218,746 180,724" fill="none" stroke="#fbbf24" strokeWidth="2" />
            <polygon points="256,680 294,658 332,680 332,724 294,746 256,724" fill="#ef4444" fillOpacity="0.14" stroke="#f87171" strokeWidth="1.6" />
            <polygon points="218,746 256,724 294,746 294,790 256,812 218,790" fill="none" stroke="#38bdf8" strokeWidth="1.8" />
          </g>
        </g>
      );

    case 'ironman-jarvis':
      return (
        <g>
          <g transform="translate(1170 280)">
            <circle r="220" fill="none" stroke="#22d3ee" strokeWidth="1.6" strokeDasharray="40 16 8 16" opacity="0.52" className="a1-spin-med" />
            <circle r="165" fill="none" stroke="#38bdf8" strokeWidth="2.4" strokeDasharray="18 10" opacity="0.65" className="a1-spin-ccw-fast" />
            <circle r="110" fill="none" stroke="#a5f3fc" strokeWidth="1.8" strokeDasharray="6 6" opacity="0.72" className="a1-spin-fast" />
            <line x1="-240" y1="0" x2="240" y2="0" stroke="#22d3ee" strokeWidth="1" strokeDasharray="8 14" opacity="0.4" />
            <line x1="0" y1="-240" x2="0" y2="240" stroke="#22d3ee" strokeWidth="1" strokeDasharray="8 14" opacity="0.4" />
            <circle r="54" fill="#22d3ee" fillOpacity="0.14" stroke="#cffafe" strokeWidth="2" className="a1-breathe-strong" />
          </g>
          <rect x="0" y="0" width="1440" height="3" fill="#22d3ee" opacity="0.35" className="a1-scan-y" />
        </g>
      );

    case 'ironman-stark':
      return (
        <g>
          <g transform="translate(1185 300)">
            <circle r="205" fill="none" stroke="#60a5fa" strokeWidth="1.4" strokeDasharray="12 8" opacity="0.48" className="a1-spin-med" />
            <ellipse rx="175" ry="68" fill="none" stroke="#93c5fd" strokeWidth="1.6" opacity="0.5" className="a1-spin-ccw-med" />
            <ellipse rx="68" ry="175" fill="none" stroke="#60a5fa" strokeWidth="1.6" opacity="0.5" className="a1-spin-fast" />
            <rect x="-56" y="-56" width="112" height="112" fill="none" stroke="#bfdbfe" strokeWidth="1.5" opacity="0.55" className="a1-breathe-strong" />
          </g>
          <rect x="0" y="0" width="1440" height="2" fill="#60a5fa" opacity="0.32" className="a1-scan-y" />
        </g>
      );

    case 'doomsday-latveria':
      return (
        <g>
          {/* Rotating Latverian Arcane Sorcery Mandala */}
          <g transform="translate(1185 280)">
            <circle r="215" fill="none" stroke="#10b981" strokeWidth="2.2" strokeDasharray="18 10 4 10" opacity="0.58" className="a1-spin-med" />
            <polygon points="0,-170 147,85 -147,85" fill="none" stroke="#34d399" strokeWidth="2" opacity="0.54" className="a1-spin-ccw-med" />
            <polygon points="0,170 147,-85 -147,-85" fill="none" stroke="#6ee7b7" strokeWidth="1.8" opacity="0.54" className="a1-spin-fast" />
            <circle r="92" fill="#10b981" fillOpacity="0.14" stroke="#a7f3d0" strokeWidth="2.4" className="a1-breathe-strong" />
            <circle r="138" fill="none" stroke="#10b981" strokeWidth="2" opacity="0.45" className="a1-ripple-ring" />
          </g>
          {/* Rising eldritch emerald sparks */}
          <g className="a1-rise-embers" opacity="0.72">
            {[210, 420, 680, 920, 1120, 1290].map((x, i) => (
              <circle key={x} cx={x} cy={840 - i * 45} r={i % 2 === 0 ? 3.2 : 2.2} fill="#34d399" />
            ))}
          </g>
        </g>
      );

    case 'doomsday-volcanic':
      return (
        <g>
          {/* Pulsing caldera thermal shockwaves */}
          <g transform="translate(1190 640)">
            <circle r="145" fill="#ef4444" fillOpacity="0.14" stroke="#f97316" strokeWidth="2.4" className="a1-breathe-strong" />
            <circle r="195" fill="none" stroke="#fb923c" strokeWidth="2.2" opacity="0.55" className="a1-ripple-ring" />
            <circle r="245" fill="none" stroke="#ef4444" strokeWidth="1.6" opacity="0.42" className="a1-ripple-ring" style={{ animationDelay: '-2.2s' }} />
          </g>
          {/* Multi-depth rising lava embers */}
          <g className="a1-rise-embers" opacity="0.82">
            {[160, 340, 560, 810, 1020, 1210, 1340].map((x, i) => (
              <circle key={x} cx={x} cy={880 - i * 38} r={i % 2 === 0 ? 3.6 : 2.4} fill={i % 2 === 0 ? '#fb923c' : '#fde047'} />
            ))}
          </g>
          <g className="a1-rise-embers-slow" opacity="0.55">
            {[260, 490, 740, 960, 1160, 1380].map((x, i) => (
              <circle key={x} cx={x} cy={900 - i * 52} r="2.2" fill="#ef4444" />
            ))}
          </g>
        </g>
      );

    case 'doomsday-bunker':
      return (
        <g>
          <g transform="translate(1200 320)">
            <circle r="190" fill="none" stroke="#f59e0b" strokeWidth="2" strokeDasharray="28 14" opacity="0.5" className="a1-spin-med" />
            <path d="M0,0 L0,-186 A186,186 0 0,1 132,-132 Z" fill="#f59e0b" fillOpacity="0.16" className="a1-spin-fast" />
            <circle r="76" fill="none" stroke="#fbbf24" strokeWidth="2.5" strokeDasharray="8 6" opacity="0.65" className="a1-spin-ccw-fast" />
            <circle r="24" fill="#f59e0b" fillOpacity="0.28" className="a1-breathe-strong" />
          </g>
          <rect x="0" y="0" width="1440" height="2.5" fill="#f59e0b" opacity="0.28" className="a1-scan-y" />
        </g>
      );

    case 'matrix':
      return (
        <g>
          {/* Multi-depth falling digital code streams */}
          <g className="a1-matrix-drop" opacity="0.62" fill="#22c55e" fontFamily="monospace" fontSize="15" fontWeight="700">
            {[110, 290, 520, 780, 1020, 1210, 1350].map((x, idx) => (
              <text key={x} x={x} y={-60 - idx * 45}>
                {idx % 2 === 0 ? '01ｱｶｻﾀﾅﾊ' : '10ﾏﾔﾗﾜ01'}
              </text>
            ))}
          </g>
          <g className="a1-matrix-drop" style={{ animationDelay: '-3.4s' }} opacity="0.42" fill="#86efac" fontFamily="monospace" fontSize="13">
            {[200, 410, 650, 910, 1130, 1290].map((x, idx) => (
              <text key={x} x={x} y={-90 - idx * 50}>
                {idx % 2 === 0 ? '11010110' : 'ﾊﾐﾋｰｳｼﾅﾓ'}
              </text>
            ))}
          </g>
          <rect x="0" y="0" width="1440" height="3" fill="#4ade80" opacity="0.34" className="a1-scan-y" />
        </g>
      );

    case 'cyberpunk':
      return (
        <g>
          {/* Aerial Night-City spinner traffic streaks */}
          <g className="a1-traffic-lr" opacity="0.72">
            <rect x="-260" y="185" width="190" height="3" rx="1.5" fill="#22d3ee" />
            <rect x="-540" y="340" width="240" height="2.5" rx="1.2" fill="#ec4899" />
            <rect x="-120" y="690" width="160" height="2.5" rx="1.2" fill="#facc15" />
          </g>
          <g className="a1-traffic-rl" opacity="0.65">
            <rect x="1560" y="255" width="220" height="3" rx="1.5" fill="#ec4899" />
            <rect x="1780" y="520" width="180" height="2.5" rx="1.2" fill="#22d3ee" />
          </g>
          {/* Glitching Kiroshi holo-shards */}
          <g transform="translate(1195 270)" className="a1-glitch-step">
            <polygon points="-70,-42 70,-42 96,0 70,42 -70,42 -96,0" fill="none" stroke="#ec4899" strokeWidth="2.4" />
            <polygon points="-64,-36 64,-36 88,0 64,36 -64,36 -88,0" fill="none" stroke="#22d3ee" strokeWidth="1.6" />
          </g>
        </g>
      );

    case 'spiderman-classic':
      return (
        <g>
          {/* Spider-Sense tingle zig-zag aura around top-right hero focal */}
          <g transform="translate(1190 255)" className="a1-spider-tingle">
            {[0, 45, 90, 135, 180, 225, 270, 315].map((deg) => (
              <path
                key={deg}
                d="M0,-95 L14,-128 L-8,-154 L12,-188"
                fill="none"
                stroke="#facc15"
                strokeWidth="3"
                strokeLinecap="round"
                strokeLinejoin="round"
                transform={`rotate(${deg})`}
              />
            ))}
            <circle r="76" fill="#ef4444" fillOpacity="0.16" stroke="#f87171" strokeWidth="2.2" />
          </g>
          <g className="a1-sweep-x" opacity="0.4">
            <line x1="-180" y1="820" x2="420" y2="120" stroke="#e2e8f0" strokeWidth="1.5" strokeDasharray="10 6" />
          </g>
        </g>
      );

    case 'spiderman-symbiote':
      return (
        <g>
          {/* Writhing Symbiote organic tendrils */}
          <g className="a1-tendril-sway" opacity="0.58" fill="none" stroke="#f8fafc">
            <path d="M1440,140 C1310,190 1240,130 1120,235 C1060,285 1030,360 990,410" strokeWidth="3.5" strokeLinecap="round" />
            <path d="M1440,260 C1330,295 1275,245 1170,340 C1110,395 1090,460 1040,515" strokeWidth="2.2" strokeLinecap="round" opacity="0.72" />
            <path d="M0,780 C120,730 185,790 295,690 C360,630 410,610 470,565" strokeWidth="3" strokeLinecap="round" opacity="0.65" />
          </g>
          <circle cx="1210" cy="275" r="98" fill="#ffffff" fillOpacity="0.06" stroke="#e2e8f0" strokeWidth="1.5" className="a1-breathe-strong" />
        </g>
      );

    case 'spiderman-spiderverse':
      return (
        <g>
          {/* Dimensional Collider spinning portal vortex + 12fps comic RGB glitch */}
          <g transform="translate(1185 275)">
            <circle r="215" fill="none" stroke="#f43f5e" strokeWidth="3" strokeDasharray="24 14" opacity="0.65" className="a1-spin-fast" />
            <circle r="172" fill="none" stroke="#22d3ee" strokeWidth="2.6" strokeDasharray="16 12" opacity="0.65" className="a1-spin-ccw-fast" />
            <circle r="126" fill="none" stroke="#facc15" strokeWidth="2" strokeDasharray="8 10" opacity="0.6" className="a1-spin-med" />
            <polygon points="0,-78 68,42 -68,42" fill="#f43f5e" fillOpacity="0.16" stroke="#22d3ee" strokeWidth="2.4" className="a1-glitch-step" />
          </g>
          <g className="a1-glitch-step" opacity="0.5">
            <rect x="130" y="690" width="90" height="6" fill="#22d3ee" />
            <rect x="138" y="694" width="90" height="6" fill="#f43f5e" />
          </g>
        </g>
      );

    case 'gold-bronze':
      return (
        <g>
          {/* Counter-meshing Swiss Tourbillon gears */}
          <g transform="translate(1210 320)">
            <circle r="185" fill="none" stroke="#d99352" strokeWidth="5" strokeDasharray="14 10" opacity="0.56" className="a1-spin-med" />
            <circle r="132" fill="none" stroke="#fae0c3" strokeWidth="2.4" strokeDasharray="8 8" opacity="0.58" className="a1-spin-ccw-fast" />
            <circle r="74" fill="none" stroke="#f59e0b" strokeWidth="3" strokeDasharray="12 6" opacity="0.62" className="a1-spin-fast" />
            <circle r="16" fill="#e11d48" fillOpacity="0.65" stroke="#fae0c3" strokeWidth="2" className="a1-breathe-strong" />
          </g>
        </g>
      );

    case 'gold-sovereign':
      return (
        <g>
          <g transform="translate(1195 275)">
            <g className="a1-spin-med" opacity="0.45">
              {[0, 30, 60, 90, 120, 150, 180, 210, 240, 270, 300, 330].map((d) => (
                <line key={d} x1="0" y1="-55" x2="0" y2="-210" stroke="#facc15" strokeWidth="2" transform={`rotate(${d})`} />
              ))}
            </g>
            <circle r="110" fill="none" stroke="#fef08a" strokeWidth="2.2" strokeDasharray="16 12" opacity="0.6" className="a1-spin-ccw-med" />
            <circle r="48" fill="#facc15" fillOpacity="0.16" stroke="#fde047" strokeWidth="2" className="a1-breathe-strong" />
          </g>
        </g>
      );

    case 'white-ruby':
      return (
        <g>
          <g transform="translate(1215 245)">
            <polygon points="0,-115 95,-45 95,45 0,115 -95,45 -95,-45" fill="#e11d48" fillOpacity="0.08" stroke="#e11d48" strokeWidth="2" opacity="0.55" className="a1-spin-med" />
            <circle r="148" fill="none" stroke="#fb7185" strokeWidth="1.5" strokeDasharray="12 16" opacity="0.45" className="a1-spin-ccw-med" />
            <circle r="62" fill="#e11d48" fillOpacity="0.12" className="a1-breathe-strong" />
          </g>
        </g>
      );

    case 'glass-clear-milk':
      return (
        <g>
          <g transform="translate(1190 250)" className="a1-float-y" opacity="0.45">
            <polygon points="0,-120 110,60 -110,60" fill="#38bdf8" fillOpacity="0.12" stroke="#0284c7" strokeWidth="2" />
            <circle r="165" fill="none" stroke="#38bdf8" strokeWidth="1.6" strokeDasharray="18 14" className="a1-spin-med" />
          </g>
        </g>
      );

    case 'glass-smoked-satin':
      return (
        <g>
          <g className="a1-sweep-x" opacity="0.28">
            <rect x="-180" y="0" width="90" height="900" fill="#e2e8f0" />
            <rect x="-40" y="0" width="42" height="900" fill="#94a3b8" />
          </g>
        </g>
      );

    case 'glass-mica-milk':
      return (
        <g>
          <g transform="translate(1200 265)" className="a1-float-y" opacity="0.45">
            <polygon points="0,-110 96,-55 96,55 0,110 -96,55 -96,-55" fill="#2563eb" fillOpacity="0.10" stroke="#3b82f6" strokeWidth="2" />
            <circle r="150" fill="none" stroke="#60a5fa" strokeWidth="1.5" strokeDasharray="10 12" className="a1-spin-med" />
          </g>
        </g>
      );

    case 'forged-carbon':
    default:
      return (
        <g>
          {/* Tachometer arc sweep + rising forged titanium ember sparks */}
          <g transform="translate(1210 275)">
            <circle r="195" fill="none" stroke="#ff661a" strokeWidth="2.4" strokeDasharray="36 18 8 18" opacity="0.52" className="a1-spin-med" />
            <circle r="138" fill="none" stroke="#fb923c" strokeWidth="1.8" strokeDasharray="12 10" opacity="0.46" className="a1-spin-ccw-med" />
            <circle r="86" fill="#ff5500" fillOpacity="0.12" stroke="#ff661a" strokeWidth="2" className="a1-breathe-strong" />
          </g>
          <g className="a1-rise-embers" opacity="0.68">
            {[190, 440, 720, 990, 1240].map((x, i) => (
              <circle key={x} cx={x} cy={860 - i * 42} r={i % 2 === 0 ? 3 : 2} fill="#ff661a" />
            ))}
          </g>
        </g>
      );
  }
}

export default React.memo(function ThemeKineticHeroLayer({ themeId = 'forged-carbon' }) {
  return (
    <div
      data-kinetic-hero={themeId}
      aria-hidden="true"
      className="theme-kinetic-hero-layer absolute inset-0 pointer-events-none overflow-hidden"
    >
      <svg viewBox="0 0 1440 900" preserveAspectRatio="xMidYMid slice" className="w-full h-full">
        {renderKineticWorld(themeId)}
      </svg>
    </div>
  );
});

/**
 * Static Option S1 — Iconic Emblem Breathing Glow ONLY.
 * Zero spinning, zero particles, zero sweeping — only the theme's signature emblem/resemblance
 * softly glows on a calm GPU opacity-only loop (.s1-emblem-breathe).
 */
const STATIC_GLOW_SPECS = {
  'forged-carbon': { cx: 1210, cy: 275, r: 165, color: '#ff5500', secondary: '#fb923c', shape: 'caliper' },
  'white-ruby': { cx: 1255, cy: 235, r: 145, color: '#e11d48', secondary: '#fb7185', shape: 'ruby' },
  'gold-bronze': { cx: 1235, cy: 365, r: 175, color: '#d99352', secondary: '#fae0c3', shape: 'tourbillon' },
  'gold-sovereign': { cx: 1205, cy: 270, r: 170, color: '#facc15', secondary: '#fef08a', shape: 'crown' },
  'glass-clear-milk': { cx: 1210, cy: 255, r: 155, color: '#38bdf8', secondary: '#bae6fd', shape: 'prism' },
  'glass-smoked-satin': { cx: 1215, cy: 280, r: 160, color: '#cbd5e1', secondary: '#94a3b8', shape: 'ring' },
  'glass-mica-milk': { cx: 1210, cy: 265, r: 155, color: '#2563eb', secondary: '#93c5fd', shape: 'hex' },
  'doomsday-latveria': { cx: 1190, cy: 275, r: 185, color: '#10b981', secondary: '#6ee7b7', shape: 'doom-runes' },
  'doomsday-volcanic': { cx: 1195, cy: 610, r: 195, color: '#f97316', secondary: '#ef4444', shape: 'caldera' },
  'doomsday-bunker': { cx: 1205, cy: 300, r: 165, color: '#f59e0b', secondary: '#fde68a', shape: 'vault' },
  'matrix': { cx: 1190, cy: 280, r: 175, color: '#22c55e', secondary: '#86efac', shape: 'terminal' },
  'cyberpunk': { cx: 1195, cy: 270, r: 175, color: '#ec4899', secondary: '#22d3ee', shape: 'hex' },
  'spiderman-classic': { cx: 1195, cy: 265, r: 170, color: '#ef4444', secondary: '#3b82f6', shape: 'spider' },
  'spiderman-symbiote': { cx: 1205, cy: 275, r: 170, color: '#f8fafc', secondary: '#94a3b8', shape: 'spider' },
  'spiderman-spiderverse': { cx: 1190, cy: 275, r: 180, color: '#f43f5e', secondary: '#22d3ee', shape: 'comic-burst' },
  'ironman-mark85': { cx: 1190, cy: 255, r: 185, color: '#38bdf8', secondary: '#fbbf24', shape: 'arc-reactor' },
  'ironman-jarvis': { cx: 1185, cy: 275, r: 175, color: '#22d3ee', secondary: '#a5f3fc', shape: 'reticle' },
  'ironman-stark': { cx: 1190, cy: 290, r: 170, color: '#60a5fa', secondary: '#bfdbfe', shape: 'cad' }
};

export const ThemeStaticEmblemGlow = React.memo(function ThemeStaticEmblemGlow({ themeId = 'forged-carbon' }) {
  const spec = STATIC_GLOW_SPECS[themeId] || STATIC_GLOW_SPECS['forged-carbon'];
  const gradId = `s1-glow-${themeId}`;

  return (
    <div
      data-static-emblem-glow={themeId}
      aria-hidden="true"
      className="theme-static-emblem-glow absolute inset-0 pointer-events-none overflow-hidden"
    >
      <svg viewBox="0 0 1440 900" preserveAspectRatio="xMidYMid slice" className="w-full h-full">
        <defs>
          <radialGradient id={gradId} cx="50%" cy="50%" r="50%">
            <stop offset="0%" stopColor={spec.color} stopOpacity="0.46" />
            <stop offset="48%" stopColor={spec.secondary} stopOpacity="0.18" />
            <stop offset="100%" stopColor={spec.color} stopOpacity="0" />
          </radialGradient>
        </defs>

        <g className="s1-emblem-breathe" transform={`translate(${spec.cx} ${spec.cy})`}>
          <circle r={spec.r} fill={`url(#${gradId})`} />
          {spec.shape === 'arc-reactor' && (
            <>
              <polygon points="0,-78 70,50 -70,50" fill={spec.color} fillOpacity="0.20" stroke="#bae6fd" strokeWidth="3.2" />
              <circle r="112" fill="none" stroke={spec.secondary} strokeWidth="2" strokeOpacity="0.72" />
            </>
          )}
          {spec.shape === 'doom-runes' && (
            <>
              <polygon points="0,-110 95,55 -95,55" fill="none" stroke={spec.color} strokeWidth="2.4" strokeOpacity="0.82" />
              <polygon points="0,110 95,-55 -95,-55" fill="none" stroke={spec.secondary} strokeWidth="1.8" strokeOpacity="0.65" />
              <ellipse cx="-28" cy="-8" rx="18" ry="6" fill={spec.secondary} fillOpacity="0.82" />
              <ellipse cx="28" cy="-8" rx="18" ry="6" fill={spec.secondary} fillOpacity="0.82" />
            </>
          )}
          {spec.shape === 'comic-burst' && (
            <>
              <polygon points="0,-115 26,-42 104,-58 48,0 108,58 26,42 0,115 -26,42 -108,58 -48,0 -104,-58 -26,-42" fill={spec.color} fillOpacity="0.16" stroke={spec.secondary} strokeWidth="2.4" />
            </>
          )}
          {spec.shape === 'spider' && (
            <>
              <ellipse cx="0" cy="8" rx="22" ry="34" fill={spec.color} fillOpacity="0.34" stroke={spec.secondary} strokeWidth="2" />
              <circle cx="0" cy="-34" r="13" fill={spec.color} fillOpacity="0.42" />
              <circle r="96" fill="none" stroke={spec.color} strokeWidth="2" strokeDasharray="10 10" strokeOpacity="0.6" />
            </>
          )}
          {spec.shape === 'ruby' && (
            <polygon points="-58,-76 58,-76 82,-46 82,46 58,76 -58,76 -82,46 -82,-46" fill={spec.color} fillOpacity="0.22" stroke="#ffe4e6" strokeWidth="2.4" />
          )}
          {spec.shape === 'hex' && (
            <polygon points="0,-96 84,-48 84,48 0,96 -84,48 -84,-48" fill={spec.color} fillOpacity="0.16" stroke={spec.secondary} strokeWidth="2.4" />
          )}
          {!['arc-reactor', 'doom-runes', 'comic-burst', 'spider', 'ruby', 'hex'].includes(spec.shape) && (
            <>
              <circle r="84" fill={spec.color} fillOpacity="0.14" stroke={spec.secondary} strokeWidth="2.2" strokeOpacity="0.72" />
              <circle r="122" fill="none" stroke={spec.color} strokeWidth="1.6" strokeDasharray="14 10" strokeOpacity="0.58" />
            </>
          )}
        </g>
      </svg>
    </div>
  );
});
