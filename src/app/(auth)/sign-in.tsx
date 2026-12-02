import { useState } from 'react';
import { KeyboardAvoidingView, Platform } from 'react-native';
import { useRouter } from 'expo-router';
import { TextField } from '@/components/TextField';
import { Button, Screen, T } from '@/components/ui';
import { sendEmailCode } from '@/data/auth/methods';
import { authErrorText, isEmail } from '@/lib/authErrors';

/** S-ONB-03 Sign In. Email code for now; Apple and Google buttons go above the email field later. */
export default function SignIn() {
  const router = useRouter();
  const [email, setEmail] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const enterCode = (sent: boolean) =>
    router.push({ pathname: '/sign-in-code', params: { email: email.trim().toLowerCase(), sent: sent ? '1' : '' } });

  const send = async () => {
    if (!isEmail(email) || busy) return;
    setBusy(true);
    setError(null);
    try {
      await sendEmailCode(email);
      enterCode(true);
    } catch (err) {
      setError(authErrorText(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <Screen bottomPad={40}>
        <T size={30} weight="800" style={{ marginTop: 24 }}>
          Sign in
        </T>
        <T size={16} muted>
          {"We'll email you a 6-digit code. No password needed. New here? This creates your account."}
        </T>
        <TextField
          label="Email"
          value={email}
          onChangeText={(v) => {
            setEmail(v);
            setError(null);
          }}
          error={error}
          placeholder="you@example.com"
          keyboardType="email-address"
          autoCapitalize="none"
          autoCorrect={false}
          autoComplete="email"
          textContentType="emailAddress"
          returnKeyType="send"
          onSubmitEditing={send}
        />
        <Button label={busy ? 'Sending…' : 'Email me a code'} big disabled={!isEmail(email) || busy} onPress={send} />
        <Button label="I already have a code" variant="ghost" disabled={!isEmail(email) || busy} onPress={() => enterCode(false)} />
        <Button label="Back" variant="ghost" onPress={() => (router.canGoBack() ? router.back() : router.replace('/welcome'))} />
      </Screen>
    </KeyboardAvoidingView>
  );
}
