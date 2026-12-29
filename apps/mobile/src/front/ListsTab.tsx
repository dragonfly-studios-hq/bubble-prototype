// Every list as a colored tile, and inside one, everything on it ranked by what everyone thought.
import { Pressable, ScrollView, StyleSheet, Text, useColorScheme, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { Pops, Squish, useCardLook } from '@/looks/cardLook';
import { Paper } from '@/looks/Paper';
import { colors } from '@/theme';
import { Icon } from '@/ui/Icon';
import { Pic, TEAS, Who, type Room } from './parts';
import { sortOf } from './read';
import { Chip, None, t, useGo } from './shared';
import { ME, names, ranked, scoreText, type Data, type Item } from './store';

const SAVED = 'Saved';
export function ListsTab({ data, room, list, onList }: { data: Data; room: Room; list: string | null; onList(list: string | null): void }) {
  const { go } = useGo();
  const look = useCardLook();
  const sizes = new Map<string, number>();
  data.items.forEach((i) => sizes.set(i.list, (sizes.get(i.list) ?? 0) + 1));
  const lists = [...sizes.keys()].sort((a, b) => sizes.get(b)! - sizes.get(a)!);
  const saved = data.items.filter((i) => i.want.includes(ME));
  const open = list && (lists.includes(list) || (list === SAVED && saved.length > 0)) ? list : null;
  if (lists.length === 0) return <None title="No lists yet" text="Recommend a film, a restaurant, a doctor, anything. The right list starts by itself." />;
  if (!open) return <Shelf data={data} lists={lists} onOpen={onList} saved={saved.length} />;
  const rows = open === SAVED ? saved : ranked(data.items, open);
  const candy = look === 'candy' && !rows[0]?.photo;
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
        {first.photo ? <><Pic id={first.photo} style={StyleSheet.absoluteFill} /><LinearGradient colors={['rgba(14,11,17,0)', 'rgba(14,11,17,0.82)']} locations={[0.35, 1]} style={StyleSheet.absoluteFill} /></> : <Paper bubble={room} kind="list" />}
        <View style={{ alignItems: 'flex-end', flexDirection: 'row', gap: 14 }}>
          <View style={{ flex: 1, gap: 8 }}>
            <Text style={[s.name, first.photo ? s.white : null]}>{first.title}</Text>
            <View style={{ alignItems: 'center', flexDirection: 'row', gap: 8 }}><Faces item={first} /><Text numberOfLines={1} style={[t.when, { color: first.photo ? 'rgba(255,255,255,0.88)' : colors.onPaper, flex: 1 }]}>{names(first.ratings.map((r) => r.by))}</Text></View>
          </View>
          <Text style={[t.huge, first.photo ? s.white : null, candy && s.sticker]}>{scoreText(first)}</Text>
        </View>
        {first.photo ? null : <Pops spot="high" seed={first.id} />}
      </Squish>
      <View style={{ paddingHorizontal: 16 }}>
        {rest.map((item, i) => (
          <Pressable accessibilityRole="button" key={item.id} onPress={() => show(item.id)} style={[t.row, i > 0 && t.rule, { paddingVertical: 11 }]}>
            {item.photo ? <Pic id={item.photo} style={s.tile} /> : <View style={[s.tile, s.blank]}><Paper bubble={room} kind="list" /><Icon name={sortOf(item.list).icon} size={22} color={colors.ink} /></View>}
            <View style={{ flex: 1, gap: 5 }}><Text numberOfLines={2} style={t.thing}>{item.title}</Text><Faces item={item} /></View>
            <Text style={s.score}>{scoreText(item)}</Text>
          </Pressable>
        ))}
      </View>
    </View>
  );
}

