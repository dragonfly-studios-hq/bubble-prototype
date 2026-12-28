import type { EventDetail, Poll, PollOption } from '@bubble/shared';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { colors } from '@/theme';
import { useLines } from '@/ui/useLines';
import { durationOptions } from './form';
import { formatClock, formatDay, localTimeIn, pollNote, votingOpen } from './rules';

type Props = {
  poll: Poll;
  event: Pick<EventDetail, 'localTime' | 'status' | 'timeZone'>;
  busy: boolean;
  onToggle(option: PollOption, on: boolean): void;
  /** Set for the host or an admin looking at an undecided date or place poll. They can decide at any time. */
  onPick?: (option: PollOption) => void;
};

/** A date option reads 'Sat, Mar 7 · 6:00 PM · 2 hours': its own start, and its own length when it has one. */
export function optionLabel(poll: Poll, option: PollOption, event: Pick<EventDetail, 'localTime' | 'timeZone'>) {
  if (poll.kind !== 'date' || !option.localDate) return option.label ?? '';
  const time = option.startsAt ? localTimeIn(option.startsAt, event.timeZone) : event.localTime;
  const length = option.durationMinutes ? durationOptions(option.durationMinutes).find((o) => o.key === String(option.durationMinutes))?.label : null;
  return [`${formatDay(option.localDate)} · ${formatClock(time)}`, length].filter(Boolean).join(' · ');
}

export const pollTitle = (poll: Poll) => (poll.kind === 'date' ? 'Which dates work?' : poll.kind === 'place' ? 'Where should we meet?' : 'Vote');

const plural = (n: number) => `${n} ${n === 1 ? 'vote' : 'votes'}`;

/** A date or place poll (vote for every option that works) or a choice poll (vote for one). */
export function PollView({ poll, event, busy, onToggle, onPick }: Props) {
  const lines = useLines();
  const multi = poll.kind !== 'choice';
  const locked = !votingOpen(poll) || event.status === 'cancelled';
  const note = pollNote(poll, !!onPick);
  const most = Math.max(1, ...poll.options.map((o) => o.votes));
  const noun = poll.kind === 'place' ? 'place' : 'date';
  return (
    <View accessibilityRole={multi ? undefined : 'radiogroup'} style={styles.poll}>
      {poll.options.map((option) => {
        const label = optionLabel(poll, option, event);
        const names = option.voters.map((v) => v.name).join(', ');
        return (
          <View key={option.id} style={styles.item}>
            <Pressable
              accessibilityRole={multi ? 'checkbox' : 'radio'}
              accessibilityLabel={`${label}, ${plural(option.votes)}${option.chosen ? ', chosen' : ''}`}
              accessibilityState={{ checked: option.mine, selected: option.mine, disabled: locked || busy }}
              disabled={locked || busy}
              onPress={() => onToggle(option, !option.mine)}
              style={[styles.option, option.mine && lines.chosen, option.chosen && [styles.chosen, lines.chosen]]}>
              <View pointerEvents="none" style={[styles.bar, { width: `${(option.votes / most) * 100}%` }]} />
              <Text style={[styles.mark, option.mine && styles.markOn]}>{option.mine ? (multi ? '☑' : '◉') : multi ? '☐' : '○'}</Text>
              <View style={styles.text}>
                <Text style={styles.label}>{label}</Text>
                {names ? <Text style={styles.names}>{names}</Text> : null}
              </View>
              <Text style={styles.count}>{option.chosen ? '✓ Chosen' : plural(option.votes)}</Text>
            </Pressable>
            {onPick && !poll.closed ? (
              <Pressable accessibilityRole="button" accessibilityLabel={`Pick ${label}`} disabled={busy} hitSlop={6} onPress={() => onPick(option)}>
                <Text style={styles.pick}>{`Pick this ${noun}`}</Text>
              </Pressable>
            ) : null}
          </View>
        );
      })}
      {note ? <Text style={styles.note}>{note}</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  poll: { gap: 8 },
  item: { gap: 4 },
  option: { alignItems: 'center', backgroundColor: colors.card, borderColor: colors.edge, borderRadius: 14, borderWidth: 1, flexDirection: 'row', gap: 12, minHeight: 52, overflow: 'hidden', padding: 12 },
  bar: { backgroundColor: colors.wash, bottom: 0, left: 0, position: 'absolute', top: 0 },
  chosen: { borderWidth: 2 },
  mark: { color: colors.quiet, fontSize: 22 },
  markOn: { color: colors.ink },
  text: { flex: 1, gap: 2 },
  label: { color: colors.ink, fontSize: 16, fontWeight: '600' },
  names: { color: colors.quiet, fontSize: 14 },
  count: { color: colors.quiet, fontSize: 14 },
  pick: { color: colors.ink, fontSize: 15, fontWeight: '600', paddingLeft: 4 },
  note: { color: colors.quiet, fontSize: 14, lineHeight: 20 },
});
