// Starting an album. It only needs a name.
import { useRouter } from 'expo-router';
import { useState } from 'react';
import { Pressable, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { colors } from '@/theme';
import { Page, Tap, type Room } from './parts';
import { t, useGo } from './shared';
import { startAlbum } from './store';

export function WriteAlbum({ room }: { room: Room }) {
  const inset = useSafeAreaInsets();
  const router = useRouter();
  const { back } = useGo();
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const ready = name.trim().length > 0 && !busy;
  async function start() {
    if (!ready) return;
    setBusy(true);
    const id = await startAlbum(room.id, name.trim());
    // It takes this page's place, so Back from the album is the bubble.
    if (id) router.replace({ pathname: '/front/[id]', params: { id: room.id, s: 'album', x: id } });
    else setBusy(false);
  }
  return (
    <Page room={room}>
      <View style={[t.head, { justifyContent: 'space-between', paddingTop: inset.top + 4 }]}>
        <Pressable accessibilityRole="button" hitSlop={10} onPress={back}><Text style={t.said}>Cancel</Text></Pressable>
        <Text numberOfLines={1} style={[t.name, { flexShrink: 1 }]}>{room.name}</Text>
        <Tap label={busy ? 'Starting' : 'Start'} off={!ready} onPress={() => void start()} />
      </View>
      <View style={{ gap: 8, padding: 20 }}>
        <TextInput accessibilityLabel="What’s the album for?" autoFocus maxLength={80} onChangeText={setName} onSubmitEditing={() => void start()} placeholder="What’s the album for?" placeholderTextColor={colors.quiet} returnKeyType="done" style={[t.input, { minHeight: 44 }]} value={name} />
        <Text style={t.when}>Everyone in {room.name} can add photos.</Text>
      </View>
    </Page>
  );
}
