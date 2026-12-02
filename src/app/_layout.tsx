import { useEffect } from 'react';
import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import * as SplashScreen from 'expo-splash-screen';
import { SQLiteProvider } from 'expo-sqlite';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { Nunito_600SemiBold, Nunito_700Bold, Nunito_800ExtraBold, useFonts } from '@expo-google-fonts/nunito';
import { AppStateProvider, useApp } from '@/data/AppState';
import { AuthProvider, useAuth } from '@/data/auth/AuthProvider';
import { DATABASE_NAME, migrateDbIfNeeded } from '@/data/db';
import { SyncProvider, useSync } from '@/data/sync/SyncProvider';
import { canLog } from '@/lib/permissions';
import { stageFor } from '@/lib/stage';
import { ToastProvider } from '@/components/Toast';
import { ThemeProvider, useTheme } from '@/theme/theme';

SplashScreen.preventAutoHideAsync().catch(() => {});

export default function RootLayout() {
  const [fontsLoaded] = useFonts({ Nunito_600SemiBold, Nunito_700Bold, Nunito_800ExtraBold });
  if (!fontsLoaded) return null;

  return (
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
  );
}

function Themed() {
  const { settings, ready: dataReady } = useApp();
  const { account } = useAuth();
  const ready = dataReady && account !== undefined;
  useEffect(() => {
    if (ready) SplashScreen.hideAsync().catch(() => {});
  }, [ready]);
  if (!ready) return null; // the splash screen is still up
  return (
    <ThemeProvider night={settings.nightMode}>
      <ToastProvider>
        <AppStack />
      </ToastProvider>
    </ThemeProvider>
  );
}

function AppStack() {
  const { c, night } = useTheme();
  const { baby, me } = useApp();
  const { checked } = useSync();
  const { account } = useAuth();
  const stage = stageFor({ accountId: account?.id ?? null, hasBaby: !!baby, ownerId: me?.accountId ?? null, checked });
  const sheet = { presentation: 'modal' as const, contentStyle: { backgroundColor: c.ground } };
  return (
    <>
      <StatusBar style={night ? 'light' : 'dark'} />
      <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: c.ground } }}>
        <Stack.Protected guard={stage === 'home'}>
          <Stack.Screen name="(tabs)" />
          <Stack.Screen name="family/index" />
          <Stack.Screen name="family/invite" />
          <Stack.Screen name="family/[id]" />
        </Stack.Protected>
        <Stack.Protected guard={stage === 'home' && !!me && canLog(me)}>
          <Stack.Screen name="quick-add" options={sheet} />
          <Stack.Screen name="log/sleep" options={sheet} />
          <Stack.Screen name="log/breast" options={sheet} />
          <Stack.Screen name="log/bottle" options={sheet} />
          <Stack.Screen name="log/diaper" options={sheet} />
        </Stack.Protected>
        <Stack.Protected guard={stage === 'welcome'}>
          <Stack.Screen name="(auth)" />
        </Stack.Protected>
        <Stack.Protected guard={stage === 'checking'}>
          <Stack.Screen name="checking" />
        </Stack.Protected>
        <Stack.Protected guard={stage === 'setup'}>
          <Stack.Screen name="setup" />
        </Stack.Protected>
        <Stack.Protected guard={stage === 'claim'}>
          <Stack.Screen name="claim" />
        </Stack.Protected>
        <Stack.Protected guard={stage === 'other-account'}>
          <Stack.Screen name="other-account" />
        </Stack.Protected>
        {/* Last, so it's never the screen the router falls back to. */}
        <Stack.Protected guard={stage === 'home' || stage === 'setup'}>
          <Stack.Screen name="join" />
        </Stack.Protected>
      </Stack>
    </>
  );
}
