type CacheEntry = {
  count: number;
  expiresAt: number;
};

const MAX_CACHE_ENTRIES = 5_000;
const unreadCache = new Map<string, CacheEntry>();

const DEFAULT_TTL_MS = 15_000;

export function getCachedUnreadCount(username: string): number | null {
  const key = username.toLowerCase();
  const entry = unreadCache.get(key);
  if (!entry) return null;

  if (entry.expiresAt <= Date.now()) {
    unreadCache.delete(key);
    return null;
  }

  return entry.count;
}

export function setCachedUnreadCount(username: string, count: number, ttlMs = DEFAULT_TTL_MS): void {
  const now = Date.now();
  const key = username.toLowerCase();
  if (unreadCache.size >= MAX_CACHE_ENTRIES && !unreadCache.has(key)) {
    for (const [k, v] of unreadCache) {
      if (v.expiresAt <= now) unreadCache.delete(k);
    }
    if (unreadCache.size >= MAX_CACHE_ENTRIES) {
      const oldest = unreadCache.keys().next().value;
      if (oldest !== undefined) unreadCache.delete(oldest);
    }
  }
  unreadCache.set(key, {
    count,
    expiresAt: now + ttlMs,
  });
}

export function invalidateUnreadCountCache(username: string): void {
  unreadCache.delete(username.toLowerCase());
}

export function invalidateUnreadCountCacheMany(usernames: string[]): void {
  for (const username of usernames) {
    invalidateUnreadCountCache(username);
  }
}
