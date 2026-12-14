/**
 * Zero-Reflow Synchronous Theme DOM Token Engine.
 *
 * Updates CSS custom properties and data attributes atomically in a single tick
 * without touching any layout-affecting geometry properties (width, height,
 * padding, margin, border-width), guaranteeing 0 layout recalculations on switch.
 */

export const THEME_CSS_VAR_KEYS = [
  '--th-accent',
  '--th-accent-soft',
  '--th-accent-rgb',
  '--th-secondary',
  '--th-btn-text',
  '--th-art-url',
  '--th-emit-url',
  '--th-chrome-tint'
];

function sanitizeCssUrl(url) {
  if (typeof url !== 'string' || !url.trim()) return 'none';
  const safe = url.trim().replace(/["'()\\\r\n]/g, '');
  return safe ? `url("${safe}")` : 'none';
}

export function buildThemeCssVariables(theme, assets = {}) {
  const safeTheme = theme || {};
  const isLight = Boolean(safeTheme.isLight);
  return {
    '--th-accent': safeTheme.accentHex || '#ff5500',
    '--th-accent-soft': safeTheme.accentSoft || '#ff8a47',
    '--th-accent-rgb': safeTheme.accentRgb || '255, 85, 0',
    '--th-secondary': safeTheme.secondaryHex || '#22f3c4',
    '--th-btn-text': safeTheme.btnText || '#07090d',
    '--th-art-url': sanitizeCssUrl(assets.artUrl),
    '--th-emit-url': sanitizeCssUrl(assets.emitUrl),
    '--th-chrome-tint': isLight ? 'rgba(248, 251, 255, 0.84)' : 'rgba(6, 9, 14, 0.78)'
  };
}

/**
 * Applies theme attribute and all CSS variables synchronously in one pass.
 * Only mutates attributes/properties whose value actually changed so Chromium
 * skips redundant style invalidations.
 */
export function applyThemeDomTokens(root, theme, assets = {}) {
  if (!root || !theme?.id) return false;
  let mutated = false;

  if (root.getAttribute('data-theme') !== theme.id) {
    root.setAttribute('data-theme', theme.id);
    mutated = true;
  }

  const vars = buildThemeCssVariables(theme, assets);
  const style = root.style;
  if (style && typeof style.setProperty === 'function') {
    for (const key of THEME_CSS_VAR_KEYS) {
      const nextVal = vars[key];
      const prevVal = typeof style.getPropertyValue === 'function' ? style.getPropertyValue(key).trim() : '';
      if (prevVal !== nextVal) {
        style.setProperty(key, nextVal);
        mutated = true;
      }
    }
  }

  return mutated;
}

export function applyThemeMotionDomAttrs(root, { effectiveVisualMode, visualSleep, effectiveThemeMotion, themeMotionMode }) {
  if (!root) return false;
  let mutated = false;
  const pairs = [
    ['data-visual-mode', String(effectiveVisualMode || 'full_3d')],
    ['data-visual-sleep', visualSleep ? 'true' : 'false'],
    ['data-theme-motion', String(effectiveThemeMotion || 'animated')],
    ['data-theme-motion-pref', String(themeMotionMode || 'animated')]
  ];
  for (const [attr, val] of pairs) {
    if (root.getAttribute(attr) !== val) {
      root.setAttribute(attr, val);
      mutated = true;
    }
  }
  return mutated;
}
