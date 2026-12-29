// TRIAL: the bubble as a front page instead of a chat. Made-up posts, never merged.
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useRef, useState, type ComponentRef } from 'react';
import { Appearance, Pressable, ScrollView, StyleSheet, Text, TextInput, useColorScheme, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAccount } from '@/account/AccountProvider';
import { nameFont, filmOf, themeOf } from '@/looks/looks';
import { Drift } from '@/looks/Drift';
import { Paper } from '@/looks/Paper';
import { colors } from '@/theme';
import { Icon } from '@/ui/Icon';
import { Image } from 'expo-image';
import { Ball, Page, Pic, ROOMS, Slide, Tap, Who, wordFor, type Room } from '@/try/parts';

type Params = { id?: string; s?: string; k?: string; b?: string; y?: string; mode?: string; done?: string };

export default function Try() {
  const p = useLocalSearchParams<Params>();
  useEffect(() => {
    if (p.mode) Appearance.setColorScheme(p.mode as 'dark');
  }, [p.mode]);
  const { account } = useAccount();
  // Opened from one of your bubbles: its name and look, with the made-up posts inside.
  const own = account?.bubbles.find((bubble) => bubble.id === p.id);
  const room: Room = own ? { id: own.id, name: own.name, look: own.look, theme: themeOf(own.id, own.look) } : (ROOMS[p.b ?? 'friends'] ?? ROOMS.friends!);
  if (p.s === 'write') return <Write key={p.k} room={room} kind={(p.k as Kind) ?? 'tea'} />;
  if (p.s === 'item') return <Item key={p.done} room={room} done={p.done === '1'} />;
  if (p.s === 'album') return <Album room={room} />;
  return <Front key={`${p.s}${p.b}${p.y}`} room={room} tab={p.s === 'lists' || p.s === 'lore' ? p.s : 'lately'} y={Number(p.y ?? 0)} b={p.b} />;
}

function useGo() {
  const router = useRouter();
  const { id } = useLocalSearchParams<Params>();
  return { go: (params: Params) => router.push({ pathname: '/try', params: id ? { ...params, id } : params }), back: () => (router.canGoBack() ? router.back() : router.replace('/')) };
}

/* ---------- the front page ---------- */

function Front({ room, tab: first, y, b }: { room: Room; tab: 'lately' | 'lists' | 'lore'; y: number; b?: string }) {
  const top = useSafeAreaInsets().top;
  const { go, back } = useGo();
  const [tab, setTab] = useState(first);
  const scroll = useRef<ComponentRef<typeof ScrollView>>(null);
  return (
    <Page theme={room.theme}>
      <View style={[t.head, { paddingTop: top + 4 }]}>
        <Pressable accessibilityLabel="Back" hitSlop={10} onPress={back}><Icon name="chevron.left" size={20} color={colors.ink} /></Pressable>
        <Ball of={room} size={42} />
        <Text numberOfLines={1} style={[t.room, nameFont(room.id === 'fifth' ? 'poster' : room.look.nameStyle, 22)]}>{room.name}</Text>
        <Pressable accessibilityLabel="Group chat" hitSlop={8}><Icon name="bubble.left.and.bubble.right" size={24} color={colors.ink} /><View style={[t.dot, { backgroundColor: colors.ink }]} /></Pressable>
      </View>
      <View style={t.tabs}>
        {(['lately', 'lists', 'lore'] as const).map((key) => (
          <Pressable accessibilityRole="tab" key={key} onPress={() => setTab(key)}>
            <Text style={[t.tab, tab === key && t.on]}>{key[0]!.toUpperCase() + key.slice(1)}</Text>
          </Pressable>
        ))}
      </View>
      <ScrollView contentContainerStyle={{ paddingBottom: 130 }} onContentSizeChange={() => y && scroll.current?.scrollTo({ y, animated: false })} ref={scroll} showsVerticalScrollIndicator={false}>
        {tab === 'lately' ? <Lately room={room} /> : tab === 'lists' ? <Lists b={b ?? 'friends'} /> : <Lore />}
      </ScrollView>
      <Fade />
      <Pressable onPress={() => go({ s: 'write', k: 'tea' })} style={t.bar}>
        <Text style={t.ask}>What’s the tea?</Text>
        <View style={[t.plus, { backgroundColor: colors.brand }]}><Icon name="plus" size={17} color={colors.onBrand} /></View>
      </Pressable>
    </Page>
  );
}

