import React from 'react';

/**
 * Pure Atmospheric & Character-Authentic Kinetic FX Layer (Animated Option A1).
 *
 * Design Rule: NEVER draw crude wireframe polygons, double circles, or clunky flat
 * shapes on top of the bespoke collector artwork plate. Every effect here is a refined,
 * theme-authentic atmospheric/energy layer (volumetric plasma blooms, drifting embers,
 * margin Matrix rain, Night-City spinner streaks, Spider-Sense waves, 12fps Spider-Verse
 * chromatic flashes, optical telemetry scans, prismatic caustic glints) that brings each
 * collector plate to life while staying 100% GPU-composited (transform + opacity only)
 * and auto-freezing at 0% GPU during games (visualSleep).
 */

function renderAtmosphericKineticFX(themeId) {
  switch (themeId) {
    case 'ironman-mark85':
      return (
        <>
          {/* Arc Reactor volumetric plasma heart-pulse anchored to top-right Stark plate core */}
          <div
            className="a1-breathe-strong absolute -top-12 -right-12 w-[420px] h-[420px] rounded-full"
            style={{
              background: 'radial-gradient(circle, rgba(125,211,252,0.52) 0%, rgba(56,189,248,0.24) 32%, rgba(251,191,36,0.10) 56%, transparent 74%)'
            }}
          />
          {/* Repulsor diagnostic scan line gliding cleanly across the Stark HUD */}
          <div
            className="a1-scan-y absolute inset-x-0 top-0 h-[2px]"
            style={{
              background: 'linear-gradient(90deg, transparent 8%, rgba(56,189,248,0.58) 45%, rgba(251,191,36,0.68) 55%, transparent 92%)',
              boxShadow: '0 0 18px rgba(56,189,248,0.55)'
            }}
          />
          {/* Rising golden-crimson Mark 85 nanotech micro-sparks */}
          <svg viewBox="0 0 1440 900" preserveAspectRatio="xMidYMid slice" className="absolute inset-0 w-full h-full">
            <g className="a1-rise-embers" opacity="0.72">
              <circle cx="1160" cy="760" r="2.6" fill="#7dd3fc" />
              <circle cx="1280" cy="690" r="3.0" fill="#fbbf24" />
              <circle cx="1350" cy="810" r="2.2" fill="#38bdf8" />
              <circle cx="1090" cy="840" r="2.4" fill="#f87171" />
              <circle cx="1220" cy="610" r="2.0" fill="#bae6fd" />
              <circle cx="140" cy="790" r="2.4" fill="#fbbf24" />
              <circle cx="240" cy="850" r="2.0" fill="#38bdf8" />
            </g>
          </svg>
        </>
      );

    case 'ironman-jarvis':
      return (
        <>
          {/* Synchronized J.A.R.V.I.S. holographic core optical bloom — aligns smoothly with painted orbital core */}
          <div
            className="a1-breathe-strong absolute -top-10 -right-8 w-[440px] h-[440px] rounded-full"
            style={{
              background: 'radial-gradient(circle, rgba(34,211,238,0.44) 0%, rgba(251,191,36,0.16) 38%, transparent 72%)'
            }}
          />
          {/* Precision horizontal HUD optical scan beam */}
          <div
            className="a1-scan-y absolute inset-x-0 top-0 h-[2px]"
            style={{
              background: 'linear-gradient(90deg, transparent 5%, rgba(34,211,238,0.62) 50%, rgba(251,191,36,0.48) 76%, transparent 96%)',
              boxShadow: '0 0 16px rgba(34,211,238,0.5)'
            }}
          />
          {/* Subtle holographic data dust motes drifting upward */}
          <svg viewBox="0 0 1440 900" preserveAspectRatio="xMidYMid slice" className="absolute inset-0 w-full h-full">
            <g className="a1-rise-embers-slow" opacity="0.62">
              <circle cx="1180" cy="820" r="2.2" fill="#22d3ee" />
              <circle cx="1295" cy="740" r="2.5" fill="#fbbf24" />
              <circle cx="1370" cy="660" r="1.9" fill="#a5f3fc" />
              <circle cx="1120" cy="690" r="2.0" fill="#38bdf8" />
              <circle cx="180" cy="780" r="2.0" fill="#22d3ee" />
            </g>
          </svg>
        </>
      );

    case 'ironman-stark':
      return (
        <>
          {/* Malibu Blueprint holographic drafting light bloom */}
          <div
            className="a1-breathe-strong absolute -top-10 -right-10 w-[400px] h-[400px] rounded-full"
            style={{
              background: 'radial-gradient(circle, rgba(96,165,250,0.44) 0%, rgba(147,197,253,0.16) 44%, transparent 72%)'
            }}
          />
          {/* Blueprint CAD laser plotting sweep */}
          <div
            className="a1-scan-y absolute inset-x-0 top-0 h-[2px]"
            style={{
              background: 'linear-gradient(90deg, transparent 10%, rgba(147,197,253,0.62) 52%, transparent 92%)',
              boxShadow: '0 0 14px rgba(96,165,250,0.52)'
            }}
          />
          <div
            className="a1-sweep-x absolute inset-y-0 left-0 w-44"
            style={{
              background: 'linear-gradient(90deg, transparent, rgba(96,165,250,0.14), transparent)'
            }}
          />
        </>
      );

    case 'doomsday-latveria':
      return (
        <>
          {/* Latverian forged iron perimeter emerald rune energy pulse */}
          <div
            className="a1-breathe-strong absolute inset-0"
            style={{
              background: 'radial-gradient(circle at 86% 28%, rgba(16,185,129,0.42) 0%, transparent 44%), radial-gradient(circle at 12% 74%, rgba(52,211,153,0.22) 0%, transparent 38%), inset 0 0 0 1px rgba(16,185,129,0.18)'
            }}
          />
          {/* Rising eldritch emerald Latverian arcane sparks */}
          <svg viewBox="0 0 1440 900" preserveAspectRatio="xMidYMid slice" className="absolute inset-0 w-full h-full">
            <g className="a1-rise-embers" opacity="0.82">
              <circle cx="115" cy="840" r="2.8" fill="#34d399" />
              <circle cx="240" cy="790" r="2.2" fill="#6ee7b7" />
              <circle cx="1140" cy="830" r="3.0" fill="#10b981" />
              <circle cx="1265" cy="760" r="2.6" fill="#6ee7b7" />
              <circle cx="1360" cy="860" r="3.2" fill="#34d399" />
              <circle cx="1310" cy="640" r="2.0" fill="#a7f3d0" />
            </g>
            <g className="a1-rise-embers-slow" opacity="0.58">
              <circle cx="72" cy="880" r="2.4" fill="#10b981" />
              <circle cx="1210" cy="890" r="2.5" fill="#34d399" />
              <circle cx="1395" cy="770" r="2.2" fill="#6ee7b7" />
            </g>
          </svg>
        </>
      );

    case 'doomsday-volcanic':
      return (
        <>
          {/* Breathing volcanic caldera heat glow along lower basalt fissures */}
          <div
            className="a1-breathe-strong absolute inset-0"
            style={{
              background: 'radial-gradient(ellipse 64% 46% at 82% 86%, rgba(249,115,22,0.46) 0%, rgba(239,68,68,0.20) 44%, transparent 74%)'
            }}
          />
          {/* Multi-depth rising lava embers & volcanic sparks */}
          <svg viewBox="0 0 1440 900" preserveAspectRatio="xMidYMid slice" className="absolute inset-0 w-full h-full">
            <g className="a1-rise-embers" opacity="0.88">
              <circle cx="140" cy="860" r="3.0" fill="#fb923c" />
              <circle cx="320" cy="890" r="2.4" fill="#fde047" />
              <circle cx="980" cy="840" r="2.8" fill="#f97316" />
              <circle cx="1130" cy="810" r="3.6" fill="#fde047" />
              <circle cx="1235" cy="870" r="3.2" fill="#fb923c" />
              <circle cx="1340" cy="790" r="2.8" fill="#ef4444" />
              <circle cx="1395" cy="855" r="3.4" fill="#fde047" />
            </g>
            <g className="a1-rise-embers-slow" opacity="0.62">
              <circle cx="215" cy="900" r="2.2" fill="#ef4444" />
              <circle cx="1070" cy="890" r="2.6" fill="#fb923c" />
              <circle cx="1290" cy="830" r="2.4" fill="#ef4444" />
            </g>
          </svg>
        </>
      );

    case 'doomsday-bunker':
      return (
        <>
          {/* Amber subterranean vault hazard beacon pulse */}
          <div
            className="a1-breathe-strong absolute -top-8 -right-8 w-[380px] h-[380px] rounded-full"
            style={{
              background: 'radial-gradient(circle, rgba(245,158,11,0.40) 0%, rgba(251,191,36,0.14) 44%, transparent 72%)'
            }}
          />
          {/* Vault perimeter security sonar sweep */}
          <div
            className="a1-scan-y absolute inset-x-0 top-0 h-[2px]"
            style={{
              background: 'linear-gradient(90deg, transparent 10%, rgba(245,158,11,0.58) 50%, transparent 90%)',
              boxShadow: '0 0 14px rgba(245,158,11,0.45)'
            }}
          />
        </>
      );

    case 'matrix':
      return (
        <>
          {/* Phosphor CRT scan beam */}
          <div
            className="a1-scan-y absolute inset-x-0 top-0 h-[3px]"
            style={{
              background: 'linear-gradient(90deg, transparent 5%, rgba(74,222,128,0.52) 50%, transparent 95%)',
              boxShadow: '0 0 18px rgba(34,197,94,0.48)'
            }}
          />
          {/* Authentic cascading Katakana/hex code rain confined to outer dark side flanks so CRT centerpiece stays pure */}
          <svg viewBox="0 0 1440 900" preserveAspectRatio="xMidYMid slice" className="absolute inset-0 w-full h-full">
            <g className="a1-matrix-drop" opacity="0.62" fill="#4ade80" fontFamily="monospace" fontSize="14" fontWeight="700">
              <text x="36" y="-40">01ｱｶｻﾀﾅﾊ</text>
              <text x="96" y="-120">10ﾏﾔﾗﾜ01</text>
              <text x="1285" y="-60">01ﾊﾐﾋｰｳｼ</text>
              <text x="1345" y="-140">10ｱｲｳｴｵ1</text>
              <text x="1400" y="-20">9F7C2E10</text>
            </g>
            <g className="a1-matrix-drop" style={{ animationDelay: '-3.8s' }} opacity="0.42" fill="#86efac" fontFamily="monospace" fontSize="12">
              <text x="64" y="-90">11010110</text>
              <text x="1315" y="-100">ｻｼｽｾｿ7E4</text>
              <text x="1372" y="-55">0010F9A4</text>
            </g>
          </svg>
        </>
      );

    case 'cyberpunk':
      return (
        <>
          {/* Night-City dual-tone neon ambient flicker bloom */}
          <div
            className="a1-breathe-strong absolute inset-0"
            style={{
              background: 'radial-gradient(circle at 85% 24%, rgba(236,72,153,0.36) 0%, transparent 42%), radial-gradient(circle at 14% 78%, rgba(34,211,238,0.28) 0%, transparent 40%)'
            }}
          />
          {/* High-speed Night-City aerial spinner light trails */}
          <svg viewBox="0 0 1440 900" preserveAspectRatio="xMidYMid slice" className="absolute inset-0 w-full h-full">
            <g className="a1-traffic-lr" opacity="0.78">
              <rect x="-260" y="135" width="210" height="2.5" rx="1.2" fill="#22d3ee" />
              <rect x="-540" y="295" width="250" height="2.2" rx="1.1" fill="#ec4899" />
              <rect x="-140" y="760" width="180" height="2.2" rx="1.1" fill="#facc15" />
            </g>
            <g className="a1-traffic-rl" opacity="0.72">
              <rect x="1560" y="210" width="230" height="2.5" rx="1.2" fill="#ec4899" />
              <rect x="1790" y="640" width="190" height="2.2" rx="1.1" fill="#22d3ee" />
            </g>
          </svg>
        </>
      );

    case 'spiderman-classic':
      return (
        <>
          {/* Crimson-blue suit spotlight pulse */}
          <div
            className="a1-breathe-strong absolute -top-10 -right-10 w-[400px] h-[400px] rounded-full"
            style={{
              background: 'radial-gradient(circle, rgba(239,68,68,0.40) 0%, rgba(59,130,246,0.18) 46%, transparent 72%)'
            }}
          />
          {/* Iconic golden Spider-Sense electric tingle aura pulsing cleanly in upper-right corner */}
          <svg viewBox="0 0 1440 900" preserveAspectRatio="xMidYMid slice" className="absolute inset-0 w-full h-full">
            <g transform="translate(1310 165)" className="a1-spider-tingle" opacity="0.68">
              {[-60, -30, 0, 30, 60, 120, 150, 180].map((deg) => (
                <path
                  key={deg}
                  d="M0,-62 L9,-82 L-6,-100 L8,-122"
                  fill="none"
                  stroke="#facc15"
                  strokeWidth="2.4"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  transform={`rotate(${deg})`}
                />
              ))}
            </g>
          </svg>
        </>
      );

    case 'spiderman-symbiote':
      return (
        <>
          {/* Living monochrome symbiote liquid bio-pulse */}
          <div
            className="a1-breathe-strong absolute -top-12 -right-12 w-[420px] h-[420px] rounded-full"
            style={{
              background: 'radial-gradient(circle, rgba(248,250,252,0.26) 0%, rgba(148,163,184,0.10) 44%, transparent 72%)'
            }}
          />
          {/* Subtle liquid-sheen symbiote tendrils hugging outer frame edges */}
          <svg viewBox="0 0 1440 900" preserveAspectRatio="xMidYMid slice" className="absolute inset-0 w-full h-full">
            <g className="a1-tendril-sway" opacity="0.46" fill="none" stroke="#f8fafc">
              <path d="M1440,120 C1345,165 1300,118 1220,205" strokeWidth="2.6" strokeLinecap="round" />
              <path d="M1440,220 C1365,250 1320,210 1255,285" strokeWidth="1.6" strokeLinecap="round" opacity="0.7" />
              <path d="M0,785 C95,745 145,792 230,712" strokeWidth="2.4" strokeLinecap="round" opacity="0.6" />
            </g>
          </svg>
        </>
      );

    case 'spiderman-spiderverse':
      return (
        <>
          {/* Comic-book magenta/cyan burst perimeter glow */}
          <div
            className="a1-breathe-strong absolute inset-0"
            style={{
              background: 'radial-gradient(circle at 86% 22%, rgba(244,63,94,0.38) 0%, transparent 42%), radial-gradient(circle at 12% 80%, rgba(34,211,238,0.32) 0%, transparent 40%)'
            }}
          />
          {/* Authentic 12fps stepped Spider-Verse chromatic RGB glitch flashes at frame corners */}
          <svg viewBox="0 0 1440 900" preserveAspectRatio="xMidYMid slice" className="absolute inset-0 w-full h-full">
            <g className="a1-glitch-step" opacity="0.58">
              <rect x="1240" y="92" width="110" height="4" fill="#22d3ee" />
              <rect x="1248" y="96" width="110" height="4" fill="#f43f5e" />
              <rect x="92" y="795" width="96" height="4" fill="#22d3ee" />
              <rect x="100" y="799" width="96" height="4" fill="#f43f5e" />
              <rect x="1290" y="765" width="76" height="3.5" fill="#facc15" />
            </g>
          </svg>
        </>
      );

    case 'gold-bronze':
      return (
        <>
          {/* Warm brushed rose-gold Swiss Tourbillon escapement luster */}
          <div
            className="a1-breathe-strong absolute -top-12 -right-12 w-[420px] h-[420px] rounded-full"
            style={{
              background: 'radial-gradient(circle, rgba(250,224,195,0.34) 0%, rgba(217,147,82,0.22) 40%, transparent 72%)'
            }}
          />
          {/* Horology metallic sheen sweeping silently across the bezel */}
          <div
            className="a1-sweep-x absolute inset-y-0 left-0 w-56"
            style={{
              background: 'linear-gradient(90deg, transparent, rgba(250,224,195,0.12), transparent)'
            }}
          />
        </>
      );

    case 'gold-sovereign':
      return (
        <>
          {/* Imperial 24K Electrum golden crown radiance */}
          <div
            className="a1-breathe-strong absolute -top-12 -right-10 w-[420px] h-[420px] rounded-full"
            style={{
              background: 'radial-gradient(circle, rgba(254,240,138,0.36) 0%, rgba(250,204,21,0.18) 44%, transparent 74%)'
            }}
          />
          {/* Floating gilded 24K gold leaf dust motes */}
          <svg viewBox="0 0 1440 900" preserveAspectRatio="xMidYMid slice" className="absolute inset-0 w-full h-full">
            <g className="a1-rise-embers-slow" opacity="0.65">
              <circle cx="1180" cy="820" r="2.2" fill="#fef08a" />
              <circle cx="1290" cy="720" r="2.6" fill="#facc15" />
              <circle cx="1370" cy="840" r="2.0" fill="#fde047" />
              <circle cx="170" cy="810" r="2.2" fill="#facc15" />
            </g>
          </svg>
        </>
      );

    case 'white-ruby':
      return (
        <>
          {/* Pigeon-Blood Ruby prismatic hearth glow */}
          <div
            className="a1-breathe-strong absolute -top-10 -right-10 w-[380px] h-[380px] rounded-full"
            style={{
              background: 'radial-gradient(circle, rgba(225,29,72,0.34) 0%, rgba(251,113,133,0.16) 44%, transparent 72%)'
            }}
          />
          {/* Rotating crystal diamond caustic light sweep */}
          <div
            className="a1-sweep-x absolute inset-y-0 left-0 w-52"
            style={{
              background: 'linear-gradient(90deg, transparent, rgba(255,255,255,0.28), rgba(251,113,133,0.14), transparent)'
            }}
          />
        </>
      );

    case 'glass-clear-milk':
      return (
        <>
          {/* Refracted alpine glacial sunlight prism shimmer */}
          <div
            className="a1-breathe-strong absolute -top-10 -right-10 w-[380px] h-[380px] rounded-full"
            style={{
              background: 'radial-gradient(circle, rgba(56,189,248,0.30) 0%, rgba(186,230,253,0.18) 48%, transparent 74%)'
            }}
          />
          <div
            className="a1-sweep-x absolute inset-y-0 left-0 w-56"
            style={{
              background: 'linear-gradient(90deg, transparent, rgba(255,255,255,0.30), transparent)'
            }}
          />
        </>
      );

    case 'glass-smoked-satin':
      return (
        <>
          {/* Moonlit satin diffused halo */}
          <div
            className="a1-breathe-strong absolute -top-10 -right-10 w-[380px] h-[380px] rounded-full"
            style={{
              background: 'radial-gradient(circle, rgba(203,213,225,0.26) 0%, rgba(148,163,184,0.10) 48%, transparent 74%)'
            }}
          />
          {/* Silky fluted glass light reflection gliding across satin columns */}
          <div
            className="a1-sweep-x absolute inset-y-0 left-0 w-52"
            style={{
              background: 'linear-gradient(90deg, transparent, rgba(226,232,240,0.14), transparent)'
            }}
          />
        </>
      );

    case 'glass-mica-milk':
      return (
        <>
          {/* Iridescent cobalt mica refraction glow */}
          <div
            className="a1-breathe-strong absolute -top-10 -right-10 w-[380px] h-[380px] rounded-full"
            style={{
              background: 'radial-gradient(circle, rgba(59,130,246,0.28) 0%, rgba(147,197,253,0.16) 48%, transparent 74%)'
            }}
          />
          <div
            className="a1-sweep-x absolute inset-y-0 left-0 w-52"
            style={{
              background: 'linear-gradient(90deg, transparent, rgba(147,197,253,0.22), transparent)'
            }}
          />
        </>
      );

    case 'forged-carbon':
    default:
      return (
        <>
          {/* Molten supercar caliper ember heat-pulse */}
          <div
            className="a1-breathe-strong absolute -top-12 -right-12 w-[420px] h-[420px] rounded-full"
            style={{
              background: 'radial-gradient(circle, rgba(255,102,26,0.38) 0%, rgba(251,146,60,0.16) 44%, transparent 74%)'
            }}
          />
          {/* Rising forged titanium ember sparks */}
          <svg viewBox="0 0 1440 900" preserveAspectRatio="xMidYMid slice" className="absolute inset-0 w-full h-full">
            <g className="a1-rise-embers" opacity="0.78">
              <circle cx="150" cy="840" r="2.4" fill="#ff661a" />
              <circle cx="1140" cy="810" r="2.8" fill="#fb923c" />
              <circle cx="1265" cy="760" r="3.0" fill="#ff5500" />
              <circle cx="1365" cy="855" r="2.4" fill="#fdba74" />
              <circle cx="1210" cy="895" r="2.2" fill="#ff661a" />
            </g>
          </svg>
        </>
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
      {renderAtmosphericKineticFX(themeId)}
    </div>
  );
});

