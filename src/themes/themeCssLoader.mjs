const THEME_CSS_LOADERS = import.meta.glob('./css/*.css');
const loadedThemeCss = new Set(['forged-carbon']);

/**
 * Lazily loads per-theme decorative CSS rules on demand.
 * Core semantic tokens & `forged-carbon` remain in `src/index.css` for zero-flash startup.
 */
export function ensureThemeCssLoaded(themeId) {
  const id = typeof themeId === 'string' && themeId.trim() ? themeId.trim() : 'forged-carbon';
  if (loadedThemeCss.has(id)) return Promise.resolve(false);
  const key = `./css/${id}.css`;
  const loader = THEME_CSS_LOADERS[key];
  if (typeof loader !== 'function') return Promise.resolve(false);
  loadedThemeCss.add(id);
  return loader()
    .then(() => true)
    .catch(() => {
      loadedThemeCss.delete(id);
      return false;
    });
}
