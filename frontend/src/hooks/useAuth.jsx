import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState
} from 'react';
import {
  api,
  clearClientSession,
  setAuthToken,
  setStoredRefreshToken
} from '../api/client.js';
import { coordinatedRefresh, invalidateAuthSession, subscribeSessionRefresh } from '../api/authRefreshCoordinator.js';
import { performRefreshSession } from '../api/authSessionRefresh.js';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const value = useProvideAuth();
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  return useContext(AuthContext);
}

function applySessionData({ user, accessToken, refreshToken }, setters) {
  const { setUser, setToken } = setters;
  setUser(user);
  setToken(accessToken);
  setAuthToken(accessToken);
  localStorage.setItem('accessToken', accessToken);
  if (refreshToken) {
    setStoredRefreshToken(refreshToken);
  }
}

function useProvideAuth() {
  const [user, setUser] = useState(null);
  const [token, setToken] = useState(() => {
    const stored = localStorage.getItem('accessToken');
    if (stored) {
      setAuthToken(stored);
      return stored;
    }
    return '';
  });
  const [loading, setLoading] = useState(false);
  const [initializing, setInitializing] = useState(true);
  const [error, setError] = useState('');

  const refresh = useCallback(async () => {
    const data = await coordinatedRefresh(performRefreshSession);
    applySessionData(data, { setUser, setToken });
    return data;
  }, []);

  const login = useCallback(async (username, password) => {
    setLoading(true);
    setError('');
    invalidateAuthSession();
    try {
      const res = await api.post('/auth/login', { username, password });
      applySessionData(
        {
          user: res.data.user,
          accessToken: res.data.accessToken,
          refreshToken: res.data.refreshToken
        },
        { setUser, setToken }
      );
    } catch (err) {
      console.error('Login error:', err);
      const errorMessage =
        err.response?.data?.message ||
        err.message ||
        'Login failed. Please check your username and password.';
      setError(errorMessage);
      setUser(null);
    } finally {
      setLoading(false);
    }
  }, []);

  const logout = useCallback(async () => {
    try {
      await api.post('/auth/logout');
    } catch {
      // Ignore logout errors
    }
    invalidateAuthSession();
    setUser(null);
    setToken('');
    setAuthToken(null);
    localStorage.removeItem('accessToken');
    setStoredRefreshToken(null);
  }, []);

  useEffect(() => {
    return subscribeSessionRefresh((data) => {
      if (data?.accessToken) {
        applySessionData(
          {
            user: data.user,
            accessToken: data.accessToken,
            refreshToken: data.refreshToken
          },
          { setUser, setToken }
        );
      }
    });
  }, []);

  useEffect(() => {
    let cancelled = false;

    const initAuth = async () => {
      setInitializing(true);
      const storedToken = localStorage.getItem('accessToken');
      const storedRefreshToken = localStorage.getItem('refreshToken');

      if (storedToken && storedRefreshToken) {
        setAuthToken(storedToken);
        try {
          await refresh();
        } catch {
          if (!cancelled) {
            clearClientSession({ redirect: false });
            setUser(null);
            setToken('');
          }
        }
      } else if (storedToken) {
        localStorage.removeItem('accessToken');
        setAuthToken(null);
        setToken('');
      }

      if (!cancelled) {
        setInitializing(false);
      }
    };

    initAuth();
    return () => {
      cancelled = true;
    };
  }, [refresh]);

  return useMemo(
    () => ({ user, token, login, logout, refresh, loading, initializing, error }),
    [user, token, login, logout, refresh, loading, initializing, error]
  );
}