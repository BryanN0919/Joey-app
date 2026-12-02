import { useEffect } from 'react';
import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import * as SplashScreen from 'expo-splash-screen';
import { SQLiteProvider } from 'expo-sqlite';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { Nunito_600SemiBold, Nunito_700Bold, Nunito_800ExtraBold, useFonts } from '@expo-google-fonts/nunito';
import { AppStateProvider, useApp } from '@/data/AppState';
import { DATABASE_NAME, migrateDbIfNeeded } from '@/data/db';
import { ToastProvider } from '@/components/Toast';
import { ThemeProvider, useTheme } from '@/theme/theme';

SplashScreen.preventAutoHideAsync().catch(() => {});

export default function RootLayout() {
  const [fontsLoaded] = useFonts({ Nunito_600SemiBold, Nunito_700Bold, Nunito_800ExtraBold });
  if (!fontsLoaded) return null;

  return (
    <SafeAreaProvider>
      <SQLiteProvider databaseName={DATABASE_NAME} onInit={migrateDbIfNeeded}>
        <AppStateProvider>
          <Themed />
        </AppStateProvider>
      </SQLiteProvider>
    </SafeAreaProvider>
  );
}

function Themed() {
  const { settings, ready } = useApp();
  useEffect(() => {
    if (ready) SplashScreen.hideAsync().catch(() => {});
  }, [ready]);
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
  const sheet = { presentation: 'modal' as const, contentStyle: { backgroundColor: c.ground } };
  return (
    <>
      <StatusBar style={night ? 'light' : 'dark'} />
      <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: c.ground } }}>
        <Stack.Screen name="(tabs)" />
        <Stack.Screen name="setup" options={{ gestureEnabled: false }} />
        <Stack.Screen name="quick-add" options={sheet} />
        <Stack.Screen name="log/sleep" options={sheet} />
        <Stack.Screen name="log/breast" options={sheet} />
        <Stack.Screen name="log/bottle" options={sheet} />
        <Stack.Screen name="log/diaper" options={sheet} />
      </Stack>
    </>
  );
}
