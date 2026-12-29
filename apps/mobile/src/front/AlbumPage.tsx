// A shared album for one trip or night. Everyone drops in what they took.
import { useState } from 'react';
import { Alert, Modal, Pressable, ScrollView, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useAddToAlbum } from '@/albums/useAddToAlbum';
import { nameFont } from '@/looks/looks';
import { VideoStage } from '@/media/MediaViewer';
import { colors } from '@/theme';
import { Icon } from '@/ui/Icon';
import { GlassButton } from './Glass';
import { Page, Pic, Tap, Who, type Room } from './parts';
import { Back, None, t, useGo } from './shared';
import { load, ME, nameOf, removePhoto, renameAlbum, useData, type Photo } from './store';

const isVideo = (photo: Photo) => photo.contentType === 'video/mp4';

export function AlbumPage({ room, id }: { room: Room; id: string }) {
  const inset = useSafeAreaInsets();
  const { back } = useGo();
  const [only, setOnly] = useState<string | null>(null);
  const [open, setOpen] = useState<number | null>(null);
  const album = useData(room.id).albums.find((a) => a.id === id);
  const adding = useAddToAlbum(id, room.id, () => load(room.id));
  if (!album) return <Page theme={room.theme}><View style={{ paddingHorizontal: 18, paddingTop: inset.top + 4 }}><Back onPress={back} /></View><None title="It’s gone" text="Somebody deleted this album." /></Page>;
  const people = [...new Set(album.photos.map((p) => p.by))];
  const who = only && people.includes(only) ? only : null;
  const shown = who ? album.photos.filter((p) => p.by === who) : album.photos;
  const rename = () => Alert.prompt('Name this album', undefined, (name) => name.trim() && void renameAlbum(room.id, id, name.trim().slice(0, 120)), 'plain-text', album.title);
  const word = shown.some(isVideo) ? 'photos and videos' : shown.length === 1 ? 'photo' : 'photos';
  const busy = adding.progress ? `Adding ${Math.min(adding.progress.sent + 1, adding.progress.total)} of ${adding.progress.total}` : null;
  return (
    <Page theme={room.theme}>
      <ScrollView contentContainerStyle={{ paddingBottom: 130, paddingTop: inset.top + 4 }} showsVerticalScrollIndicator={false}>
        <View style={{ paddingHorizontal: 18 }}><Back onPress={back} /></View>
        <View style={{ gap: 4, paddingBottom: 18, paddingHorizontal: 20 }}>
          <Pressable accessibilityHint={album.canRename ? 'Changes the name' : undefined} accessibilityRole={album.canRename ? 'button' : 'header'} disabled={!album.canRename} onPress={rename}><Text style={[{ color: colors.ink }, nameFont('poster', 44)]}>{album.title}</Text></Pressable>
          <Text style={t.when}>{new Date(album.at).toLocaleDateString('en-US', { month: 'long', day: 'numeric' })} · {shown.length} {word}{who ? ` from ${nameOf(who)}` : ''}</Text>
          {people.length > 1 ? (
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, paddingTop: 12 }}>
              {people.map((n) => <Pressable accessibilityLabel={n === ME ? 'Only yours' : `Only ${nameOf(n)}’s`} accessibilityRole="button" accessibilityState={{ selected: who === n }} key={n} onPress={() => setOnly(who === n ? null : n)} style={{ opacity: who && who !== n ? 0.35 : 1 }}><Who id={n} size={40} /></Pressable>)}
            </View>
          ) : null}
        </View>
        {shown.length === 0 ? <View style={{ marginTop: -60 }}><None title="No photos yet" text="Pick as many as you like. Everyone in the bubble can add theirs." /></View> : (
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 3 }}>
            {shown.map((p, i) => (
              <Pressable accessibilityLabel={`${isVideo(p) ? 'Video' : 'Photo'} from ${nameOf(p.by)}`} accessibilityRole="button" key={p.id} onPress={() => setOpen(i)} style={i % 4 === 0 ? { height: 270, width: '100%' } : { flexGrow: 1, height: 132, width: '32%' }}>
                {isVideo(p) ? <View style={s.video}><Icon name="play.fill" size={28} color="#ffffff" /></View> : <Pic id={p.path} style={{ flex: 1 }} />}
              </Pressable>
            ))}
          </View>
        )}
      </ScrollView>
      <View style={{ alignItems: 'center', bottom: Math.max(16, inset.bottom), gap: 10, left: 16, position: 'absolute', right: 16 }}>
        {adding.problem ? (
          <View style={s.problem}>
            <Text accessibilityRole="alert" style={[t.said, { flex: 1 }]}>{adding.problem}</Text>
            {adding.left > 0 ? <Tap label="Try again" onPress={() => void adding.retry()} /> : null}
          </View>
        ) : null}
        <GlassButton icon="plus" label={busy ?? 'Add photos'} size={52} text={busy ?? 'Add photos'} onPress={() => !busy && void adding.choose(album.photos.length)} />
      </View>
      <Viewer at={open} canRemove={album.canRename} key={open === null ? 'shut' : 'open'} onClose={() => setOpen(null)} onRemove={(photo) => { setOpen(null); void removePhoto(room.id, id, photo.id); }} photos={shown} />
    </Page>
  );
}

