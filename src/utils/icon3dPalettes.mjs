/**
 * Dynamic Theme-Harmonized Tri-Color Contrast Engine for Studio-Baked 3D Icons.
 *
 * Design architecture:
 *   1. Primary Body (Chassis Layer): Dynamically harmonized with the active theme's
 *      signature palette using a clean metallic gradient (zero muddy sepia washes).
 *   2. Secondary Highlight (Distinguishing Core Drawing): Dynamically computed from
 *      the active theme's HSL — uses the theme's contrasting secondary hue when
 *      hue separation >= 55°, or synthesizes a crisp split-complementary / jewel-contrast
 *      hue automatically on monochrome or analogous themes (e.g. Rose-Bronze, Sovereign
 *      Gold, White & Ruby, Frosted Glass, Matrix, Symbiote).
 *   3. Tertiary Specular Rim: A third high-contrast crown edge stop that separates the
 *      inner drawing lines cleanly at every icon size on both dark and light themes.
 */

export function normalizeHue(deg) {
  const n = Number(deg) || 0;
  return ((n % 360) + 360) % 360;
}

export function hueDistanceDeg(h1, h2) {
  const diff = Math.abs(normalizeHue(h1) - normalizeHue(h2));
  return diff > 180 ? 360 - diff : diff;
}

export function clamp(val, min, max) {
  return Math.max(min, Math.min(max, val));
}

export function hexToHsl(hex) {
  const raw = String(hex || '#38bdf8').replace('#', '').trim();
  const full = raw.length === 3
    ? raw.split('').map((c) => c + c).join('')
    : raw.padEnd(6, '0').slice(0, 6);
  const r = parseInt(full.slice(0, 2), 16) / 255;
  const g = parseInt(full.slice(2, 4), 16) / 255;
  const b = parseInt(full.slice(4, 6), 16) / 255;

  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const d = max - min;
  let h = 0;
  const l = (max + min) / 2;
  let s = 0;

  if (d !== 0) {
    s = d / (1 - Math.abs(2 * l - 1));
    switch (max) {
      case r:
        h = ((g - b) / d + (g < b ? 6 : 0)) * 60;
        break;
      case g:
        h = ((b - r) / d + 2) * 60;
        break;
      default:
        h = ((r - g) / d + 4) * 60;
        break;
    }
  }

  return {
    h: normalizeHue(h),
    s: clamp(s * 100, 0, 100),
    l: clamp(l * 100, 0, 100)
  };
}

export function hslToHex(h, s, l) {
  const hn = normalizeHue(h) / 360;
  const sn = clamp(s, 0, 100) / 100;
  const ln = clamp(l, 0, 100) / 100;

  let r;
  let g;
  let b;
  if (sn === 0) {
    r = ln;
    g = ln;
    b = ln;
  } else {
    const hue2rgb = (p, q, t) => {
      let tt = t;
      if (tt < 0) tt += 1;
      if (tt > 1) tt -= 1;
      if (tt < 1 / 6) return p + (q - p) * 6 * tt;
      if (tt < 1 / 2) return q;
      if (tt < 2 / 3) return p + (q - p) * (2 / 3 - tt) * 6;
      return p;
    };
    const q = ln < 0.5 ? ln * (1 + sn) : ln + sn - ln * sn;
    const p = 2 * ln - q;
    r = hue2rgb(p, q, hn + 1 / 3);
    g = hue2rgb(p, q, hn);
    b = hue2rgb(p, q, hn - 1 / 3);
  }

  const toHex = (x) => Math.round(clamp(x, 0, 1) * 255).toString(16).padStart(2, '0');
  return `#${toHex(r)}${toHex(g)}${toHex(b)}`;
}

