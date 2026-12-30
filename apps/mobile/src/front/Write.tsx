// The one way to post. You just write. When you pause, it offers what fits, and nothing joins the post until you tap it.
import { useRef, useState, type ComponentRef } from 'react';
import { Alert, Keyboard, KeyboardAvoidingView, Pressable, ScrollView, StyleSheet, Text, TextInput, useColorScheme, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { CANDY } from '@/looks/cardLook';
import { pickFiles } from '@/media/pick';
import type { PreparedFile } from '@/media/rules';
import { colors } from '@/theme';
import { Icon } from '@/ui/Icon';
import { Five } from './Bubbles';
import { Page, Pic, Tap, type Room } from './parts';
import { known, nearly, sortOf, type Offer } from './read';
import { useReading, type Reading } from './reading';
import { useSend } from './sending';
import { t, useGo } from './shared';
import { ME, nameOf, publish, useData } from './store';
import { WritePlan } from './WritePlan';

const MOST = 10;
/** What is being rated. `names` is only there when it would start a list. */
type Rating = { thing: string; /** What to ask the name of, such as "movie". */ kind?: string; n: number; list: string; names: string[]; open: boolean; /** Filled in from the post, so it changes and goes with the words. */ from?: boolean; /** The person changed something on it. */ touched?: boolean };

export function Write({ room, first }: { room: Room; first?: string }) {
  const [plan, setPlan] = useState<string | null>(first === 'plan' ? '' : null);
  return plan === null ? <WritePost onPlan={setPlan} rating={first === 'rate'} room={room} /> : <WritePlan room={room} words={plan} />;
}

function WritePost({ room, rating, onPlan }: { room: Room; rating: boolean; onPlan(words: string): void }) {
  const inset = useSafeAreaInsets();
  const { back } = useGo();
  const { items, members } = useData(room.id);
  const lists = [...new Set(items.map((i) => i.list))].filter(Boolean);
  const [text, setText] = useState('');
  const [rate, setRate] = useState<Rating | null>(rating ? { thing: '', n: 0, list: '', names: [], open: false } : null);
  const [ask, setAsk] = useState(false);
  const [photos, setPhotos] = useState<PreparedFile[]>([]);
  const { busy, send } = useSend(back);
  const people = members.filter((id) => id !== ME).map(nameOf);
  const reading = useReading(text, items, lists, people, follow);
  const { offers, spot, unnamed } = reading;
  const left = offers.filter((offer) => !(offer === 'rate' && rate) && !(offer === 'ask' && ask));

  const words = text.trim();
  const thing = rate?.thing.trim() ?? '';
  const list = rate?.list.trim() ?? '';
  const ready = (words || thing) && (!rate?.n || thing);

  function ratingFor({ spot, unnamed, list: fits, names }: Reading, text: string): Rating {
    const item = known(text, items);
    const found = item?.title ?? spot?.name;
    const on = item?.list || fits;
    return { thing: found ?? '', kind: found ? '' : unnamed, n: 0, list: on || (names[0] ?? ''), names: on ? [] : names, open: !on && names.length === 0 && lists.length > 0, from: !!found || !!unnamed };
  }
  function startRating() {
    const next = ratingFor(reading, text);
    setRate(next);
    // The keyboard would cover the bubbles. With no name yet, the name comes first.
    if (next.thing) Keyboard.dismiss();
  }
  /** Keeps a card that came from the post in step with it, until the person changes the card themselves. */
  function follow(next: Reading, words: string) {
    setRate((now) => {
      if (!now?.from || now.touched) return now;
      const fresh = ratingFor(next, words);
      return fresh.from ? fresh : null;
    });
  }
  function write(next: string) {
    setText(next);
    if (next.trim()) return;
    // With the words gone, so is everything that came from them.
    setRate((now) => (now?.from ? null : now));
    setAsk(false);
  }
  async function addPhotos() {
    if (photos.length >= MOST) return Alert.alert(`${MOST} photos is the most`, 'Tap one to take it out.');
    try {
      const { files, problems } = await pickFiles(MOST - photos.length, { stills: true });
      setPhotos((now) => [...now, ...files].slice(0, MOST));
      if (problems[0]) Alert.alert('One of those can’t be added', problems[0]);
    } catch {
      Alert.alert('We couldn’t open your photos', 'Check that bubbled can use them in Settings.');
    }
  }
  const tap = (offer: Offer) => (offer === 'rate' ? startRating() : offer === 'ask' ? setAsk(true) : onPlan(text));
  const post = () => void send(() => publish(room.id, { text: words || thing, photos, ask: ask && !!words, rec: rate?.n ? { thing, list, score: rate.n } : null }));

  const lit = spot && !rate?.n && text.slice(spot.at, spot.at + spot.said.length) === spot.said ? spot : null;
  const label = { rate: ['star', unnamed ? `Rate the ${unnamed}` : 'Rate it'], ask: ['hand.raised', 'Ask everyone'], plan: ['calendar', 'Make it a plan'] } as const;
  return (
    <Page room={room}>
      <View style={[t.head, { justifyContent: 'space-between', paddingTop: inset.top + 4 }]}>
        <Pressable accessibilityRole="button" hitSlop={10} onPress={back}><Text style={t.said}>Cancel</Text></Pressable>
        <Text numberOfLines={1} style={[t.name, { flexShrink: 1 }]}>{room.name}</Text>
        <Tap label={busy ? 'Sending' : 'Post'} off={!ready || busy} onPress={post} />
      </View>
      <KeyboardAvoidingView behavior="padding" style={{ flex: 1 }}>
        <ScrollView contentContainerStyle={{ gap: 18, padding: 20 }} keyboardDismissMode="interactive" keyboardShouldPersistTaps="handled" style={{ flex: 1 }}>
          <TextInput accessibilityLabel="What’s new?" autoFocus={!rating} maxLength={2000} multiline onChangeText={write} placeholder={rating ? 'Say something about it' : 'What’s new?'} placeholderTextColor={colors.quiet} scrollEnabled={false} style={s.words}>
            {lit ? <Text>{text.slice(0, lit.at)}<Text style={s.lit}>{lit.said}</Text>{text.slice(lit.at + lit.said.length)}</Text> : <Text>{text}</Text>}
          </TextInput>
          {left.length > 0 ? <View style={s.offers}>{left.map((offer) => <Tap icon={label[offer][0]} key={offer} label={label[offer][1]} onPress={() => tap(offer)} />)}</View> : null}
          {photos.length > 0 ? <View style={s.offers}>{photos.map((p) => <Pressable accessibilityLabel="Take this photo out" accessibilityRole="button" key={p.uri} onPress={() => setPhotos(photos.filter((x) => x !== p))}><Pic id={p.uri} style={{ borderRadius: 14, height: 84, width: 84 }} /><View style={s.off}><Icon name="xmark" size={10} color="#ffffff" /></View></Pressable>)}</View> : null}
          {rate ? <RateCard lists={lists} onChange={setRate} rate={rate} /> : null}
        </ScrollView>
        {words || rate ? <Where asks={ask ? room.name : ''} list={rate?.n ? list : ''} missing={rate?.n && !thing ? (rate.kind ? `Which ${rate.kind} was it?` : 'Name what you’re rating') : ''} /> : null}
        <View style={[s.tools, { paddingBottom: Math.max(12, inset.bottom - 20) }]}>
          <Tool icon="photo" label="Photo" on={photos.length > 0} onPress={() => void addPhotos()} />
          <Tool icon="star" label="Rate" on={!!rate} onPress={() => (rate ? setRate(null) : startRating())} />
          <Tool icon="hand.raised" label="Ask" on={ask} onPress={() => setAsk(!ask)} />
        </View>
      </KeyboardAvoidingView>
    </Page>
  );
}

/** Says where the post is about to go, so nothing is filed without the person knowing. */
function Where({ asks, list, missing }: { asks: string; list: string; missing: string }) {
  const strong = { color: colors.ink, fontWeight: '600' } as const;
  return (
    <Text style={s.where}>
      {missing || <>{asks ? 'Asks everyone in ' : 'Goes to '}<Text style={strong}>{asks || 'Lately'}</Text>{list ? <>{asks ? ', and goes in ' : ' and '}<Text style={strong}>{list}</Text></> : null}</>}
    </Text>
  );
}

const Tool = ({ icon, label, on, onPress }: { icon: string; label: string; on: boolean; onPress(): void }) => (
  <Pressable accessibilityRole="button" accessibilityState={{ selected: on }} onPress={onPress} style={({ pressed }) => [s.tool, on && { backgroundColor: colors.brand }, pressed && { opacity: 0.6 }]}>
    <Icon name={icon} size={18} color={on ? colors.onBrand : colors.ink} /><Text style={[s.toolText, on && { color: colors.onBrand }]}>{label}</Text>
  </Pressable>
);

function RateCard({ rate, lists, onChange }: { rate: Rating; lists: string[]; onChange(rate: Rating | null): void }) {
  const dark = useColorScheme() === 'dark';
  const name = useRef<ComponentRef<typeof TextInput>>(null);
  const [unnamed] = useState(!rate.thing);
  const set = (change: Partial<Rating>) => onChange({ ...rate, ...change, touched: true });
  const have = lists.includes(rate.list);
  // With names to suggest, the lists it doesn't fit stay out of the way.
  const starting = !rate.open && rate.names.length > 0;
  const close = have ? undefined : nearly(rate.list, lists);
  return (
    <View style={[s.card, { backgroundColor: CANDY.list[dark ? 1 : 0] }]}>
      <View style={s.line}>
        <Icon name={rate.list ? sortOf(rate.list).icon : 'star'} size={20} color={colors.paperInk} />
        <TextInput accessibilityLabel="What are you rating?" autoFocus={unnamed} maxLength={80} onChangeText={(thing) => set({ thing })} placeholder={rate.kind ? `Which ${rate.kind}?` : 'What are you rating?'} placeholderTextColor={colors.onPaper} ref={name} returnKeyType="done" style={s.name} value={rate.thing} />
        <Pressable accessibilityLabel="Take the rating out" accessibilityRole="button" hitSlop={12} onPress={() => onChange(null)}><Icon name="xmark" size={17} color={colors.paperInk} /></Pressable>
      </View>
      <Five ink={colors.paperInk} onChange={(n) => { Keyboard.dismiss(); set({ n }); }} value={rate.n} />
      {have && !rate.open ? (
        <Pressable accessibilityHint="Shows your other lists" accessibilityRole="button" hitSlop={8} onPress={() => set({ open: true })} style={s.in}><Text style={s.inText}>In <Text style={{ fontWeight: '700' }}>{rate.list}</Text></Text><Icon name="chevron.down" size={11} color={colors.paperInk} /></Pressable>
      ) : (
        <View style={{ gap: 10 }}>
          <Text style={s.inText}>{rate.open ? 'Which list?' : starting || lists.length === 0 ? 'Start a list for it' : 'Start a list for it, or pick one'}</Text>
          {rate.open ? null : <TextInput accessibilityLabel="Name the list" maxLength={40} onChangeText={(list) => set({ list })} placeholder="Name the list" placeholderTextColor={colors.onPaper} returnKeyType="done" style={s.field} value={rate.list} />}
          {close ? <Pressable accessibilityRole="button" hitSlop={8} onPress={() => set({ list: close })}><Text style={s.inText}>You already have <Text style={{ fontWeight: '700', textDecorationLine: 'underline' }}>{close}</Text></Text></Pressable> : null}
          <View style={s.offers}>
            {(starting ? rate.names.slice(0, 2) : lists).filter((x) => x !== close && (rate.open || x !== rate.list)).map((x) => <Choice key={x} label={x} on={rate.list === x} onPress={() => set({ list: x, open: false })} />)}
            {starting && lists.length > 0 ? <Choice label="Another list" on={false} onPress={() => set({ open: true })} /> : null}
            {rate.open ? <Choice label="New list" on={false} onPress={() => set({ list: rate.names[0] ?? '', open: false })} /> : null}
            <Choice label="No list" on={!rate.list} onPress={() => set({ list: '', open: false })} />
          </View>
        </View>
      )}
    </View>
  );
}

const Choice = ({ label, on, onPress }: { label: string; on: boolean; onPress(): void }) => (
  <Pressable accessibilityRole="button" accessibilityState={{ selected: on }} onPress={onPress} style={[s.choice, on && { backgroundColor: colors.paperInk }]}><Text style={[s.toolText, { color: on ? colors.onPaperInk : colors.paperInk }]}>{label}</Text></Pressable>
);

const s = StyleSheet.create({
  words: { color: colors.ink, fontSize: 28, fontWeight: '600', letterSpacing: -0.7, lineHeight: 35, minHeight: 40, padding: 0 },
  lit: { backgroundColor: colors.mark },
  offers: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  off: { alignItems: 'center', backgroundColor: 'rgba(14,11,17,0.65)', borderRadius: 10, height: 20, justifyContent: 'center', position: 'absolute', right: 5, top: 5, width: 20 },
  where: { color: colors.quiet, fontSize: 14, paddingBottom: 10, paddingHorizontal: 20, textAlign: 'center' },
  tools: { flexDirection: 'row', gap: 8, paddingHorizontal: 14 },
  tool: { alignItems: 'center', backgroundColor: colors.card, borderRadius: 23, flex: 1, flexDirection: 'row', gap: 8, height: 46, justifyContent: 'center' },
  toolText: { color: colors.ink, fontSize: 15, fontWeight: '600' },
  card: { borderRadius: 28, gap: 16, padding: 18 },
  line: { alignItems: 'center', flexDirection: 'row', gap: 10 },
  name: { color: colors.paperInk, flex: 1, fontSize: 23, fontWeight: '700', letterSpacing: -0.5, minHeight: 36, padding: 0 },
  in: { alignItems: 'center', alignSelf: 'center', flexDirection: 'row', gap: 6 },
  inText: { color: colors.paperInk, fontSize: 15 },
  field: { backgroundColor: 'rgba(255,255,255,0.6)', borderRadius: 16, color: colors.paperInk, fontSize: 19, fontWeight: '700', height: 50, letterSpacing: -0.3, paddingHorizontal: 15 },
  choice: { backgroundColor: colors.veil, borderRadius: 20, height: 40, justifyContent: 'center', paddingHorizontal: 15 },
});
