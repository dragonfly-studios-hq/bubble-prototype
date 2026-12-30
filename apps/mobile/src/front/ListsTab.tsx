// Every list as a colored tile, and inside one, everything on it ranked by what everyone thought.
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { Squish } from '@/looks/cardLook';
import { Paper } from '@/looks/Paper';
import { colors } from '@/theme';
import { Icon } from '@/ui/Icon';
import { points, Score } from './Bubbles';
import { Pic, TEAS, Who, type Room } from './parts';
import { sortOf } from './read';
import { Chip, None, t, useGo } from './shared';
import { ME, names, ranked, scoreOf, type Data, type Item } from './store';

const SAVED = 'Saved';
export function ListsTab({ data, room, list, onList }: { data: Data; room: Room; list: string | null; onList(list: string | null): void }) {
  const { go } = useGo();
  const sizes = new Map<string, number>();
  // Something can be rated and on no list yet.
  data.items.forEach((i) => i.list && sizes.set(i.list, (sizes.get(i.list) ?? 0) + 1));
  const lists = [...sizes.keys()].sort((a, b) => sizes.get(b)! - sizes.get(a)!);
  const saved = data.items.filter((i) => i.want.includes(ME));
  const open = list && (lists.includes(list) || (list === SAVED && saved.length > 0)) ? list : null;
  if (lists.length === 0) return <None title="No lists yet" text="Rate something in a post, and you can start a list for it." />;
  if (!open) return <Shelf data={data} lists={lists} onOpen={onList} saved={saved.length} />;
  const rows = open === SAVED ? saved : ranked(data.items, open);
  const [first, ...rest] = rows as [Item, ...Item[]];
  const show = (id: string) => go({ s: 'item', x: id });
  return (
    <View style={{ gap: 16, paddingTop: 2 }}>
      <ScrollView contentContainerStyle={{ gap: 8, paddingHorizontal: 16 }} horizontal showsHorizontalScrollIndicator={false}>
        <Chip icon="square.grid.2x2" label="All" on={false} onPress={() => onList(null)} />
        {saved.length > 0 ? <Chip icon="bookmark" label={SAVED} on={open === SAVED} onPress={() => onList(SAVED)} /> : null}
        {lists.map((name) => <Chip icon={sortOf(name).icon} key={name} label={name} on={open === name} onPress={() => onList(name)} />)}
      </ScrollView>
      <Squish button onPress={() => show(first.id)} style={[s.top, first.photo ? { height: 290 } : { minHeight: 180 }]}>
        {first.photo ? <><Pic id={first.photo} style={StyleSheet.absoluteFill} /><LinearGradient colors={['rgba(14,11,17,0)', 'rgba(14,11,17,0.82)']} locations={[0.35, 1]} style={StyleSheet.absoluteFill} /></> : <Paper kind="list" />}
        <View style={{ alignItems: 'flex-end', flexDirection: 'row', gap: 14 }}>
          <View style={{ flex: 1, gap: 8 }}>
            <Text style={[s.name, first.photo ? s.white : null]}>{first.title}</Text>
            <View style={{ alignItems: 'center', flexDirection: 'row', gap: 8 }}><Faces item={first} /><Text numberOfLines={1} style={[t.when, { color: first.photo ? 'rgba(255,255,255,0.88)' : colors.onPaper, flex: 1 }]}>{names(first.ratings.map((r) => r.by))}</Text></View>
          </View>
          {first.photo ? <Score color="#ffffff" n={scoreOf(first)} size={46} /> : <View style={s.sticker}><Score color="#17131b" n={scoreOf(first)} size={44} /></View>}
        </View>
      </Squish>
      <View style={{ paddingHorizontal: 16 }}>
        {rest.map((item, i) => (
          <Pressable accessibilityRole="button" key={item.id} onPress={() => show(item.id)} style={[t.row, i > 0 && t.rule, { paddingVertical: 11 }]}>
            {item.photo ? <Pic id={item.photo} style={s.tile} /> : <View style={[s.tile, s.blank]}><Paper kind="list" /><Icon name={sortOf(item.list).icon} size={22} color={colors.paperInk} /></View>}
            <View style={{ flex: 1, gap: 5 }}><Text numberOfLines={2} style={t.thing}>{item.title}</Text><Faces item={item} /></View>
            <Score n={scoreOf(item)} size={23} />
          </Pressable>
        ))}
      </View>
    </View>
  );
}

