/**
 * Single in-flight refresh for the whole app (useAuth + Axios interceptor).
 */

let refreshPromise = null;
let sessionGeneration = 0;

/** @type {Set<(data: { accessToken: string, user?: object, refreshToken?: string }) => void>} */
const sessionListeners = new Set();

export function subscribeSessionRefresh(listener) {
  sessionListeners.add(listener);
  return () => sessionListeners.delete(listener);
}

function notifySessionRefreshed(data) {
  sessionListeners.forEach((fn) => {
    try {
      fn(data);
    } catch (err) {
      console.error('Session refresh listener error:', err);
    }
  });
}

export function invalidateAuthSession() {
  sessionGeneration += 1;
  refreshPromise = null;
}

/**
 * @param {() => Promise<{ accessToken: string, user?: object, refreshToken?: string }>} performRefresh
 */
export async function coordinatedRefresh(performRefresh) {
  if (refreshPromise) {
    return refreshPromise;
  }

  const generationAtStart = sessionGeneration;

  refreshPromise = (async () => {
    try {
      const data = await performRefresh();
      if (generationAtStart !== sessionGeneration) {
        throw Object.assign(new Error('Session invalidated'), { code: 'SESSION_INVALIDATED' });
      }
      notifySessionRefreshed(data);
      return data;
    } finally {
      refreshPromise = null;
    }
  })();

  return refreshPromise;
}

export function isRefreshInFlight() {
  return refreshPromise != null;
}