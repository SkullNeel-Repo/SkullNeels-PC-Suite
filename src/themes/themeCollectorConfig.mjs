export const DEFAULT_THEME_MOTION_MODE = 'animated';
export const VALID_THEME_MOTION_MODES = ['animated', 'static'];

export function normalizeThemeMotionMode(mode, fallback = DEFAULT_THEME_MOTION_MODE) {
  if (typeof mode === 'string') {
    const clean = mode.trim().toLowerCase();
    if (VALID_THEME_MOTION_MODES.includes(clean)) return clean;
  }
  return VALID_THEME_MOTION_MODES.includes(fallback) ? fallback : DEFAULT_THEME_MOTION_MODE;
}

/**
 * Guarantees zero background GPU load during fullscreen games (visualSleep)
 * or OS prefers-reduced-motion by auto-freezing Animated (A1) to Static (S1).
 */
export function resolveEffectiveThemeMotion(preferredMode, options = {}) {
  const normalized = normalizeThemeMotionMode(preferredMode, DEFAULT_THEME_MOTION_MODE);
  if (options.visualSleep || options.prefersReducedMotion) {
    return 'static';
  }
  return normalized;
}

const ART_IRONMAN = 'preview_theme_ironman_static_1797245632098.jpg';
const ART_DOOM = 'preview_theme_doom_static_1797245635993.jpg';
const ART_SPIDERVERSE = 'preview_theme_spiderverse_animated_1797245633410.jpg';
const ART_GOLDBRONZE = 'preview_theme_goldbronze_static_1797245635412.jpg';
const ART_MATRIX = 'preview_theme_matrix_animated_1797245636414.jpg';

/**
 * Complete 18-Theme Collector Configuration (S1 Static + A1 Animated + Unique Bespoke Gauge Geometry).
 * Pure ESM without static image imports so Node unit tests import it directly.
 */
