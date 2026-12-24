import type { EventSummary } from '@bubble/shared';
import { useRouter } from 'expo-router';
import { StyleSheet, View } from 'react-native';

import { useAccount } from '@/account/AccountProvider';
import { colors } from '@/theme';
import { Button } from '@/ui/Button';
import { Glass } from '@/ui/Glass';
import { Section } from '@/ui/Section';
import { PlanRow } from './PlanRow';
import type { useUpcomingPlans } from './usePlans';

export const WIDGET_SIZE = 5;

/** The next plans across your bubbles, with a way to see the rest. Renders nothing when there are none. */
export function PlansWidget({ plans }: { plans: ReturnType<typeof useUpcomingPlans> }) {
  const router = useRouter();
  const { account } = useAccount();
  const shown = plans.items.slice(0, WIDGET_SIZE);
  if (shown.length === 0) return null;
  const nameOf = (event: EventSummary) => account?.bubbles.find((b) => b.id === event.bubbleId)?.name ?? '';
  return (
    <Section title="Upcoming plans">
      <Glass>
        {shown.map((event, index) => (
          <View key={event.id} style={index > 0 && styles.divider}>
            <PlanRow
              event={event}
              bubbleName={nameOf(event)}
              busy={plans.answering === event.id}
              onOpen={() => router.push({ pathname: '/event/[eventId]', params: { eventId: event.id } })}
              onRespond={(response) => void plans.respond(event, response)}
            />
          </View>
        ))}
        {plans.total > WIDGET_SIZE ? (
          <View style={styles.divider}>
            <Button label={`Show all (${plans.total})`} variant="quiet" onPress={() => router.push('/plans')} />
          </View>
        ) : null}
      </Glass>
    </Section>
  );
}

const styles = StyleSheet.create({
  divider: { borderTopColor: colors.edge, borderTopWidth: StyleSheet.hairlineWidth },
});
