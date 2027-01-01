import { Tabs } from 'expo-router';
import { Icon, type IconName } from '@/components/ui';
import { useBottomEdge } from '@/lib/edge';
import { useSession } from '@/lib/session';
import { color, font } from '@/lib/theme';

const tab = (title: string, on: IconName, off: IconName) => ({
  title,
  tabBarIcon: ({ focused }: { focused: boolean }) => <Icon name={focused ? on : off} size={24} tint={focused ? color.ink : color.muted} />,
});
export default function TabsLayout() {
  const { unread, reports } = useSession();
  const bottom = useBottomEdge();
  return (
    <Tabs screenOptions={{
      headerShown: false, tabBarActiveTintColor: color.ink, tabBarInactiveTintColor: color.muted,
      tabBarLabelStyle: { fontFamily: font.strong, fontSize: 12, lineHeight: 16 }, tabBarStyle: { height: 58 + bottom, paddingBottom: bottom, backgroundColor: color.surface, borderTopColor: color.line },
    }}>
      <Tabs.Screen name="index" options={tab('Nearby', 'map', 'map-outline')} />
      <Tabs.Screen name="chats" options={{ ...tab('Chats', 'chatbubbles', 'chatbubbles-outline'), tabBarBadge: unread || undefined, tabBarBadgeStyle: { backgroundColor: color.accent, color: color.ink, fontFamily: font.strong } }} />
      <Tabs.Screen name="me" options={{ ...tab('Me', 'person-circle', 'person-circle-outline'), tabBarBadge: reports || undefined, tabBarBadgeStyle: { backgroundColor: color.accent, color: color.ink, fontFamily: font.strong } }} />
    </Tabs>
  );
}
