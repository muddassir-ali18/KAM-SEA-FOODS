import { createContext, useContext, useEffect, useMemo, useState } from 'react';
import { api, setAuthToken, setStoredRefreshToken } from '../api/client.js';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const auth = useProvideAuth();
  const value = useMemo(() => auth, [auth]);
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  return useContext(AuthContext);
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
  const [error, setError] = useState('');

  const login = async (username, password) => {
    setLoading(true);
    setError('');
    try {
      const res = await api.post('/auth/login', { username, password });
      setUser(res.data.user);
      setToken(res.data.accessToken);
      setAuthToken(res.data.accessToken);
      localStorage.setItem('accessToken', res.data.accessToken);
      setStoredRefreshToken(res.data.refreshToken);
    } catch (err) {
      console.error('Login error:', err);
      const errorMessage = err.response?.data?.message || err.message || 'Login failed. Please check your username and password.';
      setError(errorMessage);
      // Clear user state on error
      setUser(null);
    } finally {
      setLoading(false);
    }
  };

  const refresh = async () => {
    try {
      const refreshToken = localStorage.getItem('refreshToken');
      const res = await api.post('/auth/refresh', { refreshToken });
      setUser(res.data.user);
      setToken(res.data.accessToken);
      setAuthToken(res.data.accessToken);
      localStorage.setItem('accessToken', res.data.accessToken);
      if (res.data.refreshToken) {
        setStoredRefreshToken(res.data.refreshToken);
      }
    } catch (err) {
      setUser(null);
      setToken('');
      setAuthToken(null);
      localStorage.removeItem('accessToken');
      setStoredRefreshToken(null);
    }
  };

  const logout = async () => {
    try {
      await api.post('/auth/logout');
    } catch (err) {
      // Ignore logout errors
    }
    setUser(null);
    setToken('');
    setAuthToken(null);
    localStorage.removeItem('accessToken');
    setStoredRefreshToken(null);
  };

  useEffect(() => {
    const initAuth = async () => {
      const storedToken = localStorage.getItem('accessToken');
      const storedRefreshToken = localStorage.getItem('refreshToken');
      if (storedToken && storedRefreshToken) {
        setAuthToken(storedToken);
        try {
          await refresh();
        } catch (err) {
          setUser(null);
          setToken('');
          setAuthToken(null);
          localStorage.removeItem('accessToken');
          setStoredRefreshToken(null);
        }
      } else if (storedToken) {
        localStorage.removeItem('accessToken');
        setAuthToken(null);
      }
    };
    initAuth();
  }, []);

  return { user, token, login, logout, loading, error };
}