function Fade() {
  const base = useColorScheme() === 'dark' ? '#0e0b11' : '#f8f6fa';
  return <LinearGradient colors={[`${base}00`, base]} locations={[0, 0.6]} pointerEvents="none" style={{ bottom: 0, height: 120, left: 0, position: 'absolute', right: 0 }} />;
}

/** Whose it is and when. The small icon on the right is the only label a post needs: its shape says the rest. */
function By({ name, when, icon, word }: { name: string; when: string; icon: string; word: string }) {
  return (
    <View style={t.by}>
      <Who name={name} />
      <Text style={t.name}>{name}</Text>
      <Text style={t.when}>{when}</Text>
      <View style={t.kind}><Icon name={icon} size={14} /><Text style={t.when}>{word}</Text></View>
    </View>
  );
}

const Reply = ({ name, text, more }: { name: string; text: string; more?: string }) => (
  <View style={t.reply}>
    <Who name={name} size={22} />
    <Text style={t.said}><Text style={{ fontWeight: '700' }}>{name}</Text>  {text}</Text>
    {more ? <Text style={t.when}>{more}</Text> : null}
  </View>
);

function Lately({ room }: { room: Room }) {
  const { go } = useGo();
  const [going, setGoing] = useState(false);
  return (
    <View style={{ gap: 34, paddingTop: 6 }}>
      <View style={t.ticket}>
        <Paper bubble={room} />
        <View style={t.date}><Text style={t.dow}>FRI</Text><Text style={t.num}>2</Text><Text style={t.dow}>JAN</Text></View>
        <View style={{ flex: 1, gap: 3 }}>
          <Text style={t.plan}>Dumplings at Dev’s</Text>
          <Text style={t.sub}>8 PM · Mira, Zoe and 2 more are in</Text>
          <View style={{ flexDirection: 'row', gap: 8, paddingTop: 10 }}>
            <Tap label={going ? 'You’re in' : 'I’m in'} icon={going ? 'checkmark' : undefined} onPress={() => setGoing(!going)} />
            {going ? null : <Tap label="Not sure" quiet />}
          </View>
        </View>
      </View>

      <View style={t.post}>
        <By name="Mira" when="20m" icon="cup.and.saucer" word="Tea" />
        <Text style={t.tea}>I got the job!!</Text>
        <Text style={t.body}>Start in February. Drinks are on me until then.</Text>
        <Reply name="Dev" text="KNEW IT" more="6 replies" />
      </View>

      <View style={t.post}>
        <By name="Theo" when="3h" icon="star" word="Rec" />
        <Pic id="falls" style={t.photo} />
        <Text style={t.body}>You will get soaked. Bring a second pair of socks and go early.</Text>
        <Pressable onPress={() => go({ s: 'item' })} style={t.thing}>
          <Icon name="mountain.2" size={20} color={colors.ink} />
          <View style={{ flex: 1 }}><Text style={t.thingName}>Skógafoss, Iceland</Text><Text style={t.when}>Added to Trips</Text></View>
          <Text style={t.score}>9.5</Text>
        </Pressable>
        <Reply name="Zoe" text="ok booking flights" more="2 replies" />
      </View>

      <Pressable onPress={() => go({ s: 'album' })} style={t.post}>
        <By name="Kabir" when="Yesterday" icon="photo.on.rectangle" word="Lore" />
        <View style={{ flexDirection: 'row', gap: 4, height: 210 }}>
          <Pic id="s2" style={{ borderBottomLeftRadius: 20, borderTopLeftRadius: 20, flex: 1.25 }} />
          <View style={{ flex: 1, gap: 4 }}><Pic id="s1" style={{ borderTopRightRadius: 20, flex: 1 }} /><Pic id="s5" style={{ borderBottomRightRadius: 20, flex: 1 }} /></View>
        </View>
        <Text style={t.body}><Text style={{ fontWeight: '700' }}>Big Sur</Text> has 18 new photos</Text>
      </Pressable>

      <View style={t.post}>
        <By name="Zoe" when="Yesterday" icon="star" word="Rec" />
        <Text style={t.body}>Cried on the train home. Watch it with someone you like.</Text>
        <Pressable onPress={() => go({ s: 'item' })} style={t.thing}>
          <Icon name="film" size={20} color={colors.ink} />
          <View style={{ flex: 1 }}><Text style={t.thingName}>Past Lives</Text><Text style={t.when}>Added to Movies</Text></View>
          <Text style={t.score}>9.0</Text>
        </Pressable>
      </View>
    </View>
  );
}

