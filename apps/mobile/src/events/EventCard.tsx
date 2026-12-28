import type { EventSummary } from '@bubble/shared';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { colors } from '@/theme';
import { nightStatus } from '@/hosting/rules';
import { countLabel, describeSeries, describeWhen, describeWhere } from './rules';

/** One gathering in a list: title, when, where, and how many are going. */
export function EventCard({ event, onPress }: { event: EventSummary; onPress(): void }) {
  const cancelled = event.status === 'cancelled';
  const proposed = event.status === 'proposed';
  const where = describeWhere(event);
  const series = describeSeries(event.series);
  const when = describeWhen(event);
  const reply = nightStatus(event) ?? (event.myResponse ? `You said ${event.myResponse}` : null);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={[event.title, cancelled ? 'cancelled' : null, when, where, proposed ? null : countLabel(event.counts), reply]
        .filter(Boolean)
        .join(', ')}
      onPress={onPress}
      style={({ pressed }) => [styles.card, pressed && styles.pressed]}>
      <View style={styles.top}>
        <Text style={[styles.title, cancelled && styles.struck]}>{event.title}</Text>
        {cancelled ? <Text style={styles.badge}>Cancelled</Text> : null}
        {proposed ? <Text style={styles.badge}>Date poll</Text> : null}
      </View>
      <Text style={styles.when}>{proposed ? `${when} · ${event.organizerName} is asking` : when}</Text>
      {where ? <Text style={styles.line}>{where}</Text> : null}
      {series ? <Text style={styles.line}>{series}</Text> : null}
      {!proposed && !cancelled ? (
        <Text style={styles.line}>
          {countLabel(event.counts)}
          {reply ? ` · ${reply}` : ''}
        </Text>
      ) : null}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: { backgroundColor: colors.card, borderRadius: 20, gap: 4, padding: 16 },
  pressed: { opacity: 0.7 },
  top: { alignItems: 'center', flexDirection: 'row', gap: 8, justifyContent: 'space-between' },
  title: { color: colors.ink, flex: 1, fontSize: 18, fontWeight: '700' },
  struck: { textDecorationLine: 'line-through' },
  badge: { backgroundColor: colors.wash, borderRadius: 10, color: colors.brand, fontSize: 12, fontWeight: '700', overflow: 'hidden', paddingHorizontal: 8, paddingVertical: 3 },
  when: { color: colors.brand, fontSize: 15, fontWeight: '600' },
  line: { color: colors.quiet, fontSize: 15 },
});
