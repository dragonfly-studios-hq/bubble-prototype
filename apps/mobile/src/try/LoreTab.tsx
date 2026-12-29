// TRIAL: what the bubble keeps: albums, the lines nobody will let go of, and who holds which title.
import { Image } from 'expo-image';
import { Alert, Pressable, StyleSheet, Text, View } from 'react-native';
import { filmOf, nameFont } from '@/looks/looks';
import { Drift } from '@/looks/Drift';
import { Pops, Squish, useCardLook } from '@/looks/cardLook';
import { Paper } from '@/looks/Paper';
import { colors } from '@/theme';
import { Icon } from '@/ui/Icon';
import { Photos } from './Cards';
import { Pic, Who, type Room } from './parts';
import { menu, None, t, useGo } from './shared';
import { change, names, titlesOf, type Album, type Data, type Line } from './store';

const dayOf = (at: number) => new Date(at).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
const countOf = (album: Album) => (album.photos.length === 0 ? 'No photos yet' : `${album.photos.length} ${album.photos.length === 1 ? 'photo' : 'photos'} from ${names([...new Set(album.photos.map((p) => p.by))])}`);

export function LoreTab({ data, room, onNewAlbum }: { data: Data; room: Room; onNewAlbum(): void }) {
  const { go } = useGo();
  const albums = [...data.albums].sort((a, b) => b.at - a.at);
  const lead = albums.find((a) => a.photos.length >= 3);
  const rest = [...albums.filter((a) => a !== lead).map((album) => ({ at: album.at, album, line: null })), ...data.lines.map((line) => ({ at: line.at, album: null, line }))].sort((a, b) => b.at - a.at);
  const titles = titlesOf(data);
  if (albums.length + data.lines.length === 0) return <None title="Nothing legendary yet" text="Start an album, or write down the line everyone keeps repeating." />;
  return (
    <View style={{ gap: 18, paddingHorizontal: 14, paddingTop: 6 }}>
      {lead ? (
        <Pressable accessibilityRole="button" onPress={() => go({ s: 'album', x: lead.id })} style={{ gap: 6, paddingBottom: 6 }}>
          <Stack ids={lead.photos.slice(0, 3).map((p) => p.src)} seed={lead.id} />
          <View style={{ alignItems: 'center', gap: 2 }}><Text style={t.big}>{lead.title}</Text><Text style={t.when}>{countOf(lead)}</Text></View>
        </Pressable>
      ) : null}
      {titles.length > 0 ? (
        <View style={s.titles}>
          {titles.map((title) => (
            <Pressable accessibilityLabel={`${title.name}: ${title.who}`} accessibilityRole="button" key={title.name} onPress={() => Alert.alert(`${title.who}: ${title.name}`, `${title.why}. Titles move by themselves when somebody overtakes.`)} style={s.title}>
              <Who name={title.who} size={52} /><Text style={s.titleName}>{title.name}</Text><Text style={t.when}>{title.who}</Text>
            </Pressable>
          ))}
        </View>
      ) : null}
      {rest.map(({ album, line }) =>
        line ? <Quote key={line.id} line={line} room={room} /> : (
          <Pressable accessibilityRole="button" key={album!.id} onPress={() => go({ s: 'album', x: album!.id })} style={{ gap: 10 }}>
            {album!.photos.length > 0 ? <Photos ids={album!.photos.map((p) => p.src)} /> : null}
            <View style={[t.row, { minHeight: 0, paddingHorizontal: 6, paddingVertical: 0 }]}><View style={{ flex: 1, gap: 2 }}><Text style={t.section}>{album!.title}</Text><Text style={t.when}>{dayOf(album!.at)} · {countOf(album!)}</Text></View></View>
          </Pressable>
        ),
      )}
      <Pressable accessibilityRole="button" onPress={onNewAlbum} style={[t.row, { justifyContent: 'center' }]}><Icon name="photo.on.rectangle" size={19} color={colors.ink} /><Text style={t.name}>Start an album</Text></Pressable>
    </View>
  );
}

function Quote({ line, room }: { line: Line; room: Room }) {
  const look = useCardLook();
  const words = line.by ? `“${line.text}”` : line.text;
  const remove = () => menu([{ label: 'Take it out of Lore', danger: true, run: () => change(room.id, (d) => ({ ...d, lines: d.lines.filter((l) => l.id !== line.id) })) }]);
  return (
    <Squish button hint="Hold to take it out" onLongPress={remove} style={[s.quote, look === 'candy' && { transform: [{ rotate: line.text.length % 2 ? '-1.6deg' : '1.6deg' }] }]}>
      <Paper bubble={room} kind="lore" />
      <Text style={[{ color: colors.ink }, nameFont('classic', words.length > 70 ? 24 : 32)]}>{words}</Text>
      <View style={{ alignItems: 'center', flexDirection: 'row', gap: 8 }}>
        {line.by ? <Who name={line.by} size={24} /> : null}
        <Text style={[t.said, { color: colors.onPaper }, look === 'pop' && { maxWidth: '72%' }]}>{line.by ? <Text style={{ color: colors.ink, fontWeight: '700' }}>{line.by}{line.story ? '. ' : ''}</Text> : null}{line.story}</Text>
      </View>
      <Pops seed={line.id} />
    </Squish>
  );
}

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

const s = StyleSheet.create({
  titles: { flexDirection: 'row', paddingBottom: 6 },
  title: { alignItems: 'center', flex: 1, gap: 3 },
  titleName: { color: colors.ink, fontSize: 15, fontWeight: '700', paddingTop: 5 },
  quote: { borderRadius: 26, gap: 16, justifyContent: 'space-between', minHeight: 150, overflow: 'hidden', padding: 22 },
});
