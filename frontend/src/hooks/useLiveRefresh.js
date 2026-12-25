import { useEffect, useRef } from 'react';

const DEFAULT_SSE_EVENTS = [
  'notification',
  'proctoring_update',
  'exam.results.updated',
  'attempt_extended',
  'attempt_force_submitted',
];

/**
 * Triggers a silent background data refresh whenever:
 *  - the browser tab regains focus or becomes visible,
 *  - a matching authenticated SSE event arrives on `window` (`app:sse`),
 *  - an in-app navigation/notification explicitly fires `app:live-refresh`,
 *  - or an optional gentle poll timer fires while the tab is visible.
 *
 * Throttled via `minIntervalMs` to avoid redundant bursts and uses a ref for `refreshFn`
 * so listeners never tear down on re-render.
 */
export function useLiveRefresh(
  refreshFn,
  {
    enabled = true,
    minIntervalMs = 2500,
    sseEvents = DEFAULT_SSE_EVENTS,
    refreshOnFocus = true,
    refreshOnVisibility = true,
    pollIntervalMs = 0,
  } = {}
) {
  const fnRef = useRef(refreshFn);
  const lastRunRef = useRef(0);
  const sseSetKey = Array.isArray(sseEvents) ? sseEvents.join('|') : '';

  useEffect(() => {
    fnRef.current = refreshFn;
  }, [refreshFn]);

  useEffect(() => {
    if (!enabled) return undefined;

    const allowedSse = sseSetKey ? new Set(sseSetKey.split('|')) : null;

    const trigger = (force = false) => {
      if (document.hidden) return;
      const now = Date.now();
      if (!force && now - lastRunRef.current < minIntervalMs) return;
      lastRunRef.current = now;
      try {
        fnRef.current?.();
      } catch {
        // Silent refresh should never crash the active screen
      }
    };

    const handleFocus = () => {
      if (refreshOnFocus) trigger(false);
    };
    const handleVisibility = () => {
      if (refreshOnVisibility && document.visibilityState === 'visible') {
        trigger(false);
      }
    };
    const handleSSE = (event) => {
      const evType = event?.detail?.type;
      if (!evType) return;
      if (!allowedSse || allowedSse.has(evType)) {
        trigger(false);
      }
    };
    const handleManualBroadcast = () => trigger(true);

    if (refreshOnFocus) window.addEventListener('focus', handleFocus);
    if (refreshOnVisibility) document.addEventListener('visibilitychange', handleVisibility);
    window.addEventListener('app:sse', handleSSE);
    window.addEventListener('app:live-refresh', handleManualBroadcast);
    window.addEventListener('app:refresh-route', handleManualBroadcast);

    let timerId = null;
    if (pollIntervalMs > 0) {
      timerId = window.setInterval(() => trigger(false), pollIntervalMs);
    }

    return () => {
      if (refreshOnFocus) window.removeEventListener('focus', handleFocus);
      if (refreshOnVisibility) document.removeEventListener('visibilitychange', handleVisibility);
      window.removeEventListener('app:sse', handleSSE);
      window.removeEventListener('app:live-refresh', handleManualBroadcast);
      window.removeEventListener('app:refresh-route', handleManualBroadcast);
      if (timerId !== null) window.clearInterval(timerId);
    };
  }, [enabled, minIntervalMs, sseSetKey, refreshOnFocus, refreshOnVisibility, pollIntervalMs]);
}

export function broadcastLiveRefresh() {
  window.dispatchEvent(new CustomEvent('app:live-refresh'));
}
