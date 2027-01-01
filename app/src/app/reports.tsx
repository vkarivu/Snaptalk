import { useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { REASONS } from '@/components/PersonMenu';
import { Avatar, Button, Sheet, T, TopBar } from '@/components/ui';
import { api, errorText } from '@/lib/api';
import { useSession } from '@/lib/session';
import { color } from '@/lib/theme';
import type { Report } from '@/lib/types';

const label = (reason: string) => REASONS.find(([key]) => key === reason)?.[1] ?? reason;

/** Only for the owner of the app. The server refuses everyone else. */
export default function Reports() {
  const { refreshReports } = useSession();
  const [reports, setReports] = useState<Report[] | null>(null);
  const [removing, setRemoving] = useState<Report | null>(null);
  const [error, setError] = useState('');
  const load = useCallback(() => {
    refreshReports();
    api<Report[]>('GET', '/reports').then((r) => { setReports(r); setError(''); }, (e) => setError(errorText(e)));
  }, [refreshReports]);
  useFocusEffect(load);
  const act = (work: Promise<unknown>) => work.then(load, (e) => setError(errorText(e)));
  return (
    <View style={{ flex: 1, backgroundColor: color.surface }}>
      <TopBar title="Reports" fallback="/me" />
      <ScrollView contentContainerStyle={s.page}>
        {!!error && <T kind="error" accessibilityLiveRegion="polite">{error}</T>}
        {reports?.length === 0 && <T style={{ color: color.muted }}>No open reports.</T>}
        {reports?.map((r) => (
          <View key={r.id} style={s.card}>
            <View style={s.line}>
              <Avatar user={r.user ?? { name: r.name, avatar: null }} size={48} />
              <View style={{ flex: 1 }}>
                <T kind="heading">{r.name}</T>
                <T kind="small">{label(r.reason)}, {new Date(r.createdAt).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' })}</T>
              </View>
            </View>
            <T selectable>{r.text ? `“${r.text}”` : 'No text was saved with this report.'}</T>
            {!r.user && <T kind="small">This account no longer exists.</T>}
            {r.reason === 'child' && <T kind="small">If a child was harmed, save a copy and report it at report.cybertip.org before you remove the account. Removing it deletes this report.</T>}
            <View style={s.line}>
              <Button label="Dismiss" kind="plain" style={{ flex: 1 }} onPress={() => act(api('DELETE', `/reports/${r.id}`))} />
              {r.user && <Button label="Remove account" kind="danger" style={{ flex: 1 }} onPress={() => setRemoving(r)} />}
            </View>
          </View>
        ))}
      </ScrollView>
      <Sheet open={!!removing} title={`Remove ${removing?.name}?`} onClose={() => setRemoving(null)}
        text="Their account, posts and messages are deleted now, with all reports about them. They cannot sign up again with the same Google or Apple account. This cannot be undone."
        actions={[{ label: 'Remove for good', icon: 'trash-outline', danger: true, onPress: () => { const id = removing!.id; setRemoving(null); act(api('POST', `/reports/${id}/remove`)); } }]} />
    </View>
  );
}
const s = StyleSheet.create({
  page: { width: '100%', maxWidth: 640, alignSelf: 'center', padding: 16, gap: 16 },
  card: { gap: 12, padding: 16, borderRadius: 16, borderWidth: 1, borderColor: color.line },
  line: { flexDirection: 'row', alignItems: 'center', gap: 12 },
});
