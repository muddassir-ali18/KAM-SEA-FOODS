import axios from 'axios';

export const api = axios.create({
  baseURL: '/api',
  withCredentials: true
});

function getStoredRefreshToken() {
  return localStorage.getItem('refreshToken');
}

export function setStoredRefreshToken(token) {
  if (token) {
    localStorage.setItem('refreshToken', token);
  } else {
    localStorage.removeItem('refreshToken');
  }
}

async function refreshAccessToken() {
  const refreshToken = getStoredRefreshToken();
  const response = await axios.post('/api/auth/refresh', { refreshToken }, {
    withCredentials: true
  });
  return response.data;
}

let isRefreshing = false;
let failedQueue = [];

const processQueue = (error, token = null) => {
  failedQueue.forEach(prom => {
    if (error) {
      prom.reject(error);
    } else {
      prom.resolve(token);
    }
  });
  failedQueue = [];
};

export function setAuthToken(token) {
  if (token) {
    api.defaults.headers.common.Authorization = `Bearer ${token}`;
  } else {
    delete api.defaults.headers.common.Authorization;
  }
}

// Response interceptor to handle 401 errors and refresh tokens
api.interceptors.response.use(
  (response) => response,
  async (error) => {
    const originalRequest = error.config;

    // If error is 401 and we haven't tried to refresh yet
    if (error.response?.status === 401 && !originalRequest._retry) {
      if (originalRequest.url?.includes('/auth/refresh') || originalRequest.url?.includes('/auth/login')) {
        return Promise.reject(error);
      }
      if (isRefreshing) {
        // If already refreshing, queue this request
        return new Promise((resolve, reject) => {
          failedQueue.push({ resolve, reject });
        })
          .then(token => {
            originalRequest.headers.Authorization = `Bearer ${token}`;
            return api(originalRequest);
          })
          .catch(err => {
            return Promise.reject(err);
          });
      }

      originalRequest._retry = true;
      isRefreshing = true;

      try {
        const { accessToken } = await refreshAccessToken();
        
        setAuthToken(accessToken);
        localStorage.setItem('accessToken', accessToken);
        
        processQueue(null, accessToken);
        isRefreshing = false;

        // Retry the original request with new token
        originalRequest.headers.Authorization = `Bearer ${accessToken}`;
        return api(originalRequest);
      } catch (refreshError) {
        processQueue(refreshError, null);
        isRefreshing = false;
        
        // If refresh fails due to rate limit, wait a bit and don't redirect
        if (refreshError.response?.status === 429) {
          console.warn('Rate limited on refresh, will retry later');
          // Don't redirect on rate limit, just reject the request
          return Promise.reject(refreshError);
        }
        
        // If refresh fails, clear token and redirect to login
        setAuthToken(null);
        localStorage.removeItem('accessToken');
        setStoredRefreshToken(null);
        
        // Only redirect if we're not already on the login page
        if (window.location.pathname !== '/login') {
          window.location.href = '/login';
        }
        
        return Promise.reject(refreshError);
      }
    }

    return Promise.reject(error);
  }
);

