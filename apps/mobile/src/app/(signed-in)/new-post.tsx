import { schemas } from '@bubble/shared';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Chips } from '@/feed/Chips';
import { ACTIVITIES, POST_KINDS } from '@/feed/rules';
import { VerdictPicker } from '@/feed/VerdictPicker';
import { api } from '@/lib/supabase';
import { AttachmentTray } from '@/media/AttachmentTray';
import { pickFiles } from '@/media/pick';
import { remainingSlots } from '@/media/rules';
import { useUploads } from '@/media/useUploads';
import { colors } from '@/theme';
import { Button } from '@/ui/Button';
import { Field } from '@/ui/Field';
import { useAction } from '@/ui/useAction';
import { useRequestId } from '@/ui/useRequestId';

export default function NewPost() {
  const { bubbleId } = useLocalSearchParams<{ bubbleId: string }>();
  const router = useRouter();
  const action = useAction();
  const uploads = useUploads(bubbleId);
  // The set of finished files is part of the request: a retry with the same files reuses the id, a change doesn't.
  const request = useRequestId(uploads.mediaIds.join(','));
  const [pickProblem, setPickProblem] = useState<string | null>(null);
  const [kind, setKind] = useState<schemas.PostKind>('update');
  const [body, setBody] = useState('');
  const [activityType, setActivityType] = useState<schemas.ActivityType>('ate');
  const [title, setTitle] = useState('');
  const [verdict, setVerdict] = useState<schemas.Verdict | null>(null);
  const [fieldProblem, setFieldProblem] = useState<string | null>(null);

  const isActivity = kind === 'activity';
  const activity = ACTIVITIES.find((a) => a.key === activityType) ?? ACTIVITIES[0]!;
  // Any change to the draft is a different request, so a retry of the same draft reuses its id.
  const changed = <T,>(set: (value: T) => void) => (value: T) => {
    set(value);
    request.renew();
  };

  async function choose() {
    setPickProblem(null);
    try {
      const picked = await pickFiles(remainingSlots(uploads.items.length));
      uploads.add(picked.files);
      setPickProblem(picked.problems[0] ?? null);
    } catch {
      setPickProblem('We couldn’t open your photos. Check that Bubble can access them in Settings.');
    }
  }

  async function submit() {
    if (uploads.stuck) {
      setFieldProblem('Retry or remove the files that didn’t upload, then post.');
      return;
    }
    // Text is optional when the post has photos or videos.
    const textOptional = isActivity || uploads.mediaIds.length > 0;
    const parsedBody = (textOptional ? schemas.activityComment : schemas.postBody).safeParse(body);
    const parsedActivity = isActivity ? schemas.activityInput.safeParse({ type: activityType, title, verdict }) : null;
    // Report the title first: it's the first field an activity form asks for.
    const invalid = (parsedActivity && !parsedActivity.success ? parsedActivity.error : null) ?? (!parsedBody.success ? parsedBody.error : null);
    if (invalid || !parsedBody.success) {
      setFieldProblem(invalid?.issues[0]?.message ?? 'Check your post and try again.');
      return;
    }
    setFieldProblem(null);
    const ok = await action.run(async () => {
      await api.createPost({
        bubbleId,
        kind,
        body: parsedBody.data,
        mediaIds: uploads.mediaIds,
        requestId: request.id,
        activity: parsedActivity?.success ? parsedActivity.data : undefined,
      });
    });
    if (ok) router.back();
  }

  const problem = fieldProblem ?? pickProblem ?? action.problem;
  return (
    <SafeAreaView edges={['bottom']} style={styles.screen}>
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={styles.flex}>
        <ScrollView contentContainerStyle={styles.body} contentInsetAdjustmentBehavior="automatic" keyboardShouldPersistTaps="handled">
          <View accessibilityRole="radiogroup" style={styles.kinds}>
            {POST_KINDS.map((option) => (
              <Pressable
                key={option.key}
                accessibilityRole="radio"
                accessibilityLabel={option.label}
                accessibilityState={{ selected: kind === option.key }}
                onPress={changed(() => setKind(option.key))}
                style={[styles.kind, kind === option.key && styles.kindOn]}>
                <Text style={[styles.kindLabel, kind === option.key && styles.kindLabelOn]}>{option.label}</Text>
              </Pressable>
            ))}
          </View>
          <Text style={styles.hint}>{POST_KINDS.find((o) => o.key === kind)?.hint}</Text>
          {isActivity ? (
            <>
              <Chips
                label="What did you do?"
                options={ACTIVITIES}
                value={activityType}
                onChange={changed<schemas.ActivityType>(setActivityType)}
              />
              <Field
                label={activity.prompt}
                maxLength={120}
                onChangeText={changed(setTitle)}
                placeholder={activity.placeholder}
                value={title}
              />
            </>
          ) : null}
          <Field
            label={isActivity ? 'Comment (optional)' : 'Your post'}
            maxLength={2000}
            multiline
            onChangeText={changed(setBody)}
            placeholder={isActivity ? 'Anything to add?' : 'What’s happening?'}
            value={body}
          />
          <AttachmentTray
            items={uploads.items}
            onPick={choose}
            onRemove={(key) => {
              setFieldProblem(null);
              uploads.remove(key);
            }}
            onRetry={(key) => {
              setFieldProblem(null);
              uploads.retry(key);
            }}
          />
          {isActivity ? (
            <View style={styles.verdict}>
              <Text style={styles.verdictLabel}>Recommendation</Text>
              <VerdictPicker value={verdict} onChange={changed(setVerdict)} />
            </View>
          ) : null}
          {problem ? (
            <Text accessibilityRole="alert" style={styles.error}>
              {problem}
            </Text>
          ) : null}
          {uploads.uploading ? <Text style={styles.hint}>Waiting for your files to finish uploading…</Text> : null}
          <Button label="Post" busy={action.busy} disabled={uploads.uploading} onPress={submit} />
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.canvas },
  flex: { flex: 1 },
  body: { gap: 16, padding: 20 },
  kinds: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  kind: { alignItems: 'center', backgroundColor: '#fff', borderColor: colors.edge, borderRadius: 12, borderWidth: 1, flexGrow: 1, minHeight: 44, justifyContent: 'center', paddingHorizontal: 12 },
  verdict: { gap: 8 },
  verdictLabel: { color: colors.ink, fontSize: 16, fontWeight: '600' },
  kindOn: { backgroundColor: colors.wash, borderColor: colors.brand },
  kindLabel: { color: colors.ink, fontSize: 15, fontWeight: '600' },
  kindLabelOn: { color: colors.brand },
  hint: { color: colors.quiet, fontSize: 15 },
  error: { color: '#b3261e', fontSize: 15 },
});
