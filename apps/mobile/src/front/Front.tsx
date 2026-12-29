// The front page of a bubble: Lately, Lists and Lore.
import { useRef, useState, type ComponentRef } from 'react';
import { Alert, Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { fromDateString } from '@/events/rules';
import { AnyBubble } from '@/looks/AnyBubble';
import { nameFont } from '@/looks/looks';
import { colors } from '@/theme';
import { Icon } from '@/ui/Icon';
import { News, Rec, Tea, Ticket } from './Cards';
import { Glass, GLASS, GlassButton } from './Glass';
import { ListsTab } from './ListsTab';
import { LoreTab } from './LoreTab';
import { Sheet, Tap, type Room } from './parts';
import { Fade, menu, None, t, useGo } from './shared';
import { startAlbum, type Data } from './store';

export type Tab = 'lately' | 'lists' | 'lore';
const ASK: Record<Tab, string> = { lately: 'What’s the tea?', lists: 'Recommend something', lore: 'Write down a legendary line' };

export function Front({ room, data, tab: first, onRefresh }: { room: Room; data: Data; tab: Tab; onRefresh(): Promise<void> }) {
  const inset = useSafeAreaInsets();
  const { go, back, chat, about } = useGo();
  const [tab, setTab] = useState(first);
  const [list, setList] = useState<string | null>(null);
  const [pulling, setPulling] = useState(false);
  const scroll = useRef<ComponentRef<typeof ScrollView>>(null);
  const album = () =>
    Alert.prompt('New album', 'A trip, a party, one good night.', (name) => {
      if (name.trim()) void startAlbum(room.id, name.trim().slice(0, 120)).then((id) => id && go({ s: 'album', x: id }));
    });
  const write = () => go(tab === 'lore' ? { s: 'line' } : { s: 'write', k: tab === 'lists' ? 'rec' : undefined });
  const more = () =>
    menu([
      { label: 'Spill some tea', run: () => go({ s: 'write', k: 'tea' }) },
      { label: 'Recommend something', run: () => go({ s: 'write', k: 'rec' }) },
      { label: 'Make a plan', run: () => go({ s: 'write', k: 'plan' }) },
      { label: 'Start an album', run: album },
      { label: 'Write down a line', run: () => go({ s: 'line' }) },
    ]);
  const show = (next: Tab) => {
    setTab(next);
    setList(null);
    scroll.current?.scrollTo({ y: 0, animated: false });
  };
  const pull = () => {
    setPulling(true);
    void onRefresh().finally(() => setPulling(false));
  };
  const head = (
    <View style={[t.head, { paddingTop: inset.top + 4 }]}>
      <Pressable accessibilityLabel="Back" accessibilityRole="button" hitSlop={12} onPress={back}><Icon name="chevron.left" size={20} color={colors.ink} /></Pressable>
      <Pressable accessibilityHint="Opens the people and settings" accessibilityRole="button" onPress={about} style={s.room}>
        <AnyBubble bubble={room} size={42} />
        <Text numberOfLines={1} style={[{ color: colors.ink, flex: 1 }, nameFont(room.look.nameStyle, 22)]}>{room.name}</Text>
      </Pressable>
      <Pressable accessibilityLabel="Group chat" accessibilityRole="button" hitSlop={8} onPress={chat}><Icon name="bubble.left.and.bubble.right" size={24} color={colors.ink} /></Pressable>
    </View>
  );
  return (
    <Sheet head={head} room={room}>
      <View style={s.tabs}>
        {(['lately', 'lists', 'lore'] as const).map((key) => (
          <Pressable accessibilityRole="tab" accessibilityState={{ selected: tab === key }} hitSlop={8} key={key} onPress={() => show(key)}>
            <Text style={[s.tab, tab === key && { color: colors.ink, opacity: 1 }]}>{key[0]!.toUpperCase() + key.slice(1)}</Text>
          </Pressable>
        ))}
      </View>
      <ScrollView contentContainerStyle={{ paddingBottom: 130 }} ref={scroll} refreshControl={<RefreshControl onRefresh={pull} refreshing={pulling} tintColor={colors.brand} />} showsVerticalScrollIndicator={false}>
        {tab === 'lately' ? <Lately data={data} onInvite={data.members.length === 1 ? about : undefined} room={room} /> : tab === 'lists' ? <ListsTab data={data} list={list} onList={setList} room={room} /> : <LoreTab data={data} onNewAlbum={album} room={room} />}
      </ScrollView>
      {GLASS ? null : <Fade />}
      <View style={s.bar}>
        <Glass press style={{ borderRadius: 28, flex: 1 }}><Pressable accessibilityRole="button" onPress={write} style={{ height: 56, justifyContent: 'center', paddingHorizontal: 22 }}><Text style={{ color: colors.ink, fontSize: 17, fontWeight: '500' }}>{ASK[tab]}</Text></Pressable></Glass>
        <GlassButton icon="plus" label="Post something else" onPress={more} size={56} />
      </View>
    </Sheet>
  );
}

function Lately({ data, room, onInvite }: { data: Data; room: Room; onInvite?(): void }) {
  const today = new Date().setHours(0, 0, 0, 0);
  const plans = data.posts.filter((p) => p.kind === 'plan' && fromDateString(p.date!).getTime() >= today).sort((a, b) => `${a.date}${a.time}`.localeCompare(`${b.date}${b.time}`));
  const rest = data.posts.filter((p) => p.kind !== 'plan').sort((a, b) => b.at - a.at);
  if (plans.length + rest.length === 0) {
    return onInvite ? <None action="Invite people" onAction={onInvite} text="It’s better with your people in it. Bring them in, then tell them something." title="Just you so far" /> : <None text="Say what’s going on with you, recommend something, or make a plan." title="Nothing yet" />;
  }
  return (
    <View style={{ gap: 14, paddingHorizontal: 14, paddingTop: 4 }}>
      {plans.map((p) => <Ticket key={p.id} post={p} room={room} />)}
      {rest.map((p) => (p.kind === 'tea' ? <Tea key={p.id} post={p} room={room} /> : p.kind === 'rec' ? <Rec data={data} key={p.id} post={p} room={room} /> : <News key={p.id} post={p} />))}
      {onInvite ? <View style={{ alignItems: 'center', paddingTop: 10 }}><Tap label="Invite people" onPress={onInvite} /></View> : null}
    </View>
  );
}

const s = StyleSheet.create({
  room: { alignItems: 'center', flex: 1, flexDirection: 'row', gap: 12 },
  tabs: { flexDirection: 'row', gap: 22, paddingBottom: 12, paddingHorizontal: 20, paddingTop: 14 },
  tab: { color: colors.quiet, fontSize: 24, fontWeight: '700', letterSpacing: -0.6, opacity: 0.65 },
  bar: { alignItems: 'center', bottom: 32, flexDirection: 'row', gap: 10, left: 16, position: 'absolute', right: 16 },
});
