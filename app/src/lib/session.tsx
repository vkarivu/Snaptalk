import * as Location from 'expo-location';
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { AppState } from 'react-native';
import { api, ApiError, setToken, whenSignedOut } from './api';
import { live } from './live';
import { loadToken, saveToken } from './storage';
import type { Conversation, Me, ServerConfig } from './types';

export interface Place { lat: number; lng: number }
type PlaceState = 'unknown' | 'asking' | 'on' | 'denied' | 'failed';
interface Session {
  status: 'loading' | 'offline' | 'out' | 'setup' | 'in';
  me: Me | null;
  config: ServerConfig | null;
  place: Place | null;
  placeState: PlaceState;
  unread: number;
  /** Why the person was signed out, shown on the sign-in screen. */
  notice: string;
  retry(): void;
  signedIn(result: { token: string; user: Me }): Promise<void>;
  setMe(me: Me): void;
  signOut(): Promise<void>;
  /** The server deleted this account, because the person is too young. */
  refused(why: string): Promise<void>;
  /** Asks for permission if needed and returns the current position, or null. */
  locate(): Promise<Place | null>;
  refreshUnread(): void;
}
const Context = createContext<Session | null>(null);
export const useSession = () => useContext(Context)!;

export function SessionProvider({ children }: { children: ReactNode }) {
  const [status, setStatus] = useState<Session['status']>('loading');
  const [me, setMeState] = useState<Me | null>(null);
  const [config, setConfig] = useState<ServerConfig | null>(null);
  const [place, setPlace] = useState<Place | null>(null);
  const [placeState, setPlaceState] = useState<PlaceState>('unknown');
  const [unread, setUnread] = useState(0);
  const [notice, setNotice] = useState('');
  const watcher = useRef<Location.LocationSubscription | null>(null);

  const setMe = useCallback((u: Me) => {
    setMeState(u);
    setStatus(u.registered ? 'in' : 'setup');
  }, []);
  const clear = useCallback(async () => {
    live.stop();
    watcher.current?.remove();
    watcher.current = null;
    setToken(null);
    await saveToken(null);
    setMeState(null);
    setPlace(null);
    setPlaceState('unknown');
    setUnread(0);
    setStatus('out');
  }, []);

  const boot = useCallback(async () => {
    setStatus('loading');
    try {
      setConfig(await api<ServerConfig>('GET', '/config'));
      const saved = await loadToken();
      if (!saved) return setStatus('out');
      setToken(saved);
      setMe(await api<Me>('GET', '/me'));
    } catch (e) {
      if (e instanceof ApiError && e.status === 401) await clear();
      else setStatus('offline');
    }
  }, [clear, setMe]);
  useEffect(() => {
    whenSignedOut(() => void clear());
    void boot();
  }, [boot, clear]);

  const share = useCallback((p: Location.LocationObject) => {
    const next = { lat: p.coords.latitude, lng: p.coords.longitude };
    setPlace(next);
    setPlaceState('on');
    api('PUT', '/me/location', next).catch(() => {});
    return next;
  }, []);
  const locate = useCallback(async () => {
    setPlaceState((s) => (s === 'on' ? s : 'asking'));
    try {
      const { granted } = await Location.requestForegroundPermissionsAsync();
      if (!granted) {
        setPlaceState('denied');
        return null;
      }
      const here = share(await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced }));
      // Keeps the position current while the app is open. Nothing is tracked in the background.
      watcher.current ??= await Location.watchPositionAsync(
        { accuracy: Location.Accuracy.Balanced, distanceInterval: 50, timeInterval: 30_000 }, share,
      );
      return here;
    } catch {
      setPlaceState((s) => (s === 'on' ? s : 'failed'));
      return null;
    }
  }, [share]);

  const refreshUnread = useCallback(() => {
    api<Conversation[]>('GET', '/conversations')
      .then((list) => setUnread(list.reduce((n, c) => n + c.unread, 0)))
      .catch(() => {});
  }, []);

  useEffect(() => {
    if (status !== 'in') return;
    void locate();
    live.start();
    const stopListening = live.listen((e) => {
      if (e.type === 'ready' || (e.type === 'message' && e.message.conversationId)) refreshUnread();
    });
    const state = AppState.addEventListener('change', (s) => {
      if (s === 'active') live.start();
      else if (s === 'background') live.stop();
    });
    return () => {
      stopListening();
      state.remove();
    };
  }, [status, locate, refreshUnread]);

  const value = useMemo<Session>(() => ({
    status, me, config, place, placeState, unread, notice, retry: boot, setMe, locate, refreshUnread,
    async signedIn({ token, user }) {
      setNotice('');
      setToken(token);
      await saveToken(token);
      setMe(user);
    },
    async signOut() {
      await api('POST', '/auth/sign-out').catch(() => {});
      await clear();
    },
    async refused(why) {
      setNotice(why);
      await clear();
    },
  }), [status, me, config, place, placeState, unread, notice, boot, setMe, locate, refreshUnread, clear]);
  return <Context.Provider value={value}>{children}</Context.Provider>;
}
