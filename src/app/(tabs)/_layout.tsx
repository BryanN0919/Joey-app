import { Pressable, View } from 'react-native';
import { useRouter } from 'expo-router';
import { Tabs } from 'expo-router/js-tabs';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Icon } from '@/components/Icon';
import { TimerPills } from '@/components/TimerPill';
import { ReminderScheduler } from '@/components/ReminderScheduler';
import { useMe } from '@/data/AppState';
import { canLog } from '@/lib/permissions';
import { useTheme } from '@/theme/theme';
import { fonts } from '@/theme/tokens';

const TAB_BAR_HEIGHT = 64;

export default function TabsLayout() {
  const { c, dark } = useTheme();
  const insets = useSafeAreaInsets();

  const barHeight = TAB_BAR_HEIGHT + insets.bottom;
  return (
    <View style={{ flex: 1, backgroundColor: c.ground }}>
      <Tabs
        screenOptions={{
          headerShown: false,
          tabBarActiveTintColor: dark ? c.ink : c.primary,
          tabBarInactiveTintColor: c.muted,
          tabBarStyle: { backgroundColor: c.surface, borderTopColor: c.line, height: barHeight, paddingTop: 6 },
          tabBarLabelStyle: { fontFamily: fonts['800'], fontSize: 11 },
          sceneStyle: { backgroundColor: c.ground },
        }}
      >
        <Tabs.Screen name="index" options={{ title: 'Home', tabBarIcon: ({ color }) => <Icon name="home" color={color} /> }} />
        <Tabs.Screen name="timeline" options={{ title: 'Timeline', tabBarIcon: ({ color }) => <Icon name="list" color={color} /> }} />
        <Tabs.Screen name="add" options={{ title: 'Add', tabBarButton: () => <AddButton /> }} />
        <Tabs.Screen name="sleep" options={{ title: 'Sleep', tabBarIcon: ({ color }) => <Icon name="sleep" color={color} /> }} />
        <Tabs.Screen name="more" options={{ title: 'More', tabBarIcon: ({ color }) => <Icon name="grid" color={color} /> }} />
      </Tabs>
      <TimerPills bottom={barHeight + 10} />
      <ReminderScheduler />
    </View>
  );
}

/** Center [+] — opens the Quick Add sheet instead of a tab page (spec §1). */
function AddButton() {
  const router = useRouter();
  const { c, dark } = useTheme();
  const me = useMe();
  if (!canLog(me)) return <View style={{ flex: 1 }} />;
  return (
    <View style={{ flex: 1, alignItems: 'center' }}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Quick add"
        onPress={() => router.push('/quick-add')}
        style={({ pressed }) => ({
          width: 60,
          height: 60,
          marginTop: -22,
          borderRadius: 30,
          backgroundColor: c.primary,
          alignItems: 'center',
          justifyContent: 'center',
          opacity: pressed ? 0.85 : 1,
          shadowColor: '#141E3C',
          shadowOpacity: 0.25,
          shadowRadius: 10,
          shadowOffset: { width: 0, height: 6 },
          elevation: 6,
        })}
      >
        <Icon name="plus" size={28} color={dark ? c.onPrimary : '#FFFFFF'} strokeWidth={2.6} />
      </Pressable>
    </View>
  );
}
