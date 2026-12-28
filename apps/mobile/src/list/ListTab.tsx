import type { Bubble, ListCategory, ListItem, ReportTarget } from '@bubble/shared';
import { LinearGradient } from 'expo-linear-gradient';
import { Image } from 'expo-image';
import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { ActionSheetIOS, ActivityIndicator, FlatList, Pressable, RefreshControl, StyleSheet, Text, View } from 'react-native';

import { Chips } from '@/feed/Chips';
import { useSwipes } from '@/bubbles/useFold';
import { api } from '@/lib/supabase';
import { Cover, Grain } from '@/looks/Cover';
import { nameFont } from '@/looks/looks';
import { useSignedUrls } from '@/media/useSignedUrls';
import { ReportSheet } from '@/safety/ReportSheet';
import { colors } from '@/theme';
import { Button } from '@/ui/Button';
import { useAction } from '@/ui/useAction';
import { ItemSheet } from './ItemSheet';
import { categoryLabel, filled, photoOf, standing, starsLine, takersOf } from './rules';
import { useList } from './useList';

// Errors that mean this bubble is no longer available to the person.
const GONE = new Set(['forbidden', 'not_found', 'not_member']);

/** The List: what this group thinks is best, one ranking at a time. */
export function ListTab({ bubble, userId, onFold, onGone }: { bubble: Bubble; userId: string; onFold?(away: boolean): void; onGone(): void }) {
  const router = useRouter();
  const swipes = useSwipes(onFold);
  const list = useList(bubble.id);
  const action = useAction();
  const [chosen, setChosen] = useState<ListCategory | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [reporting, setReporting] = useState<ReportTarget | null>(null);
  const [openId, setOpenId] = useState<string | null>(null);
  const { refresh } = list;

  useFocusEffect(
    useCallback(() => {
      void refresh();
    }, [refresh]),
  );

  const gone = list.code !== null && GONE.has(list.code);
  useEffect(() => {
    if (gone) onGone();
  }, [gone, onGone]);

  async function onRefresh() {
    setRefreshing(true);
    try {
      await refresh();
    } finally {
      setRefreshing(false);
    }
  }

  const shown = filled(list.items);
  const category = chosen && shown.includes(chosen) ? chosen : shown[0];
  const items = list.items.filter((item) => item.category === category);
  const top = items[0]?.rank === 1 ? items[0] : null;
  const rest = top ? items.slice(1) : items;
  const { urls } = useSignedUrls(items.flatMap((item) => photoOf(item)?.path ?? []));
  const pictureOf = (item: ListItem) => {
    const file = photoOf(item);
    return file && urls[file.path] ? { uri: urls[file.path], cacheKey: file.path } : null;
  };
  // Portrait for books and films, square for everything else.
  const tall = category === 'books' || category === 'watch';

  const add = () => router.push({ pathname: '/add-to-list/[bubbleId]', params: { bubbleId: bubble.id, ...(category ? { category } : {}) } });
  const compare = (item?: ListItem) =>
    category && router.push({ pathname: '/compare/[bubbleId]', params: { bubbleId: bubble.id, category, ...(item ? { itemId: item.id } : {}) } });

  /** What people said about it, or the things you can do with it when nobody has said anything. */
  function open(item: ListItem) {
    if (item.takes.length > 0) setOpenId(item.id);
    else if (item.rank === null && items.length > 1) compare(item);
    else menu(item);
  }

  function menu(item: ListItem) {
    const options = [
      ...(items.length > 1 ? [{ label: 'Compare it', run: () => compare(item) }] : []),
      ...(item.postId ? [{ label: 'Open it in The Tea', run: () => router.push({ pathname: '/post/[postId]', params: { postId: item.postId! } }) }] : []),
      ...(item.addedBy.userId === userId || bubble.role === 'admin'
        ? [
            {
              label: 'Take it off the List',
              run: () =>
                void action.run(async () => {
                  await api.removeListItem(item.id);
                  await refresh();
                }),
            },
          ]
        : []),
      ...(item.addedBy.userId !== userId && bubble.role !== 'admin' ? [{ label: 'Report', run: () => setReporting({ words: 'list', id: item.id }) }] : []),
    ];
    ActionSheetIOS.showActionSheetWithOptions(
      { title: item.title, options: [...options.map((o) => o.label), 'Cancel'], cancelButtonIndex: options.length, destructiveButtonIndex: options.length - 1 },
      (index) => options[index]?.run(),
    );
  }

  if (list.status === 'loading') return <ActivityIndicator color={colors.brand} style={styles.spinner} />;
  if (list.status === 'error') {
    return (
      <View style={styles.center}>
        <Text style={styles.copy}>{list.problem}</Text>
        <Button label="Try again" onPress={() => void refresh()} />
      </View>
    );
  }
  if (!category) {
    return (
      <View style={styles.center}>
        <Text style={styles.empty}>Start the List</Text>
        <Text style={styles.copy}>Rank the best food, films, songs and places you’ve shared. Add a few, then pick a favorite, two at a time.</Text>
        <Button label="Add the first thing" onPress={add} />
      </View>
    );
  }

  const problem = action.problem ?? list.problem;
  return (
    <View style={styles.fill}>
      <FlatList
        {...swipes}
        data={rest}
        keyExtractor={(item) => item.id}
        contentContainerStyle={styles.list}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.brand} />}
        ListHeaderComponent={
          <View style={styles.header}>
            {shown.length > 1 ? (
              <Chips<ListCategory> label="Ranking" options={shown.map((key) => ({ key, label: categoryLabel(key) }))} value={category} onChange={setChosen} />
            ) : null}
            {problem ? (
              <Text accessibilityRole="alert" style={styles.error}>
                {problem}
              </Text>
            ) : null}
            {top ? (
              <Pressable accessibilityRole="button" accessibilityLabel={spoken(top)} onLongPress={() => menu(top)} onPress={() => open(top)} style={({ pressed }) => [styles.top, pressed && styles.pressed]}>
                {pictureOf(top) ? <Image accessibilityIgnoresInvertColors cachePolicy="disk" contentFit="cover" source={pictureOf(top)} style={StyleSheet.absoluteFill} transition={160} /> : <Cover bubble={bubble} />}
                <LinearGradient colors={['rgba(14,11,17,0.12)', 'rgba(14,11,17,0.82)']} style={StyleSheet.absoluteFill} />
                <Grain />
                <Text numberOfLines={2} style={[styles.topTitle, nameFont(bubble.look.nameStyle, 28)]}>
                  1. {top.title}
                </Text>
                <Text numberOfLines={1} style={styles.topMeta}>
                  {lineFor(top, userId)}
                </Text>
              </Pressable>
            ) : null}
          </View>
        }
        renderItem={({ item }) => (
          <Pressable accessibilityRole="button" accessibilityLabel={spoken(item)} onPress={() => open(item)} onLongPress={() => menu(item)} style={({ pressed }) => [styles.row, pressed && styles.pressed]}>
            <Text style={[styles.rank, item.rank === null && styles.unranked]}>{item.rank ?? 'New'}</Text>
            {photoOf(item) ? (
              <View style={[styles.photo, tall && styles.tall]}>
                <Image accessibilityIgnoresInvertColors cachePolicy="disk" contentFit="cover" source={pictureOf(item)} style={StyleSheet.absoluteFill} transition={160} />
              </View>
            ) : null}
            <View style={styles.words}>
              <Text numberOfLines={2} style={styles.title}>
                {item.title}
              </Text>
              <Text numberOfLines={1} style={styles.meta}>
                {lineFor(item, userId)}
              </Text>
            </View>
          </Pressable>
        )}
        ItemSeparatorComponent={() => <View style={styles.rule} />}
      />
      <View style={styles.actions}>
        <View style={styles.fill}>
          <Button label="Add" variant={items.length > 1 ? 'soft' : 'primary'} onPress={add} />
        </View>
        {items.length > 1 ? (
          <View style={styles.wide}>
            <Button label="Pick a favorite" onPress={() => compare()} />
          </View>
        ) : null}
      </View>
      <ItemSheet
        bubble={bubble}
        item={items.find((item) => item.id === openId) ?? null}
        onClose={() => setOpenId(null)}
        onCompare={items.length > 1 ? compare : undefined}
        onMore={menu}
        userId={userId}
      />
      <ReportSheet target={reporting} onClose={() => setReporting(null)} />
    </View>
  );
}

