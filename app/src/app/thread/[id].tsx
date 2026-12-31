import { useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { View } from 'react-native';
import { Chat } from '@/components/Chat';
import { PersonMenu } from '@/components/PersonMenu';
import { Button, Center, Loading, T, TopBar } from '@/components/ui';
import { api, errorText } from '@/lib/api';
import { people } from '@/lib/format';
import { live } from '@/lib/live';
import type { User } from '@/lib/types';

export default function Thread() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const [info, setInfo] = useState<{ reason: string; people: number } | null>(null);
  const [error, setError] = useState('');
  const [menu, setMenu] = useState<{ user: User; messageId?: string } | null>(null);
  const [version, setVersion] = useState(0);

  const load = useCallback(() => {
    api<{ reason: string; people: number }>('GET', `/threads/${id}`).then((t) => { setInfo(t); setError(''); }, (e) => setError(errorText(e)));
  }, [id]);
  useEffect(load, [load, version]);
  useEffect(() => live.watch(id), [id]);

  const openChat = async (user: User) => {
    try {
      const c = await api<{ id: string }>('POST', '/conversations', { userId: user.id });
      router.push({ pathname: '/chat/[id]', params: { id: c.id } });
    } catch (e) {
      setError(errorText(e));
    }
  };
  return (
    <View style={{ flex: 1 }}>
      <TopBar title={info?.reason ?? 'Group'} sub={info ? people(info.people) : undefined} />
      {!info ? (error ? <Center><T style={{ textAlign: 'center' }}>{error}</T><Button label="Back to the map" kind="plain" onPress={() => router.replace('/')} /></Center> : <Loading />) : (
        <Chat key={version} path={`/threads/${id}`} id={id} group empty="No messages you can see." onIncoming={load}
          header={error ? <T kind="error" style={{ padding: 12 }}>{error}</T> : undefined}
          onPerson={(user) => setMenu({ user })} onMessage={(m) => setMenu({ user: m.user, messageId: m.id })} />
      )}
      <PersonMenu user={menu?.user ?? null} messageId={menu?.messageId} onChat={openChat} onBlocked={() => setVersion((v) => v + 1)} onClose={() => setMenu(null)} />
    </View>
  );
}
