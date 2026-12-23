import { toBubbleError } from '@bubble/shared';
import { useRouter } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, Text, TextInput, View } from 'react-native';

import { useAccount } from '@/account/AccountProvider';
import { extractInviteToken } from '@/auth/invite';
import { api } from '@/lib/supabase';
import { colors, radius } from '@/theme';
import { Button } from '@/ui/Button';
import { Glass } from '@/ui/Glass';

/** Start a bubble, or paste an invite link to join one straight away. */
export function JoinWidget() {
  const router = useRouter();
  const { refresh } = useAccount();
  const [joining, setJoining] = useState(false);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  async function join() {
    const token = extractInviteToken(text);
    if (!token) {
      setProblem('Paste the invite link you were sent.');
      return;
    }
    setBusy(true);
    setProblem(null);
    try {
      const { bubbleId } = await api.joinWithLink(token);
      setText('');
      setJoining(false);
      await refresh();
      router.push({ pathname: '/feed/[id]', params: { id: bubbleId } });
    } catch (error) {
      setProblem(toBubbleError(error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Glass style={styles.card}>
      <View style={styles.pad}>
        <View style={styles.buttons}>
          <View style={styles.grow}>
            <Button label="New bubble" onPress={() => router.push('/create-bubble')} />
          </View>
          <View style={styles.grow}>
            <Button
              label={joining ? 'Cancel' : 'Join a bubble'}
              variant="quiet"
              onPress={() => {
                setJoining((on) => !on);
                setProblem(null);
              }}
            />
          </View>
        </View>
        {joining ? (
          <View style={styles.form}>
            <TextInput
              accessibilityLabel="Invite link"
              autoCapitalize="none"
              autoCorrect={false}
              editable={!busy}
              onChangeText={setText}
              onSubmitEditing={join}
              placeholder="Paste invite link"
              placeholderTextColor={colors.quiet}
              returnKeyType="join"
              style={styles.input}
              value={text}
            />
            {problem ? (
              <Text accessibilityRole="alert" style={styles.error}>
                {problem}
              </Text>
            ) : null}
            <Button label="Join" busy={busy} onPress={join} />
          </View>
        ) : null}
      </View>
    </Glass>
  );
}

const styles = StyleSheet.create({
  card: { borderRadius: radius.card },
  pad: { gap: 12, padding: 12 },
  buttons: { flexDirection: 'row', gap: 8 },
  grow: { flex: 1 },
  form: { gap: 10 },
  input: {
    backgroundColor: 'rgba(255,255,255,0.7)',
    borderColor: colors.edge,
    borderRadius: radius.control,
    borderWidth: 1,
    color: colors.ink,
    fontSize: 16,
    minHeight: 48,
    paddingHorizontal: 14,
  },
  error: { color: colors.danger, fontSize: 15 },
});
