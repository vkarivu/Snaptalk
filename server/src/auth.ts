import { createHash, randomBytes } from 'node:crypto';
import { OAuth2Client } from 'google-auth-library';
import { createRemoteJWKSet, jwtVerify } from 'jose';
import type { Config } from './config.ts';
import type { Db, Queryable, Row } from './db.ts';

export interface Identity {
  provider: 'google' | 'apple';
  sub: string;
  email?: string;
  name?: string;
  picture?: string;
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
  return { provider: 'apple', sub: payload.sub, email: payload.email as string | undefined };
}

export const sha256 = (s: string) => createHash('sha256').update(s).digest('hex');
export const identityHash = (provider: string, sub: string) => sha256(`${provider}:${sub}`);

export const MIN_AGE = 18;
/** Full years on the given day, or null when the text is not a possible birth date. */
export function ageOn(birthDate: string, now = new Date()): number | null {
  const born = new Date(`${birthDate}T00:00:00Z`);
  if (Number.isNaN(born.getTime()) || born.toISOString().slice(0, 10) !== birthDate) return null;
  const hadBirthday = now.toISOString().slice(5, 10) >= birthDate.slice(5);
  const age = now.getUTCFullYear() - born.getUTCFullYear() - (hadBirthday ? 0 : 1);
  return age < 0 || age > 120 ? null : age;
}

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
