import type { BubbleVibe } from '@bubble/shared';
import { Redirect, useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { useAccount } from '@/account/AccountProvider';
import { VibePicker } from '@/bubbles/VibePicker';
import { api } from '@/lib/supabase';
import { colors } from '@/theme';
import { Button } from '@/ui/Button';
import { Icon } from '@/ui/Icon';
import { useAction } from '@/ui/useAction';

const DESCRIPTION_MAX = 280;

/** Hosts change a bubble's name, description and vibe here; the cover photo lives in "Make it yours". */
export default function EditBubble() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { account } = useAccount();
  const bubble = account?.bubbles.find((b) => b.id === id);
  if (!bubble || bubble.role !== 'admin') return <Redirect href="/" />;
  return <Form bubbleId={bubble.id} name={bubble.name} description={bubble.description} vibe={bubble.vibe} />;
}

function Form(props: { bubbleId: string; name: string; description: string; vibe: BubbleVibe }) {
  const router = useRouter();
  const { refresh } = useAccount();
  const action = useAction();
  const [name, setName] = useState(props.name);
  const [description, setDescription] = useState(props.description);
  const [vibe, setVibe] = useState(props.vibe);
  const changed = name !== props.name || description !== props.description || vibe !== props.vibe;

  async function save() {
    const saved = await action.run(async () => {
      await api.updateBubbleDetails({ bubbleId: props.bubbleId, name, description, vibe });
      await refresh();
    });
    if (saved) router.back();
  }

  return (
    <SafeAreaView edges={['bottom']} style={styles.screen}>
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={styles.flex}>
        <ScrollView contentContainerStyle={styles.body} contentInsetAdjustmentBehavior="automatic" keyboardDismissMode="on-drag" keyboardShouldPersistTaps="handled">
          <View style={styles.card}>
            <Text style={styles.title}>Name</Text>
            <TextInput accessibilityLabel="Bubble name" maxLength={60} onChangeText={setName} placeholder="Bubble name" placeholderTextColor={colors.quiet} style={styles.name} value={name} />
            <Text style={styles.title}>Description</Text>
            <TextInput
              accessibilityLabel="Description"
              maxLength={DESCRIPTION_MAX}
              multiline
              onChangeText={setDescription}
              placeholder="Write something…"
              placeholderTextColor={colors.quiet}
              style={styles.description}
              value={description}
            />
            <Text style={styles.counter}>
              {description.length}/{DESCRIPTION_MAX}
            </Text>
          </View>

          <VibePicker value={vibe} onChange={setVibe} />

          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Change cover photo"
            onPress={() => router.push({ pathname: '/customise/[id]', params: { id: props.bubbleId } })}
            style={({ pressed }) => [styles.card, styles.row, pressed && styles.dim]}>
            <Text style={styles.rowText}>Change cover photo</Text>
            <Icon name="chevron.right" size={16} color={colors.quiet} />
          </Pressable>

          {action.problem ? (
            <Text accessibilityRole="alert" style={styles.error}>
              {action.problem}
            </Text>
          ) : null}
        </ScrollView>
      </KeyboardAvoidingView>
      <View style={styles.footer}>
        <Button label="Save" busy={action.busy} disabled={!changed} onPress={save} />
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.canvas },
  flex: { flex: 1 },
  body: { gap: 18, padding: 16, paddingBottom: 24 },
  card: { backgroundColor: colors.card, borderColor: colors.edge, borderRadius: 18, borderWidth: 1, gap: 12, padding: 16 },
  title: { color: colors.ink, fontSize: 17, fontWeight: '700' },
  name: { backgroundColor: colors.wash, borderRadius: 16, color: colors.ink, fontSize: 18, fontWeight: '700', minHeight: 48, paddingHorizontal: 14 },
  description: { backgroundColor: colors.wash, borderRadius: 16, color: colors.ink, fontSize: 17, minHeight: 96, paddingBottom: 12, paddingHorizontal: 14, paddingTop: 12, textAlignVertical: 'top' },
  counter: { color: colors.quiet, fontSize: 13, marginTop: -6, textAlign: 'right' },
  row: { alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between' },
  rowText: { color: colors.ink, fontSize: 17, fontWeight: '600' },
  dim: { opacity: 0.7 },
  footer: { backgroundColor: colors.canvas, borderTopColor: colors.edge, borderTopWidth: 1, padding: 16 },
  error: { color: colors.danger, fontSize: 15 },
});
