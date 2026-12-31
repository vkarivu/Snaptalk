import { Figtree_500Medium, Figtree_700Bold, Figtree_800ExtraBold, useFonts } from '@expo-google-fonts/figtree';
import { Stack } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { useEffect } from 'react';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { Button, Center, T } from '@/components/ui';
import { SessionProvider, useSession } from '@/lib/session';
import { color } from '@/lib/theme';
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

function Screens() {
  const { status, retry } = useSession();
  useEffect(() => { if (status !== 'loading') SplashScreen.hide(); }, [status]);
  if (status === 'loading') return null;
  if (status === 'offline') {
    return (
      <Center>
        <T kind="heading">Snaptalk cannot be reached</T>
        <T style={{ color: color.muted, textAlign: 'center' }}>Check your internet connection, then try again.</T>
        <Button label="Try again" onPress={retry} />
      </Center>
    );
  }
  // The address stays as it is, so a link to a group still opens it after signing in.
  if (status === 'out') return <SignIn />;
  if (status === 'setup') return <Setup />;
  return (
    <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: color.surface } }}>
      <Stack.Screen name="(tabs)" options={{ title: 'Snaptalk' }} />
      <Stack.Screen name="post" options={{ presentation: 'modal', title: 'New post' }} />
      <Stack.Screen name="thread/[id]" options={{ title: 'Group' }} />
      <Stack.Screen name="chat/[id]" options={{ title: 'Chat' }} />
      <Stack.Screen name="rules" options={{ title: 'Privacy and rules' }} />
    </Stack>
  );
}
