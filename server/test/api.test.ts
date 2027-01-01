import assert from 'node:assert/strict';
import { generateKeyPairSync } from 'node:crypto';
import { createServer } from 'node:http';
import { after, before, test } from 'node:test';
import WebSocket from 'ws';
import { buildApp } from '../src/app.ts';
import { config } from '../src/config.ts';
import { keepAppleToken } from '../src/auth.ts';
import { openDb, type Db } from '../src/db.ts';
import { approximatePin, cellCenter, distanceMeters } from '../src/geo.ts';
import { isObjectionable, reasonKey } from '../src/text.ts';

const calls: { path: string; form: URLSearchParams }[] = [];
let appleStatus = 200;
/** Stands in for Apple's token service. */
const apple = createServer((req, res) => {
  let body = '';
  req.on('data', (d) => (body += d)).on('end', () => {
    calls.push({ path: req.url!, form: new URLSearchParams(body) });
    res.writeHead(appleStatus, { 'content-type': 'application/json' }).end(req.url === '/auth/token' ? '{"refresh_token":"kept"}' : '');
  });
});
const appleKey = {
  teamId: 'TEAM', keyId: 'KEY',
  privateKey: generateKeyPairSync('ec', { namedCurve: 'P-256' }).privateKey.export({ type: 'pkcs8', format: 'pem' }) as string,
};
let testConfig: typeof config;
const REVIEW = 'review-code-for-tests-only';
let db: Db;
let built: Awaited<ReturnType<typeof buildApp>>;
let base: string;
const HERE = { lat: 13.0521, lng: 80.2508 };
const metersNorth = (m: number) => ({ lat: HERE.lat + m / 111_195, lng: HERE.lng });
const box = { south: 12.9, north: 13.2, west: 80.1, east: 80.4 };

before(async () => {
  // TEST_DATABASE_URL must point at an empty database made for this test.
  db = await openDb(process.env.TEST_DATABASE_URL, 'memory://');
  await new Promise<void>((r) => apple.listen(0, '127.0.0.1', r));
  testConfig = { ...config, appleKey, appleUrl: `http://127.0.0.1:${(apple.address() as any).port}`, devLogin: true, googleClientIds: [], reviewCode: REVIEW, contactEmail: 'hello@example.com', ownerEmail: 'Owner@example.com', webDir: '/nonexistent' };
  built = await buildApp(db, testConfig);
  base = await built.app.listen({ port: 0, host: '127.0.0.1' });
});
after(async () => {
  await built.app.close();
  apple.close();
  await db.close();
});

