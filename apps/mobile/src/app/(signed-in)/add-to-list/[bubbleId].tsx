import type { ListCategory } from '@bubble/shared';
import { Redirect, useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';

import { useAccount } from '@/account/AccountProvider';
import { Chips } from '@/feed/Chips';
import { api } from '@/lib/supabase';
import { CATEGORIES, isCategory } from '@/list/rules';
import { colors } from '@/theme';
import { Button } from '@/ui/Button';
import { Field } from '@/ui/Field';
import { useAction } from '@/ui/useAction';
import { useRequestId } from '@/ui/useRequestId';

/** Puts one thing on the List, then goes straight to placing it. */
export default function AddToList() {
  const params = useLocalSearchParams<{ bubbleId: string; category?: string; title?: string }>();
  const { bubbleId } = params;
  const router = useRouter();
  const { account } = useAccount();
  const action = useAction();
  const [title, setTitle] = useState(params.title ?? '');
  const [category, setCategory] = useState<ListCategory>(isCategory(params.category) ? params.category : 'food');
  const request = useRequestId(`${category}:${title}`);

  const bubble = account?.bubbles.find((b) => b.id === bubbleId);
  if (!bubble) return <Redirect href="/" />;

  const add = () =>
    void action.run(async () => {
      const item = await api.addListItem({ bubbleId, category, title, requestId: request.id });
      // It is on the List whatever happens next, so not knowing what to compare it with is no reason to stay here.
      const pair = await api.nextListPair(bubbleId, category, { itemId: item.id }).catch(() => null);
      if (pair) router.replace({ pathname: '/compare/[bubbleId]', params: { bubbleId, category, itemId: item.id } });
      else router.back();
    });

  return (
    <ScrollView contentContainerStyle={styles.body} contentInsetAdjustmentBehavior="automatic" keyboardShouldPersistTaps="handled" style={styles.screen}>
      <Field
        autoFocus={!params.title}
        label="What is it?"
        maxLength={80}
        onChangeText={setTitle}
        onSubmitEditing={() => title.trim() && !action.busy && add()}
        placeholder={CATEGORIES.find((c) => c.key === category)!.example}
        returnKeyType="done"
        value={title}
      />
      <View style={styles.group}>
        <Text style={styles.label}>Where does it belong?</Text>
        <Chips<ListCategory> label="Where does it belong?" options={CATEGORIES} value={category} onChange={setCategory} />
      </View>
      {action.problem ? (
        <Text accessibilityRole="alert" style={styles.error}>
          {action.problem}
        </Text>
      ) : null}
      <Button label="Add to the List" busy={action.busy} disabled={title.trim() === ''} onPress={add} />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: { backgroundColor: colors.canvas, flex: 1 },
  body: { gap: 22, padding: 16, paddingBottom: 40 },
  group: { gap: 10 },
  label: { color: colors.ink, fontSize: 14, fontWeight: '600' },
  error: { color: colors.danger, fontSize: 15 },
});
