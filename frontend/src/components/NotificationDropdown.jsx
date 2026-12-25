import { useState, useEffect, useRef, useCallback } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import { notificationAPI } from '../api/endpoints';
import { useLanguage } from '../contexts/useLanguage';

const NOTIFICATION_POLL_INTERVAL_MS = 30000;
const NOTIFICATION_MIN_REFETCH_GAP_MS = 5000;

export default function NotificationDropdown() {
  const [isOpen, setIsOpen] = useState(false);
  const [notifications, setNotifications] = useState([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [notifPage, setNotifPage] = useState(1);
  const [nextCursor, setNextCursor] = useState('');
  const [hasMore, setHasMore] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [loading, setLoading] = useState(false);
  const dropdownRef = useRef(null);
  const mutationVersionRef = useRef(0);
  const lastFetchAtRef = useRef(0);
  const isFetchingRef = useRef(false);
  const navigate = useNavigate();
  const location = useLocation();
  const { locale, tr } = useLanguage();

  const fetchNotifications = useCallback(async ({ force = false } = {}) => {
    if (isFetchingRef.current) return;
    const now = Date.now();
    if (!force && now - lastFetchAtRef.current < NOTIFICATION_MIN_REFETCH_GAP_MS) {
      return;
    }
    isFetchingRef.current = true;
    lastFetchAtRef.current = now;
    const startVersion = mutationVersionRef.current;
    try {
      const { data } = await notificationAPI.getAll({ page: 1, page_size: 20 });
      if (mutationVersionRef.current !== startVersion) return;
      const fresh = data.notifications || [];
      const pagination = data.pagination || {};
      const nextTotalPages = pagination.total_pages || 1;
      setNotifications(fresh);
      setUnreadCount(data.unread_count || 0);
      setNotifPage(1);
      setNextCursor(pagination.next_cursor || '');
      setHasMore(
        typeof pagination.has_more === 'boolean'
          ? pagination.has_more
          : 1 < nextTotalPages
      );
    } catch {
      // Keep previous state when background polling fails.
    } finally {
      isFetchingRef.current = false;
    }
  }, []);

  const handleLoadMore = async (e) => {
    e.stopPropagation();
    if (loadingMore || !hasMore) return;
    const nextPage = notifPage + 1;
    setLoadingMore(true);
    try {
      const params = nextCursor
        ? { cursor: nextCursor, page_size: 20 }
        : { page: nextPage, page_size: 20 };
      const { data } = await notificationAPI.getAll(params);
      const extra = data.notifications || [];
      const pagination = data.pagination || {};
      setNotifications((prev) => {
        const seen = new Set(prev.map((n) => n.id));
        const merged = [...prev];
        extra.forEach((n) => {
          if (!seen.has(n.id)) merged.push(n);
        });
        return merged;
      });
      setNextCursor(pagination.next_cursor || '');
      if (typeof pagination.has_more === 'boolean') {
        setHasMore(pagination.has_more);
      } else {
        setHasMore(nextPage < (pagination.total_pages || 1));
      }
      if (!nextCursor) {
        setNotifPage(nextPage);
      }
    } catch {
      // Ignore load-more errors
    } finally {
      setLoadingMore(false);
    }
  };

  useEffect(() => {
    let active = true;
    Promise.resolve().then(() => {
      if (active) {
        fetchNotifications({ force: true });
      }
    });
    const interval = setInterval(() => {
      if (!document.hidden) {
        fetchNotifications();
      }
    }, NOTIFICATION_POLL_INTERVAL_MS);

    const handleVisibilityChange = () => {
      if (!document.hidden) {
        fetchNotifications();
      }
    };

    const handleSSE = (event) => {
      const detail = event?.detail;
      if (!detail || detail.type !== 'notification') return;
      const incoming = detail.data;
      if (!incoming || !incoming.id) {
        fetchNotifications({ force: true });
        return;
      }
      mutationVersionRef.current += 1;
      setNotifications((prev) => {
        if (prev.some((n) => n.id === incoming.id)) return prev;
        return [incoming, ...prev];
      });
      if (!incoming.is_read) {
        setUnreadCount((c) => c + 1);
      }
    };

    document.addEventListener('visibilitychange', handleVisibilityChange);
    window.addEventListener('app:sse', handleSSE);
    return () => {
      active = false;
      clearInterval(interval);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      window.removeEventListener('app:sse', handleSSE);
    };
  }, [fetchNotifications]);

  useEffect(() => {
    const handleClickOutside = (e) => {
      if (dropdownRef.current && !dropdownRef.current.contains(e.target)) {
        setIsOpen(false);
      }
    };
    const handleEscape = (e) => {
      if (e.key === 'Escape') setIsOpen(false);
    };

    if (isOpen) {
      document.addEventListener('mousedown', handleClickOutside);
      document.addEventListener('keydown', handleEscape);
    }
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleEscape);
    };
  }, [isOpen]);

  const handleToggle = () => {
    if (!isOpen) {
      fetchNotifications({ force: true });
    }
    setIsOpen((prev) => !prev);
  };

  const handleMarkAsRead = async (id, isRead) => {
    if (isRead) return;
    mutationVersionRef.current += 1;
    try {
      await notificationAPI.markAsRead(id);
      setNotifications((prev) =>
        prev.map((n) => (n.id === id ? { ...n, is_read: true } : n))
      );
      setUnreadCount((c) => Math.max(0, c - 1));
    } catch {
      // Ignore
    }
  };

  const handleItemClick = async (item) => {
    if (!item.is_read) {
      await handleMarkAsRead(item.id, false);
    }
    setIsOpen(false);
    if (item.target_url) {
      let target = item.target_url;
      // Defensive compatibility for legacy force-submit links (/student/result/:id -> /student/attempts/:id/result)
      target = target.replace(/^\/student\/result\/(\d+)$/, '/student/attempts/$1/result');
      if (target.startsWith('/teacher/exams/') && !target.includes('?') && /phúc khảo|appeal/i.test(`${item.title} ${item.message}`)) {
        target = `${target}?tab=appeals`;
      }
      const currentFull = `${location.pathname}${location.search}`;
      const targetPath = target.split('?')[0];
      if (currentFull === target) {
        window.dispatchEvent(new CustomEvent('app:refresh-route', { detail: target }));
      } else {
        navigate(target);
        if (targetPath === location.pathname) {
          window.dispatchEvent(new CustomEvent('app:refresh-route', { detail: target }));
        }
      }
    }
  };

  const handleMarkAllAsRead = async () => {
    setLoading(true);
    mutationVersionRef.current += 1;
    try {
      await notificationAPI.markAllAsRead();
      setNotifications((prev) => prev.map((n) => ({ ...n, is_read: true })));
      setUnreadCount(0);
    } catch {
      // Ignore
    } finally {
      setLoading(false);
    }
  };

  const handleDeleteNotification = async (e, id) => {
    e.stopPropagation();
    mutationVersionRef.current += 1;
    try {
      await notificationAPI.delete(id);
      const target = notifications.find((n) => n.id === id);
      setNotifications((prev) => prev.filter((n) => n.id !== id));
      if (target && !target.is_read) {
        setUnreadCount((c) => Math.max(0, c - 1));
      }
    } catch {
      // Ignore
    }
  };

  const handleClearRead = async (e) => {
    e.stopPropagation();
    mutationVersionRef.current += 1;
    try {
      await notificationAPI.clearRead();
      setNotifications((prev) => prev.filter((n) => !n.is_read));
    } catch {
      // Ignore
    }
  };

  const hasReadNotifications = notifications.some((n) => n.is_read);

  return (
    <div className="relative" ref={dropdownRef}>
      <button
        type="button"
        onClick={handleToggle}
        className="relative flex items-center gap-1.5 px-2 sm:px-2.5 py-1.5 rounded-lg text-xs font-semibold text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
        aria-label={tr('Xem thông báo', 'View notifications')}
        aria-expanded={isOpen}
      >
        <svg className="w-4 h-4 sm:hidden flex-shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
          <path strokeLinecap="round" strokeLinejoin="round" d="M14.857 17.082a23.848 23.848 0 005.454-1.31A8.967 8.967 0 0118 9.75v-.7V9A6 6 0 006 9v.75a8.967 8.967 0 01-2.312 6.022c1.733.64 3.56 1.085 5.455 1.31m5.714 0a24.255 24.255 0 01-5.714 0m5.714 0a3 3 0 11-5.714 0" />
        </svg>
        <span className="hidden sm:inline">{tr('Thông báo', 'Notifications')}</span>
        {unreadCount > 0 && (
          <span className="bg-rose-600 text-white text-[10px] leading-tight font-bold px-1.5 py-0.5 rounded-full min-w-4 text-center">
            {unreadCount > 99 ? '99+' : unreadCount}
          </span>
        )}
      </button>

      {isOpen && (
        <div className="absolute right-0 mt-2 w-[min(calc(100vw-1.5rem),22rem)] sm:w-96 rounded-xl bg-white dark:bg-slate-900 shadow-xl border border-slate-200 dark:border-slate-800 py-2 z-50 text-slate-900 dark:text-slate-100">
          <div className="flex items-center justify-between px-4 py-2 border-b border-slate-100 dark:border-slate-800">
            <div className="flex items-center gap-2">
              <span className="text-xs font-bold text-slate-900 dark:text-slate-100">
                {tr('Thông báo hệ thống', 'System Notifications')}
              </span>
              {unreadCount > 0 && (
                <span className="text-[10px] bg-blue-50 text-blue-700 dark:bg-blue-950 dark:text-blue-300 font-semibold px-2 py-0.5 rounded">
                  {unreadCount} {tr('mới', 'new')}
                </span>
              )}
            </div>
            <div className="flex items-center gap-2">
              {unreadCount > 0 && (
                <button
                  type="button"
                  onClick={handleMarkAllAsRead}
                  disabled={loading}
                  className="text-xs text-blue-600 dark:text-blue-400 hover:text-blue-800 font-medium hover:underline disabled:opacity-50"
                >
                  {tr('Đọc hết', 'Mark all read')}
                </button>
              )}
              {hasReadNotifications && (
                <button
                  type="button"
                  onClick={handleClearRead}
                  className="text-xs text-slate-500 dark:text-slate-400 hover:text-rose-600 font-medium hover:underline"
                  title={tr('Xóa tất cả thông báo đã đọc', 'Clear all read notifications')}
                >
                  {tr('Xóa đã đọc', 'Clear read')}
                </button>
              )}
            </div>
          </div>

          <div className="max-h-80 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800">
            {notifications.length === 0 ? (
              <div className="py-8 text-center text-xs text-slate-500 dark:text-slate-400 px-4">
                {tr('Không có thông báo nào.', 'No notifications yet.')}
              </div>
            ) : (
              notifications.map((item) => (
                <div
                  key={item.id}
                  onClick={() => handleItemClick(item)}
                  className={`group relative p-3.5 transition-colors cursor-pointer ${
                    item.is_read
                      ? 'bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800/60'
                      : 'bg-blue-50/40 dark:bg-blue-950/30 hover:bg-blue-50/70 dark:hover:bg-blue-950/50 border-l-2 border-blue-600'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <p className={`text-xs font-semibold leading-snug pr-6 ${item.is_read ? 'text-slate-800 dark:text-slate-200' : 'text-slate-900 dark:text-slate-100'}`}>
                      {!item.is_read && (
                        <span className="inline-block w-1.5 h-1.5 rounded-full bg-blue-600 mr-1.5 align-middle" />
                      )}
                      {item.title}
                    </p>
                    <button
                      type="button"
                      onClick={(e) => handleDeleteNotification(e, item.id)}
                      className="absolute top-3 right-3 text-slate-400 hover:text-rose-600 p-1 rounded hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
                      title={tr('Xóa thông báo này', 'Delete this notification')}
                      aria-label={tr('Xóa thông báo này', 'Delete this notification')}
                    >
                      <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                      </svg>
                    </button>
                  </div>
                  <p className="text-xs text-slate-600 dark:text-slate-400 mt-1 leading-relaxed">
                    {item.message}
                  </p>
                  <div className="flex items-center justify-between text-[10px] text-slate-400 dark:text-slate-500 mt-1.5">
                    <span>
                      {new Date(item.created_at).toLocaleTimeString(locale, { hour: '2-digit', minute: '2-digit' })}{' '}
                      - {new Date(item.created_at).toLocaleDateString(locale)}
                    </span>
                    {item.target_url && (
                      <span className="text-blue-600 dark:text-blue-400 group-hover:underline">
                        {tr('Xem chi tiết', 'View details')}
                      </span>
                    )}
                  </div>
                </div>
              ))
            )}
          </div>
          {hasMore && (
            <div className="border-t border-slate-100 dark:border-slate-800 px-4 py-2 text-center">
              <button
                type="button"
                onClick={handleLoadMore}
                disabled={loadingMore}
                className="text-xs font-medium text-blue-600 dark:text-blue-400 hover:underline disabled:opacity-50"
              >
                {loadingMore ? tr('Đang tải...', 'Loading...') : tr('Tải thêm thông báo', 'Load more notifications')}
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
