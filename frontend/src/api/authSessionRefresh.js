import axios from 'axios';

/**
 * Refresh session via cookie/body refresh token — uses raw axios to avoid interceptor loops.
 */
export async function performRefreshSession() {
  const refreshToken = localStorage.getItem('refreshToken');
  const response = await axios.post(
    '/api/auth/refresh',
    { refreshToken },
    { withCredentials: true }
  );
  return response.data;
}