// Subtle harmonic per-icon hue nudges (±16°) so adjacent icons in a sidebar stay 100%
// cohesive with the active theme while each icon's inner drawing remains visually distinct.
export const ICON_HARMONIC_OFFSETS = {
  overview:        { chassisShift: 0,   popShift: 0   },
  health_score:    { chassisShift: 6,   popShift: 14  },
  triage_scorer:   { chassisShift: -8,  popShift: -14 },
  semantic_match:  { chassisShift: 10,  popShift: 12  },
  crash_doctor:    { chassisShift: -12, popShift: -16 },
  settings:        { chassisShift: 4,   popShift: -8  },
  cpu_chip:        { chassisShift: 8,   popShift: 10  },
  gpu_card:        { chassisShift: -6,  popShift: 16  },
  ram:             { chassisShift: 10,  popShift: -10 },
  motherboard:     { chassisShift: -10, popShift: 14  },
  chassis_power:   { chassisShift: 6,   popShift: -14 },
  smart_drive:     { chassisShift: -4,  popShift: 8   },
  cleaner:         { chassisShift: 8,   popShift: 12  },
  general:         { chassisShift: 4,   popShift: 6   },
  system:          { chassisShift: -6,  popShift: -8  },
  browser:         { chassisShift: 10,  popShift: -12 },
  storage:         { chassisShift: -8,  popShift: 10  },
  largefiles:      { chassisShift: 6,   popShift: -14 },
  duplicates:      { chassisShift: -10, popShift: 16  },
  shortcuts:       { chassisShift: 8,   popShift: -6  },
  optimizer:       { chassisShift: 0,   popShift: 8   },
  startup:         { chassisShift: 8,   popShift: 14  },
  services:        { chassisShift: -6,  popShift: -10 },
  gaming:          { chassisShift: -10, popShift: -16 },
  debloaters:      { chassisShift: 12,  popShift: 14  },
  apps:            { chassisShift: 6,   popShift: 10  },
  uninstaller:     { chassisShift: -10, popShift: -14 },
  winget:          { chassisShift: 10,  popShift: 16  },
  extensions:      { chassisShift: -6,  popShift: -12 },
  scheduler:       { chassisShift: 8,   popShift: -8  },
  network:         { chassisShift: 4,   popShift: 12  },
  sockets:         { chassisShift: -8,  popShift: -14 },
  repair:          { chassisShift: 6,   popShift: -10 },
  wifi:            { chassisShift: 10,  popShift: 14  },
  speedtest:       { chassisShift: -10, popShift: 16  },
  security:        { chassisShift: 8,   popShift: 12  },
  dns:             { chassisShift: 4,   popShift: -8  },
  checkpoints:     { chassisShift: -6,  popShift: 10  },
  ledger_rollback: { chassisShift: -8,  popShift: -12 },
  diag_export:     { chassisShift: 6,   popShift: 8   },
  suite_update:    { chassisShift: 10,  popShift: 14  },
  rig_studio_3d:   { chassisShift: 0,   popShift: 0   }
};

// Choose a flattering split-complementary contrast hue for monochrome/analogous themes
// so warm golds/bronzes get luminous teal/sapphire contrast, reds get ice-cyan/emerald,
// blues get warm amber-gold/coral, and greens get electric cyan-aqua.
function pickSplitComplementHue(baseHue) {
  const h = normalizeHue(baseHue);
  if (h >= 15 && h <= 65) {
    // Warm amber / rose-bronze / 24K gold -> cool electric sapphire-cyan pop
    return normalizeHue(h + 162);
  }
  if (h >= 330 || h < 15) {
    // Crimson / ruby red -> crisp glacier-cyan / emerald-aqua pop
    return normalizeHue(h + 188);
  }
  if (h >= 180 && h <= 255) {
    // Ice blue / cobalt / frosted glass -> crisp solar-amber / warm coral-gold pop
    return normalizeHue(h - 155);
  }
  if (h >= 95 && h < 180) {
    // Phosphor green / Latverian emerald -> crisp electric sky-cyan / violet-ice pop
    return normalizeHue(h + 68);
  }
  // Violet / magenta -> luminous electric cyan-mint
  return normalizeHue(h - 118);
}

/**
 * Computes a complete theme-harmonized tri-color icon palette for any of the 18 themes.
 *
 * Returns:
 *   - chassisStart / chassisEnd: Primary theme-matched metallic body gradient
 *   - chassisTintOpacity: Masked metallic tint strength over the 3D chassis
 *   - themeAnchor: Theme primary accent tying the inner core back to the theme
 *   - contrastPop: High-contrast dynamic secondary color for the distinguishing drawing
 *   - tertiaryRim: Crisp third edge/highlight stop for maximum figure-ground legibility
 *   - emissive: Tight micro-glow color anchored to contrastPop
 *   - hueSeparationDeg: Angular hue separation between chassis body and contrastPop
 *   - isAchromaticTheme: True for pure black/white monochrome themes like Symbiote Suit
 */
