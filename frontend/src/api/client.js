import axios from 'axios';
import { coordinatedRefresh, invalidateAuthSession } from './authRefreshCoordinator.js';
import { performRefreshSession } from './authSessionRefresh.js';

export const api = axios.create({
  baseURL: '/api',
  withCredentials: true
});

export function getStoredRefreshToken() {
  return localStorage.getItem('refreshToken');
}

export function setStoredRefreshToken(token) {
  if (token) {
    localStorage.setItem('refreshToken', token);
  } else {
    localStorage.removeItem('refreshToken');
  }
}

export function setAuthToken(token) {
  if (token) {
    api.defaults.headers.common.Authorization = `Bearer ${token}`;
  } else {
    delete api.defaults.headers.common.Authorization;
  }
}

function applyRefreshedSession({ accessToken }) {
  setAuthToken(accessToken);
  localStorage.setItem('accessToken', accessToken);
}

export function clearClientSession({ redirect = true } = {}) {
  invalidateAuthSession();
  setAuthToken(null);
  localStorage.removeItem('accessToken');
  setStoredRefreshToken(null);
  if (redirect && window.location.pathname !== '/login') {
    window.location.href = '/login';
  }
}

async function runCoordinatedRefresh() {
  const data = await coordinatedRefresh(performRefreshSession);
  applyRefreshedSession(data);
  return data.accessToken;
}

api.interceptors.response.use(
  (response) => response,
  async (error) => {
    const originalRequest = error.config;

    if (error.response?.status === 401 && !originalRequest._retry) {
      if (
        originalRequest.url?.includes('/auth/refresh') ||
        originalRequest.url?.includes('/auth/login')
      ) {
        return Promise.reject(error);
      }

      originalRequest._retry = true;

      try {
        const accessToken = await runCoordinatedRefresh();
        originalRequest.headers.Authorization = `Bearer ${accessToken}`;
        return api(originalRequest);
      } catch (refreshError) {
        if (refreshError.response?.status === 429) {
          console.warn('Rate limited on refresh, will retry later');
          return Promise.reject(refreshError);
        }

        clearClientSession({ redirect: true });
        return Promise.reject(refreshError);
      }
    }

    return Promise.reject(error);
  }
);