/* ---------- lists ---------- */

type Row = [string, string, string];
const LISTS: Record<string, [string, number, Row[]][]> = {
  friends: [
    ['Movies', 14, [['Past Lives', 'Zoe, Dev and 2 more', '9.1'], ['Perfect Days', 'Kabir and Mira', '8.8'], ['Aftersun', 'Zoe', '8.5']]],
    ['Places to eat', 11, [['The noodle place on 6th', 'Everyone', '9.4'], ['Tía Carmen', 'Dev and Theo', '8.6'], ['Golden Bakery', 'Mira', '8.0']]],
    ['Trips', 4, [['Skógafoss, Iceland', 'Theo', '9.5'], ['Big Sur', 'Everyone', '9.3']]],
  ],
  parents: [
    ['Pediatricians', 5, [['Dr. Osei, Elm Clinic', '9 families', '9.6'], ['Dr. Lindqvist', '4 families', '8.7']]],
    ['Rainy day places', 12, [['Library story hour', '11 families', '9.2'], ['The trampoline hall', '6 families', '7.9'], ['Fire station open day', '3 families', '7.5']]],
    ['Babysitters', 6, [['Hannah, weekends', '5 families', '9.8'], ['Marcus, after school', '3 families', '9.0']]],
  ],
  league: [
    ['Pitches', 7, [['Riverside, pitch 3', '12 players', '9.0'], ['The school field', '8 players', '6.1']]],
    ['Boots for turf', 9, [['Copa Mundial', '6 players', '9.3'], ['Morelia Neo', '2 players', '8.8'], ['Any cheap pair', '4 players', '7.0']]],
    ['Physios', 3, [['Ana at Northside', '5 players', '9.7'], ['Knee Clinic', '2 players', '7.4']]],
  ],
};

function Lists({ b }: { b: string }) {
  const { go } = useGo();
  return (
    <View style={{ gap: 34, paddingHorizontal: 20, paddingTop: 8 }}>
      {LISTS[b]!.map(([name, count, rows]) => (
        <View key={name}>
          <View style={t.shelf}><Text style={t.shelfName}>{name}</Text><Text style={t.count}>{count}</Text><Icon name="chevron.right" size={13} /></View>
          {rows.map(([title, who, score], i) => (
            <Pressable key={title} onPress={() => go({ s: 'item' })} style={[t.row, i > 0 && t.rule]}>
              <Text style={t.rank}>{i + 1}</Text>
              <View style={{ flex: 1 }}><Text numberOfLines={1} style={t.thingName}>{title}</Text><Text style={t.when}>{who}</Text></View>
              <Text style={t.score}>{score}</Text>
            </Pressable>
          ))}
        </View>
      ))}
    </View>
  );
}

const SAID: [string, number, string?][] = [['Zoe', 9, 'Cried on the train home.'], ['Dev', 9.5, 'Ok, you were right.'], ['Mira', 9.5], ['Kabir', 8.5, 'Slow, but the ending.']];

