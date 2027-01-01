import { identityHash } from './auth.ts';
import type { Db } from './db.ts';

/** Deletes the account and its reports, and stops the same sign-in from coming back. */
export const banUser = (db: Db, id: string) =>
  db.tx(async (q) => {
    const [u] = await q.query('select google_sub, apple_sub from users where id = $1', [id]);
    if (!u) return false;
    for (const [provider, sub] of [['google', u.google_sub], ['apple', u.apple_sub]]) {
      if (sub) await q.query('insert into bans values ($1) on conflict do nothing', [identityHash(provider, sub)]);
    }
    await q.query('delete from reports where target = $1', [id]);
    await q.query('delete from users where id = $1', [id]);
    return true;
  });
