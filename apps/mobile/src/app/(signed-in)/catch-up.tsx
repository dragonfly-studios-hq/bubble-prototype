import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, FlatList, RefreshControl, StyleSheet, Text, View } from 'react-native';

import { CatchUpRow } from '@/catchup/CatchUpRow';
import { describeCatchUp } from '@/catchup/rules';
import { useCatchUp } from '@/catchup/useCatchUp';
import { colors } from '@/theme';
import { Button } from '@/ui/Button';
import { Backdrop, Glass } from '@/ui/Glass';

const PAGE = 20;

/** Everything others posted or planned in your bubbles since you joined, newest first, with no end. */
export default function CatchUp() {
  const router = useRouter();
  const catchUp = useCatchUp(PAGE, true);
  const [refreshing, setRefreshing] = useState(false);
  const { refresh, markSeen, status } = catchUp;

  useFocusEffect(
    useCallback(() => {
      void refresh();
    }, [refresh]),
  );

  // Opening the page is what marks things seen; the dots stay until you leave.
  const marked = useRef(false);
  useEffect(() => {
    if (status === 'ready' && !marked.current) {
      marked.current = true;
      void markSeen();
    }
  }, [status, markSeen]);

  async function onRefresh() {
    setRefreshing(true);
    try {
      await refresh();
      await markSeen();
    } finally {
      setRefreshing(false);
    }
  }

  if (status === 'error') {
    return (
      <Backdrop>
        <View style={styles.center}>
          <Text style={styles.empty}>{catchUp.problem}</Text>
          <Button label="Try again" onPress={() => void refresh()} />
        </View>
      </Backdrop>
    );
  }

  return (
    <Backdrop>
      <FlatList
        data={catchUp.items}
        keyExtractor={(item) => `${item.kind}-${item.id}`}
        contentContainerStyle={styles.list}
        contentInsetAdjustmentBehavior="automatic"
        onEndReached={() => void catchUp.loadMore()}
        onEndReachedThreshold={0.6}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.brand} />}
        ListHeaderComponent={
          catchUp.problem ? (
            <Text accessibilityRole="alert" style={styles.error}>
              {catchUp.problem}
            </Text>
          ) : undefined
        }
        ListEmptyComponent={
          status === 'loading' ? (
            <ActivityIndicator color={colors.brand} style={styles.spinner} />
          ) : (
            <Text style={styles.empty}>Nothing new yet. When someone posts or plans something in one of your bubbles, it shows up here.</Text>
          )
        }
        ListFooterComponent={catchUp.loadingMore ? <ActivityIndicator color={colors.brand} style={styles.spinner} /> : undefined}
        renderItem={({ item }) => (
          <Glass>
            <CatchUpRow item={item} onOpen={() => router.push(describeCatchUp(item).href)} />
          </Glass>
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
