import type { ReactNode } from 'react';
import { Linking, ScrollView, View } from 'react-native';
import { Button, T, TopBar } from '@/components/ui';
import { appName } from '@/lib/app-name';
import { useSession } from '@/lib/session';
import { color } from '@/lib/theme';

function Page({ title, onBack, children }: { title: string; onBack?(): void; children: ReactNode }) {
  return (
    <View style={{ flex: 1, backgroundColor: color.surface }}>
      <TopBar title={title} fallback="/me" onBack={onBack} />
      <ScrollView contentContainerStyle={{ width: '100%', maxWidth: 640, alignSelf: 'center', padding: 20, gap: 20 }}>{children}</ScrollView>
    </View>
  );
}
const Part = ({ title, text }: { title: string; text: string }) => (
  <View style={{ gap: 4 }}><T kind="heading">{title}</T><T>{text}</T></View>
);
function Contact({ subject, label }: { subject: string; label: string }) {
  const contact = useSession().config?.contactEmail;
  if (!contact) return <T>The contact address is not set yet.</T>;
  return (
    <View style={{ gap: 12 }}>
      <T selectable>{contact}</T>
      <Button label={label} kind="plain" icon="mail-outline"
        onPress={() => void Linking.openURL(`mailto:${contact}?subject=${encodeURIComponent(subject)}`).catch(() => {})} />
    </View>
  );
}

/** Also open without signing in, at /rules, because the app stores link to it. */
export function Rules({ onBack }: { onBack?(): void }) {
  const hours = useSession().config?.lifetimeHours ?? 24;
  const parts: [string, string][] = [
    ['Who can use it', `You must be 18 or older. ${appName} asks for your birth date once to check, and does not save it. If you are under 18, your account is deleted, and a scrambled code of your sign-in is kept for one day so that you cannot try again at once.`],
    ['What others see', 'Your name, your picture, your posts, and an approximate pin while you have an active post. Your email address and exact position are never shown to other people.'],
    [`What ${appName} collects`, `When you sign in, Google or Apple gives ${appName} an account number and, if you share them, your name and email address. Google may also give your picture. While the app is open and you allow it, ${appName} receives your position. It also stores what you write, the picture you choose, the people you block and the reports you send.`],
    ['What it is used for', 'To sign you in, to show who is near you, to put your post in the right group, to deliver messages, and to keep people safe. There are no ads. Your data is not sold, and it is not used to follow you in other apps.'],
    [`Companies that help run ${appName}`, 'Render hosts the server and database in the United States. Google and Apple handle sign-in, and a Google profile picture is loaded from Google. OpenFreeMap delivers the map, so it receives your internet address and the part of the map you look at.'],
    ['What we keep', `Posts and messages disappear ${hours} hours after they are sent, and your last position expires ${hours} hours after it was updated. The server then deletes them within a minute, or as soon as it wakes up if nobody was using ${appName}. Your name, picture and email address stay until you delete your account. If the service keeps backups to recover from a failure, they can hold deleted data for a few more days.`],
    ['Reports', 'When someone reports a person or a message, a copy of the text and the name is kept for up to 30 days so it can be reviewed, even after the message or the account is deleted. If an account is removed for breaking the rules, a scrambled code of its sign-in is kept so that it cannot come back.'],
    ['Your choices', 'You can turn off location in your phone or browser settings. You can edit your profile, delete your posts and delete your account under Me. You can also ask for your account to be deleted by email.'],
    ['How to behave', 'No harassment, hate, threats, sexual content, scams or spam. There is no tolerance for abuse. Accounts that break these rules are removed. To report someone, tap their name or message and choose Report.'],
    ['Child safety', `${appName} forbids child sexual abuse and exploitation in any form. That includes sexual content about minors, grooming, and asking a minor for pictures or to meet for sexual reasons. Such content is removed, the account is banned, and confirmed cases are reported to the National Center for Missing & Exploited Children (NCMEC) or the responsible authority. Report it in the app, or write to the address below. If a child is in danger now, call the police first.`],
    ['Stay safe', 'You are talking to strangers. Meet in public places, and do not share passports, bank details or codes.'],
  ];
  return (
    <Page title="Privacy and community rules" onBack={onBack}>
      {parts.map(([title, text]) => <Part key={title} title={title} text={text} />)}
      <View style={{ gap: 4 }}><T kind="heading">Contact</T><Contact subject={appName} label={`Write to ${appName}`} /></View>
    </Page>
  );
}

/** Google Play links to this page, at /delete-account. It has to work for someone who no longer has the app. */
export function DeleteAccount({ onBack }: { onBack?(): void }) {
  return (
    <Page title={`Delete your ${appName} account`} onBack={onBack}>
      <Part title="In the app or on the website" text="Sign in, open Me and choose Delete my account. It is deleted immediately." />
      <View style={{ gap: 4 }}>
        <T kind="heading">By email</T>
        <T>Write from the email address you use for {appName}, so we know the account is yours. You do not need the app.</T>
        <Contact subject={`Delete my ${appName} account`} label="Ask for deletion by email" />
      </View>
      <Part title="What is deleted" text="Your profile, picture, email address, position, posts, chats and messages." />
      <Part title="What is kept for a while" text="Copies in reports are kept for up to 30 days, and backups can hold deleted data for a few more days. If an account was removed for breaking the rules, a scrambled code of its sign-in is kept so that it cannot come back." />
    </Page>
  );
}
