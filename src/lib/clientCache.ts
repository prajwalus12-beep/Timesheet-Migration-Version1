const DEFAULT_TTL_MS = 60_000;

interface CacheEntry<T> {
  expiresAt: number;
  data: T;
}

const stores = new Map<string, Map<string, CacheEntry<unknown>>>();

function getStore(namespace: string): Map<string, CacheEntry<unknown>> {
  let store = stores.get(namespace);
  if (!store) {
    store = new Map();
    stores.set(namespace, store);
  }
  return store;
}

export function getClientCache<T>(namespace: string, key: string): T | null {
  const entry = getStore(namespace).get(key);
  if (!entry) return null;
  if (entry.expiresAt <= Date.now()) {
    getStore(namespace).delete(key);
    return null;
  }
  return entry.data as T;
}

export function setClientCache<T>(
  namespace: string,
  key: string,
  data: T,
  ttlMs: number = DEFAULT_TTL_MS
): void {
  getStore(namespace).set(key, { expiresAt: Date.now() + ttlMs, data });
}

export function clearClientCache(namespace?: string): void {
  if (namespace) {
    stores.delete(namespace);
  } else {
    stores.clear();
  }
}
