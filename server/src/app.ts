import { timingSafeEqual } from 'node:crypto';
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import cors from '@fastify/cors';
import rateLimit from '@fastify/rate-limit';
import fastifyStatic from '@fastify/static';
import websocket from '@fastify/websocket';
import Fastify, { type FastifyRequest } from 'fastify';
import { keepAppleToken, revokeApple, sha256, signIn, userForToken, verifyApple, verifyGoogle, type Identity } from './auth.ts';
import type { Config } from './config.ts';
import type { Db, Row } from './db.ts';
import { approximatePin, cellCenter, distanceMeters } from './geo.ts';
import { Hub } from './hub.ts';
import { banUser } from './reports.ts';
import { isObjectionable, normalize, reasonKey, searchText } from './text.ts';

declare module 'fastify' {
  interface FastifyRequest { user: Row; token: string }
}

class HttpError extends Error {
  statusCode: number;
  constructor(statusCode: number, message: string) {
    super(message);
    this.statusCode = statusCode;
  }
}

const text = (max: number) => ({ type: 'string', minLength: 1, maxLength: max });
const uuid = { type: 'string', format: 'uuid' };
const lat = { type: 'number', minimum: -90, maximum: 90 };
const lng = { type: 'number', minimum: -180, maximum: 180 };
const object = (properties: object, optional: string[] = []) => ({
  type: 'object',
  properties,
  required: Object.keys(properties).filter((k) => !optional.includes(k)),
  additionalProperties: false,
});
const idParam = { params: object({ id: uuid }) };
const page = { querystring: object({ before: { type: 'string', pattern: '^[0-9]{1,18}$' } }, ['before']) };
const PAGE = 100;

// Hides both directions: people I blocked and people who blocked me. $1 is always the viewer.
const notBlocked = (col: string) =>
  `not exists (select 1 from blocks b where (b.blocker = $1 and b.blocked = ${col}) or (b.blocked = $1 and b.blocker = ${col}))`;