/** One thing on a list. Everyone who has tried it slides once, and the score is all of them together. */
function Item({ room, done }: { room: Room; done: boolean }) {
  const inset = useSafeAreaInsets();
  const { back } = useGo();
  const [open, setOpen] = useState(done);
  const [mine, setMine] = useState(8.5);
  const all = open ? [...SAID, ['You', mine] as [string, number]] : SAID;
  const score = all.reduce((sum, [, n]) => sum + n, 0) / all.length;
  return (
    <Page theme={room.theme}>
      <ScrollView contentContainerStyle={{ paddingBottom: 230, paddingHorizontal: 20, paddingTop: inset.top + 6 }}>
        <Pressable accessibilityLabel="Back" hitSlop={10} onPress={back} style={{ height: 44, justifyContent: 'center' }}><Icon name="chevron.left" size={20} color={colors.ink} /></Pressable>
        <View style={{ alignItems: 'flex-end', flexDirection: 'row', gap: 16, paddingTop: 14 }}>
          <View style={{ flex: 1, gap: 4 }}><Text style={t.when}>No. 1 in Movies</Text><Text style={t.big}>Past Lives</Text><Text style={t.when}>2023 · 1h 45m</Text></View>
          <Text style={t.huge}>{score.toFixed(1)}</Text>
        </View>
        <View style={t.credit}><Who name="Zoe" size={30} /><Text style={t.said}><Text style={{ fontWeight: '700' }}>Zoe’s find.</Text> {open ? 4 : 3} people watched it because of Zoe.</Text></View>
        {all.map(([name, n, said], i) => (
          <View key={name} style={[t.row, i > 0 && t.rule, { paddingVertical: 14 }]}>
            <Who name={name} size={36} />
            <View style={{ flex: 1, gap: 2 }}><Text style={t.name}>{name}</Text><Text style={t.said}>{said ?? wordFor(n)}</Text></View>
            <Text style={t.score}>{n.toFixed(1)}</Text>
          </View>
        ))}
      </ScrollView>
      <View style={[t.dock, { paddingBottom: inset.bottom + 8 }]}>
        {open ? <><Slide onChange={setMine} theme={room.theme} value={mine} /><Text style={[t.ask, { paddingVertical: 8 }]}>Say something, if you like</Text></> : (
          <View style={{ flexDirection: 'row', gap: 10 }}><Tap label="I’ve seen it" onPress={() => setOpen(true)} wide /><Tap icon="bookmark" label="Want to" quiet wide /></View>
        )}
      </View>
    </Page>
  );
}

/* ---------- writing ---------- */

type Kind = 'tea' | 'rec' | 'plan';
const KINDS: { key: Kind; label: string; icon: string }[] = [{ key: 'tea', label: 'Tea', icon: 'cup.and.saucer' }, { key: 'rec', label: 'Rec', icon: 'star' }, { key: 'plan', label: 'Plan', icon: 'calendar' }];
const SAMPLE: Record<Kind, { text: string; titles: string[] }> = {
  tea: { text: 'so they called this morning and I got the job!! I start in February', titles: ['I got the job!!', 'New job', 'It’s official'] },
  rec: { text: 'finally watched past lives and cried on the train home. watch it with someone you like', titles: [] },
  plan: { text: 'dumplings at mine friday at 8, bring whatever you want to drink', titles: ['Dumplings at Dev’s', 'Dumpling night', 'Friday dumplings'] },
};
const guess = (text: string): Kind => (/\b(tonight|tomorrow|mon|tues|wednes|thurs|fri|satur|sun)(day)?\b.*\b\d|who.?s in\b|at mine\b/i.test(text) ? 'plan' : /\b(watched|read|ate at|tried|been to|restaurant|movie|book|show|hike|recommend)\b/i.test(text) ? 'rec' : 'tea');

