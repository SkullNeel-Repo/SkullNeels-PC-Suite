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

// Native pre-rendered bespoke collector art plates (AVIF — zero CSS hue-rotate filter cost)
const ART_FORGED_CARBON = 'theme_art_forged_carbon_1797248475488.avif';
const ART_WHITE_RUBY = 'theme_art_white_ruby_1797251724839.avif';
const ART_GOLDBRONZE = 'preview_theme_goldbronze_static_1797245635412.avif';
const ART_GOLD_SOVEREIGN = 'theme_art_gold_sovereign_1797248478470.avif';
const ART_GLASS_FROSTED = 'theme_art_glass_frosted_prism_1797251725967.avif';
const ART_GLASS_SMOKED = 'theme_art_glass_smoked_satin_1797251726265.avif';
const ART_GLASS_MICA_MILK = 'glass_mica_milk_plate_1798150531449.avif';
const ART_DOOM = 'preview_theme_doom_static_1797245635993.avif';
const ART_DOOM_VOLCANIC = 'theme_art_doomsday_volcanic_1797248476951.avif';
const ART_DOOM_BUNKER = 'theme_art_doomsday_bunker_1797251723742.avif';
const ART_MATRIX = 'preview_theme_matrix_animated_1797245636414.avif';
const ART_CYBERPUNK = 'theme_art_cyberpunk_1797248474540.avif';
const ART_SPIDER_CLASSIC = 'theme_art_spiderman_classic_1797248476575.avif';
const ART_SPIDER_SYMBIOTE = 'theme_art_spiderman_symbiote_1797248477696.avif';
const ART_SPIDERVERSE = 'preview_theme_spiderverse_animated_1797245633410.avif';
const ART_IRONMAN = 'preview_theme_ironman_static_1797245632098.avif';
const ART_IRONMAN_JARVIS = 'theme_art_ironman_jarvis_1797251722172.avif';
const ART_IRONMAN_STARK = 'theme_art_ironman_stark_1797251723922.avif';

// Pixel-exact pre-baked emissive bloom maps extracted 1:1 from each collector plate (AVIF)
const EMIT_FORGED_CARBON = 'emit/emit_forged_carbon.avif';
const EMIT_WHITE_RUBY = 'emit/emit_white_ruby.avif';
const EMIT_GOLDBRONZE = 'emit/emit_gold_bronze.avif';
const EMIT_GOLD_SOVEREIGN = 'emit/emit_gold_sovereign.avif';
const EMIT_GLASS_FROSTED = 'emit/emit_glass_frosted_prism.avif';
const EMIT_GLASS_SMOKED = 'emit/emit_glass_smoked_satin.avif';
const EMIT_GLASS_MICA_MILK = 'emit/emit_glass_mica_milk.avif';
const EMIT_DOOM = 'emit/emit_doomsday_latveria.avif';
const EMIT_DOOM_VOLCANIC = 'emit/emit_doomsday_volcanic.avif';
const EMIT_DOOM_BUNKER = 'emit/emit_doomsday_bunker.avif';
const EMIT_MATRIX = 'emit/emit_matrix.avif';
const EMIT_CYBERPUNK = 'emit/emit_cyberpunk.avif';
const EMIT_SPIDER_CLASSIC = 'emit/emit_spiderman_classic.avif';
const EMIT_SPIDER_SYMBIOTE = 'emit/emit_spiderman_symbiote.avif';
const EMIT_SPIDERVERSE = 'emit/emit_spiderverse.avif';
const EMIT_IRONMAN = 'emit/emit_ironman_mark85.avif';
const EMIT_IRONMAN_JARVIS = 'emit/emit_ironman_jarvis.avif';
const EMIT_IRONMAN_STARK = 'emit/emit_ironman_stark.avif';

/**
 * Complete 18-Theme Collector Configuration (S1 Pixel-Exact Emission + A1 Kinetic Canvas + Bespoke Gauges).
 * Pure ESM without static image imports so Node unit tests import it directly.
 */
