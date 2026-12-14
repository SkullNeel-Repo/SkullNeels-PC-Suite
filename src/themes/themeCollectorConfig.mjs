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

// Native pre-rendered bespoke collector art plates (zero CSS hue-rotate filter cost)
const ART_FORGED_CARBON = 'theme_art_forged_carbon_1797248475488.jpg';
const ART_WHITE_RUBY = 'theme_art_white_ruby_1797251724839.jpg';
const ART_GOLDBRONZE = 'preview_theme_goldbronze_static_1797245635412.jpg';
const ART_GOLD_SOVEREIGN = 'theme_art_gold_sovereign_1797248478470.jpg';
const ART_GLASS_FROSTED = 'theme_art_glass_frosted_prism_1797251725967.jpg';
const ART_GLASS_SMOKED = 'theme_art_glass_smoked_satin_1797251726265.jpg';
const ART_DOOM = 'preview_theme_doom_static_1797245635993.jpg';
const ART_DOOM_VOLCANIC = 'theme_art_doomsday_volcanic_1797248476951.jpg';
const ART_DOOM_BUNKER = 'theme_art_doomsday_bunker_1797251723742.jpg';
const ART_MATRIX = 'preview_theme_matrix_animated_1797245636414.jpg';
const ART_CYBERPUNK = 'theme_art_cyberpunk_1797248474540.jpg';
const ART_SPIDER_CLASSIC = 'theme_art_spiderman_classic_1797248476575.jpg';
const ART_SPIDER_SYMBIOTE = 'theme_art_spiderman_symbiote_1797248477696.jpg';
const ART_SPIDERVERSE = 'preview_theme_spiderverse_animated_1797245633410.jpg';
const ART_IRONMAN = 'preview_theme_ironman_static_1797245632098.jpg';
const ART_IRONMAN_JARVIS = 'theme_art_ironman_jarvis_1797251722172.jpg';
const ART_IRONMAN_STARK = 'theme_art_ironman_stark_1797251723922.jpg';

/**
 * Complete 18-Theme Collector Configuration (S1 Static + A1 Animated + Unique Bespoke Gauge Geometry).
 * Pure ESM without static image imports so Node unit tests import it directly.
 * Every theme uses a native pre-rendered collector art plate with artFilter: 'none' for 0% filter recomposite overhead.
 */
