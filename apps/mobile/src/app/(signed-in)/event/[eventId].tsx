import type { Bubble, EventDetail, Poll, PollOption, ReportTarget } from '@bubble/shared';
import { Redirect, useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { ActionSheetIOS, ActivityIndicator, Alert, Linking, Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { AlbumTile } from '@/albums/AlbumTile';
import { cardOf } from '@/albums/rules';
import { useAccount } from '@/account/AccountProvider';
import { useAuth } from '@/auth/AuthProvider';
import { reminderText } from '@/events/form';

import { PlaceMap } from '@/events/PlaceMap';
import { PlanConversation, usePlanThread } from '@/events/PlanConversation';
import { optionLabel, pollTitle, PollView } from '@/events/PollView';
import { canManage, canRemovePicture, describeSeries, pictureSlots } from '@/events/rules';
import { EventCover } from '@/hosting/EventCover';
import { HostTools } from '@/hosting/HostTools';
import { HouseNeeds } from '@/hosting/HouseNeeds';
import { People } from '@/hosting/People';
import { guestsOf, hostsOf, listNames } from '@/hosting/rules';
import { useLive } from '@/live/LiveProvider';
import { api } from '@/lib/supabase';
import { AttachmentTray } from '@/media/AttachmentTray';
import { MediaGrid } from '@/media/MediaGrid';
import { pickFiles } from '@/media/pick';
import { useUploads } from '@/media/useUploads';
import { ReportMore } from '@/safety/ReportMore';
import { ReportSheet } from '@/safety/ReportSheet';
import { colors } from '@/theme';
import { Button } from '@/ui/Button';
import { Section } from '@/ui/Section';
import { useAction } from '@/ui/useAction';
import { useNow } from '@/ui/useNow';
import { useRequestId } from '@/ui/useRequestId';
import { toBubbleError } from '@bubble/shared';
import { randomUUID } from 'expo-crypto';

// Errors that mean this get-together or bubble is no longer available to the person.
const GONE = new Set(['forbidden', 'not_found', 'not_member']);

export default function EventScreen() {
  const { eventId } = useLocalSearchParams<{ eventId: string }>();
  const { account, refresh: refreshAccount } = useAccount();
  const [event, setEvent] = useState<EventDetail | null>(null);
  const [loadProblem, setLoadProblem] = useState<{ message: string; code: string } | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async () => {
    try {
      setEvent(await api.getEvent(eventId));
      setLoadProblem(null);
    } catch (error) {
      const failure = toBubbleError(error);
      setLoadProblem({ message: failure.message, code: failure.code });
    }
  }, [eventId]);

  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load]),
  );

  useLive(['events', 'members'], () => void load());

  const gone = loadProblem !== null && GONE.has(loadProblem.code);
  useEffect(() => {
    if (gone) void refreshAccount();
  }, [gone, refreshAccount]);

  if (!event) {
    return (
      <SafeAreaView edges={['bottom']} style={styles.screen}>
        <View style={styles.center}>
          {loadProblem ? (
            <>
              <Text style={styles.copy}>{loadProblem.message}</Text>
              <Button label="Try again" onPress={() => void load()} />
            </>
          ) : (
            <ActivityIndicator color={colors.brand} />
          )}
        </View>
      </SafeAreaView>
    );
  }
  const bubble = account?.bubbles.find((b) => b.id === event.bubbleId);
  if (!bubble) return <Redirect href="/" />;

  return (
    <Details
      event={event}
      bubble={bubble}
      refreshing={refreshing}
      onReload={async () => {
        setRefreshing(true);
        try {
          await load();
        } finally {
          setRefreshing(false);
        }
      }}
      onChange={setEvent}
      onGone={() => void refreshAccount()}
      reload={load}
    />
  );
}

type DetailsProps = {
  event: EventDetail;
  bubble: Bubble;
  refreshing: boolean;
  onReload(): Promise<void>;
  onChange(event: EventDetail): void;
  onGone(): void;
  reload(): Promise<void>;
};