/** One box for everything. It works out what kind of post it is as you write, and one tap changes it. */
function Write({ room, kind: first }: { room: Room; kind: Kind }) {
  const inset = useSafeAreaInsets();
  const { back } = useGo();
  const [text, setText] = useState(SAMPLE[first].text);
  const [kind, setKind] = useState<Kind>(first);
  const [title, setTitle] = useState(0);
  const [rate, setRate] = useState(9);
  return (
    <Page theme={room.theme}>
      <View style={[t.head, { justifyContent: 'space-between', paddingTop: inset.top + 4 }]}>
        <Pressable hitSlop={10} onPress={back}><Text style={t.said}>Cancel</Text></Pressable>
        <Text style={t.name}>{room.name}</Text>
        <Tap label={kind === 'tea' ? 'Spill it' : 'Post'} onPress={back} />
      </View>
      <ScrollView contentContainerStyle={{ gap: 24, padding: 20 }} keyboardShouldPersistTaps="handled">
        <TextInput multiline onChangeText={(next) => { setText(next); setKind(guess(next)); }} placeholder="What’s the tea?" placeholderTextColor={colors.quiet} style={t.input} value={text} />
        <View style={t.kinds}>
          {KINDS.map((k) => (
            <Pressable key={k.key} onPress={() => setKind(k.key)} style={[t.pick, kind === k.key && { backgroundColor: colors.card }]}>
              <Icon name={k.icon} size={16} color={kind === k.key ? colors.ink : colors.quiet} /><Text style={[t.pickText, kind === k.key && { color: colors.ink }]}>{k.label}</Text>
            </Pressable>
          ))}
        </View>
        {kind === 'rec' ? (
          <View style={{ gap: 20 }}>
            <View style={[t.thing, { marginTop: 0 }]}>
              <Icon name="film" size={20} color={colors.ink} />
              <View style={{ flex: 1 }}><Text style={t.thingName}>Past Lives</Text><Text style={t.when}>Goes in Movies</Text></View>
              <Text style={t.when}>Change</Text>
            </View>
            <Slide onChange={setRate} theme={room.theme} value={rate} />
          </View>
        ) : (
          <View style={{ gap: 2 }}>
            <Text style={[t.when, { paddingBottom: 6 }]}>Pick a title or write your own</Text>
            {SAMPLE[kind].titles.map((name, i) => (
              <Pressable key={name} onPress={() => setTitle(i)} style={[t.row, i > 0 && t.rule]}>
                <Text style={[t.option, title === i && { color: colors.ink, fontWeight: '700' }]}>{name}</Text>{title === i ? <Icon name="checkmark" size={16} color={colors.ink} /> : null}
              </Pressable>
            ))}
          </View>
        )}
        {kind === 'plan' ? (
          <View>
            {([['calendar', 'Friday, January 2'], ['clock', '8:00 PM'], ['mappin.and.ellipse', 'Dev’s place']] as const).map(([icon, label], i) => (
              <View key={label} style={[t.row, i > 0 && t.rule]}><Icon name={icon} size={19} color={colors.ink} /><Text style={[t.option, { color: colors.ink }]}>{label}</Text></View>
            ))}
          </View>
        ) : null}
        <View style={{ alignItems: 'center', flexDirection: 'row', gap: 8 }}><Icon name="photo" size={20} color={colors.ink} /><Text style={t.said}>Add photos</Text></View>
      </ScrollView>
    </Page>
  );
}

/* ---------- lore ---------- */

function Stack({ ids, seed }: { ids: string[]; seed: string }) {
  const spots = [[96, 0, 178], [4, 74, 128], [250, 88, 116]] as const;
  return (
    <View style={{ alignSelf: 'center', height: 212, width: 370 }}>
      {spots.map(([left, top, size], i) => (
        <Drift key={i} turn={i} style={{ height: size, left, position: 'absolute', top, width: size }}>
          <Pic id={ids[i]!} style={{ borderRadius: size, bottom: '4%', left: '4%', position: 'absolute', right: '4%', top: '4%' }} />
          <Image source={filmOf(`${seed}${i}`)} style={StyleSheet.absoluteFill} />
        </Drift>
      ))}
    </View>
  );
}