type Person = { id: string; token: string; name: string };
async function call(who: Person | null, method: string, path: string, body?: unknown) {
  const res = await fetch(base + '/api' + path, {
    method,
    headers: {
      ...(who ? { authorization: `Bearer ${who.token}` } : {}),
      ...(body ? { 'content-type': 'application/json' } : {}),
    },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  const raw = await res.text();
  return { status: res.status, body: raw ? JSON.parse(raw) : null };
}
async function person(name: string): Promise<Person> {
  const { body } = await call(null, 'POST', '/auth/dev', { name });
  const p = { id: body.user.id, token: body.token, name };
  await call(p, 'PATCH', '/me', { name });
  return p;
}
const post = async (p: Person, reason: string, at = HERE, body?: string) => {
  const r = await call(p, 'POST', '/posts', { reason, ...at, ...(body ? { body } : {}) });
  assert.equal(r.status, 201, JSON.stringify(r.body));
  return r.body as { threadId: string; postId: string };
};
const search = async (p: Person, q: string) =>
  (await call(p, 'GET', '/search?' + new URLSearchParams({ q, ...box } as any))).body;
const names = (r: any) => r.people.map((x: any) => x.user.name).sort();
async function live(p: Person, threadId?: string, extra = {}) {
  const ws = new WebSocket(base.replace('http', 'ws') + '/api/live');
  const events: any[] = [];
  ws.on('message', (d) => events.push(JSON.parse(String(d))));
  await new Promise((r) => ws.once('open', r));
  ws.send(JSON.stringify({ token: p.token, ...extra }));
  const until = async (ok: (e: any) => boolean) => {
    for (let i = 0; i < 100; i++) {
      const hit = events.find(ok);
      if (hit) return hit;
      await new Promise((r) => setTimeout(r, 20));
    }
    throw new Error('no such event: ' + JSON.stringify(events));
  };
  await until((e) => e.type === 'ready');
  if (threadId) ws.send(JSON.stringify({ type: 'watch', threadId }));
  await new Promise((r) => setTimeout(r, 50));
  return { events, until, close: () => ws.close() };
}

test('the reason key keeps the exact words and drops only filler at the ends', () => {
  assert.equal(reasonKey('I am in visa interview today'), 'visa interview');
  assert.equal(reasonKey('  VISA   Interview!! '), 'visa interview');
  assert.notEqual(reasonKey('waiting for my visa appointment'), 'visa interview');
  assert.equal(reasonKey('விசா நேர்காணல்'), 'விசா நேர்காணல்');
  assert.equal(reasonKey('🎉'), '');
});

test('the pin is close but never depends on the exact position', () => {
  const pin = approximatePin(HERE, 'u1', 's');
  assert.ok(distanceMeters(pin, HERE) < 330);
  const c = cellCenter(HERE);
  assert.deepEqual(approximatePin({ lat: c.lat + 0.0002, lng: c.lng }, 'u1', 's'), approximatePin(c, 'u1', 's'));
});

test('same reason in the same place shares one group; other reasons and places do not', async () => {
  const [a, b, c, d] = await Promise.all(['Asha', 'Bala', 'Chitra', 'Dev'].map(person)) as [Person, Person, Person, Person];
  const one = await post(a, 'I am in visa interview today');
  const two = await post(b, 'Visa interview', metersNorth(250));
  const other = await post(c, 'Visa appointment');
  const far = await post(d, 'visa interview', metersNorth(3000));
  assert.equal(one.threadId, two.threadId);
  assert.notEqual(one.threadId, other.threadId);
  assert.notEqual(one.threadId, far.threadId);

  const viewer = await person('Viewer');
  const found = await search(viewer, 'visa interview');
  assert.deepEqual(names(found), ['Asha', 'Bala', 'Dev']);
  assert.deepEqual(found.threads.map((t: any) => t.people).sort(), [1, 2]);
  assert.deepEqual(names(await search(viewer, 'visa')), ['Asha', 'Bala', 'Chitra', 'Dev']);
  assert.deepEqual(names(await search(viewer, 'interv')), []);
  // Neither the pin nor the group gives the real position away.
  const pin = found.people.find((x: any) => x.user.name === 'Asha');
  assert.ok(pin.lat !== HERE.lat && pin.lng !== HERE.lng);
  // The whole number only: a random pin can share its first digits by chance.
  assert.doesNotMatch(JSON.stringify(found), new RegExp(`${HERE.lat}(?!\\d)`));
});

test('people posting the same new reason at the same moment land in one group', async () => {
  const crowd = await Promise.all(Array.from({ length: 12 }, (_, i) => person(`Crowd ${i}`)));
  const ids = await Promise.all(crowd.map((p) => post(p, 'Passport renewal')));
  assert.equal(new Set(ids.map((x) => x.threadId)).size, 1);
});

test('group messages and private messages arrive live, and private ones stay private', async () => {
  const [a, b, c] = await Promise.all(['Eli', 'Fay', 'Gita'].map(person)) as [Person, Person, Person];
  const { threadId } = await post(a, 'Marathon start');
  const [sa, sb, sc] = await Promise.all([live(a, threadId), live(b, threadId), live(c)]);
  assert.equal((await call(b, 'POST', `/threads/${threadId}/messages`, { body: 'Hello all' })).status, 201);
  await sa.until((e) => e.message?.body === 'Hello all');

  const { body: conv } = await call(b, 'POST', '/conversations', { userId: a.id });
  assert.equal((await call(b, 'POST', `/conversations/${conv.id}/messages`, { body: 'Just us' })).status, 201);
  await sa.until((e) => e.message?.body === 'Just us');
  assert.equal((await call(a, 'GET', '/conversations')).body[0].unread, 1);
  await call(a, 'POST', `/conversations/${conv.id}/read`);
  assert.equal((await call(a, 'GET', '/conversations')).body[0].unread, 0);

  assert.equal((await call(c, 'GET', `/conversations/${conv.id}/messages`)).status, 404);
  assert.equal((await call(c, 'POST', `/conversations/${conv.id}/messages`, { body: 'x' })).status, 404);
  assert.ok(!sc.events.some((e) => e.type === 'message'));
  // A person with nothing posted cannot be messaged by a stranger.
  assert.equal((await call(a, 'POST', '/conversations', { userId: c.id })).status, 404);
  for (const s of [sa, sb, sc]) s.close();
});

test('blocking hides both people from each other everywhere', async () => {
  const [a, b] = await Promise.all(['Hari', 'Ivy'].map(person)) as [Person, Person];
  const { threadId } = await post(a, 'Concert queue');
  await post(b, 'Concert queue');
  const { body: conv } = await call(a, 'POST', '/conversations', { userId: b.id });
  assert.equal((await call(a, 'PUT', `/blocks/${b.id}`)).status, 204);
  const sb = await live(b, threadId);
  await call(a, 'POST', `/threads/${threadId}/messages`, { body: 'secret from Ivy' });
  assert.deepEqual(names(await search(a, 'concert queue')), []);
  assert.deepEqual(names(await search(b, 'concert queue')), []);
  const seen = (await call(b, 'GET', `/threads/${threadId}/messages`)).body.messages;
  assert.deepEqual([...new Set(seen.map((m: any) => m.user.name))], ['Ivy']);
  assert.equal((await call(b, 'POST', `/conversations/${conv.id}/messages`, { body: 'hey' })).status, 404);
  await new Promise((r) => setTimeout(r, 100));
  assert.ok(!sb.events.some((e) => e.type === 'message'));
  sb.close();
  await call(a, 'DELETE', `/blocks/${b.id}`);
  assert.deepEqual(names(await search(a, 'concert queue')), ['Ivy']);
});

test('everything is hidden at 24 hours, then really deleted; newer messages survive', async () => {
  const [a, b] = await Promise.all(['Jaya', 'Kumar'].map(person)) as [Person, Person];
  await call(a, 'PUT', '/me/location', HERE);
  const { threadId } = await post(a, 'Hospital visit');
  await call(b, 'POST', `/threads/${threadId}/messages`, { body: 'still fresh' });
  const { body: conv } = await call(b, 'POST', '/conversations', { userId: a.id });
  await call(a, 'POST', `/conversations/${conv.id}/messages`, { body: 'old private' });
  const age = (interval: string) => Promise.all([
    db.query(`update messages set created_at = now() - interval '${interval}' where user_id = $1`, [a.id]),
    db.query(`update posts set created_at = now() - interval '${interval}' where user_id = $1`, [a.id]),
    db.query(`update users set located_at = now() - interval '${interval}' where id = $1`, [a.id]),
  ]);
  const count = async () => (await db.query('select count(*)::int as n from messages where user_id = $1', [a.id]))[0]!.n;

  await age('23 hours 59 minutes');
  await built.purge();
  assert.equal(await count(), 2);
  assert.deepEqual(names(await search(b, 'hospital visit')), ['Jaya']);

  await age('24 hours 1 second');
  assert.deepEqual(names(await search(b, 'hospital visit')), []);
  assert.deepEqual((await call(b, 'GET', `/conversations/${conv.id}/messages`)).body.messages, []);
  assert.equal(await count(), 2);
  await built.purge();
  assert.equal(await count(), 0);
  assert.equal((await call(a, 'GET', '/me')).body.lat, null);
  const left = (await call(b, 'GET', `/threads/${threadId}/messages`)).body.messages;
  assert.deepEqual(left.map((m: any) => m.body), ['still fresh']);

  await db.query(`update messages set created_at = now() - interval '2 days' where user_id = $1`, [b.id]);
  await built.purge();
  assert.equal((await call(b, 'GET', `/threads/${threadId}`)).status, 404);
  assert.equal((await db.query('select 1 from threads where id = $1', [threadId])).length, 0);
});

test('deleting a post removes it from the group, and only its owner can do it', async () => {
  const [a, b] = await Promise.all(['Leo', 'Mia'].map(person)) as [Person, Person];
  const { threadId, postId } = await post(a, 'Job fair');
  await call(b, 'POST', `/threads/${threadId}/messages`, { body: 'hi' });
  await call(b, 'DELETE', `/posts/${postId}`);
  assert.deepEqual(names(await search(b, 'job fair')), ['Leo']);
  await call(a, 'DELETE', `/posts/${postId}`);
  assert.deepEqual(names(await search(b, 'job fair')), []);
  assert.equal((await call(b, 'GET', `/threads/${threadId}/messages`)).body.messages.length, 1);
});

test('deleting an account removes the person, their messages and their session', async () => {
  const [a, b] = await Promise.all(['Nila', 'Omar'].map(person)) as [Person, Person];
  const { threadId } = await post(a, 'Exam hall');
  await post(b, 'Exam hall');
  await call(b, 'POST', '/reports', { userId: a.id, reason: 'spam' });
  assert.equal((await call(a, 'DELETE', '/me')).status, 204);
  assert.equal((await call(a, 'GET', '/me')).status, 401);
  const left = (await call(b, 'GET', `/threads/${threadId}/messages`)).body.messages;
  assert.deepEqual([...new Set(left.map((m: any) => m.user.name))], ['Omar']);
  assert.equal((await db.query(`select 1 from reports where target_name = 'Nila' and message_text = 'Exam hall'`)).length, 1);
});

test('deleting an account disconnects it from Apple, and still works when Apple is down', async () => {
  for (const [name, status] of [['Ira', 200], ['Jon', 500]] as const) {
    const p = await person(name);
    appleStatus = 200;
    calls.length = 0;
    await keepAppleToken(db, p.id, 'com.example.app', 'one-time-code', testConfig);
    assert.equal(calls[0]!.form.get('code'), 'one-time-code');
    appleStatus = status;
    assert.equal((await call(p, 'DELETE', '/me')).status, 204);
    assert.deepEqual(calls.map((c) => c.path), ['/auth/token', '/auth/revoke']);
    const form = calls[1]!.form;
    assert.deepEqual([form.get('token'), form.get('client_id'), form.get('token_type_hint')], ['kept', 'com.example.app', 'refresh_token']);
    const claims = JSON.parse(Buffer.from(form.get('client_secret')!.split('.')[1]!, 'base64url').toString());
    assert.deepEqual([claims.iss, claims.sub, claims.aud], ['TEAM', 'com.example.app', 'https://appleid.apple.com']);
    assert.equal((await db.query('select 1 from users where id = $1', [p.id])).length, 0);
  }
  const q = await person('Kim');
  calls.length = 0;
  await call(q, 'DELETE', '/me');
  assert.equal(calls.length, 0, 'Google accounts are not sent to Apple');
});

test('only the owner sees reports, hears about new ones and can remove an account', async () => {
  const [owner, bad, c] = await Promise.all(['Owner', 'Rude', 'Witness'].map(person)) as [Person, Person, Person];
  await db.query(`update users set email = 'owner@example.com' where id = $1`, [owner.id]);
  // The same address on an account that did not come from Google does not count.
  await db.query(`update users set email = 'owner@example.com', apple_sub = 'a1', google_sub = null where id = $1`, [c.id]);
  assert.equal((await call(owner, 'GET', '/me')).body.owner, true);
  assert.equal((await call(c, 'GET', '/me')).body.owner, false);
  const listening = await live(owner, undefined, { reports: true });
  const oldBuild = await live(owner);
  await post(bad, 'Ticket queue');
  await call(c, 'POST', '/reports', { userId: bad.id, reason: 'harassment' });
  await listening.until((e) => e.type === 'report');
  listening.close();
  assert.ok(!oldBuild.events.some((e) => e.type === 'report'));
  oldBuild.close();
  for (const p of [bad, c]) assert.equal((await call(p, 'GET', '/reports')).status, 404);
  const mine = (await call(owner, 'GET', '/reports')).body.find((r: any) => r.user?.id === bad.id);
  assert.deepEqual([mine.name, mine.text, mine.reason], ['Rude', 'Ticket queue', 'harassment']);
  for (const [m, path] of [['DELETE', ''], ['POST', '/remove']]) assert.equal((await call(c, m!, `/reports/${mine.id}${path}`)).status, 404);
  assert.equal((await call(owner, 'POST', `/reports/${mine.id}/remove`)).status, 204);
  assert.equal((await call(bad, 'GET', '/me')).status, 401);
  assert.equal((await call(null, 'POST', '/auth/dev', { name: 'Rude' })).status, 403);
  await call(owner, 'POST', '/reports', { userId: c.id, reason: 'spam' });
  const other = (await call(owner, 'GET', '/reports')).body.find((r: any) => r.user?.id === c.id);
  assert.equal((await call(owner, 'DELETE', `/reports/${other.id}`)).status, 204);
  assert.equal((await call(c, 'GET', '/me')).status, 200);
});

test('bad input and missing sign-in are refused', async () => {
  const a = await person('Priya');
  assert.equal((await call(null, 'GET', '/search?south=1&north=2&west=1&east=2')).status, 401);
  assert.equal((await call(null, 'POST', '/auth/google', { idToken: 'x' })).status, 503);
  assert.equal((await call(a, 'POST', '/posts', { reason: '🎉', ...HERE })).status, 400);
  assert.equal((await call(a, 'POST', '/posts', { reason: 'kill yourself', ...HERE })).status, 422);
  assert.equal((await call(a, 'POST', '/posts', { reason: 'ok', lat: 120, lng: 0 })).status, 400);
  assert.equal((await call(a, 'PUT', '/me/avatar', { image: Buffer.from('<svg/>').toString('base64') })).status, 400);
  const { body } = await call(null, 'POST', '/auth/dev', { name: 'Unfinished' });
  assert.equal((await call({ id: '', name: '', token: body.token }, 'POST', '/posts', { reason: 'ok', ...HERE })).status, 403);
});

test('a new person needs only a name, and no age question is asked', async () => {
  const { body } = await call(null, 'POST', '/auth/dev', { name: 'New' });
  assert.ok(!('needsBirthDate' in body.user)); // phone builds of 31 December 2026 ask for a birth date when it is true
  const p = { id: body.user.id, token: body.token, name: 'New' };
  assert.equal((await call(p, 'PATCH', '/me', { name: 'New' })).body.registered, true);
});

test('the filter refuses abuse, also with digits for letters, and leaves normal messages alone', () => {
  for (const t of ['Kill yourself!', 'k1ll y0urself', 'send me nud3s', 'F4GGOT']) assert.ok(isObjectionable(t, []), t);
  for (const t of ['CS 101 first day, Room 204', 'Flight 1337 is late, this is killing me', 'Pick up at 5:30, $5!', 'Spicy food near Gate 14'])
    assert.ok(!isObjectionable(t, []), t);
  assert.ok(isObjectionable('buy BadCoin now', ['badcoin']));
  assert.ok(!isObjectionable('hello there', ['!!!']));
});

test('a reviewer needs the right code and always gets the same account', async () => {
  const { body: shown } = await call(null, 'GET', '/config');
  assert.equal(shown.review, true);
  assert.equal(shown.contactEmail, 'hello@example.com');
  assert.ok(!JSON.stringify(shown).includes(REVIEW));
  assert.equal((await call(null, 'POST', '/auth/review', { code: REVIEW + 'x' })).status, 401);
  const a = await call(null, 'POST', '/auth/review', { code: REVIEW });
  const b = await call(null, 'POST', '/auth/review', { code: REVIEW });
  assert.equal(a.status, 200);
  assert.equal(a.body.user.id, b.body.user.id);
  for (let i = 0; i < 2; i++) await call(null, 'POST', '/auth/review', { code: 'guess' });
  assert.equal((await call(null, 'POST', '/auth/review', { code: 'guess' })).status, 429);
});

test('without a code there is no reviewer sign-in', async () => {
  const { app } = await buildApp(db, { ...config, reviewCode: '', webDir: '/nonexistent' });
  const r = await app.inject({ method: 'POST', url: '/api/auth/review', payload: { code: 'anything' } });
  assert.equal(r.statusCode, 404);
  await app.close();
});
