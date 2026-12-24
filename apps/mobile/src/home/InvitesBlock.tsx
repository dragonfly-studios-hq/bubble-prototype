import type { Introduction, ReceivedInvitation } from '@bubble/shared';
import { useRouter } from 'expo-router';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { splitInvitations } from '@/account/invitations';
import { InviteRow } from '@/account/InviteRow';
import { IntroductionRow } from '@/introductions/IntroductionRow';
import { colors } from '@/theme';
import { Block } from './Sheet';

type Props = { invitations: ReceivedInvitation[]; introductions: Introduction[]; onAnswered(): Promise<void> | void };

/** Invitations and introductions waiting for an answer, or a calm line saying there are none. */
export function InvitesBlock({ invitations, introductions, onAnswered }: Props) {
  const router = useRouter();
  const { shown, more } = splitInvitations(invitations);
  const empty = shown.length === 0 && introductions.length === 0;
  return (
    <Block title="Invites">
      {empty ? <Text style={styles.empty}>No pending invites</Text> : null}
      {shown.map((invitation) => (
        <InviteRow key={invitation.id} invitation={invitation} />
      ))}
      {more > 0 ? (
        <Pressable accessibilityRole="button" onPress={() => router.push('/invites')} style={({ pressed }) => [styles.more, pressed && styles.pressed]}>
          <Text style={styles.moreLabel}>Show all ({invitations.length})</Text>
        </Pressable>
      ) : null}
      {introductions.map((introduction) => (
        <IntroductionRow key={introduction.id} introduction={introduction} onAnswered={onAnswered} />
      ))}
      {introductions.length > 0 ? (
        <View style={styles.note}>
          <Text style={styles.noteText}>You’ll only be connected if you both say yes.</Text>
        </View>
      ) : null}
    </Block>
  );
}

export function EmptyInvites() {
  return <Text style={styles.emptyPage}>No invitations right now.</Text>;
}

const styles = StyleSheet.create({
  empty: { color: colors.quiet, fontSize: 16, paddingHorizontal: 16, paddingVertical: 8 },
  emptyPage: { color: colors.quiet, fontSize: 16, padding: 24, textAlign: 'center' },
  more: { paddingHorizontal: 16, paddingVertical: 10 },
  moreLabel: { color: colors.brand, fontSize: 16, fontWeight: '600' },
  pressed: { opacity: 0.7 },
  note: { paddingHorizontal: 16 },
  noteText: { color: colors.quiet, fontSize: 14 },
});
