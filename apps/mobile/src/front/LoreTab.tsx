// What the bubble keeps: a shared album for each thing it did together.
import { Image } from 'expo-image';
import { Pressable, StyleSheet, Text, useColorScheme, View } from 'react-native';
import { filmOf } from '@/looks/looks';
import { colors } from '@/theme';
import { Icon } from '@/ui/Icon';
import { Glass } from './Glass';
import { Pic, Who } from './parts';
import { None, useGo } from './shared';
import { names, stills, type Album, type Data } from './store';

const countOf = (album: Album) => {
  const count = album.photos.length;
  if (count === 0) return 'Add the first photos';
  return `${count} ${album.photos.some((p) => p.contentType === 'video/mp4') ? 'photos and videos' : count === 1 ? 'photo' : 'photos'}`;
};

export function LoreTab({ data, onNewAlbum }: { data: Data; onNewAlbum(): void }) {
  const { go } = useGo();
  if (data.albums.length === 0) return <None title="No albums yet" text="Every plan gets a shared album once it starts. You can start one for anything else too." action="Start an album" onAction={onNewAlbum} />;
  // It opens on the newest night with photos in it.
  const sorted = [...data.albums].sort((a, b) => b.at - a.at);
  const newest = sorted.find((album) => album.photos.length > 0) ?? sorted[0]!;
  return (
    <View style={{ gap: 14, paddingHorizontal: 14, paddingTop: 4 }}>
      {[newest, ...sorted.filter((album) => album !== newest)].map((album) => <AlbumCard album={album} key={album.id} onPress={() => go({ s: 'album', x: album.id })} />)}
    </View>
  );
}

/** One shared album under clear glass, lit by a little of its own first photo: what it was, who added to it, and up to three photos in bubbles. */
function AlbumCard({ album, onPress }: { album: Album; onPress(): void }) {
  const dark = useColorScheme() === 'dark';
  const ids = stills(album.photos).slice(0, 3);
  const people = [...new Set(album.photos.map((p) => p.by))];
  const day = new Date(album.at).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
  // The first photo is the big one, in the middle when there are three.
  const row = ids.length === 3 ? [ids[1]!, ids[0]!, ids[2]!] : ids;
  return (
    <View>
      {ids[0] ? <View pointerEvents="none" style={[s.glow, { opacity: dark ? 0.17 : 0.3 }]}><Pic blur={60} id={ids[0]} style={StyleSheet.absoluteFill} /></View> : null}
      <Glass clear press style={s.card}>
        <Pressable accessibilityHint={people.length > 0 ? `Shared album from ${names(people)}` : 'Shared album'} accessibilityRole="button" onPress={onPress} style={s.inside}>
      <View style={s.head}>
        <View style={{ flex: 1, gap: 3 }}>
          <Text numberOfLines={2} style={s.title}>{album.title}</Text>
          <Text style={s.count}>{day} · {countOf(album)}</Text>
        </View>
        {people.length === 0 ? <View style={s.empty}><Icon name="photo.badge.plus" size={21} color={colors.ink} /></View> : null}
        <View style={{ flexDirection: 'row' }}>{people.slice(0, 4).map((id, i) => <View key={id} style={{ marginLeft: i ? -7 : 0 }}><Who id={id} size={26} /></View>)}</View>
      </View>
      {ids.length > 0 ? (
        <View style={s.row}>
          {row.map((id, i) => {
            const size = id === ids[0] ? 148 : 106;
            return (
              <View key={id} style={{ height: size, marginLeft: i ? -5 : 0, width: size }}>
                <Pic id={id} style={{ borderRadius: size, bottom: '4%', left: '4%', position: 'absolute', right: '4%', top: '4%' }} />
                <Image source={filmOf(id)} style={StyleSheet.absoluteFill} />
              </View>
            );
          })}
        </View>
      ) : null}
        </Pressable>
      </Glass>
    </View>
  );
}

const s = StyleSheet.create({
  card: { borderCurve: 'continuous', borderRadius: 32 },
  glow: { ...StyleSheet.absoluteFill, borderCurve: 'continuous', borderRadius: 32, overflow: 'hidden' },
  inside: { gap: 16, padding: 18 },
  head: { alignItems: 'flex-start', flexDirection: 'row', gap: 12 },
  title: { color: colors.ink, fontSize: 21, fontWeight: '600', letterSpacing: -0.5, lineHeight: 26 },
  count: { color: colors.ink, fontSize: 14, opacity: 0.8 },
  row: { alignItems: 'center', flexDirection: 'row', justifyContent: 'center' },
  empty: { alignItems: 'center', backgroundColor: colors.wash, borderRadius: 22, height: 44, justifyContent: 'center', width: 44 },
});
