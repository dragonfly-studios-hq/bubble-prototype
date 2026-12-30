// TRIAL: the front page of a bubble: Lately, Lists and Lore.
import { useRef, useState, type ComponentRef, type ReactNode } from 'react';
import { Alert, Animated, Pressable, ScrollView, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { fromDateString } from '@/events/rules';
import { CARD_LOOKS, setCardLook, type CardLook } from '@/looks/cardLook';
import { nameFont } from '@/looks/looks';
import { colors } from '@/theme';
import { Icon } from '@/ui/Icon';
import { News, Poll, Rec, Tea, Ticket } from './Cards';
import { Glass, GLASS, GlassButton } from './Glass';
import { FizzCards, useFizzCards } from './FizzCards';
import { ListsTab } from './ListsTab';
import { LoreTab } from './LoreTab';
import { Ball, Page, type Room } from './parts';
import { PinButton } from './PinButton';
import { Fade, menu, None, t, useGo } from './shared';
import { GameCards } from '@/games/GameCards';
import { useGames } from '@/games/useGames';
import { addPhotos, bringBack, choosePhotos, openAlbum, startEmpty, useData, type Data } from './store';

type Tab = 'lately' | 'lists' | 'lore';
const TABS: readonly Tab[] = ['lately', 'lists', 'lore'];
const ASK: Record<Tab, string> = { lately: 'What’s the tea?', lists: 'Recommend something', lore: 'Write down a legendary line' };

export function Front({ room, tab: first, y, own }: { room: Room; tab: Tab; y: number; own: boolean }) {
  const inset = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const { go, back } = useGo();
  const data = useData(room.id);
  const fizz = useFizzCards(room.id, own);
  const games = useGames(room.id, own);
  const cards = own && (fizz.cards.length > 0 || games.some((g) => g.state !== 'complete')) ? (
    <>
      <GameCards games={games} />
      <FizzCards bubbleId={room.id} cards={fizz.cards} setReactions={fizz.setReactions} />
    </>
  ) : null;
  const [tab, setTab] = useState(first);
  const [list, setList] = useState<string | null>(null);
  const pager = useRef<ComponentRef<typeof Animated.ScrollView>>(null);
  const scrolls = useRef<Partial<Record<Tab, ComponentRef<typeof ScrollView> | null>>>({});
  const [slide] = useState(() => new Animated.Value(TABS.indexOf(first) * width));
  const pick = (i: number) => {
    setTab(TABS[i]!);
    pager.current?.scrollTo({ x: i * width, animated: true });
  };
  const album = () => Alert.prompt('New album', 'A trip, a party, one good night.', (name) => name.trim() && go({ s: 'album', x: openAlbum(room.id, name.trim()) }));
  // Pick the photos first, then where they go: an album you have, or a new one.
  const addPics = async () => {
    const picked = await choosePhotos(20);
    if (picked.length === 0) return;
    const put = (id: string) => {
      addPhotos(room.id, id, picked);
      go({ s: 'album', x: id });
    };
    menu([
      ...data.albums.slice(0, 8).map((a) => ({ label: a.title, run: () => put(a.id) })),
      { label: 'A new album', run: () => Alert.prompt('New album', 'A trip, a party, one good night.', (name) => name.trim() && put(openAlbum(room.id, name.trim()))) },
    ], 'Add to which album?');
  };
  const write = () => go(tab === 'lore' ? { s: 'line' } : tab === 'lists' ? { s: 'write', k: 'rec' } : { s: 'tea' });
  const more = () =>
    menu([
      { label: 'Spill some tea', run: () => go({ s: 'tea' }) },
      { label: 'Make a plan', run: () => go({ s: 'plan' }) },
      { label: 'Create a poll', run: () => go({ s: 'poll' }) },
      { label: 'Add photos', run: () => void addPics() },
    ]);
  const settings = () =>
    menu(
      [
        { label: 'Try other cards', run: () => menu((Object.keys(CARD_LOOKS) as CardLook[]).map((key) => ({ label: CARD_LOOKS[key], run: () => setCardLook(key) })), 'What cards are made of') },
        { label: 'Clear everything and start empty', danger: true, run: () => Alert.alert('Start empty?', 'This clears the trial posts in this bubble, yours too.', [{ text: 'Cancel', style: 'cancel' }, { text: 'Clear', style: 'destructive', onPress: () => startEmpty(room.id) }]) },
        { label: 'Bring the examples back', run: () => Alert.alert('Bring the examples back?', 'This replaces what is in this bubble now.', [{ text: 'Cancel', style: 'cancel' }, { text: 'Replace', onPress: () => bringBack(room.id) }]) },
      ],
      'Only in this trial',
    );
  return (
    <Page theme={room.theme}>
      <View style={[t.head, { paddingTop: inset.top + 4 }]}>
        <Pressable accessibilityLabel="Back" accessibilityRole="button" hitSlop={12} onPress={back}><Icon name="chevron.left" size={20} color={colors.ink} /></Pressable>
        <Pressable accessibilityRole="button" onPress={settings} style={s.room}>
          <Ball of={room} size={42} />
          <Text numberOfLines={1} style={[{ color: colors.ink, flex: 1 }, nameFont(room.look.nameStyle, 22)]}>{room.name}</Text>
        </Pressable>
        {own ? <PinButton bubbleId={room.id} /> : null}
      </View>
      <View style={s.tabs}>
        {TABS.map((key, i) => (
          <Pressable accessibilityRole="tab" accessibilityState={{ selected: tab === key }} hitSlop={8} key={key} onPress={() => pick(i)} style={s.tabHit}>
            <Text style={[s.tab, tab === key && s.tabOn]}>{key[0]!.toUpperCase() + key.slice(1)}</Text>
          </Pressable>
        ))}
        <Animated.View pointerEvents="none" style={[s.line, { marginLeft: (width - 40) / (TABS.length * 2) - 14, transform: [{ translateX: Animated.multiply(slide, (width - 40) / (TABS.length * width)) }] }]} />
      </View>
      <Animated.ScrollView
        horizontal
        onMomentumScrollEnd={(e) => setTab(TABS[Math.round(e.nativeEvent.contentOffset.x / width)] ?? tab)}
        onScroll={Animated.event([{ nativeEvent: { contentOffset: { x: slide } } }], { useNativeDriver: true })}
        contentOffset={{ x: TABS.indexOf(first) * width, y: 0 }}
        pagingEnabled
        ref={pager}
        scrollEventThrottle={16}
        showsHorizontalScrollIndicator={false}
        style={{ flex: 1 }}>
        {TABS.map((key) => (
          <ScrollView
            contentContainerStyle={{ paddingBottom: 130 }}
            key={key}
            onContentSizeChange={() => key === first && y > 0 && scrolls.current[key]?.scrollTo({ y, animated: false })}
            ref={(node) => { scrolls.current[key] = node; }}
            showsVerticalScrollIndicator={false}
            style={{ width }}>
            {key === 'lately' ? <Lately cards={cards} data={data} room={room} /> : key === 'lists' ? <ListsTab data={data} list={list} onList={setList} room={room} /> : <LoreTab data={data} onNewAlbum={album} room={room} />}
          </ScrollView>
        ))}
      </Animated.ScrollView>
      {GLASS ? null : <Fade />}
      <View style={s.bar}>
        <Glass press style={{ borderRadius: 28, flex: 1 }}><Pressable accessibilityRole="button" onPress={write} style={{ height: 56, justifyContent: 'center', paddingHorizontal: 22 }}><Text style={{ color: colors.ink, fontSize: 17, fontWeight: '500' }}>{ASK[tab]}</Text></Pressable></Glass>
        <GlassButton icon="plus" label="Post something else" onPress={more} size={56} />
      </View>
    </Page>
  );
}

function Lately({ data, room, cards }: { data: Data; room: Room; cards: ReactNode }) {
  const today = new Date().setHours(0, 0, 0, 0);
  const plans = data.posts.filter((p) => p.kind === 'plan' && fromDateString(p.date!).getTime() >= today).sort((a, b) => `${a.date}${a.time}`.localeCompare(`${b.date}${b.time}`));
  const rest = data.posts.filter((p) => p.kind !== 'plan').sort((a, b) => b.at - a.at);
  if (plans.length + rest.length === 0) return cards ? <View style={{ paddingTop: 4 }}>{cards}</View> : <None title="Nothing yet" text="Say what’s going on with you, recommend something, or make a plan." />;
  return (
    <View style={{ paddingTop: 4 }}>
      {cards}
      <View style={{ gap: 14, paddingHorizontal: 14 }}>
      {plans.map((p) => <Ticket key={p.id} post={p} room={room} />)}
      {rest.map((p) => (p.kind === 'tea' ? <Tea key={p.id} post={p} room={room} /> : p.kind === 'poll' ? <Poll key={p.id} post={p} room={room} /> : p.kind === 'rec' ? <Rec data={data} key={p.id} post={p} room={room} /> : <News data={data} key={p.id} post={p} />))}
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  room: { alignItems: 'center', flex: 1, flexDirection: 'row', gap: 12 },
  tabs: { flexDirection: 'row', marginHorizontal: 20, paddingBottom: 10, paddingTop: 12 },
  tabHit: { alignItems: 'center', flex: 1 },
  tab: { color: colors.quiet, fontSize: 17, fontWeight: '600', opacity: 0.7 },
  tabOn: { color: colors.ink, fontWeight: '700', opacity: 1 },
  line: { backgroundColor: colors.brand, borderRadius: 2, bottom: 4, height: 3, left: 0, position: 'absolute', width: 28 },
  bar: { alignItems: 'center', bottom: 32, flexDirection: 'row', gap: 10, left: 16, position: 'absolute', right: 16 },
});
