import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useState } from 'react';
import { FlatList, Pressable, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Avatar, Button, Center, Loading, T, useLeft } from '@/components/ui';
import { api, errorText } from '@/lib/api';
import { timeLeft, useNow } from '@/lib/format';
import { live } from '@/lib/live';
import { color } from '@/lib/theme';
import type { Conversation } from '@/lib/types';

export default function Chats() {
  const router = useRouter();
  const { top } = useSafeAreaInsets();
  const now = useNow();
  const left = useLeft();
  const [list, setList] = useState<Conversation[] | null>(null);
  const [error, setError] = useState('');
  useFocusEffect(useCallback(() => {
    const load = () => api<Conversation[]>('GET', '/conversations').then((l) => { setList(l); setError(''); }, (e) => setError(errorText(e)));
    void load();
    return live.listen((e) => { if (e.type === 'ready' || (e.type === 'message' && e.message.conversationId)) void load(); });
  }, []));
  const shown = list?.filter((c) => Date.parse(c.last.expiresAt) > now);
  return (
    <View style={{ flex: 1, backgroundColor: color.surface }}>
      <View style={s.column}>
        <T kind="title" style={{ paddingHorizontal: 16, paddingTop: top + 16, paddingBottom: 12 }}>Chats</T>
        {!!error && <T kind="error" style={{ padding: 16 }}>{error}</T>}
        {!shown ? (!error && <Loading />) : shown.length === 0 ? (
          <Center>
            <T kind="heading">No private chats right now</T>
            <T style={{ color: color.muted, textAlign: 'center' }}>Find someone on the map and tap Chat. Chats leave this list 24 hours after the last message.</T>
            <Button label="Open the map" onPress={() => router.navigate('/')} />
          </Center>
        ) : (
          <FlatList data={shown} keyExtractor={(c) => c.id} renderItem={({ item: c }) => (
            <Pressable accessibilityRole="button" onPress={() => router.push({ pathname: '/chat/[id]', params: { id: c.id } })} style={({ pressed }) => [s.row, pressed && { backgroundColor: color.wash }]}>
              <Avatar user={c.user} size={52} left={left(c.last.expiresAt, now)} />
              <View style={{ flex: 1 }}>
                <T kind="strong" numberOfLines={1}>{c.user.name}</T>
                <T numberOfLines={1} style={!c.unread && { color: color.muted }}>{c.last.mine ? 'You: ' : ''}{c.last.body}</T>
                <T kind="small">{timeLeft(c.last.expiresAt, now)}</T>
              </View>
              {c.unread > 0 && <View style={s.badge} accessibilityLabel={`${c.unread} unread`}><T kind="strong" style={{ fontSize: 13 }}>{c.unread}</T></View>}
            </Pressable>
          )} />
        )}
      </View>
    </View>
  );
}
const s = StyleSheet.create({
  column: { flex: 1, width: '100%', maxWidth: 760, alignSelf: 'center' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: color.line },
  badge: { minWidth: 26, height: 26, paddingHorizontal: 7, borderRadius: 13, backgroundColor: color.accent, alignItems: 'center', justifyContent: 'center' },
});
