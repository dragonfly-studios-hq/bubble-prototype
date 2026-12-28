import { useState } from 'react';
import { KeyboardAvoidingView, Platform, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { schemas, toBubbleError } from '@bubble/shared';

import { useAuth } from '@/auth/AuthProvider';
import { colors } from '@/theme';
import { Button } from '@/ui/Button';
import { Backdrop } from '@/ui/Backdrop';
import { Wordmark } from '@/ui/Wordmark';

export default function SignIn() {
  const { requestSignInLink } = useAuth();
  const [email, setEmail] = useState('');
  const [sentTo, setSentTo] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  async function submit() {
    const parsed = schemas.email.safeParse(email);
    if (!parsed.success) {
      setProblem('Enter a valid email address.');
      return;
    }
    setBusy(true);
    setProblem(null);
    try {
      await requestSignInLink(parsed.data);
      setSentTo(parsed.data);
    } catch (error) {
      setProblem(toBubbleError(error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Backdrop film="page">
      <SafeAreaView style={styles.screen}>
        <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={styles.body}>
          <Text style={styles.eyebrow}>Private beta</Text>
          <View style={styles.wordmark}>
            <Wordmark size={40} />
          </View>
          <Text style={styles.copy}>Your people, lately.</Text>

          {sentTo ? (
            <View style={styles.form}>
              <Text style={styles.heading}>Check your email</Text>
              <Text style={styles.copy}>
                We sent a sign-in link to {sentTo}. Open it on this phone to continue.
              </Text>
              <Button label="Use a different email" variant="quiet" onPress={() => setSentTo(null)} />
            </View>
          ) : (
            <View style={styles.form}>
              <TextInput
                accessibilityLabel="Email address"
                autoCapitalize="none"
                autoComplete="email"
                autoCorrect={false}
                editable={!busy}
                inputMode="email"
                keyboardType="email-address"
                onChangeText={setEmail}
                onSubmitEditing={submit}
                placeholder="you@example.com"
                placeholderTextColor={colors.quiet}
                returnKeyType="go"
                style={styles.input}
                textContentType="emailAddress"
                value={email}
              />
              {problem ? (
                <Text accessibilityRole="alert" style={styles.error}>
                  {problem}
                </Text>
              ) : null}
              <Button label="Email me a sign-in link" busy={busy} onPress={submit} />
            </View>
          )}
        </KeyboardAvoidingView>
      </SafeAreaView>
    </Backdrop>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  body: { flex: 1, justifyContent: 'center', paddingHorizontal: 28 },
  eyebrow: { color: colors.brand, fontSize: 13, fontWeight: '700', letterSpacing: 1, textTransform: 'uppercase' },
  wordmark: { marginTop: 12 },
  copy: { color: colors.quiet, fontSize: 18, marginTop: 8 },
  form: { gap: 14, marginTop: 36 },
  heading: { color: colors.ink, fontSize: 22, fontWeight: '700' },
  input: {
    backgroundColor: colors.card,
    borderColor: colors.edge,
    borderRadius: 14,
    borderWidth: 1,
    color: colors.ink,
    fontSize: 17,
    minHeight: 52,
    paddingHorizontal: 16,
  },
  error: { color: colors.danger, fontSize: 15 },
});
