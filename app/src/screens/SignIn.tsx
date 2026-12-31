import { useState } from 'react';
import { Image, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Rules } from '@/screens/Rules';
import { AppleButton } from '@/components/AppleButton';
import { GoogleButton, googleReady } from '@/components/GoogleButton';
import { Button, Field, T } from '@/components/ui';
import { appName } from '@/lib/app-name';
import { api, errorText } from '@/lib/api';
import { useSession } from '@/lib/session';
import { color, font } from '@/lib/theme';
import type { Me } from '@/lib/types';

export function SignIn() {
  const { config, notice, signedIn } = useSession();
  const { top, bottom } = useSafeAreaInsets();
  const [name, setName] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [rules, setRules] = useState(false);
  const [reviewing, setReviewing] = useState(false);
  const [code, setCode] = useState('');
  const enter = async (path: string, body: object, fallbackName = '') => {
    setError('');
    setBusy(true);
    try {
      const r = await api<{ token: string; user: Me }>('POST', path, body);
      await signedIn({ ...r, user: { ...r.user, name: r.user.name || fallbackName } });
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  };
  const google = config?.google && googleReady;
  if (rules) return <Rules onBack={() => setRules(false)} />;
  return (
    <ScrollView style={{ backgroundColor: color.accent }} contentContainerStyle={[s.page, { paddingTop: top + 40 }]} automaticallyAdjustKeyboardInsets keyboardShouldPersistTaps="handled">
      <View style={s.hero}>
        <Image source={require('../../assets/splash-icon.png')} style={{ width: 96, height: 96, marginLeft: -10 }} aria-hidden />
        <T kind="title" style={{ fontFamily: font.title, fontSize: 44, lineHeight: 48 }}>{appName}</T>
        <T style={{ fontSize: 19, lineHeight: 27 }}>
          Find the people who are here for the same reason as you, and talk to them today. Everything you write is gone after {config?.lifetimeHours ?? 24} hours.
        </T>
      </View>
      <View style={[s.panel, { paddingBottom: bottom + 28 }]}>
        <View style={s.inner}>
          {!!notice && <T kind="error" accessibilityLiveRegion="polite">{notice}</T>}
          {google && <GoogleButton onToken={(idToken) => enter('/auth/google', { idToken })} onError={setError} />}
          {config?.apple && <AppleButton onToken={(idToken, n) => enter('/auth/apple', { idToken }, n)} onError={setError} />}
          {config?.devLogin && (
            <View style={s.dev}>
              <T kind="small">Test sign-in. It only exists on a development server.</T>
              <Field label="Test name" value={name} onChangeText={setName} maxLength={50} placeholder="For example, Asha"
                onSubmitEditing={() => name.trim() && enter('/auth/dev', { name })} />
              <Button label="Enter as test user" busy={busy} disabled={!name.trim()} onPress={() => enter('/auth/dev', { name })} />
            </View>
          )}
          {config?.review && (reviewing ? (
            <View style={s.dev}>
              <Field label="Review code" value={code} onChangeText={setCode} maxLength={200} secureTextEntry autoCapitalize="none" autoCorrect={false}
                hint="Only for app store reviewers." onSubmitEditing={() => code && enter('/auth/review', { code })} />
              <Button label="Sign in as reviewer" busy={busy} disabled={!code} onPress={() => enter('/auth/review', { code })} />
            </View>
          ) : (
            <T kind="small" accessibilityRole="button" onPress={() => setReviewing(true)} style={{ textAlign: 'center', textDecorationLine: 'underline' }}>App store reviewer</T>
          ))}
          {!google && !config?.devLogin && <T kind="error">Google sign-in is not set up on this server yet.</T>}
          {!!error && <T kind="error" accessibilityLiveRegion="polite">{error}</T>}
          <T kind="small" style={{ textAlign: 'center' }}>
            {appName} is for people aged 18 and over. By continuing you accept the <T kind="small" accessibilityRole="link" onPress={() => setRules(true)} style={{ textDecorationLine: 'underline', color: color.ink }}>privacy and community rules</T>.
          </T>
        </View>
      </View>
    </ScrollView>
  );
}
const s = StyleSheet.create({
  page: { flexGrow: 1, justifyContent: 'space-between' },
  hero: { width: '100%', maxWidth: 520, alignSelf: 'center', paddingHorizontal: 24, paddingBottom: 36, gap: 14 },
  panel: { backgroundColor: color.surface, borderTopLeftRadius: 28, borderTopRightRadius: 28, paddingTop: 28, paddingHorizontal: 24 },
  inner: { width: '100%', maxWidth: 472, alignSelf: 'center', gap: 16 },
  dev: { gap: 12, padding: 16, borderRadius: 16, backgroundColor: color.wash },
});
