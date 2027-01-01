import * as Apple from 'expo-apple-authentication';
import { useEffect, useState } from 'react';

export function AppleButton({ onToken, onError }: { onToken(idToken: string, name: string, code?: string): Promise<void>; onError(text: string): void }) {
  const [available, setAvailable] = useState(false);
  useEffect(() => { Apple.isAvailableAsync().then(setAvailable, () => {}); }, []);
  if (!available) return null;
  return (
    <Apple.AppleAuthenticationButton
      buttonType={Apple.AppleAuthenticationButtonType.CONTINUE}
      buttonStyle={Apple.AppleAuthenticationButtonStyle.BLACK}
      cornerRadius={14} style={{ height: 48 }}
      onPress={async () => {
        try {
          const c = await Apple.signInAsync({
            requestedScopes: [Apple.AppleAuthenticationScope.FULL_NAME, Apple.AppleAuthenticationScope.EMAIL],
          });
          if (!c.identityToken) throw new Error('no token');
          // Apple shares the name with the app only on the first sign-in.
          await onToken(c.identityToken, [c.fullName?.givenName, c.fullName?.familyName].filter(Boolean).join(' '), c.authorizationCode ?? undefined);
        } catch (e: any) {
          if (e?.code !== 'ERR_REQUEST_CANCELED') onError('Apple sign-in did not work. Try again.');
        }
      }}
    />
  );
}
