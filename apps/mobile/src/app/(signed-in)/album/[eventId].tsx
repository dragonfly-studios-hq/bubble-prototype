import { toBubbleError, type Album, type AlbumFile, type ReportTarget } from '@bubble/shared';
import { Redirect, useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Alert, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useAccount } from '@/account/AccountProvider';
import { AlbumViewer } from '@/albums/AlbumViewer';
import { Pile } from '@/albums/Pile';
import { albumSlots, fillLine, nightLine, peopleIn, waitLine } from '@/albums/rules';
import { useAddToAlbum } from '@/albums/useAddToAlbum';
import { Wall } from '@/albums/Wall';
import { useAuth } from '@/auth/AuthProvider';
import { Chips } from '@/feed/Chips';
import { useLive } from '@/live/LiveProvider';
import { api } from '@/lib/supabase';
import { backdropOf, nameFont, themeOf } from '@/looks/looks';
import { ReportSheet } from '@/safety/ReportSheet';
import { colors } from '@/theme';
import { Backdrop } from '@/ui/Backdrop';
import { Button } from '@/ui/Button';
import { CoverIcon } from '@/ui/CoverIcon';
import { useAction } from '@/ui/useAction';

const EVERYONE = 'everyone';
/** How many are drawn at first, and added each time the end comes near. */
const STEP = 30;

/** A night, as everyone who was there saw it. */
export default function AlbumScreen() {
  const { eventId, add } = useLocalSearchParams<{ eventId: string; /** Open the photo picker straight away. */ add?: string }>();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { account } = useAccount();
  const userId = useAuth().session?.user.id ?? '';
  const action = useAction();
  const [album, setAlbum] = useState<Album | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [from, setFrom] = useState(EVERYONE);
  const [shown, setShown] = useState(STEP);
  const [openId, setOpenId] = useState<string | null>(null);
  const [reporting, setReporting] = useState<ReportTarget | null>(null);

  const load = useCallback(async () => {
    try {
      setAlbum(await api.getAlbum(eventId));
      setProblem(null);
    } catch (error) {
      setProblem(toBubbleError(error).message);
    }
  }, [eventId]);
  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load]),
  );
  useLive(['events'], load, album?.bubbleId);
  const adding = useAddToAlbum(eventId, album?.bubbleId, load);
  const asked = useRef(false);
  useEffect(() => {
    if (!add || !album || asked.current) return;
    asked.current = true;
    if (album.open && albumSlots(album.files.length) > 0) void adding.choose(album.files.length);
  }, [add, album, adding]);
  const close = () => (router.canGoBack() ? router.back() : router.replace('/'));

  const bubble = account?.bubbles.find((b) => b.id === album?.bubbleId);
  if (!album) {
    return (
      <View style={[styles.wait, { paddingTop: insets.top }]}>
        {problem ? (
          <>
            <Text style={styles.copy}>{problem}</Text>
            <Button label="Try again" onPress={() => void load()} />
            <Button label="Close" variant="quiet" onPress={close} />
          </>
        ) : (
          <ActivityIndicator color={colors.brand} />
        )}
      </View>
    );
  }
  if (!bubble) return <Redirect href="/" />;

  const theme = themeOf(bubble.id, bubble.look);
  const people = peopleIn(album.files);
  const who = people.some((p) => p.userId === from) ? from : EVERYONE;
  const files = who === EVERYONE ? album.files : album.files.filter((file) => file.by.userId === who);
  const waits = waitLine(album.waitingFor.map((p) => p.displayName));
  const room = album.open && albumSlots(album.files.length) > 0;
  const trouble = adding.problem ?? action.problem ?? problem;

  const pick = (file: AlbumFile) => void action.run(async () => setAlbum(await api.pickPhoto(file.id, !file.picked)));
  const remove = (file: AlbumFile) =>
    Alert.alert('Remove this from the album?', 'It will disappear for everyone.', [
      { text: 'Not now', style: 'cancel' },
      {
        text: 'Remove',
        style: 'destructive',
        onPress: () =>
          void action.run(async () => {
            setOpenId(null);
            await api.removeEventMedia(file.id);
            await load();
          }),
      },
    ]);

  return (
    <Backdrop theme={theme} moving={backdropOf(bubble.id, bubble.look)}>
      <ScrollView
        contentContainerStyle={{ paddingBottom: insets.bottom + 110, paddingHorizontal: 16, paddingTop: insets.top + 54 }}
        onScroll={({ nativeEvent: { contentOffset, contentSize, layoutMeasurement } }) => {
          if (shown < files.length && contentOffset.y + layoutMeasurement.height > contentSize.height - 700) setShown(shown + STEP);
        }}
        scrollEventThrottle={100}
        showsVerticalScrollIndicator={false}>
        <Pile files={album.front} theme={theme} seed={album.eventId} />
        <View style={styles.words}>
          <Text accessibilityRole="header" style={[styles.title, nameFont(bubble.look.nameStyle, 34)]}>
            {album.title}
          </Text>
          <Text style={styles.line}>
            {nightLine(album.at)} · {fillLine(album)}
          </Text>
          {album.files.length === 0 ? <Text style={styles.copy}>{album.open ? 'Drop in what you took. Everyone in the bubble can see it, and it stays here.' : 'This opens when the night starts.'}</Text> : null}
          {album.files.length > 0 && album.open && waits ? <Text style={styles.line}>{waits}</Text> : null}
        </View>
        {people.length > 1 ? (
          <ScrollView horizontal contentContainerStyle={styles.people} showsHorizontalScrollIndicator={false} style={styles.edge}>
            <Chips
              label="Whose photos"
              options={[{ key: EVERYONE, label: 'Everyone' }, ...people.map((p) => ({ key: p.userId, label: p.userId === userId ? 'You' : p.displayName }))]}
              value={who}
              onChange={(next) => {
                setFrom(next);
                setShown(STEP);
              }}
            />
          </ScrollView>
        ) : null}
        <Wall files={files.slice(0, shown)} theme={theme} onOpen={(file) => setOpenId(file.id)} />
      </ScrollView>
      <View style={[styles.bar, { top: insets.top + 6 }]}>
        <CoverIcon icon="xmark" label="Close" onPress={close} />
      </View>
      <View style={[styles.foot, { paddingBottom: insets.bottom + 10 }]}>
        {trouble ? (
          <Text accessibilityRole="alert" style={styles.trouble}>
            {trouble}
          </Text>
        ) : null}
        {adding.progress ? (
          <View accessibilityLiveRegion="polite" style={styles.sending}>
            <ActivityIndicator color={colors.onBrand} />
            <Text style={styles.sendingText}>
              Adding {adding.progress.sent} of {adding.progress.total}
            </Text>
          </View>
        ) : adding.left > 0 ? (
          <>
            <Button label={`Try the last ${adding.left} again`} onPress={() => void adding.retry()} />
            <Button label="Leave them out" variant="soft" onPress={adding.drop} />
          </>
        ) : room ? (
          <Button label="Add photos and videos" onPress={() => void adding.choose(album.files.length)} />
        ) : null}
      </View>
      <AlbumViewer
        files={files}
        openId={openId}
        userId={userId}
        busy={action.busy}
        onClose={() => setOpenId(null)}
        onPick={pick}
        onRemove={remove}
        onReport={(file) => {
          setOpenId(null);
          setReporting({ words: 'picture', id: file.id });
        }}
      />
      <ReportSheet target={reporting} onClose={() => setReporting(null)} />
    </Backdrop>
  );
}

