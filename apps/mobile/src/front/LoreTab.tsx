// What the bubble keeps: albums, the lines nobody will let go of, and who holds which title.
import { Image } from 'expo-image';
import { use } from 'react';
import { Alert, Pressable, StyleSheet, Text, View } from 'react-native';
import { filmOf, steady } from '@/looks/looks';
import { Drift } from '@/looks/Drift';
import { Pops, Squish, useCardLook } from '@/looks/cardLook';
import { Paper } from '@/looks/Paper';
import { colors } from '@/theme';
import { Icon } from '@/ui/Icon';
import { Report } from './Cards';
import { Pic, Who, type Room } from './parts';
import { menu, None, t, useGo } from './shared';
import { ME, nameOf, names, removeLine, stills, titlesOf, type Album, type Data, type Line } from './store';

const countOf = (album: Album) => {
  const count = album.photos.length;
  if (count === 0) return 'No photos yet';
  const what = album.photos.some((p) => p.contentType === 'video/mp4') ? 'photos and videos' : count === 1 ? 'photo' : 'photos';
  return `${count} ${what} from ${names([...new Set(album.photos.map((p) => p.by))])}`;
};

export function LoreTab({ data, room, onNewAlbum }: { data: Data; room: Room; onNewAlbum(): void }) {
  const { go } = useGo();
  const titles = titlesOf(data);
  const all = [...data.albums.map((album) => ({ at: album.at, album, line: null })), ...data.lines.map((line) => ({ at: line.at, album: null, line }))].sort((a, b) => b.at - a.at);
  if (all.length === 0) return <None title="Nothing legendary yet" text="Start an album, or write down the line everyone keeps repeating." action="Start an album" onAction={onNewAlbum} />;
  // The page opens on a memory: the newest line, or night with photos in it. The titles sit under that.
  const newest = all.find(({ album }) => !album || album.photos.length > 0) ?? all[0]!;
  const rest = all.filter((one) => one !== newest);
  const draw = ({ album, line }: (typeof all)[number]) =>
    line ? <Quote key={line.id} line={line} room={room} /> : <Night album={album!} key={album!.id} onPress={() => go({ s: 'album', x: album!.id })} />;
  return (
    <View style={{ gap: 18, paddingHorizontal: 14, paddingTop: 6 }}>
      {draw(newest)}
      {titles.length > 0 ? (
        <View style={s.titles}>
          {titles.map((title) => (
            <Pressable accessibilityLabel={`${title.name}: ${nameOf(title.who)}`} accessibilityRole="button" key={title.name} onPress={() => Alert.alert(`${nameOf(title.who)}: ${title.name}`, `${title.why}. Titles move by themselves when somebody overtakes.`)} style={s.title}>
              <Who id={title.who} size={52} /><Text style={s.titleName}>{title.name}</Text><Text style={t.when}>{nameOf(title.who)}</Text>
            </Pressable>
          ))}
        </View>
      ) : null}
      {rest.map(draw)}
      <Pressable accessibilityRole="button" onPress={onNewAlbum} style={[t.row, { justifyContent: 'center' }]}><Icon name="photo.on.rectangle" size={19} color={colors.ink} /><Text style={t.name}>Start an album</Text></Pressable>
    </View>
  );
}

/** An album: its photos in bubbles, its name, and who they are from. */
function Night({ album, onPress }: { album: Album; onPress(): void }) {
  const ids = stills(album.photos);
  return (
    <Pressable accessibilityLabel={`${album.title}. ${countOf(album)}`} accessibilityRole="button" onPress={onPress} style={{ gap: 6, paddingBottom: 6 }}>
      {ids.length > 0 ? <Stack ids={ids} seed={album.id} /> : <View style={s.empty}><Icon name="photo.badge.plus" size={26} color={colors.quiet} /></View>}
      <View style={{ alignItems: 'center', gap: 2 }}><Text style={[t.section, { fontSize: 24, textAlign: 'center' }]}>{album.title}</Text><Text style={t.when}>{countOf(album)}</Text></View>
    </Pressable>
  );
}

