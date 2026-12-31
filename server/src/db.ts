import { mkdirSync } from 'node:fs';
import { PGlite } from '@electric-sql/pglite';
import pg from 'pg';

export type Row = Record<string, any>;
export interface Queryable {
  query(sql: string, params?: unknown[]): Promise<Row[]>;
}
export interface Db extends Queryable {
  tx<T>(fn: (q: Queryable) => Promise<T>): Promise<T>;
  close(): Promise<void>;
}

const schema = `
create table if not exists users (
  id uuid primary key default gen_random_uuid(),
  google_sub text unique,
  apple_sub text unique,
  email text,
  name text not null,
  avatar_url text,
  avatar bytea,
  avatar_type text,
  avatar_version int not null default 0,
  registered boolean not null default false,
  lat double precision,
  lng double precision,
  located_at timestamptz,
  created_at timestamptz not null default now()
);
-- Only the answer is stored, never the birth date. Accounts from before the age check have to answer once.
alter table users add column if not exists adult boolean not null default false;
create table if not exists sessions (
  token_hash text primary key,
  user_id uuid not null references users on delete cascade,
  expires_at timestamptz not null
);
create index if not exists sessions_user on sessions (user_id);
create table if not exists threads (
  id uuid primary key default gen_random_uuid(),
  reason_key text not null,
  reason text not null,
  lat double precision not null,
  lng double precision not null,
  created_at timestamptz not null default now()
);
create index if not exists threads_reason on threads (reason_key);
-- lat and lng here are the approximate pin. The exact position is never written to a post.
create table if not exists posts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references users on delete cascade,
  thread_id uuid not null references threads on delete cascade,
  body text not null,
  search_text text not null,
  lat double precision not null,
  lng double precision not null,
  created_at timestamptz not null default now()
);
create index if not exists posts_created on posts (created_at);
create index if not exists posts_place on posts (lat, lng);
create index if not exists posts_thread on posts (thread_id);
create index if not exists posts_user on posts (user_id);
create table if not exists conversations (
  id uuid primary key default gen_random_uuid(),
  user_a uuid not null references users on delete cascade,
  user_b uuid not null references users on delete cascade,
  a_read_id bigint not null default 0,
  b_read_id bigint not null default 0,
  created_at timestamptz not null default now(),
  unique (user_a, user_b),
  check (user_a < user_b)
);
create index if not exists conversations_b on conversations (user_b);
create table if not exists messages (
  id bigint generated always as identity primary key,
  user_id uuid not null references users on delete cascade,
  thread_id uuid references threads on delete cascade,
  conversation_id uuid references conversations on delete cascade,
  post_id uuid references posts on delete cascade,
  body text not null,
  created_at timestamptz not null default now(),
  check ((thread_id is null) <> (conversation_id is null))
);
create index if not exists messages_thread on messages (thread_id, id);
create index if not exists messages_conversation on messages (conversation_id, id);
create index if not exists messages_created on messages (created_at);
create index if not exists messages_user on messages (user_id);
create index if not exists messages_post on messages (post_id);
create table if not exists blocks (
  blocker uuid not null references users on delete cascade,
  blocked uuid not null references users on delete cascade,
  created_at timestamptz not null default now(),
  primary key (blocker, blocked)
);
create index if not exists blocks_blocked on blocks (blocked);
create table if not exists reports (
  id uuid primary key default gen_random_uuid(),
  reporter uuid references users on delete set null,
  target uuid references users on delete set null,
  target_name text not null,
  message_text text,
  reason text not null,
  created_at timestamptz not null default now()
);
-- Stops a second try with another birth date. Rows are deleted after a day.
create table if not exists age_refusals (
  identity_hash text primary key,
  created_at timestamptz not null default now()
);
create table if not exists bans (
  identity_hash text primary key,
  created_at timestamptz not null default now()
);
`;

/** Real PostgreSQL when a URL is given, otherwise an embedded PostgreSQL that needs no install. */
export async function openDb(url: string | undefined, dataDir: string): Promise<Db> {
  if (url) {
    const pool = new pg.Pool({ connectionString: url });
    pool.on('error', (e) => console.error('database connection lost', e.message));
    const db: Db = {
      query: async (sql, params) => (await pool.query(sql, params)).rows,
      async tx(fn) {
        const client = await pool.connect();
        try {
          await client.query('begin');
          const out = await fn({ query: async (s, p) => (await client.query(s, p)).rows });
          await client.query('commit');
          return out;
        } catch (e) {
          await client.query('rollback').catch(() => {});
          throw e;
        } finally {
          client.release();
        }
      },
      close: () => pool.end(),
    };
    await pool.query(schema);
    return db;
  }
  if (dataDir !== 'memory://') mkdirSync(dataDir, { recursive: true });
  const lite = await PGlite.create(dataDir);
  await lite.exec(schema);
  return {
    query: async (sql, params) => (await lite.query<Row>(sql, params as any[])).rows,
    tx: (fn) =>
      lite.transaction((t) =>
        fn({ query: async (s, p) => (await t.query<Row>(s, p as any[])).rows }),
      ) as Promise<any>,
    close: () => lite.close(),
  };
}
