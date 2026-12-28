import { schemas, toBubbleError, type TitleLink } from '@bubble/shared';
import { randomUUID } from 'expo-crypto';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useMemo, useRef, useState } from 'react';
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { useAccount } from '@/account/AccountProvider';
import { useAuth } from '@/auth/AuthProvider';
import { DestinationPicker } from '@/compose/DestinationPicker';
import { labelFor } from '@/compose/label';
import { LabelPicker } from '@/compose/LabelPicker';
import { bubbleDestination, bubblesOf, peopleOf, summarize, taggable, withToggled, type Destination } from '@/compose/rules';
import { ratingCue, titleType } from '@/compose/title';
import { LinkChips, TitleSuggestions } from '@/compose/TitleSuggestions';
import { applySuggestion, type Suggestion } from '@/compose/typeahead';
import { useTitleSuggestions } from '@/compose/useTitleSuggestions';
import { RatingPicker } from '@/feed/RatingPicker';
import { api } from '@/lib/supabase';
import { AttachmentTray } from '@/media/AttachmentTray';
import { pickFiles, takePhoto } from '@/media/pick';
import { remainingSlots } from '@/media/rules';
import { FileFailure, useDraftFiles } from '@/media/useDraftFiles';
import { colors } from '@/theme';
import { useLines } from '@/ui/useLines';
import { Backdrop } from '@/ui/Backdrop';
import { Button } from '@/ui/Button';
import { Field } from '@/ui/Field';
import { InfoButton } from '@/ui/InfoButton';

const DONE = 'done';

const TITLE_HELP =
  'Say what you did, like “I ran 10k on Sunday”, or ask something, like “Which dress looks better?”. Questions are shown as questions and can’t be rated. Pick a suggested book or place to link it, or type @ to tag someone in your bubble.';
const RATING_HELP = 'It shows when your words recommend or warn about something. We start from what you wrote; change the stars to match how you feel.';

