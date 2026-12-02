import { Stack } from 'expo-router';
import { useTheme } from '@/theme/theme';

// Without this, a cold start opens whichever signed-out screen the router sorts first.
export const unstable_settings = { anchor: 'welcome' };

export default function AuthLayout() {
  const { c } = useTheme();
  return (
    <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: c.ground } }}>
      <Stack.Screen name="welcome" />
      <Stack.Screen name="sign-in" />
      <Stack.Screen name="sign-in-code" />
    </Stack>
  );
}
