import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useState } from 'react';
import { ActivityIndicator, FlatList, RefreshControl, StyleSheet, Text, View } from 'react-native';

import { useAccount } from '@/account/AccountProvider';
import { PlanRow } from '@/plans/PlanRow';
import { useUpcomingPlans } from '@/plans/usePlans';
import { colors } from '@/theme';
import { Button } from '@/ui/Button';
import { Backdrop, Card } from '@/ui/Backdrop';

const PAGE = 20;

/** Every upcoming plan across your bubbles, soonest first. */
export default function Plans() {
  const router = useRouter();
  const { account } = useAccount();
  const plans = useUpcomingPlans(PAGE);
  const [refreshing, setRefreshing] = useState(false);
  const { refresh } = plans;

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
          plans.problem ? (
            <Text accessibilityRole="alert" style={styles.error}>
              {plans.problem}
            </Text>
          ) : undefined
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
          <Card>
            <PlanRow
              event={item}
              bubbleName={account?.bubbles.find((b) => b.id === item.bubbleId)?.name ?? ''}
              busy={plans.answering === item.id}
              onOpen={() => router.push({ pathname: '/event/[eventId]', params: { eventId: item.id } })}
              onRespond={(response) => void plans.respond(item, response)}
            />
          </Card>
        )}
        ItemSeparatorComponent={() => <View style={styles.gap} />}
      />
    </Backdrop>
  );
}

const styles = StyleSheet.create({
  list: { padding: 20, paddingBottom: 40 },
  gap: { height: 12 },
  center: { flex: 1, gap: 16, justifyContent: 'center', padding: 28 },
  spinner: { marginVertical: 24 },
  empty: { color: colors.quiet, fontSize: 17, lineHeight: 24, textAlign: 'center' },
  error: { color: colors.danger, fontSize: 15, marginBottom: 12 },
});
