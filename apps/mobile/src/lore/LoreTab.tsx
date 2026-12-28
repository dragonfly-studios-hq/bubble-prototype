import type { Bubble, Lore, ReportTarget } from '@bubble/shared';
import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { ActionSheetIOS, ActivityIndicator, FlatList, RefreshControl, StyleSheet, Text, View } from 'react-native';

import { AlbumsTab } from '@/albums/AlbumsTab';
import { AlbumTile } from '@/albums/AlbumTile';
import { useSwipes } from '@/bubbles/useFold';
import { api } from '@/lib/supabase';
import { PastMergeRow } from '@/merges/PastMergeRow';
import { ReportSheet } from '@/safety/ReportSheet';
import { colors } from '@/theme';
import { Button } from '@/ui/Button';
import { useAction } from '@/ui/useAction';
import { LoreCard } from './LoreCard';
import { historyOf, keptBy } from './rules';
import { SeasonRow } from './SeasonRow';
import { useLore } from './useLore';

// Errors that mean this bubble is no longer available to the person.
const GONE = new Set(['forbidden', 'not_found', 'not_member']);

/** What the group keeps: the lines worth repeating, an album for every night, and every season it has finished. */
export function LoreTab({ bubble, userId, albumsOnly, onFold, onGone }: { bubble: Bubble; userId: string; /** Just the photos and videos. */ albumsOnly?: boolean; onFold?(away: boolean): void; onGone(): void }) {
  const router = useRouter();
  const swipes = useSwipes(onFold);
  const lore = useLore(bubble.id);
  const action = useAction();
  const [refreshing, setRefreshing] = useState(false);
  const [reporting, setReporting] = useState<ReportTarget | null>(null);
  const { refresh } = lore;
  useFocusEffect(
    useCallback(() => {
      void refresh();
    }, [refresh]),
  );
  const gone = lore.code !== null && GONE.has(lore.code);
  useEffect(() => {
    if (gone) onGone();
  }, [gone, onGone]);

  async function onRefresh() {
    setRefreshing(true);
    await refresh();
    setRefreshing(false);
  }
  function menu(item: Lore) {
    const options = item.canRemove
      ? [
          {
            label: 'Take it out of Lore',
            run: () =>
              void action.run(async () => {
                await api.removeLore(item.id);
                await refresh();
              }),
          },
        ]
      : [{ label: 'Report', run: () => setReporting({ words: 'lore', id: item.id }) }];
    ActionSheetIOS.showActionSheetWithOptions(
      { title: keptBy(item, userId), options: [...options.map((o) => o.label), 'Cancel'], cancelButtonIndex: options.length, destructiveButtonIndex: 0 },
      (index) => options[index]?.run(),
    );
  }

  if (lore.status === 'loading') return <ActivityIndicator color={colors.brand} style={styles.spinner} />;
  if (lore.status === 'error') {
    return (
      <View style={styles.center}>
        <Text style={styles.copy}>{lore.problem}</Text>
        <Button label="Try again" onPress={() => void refresh()} />
      </View>
    );
  }
  if (albumsOnly) return <AlbumsTab albums={lore.albums} bubble={bubble} problem={lore.problem} refreshing={refreshing} onFold={onFold} onRefresh={() => void onRefresh()} />;
  const rows = historyOf(lore.items, lore.seasons, lore.next === null, lore.merges, lore.albums);
  if (rows.length === 0) {
    return (
      <View style={styles.center}>
        <Text style={styles.empty}>Nothing legendary yet</Text>
        <Text style={styles.copy}>Hold down any message or photo in the chat to keep it here for good, or write one down yourself. New members get to read it all.</Text>
      </View>
    );
  }
  const problem = action.problem ?? lore.problem;
  const newest = lore.items[0]?.id;
  return (
    <>
      <FlatList
        {...swipes}
        data={rows}
        keyExtractor={(row) => row.key}
        contentContainerStyle={styles.list}
        onEndReached={() => void lore.loadMore()}
        onEndReachedThreshold={0.6}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.brand} />}
        ListHeaderComponent={
          problem ? (
            <Text accessibilityRole="alert" style={styles.error}>
              {problem}
            </Text>
          ) : undefined
        }
        ListFooterComponent={lore.next ? <ActivityIndicator color={colors.brand} style={styles.spinner} /> : undefined}
        renderItem={({ item }) =>
          item.kind === 'lore' ? (
            <LoreCard bubble={bubble} first={item.key === newest} lore={item.lore} onMenu={() => menu(item.lore)} userId={userId} />
          ) : item.kind === 'album' ? (
            <AlbumTile album={item.album} bubble={bubble} onAdd={() => router.push({ pathname: '/album/[eventId]', params: { eventId: item.album.eventId, add: '1' } })} onPress={() => router.push({ pathname: '/album/[eventId]', params: { eventId: item.album.eventId } })} />
          ) : item.kind === 'merge' ? (
            <PastMergeRow merge={item.merge} onPress={() => router.push({ pathname: '/merged/[mergeId]', params: { mergeId: item.merge.id } })} />
          ) : (
            <SeasonRow bubble={bubble} season={item.season} onPress={() => router.push({ pathname: '/season/[bubbleId]', params: { bubbleId: bubble.id, number: String(item.season.number) } })} />
          )
        }
        ItemSeparatorComponent={() => <View style={styles.gap} />}
      />
      <ReportSheet target={reporting} onClose={() => setReporting(null)} />
    </>
  );
}

const styles = StyleSheet.create({
  list: { padding: 16, paddingBottom: 60, paddingTop: 6 },
  gap: { height: 12 },
  center: { flex: 1, gap: 14, justifyContent: 'center', padding: 28 },
  empty: { color: colors.ink, fontSize: 22, fontWeight: '700', textAlign: 'center' },
  copy: { color: colors.quiet, fontSize: 16, lineHeight: 23, textAlign: 'center' },
  spinner: { marginVertical: 24 },
  error: { color: colors.danger, fontSize: 15, marginBottom: 12 },
});
