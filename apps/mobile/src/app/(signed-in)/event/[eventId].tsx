import type { EventDetail, Poll, PollOption } from '@bubble/shared';
import { Redirect, Stack, useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Alert, Linking, Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { useAccount } from '@/account/AccountProvider';
import { useAuth } from '@/auth/AuthProvider';
import { durationOptions, reminderText } from '@/events/form';
import { PinnedPoll } from '@/events/PinnedPoll';
import { PlanConversation, usePlanThread } from '@/events/PlanConversation';
import { PlanCover } from '@/events/PlanCover';
import { optionLabel, PollView } from '@/events/PollView';
import { PlaceMap } from '@/events/PlaceMap';
import {
  canManage,
  canRemovePicture,
  countLabel,
  describeSeries,
  describeWhen,
  describeWhere,
  pictureSlots,
  RSVP_OPTIONS,
} from '@/events/rules';
import { Chips } from '@/feed/Chips';
import { useLive } from '@/live/LiveProvider';
import { api } from '@/lib/supabase';
import { AttachmentTray } from '@/media/AttachmentTray';
import { MediaGrid } from '@/media/MediaGrid';
import { pickFiles } from '@/media/pick';
import { useUploads } from '@/media/useUploads';
import { colors } from '@/theme';
import { Button } from '@/ui/Button';
import { Backdrop, Glass } from '@/ui/Glass';
import { Icon } from '@/ui/Icon';
import { Section } from '@/ui/Section';
import { useAction } from '@/ui/useAction';
import { useRequestId } from '@/ui/useRequestId';
import { toBubbleError } from '@bubble/shared';

// Errors that mean this plan or bubble is no longer available to the person.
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
      isAdmin={bubble.role === 'admin'}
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
  isAdmin: boolean;
  refreshing: boolean;
  onReload(): Promise<void>;
  onChange(event: EventDetail): void;
  onGone(): void;
  reload(): Promise<void>;
};

