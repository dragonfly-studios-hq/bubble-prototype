import type { Bubble, Introduction, Merges, ReceivedInvitation } from '@bubble/shared';
import { StyleSheet, Text, View } from 'react-native';

import { InviteRow } from '@/account/InviteRow';
import { IntroductionRow } from '@/introductions/IntroductionRow';
import { MergeAskRow, MergeOfferRow } from '@/merges/MergeRows';
import { colors } from '@/theme';
import { Block } from './Block';

type Props = { invitations: ReceivedInvitation[]; introductions: Introduction[]; merges: Pick<Merges, 'asks' | 'offers'>; bubbles: Bubble[]; onAnswered(): Promise<void> | void; onMergeAnswered(): Promise<void>; onJoined(): Promise<unknown> };

/** Invitations, merges and introductions waiting for an answer, or nothing at all when there are none. */
export function InvitesBlock({ invitations, introductions, merges, bubbles, onAnswered, onMergeAnswered, onJoined }: Props) {
  if (invitations.length === 0 && introductions.length + merges.asks.length + merges.offers.length === 0) return null;
  return (
    <Block title="Invites">
      {invitations.map((invitation) => (
        <InviteRow key={invitation.id} invitation={invitation} />
      ))}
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
  note: { paddingHorizontal: 16 },
  noteText: { color: colors.quiet, fontSize: 14 },
});
