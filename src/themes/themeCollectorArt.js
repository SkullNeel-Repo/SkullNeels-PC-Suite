import { getThemeCollectorConfig } from './themeCollectorConfig.mjs';

/**
 * Lazy per-theme collector artwork & emission map loaders via Vite import.meta.glob.
 * Avoids eagerly bundling all 36 AVIF plates into the initial JS graph while keeping
 * synchronous cache getters for instant zero-flash rendering once loaded.
 *
 * Note: `glass-mica-milk` currently resolves its configured plate from themeCollectorConfig.mjs
 * (`glass_mica_milk_plate_1798150531449.avif`), with explicit fallback to `glass-clear-milk`
 * (`theme_art_glass_frosted_prism_1797251725967.avif`) if its dedicated plate is ever absent.
 */
const ART_GLOB_LOADERS = import.meta.glob('../assets/images/*.avif', {
  query: '?url',
  import: 'default'
});

const EMIT_GLOB_LOADERS = import.meta.glob('../assets/images/emit/*.avif', {
  query: '?url',
  import: 'default'
});

const SHARED_ART_FALLBACK = {
  'glass-mica-milk': 'glass-clear-milk'
};

const artUrlCache = new Map();
const emitUrlCache = new Map();
const artInFlight = new Map();
const emitInFlight = new Map();
const decodedUrls = new Set();
const listeners = new Set();

function notifyListeners() {
  for (const cb of listeners) {
    try { cb(); } catch {}
  }
}

function getArtGlobKey(artFile) {
  return artFile ? `../assets/images/${artFile}` : null;
}

function getEmitGlobKey(emitFile) {
  return emitFile ? `../assets/images/${emitFile}` : null;
}

function decodeImageAsync(url) {
  if (!url || typeof Image === 'undefined' || decodedUrls.has(url)) return;
  decodedUrls.add(url);
  try {
    const img = new Image();
    img.decoding = 'async';
    img.src = url;
    if (typeof img.decode === 'function') {
      img.decode().catch(() => {});
    }
  } catch {}
}

function resolveArtLoader(themeId) {
  const cfg = getThemeCollectorConfig(themeId);
  const key = getArtGlobKey(cfg?.artFile);
  if (key && ART_GLOB_LOADERS[key]) return { key, loader: ART_GLOB_LOADERS[key] };

  const fallbackId = SHARED_ART_FALLBACK[themeId];
  if (fallbackId) {
    const fbCfg = getThemeCollectorConfig(fallbackId);
    const fbKey = getArtGlobKey(fbCfg?.artFile);
    if (fbKey && ART_GLOB_LOADERS[fbKey]) return { key: fbKey, loader: ART_GLOB_LOADERS[fbKey] };
  }
  return null;
}

function resolveEmitLoader(themeId) {
  const cfg = getThemeCollectorConfig(themeId);
  const key = getEmitGlobKey(cfg?.emitFile);
  if (key && EMIT_GLOB_LOADERS[key]) return { key, loader: EMIT_GLOB_LOADERS[key] };

  const fallbackId = SHARED_ART_FALLBACK[themeId];
  if (fallbackId) {
    const fbCfg = getThemeCollectorConfig(fallbackId);
    const fbKey = getEmitGlobKey(fbCfg?.emitFile);
    if (fbKey && EMIT_GLOB_LOADERS[fbKey]) return { key: fbKey, loader: EMIT_GLOB_LOADERS[fbKey] };
  }
  return null;
}

/**
 * Subscribe to lazy theme artwork load completions so mounted backdrop/preview
 * components can re-render as soon as a theme's AVIF URL resolves.
 */
export function subscribeThemeArtLoaded(callback) {
  if (typeof callback !== 'function') return () => {};
  listeners.add(callback);
  return () => listeners.delete(callback);
}

/**
 * Lazily loads a theme's collector artwork URL (cached after first resolution).
 */
export function loadThemeCollectorArtUrl(themeId) {
  const entry = resolveArtLoader(themeId);
  if (!entry) return Promise.resolve(null);
  if (artUrlCache.has(entry.key)) return Promise.resolve(artUrlCache.get(entry.key));
  if (artInFlight.has(entry.key)) return artInFlight.get(entry.key);

  const promise = entry.loader()
    .then((url) => {
      const resolved = url || null;
      artUrlCache.set(entry.key, resolved);
      artInFlight.delete(entry.key);
      if (resolved) decodeImageAsync(resolved);
      notifyListeners();
      return resolved;
    })
    .catch(() => {
      artInFlight.delete(entry.key);
      return null;
    });

  artInFlight.set(entry.key, promise);
  return promise;
}

/**
 * Lazily loads a theme's pixel-exact emission map URL (cached after first resolution).
 */
export function loadThemeCollectorEmissionUrl(themeId) {
  const entry = resolveEmitLoader(themeId);
  if (!entry) return Promise.resolve(null);
  if (emitUrlCache.has(entry.key)) return Promise.resolve(emitUrlCache.get(entry.key));
  if (emitInFlight.has(entry.key)) return emitInFlight.get(entry.key);

  const promise = entry.loader()
    .then((url) => {
      const resolved = url || null;
      emitUrlCache.set(entry.key, resolved);
      emitInFlight.delete(entry.key);
      if (resolved) decodeImageAsync(resolved);
      notifyListeners();
      return resolved;
    })
    .catch(() => {
      emitInFlight.delete(entry.key);
      return null;
    });

  emitInFlight.set(entry.key, promise);
  return promise;
}

/**
 * Returns the cached collector artwork URL synchronously. If not yet loaded,
 * kicks off the lazy per-theme import so subscribers update on resolution.
 */
export function getThemeCollectorArtUrl(themeId) {
  const entry = resolveArtLoader(themeId);
  if (!entry) return null;
  if (artUrlCache.has(entry.key)) return artUrlCache.get(entry.key);
  loadThemeCollectorArtUrl(themeId);
  return null;
}

/**
 * Returns the cached emission map URL synchronously. If not yet loaded,
 * kicks off the lazy per-theme import so subscribers update on resolution.
 */
export function getThemeCollectorEmissionUrl(themeId) {
  const entry = resolveEmitLoader(themeId);
  if (!entry) return null;
  if (emitUrlCache.has(entry.key)) return emitUrlCache.get(entry.key);
  loadThemeCollectorEmissionUrl(themeId);
  return null;
}

/**
 * Loads and decodes both collector plate & pixel-exact emission map off-thread so theme switching
 * paints immediately without blank image flash or main-thread decode stutter.
 */
export function preloadThemeArtAssets(themeId) {
  return Promise.all([
    loadThemeCollectorArtUrl(themeId),
    loadThemeCollectorEmissionUrl(themeId)
  ]).then((urls) => {
    for (const url of urls) {
      decodeImageAsync(url);
    }
    return urls;
  });
}
