import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { FlatList, KeyboardAvoidingView, Platform, Pressable, StyleSheet, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { api, errorText } from '@/lib/api';
import { clock, timeLeft, useNow } from '@/lib/format';
import { live } from '@/lib/live';
import { useSession } from '@/lib/session';
import { color, font } from '@/lib/theme';
import type { Message, User } from '@/lib/types';
import { Avatar, Center, Icon, Loading, T } from './ui';

/** The message list and composer, shared by groups and one-to-one chats. */
export function Chat({ path, id, group, header, empty, onPerson, onMessage, onIncoming }: {
  path: string; id: string; group: boolean; header?: ReactNode; empty: string;
  onPerson?(user: User): void; onMessage(m: Message): void; onIncoming?(): void;
}) {
  const { me } = useSession();
  const { bottom } = useSafeAreaInsets();
  const now = useNow();
  const [messages, setMessages] = useState<Message[] | null>(null);
  const [more, setMore] = useState(false);
  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');
  const loadingMore = useRef(false);
  const incoming = useRef(onIncoming);
  incoming.current = onIncoming;

  const merge = useCallback((list: Message[]) => setMessages((old) => {
    const all = new Map((old ?? []).map((m) => [m.id, m]));
    list.forEach((m) => all.set(m.id, m));
    return [...all.values()].sort((a, b) => Number(a.id) - Number(b.id));
  }), []);
  const load = useCallback(async () => {
    try {
      const r = await api<{ messages: Message[]; more: boolean }>('GET', `${path}/messages`);
      setMessages(r.messages);
      setMore(r.more);
      setError('');
      incoming.current?.();
    } catch (e) {
      setError(errorText(e));
    }
  }, [path]);
  useEffect(() => {
    void load();
    return live.listen((e) => {
      if (e.type === 'ready') void load();
      else if (e.type === 'deleted') setMessages((old) => old?.filter((m) => m.id !== e.messageId) ?? null);
      else if (e.type === 'message' && (group ? e.message.threadId : e.message.conversationId) === id) {
        merge([e.message]);
        incoming.current?.();
      }
    });
  }, [load, merge, id, group]);

  const older = async () => {
    if (!more || loadingMore.current || !messages?.length) return;
    loadingMore.current = true;
    try {
      const r = await api<{ messages: Message[]; more: boolean }>('GET', `${path}/messages?before=${messages[0]!.id}`);
      merge(r.messages);
      setMore(r.more);
    } catch { /* scrolling again retries */ }
    loadingMore.current = false;
  };
  const send = async () => {
    const body = draft.trim();
    if (!body || sending) return;
    setSending(true);
    setError('');
    try {
      merge([await api<Message>('POST', `${path}/messages`, { body })]);
      setDraft((d) => (d.trim() === body ? '' : d));
    } catch (e) {
      setError(errorText(e));
    } finally {
      setSending(false);
    }
  };

  // Newest first, because the list is drawn upside down so it opens at the latest message.
  const shown = useMemo(
    () => messages?.filter((m) => Date.parse(m.expiresAt) > now).reverse() ?? null, [messages, now],
  );
  return (
    <KeyboardAvoidingView style={{ flex: 1, backgroundColor: color.wash }} behavior={Platform.OS === 'web' ? undefined : 'padding'}>
      {header}
      {!shown ? (error ? <Center><T kind="error">{error}</T></Center> : <Loading />)
        : shown.length === 0 ? <Center><T style={{ color: color.muted, textAlign: 'center' }}>{empty}</T></Center>
        : (
          <FlatList
            inverted data={shown} keyExtractor={(m) => m.id} onEndReached={older} onEndReachedThreshold={0.4}
            contentContainerStyle={s.list} keyboardShouldPersistTaps="handled"
            renderItem={({ item: m, index }) => {
              const mine = m.user.id === me?.id;
              const first = shown[index + 1]?.user.id !== m.user.id;
              return (
                <View style={[s.row, mine && { justifyContent: 'flex-end' }, first && { marginTop: 6 }]}>
                  {group && !mine && (
                    <View style={{ width: 30 }}>
                      {first && (
                        <Pressable accessibilityRole="button" accessibilityLabel={`Open ${m.user.name}`} onPress={() => onPerson?.(m.user)}>
                          <Avatar user={m.user} size={30} />
                        </Pressable>
                      )}
                    </View>
                  )}
                  <Pressable
                    onPress={mine ? undefined : () => onMessage(m)} disabled={mine} hitSlop={2}
                    accessibilityLabel={`${mine ? 'You' : m.user.name}: ${m.body}`} accessibilityHint={mine ? undefined : 'Opens report and block'}
                    style={[s.bubble, mine ? s.mine : s.theirs, m.isPost && s.post]}
                  >
                    {(m.isPost || (group && !mine && first)) && (
                      <View style={s.head}>
                        {group && !mine && first && <T kind="strong" numberOfLines={1} style={s.name}>{m.user.name}</T>}
                        {m.isPost && (
                          <View style={s.posted}>
                            <Icon name="location" size={11} />
                            <T kind="small" style={[s.meta, { color: color.ink }]}>posted here</T>
                          </View>
                        )}
                      </View>
                    )}
                    {/* The time sits beside a short message and drops below a long one. */}
                    <View style={s.content}>
                      <T style={[s.body, mine && !m.isPost && { color: '#fff' }]} selectable>{m.body}</T>
                      <T kind="small" style={[s.meta, s.time, mine && !m.isPost && { color: '#C5CBE2' }]}>
                        {clock(m.createdAt)} · {timeLeft(m.expiresAt, now)}
                      </T>
                    </View>
                  </Pressable>
                </View>
              );
            }}
          />
        )}
      {!!error && !!shown && <T kind="error" style={{ paddingHorizontal: 16, paddingVertical: 6 }} accessibilityLiveRegion="polite">{error}</T>}
      <View style={[s.composer, { paddingBottom: Math.max(bottom, 10) }]}>
        <TextInput
          value={draft} onChangeText={setDraft} maxLength={1000} multiline numberOfLines={1} placeholder="Message" accessibilityLabel="Message"
          placeholderTextColor={color.muted} style={s.input} editable={!!shown}
          onKeyPress={(e: any) => {
            // Enter sends in the browser. Shift+Enter adds a line. Skip while an input method is composing.
            if (Platform.OS === 'web' && e.nativeEvent.key === 'Enter' && !e.nativeEvent.shiftKey && !e.nativeEvent.isComposing) {
              e.preventDefault();
              void send();
            }
          }}
        />
        <Pressable accessibilityRole="button" accessibilityLabel="Send" disabled={!draft.trim() || sending} onPress={send}
          style={[s.send, (!draft.trim() || sending) && { opacity: 0.4 }]}>
          <Icon name="arrow-up" size={22} />
        </Pressable>
      </View>
    </KeyboardAvoidingView>
  );
}
const s = StyleSheet.create({
  list: { padding: 12, width: '100%', maxWidth: 760, alignSelf: 'center', gap: 3 },
  row: { flexDirection: 'row', gap: 6, alignItems: 'flex-start' },
  bubble: { maxWidth: '80%', borderRadius: 12, paddingHorizontal: 9, paddingVertical: 5 },
  mine: { backgroundColor: color.ink },
  theirs: { backgroundColor: color.surface },
  post: { backgroundColor: color.accentSoft, borderWidth: 1, borderColor: color.accent },
  head: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  name: { fontSize: 13, lineHeight: 18, flexShrink: 1 },
  posted: { flexDirection: 'row', alignItems: 'center', gap: 2 },
  content: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'flex-end', columnGap: 8 },
  body: { fontSize: 15, lineHeight: 20, maxWidth: '100%' },
  meta: { fontSize: 11, lineHeight: 15 },
  time: { marginLeft: 'auto' },
  composer: { flexDirection: 'row', alignItems: 'flex-end', gap: 8, paddingHorizontal: 12, paddingTop: 10, backgroundColor: color.surface, borderTopWidth: 1, borderTopColor: color.line },
  input: { flex: 1, maxHeight: 120, minHeight: 44, borderRadius: 22, backgroundColor: color.wash, paddingHorizontal: 16, paddingVertical: 11, fontFamily: font.body, fontSize: 16, color: color.ink },
  send: { width: 44, height: 44, borderRadius: 22, backgroundColor: color.accent, alignItems: 'center', justifyContent: 'center' },
});
