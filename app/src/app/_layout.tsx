import { Figtree_500Medium, Figtree_700Bold, Figtree_800ExtraBold, useFonts } from '@expo-google-fonts/figtree';
import { Stack, usePathname } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useState } from 'react';
import { AppState } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { Button, Center, T } from '@/components/ui';
import { askAge, type AgeAnswer } from '@/lib/age';
import { appName } from '@/lib/app-name';
import { SessionProvider, useSession } from '@/lib/session';
import { color } from '@/lib/theme';
import { DeleteAccount, Rules } from '@/screens/Rules';
import { Setup } from '@/screens/Setup';
import { SignIn } from '@/screens/SignIn';

export const unstable_settings = { anchor: '(tabs)' };

void SplashScreen.preventAutoHideAsync();

export default function Root() {
  const [ready, failed] = useFonts({ Figtree_500Medium, Figtree_700Bold, Figtree_800ExtraBold });
  if (!ready && !failed) return null;
  return (
    <SafeAreaProvider>
      <StatusBar style="dark" />
      <SessionProvider><Screens /></SessionProvider>
    </SafeAreaProvider>
  );
}

/** Pages the app stores link to, so they open without signing in. */
const PUBLIC: Record<string, typeof Rules> = { '/rules': Rules, '/delete-account': DeleteAccount };

function Screens() {
  const { status, retry } = useSession();
  const path = usePathname();
  const [left, setLeft] = useState(false);
  const [age, setAge] = useState<AgeAnswer>('ok');
  // At every start, and again when a blocked person comes back from the store.
  useEffect(() => { void askAge().then(setAge); }, []);
  useEffect(() => {
    if (age === 'ok') return;
    const state = AppState.addEventListener('change', (s) => { if (s === 'active') void askAge().then(setAge); });
    return () => state.remove();
  }, [age]);
  useEffect(() => { if (status !== 'loading') SplashScreen.hide(); }, [status]);
  if (status === 'loading') return null;
  if (status === 'offline') {
    return (
      <Center>
        <T kind="heading">{appName} cannot be reached</T>
        <T style={{ color: color.muted, textAlign: 'center' }}>Check your internet connection, then try again.</T>
        <Button label="Try again" onPress={retry} />
      </Center>
    );
  }
  const Public = PUBLIC[path];
  if (Public && !left && status !== 'in') return <Public onBack={() => setLeft(true)} />;
  if (age !== 'ok') {
    return (
      <Center>
        <T kind="heading">{age === 'minor' ? `${appName} is for people aged 18 and over` : 'Confirm your age first'}</T>
        <T style={{ color: color.muted, textAlign: 'center' }}>
          {age === 'minor' ? 'Your store account says that you are younger, so you cannot use this app.'
            : `The law where you live asks for this. Open Google Play, confirm your age there, then come back to ${appName}.`}
        </T>
        <Button label="Check again" onPress={() => void askAge().then(setAge)} />
      </Center>
    );
  }
  // The address stays as it is, so a link to a group still opens it after signing in.
  if (status === 'out') return <SignIn />;
  if (status === 'setup') return <Setup />;
  return (
    <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: color.surface } }}>
      <Stack.Screen name="(tabs)" options={{ title: appName }} />
      <Stack.Screen name="post" options={{ presentation: 'modal', title: 'New post' }} />
      <Stack.Screen name="thread/[id]" options={{ title: 'Group' }} />
      <Stack.Screen name="chat/[id]" options={{ title: 'Chat' }} />
      <Stack.Screen name="reports" options={{ title: 'Reports' }} />
      <Stack.Screen name="rules" options={{ title: 'Privacy and rules' }} />
      <Stack.Screen name="delete-account" options={{ title: 'Delete your account' }} />
    </Stack>
  );
}
