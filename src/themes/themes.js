export const APP_THEMES = [
  // --- ORIGINALS (Kept As Approved) ---
  {
    id: 'forged-carbon',
    name: 'Forged Carbon',
    group: 'Originals',
    tag: 'CLASSIC DEFAULT',
    description: 'Aerospace forged carbon chassis with brushed titanium aero-turbine relief & molten ember.',
    swatches: ['#090c12', '#94a3b8', '#ff5500'],
    isLight: false,
    accentHex: '#ff5500',
    accentSoft: '#ff8a47',
    accentRgb: '255, 85, 0',
    secondaryHex: '#22f3c4',
    btnText: '#07090d',
    iconPalette: {
      bright: ['#eef3f9', '#adb7c6', '#5d6778'],
      mid: ['#b5bfcd', '#687283', '#2c3340'],
      shadow: ['#566070', '#282f3c', '#10141c'],
      accent: ['#ffb347', '#ff5a00', '#b32d00'],
      glowColor: '#ff5500',
      glowOpacity: 0.85,
      wellFill: '#090c12',
      activeHalo: '#ff5500'
    }
  },
  {
    id: 'white-ruby',
    name: 'White & Ruby Red',
    group: 'Originals',
    tag: 'RUBY FACET LIGHT',
    description: 'Porcelain ceramic white inlaid with faceted pigeon-blood ruby gems & platinum filigree.',
    swatches: ['#ffffff', '#cbd5e1', '#d41640'],
    isLight: true,
    accentHex: '#d41640',
    accentSoft: '#be123c',
    accentRgb: '212, 22, 64',
    secondaryHex: '#9f1239',
    btnText: '#ffffff',
    iconPalette: {
      bright: ['#94a3b8', '#64748b', '#334155'],
      mid: ['#64748b', '#475569', '#1e293b'],
      shadow: ['#475569', '#1e293b', '#0f172a'],
      accent: ['#fda4af', '#e11d48', '#881337'],
      glowColor: '#e11d48',
      glowOpacity: 0.72,
      wellFill: '#1e293b',
      activeHalo: '#e11d48'
    }
  },

  // --- BLACK & GOLD (True Metallic Gold — B & C Kept) ---
  {
    id: 'gold-bronze',
    name: 'Rose-Bronze & Smoked Obsidian',
    group: 'Gold & Glass',
    tag: 'ROSE TOURBILLON',
    description: 'Smoked obsidian horology dial with sunburst guilloché & antique rose-bronze tourbillon gears.',
    swatches: ['#040405', '#e5b887', '#9c6626'],
    isLight: false,
    accentHex: '#c98a4b',
    accentSoft: '#f0b87d',
    accentRgb: '201, 138, 75',
    secondaryHex: '#fae0c3',
    btnText: '#0a0704',
    iconPalette: {
      bright: ['#f1f5f9', '#94a3b8', '#475569'],
      mid: ['#64748b', '#334155', '#18181b'],
      shadow: ['#27272a', '#18181b', '#070605'],
      accent: ['#fae0c3', '#c98a4b', '#784414'],
      glowColor: '#c98a4b',
      glowOpacity: 0.85,
      wellFill: '#070605',
      activeHalo: '#c98a4b'
    }
  },
  {
    id: 'gold-sovereign',
    name: 'Sovereign Jet & Electrum',
    group: 'Gold & Glass',
    tag: '24K ELECTRUM',
    description: 'Mirror-gloss jet lacquer framed in double-fillet 24K gold bullion & sovereign crown star.',
    swatches: ['#000000', '#c8a23c', '#ffefc2'],
    isLight: false,
    accentHex: '#c8a23c',
    accentSoft: '#f5d469',
    accentRgb: '200, 162, 60',
    secondaryHex: '#fff4cc',
    btnText: '#040300',
    iconPalette: {
      bright: ['#ffffff', '#94a3b8', '#475569'],
      mid: ['#475569', '#1e293b', '#0f172a'],
      shadow: ['#18181b', '#09090b', '#000000'],
      accent: ['#fff4cc', '#c8a23c', '#6e5209'],
      glowColor: '#c8a23c',
      glowOpacity: 0.88,
      wellFill: '#020202',
      activeHalo: '#c8a23c'
    }
  },

  // --- TRANSPARENT & MILKY GLASSY (All 3 Kept) ---
  {
    id: 'glass-clear-milk',
    name: 'Crisp Clear Frost & Milk',
    group: 'Gold & Glass',
    tag: 'FROST PRISM GLASS',
    description: 'Clear frosted sapphire glass with refractive ice-crystal prisms & crisp milky panels.',
    swatches: ['#c4e4ff', '#ffffff', '#0369a1'],
    isLight: true,
    accentHex: '#0369a1',
    accentSoft: '#0284c7',
    accentRgb: '3, 105, 161',
    secondaryHex: '#e0f2fe',
    btnText: '#ffffff',
    iconPalette: {
      bright: ['#ffffff', '#e0f2fe', '#93c5fd'],
      mid: ['#93c5fd', '#64748b', '#334155'],
      shadow: ['#64748b', '#475569', '#1e293b'],
      accent: ['#e0f2fe', '#38bdf8', '#0284c7'],
      glowColor: '#38bdf8',
      glowOpacity: 0.82,
      wellFill: '#0c2744',
      activeHalo: '#0284c7'
    }
  },
  {
    id: 'glass-smoked-satin',
    name: 'Smoked Crystal & Satin Milk',
    group: 'Gold & Glass',
    tag: 'SMOKED CRYSTAL',
    description: 'Fluted smoked crystal glass ribs paired with translucent satin panels & moonstone glow.',
    swatches: ['#162234', '#cbd5e1', '#7dd3fc'],
    isLight: false,
    accentHex: '#7dd3fc',
    accentSoft: '#bae6fd',
    accentRgb: '125, 211, 252',
    secondaryHex: '#f8fafc',
    btnText: '#0c2744',
    iconPalette: {
      bright: ['#ffffff', '#e2e8f0', '#cbd5e1'],
      mid: ['#cbd5e1', '#64748b', '#334155'],
      shadow: ['#64748b', '#334155', '#1e293b'],
      accent: ['#f8fafc', '#7dd3fc', '#0369a1'],
      glowColor: '#7dd3fc',
      glowOpacity: 0.85,
      wellFill: '#0f172a',
      activeHalo: '#7dd3fc'
    }
  },
  {
    id: 'glass-mica-milk',
    name: 'Mica Clear & Frosted Milk',
    group: 'Gold & Glass',
    tag: 'MICA CRYSTAL',
    description: 'Layered silver-cobalt mica mineral cleavage facets & warm frosted-milk panels.',
    swatches: ['#d2e4f8', '#ffffff', '#1d4ed8'],
    isLight: true,
    accentHex: '#1d4ed8',
    accentSoft: '#2563eb',
    accentRgb: '29, 78, 216',
    secondaryHex: '#93c5fd',
    btnText: '#ffffff',
    iconPalette: {
      bright: ['#94a3b8', '#64748b', '#475569'],
      mid: ['#64748b', '#475569', '#1e293b'],
      shadow: ['#475569', '#334155', '#0f172a'],
      accent: ['#93c5fd', '#2563eb', '#1d4ed8'],
      glowColor: '#3b82f6',
      glowOpacity: 0.78,
      wellFill: '#0f172a',
      activeHalo: '#2563eb'
    }
  },

  // --- DOOMSDAY (All 3 Kept) ---
  {
    id: 'doomsday-latveria',
    name: 'Doomsday: Latverian Steel',
    group: 'Doomsday',
    tag: 'LATVERIAN SEAL',
    description: 'Riveted Latverian iron armor plates with bolted seams & mystic emerald arcane seal.',
    swatches: ['#181d1a', '#cbd5e1', '#10b981'],
    isLight: false,
    accentHex: '#10b981',
    accentSoft: '#34d399',
    accentRgb: '16, 185, 129',
    secondaryHex: '#cbd5e1',
    btnText: '#03150d',
    iconPalette: {
      bright: ['#f1f5f9', '#cbd5e1', '#94a3b8'],
      mid: ['#94a3b8', '#475569', '#1e293b'],
      shadow: ['#475569', '#1e293b', '#0f172a'],
      accent: ['#6ee7b7', '#10b981', '#047857'],
      glowColor: '#10b981',
      glowOpacity: 0.88,
      wellFill: '#0f1412',
      activeHalo: '#10b981'
    }
  },
  {
    id: 'doomsday-volcanic',
    name: 'Doomsday: Volcanic Basalt',
    group: 'Doomsday',
    tag: 'MAGMA BASALT',
    description: 'Fractured obsidian basalt armor split by glowing molten crimson-amber lava fissures.',
    swatches: ['#161111', '#d6d3d1', '#dc2626'],
    isLight: false,
    accentHex: '#dc2626',
    accentSoft: '#ff7a6b',
    accentRgb: '220, 38, 38',
    secondaryHex: '#fb923c',
    btnText: '#ffffff',
    iconPalette: {
      bright: ['#f5f5f4', '#d6d3d1', '#a8a29e'],
      mid: ['#a8a29e', '#57534e', '#44403c'],
      shadow: ['#44403c', '#292524', '#1c1917'],
      accent: ['#fed7aa', '#ef4444', '#991b1b'],
      glowColor: '#ef4444',
      glowOpacity: 0.88,
      wellFill: '#140c0c',
      activeHalo: '#ef4444'
    }
  },
  {
    id: 'doomsday-bunker',
    name: 'Doomsday: Tungsten Citadel',
    group: 'Doomsday',
    tag: 'CITADEL VAULT',
    description: 'Bolted tungsten war-vault bulkheads with plasma-violet radar sweep & hazard amber chevrons.',
    swatches: ['#14161f', '#9333ea', '#f59e0b'],
    isLight: false,
    accentHex: '#9333ea',
    accentSoft: '#d49eff',
    accentRgb: '147, 51, 234',
    secondaryHex: '#f59e0b',
    btnText: '#ffffff',
    iconPalette: {
      bright: ['#e2e8f0', '#94a3b8', '#64748b'],
      mid: ['#94a3b8', '#475569', '#334155'],
      shadow: ['#334155', '#1e293b', '#0f172a'],
      accent: ['#f5d0fe', '#a855f7', '#6b21a8'],
      glowColor: '#a855f7',
      glowOpacity: 0.88,
      wellFill: '#0e0b16',
      activeHalo: '#a855f7'
    }
  },

  // --- MATRIX (Only C Kept) & CYBERPUNK (Only A Kept) ---
  {
    id: 'matrix',
    name: 'Matrix Ghost Kernel Root',
    group: 'Matrix & Cyber',
    tag: 'KERNEL MATRIX',
    description: 'Pitch kernel void with drifting neon phosphor digital rain & vector wireframe terminal.',
    swatches: ['#000000', '#052e16', '#22ff66'],
    isLight: false,
    accentHex: '#22ff66',
    accentSoft: '#4ade80',
    accentRgb: '34, 255, 102',
    secondaryHex: '#4ade80',
    btnText: '#001206',
    iconPalette: {
      bright: ['#86efac', '#4ade80', '#16a34a'],
      mid: ['#4ade80', '#15803d', '#14532d'],
      shadow: ['#052e16', '#02170a', '#000000'],
      accent: ['#dcfce7', '#22ff66', '#15803d'],
      glowColor: '#22ff66',
      glowOpacity: 0.92,
      wellFill: '#000000',
      activeHalo: '#22ff66'
    }
  },
  {
    id: 'cyberpunk',
    name: 'Cyberpunk Night-City Neon',
    group: 'Matrix & Cyber',
    tag: 'NIGHT CITY SYNTH',
    description: 'Ultraviolet cyberdeck with synthwave perspective horizon & magenta-cyan neural circuits.',
    swatches: ['#070312', '#00f0ff', '#e0186f'],
    isLight: false,
    accentHex: '#e0186f',
    accentSoft: '#ff6aad',
    accentRgb: '224, 24, 111',
    secondaryHex: '#00f0ff',
    btnText: '#ffffff',
    iconPalette: {
      bright: ['#cffafe', '#22d3ee', '#0e7490'],
      mid: ['#67e8f9', '#0891b2', '#164e63'],
      shadow: ['#312e81', '#1e1b4b', '#09051a'],
      accent: ['#f9a8d4', '#ff2a85', '#9d174d'],
      glowColor: '#ff2a85',
      glowOpacity: 0.9,
      wellFill: '#090314',
      activeHalo: '#ff2a85'
    }
  },

  // --- SPIDER-MAN (All 3 Kept) ---
  {
    id: 'spiderman-classic',
    name: 'Spider-Man Scarlet & Royal Blue',
    group: 'Marvel Heroes',
    tag: 'WEB-SLINGER SUIT',
    description: 'Scarlet & royal suit-blue panels laced with radial tensile spider-webs & chest insignia.',
    swatches: ['#0c234d', '#dc2626', '#ffffff'],
    isLight: false,
    accentHex: '#dc2626',
    accentSoft: '#ff7077',
    accentRgb: '220, 38, 38',
    secondaryHex: '#60a5fa',
    btnText: '#ffffff',
    iconPalette: {
      bright: ['#ffffff', '#cbd5e1', '#94a3b8'],
      mid: ['#60a5fa', '#2563eb', '#1d4ed8'],
      shadow: ['#1e3a8a', '#172554', '#091533'],
      accent: ['#fca5a5', '#dc2626', '#7f1d1d'],
      glowColor: '#ef4444',
      glowOpacity: 0.88,
      wellFill: '#08122b',
      activeHalo: '#ef4444'
    }
  },
  {
    id: 'spiderman-symbiote',
    name: 'Spider-Man Symbiote Suit',
    group: 'Marvel Heroes',
    tag: 'SYMBIOTE SUIT',
    description: 'Glossy jet-obsidian symbiote armor featuring the Stark-White Spider crest, webs & tendrils.',
    swatches: ['#050507', '#f8fafc', '#dc2626'],
    isLight: false,
    accentHex: '#f8fafc',
    accentSoft: '#ffffff',
    accentRgb: '248, 250, 252',
    secondaryHex: '#dc2626',
    btnText: '#050507',
    iconPalette: {
      bright: ['#ffffff', '#e2e8f0', '#94a3b8'],
      mid: ['#94a3b8', '#475569', '#27272a'],
      shadow: ['#27272a', '#18181b', '#050507'],
      accent: ['#ffffff', '#e2e8f0', '#64748b'],
      glowColor: '#ffffff',
      glowOpacity: 0.82,
      wellFill: '#050507',
      activeHalo: '#ffffff'
    }
  },
  {
    id: 'spiderman-spiderverse',
    name: 'Across The Spider-Verse',
    group: 'Marvel Heroes',
    tag: 'SPIDER-VERSE INK',
    description: 'Comic ink Ben-Day halftone canvas with chromatic-glitch webs & Miles spray-stencil spider.',
    swatches: ['#08080e', '#e0123d', '#00e5ff'],
    isLight: false,
    accentHex: '#e0123d',
    accentSoft: '#ff5c7c',
    accentRgb: '224, 18, 61',
    secondaryHex: '#00e5ff',
    btnText: '#ffffff',
    iconPalette: {
      bright: ['#f8fafc', '#cbd5e1', '#94a3b8'],
      mid: ['#67e8f9', '#0891b2', '#164e63'],
      shadow: ['#1e1b4b', '#0f172a', '#08080e'],
      accent: ['#ff80ab', '#ff1744', '#9b0024'],
      glowColor: '#ff1744',
      glowOpacity: 0.9,
      wellFill: '#08080e',
      activeHalo: '#ff1744'
    }
  },

  // --- IRON MAN & J.A.R.V.I.S. (All 3 Kept) ---
  {
    id: 'ironman-mark85',
    name: 'Iron Man Mark 85',
    group: 'Marvel Heroes',
    tag: 'MARK 85 ARC',
    description: 'Hot-rod crimson & Stark gold armor with glowing triangular Arc Reactor heart & repulsor turbines.',
    swatches: ['#7f1d1d', '#d4af37', '#7df9ff'],
    isLight: false,
    accentHex: '#d4af37',
    accentSoft: '#f7d56b',
    accentRgb: '212, 175, 55',
    secondaryHex: '#7df9ff',
    btnText: '#140505',
    iconPalette: {
      bright: ['#fef08a', '#d4af37', '#b45309'],
      mid: ['#f87171', '#b91c1c', '#7f1d1d'],
      shadow: ['#7f1d1d', '#450a0a', '#2a0606'],
      accent: ['#ffffff', '#7df9ff', '#0284c7'],
      glowColor: '#7df9ff',
      glowOpacity: 0.9,
      wellFill: '#1a0608',
      activeHalo: '#7df9ff'
    }
  },
  {
    id: 'ironman-jarvis',
    name: 'J.A.R.V.I.S. Holographic HUD',
    group: 'Marvel Heroes',
    tag: 'J.A.R.V.I.S. HUD',
    description: 'Helmet-visor curved sapphire HUD with counter-rotating cyan & amber orbital reticles.',
    swatches: ['#020d17', '#ffb703', '#00e5ff'],
    isLight: false,
    accentHex: '#00e5ff',
    accentSoft: '#5ceeff',
    accentRgb: '0, 229, 255',
    secondaryHex: '#ffb703',
    btnText: '#021220',
    iconPalette: {
      bright: ['#cffafe', '#00e5ff', '#0284c7'],
      mid: ['#38bdf8', '#0369a1', '#0c4a6e'],
      shadow: ['#0c4a6e', '#082f49', '#020d17'],
      accent: ['#fef08a', '#ffb703', '#b45309'],
      glowColor: '#00e5ff',
      glowOpacity: 0.9,
      wellFill: '#021220',
      activeHalo: '#00e5ff'
    }
  },
  {
    id: 'ironman-stark',
    name: 'Titanium Stark Workshop',
    group: 'Marvel Heroes',
    tag: 'STARK WORKSHOP',
    description: 'Malibu CAD repulsor blueprints on brushed champagne titanium with crimson & Arc-blue dials.',
    swatches: ['#18161a', '#dc2626', '#38bdf8'],
    isLight: false,
    accentHex: '#dc2626',
    accentSoft: '#ff8a8a',
    accentRgb: '220, 38, 38',
    secondaryHex: '#38bdf8',
    btnText: '#ffffff',
    iconPalette: {
      bright: ['#f3e5ab', '#d4af37', '#8a6313'],
      mid: ['#fca5a5', '#b91c1c', '#7f1d1d'],
      shadow: ['#450a0a', '#1c1012', '#0d1016'],
      accent: ['#e0f2fe', '#38bdf8', '#0284c7'],
      glowColor: '#38bdf8',
      glowOpacity: 0.88,
      wellFill: '#0d1016',
      activeHalo: '#38bdf8'
    }
  }
];

const LEGACY_MAP = {
  'glossy-gold': 'gold-sovereign',
  'trans-glassy': 'glass-smoked-satin',
  'doomsday': 'doomsday-latveria',
  'spiderman': 'spiderman-classic'
};

export function getThemeById(id) {
  const normalized = LEGACY_MAP[id] || id;
  return APP_THEMES.find(t => t.id === normalized) || APP_THEMES[0];
}
