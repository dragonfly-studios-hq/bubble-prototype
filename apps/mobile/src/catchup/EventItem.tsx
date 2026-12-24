import type { CatchUpEvent, EventSummary, RsvpResponse } from '@bubble/shared';
import { useRouter } from 'expo-router';
import { Pressable, StyleSheet, Text } from 'react-native';

import { PlanRow } from '@/plans/PlanRow';
import { colors } from '@/theme';
import { FeedCard } from './FeedCard';

type Props = { item: CatchUpEvent; working: boolean; onRespond(event: EventSummary, response: RsvpResponse): void };

/** A plan someone made. A confirmed one can be answered right here; one still picking a date opens to vote. */
export function EventItem({ item, working, onRespond }: Props) {
  const router = useRouter();
  const { event } = item;
  const open = () => router.push({ pathname: '/event/[eventId]', params: { eventId: event.id } });
  return (
    <FeedCard item={item}>
      {item.note ? (
        <Text numberOfLines={3} style={styles.note}>
          {item.note}
        </Text>
      ) : null}
      {event.status === 'proposed' ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`${event.title}, needs a date, ${item.bubble.name}`}
          onPress={open}
          style={({ pressed }) => [styles.proposed, pressed && styles.pressed]}>
          <Text style={styles.title}>{event.title}</Text>
          <Text style={styles.needs}>Needs a date. Tap to vote</Text>
        </Pressable>
      ) : (
        <PlanRow event={event} bubbleName={item.bubble.name} busy={working} inset={0} flush onOpen={open} onRespond={(response) => onRespond(event, response)} />
      )}
    </FeedCard>
  );
}

const styles = StyleSheet.create({
  note: { color: colors.ink, fontSize: 16, lineHeight: 22 },
  proposed: { gap: 2 },
  pressed: { opacity: 0.6 },
  title: { color: colors.ink, fontSize: 18, fontWeight: '700' },
  needs: { color: colors.brand, fontSize: 15, fontWeight: '600' },
});