/**
 * Static Option S1 — Pure Iconic Emblem Breathing Glow ONLY.
 * Zero crude SVG polygons, zero spinning, zero sweeping, zero particles.
 * Renders ONLY a soft volumetric light bloom precisely over each collector plate's
 * painted signature emblem/resemblance pulsing on a calm GPU opacity loop (.s1-emblem-breathe).
 */
const STATIC_EMBLEM_BLOOMS = {
  'forged-carbon': { x: '86%', y: '24%', size: 420, primary: 'rgba(255,102,26,0.42)', secondary: 'rgba(251,146,60,0.14)' },
  'white-ruby': { x: '84%', y: '22%', size: 360, primary: 'rgba(225,29,72,0.34)', secondary: 'rgba(251,113,133,0.14)' },
  'gold-bronze': { x: '84%', y: '26%', size: 420, primary: 'rgba(217,147,82,0.40)', secondary: 'rgba(250,224,195,0.16)' },
  'gold-sovereign': { x: '84%', y: '24%', size: 420, primary: 'rgba(250,204,21,0.38)', secondary: 'rgba(254,240,138,0.14)' },
  'glass-clear-milk': { x: '84%', y: '22%', size: 360, primary: 'rgba(56,189,248,0.32)', secondary: 'rgba(186,230,253,0.14)' },
  'glass-smoked-satin': { x: '84%', y: '26%', size: 380, primary: 'rgba(203,213,225,0.30)', secondary: 'rgba(148,163,184,0.12)' },
  'glass-mica-milk': { x: '84%', y: '24%', size: 360, primary: 'rgba(59,130,246,0.30)', secondary: 'rgba(147,197,253,0.14)' },
  'doomsday-latveria': { x: '86%', y: '28%', size: 440, primary: 'rgba(16,185,129,0.46)', secondary: 'rgba(110,231,183,0.16)', edgeGlow: 'rgba(16,185,129,0.20)' },
  'doomsday-volcanic': { x: '82%', y: '78%', size: 480, primary: 'rgba(249,115,22,0.48)', secondary: 'rgba(239,68,68,0.18)' },
  'doomsday-bunker': { x: '84%', y: '28%', size: 400, primary: 'rgba(245,158,11,0.42)', secondary: 'rgba(253,230,138,0.14)' },
  'matrix': { x: '50%', y: '46%', size: 480, primary: 'rgba(34,197,94,0.34)', secondary: 'rgba(134,239,172,0.12)' },
  'cyberpunk': { x: '84%', y: '26%', size: 440, primary: 'rgba(236,72,153,0.42)', secondary: 'rgba(34,211,238,0.18)' },
  'spiderman-classic': { x: '84%', y: '24%', size: 420, primary: 'rgba(239,68,68,0.42)', secondary: 'rgba(59,130,246,0.16)' },
  'spiderman-symbiote': { x: '84%', y: '26%', size: 400, primary: 'rgba(248,250,252,0.28)', secondary: 'rgba(148,163,184,0.12)' },
  'spiderman-spiderverse': { x: '86%', y: '22%', size: 460, primary: 'rgba(244,63,94,0.44)', secondary: 'rgba(34,211,238,0.18)', edgeGlow: 'rgba(34,211,238,0.20)' },
  'ironman-mark85': { x: '86%', y: '22%', size: 460, primary: 'rgba(56,189,248,0.52)', secondary: 'rgba(251,191,36,0.18)' },
  'ironman-jarvis': { x: '82%', y: '28%', size: 440, primary: 'rgba(34,211,238,0.46)', secondary: 'rgba(251,191,36,0.16)' },
  'ironman-stark': { x: '82%', y: '28%', size: 420, primary: 'rgba(96,165,250,0.44)', secondary: 'rgba(191,219,254,0.16)' }
};

export const ThemeStaticEmblemGlow = React.memo(function ThemeStaticEmblemGlow({ themeId = 'forged-carbon' }) {
  const bloom = STATIC_EMBLEM_BLOOMS[themeId] || STATIC_EMBLEM_BLOOMS['forged-carbon'];

  return (
    <div
      data-static-emblem-glow={themeId}
      aria-hidden="true"
      className="theme-static-emblem-glow absolute inset-0 pointer-events-none overflow-hidden"
    >
      <div
        className="s1-emblem-breathe absolute inset-0"
        style={{
          background: bloom.edgeGlow
            ? `radial-gradient(${bloom.size}px ${bloom.size}px at ${bloom.x} ${bloom.y}, ${bloom.primary} 0%, ${bloom.secondary} 42%, transparent 74%), radial-gradient(360px 360px at 10% 82%, ${bloom.edgeGlow} 0%, transparent 68%)`
            : `radial-gradient(${bloom.size}px ${bloom.size}px at ${bloom.x} ${bloom.y}, ${bloom.primary} 0%, ${bloom.secondary} 44%, transparent 74%)`
        }}
      />
    </div>
  );
});
