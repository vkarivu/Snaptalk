import { useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { Button, Field, T, TopBar } from '@/components/ui';
import { appName } from '@/lib/app-name';
import { api, errorText } from '@/lib/api';
import { people } from '@/lib/format';
import { useSession } from '@/lib/session';
import { color } from '@/lib/theme';

export default function Post() {
  const router = useRouter();
  const { place, locate, config } = useSession();
  const [reason, setReason] = useState('');
  const [body, setBody] = useState('');
  const [nearby, setNearby] = useState<{ threadId: string; reason: string; people: number }[]>([]);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const lat = place?.lat;
  const lng = place?.lng;
  useEffect(() => {
    if (lat === undefined || lng === undefined) return;
    api<typeof nearby>('GET', `/reasons?lat=${lat}&lng=${lng}`).then(setNearby, () => {});
  }, [lat, lng]);

  const send = async () => {
    setBusy(true);
    setError('');
    try {
      const here = await locate();
      if (!here) throw new Error(`${appName} needs your location to post. Allow it in your settings, then try again.`);
      const r = await api<{ threadId: string }>('POST', '/posts', { reason: reason.trim(), body: body.trim(), ...here });
      router.replace({ pathname: '/thread/[id]', params: { id: r.threadId } });
    } catch (e) {
      setError(errorText(e));
      setBusy(false);
    }
  };
  return (
    <View style={{ flex: 1, backgroundColor: color.surface }}>
      <TopBar title="New post" modal />
      <ScrollView automaticallyAdjustKeyboardInsets keyboardShouldPersistTaps="handled" contentContainerStyle={s.page}>
        <Field label="Why are you here?" value={reason} onChangeText={setReason} maxLength={80} autoFocus placeholder="Visa interview"
          hint="People nearby who use the same words join the same group." />
        {nearby.length > 0 && (
          <View style={{ gap: 8 }}>
            <T kind="small">Groups already here. Tap one to join it.</T>
            <View style={s.chips}>
              {nearby.map((n) => (
                <Pressable key={n.threadId} accessibilityRole="button" onPress={() => setReason(n.reason)} style={[s.chip, reason === n.reason && s.chipOn]}>
                  <T kind="strong" style={{ fontSize: 15 }}>{n.reason}</T><T kind="small">{people(n.people)}</T>
                </Pressable>
              ))}
            </View>
          </View>
        )}
        <Field label="Message (optional)" value={body} onChangeText={setBody} maxLength={500} multiline placeholder="My slot is at 10. Anyone else waiting outside?" />
        {!!error && <T kind="error" accessibilityLiveRegion="polite">{error}</T>}
        <Button label="Post" onPress={send} busy={busy} disabled={!reason.trim()} />
        <T kind="small">People see your name, picture and an approximate pin for {config?.lifetimeHours ?? 24} hours. Then the post is deleted.</T>
      </ScrollView>
    </View>
  );
}
const s = StyleSheet.create({
  page: { width: '100%', maxWidth: 560, alignSelf: 'center', padding: 20, gap: 20 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: { minHeight: 40, flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 14, borderRadius: 20, borderWidth: 1.5, borderColor: color.line },
  chipOn: { borderColor: color.accent, backgroundColor: color.accentSoft },
});
