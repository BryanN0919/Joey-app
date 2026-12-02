import { useState } from 'react';
import { KeyboardAvoidingView, Platform } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { TextField } from '@/components/TextField';
import { Button, Screen, T } from '@/components/ui';
import { sendEmailCode, verifyEmailCode } from '@/data/auth/methods';
import { useNow } from '@/data/hooks';
import { authErrorText } from '@/lib/authErrors';

const CODE_LENGTH = 6;
const RESEND_MS = 60_000; // Supabase allows one email a minute per person

/** S-ONB-03b Email Code. The root layout moves on by itself once the session arrives. */
export default function SignInCode() {
  const { email = '', sent } = useLocalSearchParams<{ email: string; sent?: string }>();
  const router = useRouter();
  const now = useNow(1000);
  const [code, setCode] = useState('');
  const [sentAt, setSentAt] = useState(() => (sent ? Date.now() : 0));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const wait = Math.ceil((sentAt + RESEND_MS - now) / 1000);

  const run = async (fn: () => Promise<void>) => {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      await fn();
    } catch (err) {
      setError(authErrorText(err));
    } finally {
      setBusy(false);
    }
  };
  const verify = (value: string) =>
    run(async () => {
      await verifyEmailCode(email, value);
    });
  const onChange = (v: string) => {
    const digits = v.replace(/\D/g, '').slice(0, CODE_LENGTH);
    setCode(digits);
    setError(null);
    if (digits.length === CODE_LENGTH && digits !== code) verify(digits);
  };

  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <Screen bottomPad={40}>
        <T size={30} weight="800" style={{ marginTop: 24 }}>
          Enter your code
        </T>
        <T size={16} muted>
          {sent ? `We emailed a ${CODE_LENGTH}-digit code to ${email}.` : `Enter the latest ${CODE_LENGTH}-digit code for ${email}.`}
        </T>
        <TextField
          label="Code"
          value={code}
          onChangeText={onChange}
          error={error}
          placeholder="000000"
          keyboardType="number-pad"
          autoComplete="one-time-code"
          textContentType="oneTimeCode"
          autoFocus
          style={{ fontSize: 30, letterSpacing: 10, textAlign: 'center', minHeight: 72 }}
        />
        <Button label={busy ? 'Checking…' : 'Continue'} big disabled={code.length !== CODE_LENGTH || busy} onPress={() => verify(code)} />
        <Button
          label={wait > 0 ? `Send a new code in ${wait}s` : 'Send a new code'}
          variant="ghost"
          disabled={wait > 0 || busy}
          onPress={() =>
            run(async () => {
              await sendEmailCode(email);
              setSentAt(Date.now());
              setCode('');
            })
          }
        />
        <Button label="Change email" variant="ghost" onPress={() => router.back()} />
      </Screen>
    </KeyboardAvoidingView>
  );
}