/** Write a post once and send it to any of your bubbles and people. */
export default function NewPost() {
  const lines = useLines();
  const { bubbleId } = useLocalSearchParams<{ bubbleId?: string }>();
  const router = useRouter();
  const { account } = useAccount();
  const bubbles = useMemo(() => account?.bubbles ?? [], [account]);
  const files = useDraftFiles();

  const [chosen, setChosen] = useState<Destination[]>(() => {
    const start = bubbleId ? bubbles.find((b) => b.id === bubbleId) : bubbles.length === 1 ? bubbles[0] : undefined;
    return start ? [bubbleDestination(start)] : [];
  });
  const [picking, setPicking] = useState(chosen.length === 0);
  const [title, setTitle] = useState('');
  const [links, setLinks] = useState<TitleLink[]>([]);
  const [body, setBody] = useState('');
  // The member's own choice about sharing a recommendation; the stars follow the wording until they pick one.
  const [share, setShare] = useState(false);
  const [picked, setPicked] = useState<number | null>(null);
  const [chosenLabel, setChosenLabel] = useState<string | null | undefined>(undefined);
  const [fieldProblem, setFieldProblem] = useState<string | null>(null);
  const [pickProblem, setPickProblem] = useState<string | null>(null);
  // Per place: 'done', or why it did not go through.
  const [results, setResults] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);

  // One request id per place for as long as the draft is unchanged, so a retry returns what was already sent.
  const ids = useRef(new Map<string, string>());
  const idFor = (key: string) => {
    if (!ids.current.has(key)) ids.current.set(key, randomUUID());
    return ids.current.get(key)!;
  };

  // Once something has been sent the draft is frozen, so every place gets the same thing.
  const locked = Object.values(results).includes(DONE);
  const people = peopleOf(chosen);
  const places = bubblesOf(chosen);
  const type = titleType(title);
  const { session } = useAuth();
  const candidates = useMemo(() => taggable(bubbles, chosen, session?.user.id), [bubbles, chosen, session?.user.id]);
  // A link only lasts while its words are still in the title, and a tag only while that person can still see the post.
  const activeLinks = useMemo(
    () =>
      links.filter(
        (link) => title.includes(link.text) && (link.kind !== 'member' || candidates.some((person) => person.userId === link.userId)),
      ),
    [links, title, candidates],
  );
  const { trigger, suggestions } = useTitleSuggestions(title, activeLinks, !locked, candidates);
  // undefined: follow the words; null: the member removed it; a string: the member chose it.
  const autoLabel = labelFor(title, type, activeLinks);
  const label = chosenLabel === undefined ? autoLabel : chosenLabel;
  const showLabel = places.length > 0 && title.trim().length > 0;
  const cue = type === 'did' ? ratingCue(`${title} ${body}`) : null;
  // People get a message, which has no stars, so the tick is only for posts that go to a bubble.
  const showTick = type === 'did' && places.length > 0 && (cue !== null || share);
  const rating = showTick && share ? (picked ?? cue ?? 3) : null;

  const changed =
    <T,>(set: (value: T) => void) =>
    (value: T) => {
      if (locked) return;
      set(value);
      ids.current.clear();
      setResults({});
    };

  function pick(suggestion: Suggestion) {
    if (!trigger) return;
    const next = applySuggestion(title, trigger, suggestion, activeLinks);
    changed(setTitle)(next.title);
    setLinks(next.links);
  }

  async function attach(source: 'library' | 'camera') {
    setPickProblem(null);
    try {
      const slots = remainingSlots(files.files.length);
      const result = source === 'library' ? await pickFiles(slots) : await takePhoto();
      changed(files.add)(result.files.slice(0, slots));
      setPickProblem(result.problems[0] ?? null);
    } catch {
      setPickProblem(
        source === 'library'
          ? 'We couldn’t open your photos. Check that bubbled can access them in Settings.'
          : 'We couldn’t open the camera. Check that bubbled can access it in Settings.',
      );
    }
  }

  async function submit() {
    const parsedBody = schemas.activityComment.safeParse(body);
    const parsedActivity = schemas.activityInput.safeParse({ type, title, rating, links: activeLinks, emoji: showLabel ? label : null });
    // Report the title first: it's the first field on the form.
    const invalid = (!parsedActivity.success ? parsedActivity.error : null) ?? (!parsedBody.success ? parsedBody.error : null);
    if (chosen.length === 0) {
      setFieldProblem('Choose who hears it.');
      return;
    }
    if (invalid || !parsedBody.success || !parsedActivity.success) {
      setFieldProblem(invalid?.issues[0]?.message ?? 'Check what you wrote and try again.');
      return;
    }
    setFieldProblem(null);
    setBusy(true);
    const next = { ...results };
    const crosspostId = places.length > 1 ? idFor('crosspost') : null;
    // A message has no title, so the title leads the text.
    const message = [parsedActivity.data.title, parsedBody.data].filter(Boolean).join('\n\n');
    for (const place of chosen) {
      if (next[place.key] === DONE) continue;
      try {
        const mediaIds = await files.uploadTo(place.kind === 'bubble' ? place.id : { recipientId: place.id }, place.key);
        if (place.kind === 'bubble') {
          await api.createPost({
            bubbleId: place.id,
            kind: 'activity',
            body: parsedBody.data,
            mediaIds,
            requestId: idFor(place.key),
            activity: parsedActivity.data,
            crosspostId,
          });
        } else {
          await api.sendDm({ recipientId: place.id, body: message, mediaIds, requestId: idFor(place.key) });
        }
        next[place.key] = DONE;
      } catch (error) {
        const failure = toBubbleError(error instanceof FileFailure ? error.reason : error);
        next[place.key] = failure.message;
        // The server deletes a file it refuses, so that file can only be replaced.
        if (error instanceof FileFailure && failure.code === 'invalid_input') {
          files.remove(error.fileKey);
          ids.current.clear();
          setFieldProblem(`${failure.message} We removed it; add another or go without it.`);
          delete next[place.key];
          break;
        }
      }
      setResults({ ...next });
    }
    setResults({ ...next });
    setBusy(false);
    if (chosen.every((place) => next[place.key] === DONE)) router.back();
  }

  const failures = chosen.filter((place) => results[place.key] && results[place.key] !== DONE);
  const sentTo = chosen.filter((place) => results[place.key] === DONE);
  const problem = fieldProblem ?? pickProblem;
  const peopleOnly = places.length === 0 && people.length > 0;
  return (
    <Backdrop>
    <SafeAreaView edges={['bottom']} style={styles.screen}>
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={styles.flex}>
        <ScrollView contentContainerStyle={styles.body} contentInsetAdjustmentBehavior="automatic" keyboardShouldPersistTaps="handled">
          <View style={styles.titleField}>
            <Field
              label="What’s the tea?"
              autoFocus
              editable={!locked}
              maxLength={120}
              onChangeText={changed(setTitle)}
              placeholder="I finished a 10k on Sunday"
              value={title}
            />
            <View style={styles.info}>
              <InfoButton title="What’s the tea?" message={TITLE_HELP} />
            </View>
          </View>
          <TitleSuggestions suggestions={suggestions} onPick={pick} />
          <LinkChips
            links={places.length > 0 ? activeLinks : []}
            disabled={locked}
            onRemove={(link) => changed(setLinks)(links.filter((item) => item !== link))}
          />
          {showLabel ? <LabelPicker label={label} disabled={locked} onChange={changed(setChosenLabel)} /> : null}
          <Field
            label="More details (optional)"
            editable={!locked}
            maxLength={2000}
            multiline
            onChangeText={changed(setBody)}
            placeholder="Anything to add?"
            value={body}
          />
          <AttachmentTray
            items={files.files.map((draft) => ({ ...draft, status: 'ready' as const }))}
            onPick={() => void attach('library')}
            onCamera={locked ? undefined : () => void attach('camera')}
            onRemove={(key) => {
              setFieldProblem(null);
              changed(files.remove)(key);
            }}
          />
          {showTick ? (
            <View style={styles.rating}>
              <View style={styles.tickRow}>
                <Pressable
                  accessibilityRole="checkbox"
                  accessibilityLabel="Share my recommendation"
                  accessibilityState={{ checked: share, disabled: locked }}
                  disabled={locked}
                  onPress={() => changed(setShare)(!share)}
                  style={styles.tick}>
                  <View style={[styles.box, share && [styles.boxOn, lines.chosen]]}>{share ? <Text style={styles.check}>✓</Text> : null}</View>
                  <Text style={styles.tickLabel}>Share my recommendation</Text>
                </Pressable>
                <InfoButton title="Recommendation" message={RATING_HELP} />
              </View>
              {share ? <RatingPicker value={rating ?? 3} onChange={changed(setPicked)} disabled={locked} /> : null}
            </View>
          ) : null}
          {sentTo.length > 0 ? <Text style={styles.hint}>{peopleOnly ? 'Sent' : 'Spilled'} to {summarize(sentTo)}.</Text> : null}
          {failures.map((place) => (
            <Text key={place.key} accessibilityRole="alert" style={styles.error}>
              {chosen.length > 1 ? `${place.name}: ` : ''}
              {results[place.key]}
            </Text>
          ))}
          {problem ? (
            <Text accessibilityRole="alert" style={styles.error}>
              {problem}
            </Text>
          ) : null}
          <View style={styles.to}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`Choose places, now ${summarize(chosen)}`}
              disabled={locked || busy}
              onPress={() => setPicking((open) => !open)}
              style={styles.toRow}>
              <View style={styles.flex}>
                <Text style={styles.toLabel}>Spilling to</Text>
                <Text style={styles.toValue}>{summarize(chosen)}</Text>
              </View>
              {locked ? null : <Text style={styles.toChange}>{picking ? 'Done' : '▾'}</Text>}
            </Pressable>
            {picking && !locked ? (
              <DestinationPicker bubbles={bubbles} chosen={chosen} disabled={busy} onToggle={(place) => changed(setChosen)(withToggled(chosen, place))} />
            ) : null}
          </View>
          <Button label={failures.length > 0 ? 'Try again' : peopleOnly ? 'Send' : 'Spill it'} busy={busy} onPress={submit} />
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
    </Backdrop>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  flex: { flex: 1 },
  body: { gap: 16, padding: 20 },
  to: { backgroundColor: colors.card, borderColor: colors.edge, borderRadius: 16, borderWidth: 1, gap: 8, paddingHorizontal: 16, paddingVertical: 12 },
  toRow: { alignItems: 'center', flexDirection: 'row', gap: 12, minHeight: 44 },
  toLabel: { color: colors.quiet, fontSize: 13, fontWeight: '600' },
  toValue: { color: colors.ink, fontSize: 18, fontWeight: '700' },
  toChange: { color: colors.ink, fontSize: 15, fontWeight: '600' },
  titleField: { position: 'relative' },
  info: { position: 'absolute', right: 4, top: 0 },
  rating: { gap: 8 },
  tickRow: { alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between' },
  tick: { alignItems: 'center', flexDirection: 'row', gap: 12, minHeight: 44 },
  tickLabel: { color: colors.ink, fontSize: 16, fontWeight: '600' },
  box: { alignItems: 'center', borderColor: colors.edge, borderRadius: 11, borderWidth: 2, height: 24, justifyContent: 'center', width: 24 },
  boxOn: { backgroundColor: colors.brand },
  check: { color: colors.onBrand, fontSize: 14, fontWeight: '800' },
  hint: { color: colors.quiet, fontSize: 15 },
  error: { color: colors.danger, fontSize: 15 },
});
