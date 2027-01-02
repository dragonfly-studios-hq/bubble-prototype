// The front page of a bubble: Lately, Lists and Lore.
import { useEffect, useRef, useState, type ComponentRef } from 'react';
import { Pressable, RefreshControl, ScrollView, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { fromDateString } from '@/events/rules';
import { GameCards } from '@/games/GameCards';
import { useGames } from '@/games/useGames';
import { AnyBubble } from '@/looks/AnyBubble';
import { nameFont } from '@/looks/looks';
import { colors } from '@/theme';
import { Icon } from '@/ui/Icon';
import { Ticket } from './Cards';
import { Celebrate } from './Celebrate';
import { FizzCards, useFizzCards } from './FizzCards';
import { Glass, GLASS } from './Glass';
import { isLine, Line, postFlavor } from './Line';
import { ListsTab } from './ListsTab';
import { LoreTab } from './LoreTab';
import { DropMenu } from './Menu';
import { Sheet, Tap, Who, type Room } from './parts';
import { PollCard } from './Poll';
import { Fade, None, t, useGo } from './shared';
import { comingUp, ME, moveThing, putAway, useAdded, type Data } from './store';
import { ThrowbackCard } from './ThrowbackCard';
import { throwbackFor } from './throwback';

const TABS = ['lately', 'lists', 'lore'] as const;
export type Tab = (typeof TABS)[number];
export const asTab = (key?: string): Tab => TABS.find((tab) => tab === key) ?? 'lately';
const ASK: Record<Tab, string> = { lately: 'What’s new?', lists: 'Rate something', lore: 'Start an album' };

export function Front({ room, data, tab: first, onRefresh }: { room: Room; data: Data; tab: Tab; onRefresh(): Promise<void> }) {
  const inset = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const { go, back, about, plans } = useGo();
  const [tab, setTab] = useState(first);
  const [list, setList] = useState<string | null>(null);
  const [pulling, setPulling] = useState(false);
  const pager = useRef<ComponentRef<typeof ScrollView>>(null);
  const pages = useRef<Partial<Record<Tab, ComponentRef<typeof ScrollView> | null>>>({});
  // Where a tapped tab is sliding to, so the names it passes on the way don't light up.
  const aim = useRef<Tab | null>(null);
  const album = () => go({ s: 'write', k: 'album' });
  const write = () => (tab === 'lore' ? album() : go({ s: 'write', k: 'rate' }));
  const coming = comingUp(data.posts);
  const unanswered = coming.some((p) => !p.going.includes(ME) && !p.unsure.includes(ME));
  const show = (next: Tab) => {
    if (next === tab) {
      setList(null);
      pages.current[next]?.scrollTo({ y: 0, animated: true });
      return;
    }
    aim.current = next;
    setTab(next);
    pager.current?.scrollTo({ x: TABS.indexOf(next) * width, animated: true });
  };
  const slid = (x: number) => {
    const at = TABS[Math.round(x / width)];
    if (at && !aim.current && at !== tab) setTab(at);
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
      <Pressable accessibilityLabel={`Upcoming plans${coming.length > 0 ? `, ${coming.length}` : ''}${unanswered ? ', one is waiting for your answer' : ''}`} accessibilityRole="button" hitSlop={10} onPress={plans} style={({ pressed }) => [s.plans, pressed && { opacity: 0.6 }]}>
        <NextUp date={coming[0]?.date} />
        {unanswered ? <View style={s.dot} /> : null}
      </Pressable>
    </View>
  );
  return (
    <Sheet head={head} room={room}>
      <View style={s.tabs}>
        {TABS.map((key) => (
          <Pressable accessibilityRole="tab" accessibilityState={{ selected: tab === key }} hitSlop={8} key={key} onPress={() => show(key)}>
            <Text style={[s.tab, tab === key && { color: colors.ink, opacity: 1 }]}>{key[0]!.toUpperCase() + key.slice(1)}</Text>
          </Pressable>
        ))}
      </View>
      <ScrollView
        contentOffset={{ x: TABS.indexOf(first) * width, y: 0 }}
        directionalLockEnabled
        horizontal
        onMomentumScrollEnd={() => { aim.current = null; }}
        onScroll={(e) => slid(e.nativeEvent.contentOffset.x)}
        onScrollBeginDrag={() => { aim.current = null; }}
        pagingEnabled
        ref={pager}
        scrollEventThrottle={16}
        showsHorizontalScrollIndicator={false}
        style={{ flex: 1 }}
        testID="tabs">
        {TABS.map((key) => (
          <View accessibilityElementsHidden={tab !== key} importantForAccessibility={tab === key ? 'auto' : 'no-hide-descendants'} key={key} style={{ width }}>
            <ScrollView contentContainerStyle={{ paddingBottom: 130 }} ref={(node) => { pages.current[key] = node; }} refreshControl={<RefreshControl onRefresh={pull} refreshing={pulling && tab === key} tintColor={colors.brand} />} showsVerticalScrollIndicator={false}>
              {key === 'lately' ? <Lately data={data} onInvite={data.members.length === 1 ? about : undefined} room={room} /> : key === 'lists' ? <ListsTab data={data} list={list} onList={setList} room={room} /> : <LoreTab data={data} onNewAlbum={album} />}
            </ScrollView>
          </View>
        ))}
      </ScrollView>
      {GLASS ? null : <Fade />}
      <Added room={room.id} />
      {tab === 'lately' ? null : (
        <View style={s.bar}>
          <Glass press style={{ borderRadius: 28, flex: 1 }}><Pressable accessibilityRole="button" onPress={write} style={{ height: 56, justifyContent: 'center', paddingHorizontal: 22 }}><Text style={{ color: colors.ink, fontSize: 17, fontWeight: '500' }}>{ASK[tab]}</Text></Pressable></Glass>
        </View>
      )}
    </Sheet>
  );
}

/** Where a post starts: one row at the top, and a + that opens the other things to make. */
function Compose({ room }: { room: Room }) {
  const { go } = useGo();
  return (
    <View style={s.compose}>
      <Who id={ME} size={40} />
      <Pressable accessibilityHint="Opens the post writer" accessibilityLabel="What’s new?" accessibilityRole="button" onPress={() => go({ s: 'write' })} style={({ pressed }) => [s.field, pressed && { opacity: 0.6 }]}>
        <Text numberOfLines={1} style={s.fieldText}>What’s new in {room.name}?</Text>
      </Pressable>
      <DropMenu choices={[
        { icon: 'calendar', label: 'Make a plan', run: () => go({ s: 'write', k: 'plan' }) },
        { icon: 'chart.bar.fill', label: 'Create a poll', run: () => go({ s: 'write', k: 'poll' }) },
        { icon: 'photo.on.rectangle', label: 'Add photos', run: () => go({ s: 'write', k: 'photo' }) },
      ]} />
    </View>
  );
}

/** The date sticker off the next plan's card, small. With nothing planned it is blank, with a plus. */
function NextUp({ date }: { date?: string }) {
  const at = date ? fromDateString(date) : null;
  return (
    <View style={[s.sticker, !at && s.blank]}>
      {at ? <><Text style={s.stickerMonth}>{at.toLocaleDateString('en-US', { month: 'short' }).toUpperCase()}</Text><Text style={s.stickerDay}>{at.getDate()}</Text></> : <Icon name="plus" size={14} color={colors.ink} />}
    </View>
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
  const plans = comingUp(data.posts);
  const fizz = useFizzCards(room.id, true);
  const games = useGames(room.id).filter((g) => g.state !== 'complete');
  const rest = data.posts.filter((p) => p.kind !== 'plan').sort((a, b) => b.at - a.at);
  const back = throwbackFor(data);
  const cards = <><GameCards games={games} /><FizzCards bubbleId={room.id} cards={fizz.cards} setReactions={fizz.setReactions} /></>;
  const empty = plans.length + rest.length + games.length + fizz.cards.length === 0;
  return (
    <View style={{ gap: 14, paddingHorizontal: 14, paddingTop: 4 }}>
      <Compose room={room} />
      {empty ? (
        onInvite ? <None action="Invite people" onAction={onInvite} text="It’s better with your people in it. Bring them in, then tell them something." title="Just you so far" /> : <None text="Say what’s going on with you, ask for something, or make a plan." title="Nothing yet" />
      ) : (
        <>
          {cards}
          {plans.map((p) => <Ticket key={p.id} post={p} room={room} />)}
          {back ? <ThrowbackCard one={back} /> : null}
          <View style={{ gap: 14 }}>
            {rest.map((p) => {
              if (p.poll) return <PollCard key={p.id} post={p} room={room} />;
              if (!isLine(p, data)) return <Celebrate flavor={postFlavor(p, data)} key={p.id} post={p} room={room} />;
              return <Line data={data} key={p.id} post={p} room={room} />;
            })}
          </View>
          {onInvite ? <View style={{ alignItems: 'center', paddingTop: 10 }}><Tap label="Invite people" onPress={onInvite} /></View> : null}
        </>
      )}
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
  compose: { alignItems: 'center', flexDirection: 'row', gap: 10, zIndex: 20 },
  field: { backgroundColor: colors.wash, borderRadius: 22, flex: 1, height: 44, justifyContent: 'center', paddingHorizontal: 16 },
  fieldText: { color: colors.quiet, fontSize: 16 },
  dot: { backgroundColor: '#ff9ccb', borderRadius: 4.5, height: 9, position: 'absolute', right: -4, top: 1, width: 9 },
  plans: { alignItems: 'center', height: 44, justifyContent: 'center' },
  sticker: { alignItems: 'center', backgroundColor: colors.brand, borderRadius: 9, height: 38, justifyContent: 'center', transform: [{ rotate: '-7deg' }], width: 32 },
  blank: { backgroundColor: 'transparent', borderColor: colors.ink, borderWidth: 2 },
  stickerMonth: { color: colors.onBrand, fontSize: 8, fontWeight: '800', letterSpacing: 0.4 },
  stickerDay: { color: colors.onBrand, fontSize: 18, fontVariant: ['tabular-nums'], fontWeight: '800', letterSpacing: -0.7, lineHeight: 20 },
});
