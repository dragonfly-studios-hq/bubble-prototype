import { schemas } from '@bubble/shared';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { POST_KINDS } from '@/feed/rules';
import { api } from '@/lib/supabase';
import { colors } from '@/theme';
import { Button } from '@/ui/Button';
import { Field } from '@/ui/Field';
import { useAction } from '@/ui/useAction';
import { useRequestId } from '@/ui/useRequestId';

export default function NewPost() {
  const { bubbleId } = useLocalSearchParams<{ bubbleId: string }>();
  const router = useRouter();
  const action = useAction();
  const request = useRequestId();
  const [kind, setKind] = useState<schemas.PostKind>('update');
  const [body, setBody] = useState('');
  const [fieldProblem, setFieldProblem] = useState<string | null>(null);

  async function submit() {
    const parsed = schemas.postBody.safeParse(body);
    if (!parsed.success) {
      setFieldProblem(parsed.error.issues[0]?.message ?? 'Check your post and try again.');
      return;
    }
    setFieldProblem(null);
    const ok = await action.run(async () => {
      await api.createPost({ bubbleId, kind, body: parsed.data, requestId: request.id });
    });
    if (ok) router.back();
  }

  const problem = fieldProblem ?? action.problem;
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
                onPress={() => {
                  setKind(option.key);
                  request.renew();
                }}
                style={[styles.kind, kind === option.key && styles.kindOn]}>
                <Text style={[styles.kindLabel, kind === option.key && styles.kindLabelOn]}>{option.label}</Text>
              </Pressable>
            ))}
          </View>
          <Text style={styles.hint}>{POST_KINDS.find((o) => o.key === kind)?.hint}</Text>
          <Field
            label="Your post"
            maxLength={2000}
            multiline
            onChangeText={(text) => {
              setBody(text);
              request.renew();
            }}
            placeholder="What’s happening?"
            value={body}
          />
          {problem ? (
            <Text accessibilityRole="alert" style={styles.error}>
              {problem}
            </Text>
          ) : null}
          <Button label="Post" busy={action.busy} onPress={submit} />
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.canvas },
  flex: { flex: 1 },
  body: { gap: 16, padding: 20 },
  kinds: { flexDirection: 'row', gap: 8 },
  kind: { alignItems: 'center', backgroundColor: '#fff', borderColor: colors.edge, borderRadius: 12, borderWidth: 1, flex: 1, minHeight: 44, justifyContent: 'center', paddingHorizontal: 8 },
  kindOn: { backgroundColor: colors.wash, borderColor: colors.brand },
  kindLabel: { color: colors.ink, fontSize: 15, fontWeight: '600' },
  kindLabelOn: { color: colors.brand },
  hint: { color: colors.quiet, fontSize: 15 },
  error: { color: '#b3261e', fontSize: 15 },
});
