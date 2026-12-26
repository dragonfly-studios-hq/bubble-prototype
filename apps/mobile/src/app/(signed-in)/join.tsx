import { toBubbleError } from '@bubble/shared';
import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useState } from 'react';
import { ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';

import { useAccount } from '@/account/AccountProvider';
import { orderInvitations } from '@/account/invitations';
import { InviteRow } from '@/account/InviteRow';
import { extractInviteToken } from '@/auth/invite';
import { IntroductionRow } from '@/introductions/IntroductionRow';
import { useIntroductions } from '@/introductions/useIntroductions';
import { api } from '@/lib/supabase';
import { colors } from '@/theme';
import { AccountRefresh } from '@/ui/AccountRefresh';
import { Button } from '@/ui/Button';
import { Divider } from '@/ui/Divider';
import { Backdrop } from '@/ui/Glass';

/** Join a bubble: the invitations waiting for you, and a place to paste a link someone sent. */
export default function Join() {
  const router = useRouter();
  const { account, refresh } = useAccount();
  const intros = useIntroductions();
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const { refresh: refreshIntros } = intros;

  useFocusEffect(
    useCallback(() => {
      void refreshIntros();
    }, [refreshIntros]),
  );

  const invitations = account ? orderInvitations(account.invitations) : [];
  const empty = invitations.length === 0 && intros.introductions.length === 0;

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
      await refresh();
      router.replace({ pathname: '/feed/[id]', params: { id: bubbleId } });
    } catch (error) {
      setProblem(toBubbleError(error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Backdrop>
      <ScrollView
        contentContainerStyle={styles.body}
        contentInsetAdjustmentBehavior="automatic"
        keyboardShouldPersistTaps="handled"
        refreshControl={<AccountRefresh />}>
        <View style={styles.group}>
          <Text accessibilityRole="header" style={styles.heading}>
            Pending invites
          </Text>
          {empty ? <Text style={styles.empty}>No pending invites</Text> : null}
          {invitations.map((invitation, index) => (
            <View key={invitation.id}>
              {index > 0 ? <Divider /> : null}
              <InviteRow invitation={invitation} />
            </View>
          ))}
          {intros.introductions.map((introduction) => (
            <IntroductionRow key={introduction.id} introduction={introduction} onAnswered={intros.refresh} />
          ))}
          {intros.introductions.length > 0 ? <Text style={styles.note}>You’ll only be connected if you both say yes.</Text> : null}
        </View>

        <View style={styles.group}>
          <Text accessibilityRole="header" style={styles.heading}>
            Join with a link
          </Text>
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
      </ScrollView>
    </Backdrop>
  );
}

const styles = StyleSheet.create({
  body: { gap: 32, padding: 20 },
  group: { gap: 8 },
  heading: { color: colors.quiet, fontSize: 13, fontWeight: '700', letterSpacing: 0.5, textTransform: 'uppercase' },
  empty: { color: colors.quiet, fontSize: 16, paddingVertical: 8 },
  note: { color: colors.quiet, fontSize: 14 },
  input: {
    backgroundColor: '#fff',
    borderColor: colors.edge,
    borderRadius: 14,
    borderWidth: 1,
    color: colors.ink,
    fontSize: 16,
    minHeight: 52,
    paddingHorizontal: 14,
  },
  error: { color: colors.danger, fontSize: 15 },
});