export const THEME_COLLECTOR_CONFIG = {
  'forged-carbon': {
    artFile: ART_FORGED_CARBON,
    emitFile: EMIT_FORGED_CARBON,
    emitSurgeMode: 'pulse-dual-vent',
    artFilter: 'none',
    artOpacityStatic: 0.72,
    artOpacityAnimated: 0.80,
    scrimGradient: 'radial-gradient(ellipse 66% 62% at 48% 52%, rgba(6,8,13,0.68) 0%, rgba(6,8,13,0.40) 62%, rgba(5,7,11,0.14) 100%)',
    gaugeVariant: 'forged-chrono',
    gaugeLabel: 'Forged Carbon Caliper',
    gaugeAccent: '#ff661a',
    gaugeSecondary: '#fb923c',
    kineticFxType: 'forge-sparks',
    staticGlowLabel: 'Molten Brake-Caliper Vents (Left & Right)',
    kineticLabel: 'Dual-Vent Forge Sparks & Titanium Specular Sweep',
    isLight: false
  },
  'white-ruby': {
    artFile: ART_WHITE_RUBY,
    emitFile: EMIT_WHITE_RUBY,
    emitSurgeMode: 'crystal-shimmer',
    artFilter: 'none',
    artOpacityStatic: 0.66,
    artOpacityAnimated: 0.74,
    scrimGradient: 'radial-gradient(ellipse 68% 64% at 46% 52%, rgba(250,250,252,0.74) 0%, rgba(248,250,252,0.42) 64%, rgba(241,245,249,0.12) 100%)',
    gaugeVariant: 'ruby-facet',
    gaugeLabel: 'Emerald-Cut Ruby Bezel',
    gaugeAccent: '#e11d48',
    gaugeSecondary: '#fb7185',
    kineticFxType: 'gem-refraction',
    staticGlowLabel: 'Pigeon-Blood Ruby Faceted Core',
    kineticLabel: 'Ruby Star-Glints & Diamond Caustic Refraction',
    isLight: true
  },
  'gold-bronze': {
    artFile: ART_GOLDBRONZE,
    emitFile: EMIT_GOLDBRONZE,
    emitSurgeMode: 'orbital-sweep',
    artFilter: 'none',
    artOpacityStatic: 0.76,
    artOpacityAnimated: 0.84,
    scrimGradient: 'radial-gradient(ellipse 64% 60% at 46% 52%, rgba(14,10,7,0.66) 0%, rgba(14,10,7,0.38) 60%, rgba(10,7,5,0.12) 100%)',
    gaugeVariant: 'swiss-tourbillon',
    gaugeLabel: 'Swiss Tourbillon Skeleton',
    gaugeAccent: '#d99352',
    gaugeSecondary: '#fae0c3',
    kineticFxType: 'tourbillon-gears',
    staticGlowLabel: 'Rose-Bronze Guilloché Engravings',
    kineticLabel: 'Tourbillon Bezel Twinkles & Horology Sheen',
    isLight: false
  },
  'gold-sovereign': {
    artFile: ART_GOLD_SOVEREIGN,
    emitFile: EMIT_GOLD_SOVEREIGN,
    emitSurgeMode: 'perimeter-orbit',
    artFilter: 'none',
    artOpacityStatic: 0.74,
    artOpacityAnimated: 0.82,
    scrimGradient: 'radial-gradient(ellipse 64% 60% at 48% 52%, rgba(13,10,5,0.68) 0%, rgba(13,10,5,0.38) 62%, rgba(9,7,4,0.12) 100%)',
    gaugeVariant: 'art-deco-crown',
    gaugeLabel: '24K Sovereign Sunburst',
    gaugeAccent: '#facc15',
    gaugeSecondary: '#fef08a',
    kineticFxType: 'deco-rays',
    staticGlowLabel: '24K Art-Deco Corner Sunbursts & Bullion Frame',
    kineticLabel: 'Corner Sunburst Rays & Tumbling 24K Gold Leaf',
    isLight: false
  },
  'glass-clear-milk': {
    artFile: ART_GLASS_FROSTED,
    emitFile: EMIT_GLASS_FROSTED,
    emitSurgeMode: 'crystal-shimmer',
    artFilter: 'none',
    artOpacityStatic: 0.64,
    artOpacityAnimated: 0.72,
    scrimGradient: 'radial-gradient(ellipse 68% 64% at 46% 52%, rgba(244,248,252,0.74) 0%, rgba(238,245,252,0.44) 64%, rgba(226,236,248,0.14) 100%)',
    gaugeVariant: 'ice-prism',
    gaugeLabel: 'Alpine Crystal Prism',
    gaugeAccent: '#0284c7',
    gaugeSecondary: '#38bdf8',
    kineticFxType: 'prism-caustics',
    staticGlowLabel: 'Sapphire Ice Prism & Crystalline Edge Facets',
    kineticLabel: 'Refracted Spectral Caustics & Crystal Glints',
    isLight: true
  },
  'glass-smoked-satin': {
    artFile: ART_GLASS_SMOKED,
    emitFile: EMIT_GLASS_SMOKED,
    emitSurgeMode: 'vertical-glide',
    artFilter: 'none',
    artOpacityStatic: 0.74,
    artOpacityAnimated: 0.82,
    scrimGradient: 'radial-gradient(ellipse 64% 60% at 48% 52%, rgba(11,16,28,0.66) 0%, rgba(11,16,28,0.38) 62%, rgba(8,12,20,0.14) 100%)',
    gaugeVariant: 'fluted-crystal',
    gaugeLabel: 'Fluted Smoked Satin Dial',
    gaugeAccent: '#cbd5e1',
    gaugeSecondary: '#64748b',
    kineticFxType: 'satin-reed',
    staticGlowLabel: 'Beveled Obsidian Diamond & Fluted Glass Ribs',
    kineticLabel: 'Gliding Fluted Light Columns & Moonlit Bokeh',
    isLight: false
  },
  'glass-mica-milk': {
    artFile: ART_GLASS_MICA_MILK,
    emitFile: EMIT_GLASS_MICA_MILK,
    emitSurgeMode: 'crystal-shimmer',
    artFilter: 'none',
    artOpacityStatic: 0.66,
    artOpacityAnimated: 0.74,
    scrimGradient: 'radial-gradient(ellipse 68% 64% at 46% 52%, rgba(238,243,252,0.72) 0%, rgba(230,238,250,0.44) 64%, rgba(219,230,248,0.14) 100%)',
    gaugeVariant: 'mica-hex',
    gaugeLabel: 'Pearlescent Mica Hex',
    gaugeAccent: '#2563eb',
    gaugeSecondary: '#60a5fa',
    kineticFxType: 'mica-iridescence',
    staticGlowLabel: 'Cobalt Mica Crystal Prism & Iridescent Rim',
    kineticLabel: 'Drifting Mica Flakes & Cobalt Prism Rays',
    isLight: true
  },
  'doomsday-latveria': {
    artFile: ART_DOOM,
    emitFile: EMIT_DOOM,
    emitSurgeMode: 'perimeter-orbit',
    artFilter: 'none',
    artOpacityStatic: 0.78,
    artOpacityAnimated: 0.86,
    scrimGradient: 'radial-gradient(ellipse 62% 58% at 48% 52%, rgba(5,12,9,0.68) 0%, rgba(5,12,9,0.34) 60%, rgba(4,9,7,0.10) 100%)',
    gaugeVariant: 'latverian-rune',
    gaugeLabel: 'Latverian Arcane Seal',
    gaugeAccent: '#10b981',
    gaugeSecondary: '#6ee7b7',
    kineticFxType: 'arcane-mandala',
    staticGlowLabel: 'Carved Latverian Scriptures, Doom Crests & LED Strips',
    kineticLabel: 'Orbiting Rune Energy Surge & Eldritch Sparks',
    isLight: false
  },
  'doomsday-volcanic': {
    artFile: ART_DOOM_VOLCANIC,
    emitFile: EMIT_DOOM_VOLCANIC,
    emitSurgeMode: 'magma-flow',
    artFilter: 'none',
    artOpacityStatic: 0.76,
    artOpacityAnimated: 0.86,
    scrimGradient: 'radial-gradient(ellipse 62% 58% at 48% 52%, rgba(14,6,5,0.68) 0%, rgba(14,6,5,0.36) 60%, rgba(10,4,4,0.10) 100%)',
    gaugeVariant: 'volcanic-fissure',
    gaugeLabel: 'Magma Caldera Ring',
    gaugeAccent: '#f97316',
    gaugeSecondary: '#ef4444',
    kineticFxType: 'volcanic-eruption',
    staticGlowLabel: 'Molten Lava Fissures & Basalt Caldera Cracks',
    kineticLabel: 'Flowing Magma Surge & Turbulent Volcanic Embers',
    isLight: false
  },
  'doomsday-bunker': {
    artFile: ART_DOOM_BUNKER,
    emitFile: EMIT_DOOM_BUNKER,
    emitSurgeMode: 'orbital-sweep',
    artFilter: 'none',
    artOpacityStatic: 0.76,
    artOpacityAnimated: 0.84,
    scrimGradient: 'radial-gradient(ellipse 62% 58% at 46% 52%, rgba(10,11,15,0.66) 0%, rgba(10,11,15,0.36) 60%, rgba(8,9,11,0.12) 100%)',
    gaugeVariant: 'bunker-vault',
    gaugeLabel: 'Tungsten Blast Vault',
    gaugeAccent: '#f59e0b',
    gaugeSecondary: '#a855f7',
    kineticFxType: 'vault-radar',
    staticGlowLabel: 'Vault Gear Plasma Core & Console Status LEDs',
    kineticLabel: 'Rotating Vault Sonar Sweep & Telemetry Beacons',
    isLight: false
  },
  'matrix': {
    artFile: ART_MATRIX,
    emitFile: EMIT_MATRIX,
    emitSurgeMode: 'crt-refresh',
    artFilter: 'none',
    artOpacityStatic: 0.76,
    artOpacityAnimated: 0.84,
    scrimGradient: 'radial-gradient(ellipse 62% 58% at 48% 52%, rgba(3,11,6,0.66) 0%, rgba(3,11,6,0.36) 60%, rgba(2,8,4,0.10) 100%)',
    gaugeVariant: 'matrix-crt',
    gaugeLabel: 'CRT Phosphor Oscilloscope',
    gaugeAccent: '#22c55e',
    gaugeSecondary: '#86efac',
    kineticFxType: 'matrix-rain',
    staticGlowLabel: 'All CRT Green Neon Schematics & Side Scripture Columns',
    kineticLabel: 'Live Animated CRT Radar/Oscilloscope & Falling Movie Rain',
    isLight: false
  },
  'cyberpunk': {
    artFile: ART_CYBERPUNK,
    emitFile: EMIT_CYBERPUNK,
    emitSurgeMode: 'neon-flicker',
    artFilter: 'none',
    artOpacityStatic: 0.76,
    artOpacityAnimated: 0.84,
    scrimGradient: 'radial-gradient(ellipse 62% 58% at 48% 52%, rgba(11,5,20,0.68) 0%, rgba(11,5,20,0.36) 60%, rgba(7,4,15,0.10) 100%)',
    gaugeVariant: 'cyberdeck-hex',
    gaugeLabel: 'Night-City Cyberdeck Hex',
    gaugeAccent: '#ec4899',
    gaugeSecondary: '#22d3ee',
    kineticFxType: 'cyber-traffic',
    staticGlowLabel: 'Night-City Neon Signs, Skyline Tubes & Street Reflections',
    kineticLabel: 'Neon Rain Streaks, Aerial Spinners & Tube Flicker',
    isLight: false
  },
  'spiderman-classic': {
    artFile: ART_SPIDER_CLASSIC,
    emitFile: EMIT_SPIDER_CLASSIC,
    emitSurgeMode: 'web-pulse',
    artFilter: 'none',
    artOpacityStatic: 0.74,
    artOpacityAnimated: 0.82,
    scrimGradient: 'radial-gradient(ellipse 64% 60% at 48% 52%, rgba(9,11,22,0.66) 0%, rgba(9,11,22,0.36) 60%, rgba(6,8,16,0.12) 100%)',
    gaugeVariant: 'spider-web',
    gaugeLabel: 'Web-Shooter Radial Gauge',
    gaugeAccent: '#ef4444',
    gaugeSecondary: '#3b82f6',
    kineticFxType: 'spider-sense',
    staticGlowLabel: 'Corner Tensile Spider-Webs, Scarlet Seam & NYC Skyline',
    kineticLabel: 'Crackling Spider-Sense Lightning & Shimmering Webs',
    isLight: false
  },
  'spiderman-symbiote': {
    artFile: ART_SPIDER_SYMBIOTE,
    emitFile: EMIT_SPIDER_SYMBIOTE,
    emitSurgeMode: 'pulse-dual-vent',
    artFilter: 'none',
    artOpacityStatic: 0.76,
    artOpacityAnimated: 0.84,
    scrimGradient: 'radial-gradient(ellipse 62% 58% at 48% 52%, rgba(5,6,10,0.68) 0%, rgba(5,6,10,0.36) 60%, rgba(3,4,7,0.12) 100%)',
    gaugeVariant: 'symbiote-tendril',
    gaugeLabel: 'Symbiote Liquid Obsidian',
    gaugeAccent: '#f8fafc',
    gaugeSecondary: '#94a3b8',
    kineticFxType: 'symbiote-tendrils',
    staticGlowLabel: 'Stark-White Jagged Symbiote Tendrils (Left & Right)',
    kineticLabel: 'Writhing Liquid Obsidian Tendrils & Bio-Silver Spores',
    isLight: false
  },
  'spiderman-spiderverse': {
    artFile: ART_SPIDERVERSE,
    emitFile: EMIT_SPIDERVERSE,
    emitSurgeMode: 'comic-glitch',
    artFilter: 'none',
    artOpacityStatic: 0.78,
    artOpacityAnimated: 0.86,
    scrimGradient: 'radial-gradient(ellipse 62% 58% at 48% 52%, rgba(10,5,18,0.68) 0%, rgba(10,5,18,0.34) 60%, rgba(6,4,13,0.10) 100%)',
    gaugeVariant: 'spiderverse-halftone',
    gaugeLabel: 'Ben-Day Collider Dial',
    gaugeAccent: '#f43f5e',
    gaugeSecondary: '#22d3ee',
    kineticFxType: 'dimensional-collider',
    staticGlowLabel: 'Crimson & Cyan Comic Shards & Halftone Bursts',
    kineticLabel: '12fps Comic Speed-Lines, RGB Glitch & Collider Sparks',
    isLight: false
  },
  'ironman-mark85': {
    artFile: ART_IRONMAN,
    emitFile: EMIT_IRONMAN,
    emitSurgeMode: 'orbital-sweep',
    artFilter: 'none',
    artOpacityStatic: 0.80,
    artOpacityAnimated: 0.88,
    scrimGradient: 'radial-gradient(ellipse 62% 58% at 46% 52%, rgba(16,6,8,0.64) 0%, rgba(16,6,8,0.32) 60%, rgba(10,4,6,0.10) 100%)',
    gaugeVariant: 'arc-reactor',
    gaugeLabel: 'Mark 85 Arc Reactor',
    gaugeAccent: '#38bdf8',
    gaugeSecondary: '#fbbf24',
    kineticFxType: 'arc-nanotech',
    staticGlowLabel: 'Mark 85 Cyan Arc Reactor & Gold Titanium Plate Seams',
    kineticLabel: 'Arc Reactor Plasma Turbines & Nanotech Hex Assembly',
    isLight: false
  },
  'ironman-jarvis': {
    artFile: ART_IRONMAN_JARVIS,
    emitFile: EMIT_IRONMAN_JARVIS,
    emitSurgeMode: 'orbital-sweep',
    artFilter: 'none',
    artOpacityStatic: 0.78,
    artOpacityAnimated: 0.86,
    scrimGradient: 'radial-gradient(ellipse 62% 58% at 46% 52%, rgba(5,12,22,0.66) 0%, rgba(5,12,22,0.34) 60%, rgba(3,9,16,0.10) 100%)',
    gaugeVariant: 'jarvis-reticle',
    gaugeLabel: 'J.A.R.V.I.S. Flight Reticle',
    gaugeAccent: '#22d3ee',
    gaugeSecondary: '#fbbf24',
    kineticFxType: 'jarvis-hud',
    staticGlowLabel: 'J.A.R.V.I.S. Holographic Orbital Sphere & Visor Rim',
    kineticLabel: 'Orbital Telemetry Packets, Audio Rings & Visor Scanner',
    isLight: false
  },
  'ironman-stark': {
    artFile: ART_IRONMAN_STARK,
    emitFile: EMIT_IRONMAN_STARK,
    emitSurgeMode: 'crt-refresh',
    artFilter: 'none',
    artOpacityStatic: 0.76,
    artOpacityAnimated: 0.84,
    scrimGradient: 'radial-gradient(ellipse 62% 58% at 46% 52%, rgba(6,13,24,0.66) 0%, rgba(6,13,24,0.36) 60%, rgba(4,9,18,0.12) 100%)',
    gaugeVariant: 'stark-cad',
    gaugeLabel: 'Malibu CAD Blueprint',
    gaugeAccent: '#60a5fa',
    gaugeSecondary: '#93c5fd',
    kineticFxType: 'stark-blueprint',
    staticGlowLabel: 'Stark Electric-Blue CAD Hologram & Blueprint Grid',
    kineticLabel: 'Dual-Axis CAD Laser Plotter & Holographic Coordinates',
    isLight: false
  }
};

export function getThemeCollectorConfig(themeId) {
  return THEME_COLLECTOR_CONFIG[themeId] || THEME_COLLECTOR_CONFIG['forged-carbon'];
}
