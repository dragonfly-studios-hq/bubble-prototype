// TRIAL: a shared album for one trip or night. Everyone drops in what they took.
import { useState } from 'react';
import { Alert, Modal, Pressable, ScrollView, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { Image } from 'expo-image';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { nameFont } from '@/looks/looks';
import { colors } from '@/theme';
import { Icon } from '@/ui/Icon';
import { Page, Pic, PHOTOS, Tap, Who, type Room } from './parts';
import { Back, None, t, useGo } from './shared';
import { addPhotos, change, choosePhotos, ME, removePhoto, useData, type Photo } from './store';

export function AlbumPage({ room, id }: { room: Room; id: string }) {
  const inset = useSafeAreaInsets();
  const { back } = useGo();
  const [only, setOnly] = useState<string | null>(null);
  const [open, setOpen] = useState<number | null>(null);
  const album = useData(room.id).albums.find((a) => a.id === id);
  if (!album) return <Page theme={room.theme}><View style={{ paddingHorizontal: 18, paddingTop: inset.top + 4 }}><Back onPress={back} /></View><None title="It’s gone" text="Somebody deleted this album." /></Page>;
  const people = [...new Set(album.photos.map((p) => p.by))];
  const who = only && people.includes(only) ? only : null;
  const shown = who ? album.photos.filter((p) => p.by === who) : album.photos;
  const rename = () => Alert.prompt('Name this album', undefined, (name) => name.trim() && change(room.id, (d) => ({ ...d, albums: d.albums.map((a) => (a.id === id ? { ...a, title: name.trim() } : a)) })), 'plain-text', album.title);
  return (
    <Page theme={room.theme}>
      <ScrollView contentContainerStyle={{ paddingBottom: 130, paddingTop: inset.top + 4 }} showsVerticalScrollIndicator={false}>
        <View style={{ paddingHorizontal: 18 }}><Back onPress={back} /></View>
        <View style={{ gap: 4, paddingBottom: 18, paddingHorizontal: 20 }}>
          <Pressable accessibilityHint="Changes the name" accessibilityRole="button" onPress={rename}><Text style={[{ color: colors.ink }, nameFont('poster', 44)]}>{album.title}</Text></Pressable>
          <Text style={t.when}>{new Date(album.at).toLocaleDateString('en-US', { month: 'long', day: 'numeric' })} · {shown.length} {shown.length === 1 ? 'photo' : 'photos'}{who ? ` from ${who}` : ''}</Text>
          {people.length > 1 ? (
            <View style={{ flexDirection: 'row', gap: 8, paddingTop: 12 }}>
              {people.map((n) => <Pressable accessibilityLabel={n === ME ? 'Only your photos' : `Only ${n}’s photos`} accessibilityRole="button" accessibilityState={{ selected: who === n }} key={n} onPress={() => setOnly(who === n ? null : n)} style={{ opacity: who && who !== n ? 0.35 : 1 }}><Who name={n} size={40} /></Pressable>)}
            </View>
          ) : null}
        </View>
        {shown.length === 0 ? <View style={{ marginTop: -60 }}><None title="No photos yet" text="Pick as many as you like. Everyone in the bubble can add theirs." /></View> : (
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 3 }}>
            {shown.map((p, i) => <Pressable accessibilityLabel={`Photo from ${p.by}`} accessibilityRole="button" key={p.id} onPress={() => setOpen(i)} style={i % 4 === 0 ? { height: 270, width: '100%' } : { flexGrow: 1, height: 132, width: '32%' }}><Pic id={p.src} style={{ flex: 1 }} /></Pressable>)}
          </View>
        )}
      </ScrollView>
      <View style={{ bottom: 0, left: 16, paddingBottom: Math.max(16, inset.bottom), position: 'absolute', right: 16 }}><Tap icon="plus" label="Add photos" onPress={() => void choosePhotos().then((all) => addPhotos(room.id, id, all))} /></View>
      <Viewer at={open} onClose={() => setOpen(null)} onRemove={(photo) => { setOpen(null); removePhoto(room.id, id, photo.id); }} photos={shown} />
    </Page>
  );
}

/** One photo at a time, swiping between them. */
function Viewer({ photos, at, onClose, onRemove }: { photos: Photo[]; at: number | null; onClose(): void; onRemove(photo: Photo): void }) {
  const { width, height } = useWindowDimensions();
  const inset = useSafeAreaInsets();
  const [page, setPage] = useState<number | null>(null);
  const now = photos[page ?? at ?? 0];
  const close = () => { setPage(null); onClose(); };
  return (
    <Modal animationType="fade" onRequestClose={close} visible={at !== null}>
      <View style={{ backgroundColor: colors.night, flex: 1 }}>
        <ScrollView contentOffset={{ x: (at ?? 0) * width, y: 0 }} horizontal onMomentumScrollEnd={(e) => setPage(Math.round(e.nativeEvent.contentOffset.x / width))} pagingEnabled showsHorizontalScrollIndicator={false}>
          {photos.map((p) => <Image contentFit="contain" key={p.id} source={PHOTOS[p.src] ?? { uri: p.src }} style={{ height, width }} />)}
        </ScrollView>
        <View style={[s.top, { top: inset.top + 6 }]}>
          <Pressable accessibilityLabel="Close" accessibilityRole="button" hitSlop={14} onPress={close}><Icon name="xmark" size={20} color="#ffffff" /></Pressable>
          {now ? <><Who name={now.by} size={28} /><Text style={s.name}>{now.by}</Text></> : null}
          {now?.by === ME ? <Pressable accessibilityLabel="Delete this photo" accessibilityRole="button" hitSlop={14} onPress={() => Alert.alert('Delete this photo?', 'It leaves the album for everyone.', [{ text: 'Cancel', style: 'cancel' }, { text: 'Delete', style: 'destructive', onPress: () => { setPage(null); onRemove(now); } }])}><Icon name="trash" size={20} color="#ffffff" /></Pressable> : null}
        </View>
      </View>
    </Modal>
  );
}

const s = StyleSheet.create({
  top: { alignItems: 'center', flexDirection: 'row', gap: 12, left: 20, position: 'absolute', right: 20 },
  name: { color: '#ffffff', flex: 1, fontSize: 16, fontWeight: '700' },
});
