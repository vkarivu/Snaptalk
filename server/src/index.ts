import { buildApp } from './app.ts';
import { config } from './config.ts';
import { openDb } from './db.ts';

const db = await openDb(config.databaseUrl, config.dataDir);
const { app, purge } = await buildApp(db, config);

const runPurge = () => purge().catch((e) => console.error('cleanup failed', e));
await runPurge();
const timer = setInterval(runPurge, 60_000);

for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.once(signal, async () => {
    clearInterval(timer);
    await app.close();
    await db.close();
    process.exit(0);
  });
}
await app.listen({ port: config.port, host: '0.0.0.0' });
console.log(`Snaptalk server on http://localhost:${config.port}${config.databaseUrl ? '' : ' (built-in development database)'}`);
