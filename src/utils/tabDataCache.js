const cacheStore = new Map();

export function getTabCache(key) {
  const entry = cacheStore.get(key);
  return entry ? entry.value : undefined;
}

export function setTabCache(key, value) {
  cacheStore.set(key, { value, updatedAt: Date.now() });
  return value;
}

export function patchTabCache(key, updater) {
  const prev = cacheStore.get(key)?.value;
  const next = typeof updater === 'function' ? updater(prev) : { ...(prev || {}), ...updater };
  cacheStore.set(key, { value: next, updatedAt: Date.now() });
  return next;
}

export function isTabCacheFresh(key, maxAgeMs = 15000) {
  const entry = cacheStore.get(key);
  return Boolean(entry && (Date.now() - entry.updatedAt) < maxAgeMs);
}