export const THEME_COLLECTOR_CONFIG = {
  'forged-carbon': {
    artFile: ART_FORGED_CARBON,
    artFilter: 'none',
    artOpacityStatic: 0.48,
    artOpacityAnimated: 0.56,
    scrimGradient: 'radial-gradient(ellipse 68% 64% at 48% 52%, rgba(6,8,13,0.72) 0%, rgba(6,8,13,0.46) 62%, rgba(5,7,11,0.22) 100%)',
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
    artFile: ART_WHITE_RUBY,
    artFilter: 'none',
    artOpacityStatic: 0.44,
    artOpacityAnimated: 0.50,
    scrimGradient: 'radial-gradient(ellipse 70% 66% at 46% 52%, rgba(250,250,252,0.78) 0%, rgba(248,250,252,0.48) 64%, rgba(241,245,249,0.18) 100%)',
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
    artFilter: 'none',
    artOpacityStatic: 0.54,
    artOpacityAnimated: 0.60,
    scrimGradient: 'radial-gradient(ellipse 66% 62% at 46% 52%, rgba(14,10,7,0.70) 0%, rgba(14,10,7,0.42) 60%, rgba(10,7,5,0.18) 100%)',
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
    artFile: ART_GOLD_SOVEREIGN,
    artFilter: 'none',
    artOpacityStatic: 0.50,
    artOpacityAnimated: 0.56,
    scrimGradient: 'radial-gradient(ellipse 68% 64% at 48% 52%, rgba(13,10,5,0.72) 0%, rgba(13,10,5,0.44) 62%, rgba(9,7,4,0.20) 100%)',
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
    artFile: ART_GLASS_FROSTED,
    artFilter: 'none',
    artOpacityStatic: 0.42,
    artOpacityAnimated: 0.48,
    scrimGradient: 'radial-gradient(ellipse 70% 66% at 46% 52%, rgba(244,248,252,0.80) 0%, rgba(238,245,252,0.52) 64%, rgba(226,236,248,0.22) 100%)',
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
    artFile: ART_GLASS_SMOKED,
    artFilter: 'none',
    artOpacityStatic: 0.50,
    artOpacityAnimated: 0.58,
    scrimGradient: 'radial-gradient(ellipse 66% 62% at 48% 52%, rgba(11,16,28,0.72) 0%, rgba(11,16,28,0.44) 62%, rgba(8,12,20,0.20) 100%)',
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
    artFile: ART_GLASS_FROSTED,
    artFilter: 'none',
    artOpacityStatic: 0.46,
    artOpacityAnimated: 0.52,
    scrimGradient: 'radial-gradient(ellipse 70% 66% at 46% 52%, rgba(238,243,252,0.78) 0%, rgba(230,238,250,0.50) 64%, rgba(219,230,248,0.20) 100%)',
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
    artFilter: 'none',
    artOpacityStatic: 0.56,
    artOpacityAnimated: 0.62,
    scrimGradient: 'radial-gradient(ellipse 64% 60% at 48% 52%, rgba(5,12,9,0.72) 0%, rgba(5,12,9,0.40) 60%, rgba(4,9,7,0.16) 100%)',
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
    artFile: ART_DOOM_VOLCANIC,
    artFilter: 'none',
    artOpacityStatic: 0.52,
    artOpacityAnimated: 0.58,
    scrimGradient: 'radial-gradient(ellipse 66% 62% at 48% 52%, rgba(14,6,5,0.72) 0%, rgba(14,6,5,0.44) 60%, rgba(10,4,4,0.18) 100%)',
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
    artFile: ART_DOOM_BUNKER,
    artFilter: 'none',
    artOpacityStatic: 0.54,
    artOpacityAnimated: 0.60,
    scrimGradient: 'radial-gradient(ellipse 64% 60% at 46% 52%, rgba(10,11,15,0.70) 0%, rgba(10,11,15,0.40) 60%, rgba(8,9,11,0.16) 100%)',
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
    artFilter: 'none',
    artOpacityStatic: 0.52,
    artOpacityAnimated: 0.60,
    scrimGradient: 'radial-gradient(ellipse 66% 62% at 48% 52%, rgba(3,11,6,0.72) 0%, rgba(3,11,6,0.44) 60%, rgba(2,8,4,0.18) 100%)',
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
    artFile: ART_CYBERPUNK,
    artFilter: 'none',
    artOpacityStatic: 0.52,
    artOpacityAnimated: 0.58,
    scrimGradient: 'radial-gradient(ellipse 66% 62% at 48% 52%, rgba(11,5,20,0.72) 0%, rgba(11,5,20,0.44) 60%, rgba(7,4,15,0.18) 100%)',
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
    artFile: ART_SPIDER_CLASSIC,
    artFilter: 'none',
    artOpacityStatic: 0.50,
    artOpacityAnimated: 0.56,
    scrimGradient: 'radial-gradient(ellipse 66% 62% at 48% 52%, rgba(9,11,22,0.72) 0%, rgba(9,11,22,0.44) 60%, rgba(6,8,16,0.18) 100%)',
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
    artFile: ART_SPIDER_SYMBIOTE,
    artFilter: 'none',
    artOpacityStatic: 0.52,
    artOpacityAnimated: 0.58,
    scrimGradient: 'radial-gradient(ellipse 66% 62% at 48% 52%, rgba(5,6,10,0.74) 0%, rgba(5,6,10,0.44) 60%, rgba(3,4,7,0.18) 100%)',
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
    artFilter: 'none',
    artOpacityStatic: 0.56,
    artOpacityAnimated: 0.62,
    scrimGradient: 'radial-gradient(ellipse 64% 60% at 48% 52%, rgba(10,5,18,0.72) 0%, rgba(10,5,18,0.40) 60%, rgba(6,4,13,0.16) 100%)',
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
    artFilter: 'none',
    artOpacityStatic: 0.58,
    artOpacityAnimated: 0.64,
    scrimGradient: 'radial-gradient(ellipse 64% 60% at 46% 52%, rgba(16,6,8,0.70) 0%, rgba(16,6,8,0.38) 60%, rgba(10,4,6,0.14) 100%)',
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
    artFile: ART_IRONMAN_JARVIS,
    artFilter: 'none',
    artOpacityStatic: 0.56,
    artOpacityAnimated: 0.62,
    scrimGradient: 'radial-gradient(ellipse 64% 60% at 46% 52%, rgba(5,12,22,0.70) 0%, rgba(5,12,22,0.38) 60%, rgba(3,9,16,0.14) 100%)',
    gaugeVariant: 'jarvis-reticle',
    gaugeLabel: 'J.A.R.V.I.S. Flight Reticle',
    gaugeAccent: '#22d3ee',
    gaugeSecondary: '#fbbf24',
    kineticFxType: 'jarvis-hud',
    staticGlowLabel: 'J.A.R.V.I.S. Neural Core & Visor Rings',
    kineticLabel: 'Dual-Axis Target Reticle & Telemetry Sweep',
    isLight: false
  },
  'ironman-stark': {
    artFile: ART_IRONMAN_STARK,
    artFilter: 'none',
    artOpacityStatic: 0.54,
    artOpacityAnimated: 0.60,
    scrimGradient: 'radial-gradient(ellipse 64% 60% at 46% 52%, rgba(6,13,24,0.70) 0%, rgba(6,13,24,0.40) 60%, rgba(4,9,18,0.16) 100%)',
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
