import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { FlatList, Keyboard, KeyboardAvoidingView, Platform, Pressable, StyleSheet, TextInput, useWindowDimensions, View } from 'react-native';
import { MapView } from '@/components/Map';
import type { MapProps, Pin } from '@/components/map-types';
import { PersonMenu } from '@/components/PersonMenu';
import { SearchHint } from '@/components/SearchHint';
import { Avatar, Button, Icon, IconButton, T, useLeft } from '@/components/ui';
import { appName } from '@/lib/app-name';
import { api, errorText } from '@/lib/api';
import { cluster } from '@/lib/cluster';
import { distance, people as peopleText, timeLeft, useNow } from '@/lib/format';
import { useSession } from '@/lib/session';
import { color, font, WIDE } from '@/lib/theme';
import type { Bounds, PersonHit, ThreadHit, User } from '@/lib/types';

type Mode = 'people' | 'groups';
const NEAR_ZOOM = 15;

export default function Nearby() {
  const router = useRouter();
  const { place, placeState, locate } = useSession();
  const wide = useWindowDimensions().width >= WIDE;
  const now = useNow();
  const left = useLeft();
  const [mode, setMode] = useState<Mode>('people');
  const [query, setQuery] = useState('');
  const [view, setView] = useState<{ bounds: Bounds; zoom: number } | null>(null);
  const [target, setTarget] = useState<MapProps['target']>(null);
  const [found, setFound] = useState<{ people: PersonHit[]; threads: ThreadHit[] } | null>(null);
  const [chosen, setChosen] = useState<string | null>(null);
  const [menu, setMenu] = useState<User | null>(null);
  const [error, setError] = useState('');
  const [typing, setTyping] = useState(false);
  const list = useRef<FlatList>(null);
  // The map keeps its full height behind the keyboard. A smaller map would show, and so search, a smaller area.
  const [keyboard, setKeyboard] = useState(false);
  const [mapHeight, setMapHeight] = useState(0);
  useEffect(() => {
    const ios = Platform.OS === 'ios';
    const subs = [
      Keyboard.addListener(ios ? 'keyboardWillShow' : 'keyboardDidShow', () => setKeyboard(true)),
      Keyboard.addListener(ios ? 'keyboardWillHide' : 'keyboardDidHide', () => setKeyboard(false)),
    ];
    return () => subs.forEach((x) => x.remove());
  }, []);
  // On a phone the list is only as tall as its rows, and the map gets the rest. A taller map shows more people, which
  // makes the list taller again, so the list may only shrink after the person searches, moves the map or changes tab.
  const [listFloor, setListFloor] = useState(0);
  const contentHeight = useRef(0);
  const mayShrink = useRef(true);
  const flying = useRef(false);
  useEffect(() => { flying.current = !!target; }, [target]);
  useEffect(() => { mayShrink.current = true; }, [query]);
  // A new search starts with the nearest results, even when the list was scrolled down.
  useEffect(() => { list.current?.scrollToOffset({ offset: 0, animated: false }); }, [query]);
  const run = useRef(0);
  const start = useRef(place ? { ...place, zoom: NEAR_ZOOM } : { lat: 20, lng: 20, zoom: 1.2 }).current;

  // Start near the person the first time their position is known.
  const centered = useRef(!!place);
  useEffect(() => {
    if (!place || centered.current) return;
    centered.current = true;
    setTarget({ ...place, zoom: NEAR_ZOOM });
  }, [place]);

  const search = useCallback(async () => {
    if (!view) return;
    const mine = ++run.current;
    const shrink = mayShrink.current;
    const p: Record<string, string> = { q: query };
    for (const [k, v] of Object.entries({ ...view.bounds, ...(place ?? {}) })) p[k] = String(v);
    try {
      const r = await api<{ people: PersonHit[]; threads: ThreadHit[] }>('GET', `/search?${new URLSearchParams(p)}`);
      if (mine !== run.current) return;
      if (shrink) {
        mayShrink.current = false;
        setListFloor(0);
      } else setListFloor((h) => Math.max(h, contentHeight.current));
      setFound(r);
      setError('');
    } catch (e) {
      if (mine === run.current) setError(errorText(e));
    }
  }, [view, query, place]);
  useFocusEffect(useCallback(() => {
    const soon = setTimeout(search, 300);
    const again = setInterval(search, 20_000);
    return () => { clearTimeout(soon); clearInterval(again); };
  }, [search]));

  const persons = useMemo(() => found?.people.filter((p) => Date.parse(p.expiresAt) > now) ?? [], [found, now]);
  const threads = found?.threads ?? [];
  const zoom = view?.zoom ?? start.zoom;

  const openChat = async (user: User) => {
    try {
      const c = await api<{ id: string }>('POST', '/conversations', { userId: user.id });
      router.push({ pathname: '/chat/[id]', params: { id: c.id } });
    } catch (e) {
      setError(errorText(e));
    }
  };
  const openThread = (id: string) => router.push({ pathname: '/thread/[id]', params: { id } });
  const choose = (postId: string) => {
    setChosen(postId);
    list.current?.scrollToOffset({ offset: 0, animated: true });
  };

  const clusters = useMemo(
    () => (mode === 'people' ? cluster(persons, zoom, (p) => p.postId) : cluster(threads, zoom, (t) => t.id, 56)) as { id: string; lat: number; lng: number; items: any[] }[],
    [mode, persons, threads, zoom],
  );
  const pins = useMemo<Pin[]>(() => clusters.map((c) => {
    const one = c.items.length === 1;
    if (mode === 'groups') {
      const count = c.items.reduce((n: number, t: ThreadHit) => n + t.people, 0);
      return {
        id: c.id, lat: c.lat, lng: c.lng,
        label: one ? `${c.items[0].reason}, ${peopleText(count)}` : `${c.items.length} groups, zoom in`,
        node: (
          <View style={s.groupPin}>
            <Icon name="people" size={15} tint="#fff" />
            <T kind="strong" numberOfLines={1} style={{ color: '#fff', fontSize: 14, maxWidth: 130 }}>{one ? c.items[0].reason : `${c.items.length} groups`}</T>
            <View style={s.count}><T kind="strong" style={{ fontSize: 12, lineHeight: 18 }}>{count}</T></View>
          </View>
        ),
      };
    }
    const p: PersonHit = c.items[0];
    return {
      id: c.id, lat: c.lat, lng: c.lng,
      label: one ? `${p.user.name}: ${p.body}` : `${c.items.length} people here, zoom in`,
      node: one
        ? <View style={p.postId === chosen && s.chosenPin}><Avatar user={p.user} size={46} left={left(p.expiresAt, now)} /></View>
        : <View style={s.cluster}><T kind="strong" style={{ color: '#fff' }}>{c.items.length}</T></View>,
    };
  }), [clusters, mode, chosen, now, left]);

  const onPin = (id: string) => {
    const c = clusters.find((x) => x.id === id);
    if (!c) return;
    if (c.items.length > 1 && zoom < 18.5) return setTarget({ lat: c.lat, lng: c.lng, zoom: Math.min(19, zoom + 2) });
    if (mode === 'people') choose(id);
    else openThread(id);
  };
  const goHome = async () => {
    const here = place ?? (await locate());
    if (here) setTarget({ ...here, zoom: NEAR_ZOOM });
  };

  const rows: (PersonHit | ThreadHit)[] = mode === 'people'
    ? [...persons].sort((a, b) => Number(b.postId === chosen) - Number(a.postId === chosen)) : threads;

  const searchBox = (
    <View style={[s.search, typing && { borderColor: color.ink }]}>
      <Icon name="search" size={20} tint={color.muted} />
      <View style={s.searchField}>
        {!query && <SearchHint />}
        <TextInput value={query} onChangeText={(t) => { setQuery(t); setChosen(null); }} maxLength={80}
          accessibilityLabel="Search messages" returnKeyType="search" style={s.searchInput} onFocus={() => setTyping(true)} onBlur={() => setTyping(false)} />
      </View>
      {!!query && <IconButton name="close" label="Clear search" onPress={() => setQuery('')} style={{ width: 32, height: 32 }} />}
    </View>
  );
  const switcher = (
    <View style={s.switch} accessibilityRole="tablist">
      {(['people', 'groups'] as const).map((m) => (
        <Pressable key={m} accessibilityRole="tab" accessibilityState={{ selected: mode === m }} aria-selected={mode === m} onPress={() => { setMode(m); setListFloor(0); }} style={[s.tab, mode === m && s.tabOn]}>
          <T kind="strong" style={mode !== m && { color: color.muted }}>
            {m === 'people' ? 'People' : 'Groups'}{found ? ` ${m === 'people' ? persons.length : threads.length}` : ''}
          </T>
        </Pressable>
      ))}
      <View style={{ flex: 1 }} />
      <Button label="Post" icon="add" onPress={() => router.push('/post')} style={s.post} />
    </View>
  );
  const results = (
    <FlatList
      ref={list} data={rows as any[]} keyExtractor={(x) => x.postId ?? x.id} keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag" style={wide || keyboard ? { flex: 1 } : { flexGrow: 0, flexShrink: 1, minHeight: listFloor }}
      contentContainerStyle={{ paddingBottom: wide ? 16 : 0 }} onContentSizeChange={(_, h) => { contentHeight.current = h; }}
      ListHeaderComponent={error ? <T kind="error" style={{ padding: 16 }}>{error}</T> : undefined}
      ListEmptyComponent={found && !error ? (
        <View style={s.empty}>
          <T kind="strong">{query ? `Nobody here wrote “${query.trim()}”` : 'No active posts in this part of the map'}</T>
          <T style={{ color: color.muted }}>{query ? 'Search uses the exact words. Try fewer words, look at a wider area, or be the first to post it.' : 'Look at a wider area, or be the first to post.'}</T>
          {zoom > 2 && <Button label="Look wider" kind="plain" icon="remove-circle-outline" onPress={() => {
            const b = view!.bounds;
            setTarget({ lat: (b.south + b.north) / 2, lng: b.west <= b.east ? (b.west + b.east) / 2 : b.west, zoom: Math.max(1, zoom - 3) });
          }} />}
        </View>
      ) : undefined}
      renderItem={({ item }) => mode === 'people' ? (
        <View style={[s.row, item.postId === chosen && { backgroundColor: color.accentSoft }]}>
          <Pressable accessibilityRole="button" accessibilityLabel={`More about ${item.user.name}`} onPress={() => setMenu(item.user)}>
            <Avatar user={item.user} size={50} left={left(item.expiresAt, now)} />
          </Pressable>
          <Pressable style={{ flex: 1 }} accessibilityRole="button" accessibilityLabel={`Show ${item.user.name} on the map`}
            onPress={() => { choose(item.postId); setTarget({ lat: item.lat, lng: item.lng, zoom: Math.max(zoom, 17) }); }}>
            <T kind="strong" numberOfLines={1}>{item.user.name}</T>
            <T numberOfLines={2}>{item.body}</T>
            <T kind="small">{place ? `${distance(item.distance)} · ` : ''}{timeLeft(item.expiresAt, now)}</T>
          </Pressable>
          <View style={{ gap: 4 }}>
            <Pressable accessibilityRole="button" accessibilityLabel={`Chat with ${item.user.name}`} onPress={() => openChat(item.user)} style={s.pill}>
              <T kind="strong" style={{ fontSize: 14 }}>Chat</T>
            </Pressable>
            <Pressable accessibilityRole="button" accessibilityLabel={`Open the group ${item.reason}`} onPress={() => openThread(item.threadId)} style={[s.pill, s.pillPlain]}>
              <T kind="strong" style={{ fontSize: 14 }}>Group</T>
            </Pressable>
          </View>
        </View>
      ) : (
        <Pressable accessibilityRole="button" onPress={() => openThread(item.id)} style={({ pressed }) => [s.row, pressed && { backgroundColor: color.wash }]}>
          <View style={s.groupIcon}><T kind="heading" style={{ color: '#fff' }}>{item.people}</T></View>
          <View style={{ flex: 1 }}>
            <T kind="strong" numberOfLines={1}>{item.reason}</T>
            <T numberOfLines={1}>{item.last.name}: {item.last.body}</T>
            <T kind="small">{peopleText(item.people)}{place ? ` · ${distance(item.distance)}` : ''}</T>
          </View>
          <Icon name="chevron-forward" size={20} tint={color.muted} />
        </Pressable>
      )}
    />
  );
  const map = (
    <View style={{ flex: 1, overflow: 'hidden' }} onLayout={(e) => { if (!keyboard) setMapHeight(e.nativeEvent.layout.height); }}>
      <View style={keyboard && !wide ? { height: mapHeight } : { flex: 1 }}>
        <MapView start={start} target={target} pins={pins} me={place} onMove={(bounds, z, byHand) => {
          if (byHand || flying.current) mayShrink.current = true;
          flying.current = false;
          setView({ bounds, zoom: z });
        }} onPin={onPin} />
      </View>
      <IconButton name="locate" label="Go to where I am" onPress={goHome} style={s.locate} />
    </View>
  );
  const permission = (placeState === 'denied' || placeState === 'failed') && !place && (
    <View style={s.notice}>
      <T kind="small" style={{ flex: 1, color: color.ink }}>
        {placeState === 'denied' ? `Location is off. Allow it for ${appName} in your settings to see who is near you and to post.` : 'We could not find where you are.'}
      </T>
      <Pressable accessibilityRole="button" onPress={goHome} hitSlop={10}><T kind="strong" style={{ fontSize: 14, textDecorationLine: 'underline' }}>Try again</T></Pressable>
    </View>
  );

  return (
    <KeyboardAvoidingView behavior={Platform.OS === 'web' ? undefined : 'padding'} style={{ flex: 1, backgroundColor: color.surface, flexDirection: wide ? 'row' : 'column' }}>
      {wide ? (
        <>
          <View style={s.side}>
            <View style={{ padding: 16, paddingBottom: 8, gap: 12 }}><T kind="title">Nearby</T>{searchBox}</View>
            {permission}{switcher}{results}
          </View>
          {map}
        </>
      ) : (
        <>
          {map}
          {permission}
          <View style={keyboard ? s.panelTyping : s.panel}>{switcher}{results}</View>
          <View style={s.bottomSearch}>{searchBox}</View>
        </>
      )}
      <PersonMenu user={menu} onChat={openChat} onBlocked={search} onClose={() => setMenu(null)} />
    </KeyboardAvoidingView>
  );
}
const s = StyleSheet.create({
  side: { width: 400, borderRightWidth: 1, borderRightColor: color.line },
  // A height, not flex: the phone apps keep using the old height as the flex basis, which pushes the tabs under the clock.
  panelTyping: { flexShrink: 1, height: '62%' },
  panel: { flexShrink: 1, minHeight: 130, maxHeight: '48%' },
  search: { flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: color.wash, borderRadius: 14, paddingHorizontal: 12, height: 42, borderWidth: 1.5, borderColor: 'transparent' },
  bottomSearch: { paddingHorizontal: 12, paddingVertical: 7, borderTopWidth: 1, borderTopColor: color.line },
  searchField: { flex: 1, minWidth: 0, justifyContent: 'center' },
  searchInput: { width: '100%', height: 38, padding: 0, outlineStyle: 'none' as 'solid', fontFamily: font.body, fontSize: 16, color: color.ink },
  switch: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16, gap: 20, borderBottomWidth: 1, borderBottomColor: color.line },
  tab: { minHeight: 56, justifyContent: 'center', borderBottomWidth: 3, borderBottomColor: 'transparent' },
  tabOn: { borderBottomColor: color.accent },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: color.line },
  pill: { minHeight: 32, paddingHorizontal: 14, borderRadius: 16, backgroundColor: color.accent, alignItems: 'center', justifyContent: 'center' },
  pillPlain: { backgroundColor: color.wash },
  empty: { padding: 20, gap: 10, alignItems: 'flex-start' },
  groupIcon: { width: 50, height: 50, borderRadius: 14, backgroundColor: color.ink, alignItems: 'center', justifyContent: 'center' },
  groupPin: { flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: color.ink, borderRadius: 12, paddingHorizontal: 9, height: 34, borderWidth: 2, borderColor: '#fff' },
  count: { minWidth: 20, height: 20, paddingHorizontal: 5, borderRadius: 10, backgroundColor: color.accent, alignItems: 'center', justifyContent: 'center' },
  cluster: { width: 46, height: 46, borderRadius: 23, backgroundColor: color.ink, borderWidth: 4, borderColor: color.accent, alignItems: 'center', justifyContent: 'center' },
  chosenPin: { transform: [{ scale: 1.25 }] },
  locate: { position: 'absolute', left: 12, bottom: 12, backgroundColor: color.surface, borderWidth: 1, borderColor: color.line },
  notice: { flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: color.accentSoft, paddingHorizontal: 16, paddingVertical: 10 },
  post: { minHeight: 40, paddingHorizontal: 16, borderRadius: 20 },
});
