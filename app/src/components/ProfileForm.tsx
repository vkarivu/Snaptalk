import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import * as ImagePicker from 'expo-image-picker';
import { useState } from 'react';
import { View } from 'react-native';
import { api, errorText } from '@/lib/api';
import { useSession } from '@/lib/session';
import type { Me } from '@/lib/types';
import { Avatar, Button, Field, T } from './ui';

export function ProfileForm({ submit, onDone }: { submit: string; onDone?(): void }) {
  const { me, setMe } = useSession();
  const [name, setName] = useState(me?.name ?? '');
  const [picture, setPicture] = useState<{ uri: string; base64: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const choose = async () => {
    setError('');
    try {
      const picked = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], allowsEditing: true, aspect: [1, 1] });
      const a = picked.assets?.[0];
      if (!a) return;
      const side = Math.min(a.width, a.height);
      const context = ImageManipulator.manipulate(a.uri);
      context.crop({ originX: (a.width - side) / 2, originY: (a.height - side) / 2, width: side, height: side });
      context.resize({ width: 512, height: 512 });
      const out = await (await context.renderAsync()).saveAsync({ base64: true, compress: 0.8, format: SaveFormat.JPEG });
      setPicture({ uri: out.uri, base64: out.base64!.replace(/^data:[^,]*,/, '') });
    } catch {
      setError('That picture could not be opened. Try another one.');
    }
  };
  const save = async () => {
    if (!name.trim()) return setError('Enter the name people should see.');
    setBusy(true);
    setError('');
    try {
      if (picture) await api('PUT', '/me/avatar', { image: picture.base64 });
      setMe(await api<Me>('PATCH', '/me', { name: name.trim() }));
      setPicture(null);
      onDone?.();
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <View style={{ gap: 20 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 16 }}>
        <Avatar user={{ name: name || '?', avatar: picture?.uri ?? me?.avatar ?? null }} size={84} />
        <Button label={picture || me?.avatar ? 'Change picture' : 'Add picture'} kind="plain" icon="image-outline" onPress={choose} />
      </View>
      <Field label="Name" value={name} onChangeText={setName} maxLength={50} autoComplete="name" placeholder="How people nearby will know you" />
      {!!error && <T kind="error" accessibilityLiveRegion="polite">{error}</T>}
      <Button label={submit} onPress={save} busy={busy} />
    </View>
  );
}
