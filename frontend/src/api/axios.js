import axios from 'axios';
import { getStoredLanguage } from '../i18n/storage';

export const AUTH_NOTICE_KEY = 'auth_notice';

// Tracks (serverTime - clientTime) in ms from backend X-Server-Time / Date headers
// so live exam status checks never drift when client and server clocks differ.
let serverClockOffsetMs = 0;

function syncServerClock(headers) {
  const raw = headers?.['x-server-time'] || headers?.['date'];
  if (!raw) return;
  const serverMs = Date.parse(raw);
  if (!Number.isNaN(serverMs)) {
    serverClockOffsetMs = serverMs - Date.now();
  }
}

export function getServerNowMs() {
  return Date.now() + serverClockOffsetMs;
}

export const API_BASE_URL =
  import.meta.env.VITE_API_URL || (import.meta.env.PROD ? '/api' : 'http://localhost:8081/api');

export function resolveMediaUrl(url) {
  const raw = String(url || '').trim();
  if (!raw) return '';
  if (raw.startsWith('/api/') && API_BASE_URL.startsWith('http')) {
    try {
      const origin = new URL(API_BASE_URL).origin;
      return `${origin}${raw}`;
    } catch {
      return raw;
    }
  }
  return raw;
}

const api = axios.create({
  baseURL: API_BASE_URL,
  withCredentials: true,
  headers: {
    'Content-Type': 'application/json',
    'Cache-Control': 'no-cache',
  },
  timeout: 15000,
});

// Single-flight promise to coalesce concurrent 401 silent refresh calls.
let activeRefreshPromise = null;

async function attemptSilentRefresh() {
  if (!activeRefreshPromise) {
    activeRefreshPromise = axios
      .post(
        `${API_BASE_URL}/auth/refresh`,
        {},
        {
          withCredentials: true,
          headers: { 'Accept-Language': getStoredLanguage() },
          timeout: 10000,
        }
      )
      .then((res) => {
        syncServerClock(res?.headers);
        const token = res?.data?.token;
        if (!token) throw new Error('missing refreshed token');
        localStorage.setItem('token', token);
        if (res?.data?.user) {
          localStorage.setItem('user', JSON.stringify(res.data.user));
        }
        window.dispatchEvent(new CustomEvent('app:auth-refresh'));
        return token;
      })
      .finally(() => {
        activeRefreshPromise = null;
      });
  }
  return activeRefreshPromise;
}

// Attach bearer JWT token and dynamic Accept-Language header on every request.
api.interceptors.request.use(
  (config) => {
    const token = localStorage.getItem('token');
    if (token) {
      config.headers.Authorization = `Bearer ${token}`;
    }
    if (!config.headers['Accept-Language']) {
      config.headers['Accept-Language'] = getStoredLanguage();
    }
    if (typeof FormData !== 'undefined' && config.data instanceof FormData) {
      delete config.headers['Content-Type'];
    }
    return config;
  },
  (error) => Promise.reject(error)
);

// Handle 401 session expiration / single-session revocation,
// and attach trace_id/request_id on 5xx responses to help users report server issues.
api.interceptors.response.use(
  (response) => {
    syncServerClock(response?.headers);
    return response;
  },
  (error) => {
    syncServerClock(error?.response?.headers);
    const payload = error.response?.data;
    const traceId =
      payload?.trace_id ||
      payload?.request_id ||
      error.response?.headers?.['x-trace-id'] ||
      error.response?.headers?.['x-request-id'];

    const isEn = getStoredLanguage() === 'en';

    if (error.response?.status >= 500 && payload && typeof payload === 'object') {
      const baseMsg =
        payload.error ||
        (isEn ? 'Internal server error. Please try again later.' : 'Lỗi hệ thống nội bộ. Vui lòng thử lại sau.');
      if (traceId && !String(baseMsg).includes(traceId)) {
        payload.error = isEn ? `${baseMsg} (Trace ID: ${traceId})` : `${baseMsg} (Mã tra cứu: ${traceId})`;
      }
    }

    if (error.response?.status === 403 && payload?.code === 'AUTH_INSUFFICIENT_ROLE') {
      window.dispatchEvent(new CustomEvent('app:auth-refresh'));
    }

    if (error.response?.status === 401) {
      const reqUrl = error.config?.url || '';
      const isAuthEndpoint =
        reqUrl.includes('/auth/login') ||
        reqUrl.includes('/auth/register') ||
        reqUrl.includes('/auth/refresh') ||
        reqUrl.includes('/auth/logout') ||
        reqUrl.includes('/auth/forgot-password') ||
        reqUrl.includes('/auth/reset-password') ||
        reqUrl.includes('/auth/sso/');

      if (
        !isAuthEndpoint &&
        !error.config?._retry &&
        payload?.code !== 'AUTH_SESSION_REVOKED' &&
        localStorage.getItem('token')
      ) {
        error.config._retry = true;
        return attemptSilentRefresh()
          .then((newToken) => {
            error.config.headers = error.config.headers || {};
            error.config.headers.Authorization = `Bearer ${newToken}`;
            return api(error.config);
          })
          .catch(() => {
            const notice =
              payload?.error ||
              (isEn
                ? 'Your session has expired. Please sign in again.'
                : 'Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.');
            try {
              sessionStorage.setItem(AUTH_NOTICE_KEY, notice);
            } catch {
              // Ignore storage quota errors
            }
            localStorage.removeItem('token');
            localStorage.removeItem('user');
            window.dispatchEvent(new CustomEvent('app:auth-logout', { detail: { code: payload?.code, notice } }));
            if (window.location.pathname !== '/login') {
              window.location.href = '/login';
            }
            return Promise.reject(error);
          });
      }

      if (!isAuthEndpoint) {
        const notice =
          payload?.code === 'AUTH_SESSION_REVOKED'
            ? (payload?.error ||
                (isEn
                  ? 'Your session has been revoked because you signed in on another device, changed your password, or your account role changed. Please sign in again.'
                  : 'Phiên đăng nhập đã hết hiệu lực do đăng nhập trên thiết bị khác, đổi mật khẩu hoặc thay đổi vai trò tài khoản. Vui lòng đăng nhập lại.'))
            : (payload?.error ||
                (isEn
                  ? 'Your session has expired. Please sign in again.'
                  : 'Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.'));
        try {
          sessionStorage.setItem(AUTH_NOTICE_KEY, notice);
        } catch {
          // Ignore storage quota errors
        }
        localStorage.removeItem('token');
        localStorage.removeItem('user');
        window.dispatchEvent(new CustomEvent('app:auth-logout', { detail: { code: payload?.code, notice } }));
        if (window.location.pathname !== '/login') {
          window.location.href = '/login';
        }
      }
    }
    return Promise.reject(error);
  }
);

export default api;
