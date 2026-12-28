import type { EventSummary } from '@bubble/shared';
import { LinearGradient } from 'expo-linear-gradient';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { PlanCover } from '@/events/PlanCover';
import { describeWhen, describeWhere, placeName, planStatus } from '@/events/rules';
import { colors } from '@/theme';

const placeLine = (plan: EventSummary) => {
  const where = describeWhere(plan);
  return plan.locationKind === 'online' || !plan.place ? where : placeName(plan.place);
};

/** What a plan card says out loud, for screen readers and tests. */
export function planSummary(plan: EventSummary) {
  return [`Plan: ${plan.title}`, describeWhen(plan), placeLine(plan), planStatus(plan).label].filter(Boolean).join('. ');
}

/**
 * A plan in the chat: a picture, the title, when and where in one line each, and the one thing the viewer can do next.
 * Everything else (the full address, who is going, the poll) is on the plan page it opens.
 */
export function PlanCard({ plan, onOpen }: { plan: EventSummary; onOpen(): void }) {
  const cancelled = plan.status === 'cancelled';
  const status = planStatus(plan);
  const when = describeWhen(plan);
  const where = placeLine(plan);
  const going = plan.status === 'confirmed' && plan.counts.yes > 0 ? `${plan.counts.yes} going` : `Hosted by ${plan.organizerName}`;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${planSummary(plan)}. Open plan`}
      onPress={onOpen}
      style={({ pressed }) => [styles.card, pressed && styles.pressed]}>
      {plan.cover ? (
        <PlanCover cover={plan.cover} aspectRatio={2} rounded={false} />
      ) : (
        <LinearGradient colors={[colors.hero, colors.heroDeep]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.banner}>
          <Text accessibilityElementsHidden style={styles.bannerIcon}>
            🗓️
          </Text>
        </LinearGradient>
      )}
      <View style={styles.body}>
        <Text style={[styles.title, cancelled && styles.struck]}>{plan.title}</Text>
        <Text style={[styles.line, !plan.localDate && styles.undecided]}>🗓️  {when}</Text>
        {where ? <Text style={styles.line}>📍  {where}</Text> : null}
        <View style={styles.footer}>
          <View style={[styles.pill, styles[status.tone]]}>
            <Text style={[styles.pillText, status.tone === 'ask' && styles.pillAsk, status.tone === 'going' && styles.pillGoing]}>{status.label}</Text>
          </View>
          <Text numberOfLines={1} style={styles.aside}>
            {going}
          </Text>
          <Text accessibilityElementsHidden style={styles.chevron}>
            ›
          </Text>
        </View>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: '#fff',
    borderRadius: 24,
    elevation: 3,
    overflow: 'hidden',
    shadowColor: colors.ink,
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.12,
    shadowRadius: 12,
  },
  pressed: { opacity: 0.9 },
  banner: { alignItems: 'center', aspectRatio: 2.6, justifyContent: 'center' },
  bannerIcon: { fontSize: 44 },
  body: { gap: 6, padding: 16 },
  title: { color: colors.ink, fontSize: 22, fontWeight: '800', marginBottom: 2 },
  struck: { color: colors.quiet, textDecorationLine: 'line-through' },
  line: { color: colors.ink, fontSize: 16, fontWeight: '600' },
  undecided: { color: colors.quiet },
  footer: { alignItems: 'center', flexDirection: 'row', gap: 10, marginTop: 8 },
  pill: { borderRadius: 16, paddingHorizontal: 14, paddingVertical: 8 },
  ask: { backgroundColor: colors.brand },
  going: { backgroundColor: '#e3f3ea' },
  quiet: { backgroundColor: colors.wash },
  pillText: { color: colors.ink, fontSize: 15, fontWeight: '700' },
  pillAsk: { color: '#fff' },
  pillGoing: { color: colors.good },
  aside: { color: colors.quiet, flex: 1, fontSize: 13, fontWeight: '600' },
  chevron: { color: colors.quiet, fontSize: 26, lineHeight: 28 },
});
