import type { EventDetail, Poll, PollOption } from '@bubble/shared';
import { StyleSheet, Text } from 'react-native';

import { colors } from '@/theme';
import { Glass } from '@/ui/Glass';
import { PollView } from './PollView';

export const pollTitle = (poll: Poll) => (poll.kind === 'date' ? 'Which dates work?' : poll.kind === 'place' ? 'Where should we meet?' : 'Vote');

type Props = {
  poll: Poll;
  event: Pick<EventDetail, 'localTime' | 'status' | 'timeZone'>;
  busy: boolean;
  onToggle(option: PollOption, on: boolean): void;
  onPick?: (option: PollOption) => void;
};

/** A poll pinned to the top of the plan's replies. */
export function PinnedPoll({ poll, event, busy, onToggle, onPick }: Props) {
  return (
    <Glass style={styles.card}>
      <Text style={styles.pin}>📌 Pinned</Text>
      <Text accessibilityRole="header" style={styles.title}>
        {pollTitle(poll)}
      </Text>
      <PollView poll={poll} event={event} busy={busy} onToggle={onToggle} onPick={onPick} />
    </Glass>
  );
}

const styles = StyleSheet.create({
  card: { gap: 10, padding: 16 },
  pin: { color: colors.quiet, fontSize: 12, fontWeight: '800', letterSpacing: 0.4, textTransform: 'uppercase' },
  title: { color: colors.ink, fontSize: 18, fontWeight: '700' },
});
