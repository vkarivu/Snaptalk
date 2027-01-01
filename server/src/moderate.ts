// npm run moderate                  lists the open reports
// npm run moderate -- ban <user>    deletes the account and stops it from signing up again
// npm run moderate -- dismiss <id>  closes a report without action
import { config } from './config.ts';
import { openDb } from './db.ts';
import { banUser } from './reports.ts';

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
  const done = await banUser(db, id, config);
  console.log(done ? 'Account deleted and banned.' : 'No such user.');
} else if (command === 'dismiss' && id) {
  await db.query('delete from reports where id = $1', [id]);
  console.log('Report dismissed.');
} else {
  console.error('Use: list | ban <user> | dismiss <report>');
}
await db.close();
