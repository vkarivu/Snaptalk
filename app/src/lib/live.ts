import { getToken, server } from './api';
import type { LiveEvent } from './types';

type Listener = (e: LiveEvent) => void;
const listeners = new Set<Listener>();
let socket: WebSocket | null = null;
let ready = false;
let wanted = false;
let watching: string | null = null;
let attempt = 0;
let retry: ReturnType<typeof setTimeout> | undefined;

function open() {
  clearTimeout(retry);
  const token = getToken();
  if (!wanted || !token || socket) return;
  const ws = new WebSocket(server.replace(/^http/, 'ws') + '/api/live');
  socket = ws;
  ws.onopen = () => ws.send(JSON.stringify({ token, reports: true }));
  ws.onmessage = (e) => {
    const event = JSON.parse(String(e.data)) as LiveEvent;
    if (event.type === 'ready') {
      ready = true;
      attempt = 0;
      if (watching) ws.send(JSON.stringify({ type: 'watch', threadId: watching }));
    }
    listeners.forEach((l) => l(event));
  };
  ws.onclose = () => {
    if (socket !== ws) return;
    socket = null;
    ready = false;
    if (wanted) retry = setTimeout(open, Math.min(30_000, 1000 * 2 ** attempt++));
  };
}

export const live = {
  start() { wanted = true; attempt = 0; open(); },
  stop() {
    wanted = false;
    clearTimeout(retry);
    const ws = socket;
    socket = null;
    ready = false;
    ws?.close();
  },
  /** "ready" also fires after every reconnect, so listeners can load what they missed. */
  listen(fn: Listener) {
    listeners.add(fn);
    return () => { listeners.delete(fn); };
  },
  watch(threadId: string) {
    watching = threadId;
    if (ready) socket?.send(JSON.stringify({ type: 'watch', threadId }));
    return () => {
      if (watching !== threadId) return;
      watching = null;
      if (ready) socket?.send(JSON.stringify({ type: 'watch', threadId: null }));
    };
  },
};
