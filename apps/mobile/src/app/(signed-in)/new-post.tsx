import { schemas, toBubbleError } from '@bubble/shared';
import { randomUUID } from 'expo-crypto';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useRef, useState } from 'react';
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { useAccount } from '@/account/AccountProvider';
import { DestinationPicker } from '@/compose/DestinationPicker';
import { bubbleDestination, bubblesOf, peopleOf, summarize, withToggled, type Destination } from '@/compose/rules';
import { Chips } from '@/feed/Chips';
import { ACTIVITIES, POST_KINDS } from '@/feed/rules';
import { VerdictPicker } from '@/feed/VerdictPicker';
import { api } from '@/lib/supabase';
import { AttachmentTray } from '@/media/AttachmentTray';
import { pickFiles } from '@/media/pick';
import { remainingSlots } from '@/media/rules';
import { FileFailure, useDraftFiles } from '@/media/useDraftFiles';
import { lasting } from '@/merges/rules';
import { colors } from '@/theme';
import { Button } from '@/ui/Button';
import { Field } from '@/ui/Field';
import { useLines } from '@/ui/useLines';

const DONE = 'done';

/** Write a post once and send it to any of your bubbles and people. */
export default function NewPost() {
  const lines = useLines();
  const { bubbleId } = useLocalSearchParams<{ bubbleId?: string }>();
  const router = useRouter();
  const { account } = useAccount();
  const bubbles = lasting(account?.bubbles ?? []);
  const files = useDraftFiles();

  const [chosen, setChosen] = useState<Destination[]>(() => {
    const start = bubbleId ? bubbles.find((b) => b.id === bubbleId) : bubbles.length === 1 ? bubbles[0] : undefined;
    return start ? [bubbleDestination(start)] : [];
  });
  const [picking, setPicking] = useState(chosen.length === 0);
  const [kind, setKind] = useState<schemas.PostKind>('update');
  const [body, setBody] = useState('');
  const [activityType, setActivityType] = useState<schemas.ActivityType>('ate');
  const [title, setTitle] = useState('');
  const [verdict, setVerdict] = useState<schemas.Verdict | null>(null);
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
  const isActivity = kind === 'activity';
  const activity = ACTIVITIES.find((a) => a.key === activityType) ?? ACTIVITIES[0]!;
  const people = peopleOf(chosen);
  const places = bubblesOf(chosen);

  const changed =
    <T,>(set: (value: T) => void) =>
    (value: T) => {
      if (locked) return;
      set(value);
      ids.current.clear();
      setResults({});
    };

  async function choose() {
    setPickProblem(null);
    try {
      const picked = await pickFiles(remainingSlots(files.files.length));
      changed(files.add)(picked.files);
      setPickProblem(picked.problems[0] ?? null);
    } catch {
      setPickProblem('We couldn’t open your photos. Check that bubbled can access them in Settings.');
    }
  }

  async function submit() {
    const textOptional = isActivity || files.files.length > 0;
    const parsedBody = (textOptional ? schemas.activityComment : schemas.postBody).safeParse(body);
    const parsedActivity = isActivity ? schemas.activityInput.safeParse({ type: activityType, title, verdict }) : null;
    // Report the title first: it's the first field an activity form asks for.
    const invalid = (parsedActivity && !parsedActivity.success ? parsedActivity.error : null) ?? (!parsedBody.success ? parsedBody.error : null);
    if (chosen.length === 0) {
      setFieldProblem('Choose who hears it.');
      return;
    }
    if (invalid || !parsedBody.success) {
      setFieldProblem(invalid?.issues[0]?.message ?? 'Check what you wrote and try again.');
      return;
    }
    setFieldProblem(null);
    setBusy(true);
    const next = { ...results };
    const crosspostId = places.length > 1 ? idFor('crosspost') : null;
    for (const place of chosen) {
      if (next[place.key] === DONE) continue;
      try {
        const mediaIds = await files.uploadTo(place.kind === 'bubble' ? place.id : { recipientId: place.id }, place.key);
        if (place.kind === 'bubble') {
          await api.createPost({
            bubbleId: place.id,
            kind,
            body: parsedBody.data,
            mediaIds,
            requestId: idFor(place.key),
            activity: parsedActivity?.success ? parsedActivity.data : undefined,
            crosspostId,
          });
        } else {
          await api.sendDm({ recipientId: place.id, body: parsedBody.data, mediaIds, requestId: idFor(place.key) });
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
    <SafeAreaView edges={['bottom']} style={styles.screen}>
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={styles.flex}>
        <ScrollView contentContainerStyle={styles.body} contentInsetAdjustmentBehavior="automatic" keyboardShouldPersistTaps="handled">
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
              {locked ? null : <Text style={styles.toChange}>{picking ? 'Done' : 'Change'}</Text>}
            </Pressable>
            {picking && !locked ? (
              <DestinationPicker
                bubbles={bubbles}
                chosen={chosen}
                disabled={busy}
                onToggle={(place) => changed(setChosen)(withToggled(chosen, place))}
                peopleLocked={kind !== 'update'}
              />
            ) : null}
          </View>
          <View accessibilityRole="radiogroup" style={styles.kinds}>
            {POST_KINDS.map((option) => {
              const off = locked || (people.length > 0 && option.key !== 'update');
              return (
                <Pressable
                  key={option.key}
                  accessibilityRole="radio"
                  accessibilityLabel={option.label}
                  accessibilityState={{ selected: kind === option.key, disabled: off }}
                  disabled={off}
                  onPress={() => changed(setKind)(option.key)}
                  style={[styles.kind, kind === option.key && [styles.kindOn, lines.chosen], off && kind !== option.key && styles.dim]}>
                  <Text style={[styles.kindLabel, kind === option.key && styles.kindLabelOn]}>{option.label}</Text>
                </Pressable>
              );
            })}
          </View>
          <Text style={styles.hint}>
            {people.length > 0 ? 'People get this as a message, so it goes out without a label.' : POST_KINDS.find((o) => o.key === kind)?.hint}
          </Text>
          {isActivity ? (
            <>
              <Chips
                label="What did you do?"
                options={ACTIVITIES}
                value={activityType}
                disabled={locked}
                onChange={changed<schemas.ActivityType>(setActivityType)}
              />
              <Field
                label={activity.prompt}
                editable={!locked}
                maxLength={120}
                onChangeText={changed(setTitle)}
                placeholder={activity.placeholder}
                value={title}
              />
            </>
          ) : null}
          <Field
            label={isActivity ? 'Comment (optional)' : 'Your tea'}
            editable={!locked}
            maxLength={2000}
            multiline
            onChangeText={changed(setBody)}
            placeholder={isActivity ? 'Anything to add?' : 'So, what happened?'}
            value={body}
          />
          <AttachmentTray
            items={files.files.map((draft) => ({ ...draft, status: 'ready' as const }))}
            onPick={choose}
            onRemove={(key) => {
              setFieldProblem(null);
              changed(files.remove)(key);
            }}
          />
          {isActivity ? (
            <View style={styles.verdict}>
              <Text style={styles.verdictLabel}>Recommendation</Text>
              <VerdictPicker value={verdict} onChange={changed(setVerdict)} disabled={locked} />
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
          <Button label={failures.length > 0 ? 'Try again' : peopleOnly ? 'Send' : 'Spill it'} busy={busy} onPress={submit} />
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.canvas },
  flex: { flex: 1 },
  body: { gap: 16, padding: 20 },
  to: { backgroundColor: colors.card, borderColor: colors.edge, borderRadius: 16, borderWidth: 1, gap: 8, paddingHorizontal: 16, paddingVertical: 12 },
  toRow: { alignItems: 'center', flexDirection: 'row', gap: 12, minHeight: 44 },
  toLabel: { color: colors.quiet, fontSize: 13, fontWeight: '600' },
  toValue: { color: colors.ink, fontSize: 18, fontWeight: '700' },
  toChange: { color: colors.ink, fontSize: 15, fontWeight: '600' },
  kinds: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  kind: { alignItems: 'center', backgroundColor: colors.card, borderColor: colors.edge, borderRadius: 12, borderWidth: 1, flexGrow: 1, minHeight: 44, justifyContent: 'center', paddingHorizontal: 12 },
  dim: { opacity: 0.4 },
  verdict: { gap: 8 },
  verdictLabel: { color: colors.ink, fontSize: 16, fontWeight: '600' },
  kindOn: { backgroundColor: colors.wash },
  kindLabel: { color: colors.ink, fontSize: 15, fontWeight: '600' },
  kindLabelOn: { color: colors.brand },
  hint: { color: colors.quiet, fontSize: 15 },
  error: { color: colors.danger, fontSize: 15 },
});