function Lore() {
  const { go } = useGo();
  const rest: [string, string, string][] = [['dune', 'Theo’s birthday', 'Nov 8 · 41 photos'], ['s10', 'The boat day', 'Aug 23 · 86 photos'], ['s8', 'Last night on Fifth Floor', 'May 30 · 112 photos']];
  return (
    <View style={{ gap: 26, paddingTop: 10 }}>
      <Pressable onPress={() => go({ s: 'album' })} style={{ gap: 8 }}>
        <Stack ids={['s2', 's5', 's1']} seed="sur" />
        <View style={{ alignItems: 'center', gap: 2 }}><Text style={t.big}>Big Sur</Text><Text style={t.when}>Dec 19 to 21 · 64 photos from 5 people</Text></View>
      </Pressable>
      <View style={{ paddingHorizontal: 20 }}>
        {rest.map(([pic, name, line], i) => (
          <View key={name} style={[t.row, i > 0 && t.rule, { paddingVertical: 12 }]}>
            <Pic id={pic} style={{ borderRadius: 16, height: 72, width: 96 }} />
            <View style={{ flex: 1, gap: 2 }}><Text style={t.thingName}>{name}</Text><Text style={t.when}>{line}</Text></View>
          </View>
        ))}
      </View>
    </View>
  );
}

/** A shared album for one trip or night, made when the plan ends. Only photos from those days, sorted by day. */
function Album({ room }: { room: Room }) {
  const inset = useSafeAreaInsets();
  const { back } = useGo();
  const days: [string, string[]][] = [['Friday', ['s2', 's5', 's6']], ['Saturday', ['s1', 's4', 's11', 's10']], ['Sunday', ['s8', 's3', 's5']]];
  return (
    <Page theme={room.theme}>
      <ScrollView contentContainerStyle={{ paddingBottom: 170, paddingTop: inset.top + 6 }} showsVerticalScrollIndicator={false}>
        <Pressable accessibilityLabel="Back" hitSlop={10} onPress={back} style={{ height: 44, justifyContent: 'center', paddingHorizontal: 20 }}><Icon name="chevron.left" size={20} color={colors.ink} /></Pressable>
        <View style={{ gap: 4, paddingBottom: 20, paddingHorizontal: 20 }}>
          <Text style={[t.big, nameFont('poster', 44)]}>Big Sur</Text>
          <Text style={t.when}>Dec 19 to 21 · 64 photos</Text>
          <View style={{ alignItems: 'center', flexDirection: 'row', gap: 6, paddingTop: 10 }}>
            {['Kabir', 'Mira', 'Zoe', 'Dev', 'Theo'].map((n) => <Who key={n} name={n} size={30} />)}
          </View>
        </View>
        {days.map(([day, ids]) => (
          <View key={day} style={{ gap: 10, paddingBottom: 24 }}>
            <Text style={[t.shelfName, { paddingHorizontal: 20 }]}>{day}</Text>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 3 }}>
              {ids.map((id, i) => <Pic id={id} key={id} style={i === 0 ? { height: 250, width: '100%' } : { flexGrow: 1, height: 132, width: '32%' }} />)}
            </View>
          </View>
        ))}
      </ScrollView>
      <View style={[t.dock, { paddingBottom: inset.bottom + 8 }]}>
        <Text style={t.thingName}>You took 23 photos on this trip</Text>
        <View style={{ flexDirection: 'row', gap: 10, paddingTop: 12 }}><Tap label="Add all 23" wide /><Tap label="Choose" quiet wide /></View>
      </View>
    </Page>
  );
}

