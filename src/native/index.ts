// Native extras (Live Activity, widgets). Their native code exists only in development and store
// builds, not in Expo Go, so they load only when it's there and everything else works without them.
import { Platform } from 'react-native';
import { requireOptionalNativeModule } from 'expo';

type Extras = {
  TimerActivity: typeof import('./TimerActivity').default;
  QuickLogWidget: typeof import('./QuickLogWidget').default;
};

function load(): Extras | null {
  if (Platform.OS !== 'ios' || !requireOptionalNativeModule('ExpoWidgets')) return null;
  try {
    // Lazy on purpose: importing these where the native code is missing (Expo Go) would crash at start.
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const TimerActivity = require('./TimerActivity').default;
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const QuickLogWidget = require('./QuickLogWidget').default;
    return { TimerActivity, QuickLogWidget };
  } catch (err) {
    console.warn('[joey] widgets unavailable', err);
    return null;
  }
}

export const extras = load();
