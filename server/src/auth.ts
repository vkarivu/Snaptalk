import { createHash, randomBytes } from 'node:crypto';
import { OAuth2Client } from 'google-auth-library';
import { createRemoteJWKSet, importPKCS8, jwtVerify, SignJWT } from 'jose';
import type { Config } from './config.ts';
import type { Db, Queryable, Row } from './db.ts';

export interface Identity {
  provider: 'google' | 'apple';
  sub: string;
  email?: string;
  name?: string;
  picture?: string;
  /** The bundle id that an Apple token was made for. */
  client?: string;
}

const google = new OAuth2Client();
const appleKeys = createRemoteJWKSet(new URL('https://appleid.apple.com/auth/keys'));

export async function verifyGoogle(idToken: string, c: Config): Promise<Identity> {
  const ticket = await google.verifyIdToken({ idToken, audience: c.googleClientIds });
  const p = ticket.getPayload();
  if (!p?.sub || !p.email_verified) throw new Error('unverified Google account');
  return { provider: 'google', sub: p.sub, email: p.email, name: p.name, picture: p.picture };
}

export async function verifyApple(token: string, c: Config): Promise<Identity> {
  const { payload } = await jwtVerify(token, appleKeys, {
    issuer: 'https://appleid.apple.com',
    audience: c.appleAudiences,
  });
  if (!payload.sub) throw new Error('missing subject');
  return { provider: 'apple', sub: payload.sub, email: payload.email as string | undefined, client: [payload.aud].flat()[0] };
}

/** Calls Apple's token service. The client secret is a short-lived token signed with the key from the developer account. */
async function appleCall(path: 'token' | 'revoke', client: string, fields: Record<string, string>, c: Config): Promise<Row> {
  const k = c.appleKey!;
  const secret = await new SignJWT().setProtectedHeader({ alg: 'ES256', kid: k.keyId })
    .setIssuer(k.teamId).setSubject(client).setAudience('https://appleid.apple.com').setIssuedAt().setExpirationTime('5m')
    .sign(await importPKCS8(k.privateKey, 'ES256'));
  const res = await fetch(`${c.appleUrl}/auth/${path}`, {
    method: 'POST',
    body: new URLSearchParams({ client_id: client, client_secret: secret, ...fields }),
    signal: AbortSignal.timeout(8000),
  });
  if (!res.ok) throw new Error(`Apple answered ${res.status}`);
  return path === 'token' ? ((await res.json()) as Row) : {};
}

/** Keeps what is needed to disconnect this person from Apple later. A failure here must not stop the sign-in. */
export async function keepAppleToken(db: Queryable, userId: string, client: string, code: string, c: Config): Promise<void> {
  if (!c.appleKey) return;
  try {
    const { refresh_token } = await appleCall('token', client, { grant_type: 'authorization_code', code }, c);
    if (refresh_token) await db.query('update users set apple_refresh = $2, apple_client = $3 where id = $1', [userId, refresh_token, client]);
  } catch (e) {
    console.error('Apple token was not kept:', (e as Error).message);
  }
}

/** Disconnects a deleted account from Apple. The account goes even when Apple cannot be reached. */
export async function revokeApple(user: Row, c: Config): Promise<void> {
  if (!c.appleKey || !user.apple_refresh) return;
  try {
    await appleCall('revoke', user.apple_client, { token: user.apple_refresh, token_type_hint: 'refresh_token' }, c);
  } catch (e) {
    console.error('Apple sign-in was not disconnected:', (e as Error).message);
  }
}

export const sha256 = (s: string) => createHash('sha256').update(s).digest('hex');
export const identityHash = (provider: string, sub: string) => sha256(`${provider}:${sub}`);

/** Finds or creates the person and opens a session. Returns null when they are banned. */
export async function signIn(db: Db, id: Identity): Promise<{ token: string; user: Row } | null> {
  const banned = await db.query('select 1 from bans where identity_hash = $1', [identityHash(id.provider, id.sub)]);
  if (banned.length) return null;
  const column = id.provider === 'google' ? 'google_sub' : 'apple_sub';
  const [user] = await db.query(
    `insert into users (${column}, email, name, avatar_url) values ($1, $2, $3, $4)
     on conflict (${column}) do update set email = coalesce(excluded.email, users.email)
     returning *`,
    [id.sub, id.email ?? null, (id.name ?? '').slice(0, 50), id.picture ?? null],
  );
  const token = randomBytes(32).toString('base64url');
  await db.query(
    `insert into sessions (token_hash, user_id, expires_at) values ($1, $2, now() + interval '90 days')`,
    [sha256(token), user!.id],
  );
  return { token, user: user! };
}

export async function userForToken(db: Queryable, token: string): Promise<Row | null> {
  const rows = await db.query(
    `select u.* from sessions s join users u on u.id = s.user_id
     where s.token_hash = $1 and s.expires_at > now()`,
    [sha256(token)],
  );
  return rows[0] ?? null;
}