/** One at a time, swiping between them. */
function Viewer({ photos, at, canRemove, onClose, onRemove }: { photos: Photo[]; at: number | null; canRemove: boolean; onClose(): void; onRemove(photo: Photo): void }) {
  const { width, height } = useWindowDimensions();
  const inset = useSafeAreaInsets();
  const [page, setPage] = useState(at ?? 0);
  const now = photos[page];
  return (
    <Modal animationType="fade" onRequestClose={onClose} visible={at !== null}>
      <View style={{ backgroundColor: colors.night, flex: 1 }}>
        <ScrollView contentOffset={{ x: (at ?? 0) * width, y: 0 }} horizontal onMomentumScrollEnd={(e) => setPage(Math.round(e.nativeEvent.contentOffset.x / width))} pagingEnabled showsHorizontalScrollIndicator={false}>
          {photos.map((p, i) => (
            <View key={p.id} style={{ alignItems: 'center', height, justifyContent: 'center', width }}>
              {Math.abs(i - page) > 2 ? null : !isVideo(p) ? <Pic fit="contain" id={p.path} style={{ height, width }} /> : i === page ? <VideoStage item={p} /> : null}
            </View>
          ))}
        </ScrollView>
        <View style={[s.top, { top: inset.top + 6 }]}>
          <GlassButton dark icon="xmark" label="Close" onPress={onClose} />
          {now ? <><Who id={now.by} size={28} /><Text style={s.name}>{nameOf(now.by)}</Text></> : null}
          {now && (canRemove || now.by === ME) ? <GlassButton dark icon="trash" label="Delete this" onPress={() => Alert.alert(isVideo(now) ? 'Delete this video?' : 'Delete this photo?', 'It leaves the album for everyone.', [{ text: 'Cancel', style: 'cancel' }, { text: 'Delete', style: 'destructive', onPress: () => onRemove(now) }])} /> : null}
        </View>
      </View>
    </Modal>
  );
}

const s = StyleSheet.create({
  top: { alignItems: 'center', flexDirection: 'row', gap: 12, left: 20, position: 'absolute', right: 20 },
  name: { color: '#ffffff', flex: 1, fontSize: 16, fontWeight: '700' },
  video: { alignItems: 'center', backgroundColor: colors.night, flex: 1, justifyContent: 'center' },
  problem: { alignItems: 'center', alignSelf: 'stretch', backgroundColor: colors.card, borderRadius: 22, flexDirection: 'row', gap: 12, padding: 14 },
});
