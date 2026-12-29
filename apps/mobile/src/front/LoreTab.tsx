// What the bubble keeps: a shared album for each thing it did together.
import { Image } from 'expo-image';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { filmOf, steady } from '@/looks/looks';
import { Drift } from '@/looks/Drift';
import { colors } from '@/theme';
import { Icon } from '@/ui/Icon';
import { Pic } from './parts';
import { None, t, useGo } from './shared';
import { names, stills, type Album, type Data } from './store';

const countOf = (album: Album) => {
  const count = album.photos.length;
  if (count === 0) return 'No photos yet';
  const what = album.photos.some((p) => p.contentType === 'video/mp4') ? 'photos and videos' : count === 1 ? 'photo' : 'photos';
  return `${count} ${what} from ${names([...new Set(album.photos.map((p) => p.by))])}`;
};

export function LoreTab({ data, onNewAlbum }: { data: Data; onNewAlbum(): void }) {
  const { go } = useGo();
  if (data.albums.length === 0) return <None title="No albums yet" text="Every plan gets a shared album once it starts. You can start one for anything else too." action="Start an album" onAction={onNewAlbum} />;
  // It opens on the newest night with photos in it.
  const sorted = [...data.albums].sort((a, b) => b.at - a.at);
  const newest = sorted.find((album) => album.photos.length > 0) ?? sorted[0]!;
  return (
    <View style={{ gap: 18, paddingHorizontal: 14, paddingTop: 6 }}>
      {[newest, ...sorted.filter((album) => album !== newest)].map((album) => <Night album={album} key={album.id} onPress={() => go({ s: 'album', x: album.id })} />)}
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
  empty: { alignItems: 'center', alignSelf: 'center', backgroundColor: colors.wash, borderRadius: 60, height: 120, justifyContent: 'center', width: 120 },
});
