import { identityHash, revokeApple } from './auth.ts';
import type { Config } from './config.ts';
import type { Db } from './db.ts';

/** Deletes the account and its reports, and stops the same sign-in from coming back. */
export async function banUser(db: Db, id: string, config: Config): Promise<boolean> {
  const gone = await db.tx(async (q) => {
    const [u] = await q.query('select google_sub, apple_sub, apple_refresh, apple_client from users where id = $1', [id]);
    if (!u) return null;
    for (const [provider, sub] of [['google', u.google_sub], ['apple', u.apple_sub]]) {
      if (sub) await q.query('insert into bans values ($1) on conflict do nothing', [identityHash(provider, sub)]);
    }
    await q.query('delete from reports where target = $1', [id]);
    await q.query('delete from users where id = $1', [id]);
    return u;
  });
  if (gone) await revokeApple(gone, config);
  return !!gone;
}
