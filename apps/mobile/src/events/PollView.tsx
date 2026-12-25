import type { EventDetail, Poll, PollOption } from '@bubble/shared';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { colors } from '@/theme';
import { useLines } from '@/ui/useLines';
import { formatClock, formatDay } from './rules';

type Props = {
  poll: Poll;
  event: Pick<EventDetail, 'localTime' | 'status'>;
  busy: boolean;
  onToggle(option: PollOption, on: boolean): void;
  /** Set for an organizer or admin looking at an open date poll. */
  onPick?: (option: PollOption) => void;
};

export const optionLabel = (poll: Poll, option: PollOption, localTime: string) =>
  poll.kind === 'date' && option.localDate ? `${formatDay(option.localDate)} · ${formatClock(localTime)}` : (option.label ?? '');

const plural = (n: number) => `${n} ${n === 1 ? 'vote' : 'votes'}`;

/** A date poll (vote for every date that works) or a choice poll (vote for one). */
export function PollView({ poll, event, busy, onToggle, onPick }: Props) {
  const lines = useLines();
  const date = poll.kind === 'date';
  const locked = poll.closed || event.status === 'cancelled';
  return (
    <View accessibilityRole={date ? undefined : 'radiogroup'} style={styles.poll}>
      {poll.options.map((option) => {
        const label = optionLabel(poll, option, event.localTime);
        const names = option.voters.map((v) => v.name).join(', ');
        return (
          <View key={option.id} style={styles.item}>
            <Pressable
              accessibilityRole={date ? 'checkbox' : 'radio'}
              accessibilityLabel={`${label}, ${plural(option.votes)}${option.chosen ? ', chosen' : ''}`}
              accessibilityState={{ checked: option.mine, selected: option.mine, disabled: locked || busy }}
              disabled={locked || busy}
              onPress={() => onToggle(option, !option.mine)}
              style={[styles.option, option.mine && [styles.mine, lines.chosen], option.chosen && [styles.chosen, lines.chosen]]}>
              <Text style={[styles.mark, option.mine && styles.markOn]}>{option.mine ? (date ? '☑' : '◉') : date ? '☐' : '○'}</Text>
              <View style={styles.text}>
                <Text style={styles.label}>{label}</Text>
                {names ? <Text style={styles.names}>{names}</Text> : null}
              </View>
              <Text style={styles.count}>{plural(option.votes)}</Text>
            </Pressable>
            {onPick && !poll.closed ? (
              <Pressable accessibilityRole="button" accessibilityLabel={`Pick ${label}`} disabled={busy} hitSlop={6} onPress={() => onPick(option)}>
                <Text style={styles.pick}>Pick this date</Text>
              </Pressable>
            ) : null}
          </View>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  poll: { gap: 8 },
  item: { gap: 4 },
  option: { alignItems: 'center', backgroundColor: colors.card, borderColor: colors.edge, borderRadius: 14, borderWidth: 1, flexDirection: 'row', gap: 12, minHeight: 52, padding: 12 },
  mine: { backgroundColor: colors.wash },
  chosen: { borderWidth: 2 },
  mark: { color: colors.quiet, fontSize: 22 },
  markOn: { color: colors.brand },
  text: { flex: 1, gap: 2 },
  label: { color: colors.ink, fontSize: 16, fontWeight: '600' },
  names: { color: colors.quiet, fontSize: 14 },
  count: { color: colors.quiet, fontSize: 14 },
  pick: { color: colors.brand, fontSize: 15, fontWeight: '600', paddingLeft: 4 },
});
