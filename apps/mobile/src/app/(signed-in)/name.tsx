import { useState } from 'react';
import { KeyboardAvoidingView, Platform, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { schemas, toBubbleError } from '@bubble/shared';

import { useAccount } from '@/account/AccountProvider';
import { orderInvitations } from '@/account/invitations';
import { api } from '@/lib/supabase';
import { colors } from '@/theme';
import { Button } from '@/ui/Button';

// First screen for a new account. Joining a bubble needs a display name, so this comes before anything else.
export default function Name() {
  const { account, refresh } = useAccount();
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const invitation = account ? orderInvitations(account.invitations)[0] : undefined;

  async function submit() {
    const parsed = schemas.displayName.safeParse(name);
    if (!parsed.success) {
      setProblem(parsed.error.issues[0]?.message ?? 'Enter a display name.');
      return;
    }
    setBusy(true);
    setProblem(null);
    try {
      await api.saveProfile(parsed.data);
      await refresh();
    } catch (error) {
      setProblem(toBubbleError(error).message);
      setBusy(false);
    }
  }

  return (
    <SafeAreaView style={styles.screen}>
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={styles.body}>
        <Text style={styles.eyebrow}>Welcome</Text>
        <Text accessibilityRole="header" style={styles.title}>
          What should people call you?
        </Text>
        <Text style={styles.copy}>
          {invitation
            ? `Members of ${invitation.bubbleName} will see this name. You can change it later.`
            : 'Members of your bubbles will see this name. You can change it later.'}
        </Text>
        <View style={styles.form}>
          <TextInput
            accessibilityLabel="Display name"
            autoCapitalize="words"
            autoComplete="name"
            editable={!busy}
            maxLength={60}
            onChangeText={setName}
            onSubmitEditing={submit}
            placeholder="Your name"
            placeholderTextColor={colors.quiet}
            returnKeyType="done"
            style={styles.input}
            textContentType="givenName"
            value={name}
          />
          {problem ? (
            <Text accessibilityRole="alert" style={styles.error}>
              {problem}
            </Text>
          ) : null}
          <Button label="Continue" busy={busy} onPress={submit} />
        </View>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.canvas },
  body: { flex: 1, justifyContent: 'center', paddingHorizontal: 28 },
  eyebrow: { color: colors.brand, fontSize: 13, fontWeight: '700', letterSpacing: 1, textTransform: 'uppercase' },
  title: { color: colors.ink, fontSize: 32, fontWeight: '700', marginTop: 8 },
  copy: { color: colors.quiet, fontSize: 18, marginTop: 8 },
  form: { gap: 14, marginTop: 28 },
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
