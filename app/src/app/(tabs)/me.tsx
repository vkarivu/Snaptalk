import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ProfileForm } from '@/components/ProfileForm';
import { Avatar, Button, Sheet, T } from '@/components/ui';
import { api, errorText } from '@/lib/api';
import { timeLeft, useNow } from '@/lib/format';
import { useSession } from '@/lib/session';
import { color } from '@/lib/theme';
import type { User } from '@/lib/types';

interface MyPost { id: string; body: string; reason: string; threadId: string; expiresAt: string }

export default function Me() {
  const router = useRouter();
  const { me, place, reports, locate, signOut } = useSession();
  const { top } = useSafeAreaInsets();
  const now = useNow();
  const [posts, setPosts] = useState<MyPost[]>([]);
  const [blocked, setBlocked] = useState<User[]>([]);
  const [editing, setEditing] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const [error, setError] = useState('');
  const load = useCallback(() => {
    Promise.all([api<MyPost[]>('GET', '/me/posts'), api<User[]>('GET', '/blocks')])
      .then(([p, b]) => { setPosts(p); setBlocked(b); setError(''); }, (e) => setError(errorText(e)));
  }, []);
  useFocusEffect(load);
  const act = (work: Promise<unknown>) => work.then(load, (e) => setError(errorText(e)));
  if (!me) return null;
  return (
    <ScrollView style={{ backgroundColor: color.surface }} automaticallyAdjustKeyboardInsets keyboardShouldPersistTaps="handled" contentContainerStyle={[s.page, { paddingTop: top + 16 }]}>
      <T kind="title">Me</T>
      {!!error && <T kind="error">{error}</T>}
      {editing ? <ProfileForm submit="Save" onDone={() => setEditing(false)} /> : (
        <View style={s.line}>
          <Avatar user={me} size={72} />
          <View style={{ flex: 1 }}><T kind="heading">{me.name}</T>{me.email && <T kind="small">{me.email}</T>}</View>
          <Button label="Edit" kind="plain" onPress={() => setEditing(true)} />
        </View>
      )}
      <View style={s.section}>
        <T kind="heading">My location</T>
        {place
          ? <T style={{ color: color.muted }}>{place.lat.toFixed(5)}, {place.lng.toFixed(5)}. Only you see this. Others see an approximate pin while you have an active post.</T>
          : <><T style={{ color: color.muted }}>Your location is off, so you cannot post or see who is near you.</T><Button label="Share my location" kind="plain" onPress={() => void locate()} /></>}
      </View>
      <View style={s.section}>
        <T kind="heading">My active posts</T>
        {posts.length === 0 && <T style={{ color: color.muted }}>You have no active posts, so you are not on the map.</T>}
        {posts.map((p) => (
          <View key={p.id} style={s.line}>
            <Pressable style={{ flex: 1 }} accessibilityRole="button" onPress={() => router.push({ pathname: '/thread/[id]', params: { id: p.threadId } })}>
              <T kind="strong">{p.reason}</T><T numberOfLines={2}>{p.body}</T><T kind="small">{timeLeft(p.expiresAt, now)}</T>
            </Pressable>
            <Button label="Delete" kind="plain" onPress={() => act(api('DELETE', `/posts/${p.id}`))} />
          </View>
        ))}
      </View>
      {blocked.length > 0 && (
        <View style={s.section}>
          <T kind="heading">Blocked people</T>
          {blocked.map((u) => (
            <View key={u.id} style={s.line}><Avatar user={u} size={40} /><T style={{ flex: 1 }}>{u.name}</T><Button label="Unblock" kind="plain" onPress={() => act(api('DELETE', `/blocks/${u.id}`))} /></View>
          ))}
        </View>
      )}
      <View style={s.section}>
        {me.owner && <Button label={`Reports (${reports})`} kind="plain" icon="flag-outline" onPress={() => router.push('/reports')} />}
        <Button label="Privacy and community rules" kind="plain" onPress={() => router.push('/rules')} />
        <Button label="Sign out" kind="plain" onPress={signOut} />
        <Button label="Delete my account" kind="danger" onPress={() => setLeaving(true)} />
      </View>
      <Sheet open={leaving} title="Delete your account?" text="Your profile, posts, chats and messages are deleted now. This cannot be undone." onClose={() => setLeaving(false)}
        actions={[{ label: 'Delete everything', icon: 'trash-outline', danger: true, onPress: () => { setLeaving(false); api('DELETE', '/me').then(signOut, (e) => setError(errorText(e))); } }]} />
    </ScrollView>
  );
}
const s = StyleSheet.create({
  page: { width: '100%', maxWidth: 600, alignSelf: 'center', padding: 16, paddingBottom: 40, gap: 20 },
  line: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  section: { gap: 12, borderTopWidth: 1, borderTopColor: color.line, paddingTop: 20 },
});
