import { useState, useCallback, useEffect, useRef } from 'react';
import { authAPI, profileAPI } from '../api/endpoints';
import { startEventStream, stopEventStream } from '../utils/sseClient';
import { AuthContext } from './useAuth';

export function AuthProvider({ children }) {
  const [user, setUser] = useState(() => {
    const token = localStorage.getItem('token');
    if (!token) {
      localStorage.removeItem('user');
      return null;
    }
    try {
      return JSON.parse(localStorage.getItem('user'));
    } catch {
      return null;
    }
  });
  const [token, setToken] = useState(() => localStorage.getItem('token') || '');
  const lastSyncAtRef = useRef(0);
  const lastUserJsonRef = useRef(localStorage.getItem('user') || '');

  const login = useCallback((nextToken, userData) => {
    const serialized = JSON.stringify(userData);
    localStorage.setItem('token', nextToken);
    localStorage.setItem('user', serialized);
    lastUserJsonRef.current = serialized;
    lastSyncAtRef.current = Date.now();
    setToken(nextToken);
    setUser(userData);
  }, []);

  const updateUser = useCallback((userData) => {
    const serialized = JSON.stringify(userData);
    localStorage.setItem('user', serialized);
    lastUserJsonRef.current = serialized;
    setUser(userData);
  }, []);

  const logout = useCallback(() => {
    authAPI.logout().catch(() => {});
    localStorage.removeItem('token');
    localStorage.removeItem('user');
    lastUserJsonRef.current = '';
    setToken('');
    setUser(null);
  }, []);

  const syncProfile = useCallback((force = false) => {
    const storedToken = localStorage.getItem('token') || '';
    if (!storedToken) return;
    const now = Date.now();
    if (!force && now - lastSyncAtRef.current < 3000) return;
    lastSyncAtRef.current = now;
    setToken((prev) => (prev === storedToken ? prev : storedToken));
    profileAPI
      .getProfile()
      .then(({ data }) => {
        if (data?.user) {
          const serialized = JSON.stringify(data.user);
          localStorage.setItem('user', serialized);
          if (serialized !== lastUserJsonRef.current) {
            lastUserJsonRef.current = serialized;
            setUser(data.user);
          }
        }
      })
      .catch(() => {
        // 401/AUTH_SESSION_REVOKED is handled globally by the axios interceptor.
      });
  }, []);

  useEffect(() => {
    const handleForcedLogout = () => {
      lastUserJsonRef.current = '';
      setToken('');
      setUser(null);
    };
    const handleRefresh = () => syncProfile(true);
    const handleFocus = () => syncProfile(false);
    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        syncProfile(false);
      }
    };

    window.addEventListener('app:auth-logout', handleForcedLogout);
    window.addEventListener('app:auth-refresh', handleRefresh);
    window.addEventListener('focus', handleFocus);
    document.addEventListener('visibilitychange', handleVisibility);
    return () => {
      window.removeEventListener('app:auth-logout', handleForcedLogout);
      window.removeEventListener('app:auth-refresh', handleRefresh);
      window.removeEventListener('focus', handleFocus);
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, [syncProfile]);

  useEffect(() => {
    syncProfile(true);
  }, [syncProfile]);

  const userId = user?.id || null;
  useEffect(() => {
    if (userId && token) {
      startEventStream(token);
    } else {
      stopEventStream();
    }
    return () => {
      stopEventStream();
    };
  }, [userId, token]);

  return (
    <AuthContext.Provider value={{ user, login, logout, updateUser, isAuthenticated: Boolean(user && token) }}>
      {children}
    </AuthContext.Provider>
  );
}