function Details({ event, bubble, refreshing, onReload, onChange, onGone, reload }: DetailsProps) {
  const router = useRouter();
  const now = useNow();
  const isAdmin = bubble.role === 'admin';
  const { session } = useAuth();
  const userId = session?.user.id ?? '';
  const action = useAction();
  const uploads = useUploads(event.bubbleId);
  const request = useRequestId(uploads.mediaIds.join(','));
  const [reporting, setReporting] = useState<ReportTarget | null>(null);
  const [pickProblem, setPickProblem] = useState<string | null>(null);

  const manager = canManage(event, userId, isAdmin);
  const cancelled = event.status === 'cancelled';
  const over = event.phase === 'over';
  const house = event.house;
  const series = describeSeries(event.series);

  // Runs a change; the server's answer replaces what is on screen, and a stale version reloads it.
  const act = (work: () => Promise<EventDetail>) =>
    action.run(
      async () => onChange(await work()),
      (error) => {
        if (error.code === 'version_conflict' || error.code === 'invalid_input') void reload();
        if (GONE.has(error.code)) onGone();
      },
    );

  const confirm = (title: string, message: string, button: string, run: () => void) =>
    Alert.alert(title, message, [{ text: 'Not now', style: 'cancel' }, { text: button, style: 'destructive', onPress: run }]);

  const cancelEvent = (following: boolean) =>
    confirm(
      following ? 'Cancel this and the rest of the series?' : 'Cancel this plan?',
      'Members will see that it was cancelled.',
      'Cancel it',
      () => void act(() => api.cancelEvent(event.id, event.version, following)),
    );

  const pickOption = (poll: Poll, option: PollOption) => {
    const label = optionLabel(poll, option, event);
    const noun = poll.kind === 'place' ? 'place' : 'date';
    confirm(`Pick this ${noun}?`, `${label} will become the ${noun} for everyone.`, 'Pick it', () =>
      void act(() => api.finalizeEvent(event.id, option.id, event.version)),
    );
  };

  async function choose() {
    setPickProblem(null);
    try {
      const picked = await pickFiles(pictureSlots(event.attachments.length + uploads.items.length));
      uploads.add(picked.files);
      setPickProblem(picked.problems[0] ?? null);
    } catch {
      setPickProblem('We couldn’t open your photos. Check that bubbled can access them in Settings.');
    }
  }

  async function addPictures() {
    const ids = uploads.mediaIds;
    const keys = uploads.items.map((item) => item.key);
    const ok = await act(() => api.addEventMedia({ eventId: event.id, mediaIds: ids, requestId: request.id }));
    if (ok) for (const key of keys) uploads.remove(key);
  }

  const removable = event.attachments.flatMap((item, index) =>
    canRemovePicture(event, item.ownerId, userId, isAdmin) ? [{ item, index }] : [],
  );
  const { coming, deciding, missing } = guestsOf(event);
  const hosts = listNames(hostsOf(event).map((h) => h.displayName));
  const problem = pickProblem ?? action.problem;
  const room = pictureSlots(event.attachments.length) > 0;
  const { thread, refresh: refreshThread } = usePlanThread(event.postId);
  // The host's words are the post's text; a plan without a description just repeats its title there.
  const about = thread && thread.post.body !== event.title ? thread.post.body : '';
  const reminder = !cancelled && event.phase === 'planned' && event.reminderMinutes !== null ? `Everyone gets a reminder ${reminderText(event.reminderMinutes)}` : null;

  function thank() {
    const mine = house?.thanks.find((t) => t.userId === userId)?.note;
    Alert.prompt(
      `Thank ${hosts}`,
      'Add a few words if you like. Everyone who was there can see them.',
      [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Send', onPress: (note?: string) => void act(() => api.thankHost(event.id, note ?? '')) },
      ],
      'plain-text',
      mine,
    );
  }

  const leaveNote = () =>
    Alert.prompt(
      `What should ${hosts} know?`,
      'Allergies, a plus-one, running late. Only the host sees it.',
      [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Save', onPress: (note?: string) => void act(() => api.setGuestNote(event.id, note ?? '')) },
      ],
      'plain-text',
      house?.myNote ?? '',
    );

  const askFor = () =>
    Alert.prompt('What does the house need?', 'One thing at a time. Anyone in the bubble can bring it.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Add',
        onPress: (title?: string) => {
          if (title?.trim()) void act(() => api.addHouseNeed(event.id, title, randomUUID()));
        },
      },
    ]);

  function manage() {
    const actions = [
      { label: 'Edit details', run: () => router.push({ pathname: '/edit-event/[eventId]', params: { eventId: event.id } }) },
      { label: 'Cancel this plan', run: () => cancelEvent(false) },
      ...(event.series ? [{ label: 'Cancel this and later ones', run: () => cancelEvent(true) }] : []),
    ];
    ActionSheetIOS.showActionSheetWithOptions(
      { options: [...actions.map((a) => a.label), 'Close'], cancelButtonIndex: actions.length, destructiveButtonIndex: actions.length === 3 ? [1, 2] : 1 },
      (index) => actions[index]?.run(),
    );
  }

  const report = (target: ReportTarget) =>
    ActionSheetIOS.showActionSheetWithOptions({ options: ['Report', 'Cancel'], cancelButtonIndex: 1, destructiveButtonIndex: 0 }, (index) => {
      if (index === 0) setReporting(target);
    });
  function holdPicture(index: number) {
    const picture = event.attachments[index];
    if (!picture || picture.ownerId === userId || manager) return;
    report({ words: 'picture', id: picture.id });
  }

  // From the start of the night on, its pictures live in the album.
  const started = !cancelled && (over || event.phase === 'open' || (event.startsAt !== null && Date.parse(event.startsAt) <= now));
  const pictures = started ? (
      <Section key="pictures" title={over ? 'The morning after' : 'Tonight’s album'}>
        <AlbumTile album={cardOf(event, userId)} bubble={bubble} onPress={() => router.push({ pathname: '/album/[eventId]', params: { eventId: event.id } })} />
      </Section>
    ) : !cancelled || event.attachments.length > 0 ? (
      <Section key="pictures" title="Pictures">
        <MediaGrid attachments={event.attachments} onHold={holdPicture} />
        {!cancelled && room ? (
          <>
            <AttachmentTray items={uploads.items} onPick={choose} onRemove={(key) => uploads.remove(key)} onRetry={(key) => uploads.retry(key)} />
            {uploads.mediaIds.length > 0 ? (
              <Button label={`Add ${uploads.mediaIds.length} to pictures`} busy={action.busy} disabled={uploads.uploading || uploads.stuck} onPress={addPictures} />
            ) : null}
          </>
        ) : null}
        {removable.length > 0 ? <Button label="Remove a picture" variant="quiet" disabled={action.busy} onPress={removePicture} /> : null}
      </Section>
    ) : null;

  function removePicture() {
    const labels = removable.map(({ item, index }) => `${item.contentType === 'video/mp4' ? 'Video' : 'Photo'} ${index + 1}`);
    ActionSheetIOS.showActionSheetWithOptions({ title: 'Remove which one?', options: [...labels, 'Cancel'], cancelButtonIndex: labels.length }, (index) => {
      const chosen = removable[index];
      if (chosen) confirm('Remove this picture?', 'It will disappear for everyone.', 'Remove', () => void act(() => api.removeEventMedia(chosen.item.id)));
    });
  }

  return (
    <View style={styles.screen}>
      <ScrollView
        contentContainerStyle={styles.page}
        keyboardShouldPersistTaps="handled"
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onReload} tintColor={colors.brand} />}>
        <EventCover
          event={event}
          bubble={bubble}
          userId={userId}
          now={now}
          busy={action.busy}
          onClose={() => (router.canGoBack() ? router.back() : router.replace('/'))}
          onMenu={manager && !cancelled ? manage : undefined}
          onReport={manager ? undefined : () => report({ words: 'event', id: event.id })}
          onAnswer={(response) => void act(() => api.setRsvp(event.id, response === event.myResponse ? null : response))}
          onOpenDoor={() => void act(() => api.openDoor(event.id))}
          onArrive={(here) => void act(() => api.arrive(event.id, here))}
          onThank={thank}
        />
        <View style={styles.body}>
          {problem ? (
            <Text accessibilityRole="alert" style={styles.error}>
              {problem}
            </Text>
          ) : null}

          {house?.words && !over ? (
            <View style={styles.words}>
              <Text style={styles.said}>“{house.words.text}”</Text>
              <View style={styles.by}>
                <Text style={styles.line}>{house.words.by?.userId === userId ? 'You' : (house.words.by?.displayName ?? hosts)}</Text>
                {event.hosting ? null : <ReportMore target={{ words: 'words', id: event.id }} name={`${house.words.by?.displayName ?? hosts}’s note`} />}
              </View>
            </View>
          ) : null}

          {about || event.note || event.link || series || reminder ? (
            <View style={styles.details}>
              {about ? <Text style={styles.note}>{about}</Text> : null}
              {event.note ? <Text style={styles.note}>{event.note}</Text> : null}
              {event.link ? (
                <Pressable accessibilityRole="link" onPress={() => void Linking.openURL(event.link!)}>
                  <Text style={styles.link}>{event.link}</Text>
                </Pressable>
              ) : null}
              {series ? <Text style={styles.line}>{series}</Text> : null}
              {reminder ? <Text style={styles.line}>{reminder}</Text> : null}
            </View>
          ) : null}

          {!over && event.place && event.placeLat != null && event.placeLng != null ? <PlaceMap label={event.place} lat={event.placeLat} lng={event.placeLng} /> : null}

          {over ? pictures : null}

          {over && house && house.thanks.length > 0 ? (
            <Section title={event.hosting ? 'They said thanks' : `Thanks, ${hosts}`}>
              {house.thanks.map((thanks) => (
                <View key={thanks.userId} style={styles.by}>
                  <Text style={[styles.note, styles.fill]}>
                    <Text style={styles.strong}>{thanks.userId === userId ? 'You' : thanks.displayName}</Text> {thanks.note || 'says thank you'}
                  </Text>
                  {thanks.note && thanks.userId !== userId ? <ReportMore target={{ words: 'thanks', id: event.id, authorId: thanks.userId }} name={`${thanks.displayName}’s thank-you`} /> : null}
                </View>
              ))}
            </Section>
          ) : null}

          {event.hosting && house && !over ? (
            <HostTools
              event={event}
              bubble={bubble}
              userId={userId}
              now={now}
              busy={action.busy}
              onSay={(words) => void act(() => api.sayToGuests(event.id, words))}
              onShare={(person, on) => void act(() => api.setCohost(event.id, person, on))}
              onLastCall={() => void act(() => api.lastCall(event.id))}
            />
          ) : null}

          {house && house.inside.length > 0 ? (
            <Section title={over ? 'Who came' : 'Already inside'}>
              <People people={house.inside} userId={userId} />
            </Section>
          ) : null}

          {house && !over && coming.length > 0 && event.phase === 'planned' ? (
            <Section title="Coming">
              <People people={coming} userId={userId} />
            </Section>
          ) : null}
          {house && !over && deciding.length + missing.length > 0 ? (
            <View style={styles.details}>
              {deciding.length > 0 ? <Text style={styles.line}>Maybe: {listNames(deciding.map((p) => p.displayName))}</Text> : null}
              {missing.length > 0 ? <Text style={styles.line}>Can’t make it: {listNames(missing.map((p) => p.displayName))}</Text> : null}
            </View>
          ) : null}

          {house && !over ? (
            <HouseNeeds
              needs={house.needs}
              hosting={event.hosting}
              userId={userId}
              busy={action.busy}
              onAdd={askFor}
              onClaim={(id, on) => void act(() => api.claimHouseNeed(id, on))}
              onRemove={(id) => void act(() => api.removeHouseNeed(id))}
            />
          ) : null}

          {house && !over && !event.hosting && (event.myResponse === 'yes' || event.myResponse === 'maybe') ? (
            <Pressable accessibilityRole="button" accessibilityLabel={house.myNote ? `You told ${hosts}: ${house.myNote}. Change it` : `Anything ${hosts} should know?`} disabled={action.busy} hitSlop={8} onPress={leaveNote} style={({ pressed }) => pressed && styles.dim}>
              <Text style={styles.ask}>{house.myNote ? `You told ${hosts}: ${house.myNote}` : `Anything ${hosts} should know?`}</Text>
              <Text style={styles.line}>{house.myNote ? 'Tap to change it' : 'Allergies, a plus-one. Only they see it.'}</Text>
            </Pressable>
          ) : null}

          {event.polls.map((poll) => (
            <Section
              key={poll.id}
              title={pollTitle(poll)}
              hint={poll.kind === 'choice' ? (poll.closed ? 'Voting is closed.' : 'Choose one.') : poll.closed ? `The ${poll.kind} has been chosen.` : `Pick every ${poll.kind} that works for you.`}>
              <PollView
                poll={poll}
                event={event}
                busy={action.busy}
                onToggle={(option, on) => void act(() => api.vote(option.id, on))}
                onPick={manager && !cancelled && !poll.closed && poll.kind !== 'choice' ? (option) => pickOption(poll, option) : undefined}
              />
            </Section>
          ))}

          {over ? null : pictures}

          {thread && session ? <PlanConversation thread={thread} event={event} userId={userId} isAdmin={isAdmin} refresh={refreshThread} onChanged={() => void reload()} /> : null}
        </View>
      </ScrollView>
      <ReportSheet target={reporting} onClose={() => setReporting(null)} />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.canvas },
  page: { flexGrow: 1, paddingBottom: 56 },
  body: { gap: 28, padding: 20 },
  center: { flex: 1, gap: 16, justifyContent: 'center', padding: 28 },
  copy: { color: colors.quiet, fontSize: 17, lineHeight: 24, textAlign: 'center' },
  words: { gap: 6 },
  by: { alignItems: 'center', flexDirection: 'row', gap: 6 },
  fill: { flex: 1 },
  said: { color: colors.ink, fontSize: 25, fontWeight: '600', letterSpacing: -0.4, lineHeight: 32 },
  details: { gap: 6 },
  line: { color: colors.quiet, fontSize: 16, lineHeight: 22 },
  link: { color: colors.brand, fontSize: 16, textDecorationLine: 'underline' },
  note: { color: colors.ink, fontSize: 17, lineHeight: 24 },
  strong: { fontWeight: '700' },
  ask: { color: colors.ink, fontSize: 17, fontWeight: '600' },
  error: { color: colors.danger, fontSize: 15 },
  dim: { opacity: 0.6 },
});
