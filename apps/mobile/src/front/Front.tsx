// The front page of a bubble: Lately, Lists and Lore.
import { useEffect, useRef, useState, type ComponentRef } from 'react';
import { Alert, Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { fromDateString } from '@/events/rules';
import { AnyBubble } from '@/looks/AnyBubble';
import { nameFont } from '@/looks/looks';
import { colors } from '@/theme';
import { Icon } from '@/ui/Icon';
import { onlyThing, Rec, Tea, Ticket } from './Cards';
import { Glass, GLASS, GlassButton } from './Glass';
import { ListsTab } from './ListsTab';
import { LoreTab } from './LoreTab';
import { Sheet, Tap, type Room } from './parts';
import { Fade, menu, None, t, useGo } from './shared';
import { moveThing, putAway, startAlbum, useAdded, type Data } from './store';

export type Tab = 'lately' | 'lists' | 'lore';
const ASK: Record<Tab, string> = { lately: 'What’s new?', lists: 'Rate something', lore: 'Start an album' };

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
  const write = () => (tab === 'lore' ? album() : go({ s: 'write', k: tab === 'lists' ? 'rate' : undefined }));
  const more = () =>
    menu([
      { label: 'Make a plan', run: () => go({ s: 'write', k: 'plan' }) },
      { label: 'Start an album', run: album },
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
        {tab === 'lately' ? <Lately data={data} onInvite={data.members.length === 1 ? about : undefined} room={room} /> : tab === 'lists' ? <ListsTab data={data} list={list} onList={setList} room={room} /> : <LoreTab data={data} onNewAlbum={album} />}
      </ScrollView>
      {GLASS ? null : <Fade />}
      <Added room={room.id} />
      <View style={s.bar}>
        <Glass press style={{ borderRadius: 28, flex: 1 }}><Pressable accessibilityRole="button" onPress={write} style={{ height: 56, justifyContent: 'center', paddingHorizontal: 22 }}><Text style={{ color: colors.ink, fontSize: 17, fontWeight: '500' }}>{ASK[tab]}</Text></Pressable></Glass>
        <GlassButton icon="plus" label="Make a plan or an album" onPress={more} size={56} />
      </View>
    </Sheet>
  );
}

/** Says which list something just went on, with a way back. */
function Added({ room }: { room: string }) {
  const added = useAdded(room);
  useEffect(() => {
    if (!added) return;
    const timer = setTimeout(putAway, 6000);
    return () => clearTimeout(timer);
  }, [added]);
  if (!added) return null;
  return (
    <View accessibilityLiveRegion="polite" style={s.toast}>
      <Text numberOfLines={1} style={s.toastText}>Added to {added.list}</Text>
      <Pressable accessibilityHint="Keeps the post, and takes it off the list" accessibilityRole="button" hitSlop={8} onPress={() => { void moveThing(room, added.id, ''); putAway(); }} style={s.undo}><Text style={s.toastText}>Undo</Text></Pressable>
    </View>
  );
}

function Lately({ data, room, onInvite }: { data: Data; room: Room; onInvite?(): void }) {
  const today = new Date().setHours(0, 0, 0, 0);
  const plans = data.posts.filter((p) => p.kind === 'plan' && fromDateString(p.date!).getTime() >= today).sort((a, b) => `${a.date}${a.time}`.localeCompare(`${b.date}${b.time}`));
  const rest = data.posts.filter((p) => p.kind !== 'plan').sort((a, b) => b.at - a.at);
  if (plans.length + rest.length === 0) {
    return onInvite ? <None action="Invite people" onAction={onInvite} text="It’s better with your people in it. Bring them in, then tell them something." title="Just you so far" /> : <None text="Say what’s going on with you, ask for something, or make a plan." title="Nothing yet" />;
  }
  return (
    <View style={{ gap: 14, paddingHorizontal: 14, paddingTop: 4 }}>
      {plans.map((p) => <Ticket key={p.id} post={p} room={room} />)}
      {rest.map((p) => (onlyThing(p, data) ? <Rec data={data} key={p.id} post={p} room={room} /> : <Tea data={data} key={p.id} post={p} room={room} />))}
      {onInvite ? <View style={{ alignItems: 'center', paddingTop: 10 }}><Tap label="Invite people" onPress={onInvite} /></View> : null}
    </View>
  );
}

const s = StyleSheet.create({
  room: { alignItems: 'center', flex: 1, flexDirection: 'row', gap: 12 },
  tabs: { flexDirection: 'row', gap: 22, paddingBottom: 12, paddingHorizontal: 20, paddingTop: 14 },
  tab: { color: colors.quiet, fontSize: 24, fontWeight: '700', letterSpacing: -0.6, opacity: 0.65 },
  toast: { alignItems: 'center', alignSelf: 'center', backgroundColor: colors.brand, borderRadius: 24, bottom: 100, flexDirection: 'row', gap: 14, height: 48, maxWidth: '86%', paddingLeft: 19, paddingRight: 7, position: 'absolute' },
  toastText: { color: colors.onBrand, flexShrink: 1, fontSize: 15, fontWeight: '600' },
  undo: { backgroundColor: 'rgba(127,127,140,0.3)', borderRadius: 17, height: 34, justifyContent: 'center', paddingHorizontal: 13 },
  bar: { alignItems: 'center', bottom: 32, flexDirection: 'row', gap: 10, left: 16, position: 'absolute', right: 16 },
});
