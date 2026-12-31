import { ScrollView, View } from 'react-native';
import { T, TopBar } from '@/components/ui';
import { useSession } from '@/lib/session';
import { color } from '@/lib/theme';

const contact = process.env.EXPO_PUBLIC_CONTACT_EMAIL;
export function Rules({ onBack }: { onBack?(): void }) {
  const hours = useSession().config?.lifetimeHours ?? 24;
  const parts: [string, string][] = [
    ['What others see', 'Your name, your picture, your posts, and an approximate pin while you have an active post. Your email address and exact position are never shown.'],
    ['What we keep', `Posts and messages are deleted ${hours} hours after they are sent. Your last position is deleted ${hours} hours after it was updated. Your name, picture and email address stay until you delete your account. Backups, which are only used to recover from a failure, can hold deleted data for a few more days.`],
    ['Reports', 'When someone reports a message, a copy of its text is kept for up to 30 days so it can be reviewed, even after the message itself is deleted.'],
    ['How to behave', 'No harassment, hate, threats, sexual content, scams or spam. There is no tolerance for abuse. Accounts that break these rules are removed.'],
    ['Stay safe', 'You are talking to strangers. Meet in public places, and do not share passports, bank details or codes.'],
    ['Contact', contact ? `Write to ${contact}.` : 'The contact address is not set yet.'],
  ];
  return (
    <View style={{ flex: 1, backgroundColor: color.surface }}>
      <TopBar title="Privacy and community rules" fallback="/me" onBack={onBack} />
      <ScrollView contentContainerStyle={{ width: '100%', maxWidth: 640, alignSelf: 'center', padding: 20, gap: 20 }}>
        {parts.map(([title, text]) => <View key={title} style={{ gap: 4 }}><T kind="heading">{title}</T><T>{text}</T></View>)}
      </ScrollView>
    </View>
  );
}
