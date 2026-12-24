import { API_BASE_URL } from '../api/axios';

/**
 * Authenticated Server-Sent Events (SSE) singleton client using Fetch ReadableStream.
 * Uses the `Authorization: Bearer <token>` header (never leaking JWTs in query strings)
 * and broadcasts parsed events across the app via `window.dispatchEvent(new CustomEvent('app:sse', ...))`.
 */
let activeController = null;
let reconnectTimer = null;
let activeToken = '';

function parseSseBlock(block) {
  const lines = block.split(/\r?\n/);
  let eventType = 'message';
  const dataLines = [];
  for (const line of lines) {
    if (!line || line.startsWith(':')) continue;
    if (line.startsWith('event:')) {
      eventType = line.slice(6).trim() || 'message';
    } else if (line.startsWith('data:')) {
      dataLines.push(line.slice(5).trimStart());
    }
  }
  if (dataLines.length === 0) return null;
  const raw = dataLines.join('\n');
  let parsed = raw;
  try {
    parsed = JSON.parse(raw);
  } catch {
    // Plain text SSE data payload
  }
  return { type: eventType, data: parsed };
}

export function stopEventStream() {
  activeToken = '';
  if (reconnectTimer) {
    clearTimeout(reconnectTimer);
    reconnectTimer = null;
  }
  if (activeController) {
    activeController.abort();
    activeController = null;
  }
}

export function startEventStream(token) {
  const cleanToken = String(token || '').trim();
  if (!cleanToken) {
    stopEventStream();
    return;
  }
  if (activeToken === cleanToken && activeController) {
    return;
  }

  stopEventStream();
  activeToken = cleanToken;

  let backoffMs = 2000;

  const connect = async () => {
    if (!activeToken || activeToken !== cleanToken) return;
    const controller = new AbortController();
    activeController = controller;

    try {
      const resp = await fetch(`${API_BASE_URL}/events/stream`, {
        method: 'GET',
        headers: {
          Authorization: `Bearer ${cleanToken}`,
          Accept: 'text/event-stream',
        },
        cache: 'no-store',
        signal: controller.signal,
      });

      if (resp.status === 401 || resp.status === 403) {
        stopEventStream();
        return;
      }
      if (!resp.ok || !resp.body) {
        throw new Error(`SSE HTTP ${resp.status}`);
      }

      backoffMs = 2000;
      const reader = resp.body.getReader();
      const decoder = new TextDecoder('utf-8');
      let buffer = '';

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const parts = buffer.split(/\r?\n\r?\n/);
        buffer = parts.pop() || '';
        for (const block of parts) {
          const ev = parseSseBlock(block);
          if (ev) {
            window.dispatchEvent(new CustomEvent('app:sse', { detail: ev }));
          }
        }
      }
    } catch (err) {
      if (err?.name === 'AbortError' || activeToken !== cleanToken) {
        return;
      }
    }

    if (activeToken === cleanToken) {
      const delay = backoffMs;
      backoffMs = Math.min(backoffMs * 2, 15000);
      reconnectTimer = setTimeout(connect, delay);
    }
  };

  connect();
}
