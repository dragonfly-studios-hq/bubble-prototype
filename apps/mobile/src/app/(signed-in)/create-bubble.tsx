import { schemas } from '@bubble/shared';
import { randomUUID } from 'expo-crypto';
import { useRouter } from 'expo-router';
import { useState } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { useAccount } from '@/account/AccountProvider';
import { api } from '@/lib/supabase';
import { colors } from '@/theme';
import { Button } from '@/ui/Button';
import { Field } from '@/ui/Field';
import { useAction } from '@/ui/useAction';

export default function CreateBubble() {
  const router = useRouter();
  const { refresh } = useAccount();
  const action = useAction();
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [fieldProblem, setFieldProblem] = useState<string | null>(null);
  // One id per form, so a retry after a dropped connection returns the same bubble instead of a second one.
  const [requestId] = useState(() => randomUUID());

  async function submit() {
    const parsed = schemas.createBubbleInput.safeParse({ name, description, requestId });
    if (!parsed.success) {
      setFieldProblem(parsed.error.issues[0]?.message ?? 'Check the details and try again.');
      return;
    }
    setFieldProblem(null);
    await action.run(async () => {
      const { bubbleId } = await api.createBubble(parsed.data);
      await refresh();
      router.replace({ pathname: '/bubble/[id]', params: { id: bubbleId } });
    });
  }

  const problem = fieldProblem ?? action.problem;
  return (
    <SafeAreaView edges={['bottom']} style={styles.screen}>
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={styles.flex}>
        <ScrollView contentContainerStyle={styles.body} contentInsetAdjustmentBehavior="automatic" keyboardShouldPersistTaps="handled">
          <Text style={styles.copy}>A bubble is a private place for people who know each other. You’ll be its first admin.</Text>
          <Field label="Bubble name" maxLength={60} onChangeText={setName} placeholder="Saturday Brunch" value={name} />
          <Field
            label="Description (optional)"
            maxLength={280}
            multiline
            onChangeText={setDescription}
            placeholder="What is this group about?"
            value={description}
          />
          {problem ? (
            <Text accessibilityRole="alert" style={styles.error}>
              {problem}
            </Text>
          ) : null}
          <View>
            <Button label="Create bubble" busy={action.busy} onPress={submit} />
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.canvas },
  flex: { flex: 1 },
  body: { gap: 16, padding: 20 },
  copy: { color: colors.quiet, fontSize: 17, lineHeight: 24 },
  error: { color: '#b3261e', fontSize: 15 },
});