/** "★ 4.5 from 2 people · You and Dev", or how it is doing when nobody has made a card about it. */
const lineFor = (item: ListItem, userId: string) =>
  item.takes.length > 0 ? [starsLine(item), takersOf(item, userId)].filter(Boolean).join(' · ') : `${standing(item)} · from ${item.addedBy.userId === userId ? 'you' : item.addedBy.displayName}`;

const spoken = (item: ListItem) => `${item.rank === null ? 'New' : `Number ${item.rank}`}, ${item.title}, ${starsLine(item) ?? standing(item)}`;

const styles = StyleSheet.create({
  list: { padding: 16, paddingBottom: 16 },
  header: { gap: 14, marginBottom: 6 },
  spinner: { marginVertical: 40 },
  center: { flex: 1, gap: 12, justifyContent: 'center', padding: 28 },
  empty: { color: colors.ink, fontSize: 22, fontWeight: '700', textAlign: 'center' },
  copy: { color: colors.quiet, fontSize: 16, lineHeight: 23, marginBottom: 8, textAlign: 'center' },
  top: { backgroundColor: colors.night, borderRadius: 24, gap: 3, justifyContent: 'flex-end', minHeight: 168, overflow: 'hidden', padding: 18 },
  topTitle: { color: colors.onNight },
  topMeta: { color: 'rgba(255,255,255,0.88)', fontSize: 15 },
  row: { alignItems: 'center', flexDirection: 'row', gap: 12, minHeight: 64, paddingVertical: 10 },
  rank: { color: colors.ink, fontSize: 22, fontVariant: ['tabular-nums'], fontWeight: '700', textAlign: 'center', width: 40 },
  unranked: { color: colors.quiet, fontSize: 14 },
  photo: { backgroundColor: colors.wash, borderRadius: 12, height: 60, overflow: 'hidden', width: 60 },
  tall: { borderRadius: 8, height: 78, width: 54 },
  words: { flex: 1, gap: 2 },
  title: { color: colors.ink, fontSize: 17, fontWeight: '600' },
  meta: { color: colors.quiet, fontSize: 14 },
  rule: { backgroundColor: colors.edge, height: StyleSheet.hairlineWidth, marginLeft: 52 },
  fill: { flex: 1 },
  wide: { flex: 2 },
  actions: { flexDirection: 'row', gap: 8, paddingHorizontal: 16, paddingVertical: 8 },
  error: { color: colors.danger, fontSize: 15 },
  pressed: { opacity: 0.6 },
});