const styles = StyleSheet.create({
  wait: { backgroundColor: colors.canvas, flex: 1, gap: 14, justifyContent: 'center', padding: 28 },
  words: { alignItems: 'center', gap: 6, paddingBottom: 18, paddingTop: 16 },
  title: { color: colors.ink, textAlign: 'center' },
  line: { color: colors.quiet, fontSize: 15, textAlign: 'center' },
  copy: { color: colors.quiet, fontSize: 16, lineHeight: 23, paddingHorizontal: 20, textAlign: 'center' },
  edge: { marginHorizontal: -16 },
  people: { flexGrow: 1, justifyContent: 'center', paddingBottom: 14, paddingHorizontal: 16 },
  bar: { left: 14, position: 'absolute' },
  foot: { bottom: 0, gap: 8, left: 0, paddingHorizontal: 24, position: 'absolute', right: 0 },
  trouble: { backgroundColor: colors.card, borderRadius: 14, color: colors.danger, fontSize: 15, overflow: 'hidden', padding: 12, textAlign: 'center' },
  sending: { alignItems: 'center', backgroundColor: colors.brand, borderRadius: 26, flexDirection: 'row', gap: 10, justifyContent: 'center', minHeight: 52 },
  sendingText: { color: colors.onBrand, fontSize: 17, fontWeight: '600' },
});
