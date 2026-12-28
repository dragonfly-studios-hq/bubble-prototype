import { toBubbleError, type Bubble, type MergeAsk, type MergeOffer } from '@bubble/shared';
import { useRouter } from 'expo-router';
import { useState, type ReactNode } from 'react';
import { ActionSheetIOS, StyleSheet, Text, View } from 'react-native';

import { api } from '@/lib/supabase';
import { PairBubble } from '@/looks/PairBubble';
import { SoapBubble } from '@/looks/SoapBubble';
import { ReportMore } from '@/safety/ReportMore';
import { colors } from '@/theme';
import { SmallButton } from '@/ui/SmallButton';
import { useNow } from '@/ui/useNow';
import { canBring, nightWords } from './rules';

/** Runs an answer once and says when it failed. One that is no longer there leaves the list. */
function useAnswer(onAnswered: () => Promise<unknown> | void) {
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  async function answer(work: () => Promise<unknown>) {
    setBusy(true);
    setProblem(null);
    try {
      await work();
    } catch (error) {
      const failure = toBubbleError(error);
      setProblem(failure.message);
      if (failure.code === 'not_found') await onAnswered();
    } finally {
      setBusy(false);
    }
  }
  return { busy, problem, answer };
}

function Row({ picture, over, title, words, more, problem, children }: { picture: ReactNode; over: string; title: string; words?: string; more?: ReactNode; problem: string | null; children: ReactNode }) {
  return (
    <View style={styles.row}>
      {picture}
      <View style={styles.text}>
        <View style={styles.over}>
          <Text style={[styles.copy, styles.fill]}>{over}</Text>
          {more}
        </View>
        <Text style={styles.title}>{title}</Text>
        {words ? <Text style={styles.words}>“{words}”</Text> : null}
        <View style={styles.choices}>{children}</View>
        {problem ? (
          <Text accessibilityRole="alert" style={styles.error}>
            {problem}
          </Text>
        ) : null}
      </View>
    </View>
  );
}

type AnswerProps = {
  /** Reload what is waiting. */
  onAnswered(): Promise<unknown> | void;
  /** Load the bubble you now share, before it is opened. */
  onJoined(): Promise<unknown>;
};

/** A friend wants their bubble to meet one of yours. You choose which to bring. */
export function MergeAskRow({ ask, bubbles, onAnswered, onJoined }: { ask: MergeAsk; bubbles: Bubble[] } & AnswerProps) {
  const router = useRouter();
  const now = useNow();
  const { busy, problem, answer } = useAnswer(onAnswered);
  const mine = canBring(bubbles, ask.bubble.id);

  const say = (bubbleId: string | null) =>
    void answer(async () => {
      const merged = await api.answerMerge(ask.id, bubbleId);
      if (merged) {
        await onJoined();
        router.push({ pathname: '/feed/[id]', params: { id: merged.bubbleId } });
      }
      await onAnswered();
    });
  const bring = () =>
    ActionSheetIOS.showActionSheetWithOptions({ title: 'Which bubble are you bringing?', message: 'Everyone in it gets to choose for themselves.', options: [...mine.map((b) => b.name), 'Cancel'], cancelButtonIndex: mine.length }, (index) => {
      const bubble = mine[index];
      if (bubble) say(bubble.id);
    });

  return (
    <Row
      picture={<SoapBubble bubble={ask.bubble} />}
      over={`${ask.by.displayName} wants to merge ${nightWords(ask.night, now)}`}
      title={ask.bubble.name}
      words={ask.words}
      more={ask.words ? <ReportMore target={{ words: 'merge_ask', id: ask.id }} name={`${ask.by.displayName}’s invite`} /> : undefined}
      problem={problem}>
      {mine.length > 0 ? (
        <SmallButton label="Pick a bubble" name={`Pick a bubble to merge with ${ask.bubble.name}`} disabled={busy} onPress={bring} />
      ) : (
        <SmallButton label="Start a bubble" name={`Start a bubble to merge with ${ask.bubble.name}`} disabled={busy} onPress={() => router.push('/create-bubble')} />
      )}
      <SmallButton label="No thanks" name={`Don’t merge with ${ask.bubble.name}`} quiet disabled={busy} onPress={() => say(null)} />
    </Row>
  );
}

/** One of your bubbles is merging. Whether you come is up to you. */
export function MergeOfferRow({ offer, onAnswered, onJoined }: { offer: MergeOffer } & AnswerProps) {
  const router = useRouter();
  const now = useNow();
  const { busy, problem, answer } = useAnswer(onAnswered);
  const say = (going: boolean) =>
    void answer(async () => {
      await api.joinMerge(offer.id, going);
      if (going) {
        await onJoined();
        router.push({ pathname: '/feed/[id]', params: { id: offer.id } });
      }
      await onAnswered();
    });
  return (
    <Row
      picture={<PairBubble first={offer.mine} second={offer.theirs} />}
      over={`${offer.mine.name} is merging ${nightWords(offer.night, now)} with`}
      title={offer.theirs.name}
      problem={problem}>
      <SmallButton label="I’m in" name={`Join the merge with ${offer.theirs.name}`} disabled={busy} onPress={() => say(true)} />
      <SmallButton label="Not this time" name={`Skip the merge with ${offer.theirs.name}`} quiet disabled={busy} onPress={() => say(false)} />
    </Row>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', gap: 14, paddingHorizontal: 16, paddingVertical: 12 },
  text: { flex: 1, gap: 3 },
  title: { color: colors.ink, fontSize: 20, fontWeight: '700', letterSpacing: -0.3 },
  over: { alignItems: 'center', flexDirection: 'row', gap: 8 },
  fill: { flex: 1 },
  copy: { color: colors.quiet, fontSize: 15, lineHeight: 20 },
  words: { color: colors.ink, fontSize: 16, lineHeight: 22 },
  choices: { flexDirection: 'row', gap: 8, paddingTop: 8 },
  error: { color: colors.danger, fontSize: 15 },
});
