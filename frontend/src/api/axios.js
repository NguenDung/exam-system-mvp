import axios from 'axios';

const api = axios.create({
  baseURL: import.meta.env.VITE_API_URL || (import.meta.env.PROD ? '/api' : 'http://localhost:8081/api'),
  headers: { 'Content-Type': 'application/json' },
  timeout: 10000,
});

// Attach bearer JWT token from local storage.
api.interceptors.request.use(
  (config) => {
    const token = localStorage.getItem('token');
    if (token) {
      config.headers.Authorization = `Bearer ${token}`;
    }
    return config;
  },
  (error) => Promise.reject(error)
);

// Clear local session and redirect to login on 401 responses,
// and attach request_id on 5xx responses to help users report server issues.
api.interceptors.response.use(
  (response) => response,
  (error) => {
    const payload = error.response?.data;
    const reqId = payload?.request_id || error.response?.headers?.['x-request-id'];
    if (error.response?.status >= 500 && payload?.error && reqId && !String(payload.error).includes(reqId)) {
      payload.error = `${payload.error} (Mã tra cứu: ${reqId})`;
    }

    if (error.response?.status === 401) {
      const reqUrl = error.config?.url || '';
      if (!reqUrl.includes('/auth/login')) {
        localStorage.removeItem('token');
        localStorage.removeItem('user');
        window.location.href = '/login';
      }
    }
    return Promise.reject(error);
  }
);

export default api;
