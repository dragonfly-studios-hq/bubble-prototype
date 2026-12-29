// TRIAL: one list at a time, ranked by what everyone thought.
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { Pops, Squish, useCardLook } from '@/looks/cardLook';
import { Paper } from '@/looks/Paper';
import { colors } from '@/theme';
import { Icon } from '@/ui/Icon';
import { Pic, Who, type Room } from './parts';
import { sortOf } from './read';
import { Chip, None, t, useGo } from './shared';
import { ME, names, ranked, scoreOf, type Data, type Item } from './store';

const SAVED = 'Saved';
export function ListsTab({ data, room, list, onList }: { data: Data; room: Room; list: string | null; onList(list: string): void }) {
  const { go } = useGo();
  const look = useCardLook();
  const sizes = new Map<string, number>();
  data.items.forEach((i) => sizes.set(i.list, (sizes.get(i.list) ?? 0) + 1));
  const lists = [...sizes.keys()].sort((a, b) => sizes.get(b)! - sizes.get(a)!);
  const saved = data.items.filter((i) => i.want.includes(ME));
  const open = list && (lists.includes(list) || (list === SAVED && saved.length > 0)) ? list : lists[0];
  if (!open) return <None title="No lists yet" text="Recommend a film, a restaurant, a doctor, anything. The right list starts by itself." />;
  const rows = open === SAVED ? saved : ranked(data.items, open);
  const candy = look === 'candy' && !rows[0]?.photo;
  const [first, ...rest] = rows as [Item, ...Item[]];
  const show = (id: string) => go({ s: 'item', x: id });
  return (
    <View style={{ gap: 16, paddingTop: 2 }}>
      <ScrollView contentContainerStyle={{ gap: 8, paddingHorizontal: 16 }} horizontal showsHorizontalScrollIndicator={false}>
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
          <Text style={[t.huge, first.photo ? s.white : null, candy && s.sticker]}>{(scoreOf(first) ?? 0).toFixed(1)}</Text>
        </View>
        {first.photo ? null : <Pops spot="high" seed={first.id} />}
      </Squish>
      <View style={{ paddingHorizontal: 16 }}>
        {rest.map((item, i) => (
          <Pressable accessibilityRole="button" key={item.id} onPress={() => show(item.id)} style={[t.row, i > 0 && t.rule, { paddingVertical: 11 }]}>
            {item.photo ? <Pic id={item.photo} style={s.tile} /> : <View style={[s.tile, s.blank]}><Paper bubble={room} kind="list" /><Icon name={sortOf(item.list).icon} size={22} color={colors.ink} /></View>}
            <View style={{ flex: 1, gap: 5 }}><Text numberOfLines={2} style={t.thing}>{item.title}</Text><Faces item={item} /></View>
            <Text style={s.score}>{(scoreOf(item) ?? 0).toFixed(1)}</Text>
          </Pressable>
        ))}
      </View>
    </View>
  );
}

const Faces = ({ item }: { item: Item }) => (
  <View style={{ flexDirection: 'row' }}>{item.ratings.slice(0, 4).map((r, i) => <View key={r.by} style={{ marginLeft: i ? -6 : 0 }}><Who name={r.by} size={22} /></View>)}</View>
);

const s = StyleSheet.create({
  top: { borderRadius: 28, justifyContent: 'flex-end', marginHorizontal: 14, overflow: 'hidden', padding: 20 },
  name: { color: colors.ink, fontSize: 30, fontWeight: '700', letterSpacing: -0.9, lineHeight: 33 },
  sticker: { backgroundColor: '#ffffff', borderRadius: 22, color: '#17131b', overflow: 'hidden', paddingHorizontal: 14, paddingVertical: 8, transform: [{ rotate: '6deg' }] },
  white: { color: '#ffffff' },
  tile: { borderRadius: 16, height: 62, width: 62 },
  blank: { alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  score: { color: colors.ink, fontSize: 24, fontVariant: ['tabular-nums'], fontWeight: '700', letterSpacing: -0.6 },
});
