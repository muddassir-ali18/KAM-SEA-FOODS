/**
 * Short-lived auth user cache — reduces User.findById on hot paths.
 * JWT is always verified first; cache max staleness = USER_CACHE_TTL_MS.
 */

const USER_CACHE_TTL_MS = Number(process.env.AUTH_USER_CACHE_TTL_MS) || 60_000;

/** @type {Map<string, { user: object, at: number }>} */
const cache = new Map();

let cacheHits = 0;
let cacheMisses = 0;

export function getAuthUserCacheStats() {
  return { hits: cacheHits, misses: cacheMisses, size: cache.size };
}

export function resetAuthUserCacheStats() {
  cacheHits = 0;
  cacheMisses = 0;
}

export function clearAuthUserCache(userId) {
  if (userId) {
    cache.delete(String(userId));
    return;
  }
  cache.clear();
  resetAuthUserCacheStats();
}

export function getAuthUserCacheTtlMs() {
  return USER_CACHE_TTL_MS;
}

export async function getAuthUserById(userId, findById) {
  const key = String(userId);
  const hit = cache.get(key);
  const now = Date.now();

  if (hit && now - hit.at < USER_CACHE_TTL_MS) {
    cacheHits += 1;
    return hit.user;
  }

  cacheMisses += 1;
  const user = await findById(userId);
  if (!user) {
    cache.delete(key);
    return null;
  }

  const snapshot = {
    _id: user._id,
    role: user.role,
    username: user.username,
    email: user.email
  };

  cache.set(key, { user: snapshot, at: now });
  return snapshot;
}