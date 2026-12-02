import 'expo-sqlite/localStorage/install';
import { createClient } from '@supabase/supabase-js';

const url = process.env.EXPO_PUBLIC_SUPABASE_URL;
const key = process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY;

// Anything EXPO_PUBLIC_ ships inside the app, so refuse every other kind of key.
if (!url || !key?.startsWith('sb_publishable_')) {
  throw new Error('Set EXPO_PUBLIC_SUPABASE_URL and an sb_publishable_ key in .env.local, then restart with --clear.');
}

export const supabase = createClient(url, key, {
  auth: { storage: localStorage, autoRefreshToken: true, persistSession: true, detectSessionInUrl: false },
});
