import { randomBytes } from 'node:crypto';

const env = process.env;
const list = (v?: string) => (v ?? '').split(',').map((s) => s.trim()).filter(Boolean);
const num = (name: string, fallback: number) => {
  if (!env[name]) return fallback;
  const n = Number(env[name]);
  if (!Number.isFinite(n) || n <= 0) throw new Error(`${name} must be a positive number`);
  return n;
};

const production = env.NODE_ENV === 'production';
if (production && !env.PIN_SECRET) throw new Error('PIN_SECRET is required in production');
if (production && !env.DATABASE_URL) throw new Error('DATABASE_URL is required in production');

const reviewCode = env.REVIEW_CODE ?? '';
if (reviewCode && reviewCode.length < 20) throw new Error('REVIEW_CODE must have at least 20 characters');

const contactEmail = env.CONTACT_EMAIL || env.EXPO_PUBLIC_CONTACT_EMAIL || null;

export const config = {
  production,
  port: num('PORT', 4000),
  databaseUrl: env.DATABASE_URL,
  /** Where the built-in development database lives when DATABASE_URL is not set. */
  dataDir: env.DATA_DIR ?? './data',
  /** Posts with the same reason join one group when they are within this distance. */
  groupRadiusMeters: num('GROUP_RADIUS_METERS', 500),
  /** Posts and messages are deleted this long after they are sent. */
  lifetimeHours: num('LIFETIME_HOURS', 24),
  /** Reports keep a copy of the reported text for this long, so it can be reviewed. */
  reportRetentionDays: num('REPORT_RETENTION_DAYS', 30),
  /** Web (the same id as app/src/lib/google.ts, also used by Android) and iPhone. They are public, not secrets. */
  googleClientIds: list(env.GOOGLE_CLIENT_IDS || [
    '823040372763-drqa6pnp99g94647ghle5o3is4m89s50.apps.googleusercontent.com',
    '823040372763-js6mcuj76aqmd1qk7amiek54t1v0j7t0.apps.googleusercontent.com',
  ].join()),
  /** The app's bundle id, which is the audience of Sign in with Apple tokens. */
  appleAudiences: list(env.APPLE_CLIENT_IDS),
  /** The Sign in with Apple key, used to disconnect people who delete their account. All three or none. */
  appleKey: env.APPLE_TEAM_ID && env.APPLE_KEY_ID && env.APPLE_PRIVATE_KEY
    ? { teamId: env.APPLE_TEAM_ID, keyId: env.APPLE_KEY_ID, privateKey: env.APPLE_PRIVATE_KEY.replace(/\\n/g, '\n') }
    : null,
  appleUrl: 'https://appleid.apple.com',
  /** Sign-in by typed name, for trying the app before Google is set up. Never on in production. */
  devLogin: !production && env.DEV_LOGIN !== 'false',
  /** Lets app store reviewers into one fixed account, because they cannot pass Google's sign-in checks. Empty means off. */
  reviewCode,
  /** Shown on the rules page. The second name is the one that hosts set up earlier already have. */
  contactEmail,
  /** Whoever signs in with this Google account sees the reports in the app and can remove accounts. */
  ownerEmail: env.OWNER_EMAIL || contactEmail,
  pinSecret: env.PIN_SECRET ?? randomBytes(16).toString('hex'),
  corsOrigins: list(env.CORS_ORIGINS),
  trustProxy: env.TRUST_PROXY === 'true',
  blockedWords: list(env.BLOCKED_WORDS),
  /** The exported web app, served by this server when the folder exists. */
  webDir: env.WEB_DIR ?? '../app/dist',
};
export type Config = typeof config;