const line = StyleSheet.hairlineWidth;
const t = StyleSheet.create({
  head: { alignItems: 'center', flexDirection: 'row', gap: 12, minHeight: 52, paddingHorizontal: 18 },
  room: { color: colors.ink, flex: 1 },
  dot: { borderRadius: 5, height: 9, position: 'absolute', right: -3, top: -2, width: 9 },
  tabs: { flexDirection: 'row', gap: 22, paddingBottom: 12, paddingHorizontal: 20, paddingTop: 14 },
  tab: { color: colors.quiet, fontSize: 24, fontWeight: '700', letterSpacing: -0.6, opacity: 0.65 },
  on: { color: colors.ink, opacity: 1 },
  bar: { alignItems: 'center', backgroundColor: colors.card, borderColor: colors.edge, borderRadius: 28, borderWidth: line, bottom: 32, flexDirection: 'row', height: 56, justifyContent: 'space-between', left: 16, paddingLeft: 20, paddingRight: 9, position: 'absolute', right: 16 },
  ask: { color: colors.quiet, fontSize: 17 },
  plus: { alignItems: 'center', borderRadius: 19, height: 38, justifyContent: 'center', width: 38 },
  ticket: { borderRadius: 26, flexDirection: 'row', gap: 18, marginHorizontal: 16, overflow: 'hidden', padding: 18 },
  date: { alignItems: 'center', justifyContent: 'center', width: 50 },
  dow: { color: colors.onPaper, fontSize: 13, fontWeight: '700', letterSpacing: 0.6 },
  num: { color: colors.ink, fontSize: 42, fontWeight: '700', letterSpacing: -1.5, lineHeight: 46 },
  plan: { color: colors.ink, fontSize: 21, fontWeight: '700', letterSpacing: -0.4 },
  sub: { color: colors.onPaper, fontSize: 14 },
  post: { gap: 10, paddingHorizontal: 20 },
  by: { alignItems: 'center', flexDirection: 'row', gap: 9 },
  name: { color: colors.ink, fontSize: 16, fontWeight: '700' },
  when: { color: colors.quiet, fontSize: 14 },
  kind: { alignItems: 'center', flexDirection: 'row', gap: 5, marginLeft: 'auto' },
  tea: { color: colors.ink, fontSize: 32, fontWeight: '700', letterSpacing: -1, lineHeight: 37 },
  body: { color: colors.ink, fontSize: 17, lineHeight: 23 },
  photo: { borderRadius: 20, height: 250, width: '100%' },
  thing: { alignItems: 'center', backgroundColor: colors.card, borderColor: colors.edge, borderRadius: 18, borderWidth: line, flexDirection: 'row', gap: 12, padding: 14 },
  thingName: { color: colors.ink, fontSize: 17, fontWeight: '600' },
  score: { color: colors.ink, fontSize: 20, fontVariant: ['tabular-nums'], fontWeight: '700' },
  reply: { alignItems: 'center', flexDirection: 'row', gap: 8 },
  said: { color: colors.ink, flexShrink: 1, fontSize: 16, lineHeight: 21, marginRight: 'auto' },
  shelf: { alignItems: 'center', flexDirection: 'row', gap: 8, paddingBottom: 4 },
  shelfName: { color: colors.ink, fontSize: 21, fontWeight: '700', letterSpacing: -0.4 },
  count: { color: colors.quiet, fontSize: 17, marginRight: 'auto' },
  row: { alignItems: 'center', flexDirection: 'row', gap: 14, minHeight: 50, paddingVertical: 9 },
  rule: { borderColor: colors.edge, borderTopWidth: line },
  rank: { color: colors.quiet, fontSize: 16, fontVariant: ['tabular-nums'], width: 14 },
  big: { color: colors.ink, fontSize: 36, fontWeight: '700', letterSpacing: -1 },
  huge: { color: colors.ink, fontSize: 58, fontWeight: '700', letterSpacing: -2.5, lineHeight: 62 },
  credit: { alignItems: 'center', flexDirection: 'row', gap: 10, paddingBottom: 12, paddingTop: 22 },
  dock: { backgroundColor: colors.card, borderColor: colors.edge, borderTopLeftRadius: 26, borderTopRightRadius: 26, borderWidth: line, bottom: 0, left: 0, padding: 20, position: 'absolute', right: 0 },
  input: { color: colors.ink, fontSize: 24, fontWeight: '500', letterSpacing: -0.3, lineHeight: 31, padding: 0 },
  kinds: { backgroundColor: colors.wash, borderRadius: 18, flexDirection: 'row', padding: 4 },
  pick: { alignItems: 'center', borderRadius: 14, flex: 1, flexDirection: 'row', gap: 7, height: 42, justifyContent: 'center' },
  pickText: { color: colors.quiet, fontSize: 16, fontWeight: '600' },
  option: { color: colors.quiet, flex: 1, fontSize: 18 },
});