function Details({ event, isAdmin, refreshing, onReload, onChange, onGone, reload }: DetailsProps) {
  const router = useRouter();
  const { session } = useAuth();
  const userId = session?.user.id ?? '';
  const action = useAction();
  const uploads = useUploads(event.bubbleId);
  const request = useRequestId(uploads.mediaIds.join(','));
  const [pickProblem, setPickProblem] = useState<string | null>(null);

  const manager = canManage(event, userId, isAdmin);
  const cancelled = event.status === 'cancelled';
  const confirmed = event.status === 'confirmed';
  const where = describeWhere(event);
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
  const going = event.responses.filter((r) => r.response === 'yes').map((r) => r.name);
  const maybe = event.responses.filter((r) => r.response === 'maybe').map((r) => r.name);
  const no = event.responses.filter((r) => r.response === 'no').map((r) => r.name);
  const problem = pickProblem ?? action.problem;
  const room = pictureSlots(event.attachments.length) > 0;
  const pinned = event.polls.filter((p) => p.kind !== 'choice');
  const questions = event.polls.filter((p) => p.kind === 'choice');
  const { thread, refresh: refreshThread } = usePlanThread(event.postId);
  // The host's words are the post's text; a plan without a description just repeats its title there.
  const about = thread && thread.post.body !== event.title ? thread.post.body : '';
  const reminder = event.reminderMinutes === null ? null : reminderText(event.reminderMinutes);

  const pinnedPolls = pinned.map((poll) => (
    <PinnedPoll
      key={poll.id}
      poll={poll}
      event={event}
      busy={action.busy}
      onToggle={(option, on) => void act(() => api.vote(option.id, on))}
      onPick={manager && !cancelled && !poll.closed ? (option) => pickOption(poll, option) : undefined}
    />
  ));

  return (
    <Backdrop>
    <SafeAreaView edges={['bottom']} style={styles.flex}>
      <Stack.Screen
        options={{
          title: event.title,
          headerLeft: () => (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Close"
              hitSlop={8}
              onPress={() => (router.canGoBack() ? router.back() : router.replace('/'))}>
              <Text style={styles.close}>Close</Text>
            </Pressable>
          ),
        }}
      />
      <ScrollView
        contentContainerStyle={styles.body}
        contentInsetAdjustmentBehavior="automatic"
        keyboardShouldPersistTaps="handled"
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onReload} tintColor={colors.brand} />}>
        {event.cover ? <PlanCover cover={event.cover} /> : null}
        <View style={styles.head}>
          <Text accessibilityRole="header" style={[styles.title, cancelled && styles.struck]}>
            {event.title}
          </Text>
          {cancelled ? <Text style={styles.cancelled}>This plan was cancelled.</Text> : null}
          <Glass style={styles.facts}>
            <Fact icon="calendar" text={describeWhen(event)} strong />
            {event.durationMinutes ? <Fact icon="clock" text={durationOptions(event.durationMinutes).find((o) => o.key === String(event.durationMinutes))?.label ?? `${event.durationMinutes} min`} /> : null}
            {where ? <Fact icon="mappin.and.ellipse" text={where} /> : null}
            {event.link ? (
              <Pressable accessibilityRole="link" onPress={() => void Linking.openURL(event.link!)}>
                <Fact icon="link" text={event.link} link />
              </Pressable>
            ) : null}
            {series ? <Fact icon="repeat" text={series} /> : null}
            {reminder && !cancelled ? <Fact icon="bell" text={`Reminder: ${reminder}`} /> : null}
            <Fact icon="person" text={`Hosted by ${event.organizerName}`} />
          </Glass>
          {event.placeLat != null && event.placeLng != null && event.place ? <PlaceMap label={event.place} lat={event.placeLat} lng={event.placeLng} /> : null}
          {about ? <Text style={styles.about}>{about}</Text> : null}
          {event.note ? <Text style={styles.note}>{event.note}</Text> : null}
        </View>

        {problem ? (
          <Text accessibilityRole="alert" style={styles.error}>
            {problem}
          </Text>
        ) : null}

        {confirmed ? (
          <Section title="Are you coming?" hint={countLabel(event.counts)}>
            <Chips
              label="Your answer"
              options={RSVP_OPTIONS}
              value={event.myResponse}
              disabled={action.busy}
              onChange={(response) => void act(() => api.setRsvp(event.id, response === event.myResponse ? null : response))}
            />
            {going.length > 0 ? <Text style={styles.line}>Going: {going.join(', ')}</Text> : null}
            {maybe.length > 0 ? <Text style={styles.line}>Maybe: {maybe.join(', ')}</Text> : null}
            {no.length > 0 ? <Text style={styles.line}>Can’t make it: {no.join(', ')}</Text> : null}
          </Section>
        ) : null}

        {thread && session ? (
          <PlanConversation thread={thread} userId={userId} isAdmin={isAdmin} refresh={refreshThread} pinned={pinnedPolls} />
        ) : (
          pinnedPolls
        )}

        {questions.map((poll) => (
          <Section key={poll.id} title="Vote" hint={poll.closed ? 'Voting is closed.' : 'Choose one.'}>
            <PollView poll={poll} event={event} busy={action.busy} onToggle={(option, on) => void act(() => api.vote(option.id, on))} />
          </Section>
        ))}

        {!cancelled || event.attachments.length > 0 ? (
          <Section title={`Pictures (${event.attachments.length})`}>
            <MediaGrid attachments={event.attachments} />
            {removable.map(({ item, index }) => (
              <Button
                key={item.id}
                label={`Remove ${item.contentType === 'video/mp4' ? 'video' : 'photo'} ${index + 1}`}
                variant="danger"
                disabled={action.busy}
                onPress={() => confirm('Remove this picture?', 'It will disappear for everyone.', 'Remove', () => void act(() => api.removeEventMedia(item.id)))}
              />
            ))}
            {!cancelled && room ? (
              <>
                <AttachmentTray
                  items={uploads.items}
                  onPick={choose}
                  onRemove={(key) => uploads.remove(key)}
                  onRetry={(key) => uploads.retry(key)}
                />
                {uploads.mediaIds.length > 0 ? (
                  <Button
                    label={`Add ${uploads.mediaIds.length} to pictures`}
                    busy={action.busy}
                    disabled={uploads.uploading || uploads.stuck}
                    onPress={addPictures}
                  />
                ) : null}
              </>
            ) : null}
          </Section>
        ) : null}

        {manager && !cancelled ? (
          <Section title="Manage">
            <Button
              label="Edit details"
              variant="quiet"
              onPress={() => router.push({ pathname: '/edit-event/[eventId]', params: { eventId: event.id } })}
            />
            <Button label="Cancel this plan" variant="danger" disabled={action.busy} onPress={() => cancelEvent(false)} />
            {event.series ? <Button label="Cancel this and later ones" variant="danger" disabled={action.busy} onPress={() => cancelEvent(true)} /> : null}
          </Section>
        ) : null}
      </ScrollView>
    </SafeAreaView>
    </Backdrop>
  );
}

function Fact({ icon, text, strong, link }: { icon: string; text: string; strong?: boolean; link?: boolean }) {
  return (
    <View style={styles.fact}>
      <Icon name={icon} size={16} color={colors.ink} />
      <Text style={[styles.factText, strong && styles.factStrong, link && styles.link]}>{text}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  close: { color: colors.brand, fontSize: 17, fontWeight: '600' },
  flex: { flex: 1 },
  screen: { flex: 1, backgroundColor: colors.canvas },
  body: { gap: 24, padding: 20, paddingBottom: 40 },
  center: { flex: 1, gap: 16, justifyContent: 'center', padding: 28 },
  copy: { color: colors.quiet, fontSize: 17, lineHeight: 24, textAlign: 'center' },
  head: { gap: 12 },
  title: { color: colors.ink, fontSize: 28, fontWeight: '800' },
  struck: { textDecorationLine: 'line-through' },
  cancelled: { color: '#b3261e', fontSize: 16, fontWeight: '600' },
  facts: { gap: 10, padding: 16 },
  fact: { alignItems: 'center', flexDirection: 'row', gap: 10 },
  factText: { color: colors.quiet, flex: 1, fontSize: 16 },
  factStrong: { color: colors.ink, fontWeight: '700' },
  line: { color: colors.quiet, fontSize: 16 },
  link: { color: colors.ink, textDecorationLine: 'underline' },
  about: { color: colors.ink, fontSize: 17, lineHeight: 24 },
  note: { color: colors.quiet, fontSize: 16, lineHeight: 23 },
  error: { color: '#b3261e', fontSize: 15 },
});
