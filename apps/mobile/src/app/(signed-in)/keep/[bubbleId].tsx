import { Redirect, useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { useAccount } from '@/account/AccountProvider';
import { useAuth } from '@/auth/AuthProvider';
import { api } from '@/lib/supabase';
import { nameFont } from '@/looks/looks';
import { initialOf } from '@/messages/rules';
import { colors } from '@/theme';
import { Avatar } from '@/ui/Avatar';
import { Button } from '@/ui/Button';
import { Field } from '@/ui/Field';
import { useAction } from '@/ui/useAction';
import { useLines } from '@/ui/useLines';
import { useRequestId } from '@/ui/useRequestId';

/** Keeps a message as Lore with the story behind it, or writes down something nobody typed at the time. */
export default function Keep() {
  const { bubbleId, messageId, quote, by } = useLocalSearchParams<{ bubbleId: string; messageId?: string; quote?: string; by?: string }>();
  const router = useRouter();
  const lines = useLines();
  const { account } = useAccount();
  const { session } = useAuth();
  const action = useAction();
  const [text, setText] = useState('');
  const [saidBy, setSaidBy] = useState<string | null>(null);
  const [story, setStory] = useState('');
  const request = useRequestId(JSON.stringify([text, saidBy, story]));
  const bubble = account?.bubbles.find((b) => b.id === bubbleId);
  if (!bubble) return <Redirect href="/" />;
  const userId = session?.user.id;

  const keep = () =>
    void action.run(async () => {
      if (messageId) await api.keepAsLore(messageId, story);
      else await api.writeLore({ bubbleId, text, saidBy, context: story, requestId: request.id });
      router.back();
    });

  return (
    <ScrollView contentContainerStyle={styles.body} contentInsetAdjustmentBehavior="automatic" keyboardShouldPersistTaps="handled" style={styles.screen}>
      {messageId ? (
        <View style={styles.quote}>
          <Text numberOfLines={4} style={[styles.words, nameFont(bubble.look.nameStyle, 28)]}>{quote ? `“${quote}”` : 'A photo or video'}</Text>
          {by ? <Text style={styles.by}>{by}</Text> : null}
        </View>
      ) : (
        <>
          <Field autoFocus label="What was said, or what happened" maxLength={280} multiline onChangeText={setText} placeholder="The Lisbon incident" value={text} />
          <View style={styles.group}>
            <Text style={styles.label}>Did someone say it?</Text>
            <ScrollView horizontal contentContainerStyle={styles.people} keyboardShouldPersistTaps="handled" showsHorizontalScrollIndicator={false} style={styles.strip}>
              {bubble.members.map((member) => {
                const on = saidBy === member.userId;
                const name = member.userId === userId ? 'You' : member.displayName;
                return (
                  <Pressable
                    key={member.userId}
                    accessibilityRole="checkbox"
                    accessibilityLabel={`${name} said it`}
                    accessibilityState={{ checked: on }}
                    onPress={() => setSaidBy(on ? null : member.userId)}
                    style={styles.person}>
                    <View style={[styles.ring, on && lines.chosen]}>
                      <Avatar initial={initialOf(member.displayName)} seed={member.userId} size={48} />
                    </View>
                    <Text numberOfLines={1} style={[styles.name, on && styles.nameOn]}>
                      {name}
                    </Text>
                  </Pressable>
                );
              })}
            </ScrollView>
          </View>
        </>
      )}
      <Field label="The story, if it needs one" maxLength={120} onChangeText={setStory} placeholder="Arrived 94 minutes later" value={story} />
      {action.problem ? (
        <Text accessibilityRole="alert" style={styles.error}>
          {action.problem}
        </Text>
      ) : null}
      <Button label="Make it Lore" busy={action.busy} disabled={!messageId && text.trim() === ''} onPress={keep} />
      <Text style={styles.note}>
        Everyone in {bubble.name} can read it, now and later.{messageId || saidBy ? ' Whoever said it can take it out.' : ''}
      </Text>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: { backgroundColor: colors.canvas, flex: 1 },
  // Room to scroll the button clear of the keyboard on a small phone.
  body: { gap: 20, padding: 16, paddingBottom: 280 },
  quote: { gap: 6, paddingVertical: 10 },
  words: { color: colors.ink },
  by: { color: colors.quiet, fontSize: 16 },
  group: { gap: 8 },
  label: { color: colors.ink, fontSize: 14, fontWeight: '600' },
  strip: { flexGrow: 0, marginHorizontal: -16 },
  people: { gap: 4, paddingHorizontal: 12 },
  person: { alignItems: 'center', gap: 4, width: 70 },
  ring: { borderColor: 'transparent', borderRadius: 29, borderWidth: 2.5, padding: 2.5 },
  name: { color: colors.quiet, fontSize: 13, maxWidth: 66 },
  nameOn: { color: colors.ink, fontWeight: '700' },
  error: { color: colors.danger, fontSize: 15 },
  note: { color: colors.quiet, fontSize: 14, lineHeight: 20, textAlign: 'center' },
});