export async function buildApp(db: Db, config: Config) {
  const app = Fastify({
    // Only the path is logged. A search carries the person's exact position and words in its query string.
    logger: config.production
      ? { level: 'info', serializers: { req: (r) => ({ method: r.method, url: r.url.split('?')[0] }) } }
      : false,
    trustProxy: config.trustProxy,
    bodyLimit: 64 * 1024,
  });
  const hub = new Hub(db);
  const life = `interval '${config.lifetimeHours} hours'`;
  const live = (col: string) => `${col} > now() - ${life}`;
  const lifeMs = config.lifetimeHours * 3600_000;

  await app.register(cors, {
    origin: config.production ? config.corsOrigins : true,
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'],
  });
  await app.register(rateLimit, {
    max: 300,
    timeWindow: '1 minute',
    keyGenerator: (req) => {
      const token = bearer(req);
      return token ? sha256(token) : req.ip;
    },
  });
  await app.register(websocket, { options: { maxPayload: 4096 } });

  app.setErrorHandler((err: any, req, reply) => {
    // The thread, post or person was deleted while the request was running.
    if (err.code === '23503') return reply.code(404).send({ error: 'This is no longer available.' });
    const status = err.statusCode ?? 500;
    if (status >= 500 && !(err instanceof HttpError)) {
      if (config.production) req.log.error(err);
      else console.error(err);
    }
    const message =
      err instanceof HttpError ? err.message
      : status >= 500 ? 'Something went wrong. Try again.'
      : status === 429 ? 'Too many requests. Wait a minute and try again.'
      : err.message;
    return reply.code(status).send({ error: message });
  });

  // ---- shapes sent to clients ----
  const publicUser = (u: Row, prefix = '') => {
    const id = u[prefix + 'id'];
    const version = u[prefix + 'avatar_version'];
    return {
      id,
      name: u[prefix + 'name'],
      avatar: version > 0 ? `/api/avatars/${id}?v=${version}` : (u[prefix + 'avatar_url'] ?? null),
    };
  };
  const USER_COLS = `u.id as u_id, u.name as u_name, u.avatar_url as u_avatar_url, u.avatar_version as u_avatar_version`;
  const expiry = (created: Date | string) => new Date(new Date(created).getTime() + lifeMs).toISOString();
  // Google has verified this address. Apple accounts do not count, because people can hide their address there.
  const isOwner = (u: Row) => !!config.ownerEmail && !!u.google_sub && u.email?.toLowerCase() === config.ownerEmail.toLowerCase();
  const me = (u: Row) => ({ ...publicUser(u), email: u.email, owner: isOwner(u), registered: u.registered, lat: u.lat, lng: u.lng });
  const message = (m: Row) => ({
    id: String(m.id),
    threadId: m.thread_id,
    conversationId: m.conversation_id,
    isPost: !!m.post_id,
    body: m.body,
    user: publicUser(m, 'u_'),
    createdAt: new Date(m.created_at).toISOString(),
    expiresAt: expiry(m.created_at),
  });

  const clean = (s: string) => {
    const t = s.replace(/[\u0000-\u0009\u000b-\u001f\u007f]/g, '').trim();
    if (!t) throw new HttpError(400, 'Write something first.');
    if (isObjectionable(t, config.blockedWords)) {
      throw new HttpError(422, 'This message breaks the community rules, so it was not sent.');
    }
    return t;
  };

  // ---- sign-in ----
  const authLimit = { rateLimit: { max: 20, timeWindow: '1 minute', keyGenerator: (r: FastifyRequest) => r.ip } };
  const finishSignIn = async (id: Identity) => {
    const s = await signIn(db, id);
    if (!s) throw new HttpError(403, 'This account was removed for breaking the community rules.');
    return { token: s.token, user: me(s.user) };
  };
  const verified = async (verify: Promise<Identity>) => {
    try {
      return await verify;
    } catch {
      throw new HttpError(401, 'We could not confirm that sign-in. Try again.');
    }
  };

  app.get('/api/config', async () => ({
    google: config.googleClientIds.length > 0,
    apple: config.appleAudiences.length > 0,
    devLogin: config.devLogin,
    review: !!config.reviewCode,
    contactEmail: config.contactEmail,
    groupRadiusMeters: config.groupRadiusMeters,
    lifetimeHours: config.lifetimeHours,
  }));
  app.get('/api/health', async () => {
    await db.query('select 1');
    return { ok: true };
  });

  const tokenBody = { body: object({ idToken: text(8192) }) };
  app.post<{ Body: { idToken: string } }>('/api/auth/google', { schema: tokenBody, config: authLimit }, async (req) => {
    // An empty audience would accept a Google token made for any other app.
    if (!config.googleClientIds.length) throw new HttpError(503, 'Google sign-in is not set up yet.');
    return finishSignIn(await verified(verifyGoogle(req.body.idToken, config)));
  });
  // Older apps do not send the code.
  const appleBody = { body: object({ idToken: text(8192), code: text(2048) }, ['code']) };
  app.post<{ Body: { idToken: string; code?: string } }>('/api/auth/apple', { schema: appleBody, config: authLimit }, async (req) => {
    if (!config.appleAudiences.length) throw new HttpError(503, 'Apple sign-in is not set up yet.');
    const id = await verified(verifyApple(req.body.idToken, config));
    const done = await finishSignIn(id);
    if (req.body.code && id.client) await keepAppleToken(db, done.user.id, id.client, req.body.code, config);
    return done;
  });
  if (config.reviewCode) {
    const expected = Buffer.from(sha256(config.reviewCode));
    const limit = { rateLimit: { ...authLimit.rateLimit, max: 5 } };
    app.post<{ Body: { code: string } }>('/api/auth/review', { schema: { body: object({ code: text(200) }) }, config: limit }, async (req) => {
      if (!timingSafeEqual(Buffer.from(sha256(req.body.code)), expected)) throw new HttpError(401, 'That code is not right.');
      return finishSignIn({ provider: 'google', sub: 'review:1', name: 'App Reviewer' });
    });
  }
  if (config.devLogin) {
    app.post<{ Body: { name: string } }>('/api/auth/dev', { schema: { body: object({ name: text(50) }) } }, async (req) =>
      finishSignIn({ provider: 'google', sub: `dev:${normalize(req.body.name)}`, name: req.body.name.trim() }),
    );
  }

  app.get<{ Params: { id: string } }>('/api/avatars/:id', { schema: idParam }, async (req, reply) => {
    const [u] = await db.query('select avatar, avatar_type from users where id = $1', [req.params.id]);
    if (!u?.avatar) throw new HttpError(404, 'No picture.');
    return reply
      .header('cache-control', 'public, max-age=86400')
      .header('x-content-type-options', 'nosniff')
      .type(u.avatar_type)
      .send(Buffer.from(u.avatar));
  });

  // ---- everything below needs a signed-in person ----
  await app.register(async (api) => {
    api.addHook('onRequest', async (req) => {
      const token = bearer(req);
      const user = token ? await userForToken(db, token) : null;
      if (!user) throw new HttpError(401, 'Sign in again to continue.');
      req.user = user;
      req.token = token!;
    });
    const registered = async (req: FastifyRequest) => {
      if (!req.user.registered) throw new HttpError(403, 'Finish your profile first.');
    };
    const writing = (max: number) => ({
      preHandler: registered,
      config: { rateLimit: { max, timeWindow: '1 minute' } },
    });

    api.post('/api/auth/sign-out', async (req, reply) => {
      await db.query('delete from sessions where token_hash = $1', [sha256(req.token)]);
      return reply.code(204).send();
    });

    api.get('/api/me', async (req) => me(req.user));
    api.patch<{ Body: { name: string } }>('/api/me', { schema: { body: object({ name: text(50) }) } }, async (req) => {
      const [u] = await db.query('update users set name = $2, registered = true where id = $1 returning *', [
        req.user.id, clean(req.body.name),
      ]);
      return me(u!);
    });
    api.put<{ Body: { lat: number; lng: number } }>('/api/me/location', { schema: { body: object({ lat, lng }) } }, async (req) => {
      const [u] = await db.query(
        'update users set lat = $2, lng = $3, located_at = now() where id = $1 returning *',
        [req.user.id, req.body.lat, req.body.lng],
      );
      return me(u!);
    });
    api.put<{ Body: { image: string } }>(
      '/api/me/avatar',
      { bodyLimit: 1024 * 1024, schema: { body: object({ image: { type: 'string', maxLength: 1_000_000 } }) } },
      async (req) => {
        const bytes = Buffer.from(req.body.image, 'base64');
        const type =
          bytes.subarray(0, 3).equals(Buffer.from([0xff, 0xd8, 0xff])) ? 'image/jpeg'
          : bytes.subarray(0, 4).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47])) ? 'image/png'
          : null;
        if (!type) throw new HttpError(400, 'Choose a JPEG or PNG picture.');
        const [u] = await db.query(
          'update users set avatar = $2, avatar_type = $3, avatar_version = avatar_version + 1 where id = $1 returning *',
          [req.user.id, bytes, type],
        );
        return me(u!);
      },
    );
    api.delete('/api/me', async (req, reply) => {
      await db.query('delete from users where id = $1', [req.user.id]);
      hub.disconnect(req.user.id);
      await revokeApple(req.user, config);
      return reply.code(204).send();
    });

    // ---- posts and groups ----
    api.post<{ Body: { reason: string; body?: string; lat: number; lng: number } }>(
      '/api/posts',
      { ...writing(6), schema: { body: object({ reason: text(80), body: { type: 'string', maxLength: 500 }, lat, lng }, ['body']) } },
      async (req, reply) => {
        const reason = clean(req.body.reason);
        const key = reasonKey(reason);
        if (!key) throw new HttpError(400, 'Use words to say why you are here.');
        const body = req.body.body?.trim() ? clean(req.body.body) : reason;
        const here = { lat: req.body.lat, lng: req.body.lng };
        const pin = approximatePin(here, req.user.id, config.pinSecret);

        const { row, threadId } = await db.tx(async (q) => {
          // 1: the cleanup job must not remove the group we are about to join.
          // 2: two people posting the same new reason at once must end up in one group.
          await q.query('select pg_advisory_xact_lock_shared(1)');
          await q.query('select pg_advisory_xact_lock(2, hashtext($1))', [key]);
          const candidates = await q.query(
            `select t.* from threads t where t.reason_key = $1
             and exists (select 1 from messages m where m.thread_id = t.id and ${live('m.created_at')})`,
            [key],
          );
          const nearest = candidates
            .map((t) => ({ t, d: distanceMeters(here, t as any) }))
            .filter((c) => c.d <= config.groupRadiusMeters)
            .sort((a, b) => a.d - b.d)[0]?.t;
          const center = cellCenter(here);
          const thread = nearest ?? (await q.query(
            'insert into threads (reason_key, reason, lat, lng) values ($1, $2, $3, $4) returning *',
            [key, key.charAt(0).toUpperCase() + key.slice(1), center.lat, center.lng],
          ))[0]!;
          const [post] = await q.query(
            `insert into posts (user_id, thread_id, body, search_text, lat, lng)
             values ($1, $2, $3, $4, $5, $6) returning id, created_at`,
            [req.user.id, thread.id, body, searchText(reason, body), pin.lat, pin.lng],
          );
          const [m] = await q.query(
            `insert into messages (user_id, thread_id, post_id, body, created_at) values ($1, $2, $3, $4, $5) returning *`,
            [req.user.id, thread.id, post!.id, body, post!.created_at],
          );
          return { row: m!, threadId: thread.id as string };
        });
        await hub.toThread(threadId, req.user.id, { type: 'message', message: message({ ...row, ...asAuthor(req.user) }) });
        return reply.code(201).send({ threadId, postId: row.post_id });
      },
    );
    api.get('/api/me/posts', async (req) =>
      (await db.query(
        `select p.id, p.body, p.thread_id, p.created_at, t.reason from posts p join threads t on t.id = p.thread_id
         where p.user_id = $1 and ${live('p.created_at')} order by p.created_at desc`,
        [req.user.id],
      )).map((p) => ({ id: p.id, body: p.body, reason: p.reason, threadId: p.thread_id, expiresAt: expiry(p.created_at) })),
    );
    api.delete<{ Params: { id: string } }>('/api/posts/:id', { schema: idParam }, async (req, reply) => {
      const gone = await db.tx(async (q) => {
        const [m] = await q.query('select id, thread_id from messages where post_id = $1 and user_id = $2', [req.params.id, req.user.id]);
        await q.query('delete from posts where id = $1 and user_id = $2', [req.params.id, req.user.id]);
        return m;
      });
      if (gone) await hub.toThread(gone.thread_id, req.user.id, { type: 'deleted', messageId: String(gone.id) });
      return reply.code(204).send();
    });

    const area = object(
      { q: { type: 'string', maxLength: 80 }, south: lat, north: lat, west: lng, east: lng, lat, lng },
      ['q', 'lat', 'lng'],
    );
    type Area = { q?: string; south: number; north: number; west: number; east: number; lat?: number; lng?: number };
    api.get<{ Querystring: Area }>('/api/search', { schema: { querystring: area }, preHandler: registered }, async (req) => {
      const a = req.query;
      const center = { lat: a.lat ?? (a.south + a.north) / 2, lng: a.lng ?? (a.west + a.east) / 2 };
      // Literal words only. Similar meanings do not match, because people group by the exact reason.
      const key = a.q ? reasonKey(a.q) : '';
      const pattern = key ? `% ${key} %` : '%';
      const inLng = (c: string) => (a.west <= a.east ? `${c} between $4 and $5` : `(${c} >= $4 or ${c} <= $5)`);
      const params = [req.user.id, a.south, a.north, a.west, a.east, pattern, center.lat, center.lng];
      const near = (t: string) =>
        `(power(${t}.lat - $7::float8, 2) + power((${t}.lng - $8::float8) * cos(radians($7::float8)), 2))`;

      const people = await db.query(
        `select * from (
           select distinct on (p.user_id) p.id, p.body, p.thread_id, p.lat, p.lng, p.created_at, t.reason, ${USER_COLS},
             ${near('p')} as d
           from posts p join users u on u.id = p.user_id join threads t on t.id = p.thread_id
           where ${live('p.created_at')} and p.lat between $2 and $3 and ${inLng('p.lng')}
             and p.search_text like $6 and p.user_id <> $1 and ${notBlocked('p.user_id')}
           order by p.user_id, p.created_at desc
         ) x order by d limit 300`,
        params,
      );
      const threads = await db.query(
        `select t.id, t.reason, t.lat, t.lng, s.people, s.last_at, l.body as last_body, l.u_name
         from threads t
         join lateral (
           select count(distinct m.user_id)::int as people, max(m.created_at) as last_at from messages m
           where m.thread_id = t.id and ${live('m.created_at')} and ${notBlocked('m.user_id')}
         ) s on s.people > 0
         join lateral (
           select m.body, u.name as u_name from messages m join users u on u.id = m.user_id
           where m.thread_id = t.id and ${live('m.created_at')} and ${notBlocked('m.user_id')} order by m.id desc limit 1
         ) l on true
         where t.lat between $2 and $3 and ${inLng('t.lng')}
           and (' ' || t.reason_key || ' ' like $6 or exists (
             select 1 from posts p where p.thread_id = t.id and ${live('p.created_at')} and p.search_text like $6
               and ${notBlocked('p.user_id')}))
         order by ${near('t')} limit 100`,
        params,
      );
      return {
        people: people.map((p) => ({
          postId: p.id, user: publicUser(p, 'u_'), body: p.body, reason: p.reason, threadId: p.thread_id,
          lat: p.lat, lng: p.lng, distance: Math.round(distanceMeters(center, p as any)),
          createdAt: new Date(p.created_at).toISOString(), expiresAt: expiry(p.created_at),
        })),
        threads: threads.map((t) => ({
          id: t.id, reason: t.reason, lat: t.lat, lng: t.lng, people: t.people,
          distance: Math.round(distanceMeters(center, t as any)),
          last: { name: t.u_name, body: t.last_body, at: new Date(t.last_at).toISOString() },
        })),
      };
    });

    /** Groups that a post from this spot could join, so people pick the same words. */
    api.get<{ Querystring: { lat: number; lng: number } }>(
      '/api/reasons',
      { schema: { querystring: object({ lat, lng }) }, preHandler: registered },
      async (req) => {
        const span = config.groupRadiusMeters / 111_000;
        const rows = await db.query(
          `select t.id, t.reason, t.lat, t.lng, count(distinct m.user_id)::int as people
           from threads t join messages m on m.thread_id = t.id and ${live('m.created_at')}
           where t.lat between $1 and $2 group by t.id order by people desc limit 200`,
          [req.query.lat - span, req.query.lat + span],
        );
        return rows
          .filter((t) => distanceMeters(req.query, t as any) <= config.groupRadiusMeters)
          .slice(0, 8)
          .map((t) => ({ threadId: t.id, reason: t.reason, people: t.people }));
      },
    );

    const liveThread = async (viewer: string, id: string) => {
      const [t] = await db.query(
        `select t.*, (select count(distinct m.user_id)::int from messages m
           where m.thread_id = t.id and ${live('m.created_at')} and ${notBlocked('m.user_id')}) as people
         from threads t where t.id = $2 and exists
           (select 1 from messages m where m.thread_id = t.id and ${live('m.created_at')})`,
        [viewer, id],
      );
      if (!t) throw new HttpError(404, 'This group has ended. Groups close when every message in them has expired.');
      return t;
    };
    api.get<{ Params: { id: string } }>('/api/threads/:id', { schema: idParam, preHandler: registered }, async (req) => {
      const t = await liveThread(req.user.id, req.params.id);
      return { id: t.id, reason: t.reason, lat: t.lat, lng: t.lng, people: t.people };
    });
    const listMessages = async (viewer: string, column: 'thread_id' | 'conversation_id', id: string, before?: string) => {
      const rows = await db.query(
        `select m.*, ${USER_COLS} from messages m join users u on u.id = m.user_id
         where m.${column} = $2 and ${live('m.created_at')} and ${notBlocked('m.user_id')}
           and ($3::bigint is null or m.id < $3::bigint)
         order by m.id desc limit ${PAGE + 1}`,
        [viewer, id, before ?? null],
      );
      return { messages: rows.slice(0, PAGE).reverse().map(message), more: rows.length > PAGE };
    };
    api.get<{ Params: { id: string }; Querystring: { before?: string } }>(
      '/api/threads/:id/messages',
      { schema: { ...idParam, ...page }, preHandler: registered },
      async (req) => {
        await liveThread(req.user.id, req.params.id);
        return listMessages(req.user.id, 'thread_id', req.params.id, req.query.before);
      },
    );
    const bodySchema = { ...idParam, body: object({ body: text(1000) }) };
    api.post<{ Params: { id: string }; Body: { body: string } }>(
      '/api/threads/:id/messages',
      { ...writing(30), schema: bodySchema },
      async (req, reply) => {
        const body = clean(req.body.body);
        await liveThread(req.user.id, req.params.id);
        const [m] = await db.query('insert into messages (user_id, thread_id, body) values ($1, $2, $3) returning *', [
          req.user.id, req.params.id, body,
        ]);
        const out = message({ ...m, ...asAuthor(req.user) });
        await hub.toThread(req.params.id, req.user.id, { type: 'message', message: out });
        return reply.code(201).send(out);
      },
    );

    // ---- one-to-one chat ----
    const blockedPair = async (a: string, b: string) =>
      (await db.query(
        'select 1 from blocks where (blocker = $1 and blocked = $2) or (blocker = $2 and blocked = $1)', [a, b],
      )).length > 0;
    const conversationFor = async (viewer: string, id: string) => {
      const [c] = await db.query(
        `select c.*, ${USER_COLS} from conversations c
         join users u on u.id = case when c.user_a = $1 then c.user_b else c.user_a end
         where c.id = $2 and (c.user_a = $1 or c.user_b = $1)`,
        [viewer, id],
      );
      if (!c || (await blockedPair(viewer, c.u_id))) throw new HttpError(404, 'This chat is no longer available.');
      return c;
    };

    api.post<{ Body: { userId: string } }>(
      '/api/conversations',
      { ...writing(20), schema: { body: object({ userId: uuid }) } },
      async (req) => {
        const mine: string = req.user.id;
        const other = req.body.userId.toLowerCase();
        if (other === mine) throw new HttpError(400, 'You cannot chat with yourself.');
        const [a, b] = mine < other ? [mine, other] : [other, mine];
        const [existing] = await db.query('select id from conversations where user_a = $1 and user_b = $2', [a, b]);
        if (await blockedPair(mine, other)) throw new HttpError(404, 'This person is no longer available.');
        if (existing) return { id: existing.id };
        // Strangers are reachable only while something they posted is still visible.
        const active = await db.query(
          `select 1 from messages m where m.user_id = $1 and m.thread_id is not null and ${live('m.created_at')} limit 1`,
          [other],
        );
        if (!active.length) throw new HttpError(404, 'This person has no active post any more.');
        const [c] = await db.query(
          `insert into conversations (user_a, user_b) values ($1, $2)
           on conflict (user_a, user_b) do update set user_a = excluded.user_a returning id`,
          [a, b],
        );
        return { id: c!.id };
      },
    );
    api.get('/api/conversations', { preHandler: registered }, async (req) =>
      (await db.query(
        `select c.id, ${USER_COLS}, l.body, l.created_at, l.user_id as last_user,
           (select count(*)::int from messages m where m.conversation_id = c.id and m.user_id <> $1 and ${live('m.created_at')}
              and m.id > case when c.user_a = $1 then c.a_read_id else c.b_read_id end) as unread
         from conversations c
         join users u on u.id = case when c.user_a = $1 then c.user_b else c.user_a end
         join lateral (select * from messages m where m.conversation_id = c.id and ${live('m.created_at')}
                       order by m.id desc limit 1) l on true
         where (c.user_a = $1 or c.user_b = $1) and ${notBlocked('u.id')}
         order by l.id desc`,
        [req.user.id],
      )).map((c) => ({
        id: c.id, user: publicUser(c, 'u_'), unread: c.unread,
        last: { body: c.body, mine: c.last_user === req.user.id, at: new Date(c.created_at).toISOString(), expiresAt: expiry(c.created_at) },
      })),
    );
    api.get<{ Params: { id: string } }>('/api/conversations/:id', { schema: idParam, preHandler: registered }, async (req) => {
      const c = await conversationFor(req.user.id, req.params.id);
      return { id: c.id, user: publicUser(c, 'u_') };
    });
    api.get<{ Params: { id: string }; Querystring: { before?: string } }>(
      '/api/conversations/:id/messages',
      { schema: { ...idParam, ...page }, preHandler: registered },
      async (req) => {
        await conversationFor(req.user.id, req.params.id);
        return listMessages(req.user.id, 'conversation_id', req.params.id, req.query.before);
      },
    );
    api.post<{ Params: { id: string } }>('/api/conversations/:id/read', { schema: idParam }, async (req, reply) => {
      await db.query(
        `update conversations c set
           a_read_id = case when user_a = $1 then x.top else a_read_id end,
           b_read_id = case when user_b = $1 then x.top else b_read_id end
         from (select coalesce(max(id), 0) as top from messages where conversation_id = $2) x
         where c.id = $2 and (user_a = $1 or user_b = $1)`,
        [req.user.id, req.params.id],
      );
      return reply.code(204).send();
    });
    api.post<{ Params: { id: string }; Body: { body: string } }>(
      '/api/conversations/:id/messages',
      { ...writing(60), schema: bodySchema },
      async (req, reply) => {
        const body = clean(req.body.body);
        const c = await conversationFor(req.user.id, req.params.id);
        const [m] = await db.query('insert into messages (user_id, conversation_id, body) values ($1, $2, $3) returning *', [
          req.user.id, c.id, body,
        ]);
        const out = message({ ...m, ...asAuthor(req.user) });
        hub.toUsers([c.user_a, c.user_b], { type: 'message', message: out });
        return reply.code(201).send(out);
      },
    );

    // ---- safety ----
    api.get('/api/blocks', async (req) =>
      (await db.query(
        `select ${USER_COLS} from blocks b join users u on u.id = b.blocked where b.blocker = $1 order by b.created_at desc`,
        [req.user.id],
      )).map((u) => publicUser(u, 'u_')),
    );
    api.put<{ Params: { id: string } }>('/api/blocks/:id', { schema: idParam }, async (req, reply) => {
      if (req.params.id.toLowerCase() === req.user.id) throw new HttpError(400, 'You cannot block yourself.');
      await db.query('insert into blocks (blocker, blocked) values ($1, $2) on conflict do nothing', [req.user.id, req.params.id]);
      return reply.code(204).send();
    });
    api.delete<{ Params: { id: string } }>('/api/blocks/:id', { schema: idParam }, async (req, reply) => {
      await db.query('delete from blocks where blocker = $1 and blocked = $2', [req.user.id, req.params.id]);
      return reply.code(204).send();
    });
    const reportBody = object(
      { userId: uuid, messageId: { type: 'string', pattern: '^[0-9]{1,18}$' }, reason: { enum: ['spam', 'harassment', 'sexual', 'child', 'danger', 'other'] } },
      ['messageId'],
    );
    api.post<{ Body: { userId: string; messageId?: string; reason: string } }>(
      '/api/reports',
      { ...writing(10), schema: { body: reportBody } },
      async (req, reply) => {
        // The reported text must be something the reporter could see.
        const [target] = await db.query('select id, name from users where id = $1', [req.body.userId]);
        if (!target) throw new HttpError(404, 'This person is no longer available.');
        const [m] = req.body.messageId
          ? await db.query(
              `select m.body from messages m left join conversations c on c.id = m.conversation_id
               where m.id = $1 and m.user_id = $2 and (m.thread_id is not null or $3 in (c.user_a, c.user_b))`,
              [req.body.messageId, target.id, req.user.id],
            )
          : await db.query('select body from posts where user_id = $1 order by created_at desc limit 1', [target.id]);
        await db.query(
          'insert into reports (reporter, target, target_name, message_text, reason) values ($1, $2, $3, $4, $5)',
          [req.user.id, target.id, target.name, m?.body ?? null, req.body.reason],
        );
        if (config.ownerEmail) {
          const owners = await db.query('select id from users where google_sub is not null and lower(email) = lower($1)', [config.ownerEmail]);
          hub.reported(owners.map((o) => o.id));
        }
        return reply.code(201).send({ ok: true });
      },
    );
    const owner = { preHandler: async (req: FastifyRequest) => { if (!isOwner(req.user)) throw new HttpError(404, 'Not found.'); } };
    api.get('/api/reports', owner, async () =>
      (await db.query(
        `select r.id, r.reason, r.target_name, r.message_text, r.created_at, ${USER_COLS}
         from reports r left join users u on u.id = r.target order by r.created_at desc limit 200`,
      )).map((r) => ({
        id: r.id, reason: r.reason, name: r.target_name, text: r.message_text,
        createdAt: new Date(r.created_at).toISOString(), user: r.u_id ? publicUser(r, 'u_') : null,
      })),
    );
    api.delete<{ Params: { id: string } }>('/api/reports/:id', { ...owner, schema: idParam }, async (req, reply) => {
      await db.query('delete from reports where id = $1', [req.params.id]);
      return reply.code(204).send();
    });
    api.post<{ Params: { id: string } }>('/api/reports/:id/remove', { ...owner, schema: idParam }, async (req, reply) => {
      const [r] = await db.query('select target from reports where id = $1', [req.params.id]);
      if (!r?.target) throw new HttpError(404, 'This account no longer exists.');
      if (r.target === req.user.id) throw new HttpError(400, 'You cannot remove your own account here.');
      await banUser(db, r.target, config);
      hub.disconnect(r.target);
      return reply.code(204).send();
    });
  });

  // The first frame carries the token, so it never shows up in a URL or an access log.
  await app.register(async (ws) => {
    ws.get('/api/live', { websocket: true }, (socket) => hub.accept(socket));
  });

  const web = resolve(config.webDir);
  if (existsSync(resolve(web, 'index.html'))) {
    await app.register(fastifyStatic, { root: web });
    app.setNotFoundHandler((req, reply) =>
      req.method === 'GET' && !req.url.startsWith('/api/')
        ? reply.sendFile('index.html')
        : reply.code(404).send({ error: 'Not found.' }),
    );
  }

  /** Deletes everything past its lifetime. Reads already hide expired rows between runs. */
  const purge = () =>
    db.tx(async (q) => {
      await q.query('select pg_advisory_xact_lock(1)');
      await q.query(`delete from messages where not (${live('created_at')})`);
      await q.query(`delete from posts where not (${live('created_at')})`);
      await q.query('delete from threads t where not exists (select 1 from messages m where m.thread_id = t.id)');
      await q.query(
        `delete from conversations c where not (${live('c.created_at')})
         and not exists (select 1 from messages m where m.conversation_id = c.id)`,
      );
      await q.query(`update users set lat = null, lng = null, located_at = null where not (${live('located_at')})`);
      await q.query('delete from sessions where expires_at < now()');
      await q.query(`delete from reports where created_at < now() - interval '${config.reportRetentionDays} days'`);
    });

  app.addHook('onClose', async () => hub.close());
  return { app, purge, hub };
}

function bearer(req: FastifyRequest): string | null {
  const h = req.headers.authorization;
  return h?.startsWith('Bearer ') ? h.slice(7) : null;
}
const asAuthor = (u: Row) => ({
  u_id: u.id, u_name: u.name, u_avatar_url: u.avatar_url, u_avatar_version: u.avatar_version,
});
