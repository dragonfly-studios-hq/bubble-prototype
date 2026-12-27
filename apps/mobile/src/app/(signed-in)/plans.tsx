import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useState } from 'react';
import { ActivityIndicator, FlatList, Pressable, RefreshControl, StyleSheet, Text, View } from 'react-native';

import { useAccount } from '@/account/AccountProvider';
import { PlanRow } from '@/plans/PlanRow';
import { useUpcomingPlans } from '@/plans/usePlans';
import { colors } from '@/theme';
import { Button } from '@/ui/Button';
import { Divider } from '@/ui/Divider';
import { Backdrop, Glass } from '@/ui/Glass';
import { Icon } from '@/ui/Icon';

const PAGE = 20;

/** Events: every upcoming plan across your bubbles, soonest first, and a way to plan one in any of them. */
export default function Plans() {
  const router = useRouter();
  const { account } = useAccount();
  const plans = useUpcomingPlans(PAGE);
  const [refreshing, setRefreshing] = useState(false);
  const [choosing, setChoosing] = useState(false);
  const { refresh } = plans;

  const bubbles = account?.bubbles ?? [];
  const planIn = (bubbleId: string) => {
    setChoosing(false);
    router.push({ pathname: '/new-event', params: { bubbleId } });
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
        data={plans.items}
        keyExtractor={(event) => event.id}
        contentContainerStyle={styles.list}
        contentInsetAdjustmentBehavior="automatic"
        onEndReached={() => void plans.loadMore()}
        onEndReachedThreshold={0.6}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.brand} />}
        ListHeaderComponent={
          <View style={styles.head}>
            <Button
              label="Create event"
              disabled={bubbles.length === 0}
              onPress={() => (bubbles.length === 1 ? planIn(bubbles[0].id) : setChoosing((on) => !on))}
            />
            {bubbles.length === 0 ? <Text style={styles.note}>Join or create a bubble to plan something.</Text> : null}
            {choosing && bubbles.length > 1 ? (
              <View>
                <Text accessibilityRole="header" style={styles.heading}>
                  Which bubble?
                </Text>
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
                      <Icon name="chevron.right" size={16} color={colors.quiet} />
                    </Pressable>
                  </View>
                ))}
              </View>
            ) : null}
            {plans.problem ? (
              <Text accessibilityRole="alert" style={styles.error}>
                {plans.problem}
              </Text>
            ) : null}
            <Text accessibilityRole="header" style={styles.heading}>
              Upcoming
            </Text>
          </View>
        }
        ListEmptyComponent={
          plans.status === 'loading' ? (
            <ActivityIndicator color={colors.brand} style={styles.spinner} />
          ) : (
            <Text style={styles.empty}>Nothing is planned yet. Suggest a get-together from one of your bubbles.</Text>
          )
        }
        ListFooterComponent={plans.loadingMore ? <ActivityIndicator color={colors.brand} style={styles.spinner} /> : undefined}
        renderItem={({ item }) => (
          <Glass>
            <PlanRow
              event={item}
              bubbleName={account?.bubbles.find((b) => b.id === item.bubbleId)?.name ?? ''}
              busy={plans.answering === item.id}
              onOpen={() => router.push({ pathname: '/event/[eventId]', params: { eventId: item.id } })}
              onRespond={(response) => void plans.respond(item, response)}
            />
          </Glass>
        )}
        ItemSeparatorComponent={() => <View style={styles.gap} />}
      />
    </Backdrop>
  );
}

const styles = StyleSheet.create({
  list: { padding: 20, paddingBottom: 40 },
  head: { gap: 16, marginBottom: 12 },
  heading: { color: colors.quiet, fontSize: 13, fontWeight: '700', letterSpacing: 0.5, textTransform: 'uppercase' },
  note: { color: colors.quiet, fontSize: 15 },
  pick: { alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between', minHeight: 52 },
  pickName: { color: colors.ink, flexShrink: 1, fontSize: 18, fontWeight: '500' },
  pressed: { opacity: 0.7 },
  gap: { height: 12 },
  center: { flex: 1, gap: 16, justifyContent: 'center', padding: 28 },
  spinner: { marginVertical: 24 },
  empty: { color: colors.quiet, fontSize: 17, lineHeight: 24, textAlign: 'center' },
  error: { color: colors.danger, fontSize: 15 },
});
