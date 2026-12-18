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
import { normalizeRole } from '../services/mockErpService.js';

const MOCK_USER_KEY = 'kam_mock_user_session';
const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const value = useProvideAuth();
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  return useContext(AuthContext);
}

function readMockUser() {
  try {
    const raw = localStorage.getItem(MOCK_USER_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

function writeMockUser(user) {
  try {
    if (user) localStorage.setItem(MOCK_USER_KEY, JSON.stringify(user));
    else localStorage.removeItem(MOCK_USER_KEY);
  } catch {
    // Ignore storage issues
  }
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

  /**
   * Authenticates against backend `/api/auth/login` when credentials exist.
   * For unbacked Stitch preview roles (`super_admin`, `sales`) or when the
   * backend server is unreachable (preview mode), establishes an explicit
   * isolated local mock session (`isMockSession: true`) without pretending
   * backend validation succeeded on invalid credentials when backend is online.
   */
  const login = useCallback(async (username, password, roleHint) => {
    setLoading(true);
    setError('');
    invalidateAuthSession();
    const normalizedHint = roleHint ? normalizeRole(roleHint) : '';

    // Roles not supported by backend schema (`super_admin`, `sales`) enter isolated preview mode when selected
    if (normalizedHint === 'super_admin' || normalizedHint === 'sales') {
      if (!String(username || '').trim() || !String(password || '').trim()) {
        setError('Please enter your Staff ID and password.');
        setLoading(false);
        return null;
      }
      const mockUser = {
        id: `mock-${normalizedHint}`,
        username: String(username).trim(),
        email: String(username).includes('@') ? String(username).trim() : `${normalizedHint}@kamseafoods.com`,
        role: normalizedHint,
        isMockSession: true
      };
      writeMockUser(mockUser);
      setUser(mockUser);
      setToken('mock-preview-token');
      setLoading(false);
      return mockUser;
    }

    try {
      const res = await api.post('/auth/login', { username, password });
      writeMockUser(null);
      const loggedUser = res.data.user;
      applySessionData(
        {
          user: loggedUser,
          accessToken: res.data.accessToken,
          refreshToken: res.data.refreshToken
        },
        { setUser, setToken }
      );
      return loggedUser;
    } catch (err) {
      // Network error / offline frontend preview -> allow isolated local demo session
      const status = err?.response?.status;
      if (!err.response || status >= 502) {
        if (!String(username || '').trim() || !String(password || '').trim()) {
          setError('Please enter your Staff ID and password.');
          return null;
        }
        const fallbackRole = normalizedHint || 'admin';
        const mockUser = {
          id: `mock-${fallbackRole}`,
          username: String(username).trim(),
          email: String(username).includes('@') ? String(username).trim() : `${fallbackRole}@kamseafoods.com`,
          role: fallbackRole,
          isMockSession: true
        };
        writeMockUser(mockUser);
        setUser(mockUser);
        setToken('mock-preview-token');
        return mockUser;
      }

      console.error('Login error:', err);
      const errorMessage =
        err.response?.data?.message ||
        err.message ||
        'Login failed. Please check your username and password.';
      setError(errorMessage);
      setUser(null);
      return null;
    } finally {
      setLoading(false);
    }
  }, []);

  const logout = useCallback(async () => {
    try {
      if (!readMockUser()) {
        await api.post('/auth/logout');
      }
    } catch {
      // Ignore logout errors
    }
    writeMockUser(null);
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
      const storedMock = readMockUser();
      if (storedMock) {
        if (!cancelled) {
          setUser(storedMock);
          setToken('mock-preview-token');
          setInitializing(false);
        }
        return;
      }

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
