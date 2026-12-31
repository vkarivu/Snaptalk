// npm run moderate                  lists the open reports
// npm run moderate -- ban <user>    deletes the account and stops it from signing up again
// npm run moderate -- dismiss <id>  closes a report without action
import { identityHash } from './auth.ts';
import { config } from './config.ts';
import { openDb } from './db.ts';

if (!config.databaseUrl) {
  console.error('Set DATABASE_URL first. The built-in development database cannot be opened by two programs at once.');
  process.exit(1);
}
const db = await openDb(config.databaseUrl, config.dataDir);
const [command = 'list', id] = process.argv.slice(2);
if (command === 'list') {
  const rows = await db.query(
    'select id as report, created_at, reason, target as "user", target_name, message_text from reports order by created_at',
  );
  console.log(rows.length ? rows : 'No open reports.');
} else if (command === 'ban' && id) {
  const done = await db.tx(async (q) => {
    const [u] = await q.query('select google_sub, apple_sub from users where id = $1', [id]);
    if (!u) return false;
    for (const [provider, sub] of [['google', u.google_sub], ['apple', u.apple_sub]]) {
      if (sub) await q.query('insert into bans values ($1) on conflict do nothing', [identityHash(provider, sub)]);
    }
    await q.query('delete from reports where target = $1', [id]);
    await q.query('delete from users where id = $1', [id]);
    return true;
  });
  console.log(done ? 'Account deleted and banned.' : 'No such user.');
} else if (command === 'dismiss' && id) {
  await db.query('delete from reports where id = $1', [id]);
  console.log('Report dismissed.');
} else {
  console.error('Use: list | ban <user> | dismiss <report>');
}
await db.close();
