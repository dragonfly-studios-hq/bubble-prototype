// What the bubble keeps: a shared album for each thing it did together.
import { Image } from 'expo-image';
import { StyleSheet, Text, View } from 'react-native';
import { filmOf } from '@/looks/looks';
import { Squish } from '@/looks/cardLook';
import { colors } from '@/theme';
import { Icon } from '@/ui/Icon';
import { Pic, TEAS, Who } from './parts';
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
  // Counted from the oldest, so an album keeps its color when a new one comes.
  const colorOf = (album: Album) => TEAS[(sorted.length - 1 - sorted.indexOf(album)) % TEAS.length]!;
  return (
    <View style={{ gap: 14, paddingHorizontal: 14, paddingTop: 4 }}>
      {[newest, ...sorted.filter((album) => album !== newest)].map((album) => <AlbumCard album={album} color={colorOf(album)} key={album.id} onPress={() => go({ s: 'album', x: album.id })} />)}
    </View>
  );
}

/** One shared album: what it was, who added to it, and up to three of its photos in bubbles. */
function AlbumCard({ album, color, onPress }: { album: Album; color: string; onPress(): void }) {
  const ids = stills(album.photos).slice(0, 3);
  const people = [...new Set(album.photos.map((p) => p.by))];
  const day = new Date(album.at).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
  // The first photo is the big one, in the middle when there are three.
  const row = ids.length === 3 ? [ids[1]!, ids[0]!, ids[2]!] : ids;
  return (
    <Squish button hint={people.length > 0 ? `Shared album from ${names(people)}` : 'Shared album'} onPress={onPress} style={[s.card, { backgroundColor: color }]}>
      <View style={s.head}>
        <View style={{ flex: 1, gap: 3 }}>
          <Text numberOfLines={2} style={s.title}>{album.title}</Text>
          <Text style={s.count}>{day} · {countOf(album)}</Text>
        </View>
        {people.length === 0 ? <View style={s.empty}><Icon name="photo.badge.plus" size={21} color={colors.paperInk} /></View> : null}
        <View style={{ flexDirection: 'row' }}>{people.slice(0, 4).map((id, i) => <View key={id} style={{ marginLeft: i ? -8 : 0 }}><Who id={id} size={30} /></View>)}</View>
      </View>
      {ids.length > 0 ? (
        <View style={s.row}>
          {row.map((id, i) => {
            const size = id === ids[0] ? 142 : 104;
            return (
              <View key={id} style={{ height: size, marginLeft: i ? -5 : 0, width: size }}>
                <Pic id={id} style={{ borderRadius: size, bottom: '4%', left: '4%', position: 'absolute', right: '4%', top: '4%' }} />
                <Image source={filmOf(id)} style={StyleSheet.absoluteFill} />
              </View>
            );
          })}
        </View>
      ) : null}
    </Squish>
  );
}

const s = StyleSheet.create({
  card: { borderCurve: 'continuous', borderRadius: 28, gap: 14, overflow: 'hidden', padding: 18 },
  head: { alignItems: 'flex-start', flexDirection: 'row', gap: 12 },
  title: { color: colors.paperInk, fontSize: 24, fontWeight: '700', letterSpacing: -0.7, lineHeight: 28 },
  count: { color: colors.onPaper, fontSize: 15, fontWeight: '500' },
  row: { alignItems: 'center', flexDirection: 'row', justifyContent: 'center' },
  empty: { alignItems: 'center', backgroundColor: 'rgba(23,19,27,0.08)', borderRadius: 24, height: 48, justifyContent: 'center', width: 48 },
});
