import type { Bet, BetResult, BetSide, ChatMessage } from '@bubble/shared';
import { ActionSheetIOS, Pressable, StyleSheet, Text, View } from 'react-native';

import { api } from '@/lib/supabase';
import type { Theme } from '@/looks/looks';
import { colors } from '@/theme';
import { SmallButton } from '@/ui/SmallButton';
import { useAction } from '@/ui/useAction';
import { useNow } from '@/ui/useNow';
import { Faces } from '@/ui/Faces';
import { awaitsYou, betLine, canSettle, ENDINGS, sideLabel } from './rules';

type Props = {
  message: ChatMessage & { bet: Bet };
  userId: string;
  theme: Theme;
  /** Takes the bet as it is after what you did. */
  onChange(message: ChatMessage): void;
  /** What is shown turned out to be out of date. */
  onStale(): void;
  onHold?(): void;
};

/** A friendly bet: what was called, what it costs, and who is on which side. Never any money. */
export function BetCard({ message, userId, theme, onChange, onStale, onHold }: Props) {
  const action = useAction();
  const now = useNow();
  const { bet } = message;
  const called = message.senderId === userId;
  const open = !bet.result && !bet.said && !bet.disputed && Date.parse(bet.closesAt) > now;

  const run = (work: () => Promise<ChatMessage>) =>
    void action.run(
      async () => onChange(await work()),
      () => onStale(),
    );
  const pick = (side: BetSide) => run(() => api.pickSide(message.id, bet.mine === side ? null : side));
  const settle = (result: BetResult) => run(() => api.settleBet(message.id, result));
  const ask = () =>
    ActionSheetIOS.showActionSheetWithOptions(
      { title: 'How did it end?', message: message.body, options: [...ENDINGS.map((e) => e.label), 'Cancel'], cancelButtonIndex: ENDINGS.length },
      (index) => {
        const ending = ENDINGS[index];
        if (ending) settle(ending.key);
      },
    );

  const side = (key: BetSide) => {
    const people = bet[key];
    const mine = bet.mine === key;
    const won = bet.result === key;
    const lost = bet.result !== null && !won;
    // Whoever called it is on yes for good.
    const fixed = !open || called;
    const strong = bet.result ? won : mine;
    return (
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${sideLabel(key, people, userId)}${won ? '. Won' : ''}`}
        accessibilityState={{ disabled: fixed || action.busy, selected: mine }}
        disabled={fixed || action.busy}
        onLongPress={onHold}
        onPress={() => pick(key)}
        style={({ pressed }) => [styles.side, strong && { backgroundColor: theme.mine }, (pressed || lost) && styles.dim]}>
        <Text style={[styles.sideText, strong && { color: theme.onMine }]}>{key === 'yes' ? 'Yes' : 'No'}</Text>
        <Faces people={people} />
      </Pressable>
    );
  };

  return (
    <View style={styles.card}>
      <Pressable
        accessibilityRole={onHold ? 'button' : undefined}
        accessibilityActions={onHold ? [{ name: 'menu', label: 'React, answer or more' }] : undefined}
        accessibilityHint={onHold ? 'Press and hold for more' : undefined}
        accessibilityLabel={`${called ? 'You' : message.senderName} called it: ${message.body}${bet.stake ? `. ${bet.stake}` : ''}`}
        delayLongPress={280}
        onAccessibilityAction={onHold}
        onLongPress={onHold}
        style={styles.words}>
        <Text style={styles.claim}>{message.body}</Text>
        {bet.stake ? <Text style={styles.stake}>{bet.stake}</Text> : null}
      </Pressable>
      <View style={styles.sides}>
        {side('yes')}
        {side('no')}
      </View>
      <Text style={styles.line}>{betLine(bet, userId, now)}</Text>
      {awaitsYou(bet) && bet.said ? (
        <View style={styles.buttons}>
          <SmallButton label="Agreed" name={`Agree: ${betLine(bet, userId, now)}`} disabled={action.busy} onPress={() => settle(bet.said!.result)} />
          <SmallButton label="No way" name={`Disagree: ${betLine(bet, userId, now)}`} quiet disabled={action.busy} onPress={() => settle(bet.mine!)} />
        </View>
      ) : canSettle(bet) && !bet.said ? (
        <View style={styles.buttons}>
          <SmallButton label="How did it end?" name={`Say how it ended: ${message.body}`} quiet disabled={action.busy} onPress={ask} />
        </View>
      ) : null}
      {action.problem ? (
        <Text accessibilityRole="alert" style={styles.error}>
          {action.problem}
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  card: { backgroundColor: colors.card, borderColor: colors.edge, borderRadius: 22, borderWidth: StyleSheet.hairlineWidth, gap: 12, padding: 16 },
  words: { gap: 3 },
  claim: { color: colors.ink, fontSize: 20, fontWeight: '700', letterSpacing: -0.3, lineHeight: 25 },
  stake: { color: colors.quiet, fontSize: 15, lineHeight: 20 },
  sides: { flexDirection: 'row', gap: 8 },
  side: { alignItems: 'center', backgroundColor: colors.wash, borderRadius: 16, flex: 1, flexDirection: 'row', gap: 6, justifyContent: 'space-between', minHeight: 46, paddingHorizontal: 13 },
  sideText: { color: colors.ink, fontSize: 16, fontWeight: '700' },
  dim: { opacity: 0.55 },
  line: { color: colors.quiet, fontSize: 14, lineHeight: 19 },
  buttons: { flexDirection: 'row', gap: 8 },
  error: { color: colors.danger, fontSize: 14 },
});