function Quote({ line, room }: { line: Line; room: Room }) {
  const look = useCardLook();
  const words = line.by ? `“${line.text}”` : line.text;
  const report = use(Report);
  const options = [
    ...(line.by === ME || line.canRemove ? [] : [{ label: 'Report', run: () => report({ words: 'lore', id: line.id }) }]),
    ...(line.canRemove ? [{ label: 'Take it out of Lore', danger: true, run: () => void removeLine(room.id, line.id) }] : []),
  ];
  return (
    <Squish button hint="Hold for more" onLongPress={() => options.length > 0 && menu(options)} style={[s.quote, look === 'candy' && { transform: [{ rotate: line.text.length % 2 ? '-1.6deg' : '1.6deg' }] }]}>
      <Paper bubble={room} kind="lore" />
      <Text style={[s.words, { fontSize: words.length > 70 ? 23 : 30 }]}>{words}</Text>
      <View style={{ alignItems: 'center', flexDirection: 'row', gap: 8 }}>
        {line.by ? <Who id={line.by} size={24} /> : null}
        <Text style={[t.said, { color: colors.onPaper }, look === 'pop' && { maxWidth: '72%' }]}>{line.by ? <Text style={{ color: colors.ink, fontWeight: '700' }}>{nameOf(line.by)}{line.story ? '. ' : ''}</Text> : null}{line.story}</Text>
      </View>
      <Pops seed={line.id} />
    </Squish>
  );
}

type Spot = readonly [left: number, top: number, size: number];
/** Ways to float one to five photos, each about as wide as the page. An album keeps the one it gets. */
const WAYS: Record<number, Spot[][]> = {
  1: [[[92, 0, 186]]],
  2: [[[46, 0, 172], [212, 40, 128]], [[34, 46, 122], [150, 0, 178]]],
  3: [[[96, 0, 178], [4, 74, 128], [250, 88, 116]], [[14, 0, 150], [150, 58, 138], [276, 6, 92]]],
  4: [[[8, 6, 116], [106, 60, 138], [228, 0, 122], [302, 104, 66]], [[116, 0, 150], [6, 28, 112], [252, 24, 112], [86, 128, 76]]],
  5: [[[104, 0, 150], [2, 22, 108], [252, 12, 104], [62, 122, 80], [230, 108, 92]], [[6, 0, 112], [104, 44, 132], [224, 0, 100], [284, 88, 84], [40, 108, 74]]],
};
const WIDE = 370;
function Stack({ ids, seed }: { ids: string[]; seed: string }) {
  const turn = steady(seed);
  const shown = ids.slice(0, 5);
  const ways = WAYS[shown.length]!;
  const way = ways[turn % ways.length]!;
  // Half of them are drawn the other way round, so no two neighbors look the same.
  const flip = Math.floor(turn / 2) % 2 === 1;
  return (
    <View style={{ alignSelf: 'center', height: Math.max(...way.map(([, top, size]) => top + size)) + 4, width: WIDE }}>
      {way.map(([left, top, size], i) => (
        <Drift key={shown[i]} turn={i} style={{ height: size, left: flip ? WIDE - left - size : left, position: 'absolute', top, width: size }}>
          <Pic id={shown[i]!} style={{ borderRadius: size, bottom: '4%', left: '4%', position: 'absolute', right: '4%', top: '4%' }} />
          <Image source={filmOf(`${seed}${i}`)} style={StyleSheet.absoluteFill} />
        </Drift>
      ))}
    </View>
  );
}

const s = StyleSheet.create({
  titles: { flexDirection: 'row', paddingBottom: 6 },
  title: { alignItems: 'center', flex: 1, gap: 3 },
  titleName: { color: colors.ink, fontSize: 15, fontWeight: '700', paddingTop: 5 },
  words: { color: colors.ink, fontWeight: '800', letterSpacing: -0.9 },
  empty: { alignItems: 'center', alignSelf: 'center', backgroundColor: colors.wash, borderRadius: 60, height: 120, justifyContent: 'center', width: 120 },
  quote: { borderRadius: 26, gap: 16, justifyContent: 'space-between', minHeight: 150, overflow: 'hidden', padding: 22 },
});
