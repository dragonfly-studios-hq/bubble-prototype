import { useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { type NativeScrollEvent, type NativeSyntheticEvent, RefreshControl, ScrollView, StyleSheet } from 'react-native';

import { CatchUpFeed, FEED_PAGE } from '@/catchup/CatchUpFeed';
import { useCatchUp } from '@/catchup/useCatchUp';
import { colors } from '@/theme';
import { Backdrop } from '@/ui/Backdrop';

const LOAD_AHEAD = 800;

/** Everything that happened across your bubbles and conversations, newest first. */
export default function CatchUp() {
  const catchUp = useCatchUp(FEED_PAGE);
  const { refresh, loadMore } = catchUp;
  const [refreshing, setRefreshing] = useState(false);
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

  // The feed keeps loading as the end of the page nears.
  function onScroll({ nativeEvent }: NativeSyntheticEvent<NativeScrollEvent>) {
    const { contentOffset, contentSize, layoutMeasurement } = nativeEvent;
    if (contentOffset.y + layoutMeasurement.height >= contentSize.height - LOAD_AHEAD) void loadMore();
  }

  return (
    <Backdrop>
    <ScrollView
      contentContainerStyle={styles.body}
      contentInsetAdjustmentBehavior="automatic"
      onScroll={onScroll}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.brand} />}
      scrollEventThrottle={100}
      style={styles.screen}>
      <CatchUpFeed catchUp={catchUp} />
    </ScrollView>
    </Backdrop>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  body: { flexGrow: 1, paddingBottom: 40 },
});