/** Every list at a glance, laid like bricks: a big tile, two small ones, a big one. Lists with photos get the big ones first. */
function Shelf({ data, lists, saved, onOpen }: { data: Data; lists: string[]; saved: number; onOpen(list: string): void }) {
  const pictured = (name: string) => data.items.some((i) => i.list === name && i.photo);
  // Starting with a pair when that is what makes the last row come out full.
  const rows: number[] = [];
  for (let left = lists.length, wide = lists.length % 3 !== 2; left > 0; wide = !wide) {
    rows.push(wide ? 1 : 2);
    left -= wide ? 1 : 2;
  }
  const order = [...lists.filter(pictured), ...lists.filter((name) => !pictured(name))];
  const big = order.splice(0, rows.filter((n) => n === 1).length).sort((a, b) => lists.indexOf(a) - lists.indexOf(b));
  const small = order.sort((a, b) => lists.indexOf(a) - lists.indexOf(b));
  let at = 0;
  let pairs = 0;
  return (
    <View style={{ gap: 14 }}>
      {saved > 0 ? <View style={{ flexDirection: 'row', paddingHorizontal: 16 }}><Chip icon="bookmark" label={`${SAVED} (${saved})`} on={false} onPress={() => onOpen(SAVED)} /></View> : null}
      <View style={s.shelf}>
        {rows.map((count, r) => {
          const names = count === 1 ? big.splice(0, 1) : small.splice(0, 2);
          // The gap between two small ones moves from side to side, so it never lines up down the page.
          const lean = count === 2 && pairs++ % 2 === 0 ? [56, 44] : [44, 56];
          return (
            <View key={r} style={{ flexDirection: 'row', gap: 10 }}>
              {names.map((name, i) => <Tile color={TEAS[[2, 4, 6, 0, 1, 5, 3][at++ % 7]!]!} data={data} key={name} name={name} onPress={() => onOpen(name)} share={count === 1 ? 100 : lean[i]!} />)}
            </View>
          );
        })}
      </View>
    </View>
  );
}

function Tile({ data, name, color, share, onPress }: { data: Data; name: string; color: string; /** How much of its row it takes. */ share: number; onPress(): void }) {
  const rows = ranked(data.items, name);
  const best = rows[0]!;
  const wide = share === 100;
  const photos = [...new Set(rows.flatMap((r) => (r.photo ? [r.photo] : [])))].slice(0, wide ? 2 : 1);
  return (
    <View style={{ flex: share }}>
      <Squish button onPress={onPress} style={[s.card, { backgroundColor: color, height: wide ? 172 : 184 }]}>
        <View style={{ alignItems: 'center', flexDirection: 'row', gap: 8 }}><Icon name={sortOf(name).icon} size={19} color={colors.paperInk} /><Text adjustsFontSizeToFit minimumFontScale={0.75} numberOfLines={1} style={s.list}>{name}</Text></View>
        {photos.map((id, n) => <Pic id={id} key={id} style={[s.snap, wide ? { bottom: n ? 24 : 44, height: 114, right: n ? 20 : 116, width: 114 } : { bottom: 52, right: 14 }, { transform: [{ rotate: n ? '8deg' : '-6deg' }] }]} />)}
        <View style={{ gap: 1, marginTop: 'auto' }}><Text style={s.count}>{rows.length}</Text><Text numberOfLines={1} style={s.best}>{scoreOf(best) === null ? '' : `${points(scoreOf(best)!)}  `}{best.title}</Text></View>
      </Squish>
    </View>
  );
}

const Faces = ({ item }: { item: Item }) => (
  <View style={{ flexDirection: 'row' }}>{item.ratings.slice(0, 4).map((r, i) => <View key={r.by} style={{ marginLeft: i ? -6 : 0 }}><Who id={r.by} size={22} /></View>)}</View>
);

const s = StyleSheet.create({
  shelf: { gap: 10, paddingHorizontal: 14, paddingTop: 4 },
  card: { borderRadius: 28, overflow: 'hidden', padding: 18 },
  list: { color: colors.paperInk, flexShrink: 1, fontSize: 19, fontWeight: '700', letterSpacing: -0.4 },
  count: { color: colors.paperInk, fontSize: 60, fontVariant: ['tabular-nums'], fontWeight: '800', letterSpacing: -3, lineHeight: 62 },
  best: { color: colors.onPaper, fontSize: 14, fontWeight: '600' },
  snap: { borderColor: '#ffffff', borderRadius: 16, borderWidth: 3, height: 72, position: 'absolute', width: 72 },
  top: { borderRadius: 28, justifyContent: 'flex-end', marginHorizontal: 14, overflow: 'hidden', padding: 20 },
  name: { color: colors.paperInk, fontSize: 30, fontWeight: '700', letterSpacing: -0.9, lineHeight: 33 },
  sticker: { backgroundColor: '#ffffff', borderRadius: 22, overflow: 'hidden', paddingHorizontal: 14, paddingVertical: 8, transform: [{ rotate: '6deg' }] },
  white: { color: '#ffffff' },
  tile: { borderRadius: 16, height: 62, width: 62 },
  blank: { alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
});
