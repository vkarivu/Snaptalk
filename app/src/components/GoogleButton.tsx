import { GoogleSignin, isErrorWithCode, statusCodes } from '@react-native-google-signin/google-signin';
import { useState } from 'react';
import { Platform } from 'react-native';
import { googleWebClientId } from '@/lib/google';
import { Button } from './ui';

// Google refuses to open on an iPhone when the app was built without its own iOS client id.
export const googleReady = !!googleWebClientId && (Platform.OS !== 'ios' || !!process.env.EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID);

export function GoogleButton({ onToken, onError }: { onToken(idToken: string): Promise<void>; onError(text: string): void }) {
  const [busy, setBusy] = useState(false);
  const press = async () => {
    setBusy(true);
    try {
      GoogleSignin.configure({
        webClientId: googleWebClientId,
        iosClientId: process.env.EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID,
      });
      await GoogleSignin.hasPlayServices({ showPlayServicesUpdateDialog: true });
      const result = await GoogleSignin.signIn();
      if (result.type !== 'success') return;
      if (!result.data.idToken) throw new Error('no token');
      await onToken(result.data.idToken);
    } catch (e) {
      if (isErrorWithCode(e) && e.code === statusCodes.IN_PROGRESS) return;
      onError('Google sign-in did not work. Try again.');
    } finally {
      setBusy(false);
    }
  };
  return <Button label="Continue with Google" icon="logo-google" kind="plain" busy={busy} onPress={press} />;
}