export const THEME_COLLECTOR_CONFIG = {
  'forged-carbon': {
    artFile: ART_GOLDBRONZE,
    artFilter: 'grayscale(0.75) contrast(1.25) brightness(0.45) sepia(0.28) hue-rotate(-14deg)',
    artOpacityStatic: 0.24,
    artOpacityAnimated: 0.30,
    scrimGradient: 'radial-gradient(circle at 80% 24%, rgba(255,85,0,0.12) 0%, rgba(7,9,14,0.82) 56%, rgba(5,7,11,0.94) 100%)',
    gaugeVariant: 'forged-chrono',
    gaugeLabel: 'Forged Carbon Caliper',
    gaugeAccent: '#ff661a',
    gaugeSecondary: '#fb923c',
    kineticFxType: 'forge-sparks',
    staticGlowLabel: 'Ember Brake Caliper & Forged Core',
    kineticLabel: 'Rising Forge Sparks & Tachometer Sweep',
    isLight: false
  },
  'white-ruby': {
    artFile: null,
    artFilter: 'none',
    artOpacityStatic: 0,
    artOpacityAnimated: 0,
    scrimGradient: 'radial-gradient(circle at 82% 20%, rgba(225,29,72,0.08) 0%, rgba(248,250,252,0.52) 55%, rgba(241,245,249,0.82) 100%)',
    gaugeVariant: 'ruby-facet',
    gaugeLabel: 'Emerald-Cut Ruby Bezel',
    gaugeAccent: '#e11d48',
    gaugeSecondary: '#fb7185',
    kineticFxType: 'gem-refraction',
    staticGlowLabel: 'Pigeon-Blood Ruby Prismatic Core',
    kineticLabel: 'Rotating Diamond Caustics & Ruby Glint',
    isLight: true
  },
  'gold-bronze': {
    artFile: ART_GOLDBRONZE,
    artFilter: 'contrast(1.08) saturate(1.08) brightness(0.68)',
    artOpacityStatic: 0.34,
    artOpacityAnimated: 0.40,
    scrimGradient: 'radial-gradient(circle at 78% 34%, rgba(217,147,82,0.16) 0%, rgba(16,11,8,0.78) 54%, rgba(11,7,5,0.92) 100%)',
    gaugeVariant: 'swiss-tourbillon',
    gaugeLabel: 'Swiss Tourbillon Skeleton',
    gaugeAccent: '#d99352',
    gaugeSecondary: '#fae0c3',
    kineticFxType: 'tourbillon-gears',
    staticGlowLabel: 'Rose-Gold Tourbillon Ruby Pivot',
    kineticLabel: 'Meshing Escapement Gears & Balance Wheel',
    isLight: false
  },
  'gold-sovereign': {
    artFile: ART_GOLDBRONZE,
    artFilter: 'hue-rotate(14deg) saturate(1.28) contrast(1.12) brightness(0.64)',
    artOpacityStatic: 0.32,
    artOpacityAnimated: 0.38,
    scrimGradient: 'radial-gradient(circle at 76% 24%, rgba(250,204,21,0.16) 0%, rgba(15,12,6,0.80) 56%, rgba(9,7,4,0.94) 100%)',
    gaugeVariant: 'art-deco-crown',
    gaugeLabel: '24K Sovereign Sunburst',
    gaugeAccent: '#facc15',
    gaugeSecondary: '#fef08a',
    kineticFxType: 'deco-rays',
    staticGlowLabel: '24K Sovereign Crown & Deco Filigree',
    kineticLabel: 'Rotating Art-Deco Sunburst & Gold Leaf Drift',
    isLight: false
  },
  'glass-clear-milk': {
    artFile: null,
    artFilter: 'none',
    artOpacityStatic: 0,
    artOpacityAnimated: 0,
    scrimGradient: 'radial-gradient(circle at 80% 18%, rgba(56,189,248,0.12) 0%, rgba(241,245,249,0.52) 52%, rgba(226,232,240,0.82) 100%)',
    gaugeVariant: 'ice-prism',
    gaugeLabel: 'Alpine Crystal Prism',
    gaugeAccent: '#0284c7',
    gaugeSecondary: '#38bdf8',
    kineticFxType: 'prism-caustics',
    staticGlowLabel: 'Prismatic Glacial Crystal Core',
    kineticLabel: 'Drifting Spectral Caustics & Frost Shimmer',
    isLight: true
  },
  'glass-smoked-satin': {
    artFile: null,
    artFilter: 'none',
    artOpacityStatic: 0,
    artOpacityAnimated: 0,
    scrimGradient: 'radial-gradient(circle at 78% 28%, rgba(148,163,184,0.14) 0%, rgba(15,23,42,0.78) 54%, rgba(9,13,22,0.92) 100%)',
    gaugeVariant: 'fluted-crystal',
    gaugeLabel: 'Fluted Smoked Satin Dial',
    gaugeAccent: '#cbd5e1',
    gaugeSecondary: '#64748b',
    kineticFxType: 'satin-reed',
    staticGlowLabel: 'Smoked Satin Diffused Rim Light',
    kineticLabel: 'Gliding Fluted Glass Light Columns',
    isLight: false
  },
  'glass-mica-milk': {
    artFile: null,
    artFilter: 'none',
    artOpacityStatic: 0,
    artOpacityAnimated: 0,
    scrimGradient: 'radial-gradient(circle at 80% 22%, rgba(37,99,235,0.10) 0%, rgba(241,245,249,0.54) 55%, rgba(226,232,240,0.84) 100%)',
    gaugeVariant: 'mica-hex',
    gaugeLabel: 'Pearlescent Mica Hex',
    gaugeAccent: '#2563eb',
    gaugeSecondary: '#60a5fa',
    kineticFxType: 'mica-iridescence',
    staticGlowLabel: 'Cobalt Mica Pearlescent Prism',
    kineticLabel: 'Floating Mica Plates & Iridescent Sheen',
    isLight: true
  },
  'doomsday-latveria': {
    artFile: ART_DOOM,
    artFilter: 'contrast(1.12) saturate(1.16) brightness(0.68)',
    artOpacityStatic: 0.36,
    artOpacityAnimated: 0.42,
    scrimGradient: 'radial-gradient(circle at 78% 26%, rgba(16,185,129,0.18) 0%, rgba(6,13,10,0.78) 56%, rgba(4,9,7,0.93) 100%)',
    gaugeVariant: 'latverian-rune',
    gaugeLabel: 'Latverian Arcane Seal',
    gaugeAccent: '#10b981',
    gaugeSecondary: '#6ee7b7',
    kineticFxType: 'arcane-mandala',
    staticGlowLabel: 'Doom Emerald Eyes & Forged Iron Runes',
    kineticLabel: 'Rotating Arcane Mandala & Eldritch Sparks',
    isLight: false
  },
  'doomsday-volcanic': {
    artFile: ART_DOOM,
    artFilter: 'hue-rotate(-135deg) saturate(1.65) contrast(1.22) brightness(0.62)',
    artOpacityStatic: 0.34,
    artOpacityAnimated: 0.40,
    scrimGradient: 'radial-gradient(circle at 78% 36%, rgba(239,68,68,0.20) 0%, rgba(16,7,6,0.78) 54%, rgba(10,4,4,0.94) 100%)',
    gaugeVariant: 'volcanic-fissure',
    gaugeLabel: 'Magma Caldera Ring',
    gaugeAccent: '#f97316',
    gaugeSecondary: '#ef4444',
    kineticFxType: 'volcanic-eruption',
    staticGlowLabel: 'Molten Caldera Core & Basalt Cracks',
    kineticLabel: 'Rising Magma Embers & Thermal Pulse Waves',
    isLight: false
  },
  'doomsday-bunker': {
    artFile: ART_DOOM,
    artFilter: 'hue-rotate(-68deg) saturate(0.85) contrast(1.18) brightness(0.56)',
    artOpacityStatic: 0.28,
    artOpacityAnimated: 0.34,
    scrimGradient: 'radial-gradient(circle at 78% 30%, rgba(245,158,11,0.14) 0%, rgba(12,13,16,0.82) 55%, rgba(8,9,11,0.94) 100%)',
    gaugeVariant: 'bunker-vault',
    gaugeLabel: 'Tungsten Blast Vault',
    gaugeAccent: '#f59e0b',
    gaugeSecondary: '#fbbf24',
    kineticFxType: 'vault-radar',
    staticGlowLabel: 'Tungsten Vault Lock & Hazard Beacon',
    kineticLabel: 'Rotating Sonar Sweep & Blast-Door Telemetry',
    isLight: false
  },
  'matrix': {
    artFile: ART_MATRIX,
    artFilter: 'contrast(1.12) saturate(1.18) brightness(0.66)',
    artOpacityStatic: 0.34,
    artOpacityAnimated: 0.42,
    scrimGradient: 'radial-gradient(circle at 76% 24%, rgba(34,197,94,0.16) 0%, rgba(3,12,6,0.78) 54%, rgba(2,8,4,0.94) 100%)',
    gaugeVariant: 'matrix-crt',
    gaugeLabel: 'CRT Phosphor Oscilloscope',
    gaugeAccent: '#22c55e',
    gaugeSecondary: '#86efac',
    kineticFxType: 'matrix-rain',
    staticGlowLabel: 'Phosphor Matrix Node & Terminal Core',
    kineticLabel: 'Multi-Depth Katakana Rain & CRT Scan Beam',
    isLight: false
  },
  'cyberpunk': {
    artFile: ART_MATRIX,
    artFilter: 'hue-rotate(172deg) saturate(1.65) contrast(1.18) brightness(0.66)',
    artOpacityStatic: 0.34,
    artOpacityAnimated: 0.42,
    scrimGradient: 'radial-gradient(circle at 78% 24%, rgba(236,72,153,0.18) 0%, rgba(12,6,22,0.78) 54%, rgba(7,4,15,0.94) 100%)',
    gaugeVariant: 'cyberdeck-hex',
    gaugeLabel: 'Night-City Cyberdeck Hex',
    gaugeAccent: '#ec4899',
    gaugeSecondary: '#22d3ee',
    kineticFxType: 'cyber-traffic',
    staticGlowLabel: 'Neon Kiroshi Optic & Dual-Tone Skyline',
    kineticLabel: 'Aerial Spinner Traffic & Glitch Holo-Shards',
    isLight: false
  },
  'spiderman-classic': {
    artFile: ART_SPIDERVERSE,
    artFilter: 'saturate(1.08) contrast(1.08) brightness(0.62)',
    artOpacityStatic: 0.30,
    artOpacityAnimated: 0.36,
    scrimGradient: 'radial-gradient(circle at 78% 24%, rgba(239,68,68,0.18) 0%, rgba(10,12,24,0.80) 56%, rgba(6,8,16,0.94) 100%)',
    gaugeVariant: 'spider-web',
    gaugeLabel: 'Web-Shooter Radial Gauge',
    gaugeAccent: '#ef4444',
    gaugeSecondary: '#3b82f6',
    kineticFxType: 'spider-sense',
    staticGlowLabel: 'Classic Spider-Emblem & Mask Lenses',
    kineticLabel: 'Spider-Sense Tingle Waves & Shooting Web Lines',
    isLight: false
  },
  'spiderman-symbiote': {
    artFile: ART_SPIDERVERSE,
    artFilter: 'grayscale(0.95) contrast(1.45) brightness(0.42)',
    artOpacityStatic: 0.28,
    artOpacityAnimated: 0.34,
    scrimGradient: 'radial-gradient(circle at 78% 26%, rgba(226,232,240,0.12) 0%, rgba(6,7,11,0.84) 54%, rgba(3,4,7,0.96) 100%)',
    gaugeVariant: 'symbiote-tendril',
    gaugeLabel: 'Symbiote Liquid Obsidian',
    gaugeAccent: '#f8fafc',
    gaugeSecondary: '#94a3b8',
    kineticFxType: 'symbiote-tendrils',
    staticGlowLabel: 'Venom White Spider & Jagged Eyes',
    kineticLabel: 'Writhing Symbiote Tendrils & Liquid Sheen',
    isLight: false
  },
  'spiderman-spiderverse': {
    artFile: ART_SPIDERVERSE,
    artFilter: 'contrast(1.12) saturate(1.22) brightness(0.68)',
    artOpacityStatic: 0.36,
    artOpacityAnimated: 0.44,
    scrimGradient: 'radial-gradient(circle at 78% 24%, rgba(244,63,94,0.18) 0%, rgba(11,6,20,0.76) 54%, rgba(6,4,13,0.93) 100%)',
    gaugeVariant: 'spiderverse-halftone',
    gaugeLabel: 'Ben-Day Collider Dial',
    gaugeAccent: '#f43f5e',
    gaugeSecondary: '#22d3ee',
    kineticFxType: 'dimensional-collider',
    staticGlowLabel: 'Spider-Verse Comic Burst & Spray Emblem',
    kineticLabel: 'Dimensional Collider Vortex & 12fps RGB Glitch',
    isLight: false
  },
  'ironman-mark85': {
    artFile: ART_IRONMAN,
    artFilter: 'contrast(1.12) saturate(1.16) brightness(0.70)',
    artOpacityStatic: 0.36,
    artOpacityAnimated: 0.44,
    scrimGradient: 'radial-gradient(circle at 78% 26%, rgba(56,189,248,0.18) 0%, rgba(18,7,9,0.76) 54%, rgba(10,4,6,0.93) 100%)',
    gaugeVariant: 'arc-reactor',
    gaugeLabel: 'Mark 85 Arc Reactor',
    gaugeAccent: '#38bdf8',
    gaugeSecondary: '#fbbf24',
    kineticFxType: 'arc-nanotech',
    staticGlowLabel: 'Stark Crimson Titanium & Triangular Arc Reactor',
    kineticLabel: 'Counter-Rotating Arc Turbines & Nanotech Hex Assembly',
    isLight: false
  },
  'ironman-jarvis': {
    artFile: ART_IRONMAN,
    artFilter: 'hue-rotate(185deg) saturate(1.42) contrast(1.14) brightness(0.64)',
    artOpacityStatic: 0.32,
    artOpacityAnimated: 0.40,
    scrimGradient: 'radial-gradient(circle at 78% 26%, rgba(34,211,238,0.18) 0%, rgba(5,14,24,0.78) 54%, rgba(3,9,16,0.94) 100%)',
    gaugeVariant: 'jarvis-reticle',
    gaugeLabel: 'J.A.R.V.I.S. Flight Reticle',
    gaugeAccent: '#22d3ee',
    gaugeSecondary: '#38bdf8',
    kineticFxType: 'jarvis-hud',
    staticGlowLabel: 'J.A.R.V.I.S. Neural Core & Visor Rings',
    kineticLabel: 'Dual-Axis Target Reticle & Telemetry Sweep',
    isLight: false
  },
  'ironman-stark': {
    artFile: ART_IRONMAN,
    artFilter: 'hue-rotate(198deg) saturate(0.75) contrast(1.15) brightness(0.58)',
    artOpacityStatic: 0.28,
    artOpacityAnimated: 0.36,
    scrimGradient: 'radial-gradient(circle at 78% 28%, rgba(59,130,246,0.16) 0%, rgba(7,14,26,0.80) 56%, rgba(4,9,18,0.94) 100%)',
    gaugeVariant: 'stark-cad',
    gaugeLabel: 'Malibu CAD Blueprint',
    gaugeAccent: '#60a5fa',
    gaugeSecondary: '#93c5fd',
    kineticFxType: 'stark-blueprint',
    staticGlowLabel: 'Stark Blueprint Hologram & CAD Vector Core',
    kineticLabel: 'Rotating Blueprint Gyroscope & Laser Scan',
    isLight: false
  }
};

export function getThemeCollectorConfig(themeId) {
  return THEME_COLLECTOR_CONFIG[themeId] || THEME_COLLECTOR_CONFIG['forged-carbon'];
}
