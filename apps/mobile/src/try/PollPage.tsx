// TRIAL: ask the bubble something. A question and two to six answers.
import { useState } from 'react';
import { KeyboardAvoidingView, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { colors } from '@/theme';
import { Icon } from '@/ui/Icon';
import { Page, Tap, type Room } from './parts';
import { cleanOptions, MAX_OPTIONS, MIN_OPTIONS } from './poll';
import { t, useGo } from './shared';
import { publishPoll } from './store';

export function PollPage({ room }: { room: Room }) {
  const inset = useSafeAreaInsets();
  const { back } = useGo();
  const [question, setQuestion] = useState('');
  const [answers, setAnswers] = useState(['', '']);
  const kept = cleanOptions(answers);
  const ready = question.trim().length > 0 && kept.length >= MIN_OPTIONS;

  const edit = (i: number, text: string) => setAnswers((now) => now.map((a, at) => (at === i ? text : a)));
  function send() {
    if (!ready) return;
    publishPoll(room.id, question, kept);
    back();
  }
  return (
    <Page theme={room.theme}>
      <View style={[t.head, { justifyContent: 'space-between', paddingTop: inset.top + 4 }]}>
        <Pressable accessibilityRole="button" hitSlop={10} onPress={back}><Text style={t.said}>Cancel</Text></Pressable>
        <Text numberOfLines={1} style={[t.name, { flexShrink: 1 }]}>Create a poll</Text>
        <Tap label="Ask" off={!ready} onPress={send} />
      </View>
      <KeyboardAvoidingView behavior="padding" style={{ flex: 1 }}>
        <ScrollView contentContainerStyle={{ gap: 14, padding: 20, paddingBottom: 40 }} keyboardDismissMode="interactive" keyboardShouldPersistTaps="handled">
          <TextInput accessibilityLabel="Your question" autoFocus maxLength={120} multiline onChangeText={setQuestion} placeholder="Ask a question" placeholderTextColor={colors.quiet} scrollEnabled={false} style={s.question} value={question} />
          {answers.map((text, i) => (
            <View key={i} style={s.answer}>
              <TextInput accessibilityLabel={`Answer ${i + 1}`} maxLength={60} onChangeText={(x) => edit(i, x)} placeholder={`Answer ${i + 1}`} placeholderTextColor={colors.quiet} style={s.input} value={text} />
              {answers.length > MIN_OPTIONS ? (
                <Pressable accessibilityLabel={`Take out answer ${i + 1}`} accessibilityRole="button" hitSlop={10} onPress={() => setAnswers((now) => now.filter((_, at) => at !== i))}><Icon name="xmark.circle.fill" size={22} color={colors.quiet} /></Pressable>
              ) : null}
            </View>
          ))}
          {answers.length < MAX_OPTIONS ? (
            <Pressable accessibilityRole="button" hitSlop={8} onPress={() => setAnswers((now) => [...now, ''])} style={s.add}>
              <Icon name="plus" size={18} color={colors.ink} /><Text style={t.said}>Add an answer</Text>
            </Pressable>
          ) : null}
        </ScrollView>
      </KeyboardAvoidingView>
    </Page>
  );
}

const s = StyleSheet.create({
  question: { color: colors.ink, fontSize: 28, fontWeight: '800', letterSpacing: -0.8, minHeight: 44, padding: 0 },
  answer: { alignItems: 'center', borderColor: colors.edge, borderRadius: 14, borderWidth: 1, flexDirection: 'row', gap: 8, minHeight: 48, paddingHorizontal: 14 },
  input: { color: colors.ink, flex: 1, fontSize: 17, minHeight: 46, padding: 0 },
  add: { alignItems: 'center', flexDirection: 'row', gap: 8, minHeight: 40 },
});
