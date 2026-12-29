// TRIAL: the front page of a bubble: Lately, Lists and Lore.
import { useRef, useState, type ComponentRef } from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { fromDateString } from '@/events/rules';
import { CARD_LOOKS, setCardLook, type CardLook } from '@/looks/cardLook';
import { nameFont } from '@/looks/looks';
import { colors } from '@/theme';
import { Icon } from '@/ui/Icon';
import { News, Rec, Tea, Ticket } from './Cards';
import { Glass, GLASS, GlassButton } from './Glass';
import { ListsTab } from './ListsTab';
import { LoreTab } from './LoreTab';
import { Ball, Page, type Room } from './parts';
import { Fade, menu, None, t, useGo } from './shared';
import { bringBack, openAlbum, startEmpty, useData, type Data } from './store';

type Tab = 'lately' | 'lists' | 'lore';
const ASK: Record<Tab, string> = { lately: 'What’s the tea?', lists: 'Recommend something', lore: 'Write down a legendary line' };

export function Front({ room, tab: first, y, own }: { room: Room; tab: Tab; y: number; own: boolean }) {
  const inset = useSafeAreaInsets();
  const { go, back, chat } = useGo();
  const data = useData(room.id);
  const [tab, setTab] = useState(first);
  const [list, setList] = useState<string | null>(null);
  const scroll = useRef<ComponentRef<typeof ScrollView>>(null);
  const album = () => Alert.prompt('New album', 'A trip, a party, one good night.', (name) => name.trim() && go({ s: 'album', x: openAlbum(room.id, name.trim()) }));
  const write = () => go(tab === 'lore' ? { s: 'line' } : { s: 'write', k: tab === 'lists' ? 'rec' : undefined });
  const more = () =>
    menu([
      { label: 'Spill some tea', run: () => go({ s: 'write', k: 'tea' }) },
      { label: 'Recommend something', run: () => go({ s: 'write', k: 'rec' }) },
      { label: 'Make a plan', run: () => go({ s: 'write', k: 'plan' }) },
      { label: 'Start an album', run: album },
      { label: 'Write down a line', run: () => go({ s: 'line' }) },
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
        {own ? <Pressable accessibilityLabel="Group chat" accessibilityRole="button" hitSlop={8} onPress={chat}><Icon name="bubble.left.and.bubble.right" size={24} color={colors.ink} /></Pressable> : null}
      </View>
      <View style={s.tabs}>
        {(['lately', 'lists', 'lore'] as const).map((key) => (
          <Pressable accessibilityRole="tab" accessibilityState={{ selected: tab === key }} hitSlop={8} key={key} onPress={() => { setTab(key); scroll.current?.scrollTo({ y: 0, animated: false }); }}>
            <Text style={[s.tab, tab === key && { color: colors.ink, opacity: 1 }]}>{key[0]!.toUpperCase() + key.slice(1)}</Text>
          </Pressable>
        ))}
      </View>
      <ScrollView contentContainerStyle={{ paddingBottom: 130 }} onContentSizeChange={() => y > 0 && scroll.current?.scrollTo({ y, animated: false })} ref={scroll} showsVerticalScrollIndicator={false}>
        {tab === 'lately' ? <Lately data={data} room={room} /> : tab === 'lists' ? <ListsTab data={data} list={list} onList={setList} room={room} /> : <LoreTab data={data} onNewAlbum={album} room={room} />}
      </ScrollView>
      {GLASS ? null : <Fade />}
      <View style={s.bar}>
        <Glass press style={{ borderRadius: 28, flex: 1 }}><Pressable accessibilityRole="button" onPress={write} style={{ height: 56, justifyContent: 'center', paddingHorizontal: 22 }}><Text style={{ color: colors.ink, fontSize: 17, fontWeight: '500' }}>{ASK[tab]}</Text></Pressable></Glass>
        <GlassButton icon="plus" label="Post something else" onPress={more} size={56} />
      </View>
    </Page>
  );
}

function Lately({ data, room }: { data: Data; room: Room }) {
  const today = new Date().setHours(0, 0, 0, 0);
  const plans = data.posts.filter((p) => p.kind === 'plan' && fromDateString(p.date!).getTime() >= today).sort((a, b) => `${a.date}${a.time}`.localeCompare(`${b.date}${b.time}`));
  const rest = data.posts.filter((p) => p.kind !== 'plan').sort((a, b) => b.at - a.at);
  if (plans.length + rest.length === 0) return <None title="Nothing yet" text="Say what’s going on with you, recommend something, or make a plan." />;
  return (
    <View style={{ gap: 14, paddingHorizontal: 14, paddingTop: 4 }}>
      {plans.map((p) => <Ticket key={p.id} post={p} room={room} />)}
      {rest.map((p) => (p.kind === 'tea' ? <Tea key={p.id} post={p} room={room} /> : p.kind === 'rec' ? <Rec data={data} key={p.id} post={p} room={room} /> : <News data={data} key={p.id} post={p} />))}
    </View>
  );
}

const s = StyleSheet.create({
  room: { alignItems: 'center', flex: 1, flexDirection: 'row', gap: 12 },
  tabs: { flexDirection: 'row', gap: 22, paddingBottom: 12, paddingHorizontal: 20, paddingTop: 14 },
  tab: { color: colors.quiet, fontSize: 24, fontWeight: '700', letterSpacing: -0.6, opacity: 0.65 },
  bar: { alignItems: 'center', bottom: 32, flexDirection: 'row', gap: 10, left: 16, position: 'absolute', right: 16 },
});
