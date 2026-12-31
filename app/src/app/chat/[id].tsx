import { useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { View } from 'react-native';
import { Chat } from '@/components/Chat';
import { PersonMenu } from '@/components/PersonMenu';
import { Avatar, Button, Center, IconButton, Loading, T, TopBar } from '@/components/ui';
import { api, errorText } from '@/lib/api';
import { useSession } from '@/lib/session';
import type { User } from '@/lib/types';

export default function PrivateChat() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const { refreshUnread } = useSession();
  const [user, setUser] = useState<User | null>(null);
  const [error, setError] = useState('');
  const [menu, setMenu] = useState<{ messageId?: string } | null>(null);
  useEffect(() => {
    api<{ user: User }>('GET', `/conversations/${id}`).then((c) => setUser(c.user), (e) => setError(errorText(e)));
  }, [id]);
  const read = useCallback(() => {
    api('POST', `/conversations/${id}/read`).then(refreshUnread, () => {});
  }, [id, refreshUnread]);
  return (
    <View style={{ flex: 1 }}>
      <TopBar title={user?.name ?? 'Chat'} sub="Private chat" fallback="/chats"
        left={user && <Avatar user={user} size={40} />}
        right={user && <IconButton name="ellipsis-horizontal" label="Report or block" onPress={() => setMenu({})} />} />
      {!user ? (error ? <Center><T style={{ textAlign: 'center' }}>{error}</T><Button label="Back to chats" kind="plain" onPress={() => router.replace('/chats')} /></Center> : <Loading />) : (
        <Chat path={`/conversations/${id}`} id={id} group={false} onIncoming={read} empty={`Say hello to ${user.name}. Messages disappear after 24 hours.`}
          onMessage={(m) => setMenu({ messageId: m.id })} />
      )}
      <PersonMenu user={menu ? user : null} messageId={menu?.messageId} onBlocked={() => router.replace('/chats')} onClose={() => setMenu(null)} />
    </View>
  );
}
