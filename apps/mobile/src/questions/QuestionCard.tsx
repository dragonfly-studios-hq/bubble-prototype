import type { Bubble, Question } from '@bubble/shared';
import { LinearGradient } from 'expo-linear-gradient';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { Cover, Grain } from '@/looks/Cover';
import { nameFont } from '@/looks/looks';
import { colors } from '@/theme';
import { Avatar } from '@/ui/Avatar';
import { Answers } from './Answers';
import { answeredLine } from './rules';

type Props = { question: Question; bubble: Bubble; userId: string; busy: boolean; onAnswer(key: string): void; onOpen?(): void };

/** Today's question over the bubble's cover. One tap answers it, and then you see what everyone said. */
export function QuestionCard({ question, bubble, userId, busy, onAnswer, onOpen }: Props) {
  const from = question.author ? `${bubble.name} · ${question.author.userId === userId ? 'You ask' : `${question.author.displayName} asks`}` : `${bubble.name} · Today’s question`;
  return (
    <View style={styles.card}>
      <Cover bubble={bubble} />
      <LinearGradient colors={['rgba(14,11,17,0.42)', 'rgba(14,11,17,0.84)']} style={StyleSheet.absoluteFill} />
      <Grain />
      <Pressable accessibilityRole={onOpen ? 'button' : undefined} accessibilityLabel={onOpen ? `${question.prompt} ${from}. Open` : undefined} disabled={!onOpen} onPress={onOpen} style={styles.words}>
        <Text numberOfLines={1} style={styles.from}>
          {from}
        </Text>
        <Text style={[styles.prompt, nameFont(bubble.look.nameStyle, 27)]}>{question.prompt}</Text>
      </Pressable>
      {question.answers && question.mine !== null ? (
        <View style={styles.pad}>
          <Answers question={question} userId={userId} night />
        </View>
      ) : question.kind === 'who' ? (
        <ScrollView horizontal contentContainerStyle={styles.people} showsHorizontalScrollIndicator={false}>
          {question.options.map((option) => {
            const name = option.key === userId ? 'You' : option.label;
            return (
              <Pressable
                key={option.key}
                accessibilityRole="button"
                accessibilityLabel={`Answer ${name}`}
                accessibilityState={{ disabled: busy }}
                disabled={busy}
                onPress={() => onAnswer(option.key)}
                style={({ pressed }) => [styles.person, (pressed || busy) && styles.dim]}>
                <Avatar initial={option.label.slice(0, 1).toUpperCase()} seed={option.key} size={56} />
                <Text numberOfLines={1} style={styles.name}>
                  {name}
                </Text>
              </Pressable>
            );
          })}
        </ScrollView>
      ) : (
        <View style={[styles.pad, styles.pair]}>
          {question.options.map((option) => (
            <Pressable
              key={option.key}
              accessibilityRole="button"
              accessibilityLabel={`Answer ${option.label}`}
              accessibilityState={{ disabled: busy }}
              disabled={busy}
              onPress={() => onAnswer(option.key)}
              style={({ pressed }) => [styles.choice, (pressed || busy) && styles.dim]}>
              <Text numberOfLines={3} style={styles.choiceText}>
                {option.label}
              </Text>
            </Pressable>
          ))}
        </View>
      )}
      <Text style={styles.foot}>{answeredLine(question, bubble.members.length)}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  card: { backgroundColor: colors.night, borderRadius: 26, justifyContent: 'flex-end', marginHorizontal: 16, minHeight: 236, overflow: 'hidden', paddingVertical: 18 },
  words: { flexGrow: 1, gap: 6, paddingHorizontal: 18 },
  from: { color: 'rgba(255,255,255,0.88)', fontSize: 14, fontWeight: '600' },
  prompt: { color: colors.onNight, marginBottom: 16 },
  pad: { paddingHorizontal: 14 },
  people: { gap: 6, paddingHorizontal: 12 },
  person: { alignItems: 'center', gap: 6, width: 72 },
  name: { color: '#ffffff', fontSize: 13, fontWeight: '600' },
  pair: { flexDirection: 'row', gap: 8 },
  choice: { alignItems: 'center', backgroundColor: '#ffffff', borderRadius: 18, flex: 1, justifyContent: 'center', minHeight: 72, padding: 12 },
  choiceText: { color: '#141017', fontSize: 17, fontWeight: '700', textAlign: 'center' },
  foot: { color: 'rgba(255,255,255,0.88)', fontSize: 14, marginTop: 14, paddingHorizontal: 18 },
  dim: { opacity: 0.6 },
});
