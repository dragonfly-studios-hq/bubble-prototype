import type { EventSummary } from '@bubble/shared';
import { useRouter } from 'expo-router';
import { Pressable, StyleSheet, Text } from 'react-native';

import { useAccount } from '@/account/AccountProvider';
import { Block } from '@/home/Sheet';
import { colors } from '@/theme';
import { PlanRow } from './PlanRow';
import type { useUpcomingPlans } from './usePlans';

export const WIDGET_SIZE = 5;

/** The next plans across your bubbles, with a way to see the rest. */
export function PlansBlock({ plans }: { plans: ReturnType<typeof useUpcomingPlans> }) {
  const router = useRouter();
  const { account } = useAccount();
  const shown = plans.items.slice(0, WIDGET_SIZE);
  const nameOf = (event: EventSummary) => account?.bubbles.find((b) => b.id === event.bubbleId)?.name ?? '';
  return (
    <Block title="Upcoming plans">
      {shown.length === 0 ? <Text style={styles.empty}>Nothing planned yet.</Text> : null}
      {shown.map((event) => (
        <PlanRow
          key={event.id}
          event={event}
          bubbleName={nameOf(event)}
          busy={plans.answering === event.id}
          onOpen={() => router.push({ pathname: '/event/[eventId]', params: { eventId: event.id } })}
          onRespond={(response) => void plans.respond(event, response)}
        />
      ))}
      {plans.total > WIDGET_SIZE ? (
        <Pressable accessibilityRole="button" onPress={() => router.push('/plans')} style={({ pressed }) => [styles.more, pressed && styles.pressed]}>
          <Text style={styles.moreLabel}>Show all ({plans.total})</Text>
        </Pressable>
      ) : null}
    </Block>
  );
}

const styles = StyleSheet.create({
  empty: { color: colors.quiet, fontSize: 16, paddingHorizontal: 16, paddingVertical: 8 },
  more: { paddingHorizontal: 16, paddingVertical: 10 },
  moreLabel: { color: colors.brand, fontSize: 16, fontWeight: '600' },
  pressed: { opacity: 0.7 },
});