/** Every list at a glance, as big colored tiles. */
function Shelf({ data, lists, saved, onOpen }: { data: Data; lists: string[]; saved: number; onOpen(list: string): void }) {
  const mode = useColorScheme() === 'dark' ? 1 : 0;
  const pictured = (name: string) => Number(data.items.some((i) => i.list === name && i.photo));
  const shown = [...lists].sort((a, b) => pictured(b) - pictured(a));
  return (
    <View style={{ gap: 14 }}>
      {saved > 0 ? <View style={{ flexDirection: 'row', paddingHorizontal: 16 }}><Chip icon="bookmark" label={`${SAVED} (${saved})`} on={false} onPress={() => onOpen(SAVED)} /></View> : null}
      <View style={s.shelf}>
        {shown.map((name, i) => {
          const rows = ranked(data.items, name);
          const best = rows[0]!;
          const photos = [...new Set(rows.flatMap((r) => (r.photo ? [r.photo] : [])))].slice(0, 2);
          const wide = lists.length % 2 === 1 && i === 0;
          const color = TEAS[(mode ? [2, 4, 3, 1, 0, 5, 6] : [2, 4, 6, 0, 1, 5, 3])[i % 7]!]![mode];
          return (
            <View key={name} style={{ width: wide ? '100%' : '48%' }}>
              <Squish button onPress={() => onOpen(name)} style={[s.card, { backgroundColor: color, height: wide ? 196 : 232 }]}>
                <View style={{ alignItems: 'center', flexDirection: 'row', gap: 8 }}><Icon name={sortOf(name).icon} size={19} color={colors.ink} /><Text numberOfLines={1} style={s.list}>{name}</Text></View>
                {photos.map((id, n) => <Pic id={id} key={id} style={[s.snap, wide ? { height: 128, width: 128 } : null, { bottom: wide ? (n ? 22 : 40) : n ? 66 : 84, right: wide ? (n ? 22 : 128) : n ? -14 : 40, transform: [{ rotate: n ? '9deg' : '-6deg' }] }]} />)}
                <View style={{ gap: 1, marginTop: 'auto' }}><Text style={s.count}>{rows.length}</Text><Text numberOfLines={1} style={s.best}>{scoreText(best)}  {best.title}</Text></View>
              </Squish>
            </View>
          );
        })}
      </View>
    </View>
  );
}

const Faces = ({ item }: { item: Item }) => (
  <View style={{ flexDirection: 'row' }}>{item.ratings.slice(0, 4).map((r, i) => <View key={r.by} style={{ marginLeft: i ? -6 : 0 }}><Who id={r.by} size={22} /></View>)}</View>
);

const s = StyleSheet.create({
  shelf: { flexDirection: 'row', flexWrap: 'wrap', gap: 12, justifyContent: 'space-between', paddingHorizontal: 14, paddingTop: 4 },
  card: { borderRadius: 28, overflow: 'hidden', padding: 18 },
  list: { color: colors.ink, flexShrink: 1, fontSize: 19, fontWeight: '700', letterSpacing: -0.4 },
  count: { color: colors.ink, fontSize: 60, fontVariant: ['tabular-nums'], fontWeight: '800', letterSpacing: -3, lineHeight: 62 },
  best: { color: colors.onPaper, fontSize: 14, fontWeight: '600' },
  snap: { borderColor: '#ffffff', borderRadius: 16, borderWidth: 3, height: 84, position: 'absolute', width: 84 },
  top: { borderRadius: 28, justifyContent: 'flex-end', marginHorizontal: 14, overflow: 'hidden', padding: 20 },
  name: { color: colors.ink, fontSize: 30, fontWeight: '700', letterSpacing: -0.9, lineHeight: 33 },
  sticker: { backgroundColor: '#ffffff', borderRadius: 22, color: '#17131b', overflow: 'hidden', paddingHorizontal: 14, paddingVertical: 8, transform: [{ rotate: '6deg' }] },
  white: { color: '#ffffff' },
  tile: { borderRadius: 16, height: 62, width: 62 },
  blank: { alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  score: { color: colors.ink, fontSize: 24, fontVariant: ['tabular-nums'], fontWeight: '700', letterSpacing: -0.6 },
});
