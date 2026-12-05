import { useEffect } from 'react';
import { Appearance, useColorScheme } from 'react-native';
import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import * as SplashScreen from 'expo-splash-screen';
import { SQLiteProvider } from 'expo-sqlite';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { Nunito_600SemiBold, Nunito_700Bold, Nunito_800ExtraBold, useFonts } from '@expo-google-fonts/nunito';
import { AppStateProvider, useApp } from '@/data/AppState';
import { AuthProvider, useAuth } from '@/data/auth/AuthProvider';
import { DATABASE_NAME, migrateDbIfNeeded } from '@/data/db';
import { SyncProvider, useSync } from '@/data/sync/SyncProvider';
import { canLog, canManage } from '@/lib/permissions';
import { STAGE_START, stageFor } from '@/lib/stage';
import { clearSchedule } from '@/data/notifications';
import { ExtrasHost } from '@/components/ExtrasHost';
import { NotificationsHost } from '@/components/NotificationsHost';
import { ToastProvider } from '@/components/Toast';
import { ThemeProvider, useTheme } from '@/theme/theme';

SplashScreen.preventAutoHideAsync().catch(() => {});

export default function RootLayout() {
  const [fontsLoaded] = useFonts({ Nunito_600SemiBold, Nunito_700Bold, Nunito_800ExtraBold });
  if (!fontsLoaded) return null;

  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <SafeAreaProvider>
        <SQLiteProvider databaseName={DATABASE_NAME} onInit={migrateDbIfNeeded}>
          <AuthProvider>
            <AppStateProvider>
              <SyncProvider>
                <Themed />
              </SyncProvider>
            </AppStateProvider>
          </AuthProvider>
        </SQLiteProvider>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}

function Themed() {
  const { settings, ready: dataReady } = useApp();
  const { account } = useAuth();
  const scheme = useColorScheme();
  const { appearance, nightMode } = settings;
  const look = nightMode ? 'night' : (appearance === 'system' ? scheme : appearance) === 'dark' ? 'dark' : 'light';
  // Keeps the phone's own pieces (alerts, pickers, keyboard) in step with Joey.
  useEffect(() => {
    Appearance.setColorScheme(nightMode ? 'dark' : appearance === 'system' ? 'auto' : appearance);
  }, [appearance, nightMode]);
  const ready = dataReady && account !== undefined;
  useEffect(() => {
    if (ready) SplashScreen.hideAsync().catch(() => {});
  }, [ready]);
  if (!ready) return null; // the splash screen is still up
  return (
    <ThemeProvider look={look}>
      <ToastProvider>
        <AppStack />
      </ToastProvider>
    </ThemeProvider>
  );
}

function AppStack() {
  const { c, dark } = useTheme();
  const { baby, me } = useApp();
  const { checked } = useSync();
  const { account } = useAuth();
  const stage = stageFor({ accountId: account?.id ?? null, hasBaby: !!baby, ownerId: me?.accountId ?? null, checked });
  const start = STAGE_START[stage];
  const sheet = { presentation: 'modal' as const, contentStyle: { backgroundColor: c.ground } };
  // Signed out, removed or deleted: nothing of the family may pop up any more.
  useEffect(() => {
    if (stage !== 'home') clearSchedule();
  }, [stage]);
  return (
    <>
      <StatusBar style={dark ? 'light' : 'dark'} />
      {stage === 'home' ? <NotificationsHost /> : null}
      {stage === 'home' ? <ExtrasHost /> : null}
      <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: c.ground } }}>
        <Stack.Protected guard={stage === 'home'} redirectTo={start}>
          <Stack.Screen name="(tabs)" />
          <Stack.Screen name="family/index" />
          <Stack.Screen name="family/invite" />
          <Stack.Screen name="family/[id]" />
          <Stack.Screen name="baby/switch" options={sheet} />
          <Stack.Screen name="reminders/index" />
          <Stack.Screen name="reminders/edit" options={sheet} />
          <Stack.Screen name="quick" options={{ animation: 'none' }} />
          <Stack.Screen name="shortcuts" />
          <Stack.Screen name="voice" options={sheet} />
        </Stack.Protected>
        <Stack.Protected guard={stage === 'home' && !!me && canManage(me)} redirectTo={start}>
          <Stack.Screen name="baby/add" options={sheet} />
        </Stack.Protected>
        <Stack.Protected guard={stage === 'home' && !!me && canLog(me)} redirectTo={start}>
          <Stack.Screen name="quick-add" options={sheet} />
          <Stack.Screen name="log/sleep" options={sheet} />
          <Stack.Screen name="log/breast" options={sheet} />
          <Stack.Screen name="log/bottle" options={sheet} />
          <Stack.Screen name="log/diaper" options={sheet} />
          <Stack.Screen name="log/solids" options={sheet} />
          <Stack.Screen name="log/pump" options={sheet} />
          <Stack.Screen name="log/growth" options={sheet} />
          <Stack.Screen name="log/medicine" options={sheet} />
          <Stack.Screen name="log/temperature" options={sheet} />
          <Stack.Screen name="log/symptom" options={sheet} />
          <Stack.Screen name="log/doctor" options={sheet} />
          <Stack.Screen name="log/activity" options={sheet} />
          <Stack.Screen name="log/note" options={sheet} />
          <Stack.Screen name="log/milestone" options={sheet} />
        </Stack.Protected>
        <Stack.Protected guard={stage === 'welcome'} redirectTo={start}>
          <Stack.Screen name="(auth)" />
        </Stack.Protected>
        <Stack.Protected guard={stage === 'checking'} redirectTo={start}>
          <Stack.Screen name="checking" />
        </Stack.Protected>
        <Stack.Protected guard={stage === 'setup'} redirectTo={start}>
          <Stack.Screen name="setup" />
        </Stack.Protected>
        <Stack.Protected guard={stage === 'claim'} redirectTo={start}>
          <Stack.Screen name="claim" />
        </Stack.Protected>
        <Stack.Protected guard={stage === 'other-account'} redirectTo={start}>
          <Stack.Screen name="other-account" />
        </Stack.Protected>
        <Stack.Protected guard={stage === 'home' || stage === 'setup'} redirectTo={start}>
          <Stack.Screen name="join" />
        </Stack.Protected>
      </Stack>
    </>
  );
}
