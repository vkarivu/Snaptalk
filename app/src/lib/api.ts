import Constants from 'expo-constants';
import { Platform } from 'react-native';

/** Set EXPO_PUBLIC_API_URL for store builds. In development the phone uses the computer that runs Expo. */
function findServer(): string {
  const set = process.env.EXPO_PUBLIC_API_URL;
  if (set) return set.replace(/\/$/, '');
  if (Platform.OS === 'web') return __DEV__ ? `http://${window.location.hostname}:4000` : window.location.origin;
  const host = Constants.expoConfig?.hostUri?.split(':')[0];
  return `http://${host ?? 'localhost'}:4000`;
}
export const server = findServer();
export const fileUrl = (path: string) => (path.startsWith('/') ? server + path : path);

export class ApiError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

let token: string | null = null;
let onSignedOut = () => {};
export const setToken = (t: string | null) => { token = t; };
export const getToken = () => token;
export const whenSignedOut = (fn: () => void) => { onSignedOut = fn; };

export async function api<T = void>(method: string, path: string, body?: unknown): Promise<T> {
  const used = token;
  let res: Response;
  try {
    res = await fetch(`${server}/api${path}`, {
      method,
      headers: {
        ...(used ? { authorization: `Bearer ${used}` } : {}),
        ...(body !== undefined ? { 'content-type': 'application/json' } : {}),
      },
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
  } catch {
    throw new ApiError(0, 'No connection. Check your internet and try again.');
  }
  const raw = await res.text();
  let data: any = null;
  try { data = raw ? JSON.parse(raw) : null; } catch { /* a proxy error page, handled below */ }
  if (!res.ok) {
    if (res.status === 401 && used && used === token) onSignedOut();
    throw new ApiError(res.status, data?.error ?? 'Something went wrong. Try again.');
  }
  return data as T;
}
export const errorText = (e: unknown) => (e instanceof Error ? e.message : 'Something went wrong. Try again.');
