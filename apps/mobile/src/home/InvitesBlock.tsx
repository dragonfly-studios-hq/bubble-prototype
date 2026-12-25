import type { Bubble, Introduction, Merges, ReceivedInvitation } from '@bubble/shared';
import { useRouter } from 'expo-router';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { splitInvitations } from '@/account/invitations';
import { InviteRow } from '@/account/InviteRow';
import { IntroductionRow } from '@/introductions/IntroductionRow';
import { MergeAskRow, MergeOfferRow } from '@/merges/MergeRows';
import { colors } from '@/theme';
import { Block } from './Block';

type Props = { invitations: ReceivedInvitation[]; introductions: Introduction[]; merges: Pick<Merges, 'asks' | 'offers'>; bubbles: Bubble[]; onAnswered(): Promise<void> | void; onMergeAnswered(): Promise<void>; onJoined(): Promise<unknown> };

/** Invitations, merges and introductions waiting for an answer, or nothing at all when there are none. */
export function InvitesBlock({ invitations, introductions, merges, bubbles, onAnswered, onMergeAnswered, onJoined }: Props) {
  const router = useRouter();
  const { shown, more } = splitInvitations(invitations);
  if (shown.length === 0 && introductions.length + merges.asks.length + merges.offers.length === 0) return null;
  return (
    <Block title="Invites">
      {shown.map((invitation) => (
        <InviteRow key={invitation.id} invitation={invitation} />
      ))}
      {more > 0 ? (
        <Pressable accessibilityRole="button" onPress={() => router.push('/invites')} style={({ pressed }) => [styles.more, pressed && styles.pressed]}>
          <Text style={styles.moreLabel}>Show all ({invitations.length})</Text>
        </Pressable>
      ) : null}
      {merges.asks.map((ask) => (
        <MergeAskRow key={ask.id} ask={ask} bubbles={bubbles} onAnswered={onMergeAnswered} onJoined={onJoined} />
      ))}
      {merges.offers.map((offer) => (
        <MergeOfferRow key={offer.id} offer={offer} onAnswered={onMergeAnswered} onJoined={onJoined} />
      ))}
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
  emptyPage: { color: colors.quiet, fontSize: 16, padding: 24, textAlign: 'center' },
  more: { paddingHorizontal: 16, paddingVertical: 10 },
  moreLabel: { color: colors.brand, fontSize: 16, fontWeight: '600' },
  pressed: { opacity: 0.7 },
  note: { paddingHorizontal: 16 },
  noteText: { color: colors.quiet, fontSize: 14 },
});
