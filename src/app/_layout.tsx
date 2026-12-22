import { useEffect } from 'react';
import { Appearance, useColorScheme } from 'react-native';
import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import * as SplashScreen from 'expo-splash-screen';
import { SQLiteProvider } from 'expo-sqlite';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { Nunito_600SemiBold, Nunito_700Bold, Nunito_800ExtraBold, useFonts } from '@expo-google-fonts/nunito';
import { AppStateProvider, useApp, useBaby } from '@/data/AppState';
import { AuthProvider, useAuth } from '@/data/auth/AuthProvider';
import { DATABASE_NAME, migrateDbIfNeeded } from '@/data/db';
import { SyncProvider, useSync } from '@/data/sync/SyncProvider';
import { canLog, canManage } from '@/lib/permissions';
import { STAGE_START, stageFor } from '@/lib/stage';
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
  const baby = useBaby();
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
    <ThemeProvider look={look} sex={baby.sex}>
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
  // Log sheets (spec: "half → full height"): a native bottom sheet that follows your thumb. It opens
  // at about two thirds, drags up to full height (or scrolls there), and drags down to close.
  const logSheet = {
    presentation: 'formSheet' as const,
    sheetAllowedDetents: [0.66, 1],
    sheetCornerRadius: 28,
    sheetGrabberVisible: false, // the sheet draws its own grabber in Joey's colors
    sheetExpandsWhenScrolledToEdge: true,
    contentStyle: { backgroundColor: c.ground },
  };
  return (
    <>
      <StatusBar style={dark ? 'light' : 'dark'} />
      <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: c.ground } }}>
        <Stack.Protected guard={stage === 'home'} redirectTo={start}>
          <Stack.Screen name="(tabs)" />
          <Stack.Screen name="family/index" />
          <Stack.Screen name="family/invite" />
          <Stack.Screen name="family/[id]" />
          <Stack.Screen name="baby/switch" options={sheet} />
        </Stack.Protected>
        <Stack.Protected guard={stage === 'home' && !!me && canManage(me)} redirectTo={start}>
          <Stack.Screen name="baby/add" options={sheet} />
        </Stack.Protected>
        <Stack.Protected guard={stage === 'home' && !!me && canLog(me)} redirectTo={start}>
          <Stack.Screen name="quick-add" options={logSheet} />
          <Stack.Screen name="log/sleep" options={logSheet} />
          <Stack.Screen name="log/breast" options={logSheet} />
          <Stack.Screen name="log/bottle" options={logSheet} />
          <Stack.Screen name="log/diaper" options={logSheet} />
          <Stack.Screen name="log/solids" options={logSheet} />
          <Stack.Screen name="log/pump" options={logSheet} />
          <Stack.Screen name="log/growth" options={logSheet} />
          <Stack.Screen name="log/medicine" options={logSheet} />
          <Stack.Screen name="log/temperature" options={logSheet} />
          <Stack.Screen name="log/symptom" options={logSheet} />
          <Stack.Screen name="log/doctor" options={logSheet} />
          <Stack.Screen name="log/activity" options={logSheet} />
          <Stack.Screen name="log/note" options={logSheet} />
          <Stack.Screen name="log/milestone" options={logSheet} />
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
