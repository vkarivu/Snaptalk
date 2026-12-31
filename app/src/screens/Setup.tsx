import { ScrollView } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ProfileForm } from '@/components/ProfileForm';
import { Button, T } from '@/components/ui';
import { useSession } from '@/lib/session';
import { color } from '@/lib/theme';

export function Setup() {
  const { signOut } = useSession();
  const { top, bottom } = useSafeAreaInsets();
  return (
    <ScrollView automaticallyAdjustKeyboardInsets keyboardShouldPersistTaps="handled" contentContainerStyle={{ width: '100%', maxWidth: 520, alignSelf: 'center', padding: 24, paddingTop: top + 32, paddingBottom: bottom + 24, gap: 20 }}>
      <T kind="title">Set up your profile</T>
      <ProfileForm submit="Save and share my location" />
      <T style={{ color: color.muted }}>
        Next, you will be asked for your location. It finds people near you. Others only see an approximate pin, and only while you have an active post.
      </T>
      <Button label="Use a different account" kind="plain" onPress={signOut} />
    </ScrollView>
  );
}
