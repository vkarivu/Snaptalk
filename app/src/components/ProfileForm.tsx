import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import * as ImagePicker from 'expo-image-picker';
import { useState } from 'react';
import { View } from 'react-native';
import { api, ApiError, errorText } from '@/lib/api';
import { useSession } from '@/lib/session';
import type { Me } from '@/lib/types';
import { Avatar, Button, Field, Sheet, T } from './ui';

const months = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const digits = (s: string) => s.replace(/\D/g, '');

export function ProfileForm({ submit, onDone }: { submit: string; onDone?(): void }) {
  const { me, setMe, refused } = useSession();
  const [name, setName] = useState(me?.name ?? '');
  const [picture, setPicture] = useState<{ uri: string; base64: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const [month, setMonth] = useState('');
  const [day, setDay] = useState('');
  const [year, setYear] = useState('');
  const [checking, setChecking] = useState(false);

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
  const askAge = me?.needsBirthDate ?? false;
  const iso = `${year}-${month.padStart(2, '0')}-${day.padStart(2, '0')}`;
  const save = async () => {
    setChecking(false);
    setBusy(true);
    setError('');
    try {
      let saved = await api<Me>('PATCH', '/me', { name: name.trim(), ...(askAge ? { birthDate: iso } : {}) });
      if (picture) saved = await api<Me>('PUT', '/me/avatar', { image: picture.base64 });
      setMe(saved);
      setPicture(null);
      onDone?.();
    } catch (e) {
      if (askAge && e instanceof ApiError && e.status === 403) return void refused(e.message);
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  };
  const next = () => {
    if (!name.trim()) return setError('Enter the name people should see.');
    if (!askAge) return void save();
    const real = new Date(`${iso}T00:00:00Z`);
    if (year.length !== 4 || Number.isNaN(real.getTime()) || real.toISOString().slice(0, 10) !== iso) {
      return setError('Enter your birth date as month, day and year, for example 5, 17 and 1990.');
    }
    setError('');
    setChecking(true);
  };
  return (
    <View style={{ gap: 20 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 16 }}>
        <Avatar user={{ name: name || '?', avatar: picture?.uri ?? me?.avatar ?? null }} size={84} />
        <Button label={picture || me?.avatar ? 'Change picture' : 'Add picture'} kind="plain" icon="image-outline" onPress={choose} />
      </View>
      <Field label="Name" value={name} onChangeText={setName} maxLength={50} autoComplete="name" placeholder="How people nearby will know you" />
      {askAge && (
        <View style={{ gap: 6 }}>
          <T kind="strong">Birth date</T>
          <View style={{ flexDirection: 'row', gap: 12 }}>
            <View style={{ flex: 1 }}><Field label="Month" value={month} onChangeText={(v) => setMonth(digits(v))} maxLength={2} inputMode="numeric" placeholder="MM" /></View>
            <View style={{ flex: 1 }}><Field label="Day" value={day} onChangeText={(v) => setDay(digits(v))} maxLength={2} inputMode="numeric" placeholder="DD" /></View>
            <View style={{ flex: 1.4 }}><Field label="Year" value={year} onChangeText={(v) => setYear(digits(v))} maxLength={4} inputMode="numeric" placeholder="YYYY" /></View>
          </View>
          <T kind="small">Only used once, to check your age. It is not saved or shown to anyone.</T>
        </View>
      )}
      {!!error && <T kind="error" accessibilityLiveRegion="polite">{error}</T>}
      <Button label={submit} onPress={next} busy={busy} />
      <Sheet open={checking} onClose={() => setChecking(false)} title="Is this your birth date?"
        text={`${months[Number(month) - 1]} ${Number(day)}, ${year}`}
        actions={[{ label: 'Yes, that is right', icon: 'checkmark', onPress: () => void save() }]} />
    </View>
  );
}
