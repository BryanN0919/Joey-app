import 'expo-sqlite/localStorage/install';
import { createClient } from '@supabase/supabase-js';

const url = process.env.EXPO_PUBLIC_SUPABASE_URL;
const key = process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY;

// Anything EXPO_PUBLIC_ ships inside the app, so refuse every other kind of key.
if (!url || !key?.startsWith('sb_publishable_')) {
  throw new Error('Set EXPO_PUBLIC_SUPABASE_URL and an sb_publishable_ key in .env.local, then restart with --clear.');
}

/** Where Supabase keeps the session on this phone. Same as its default name, so nobody is signed out by setting it. */
export const SESSION_KEY = `sb-${new URL(url).hostname.split('.')[0]}-auth-token`;

/** True when this phone still holds a session, even an expired one that needs a connection to refresh. */
export const hasStoredSession = () => !!localStorage.getItem(SESSION_KEY);

export const supabase = createClient(url, key, {
  auth: { storage: localStorage, storageKey: SESSION_KEY, autoRefreshToken: true, persistSession: true, detectSessionInUrl: false },
});
