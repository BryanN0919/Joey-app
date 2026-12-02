import { supabase } from '../supabase';

// Every way to sign in ends in a Supabase session, which AuthProvider picks up. Apple and Google
// get their own functions here (signInWithIdToken) and a button on the sign-in screen; nothing
// else in the app needs to know which one was used.

export async function sendEmailCode(email: string) {
  const { error } = await supabase.auth.signInWithOtp({ email: email.trim().toLowerCase() });
  if (error) throw error;
}

export async function verifyEmailCode(email: string, code: string) {
  const { error } = await supabase.auth.verifyOtp({ email: email.trim().toLowerCase(), token: code, type: 'email' });
  if (error) throw error;
}
