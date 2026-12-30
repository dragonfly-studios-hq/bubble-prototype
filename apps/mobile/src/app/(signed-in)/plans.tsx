import type { RsvpResponse } from '@bubble/shared';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, FlatList, Pressable, RefreshControl, StyleSheet, Text, View } from 'react-native';

import { useAccount } from '@/account/AccountProvider';
import { NextPlan } from '@/home/NextPlan';
import { PlanRow } from '@/plans/PlanRow';
import { useUpcomingPlans } from '@/plans/usePlans';
import { colors } from '@/theme';
import { Button } from '@/ui/Button';
import { Backdrop, Card } from '@/ui/Backdrop';
import { Divider } from '@/ui/Divider';
import { Icon } from '@/ui/Icon';

const PAGE = 20;

/** Upcoming plans as cards, soonest first, each with your answer. With a `bubbleId`, which is how a bubble opens it, only that bubble's. */
export default function Plans() {
  const router = useRouter();
  const { bubbleId: only } = useLocalSearchParams<{ bubbleId?: string }>();
  const { account } = useAccount();
  const plans = useUpcomingPlans(only ? 50 : PAGE);
  const [refreshing, setRefreshing] = useState(false);
  const { refresh } = plans;
  const bubbles = account?.bubbles ?? [];
  // One bubble's are picked out of everyone's, so all of them have to be here.
  const { hasMore, loadingMore, problem, loadMore } = plans;
  useEffect(() => {
    if (only && hasMore && !loadingMore && !problem) void loadMore();
  }, [only, hasMore, loadingMore, problem, loadMore]);
  const items = only ? plans.items.filter((event) => event.bubbleId === only) : plans.items;
  const [choosing, setChoosing] = useState(false);
  const planIn = (bubbleId: string) => {
    setChoosing(false);
    // A merge has no page of its own to write on.
    if (bubbles.find((bubble) => bubble.id === bubbleId)?.merge) router.push({ pathname: '/new-event', params: { bubbleId } });
    else router.push({ pathname: '/front/[id]', params: { id: bubbleId, s: 'write', k: 'plan' } });
  };

  useFocusEffect(
    useCallback(() => {
      void refresh();
    }, [refresh]),
  );

  async function onRefresh() {
    setRefreshing(true);
    try {
      await refresh();
    } finally {
      setRefreshing(false);
    }
  }

  if (plans.status === 'error') {
    return (
      <Backdrop>
        <View style={styles.center}>
          <Text style={styles.empty}>{plans.problem}</Text>
          <Button label="Try again" onPress={() => void refresh()} />
        </View>
      </Backdrop>
    );
  }

  return (
    <Backdrop>
      <FlatList
        data={items}
        keyExtractor={(event) => event.id}
        contentContainerStyle={styles.list}
        contentInsetAdjustmentBehavior="automatic"
        onEndReached={() => void plans.loadMore()}
        onEndReachedThreshold={0.6}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.brand} />}
        ListHeaderComponent={
          <View style={styles.head}>
            <Button label="Make a plan" disabled={bubbles.length === 0} onPress={() => (only ? planIn(only) : bubbles.length === 1 ? planIn(bubbles[0]!.id) : setChoosing((on) => !on))} />
            {bubbles.length === 0 ? <Text style={styles.empty}>Join or create a bubble to plan something.</Text> : null}
            {choosing && bubbles.length > 1 ? (
              <Card style={styles.picks}>
                {bubbles.map((bubble, index) => (
                  <View key={bubble.id}>
                    {index > 0 ? <Divider /> : null}
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel={`Plan in ${bubble.name}`}
                      onPress={() => planIn(bubble.id)}
                      style={({ pressed }) => [styles.pick, pressed && styles.pressed]}>
                      <Text numberOfLines={1} style={styles.pickName}>
                        {bubble.name}
                      </Text>
                      <Icon name="chevron.right" size={14} color={colors.quiet} />
                    </Pressable>
                  </View>
                ))}
              </Card>
            ) : null}
            {plans.problem ? (
              <Text accessibilityRole="alert" style={styles.error}>
                {plans.problem}
              </Text>
            ) : null}
          </View>
        }
        ListEmptyComponent={
          plans.status === 'loading' ? (
            <ActivityIndicator color={colors.brand} style={styles.spinner} />
          ) : bubbles.length === 0 ? undefined : (
            <Text style={styles.empty}>{only ? 'Nothing is planned in this bubble yet.' : 'Nothing is planned yet. Suggest a get-together from one of your bubbles.'}</Text>
          )
        }
        ListFooterComponent={plans.loadingMore ? <ActivityIndicator color={colors.brand} style={styles.spinner} /> : undefined}
        renderItem={({ item, index }) => {
          const bubble = bubbles.find((b) => b.id === item.bubbleId);
          const shared = {
            event: item,
            busy: plans.answering === item.id,
            onOpen: () => router.push({ pathname: '/event/[eventId]', params: { eventId: item.id } }),
            onRespond: (response: RsvpResponse) => void plans.respond(item, response),
          };
          // The next one is the large card; the rest are rows.
          return index === 0 && bubble ? (
            <View style={styles.next}>
              <NextPlan bubble={bubble} {...shared} />
            </View>
          ) : (
            <Card>
              <PlanRow bubbleName={bubble?.name ?? ''} {...shared} />
            </Card>
          );
        }}
        ItemSeparatorComponent={() => <View style={styles.gap} />}
      />
    </Backdrop>
  );
}

const styles = StyleSheet.create({
  list: { padding: 20, paddingBottom: 40 },
  head: { gap: 12, marginBottom: 16 },
  picks: { gap: 0, paddingVertical: 4 },
  pick: { alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between', minHeight: 52 },
  pickName: { color: colors.ink, flexShrink: 1, fontSize: 17, fontWeight: '600' },
  pressed: { opacity: 0.6 },
  gap: { height: 12 },
  // The card brings its own side margin.
  next: { marginHorizontal: -16 },
  center: { flex: 1, gap: 16, justifyContent: 'center', padding: 28 },
  spinner: { marginVertical: 24 },
  empty: { color: colors.quiet, fontSize: 17, lineHeight: 24, textAlign: 'center' },
  error: { color: colors.danger, fontSize: 15 },
});
