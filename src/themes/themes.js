export const APP_THEMES = [
  // --- ORIGINALS (Kept As Approved) ---
  {
    id: 'forged-carbon',
    name: 'Forged Carbon',
    group: 'Originals',
    tag: 'CLASSIC DEFAULT',
    description: 'Aerospace forged carbon chassis with brushed titanium & molten ember highlights.',
    swatches: ['#090c12', '#94a3b8', '#ff5500'],
    isLight: false,
    accentHex: '#ff5500',
    accentSoft: '#ff7029',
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
    tag: 'CERAMIC LIGHT',
    description: 'Clean porcelain white surface with sharp ruby-crimson accents and platinum icons.',
    swatches: ['#ffffff', '#cbd5e1', '#e11d48'],
    isLight: true,
    accentHex: '#e11d48',
    accentSoft: '#be123c',
    accentRgb: '225, 29, 72',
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
    tag: 'LUXURY BRONZE',
    description: 'Deep smoked obsidian with warm antique rose-bronze gold metallic trim and icons.',
    swatches: ['#040405', '#e5b887', '#9c6626'],
    isLight: false,
    accentHex: '#c98a4b',
    accentSoft: '#e5b887',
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
    tag: '24K JET GLOSS',
    description: 'Mirror-gloss pure jet-black cards with hairline double gold rims and electrum bullion.',
    swatches: ['#000000', '#c8a23c', '#ffefc2'],
    isLight: false,
    accentHex: '#c8a23c',
    accentSoft: '#f3e5ab',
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
    tag: '80% CLEAR GLASS',
    description: '80% clear frosted sapphire-tint glass viewport revealing desktop & apps behind with bright milky tabs.',
    swatches: ['#c4e4ff', '#ffffff', '#0284c7'],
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
    tag: '75% SMOKED GLASS',
    description: '75% clear smoked crystal viewport paired with translucent satin milky glass & pearl icons.',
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
    tag: '78% MICA GLASS',
    description: '78% clear silver-ice glass viewport revealing background behind + warm frosted-milk tabs.',
    swatches: ['#d2e4f8', '#ffffff', '#2563eb'],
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
    tag: 'DOCTOR DOOM ARMOR',
    description: 'Riveted silver-platinum armor plates over dark cloak slate with mystic emerald runes.',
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
    tag: 'APOCALYPSE TITAN',
    description: 'Cracked charcoal basalt armor, bone-ivory metallic trim & molten volcanic crimson cores.',
    swatches: ['#161111', '#d6d3d1', '#dc2626'],
    isLight: false,
    accentHex: '#ef4444',
    accentSoft: '#f87171',
    accentRgb: '239, 68, 68',
    secondaryHex: '#d6d3d1',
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
    tag: 'TACTICAL CITADEL',
    description: 'Brushed tungsten war bunker slate with hazard plasma-violet & amber command glow.',
    swatches: ['#14161f', '#a855f7', '#f59e0b'],
    isLight: false,
    accentHex: '#a855f7',
    accentSoft: '#c084fc',
    accentRgb: '168, 85, 247',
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
    tag: 'PURE VECTOR TERMINAL',
    description: 'Pitch black dev void with crisp neon phosphor vector green wireframes & hacker icons.',
    swatches: ['#000000', '#052e16', '#22ff66'],
    isLight: false,
    accentHex: '#22ff66',
    accentSoft: '#6eff9a',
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
    description: 'Ultraviolet dark deck fused with hot synthwave magenta & electric cyber cyan.',
    swatches: ['#070312', '#00f0ff', '#ff2a85'],
    isLight: false,
    accentHex: '#ff2a85',
    accentSoft: '#ff5ea3',
    accentRgb: '255, 42, 133',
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
    tag: 'CLASSIC SUIT WEB',
    description: 'Authentic Spider-Man scarlet header & royal suit-blue panels with web mesh & white eye-lens trim.',
    swatches: ['#0c234d', '#d91b24', '#ffffff'],
    isLight: false,
    accentHex: '#ff2e38',
    accentSoft: '#ff5c64',
    accentRgb: '255, 46, 56',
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
    tag: 'OBSIDIAN SYMBIOTE',
    description: 'Glossy Venom/Symbiote black-suit armor with razor Stark White web accents & crimson alerts.',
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
    tag: 'GRAFFITI INK NEON',
    description: 'Animated comic ink-black halftone canvas with Miles Morales spray red & glitch cyber cyan.',
    swatches: ['#08080e', '#ff1744', '#00e5ff'],
    isLight: false,
    accentHex: '#ff1744',
    accentSoft: '#ff4569',
    accentRgb: '255, 23, 68',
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
    tag: 'HOT-ROD CRIMSON GOLD',
    description: 'Candy hot-rod crimson structural glass, burnished Stark gold trim & glowing Arc Reactor cyan.',
    swatches: ['#7f1d1d', '#d4af37', '#7df9ff'],
    isLight: false,
    accentHex: '#d4af37',
    accentSoft: '#f3e5ab',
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
    tag: 'HELMET VISOR HUD',
    description: 'Deep space blueprint visor HUD with luminous J.A.R.V.I.S. amber-gold rings & cyan reticles.',
    swatches: ['#020d17', '#ffb703', '#00e5ff'],
    isLight: false,
    accentHex: '#00e5ff',
    accentSoft: '#67e8f9',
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
    tag: 'CRIMSON & ARC BLUE',
    description: 'Brushed champagne-gold titanium chassis with crimson accents and Arc-Reactor blue dials.',
    swatches: ['#18161a', '#b91c1c', '#38bdf8'],
    isLight: false,
    accentHex: '#dc2626',
    accentSoft: '#ef4444',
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
