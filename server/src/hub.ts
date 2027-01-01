import type { WebSocket } from 'ws';
import { userForToken } from './auth.ts';
import type { Db } from './db.ts';

interface Client { socket: WebSocket; userId: string; token: string; threadId: string | null; alive: boolean; reports: boolean }

/**
 * Open connections of this process. Running more than one server process needs a shared
 * channel between them (for example PostgreSQL LISTEN/NOTIFY); see the README.
 */
export class Hub {
  private clients = new Set<Client>();
  private timer: NodeJS.Timeout;
  private db: Db;

  constructor(db: Db) {
    this.db = db;
    this.timer = setInterval(() => void this.sweep().catch((e) => console.error('sweep failed', e)), 30_000);
    this.timer.unref();
  }

  accept(socket: WebSocket) {
    let client: Client | null = null;
    let greeting = false;
    const late = setTimeout(() => !client && socket.close(4401, 'sign in first'), 10_000);
    socket.on('error', () => socket.terminate());
    socket.on('pong', () => client && (client.alive = true));
    socket.on('close', () => {
      clearTimeout(late);
      if (client) this.clients.delete(client);
    });
    socket.on('message', async (raw) => {
      let m: any;
      try { m = JSON.parse(String(raw)); } catch { return; }
      if (!client) {
        if (greeting || typeof m?.token !== 'string') return;
        greeting = true;
        const user = await userForToken(this.db, m.token).catch(() => null);
        if (!user) return socket.close(4401, 'sign in first');
        if (socket.readyState !== socket.OPEN) return;
        client = { socket, userId: user.id, token: m.token, threadId: null, alive: true, reports: m.reports === true };
        this.clients.add(client);
        socket.send('{"type":"ready"}');
      } else if (m?.type === 'watch') {
        client.threadId = typeof m.threadId === 'string' ? m.threadId : null;
      }
    });
  }

  /** Sends to everyone who has the group open, except people in a block with the author. */
  async toThread(threadId: string, authorId: string, event: object) {
    const watching = [...this.clients].filter((c) => c.threadId === threadId);
    if (!watching.length) return;
    const rows = await this.db.query('select blocker, blocked from blocks where blocker = $1 or blocked = $1', [authorId]);
    const hidden = new Set(rows.flatMap((r) => [r.blocker, r.blocked]));
    hidden.delete(authorId);
    const data = JSON.stringify(event);
    for (const c of watching) if (!hidden.has(c.userId)) c.socket.send(data);
  }

  toUsers(ids: string[], event: object) {
    const data = JSON.stringify(event);
    for (const c of this.clients) if (ids.includes(c.userId)) c.socket.send(data);
  }

  /** Phone builds from before the reports page cannot read this event, so a client has to ask for it. */
  reported(ownerIds: string[]) {
    for (const c of this.clients) if (c.reports && ownerIds.includes(c.userId)) c.socket.send('{"type":"report"}');
  }

  disconnect(userId: string) {
    for (const c of this.clients) if (c.userId === userId) c.socket.close(4401, 'signed out');
  }

  /** Drops dead connections, and those whose session ended (sign-out, deletion or a ban). */
  private async sweep() {
    for (const c of this.clients) {
      if (!c.alive || !(await userForToken(this.db, c.token))) {
        c.socket.close(4401, 'signed out');
        if (!c.alive) c.socket.terminate();
        continue;
      }
      c.alive = false;
      c.socket.ping();
    }
  }

  close() {
    clearInterval(this.timer);
    for (const c of this.clients) c.socket.terminate();
  }
}
