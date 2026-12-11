const DEFAULT_MAX_ENTRIES = 48;
const cacheStore = new Map();

function pruneIfNeeded(maxEntries = DEFAULT_MAX_ENTRIES) {
  while (cacheStore.size > maxEntries) {
    const oldestKey = cacheStore.keys().next().value;
    if (oldestKey === undefined) break;
    cacheStore.delete(oldestKey);
  }
}

export function getTabCache(key, maxAgeMs = 0) {
  const entry = cacheStore.get(key);
  if (!entry) return undefined;
  if (maxAgeMs > 0 && (Date.now() - entry.updatedAt) >= maxAgeMs) {
    cacheStore.delete(key);
    return undefined;
  }
  // Refresh LRU recency on hit
  cacheStore.delete(key);
  cacheStore.set(key, entry);
  return entry.value;
}

export function setTabCache(key, value) {
  if (cacheStore.has(key)) cacheStore.delete(key);
  cacheStore.set(key, { value, updatedAt: Date.now() });
  pruneIfNeeded();
  return value;
}

export function patchTabCache(key, updater) {
  const prev = cacheStore.get(key)?.value;
  const next = typeof updater === 'function' ? updater(prev) : { ...(prev || {}), ...updater };
  if (cacheStore.has(key)) cacheStore.delete(key);
  cacheStore.set(key, { value: next, updatedAt: Date.now() });
  pruneIfNeeded();
  return next;
}

export function isTabCacheFresh(key, maxAgeMs = 15000) {
  const entry = cacheStore.get(key);
  return Boolean(entry && (Date.now() - entry.updatedAt) < maxAgeMs);
}

export function invalidateTabCache(keyOrPrefix) {
  if (!keyOrPrefix) return;
  if (cacheStore.has(keyOrPrefix)) {
    cacheStore.delete(keyOrPrefix);
    return;
  }
  for (const k of Array.from(cacheStore.keys())) {
    if (String(k).startsWith(String(keyOrPrefix))) {
      cacheStore.delete(k);
    }
  }
}

export function clearTabCache() {
  cacheStore.clear();
}

export function getTabCacheStats() {
  return {
    size: cacheStore.size,
    maxEntries: DEFAULT_MAX_ENTRIES,
    keys: Array.from(cacheStore.keys())
  };
}