export function computeDynamicThemeIconColors(profile, iconKey = 'overview') {
  const safeProfile = profile || {
    id: 'forged-carbon',
    isLight: false,
    coreColor: '#ff7024',
    secondaryColor: '#22f3c4',
    trimColor: '#dce4ef',
    chassisColor: '#171e2b',
    rimAColor: '#ff7029',
    rimBColor: '#22f3c4'
  };

  const isLight = Boolean(safeProfile.isLight);
  const offsets = ICON_HARMONIC_OFFSETS[iconKey] || { chassisShift: 0, popShift: 0 };

  const coreHsl = hexToHsl(safeProfile.coreColor);
  const secHsl = hexToHsl(safeProfile.secondaryColor);
  const trimHsl = hexToHsl(safeProfile.trimColor);
  const chassisRawHsl = hexToHsl(safeProfile.chassisColor);

  // Detect achromatic / noir themes (e.g. Spider-Man Symbiote Suit: jet black + stark white + crimson)
  const isAchromaticCore = coreHsl.s < 14;
  const isAchromaticTheme = isAchromaticCore && trimHsl.s < 18;

  // 1. PRIMARY CHASSIS GRADIENT — anchored directly in the active theme's signature color
  let chassisHue = coreHsl.s >= 22
    ? coreHsl.h
    : trimHsl.s >= 20
      ? trimHsl.h
      : chassisRawHsl.s >= 18
        ? chassisRawHsl.h
        : secHsl.h;

  chassisHue = normalizeHue(chassisHue + offsets.chassisShift * 0.55);

  let chassisStart;
  let chassisEnd;
  let chassisTintOpacity;

  if (isAchromaticTheme) {
    // Symbiote / liquid noir jet chassis: sleek gunmetal-obsidian silver gradient
    chassisStart = isLight ? '#475569' : '#334155';
    chassisEnd = isLight ? '#1e293b' : '#0f172a';
    chassisTintOpacity = 0.32;
  } else if (isLight) {
    // Light themes (White & Ruby, Clear Frost, Mica Milk): clean architectural ceramic/alloy body
    // carrying the theme's signature hue at rich dark-medium value so icons never vanish on white cards
    const cSat = clamp(Math.max(coreHsl.s * 0.65, 36), 34, 68);
    chassisStart = hslToHex(chassisHue, cSat, 44);
    chassisEnd = hslToHex(normalizeHue(chassisHue + 18), clamp(cSat + 10, 40, 78), 26);
    chassisTintOpacity = 0.42;
  } else {
    // Dark themes: rich theme-harmonized anodized metallic gradient (keeps crisp 3D depth)
    const cSat = clamp(Math.max(coreHsl.s * 0.78, 42), 38, 82);
    chassisStart = hslToHex(chassisHue, cSat, 54);
    chassisEnd = hslToHex(normalizeHue(chassisHue - 18), clamp(cSat + 8, 42, 86), 32);
    chassisTintOpacity = 0.48;
  }

  // 2. SECONDARY CONTRAST POP (The Distinguishing Inner Drawing!)
  // Use the theme's own secondary color when it is both chromatic and clearly separated (>= 55°)
  // from the chassis hue; otherwise dynamically synthesize a crisp split-complementary contrast hue.
  const themeSecSep = hueDistanceDeg(chassisHue, secHsl.h);
  const useNativeSecondary = !isAchromaticTheme && secHsl.s >= 38 && themeSecSep >= 55;

  let popHue;
  if (isAchromaticTheme) {
    // On Symbiote Suit (black + stark white + crimson): crimson-scarlet pop against dark obsidian!
    popHue = secHsl.s >= 35 ? normalizeHue(secHsl.h + offsets.popShift * 0.5) : normalizeHue(354 + offsets.popShift * 0.5);
  } else if (useNativeSecondary) {
    popHue = normalizeHue(secHsl.h + offsets.popShift * 0.65);
  } else {
    popHue = normalizeHue(pickSplitComplementHue(chassisHue) + offsets.popShift * 0.75);
  }

  // Guarantee strict hue separation >= 58° between theme chassis and contrast pop drawing
  if (!isAchromaticTheme && hueDistanceDeg(chassisHue, popHue) < 58) {
    popHue = normalizeHue(chassisHue + 150 + offsets.popShift * 0.5);
  }

  const popSat = isLight ? 88 : 94;
  const popLight = isLight ? 38 : 68;
  const contrastPop = hslToHex(popHue, popSat, popLight);

  // 3. TERTIARY SPECULAR RIM (Third color stop for sharp icon drawing definition)
  let tertiaryRim;
  if (isAchromaticTheme) {
    // Crisp stark white optic rim on Symbiote Suit
    tertiaryRim = isLight ? '#0f172a' : '#f8fafc';
  } else if (isLight) {
    // Deep saturated jewel crown edge on light themes for razor-sharp outline pop
    const rimHue = normalizeHue(popHue + 24);
    tertiaryRim = hslToHex(rimHue, 92, 26);
  } else {
    // Bright luminous tinted ice/gold crown rim on dark themes so lines read cleanly even at 16px
    const rimHue = normalizeHue(popHue - 20);
    tertiaryRim = hslToHex(rimHue, 96, 86);
  }

  // 4. THEME ANCHOR (Stop 3 tying the inner drawing back to the active theme's accent)
  const themeAnchor = isAchromaticTheme
    ? (isLight ? '#be123c' : '#ff4d5a')
    : hslToHex(
        coreHsl.h,
        clamp(Math.max(coreHsl.s, 72), 68, 96),
        isLight ? clamp(coreHsl.l, 32, 46) : clamp(coreHsl.l, 60, 74)
      );

  // Emissive micro-glow anchored cleanly to the high-contrast drawing color
  const emissive = isLight
    ? hslToHex(popHue, 86, 36)
    : hslToHex(popHue, 96, 58);

  const hueSeparationDeg = Math.round(hueDistanceDeg(chassisHue, popHue));

  return {
    chassisStart,
    chassisEnd,
    chassisTintOpacity,
    themeAnchor,
    contrastPop,
    tertiaryRim,
    emissive,
    hueSeparationDeg,
    isAchromaticTheme
  };
}
