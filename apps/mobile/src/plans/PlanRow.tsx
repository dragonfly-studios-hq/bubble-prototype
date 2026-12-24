import type { EventSummary, RsvpResponse } from '@bubble/shared';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { RSVP_OPTIONS, describeWhen, describeWhere } from '@/events/rules';
import { Chips } from '@/feed/Chips';
import { inViewerZone } from '@/home/rules';
import { colors } from '@/theme';

type Props = {
  event: EventSummary;
  bubbleName: string;
  busy: boolean;
  onOpen(): void;
  onRespond(response: RsvpResponse): void;
};

/** One upcoming plan: what, which bubble, when and where, with Yes / Maybe / No right on it. Tapping the text opens the plan. */
export function PlanRow({ event, bubbleName, busy, onOpen, onRespond }: Props) {
  const shown = inViewerZone(event);
  const where = describeWhere(shown);
  return (
    <View style={styles.row}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={[event.title, bubbleName, describeWhen(shown), where].filter(Boolean).join(', ')}
        onPress={onOpen}
        style={({ pressed }) => [styles.text, pressed && styles.pressed]}>
        <Text style={styles.title}>{event.title}</Text>
        {bubbleName ? <Text style={styles.bubble}>{bubbleName}</Text> : null}
        <Text style={styles.when}>{describeWhen(shown)}</Text>
        {where ? <Text style={styles.line}>{where}</Text> : null}
      </Pressable>
      <Chips label={`Your answer to ${event.title}`} options={RSVP_OPTIONS} value={event.myResponse} disabled={busy} onChange={onRespond} />
    </View>
  );
}

const styles = StyleSheet.create({
  row: { gap: 12, padding: 16 },
  text: { gap: 2 },
  pressed: { opacity: 0.7 },
  title: { color: colors.ink, fontSize: 18, fontWeight: '700' },
  bubble: { color: colors.quiet, fontSize: 14, fontWeight: '600' },
  when: { color: colors.brand, fontSize: 15, fontWeight: '600', marginTop: 4 },
  line: { color: colors.quiet, fontSize: 15 },
});
