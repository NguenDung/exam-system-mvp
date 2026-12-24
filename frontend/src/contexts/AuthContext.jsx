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
  const [hasToken, setHasToken] = useState(() => Boolean(localStorage.getItem('token')));
  const lastSyncAtRef = useRef(0);

  const login = useCallback((token, userData) => {
    localStorage.setItem('token', token);
    localStorage.setItem('user', JSON.stringify(userData));
    lastSyncAtRef.current = Date.now();
    setHasToken(true);
    setUser(userData);
  }, []);

  const updateUser = useCallback((userData) => {
    localStorage.setItem('user', JSON.stringify(userData));
    setUser(userData);
  }, []);

  const logout = useCallback(() => {
    authAPI.logout().catch(() => {});
    localStorage.removeItem('token');
    localStorage.removeItem('user');
    setHasToken(false);
    setUser(null);
  }, []);

  const syncProfile = useCallback((force = false) => {
    const token = localStorage.getItem('token');
    if (!token) return;
    const now = Date.now();
    if (!force && now - lastSyncAtRef.current < 3000) return;
    lastSyncAtRef.current = now;
    profileAPI
      .getProfile()
      .then(({ data }) => {
        if (data?.user) {
          localStorage.setItem('user', JSON.stringify(data.user));
          setHasToken(true);
          setUser(data.user);
        }
      })
      .catch(() => {
        // 401/AUTH_SESSION_REVOKED is handled globally by the axios interceptor.
      });
  }, []);

  useEffect(() => {
    const handleForcedLogout = () => {
      setHasToken(false);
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

  useEffect(() => {
    const token = hasToken ? localStorage.getItem('token') : '';
    if (user && token) {
      startEventStream(token);
    } else {
      stopEventStream();
    }
    return () => {
      stopEventStream();
    };
  }, [user, hasToken]);

  return (
    <AuthContext.Provider value={{ user, login, logout, updateUser, isAuthenticated: Boolean(user && hasToken) }}>
      {children}
    </AuthContext.Provider>
  );
}
