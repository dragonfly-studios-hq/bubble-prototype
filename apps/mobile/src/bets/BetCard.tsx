import type { Bet, BetResult, BetSide, ChatMessage } from '@bubble/shared';
import { useState } from 'react';
import { ActionSheetIOS, Pressable, StyleSheet, Text, useColorScheme, View } from 'react-native';

import { api } from '@/lib/supabase';
import type { Theme } from '@/looks/looks';
import { colors, plain } from '@/theme';
import { SmallButton } from '@/ui/SmallButton';
import { useAction } from '@/ui/useAction';
import { useNow } from '@/ui/useNow';
import { ThreadChip } from '@/chat/ThreadChip';
import { Press } from './Press';
import { awaitsYou, betLine, canSettle, ENDINGS, sideLabel, sideNames, wallAt } from './rules';

type Props = {
  message: ChatMessage & { bet: Bet };
  userId: string;
  theme: Theme;
  /** Takes the bet as it is after what you did. */
  onChange(message: ChatMessage): void;
  /** What is shown turned out to be out of date. */
  onStale(): void;
  onHold?(): void;
  /** Opens the thread; left out inside one. */
  onThread?(): void;
  /** How many replies the thread has. */
  replies?: number;
};

/** A friendly bet: what was called, what it costs, and who is on which side. Never any money. */
export function BetCard({ message, userId, theme, onChange, onStale, onHold, onThread, replies = 0 }: Props) {
  const action = useAction();
  const now = useNow();
  const mode = useColorScheme() === 'dark' ? 'dark' : 'light';
  const [width, setWidth] = useState(0);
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

  const at = wallAt(bet);
  // Your side, or the winning one once it's over, takes the bubble's color.
  const strongSide = bet.result ?? bet.mine;
  const fill = (key: BetSide) => (strongSide === key ? theme.mine : plain(colors.card, mode));

  const side = (key: BetSide) => {
    const people = bet[key];
    const mine = bet.mine === key;
    const won = bet.result === key;
    const lost = bet.result !== null && !won;
    // Whoever called it is on yes for good.
    const fixed = !open || called;
    const on = strongSide === key ? { color: theme.onMine } : null;
    return (
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${sideLabel(key, people, userId)}${won ? '. Won' : ''}`}
        accessibilityState={{ disabled: fixed || action.busy, selected: mine }}
        disabled={fixed || action.busy}
        onLongPress={onHold}
        onPress={() => pick(key)}
        style={({ pressed }) => [styles.side, { flex: key === 'yes' ? at : 1 - at }, key === 'no' && styles.right, (pressed || lost) && styles.dim]}>
        <Text style={[styles.sideText, on]}>{key === 'yes' ? 'Yes' : 'No'}</Text>
        <Text numberOfLines={1} style={[styles.people, on]}>
          {sideNames(people, userId)}
        </Text>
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
      <View onLayout={({ nativeEvent }) => setWidth(nativeEvent.layout.width)} style={styles.sides}>
        {width > 0 ? <Press height={HEIGHT} lean={at} no={fill('no')} width={width} yes={fill('yes')} /> : null}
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
      {onThread ? <ThreadChip count={replies} onPress={onThread} /> : null}
      {action.problem ? (
        <Text accessibilityRole="alert" style={styles.error}>
          {action.problem}
        </Text>
      ) : null}
    </View>
  );
}

const HEIGHT = 74;

const styles = StyleSheet.create({
  card: { gap: 4 },
  words: { backgroundColor: colors.card, borderColor: colors.edge, borderRadius: 20, borderWidth: StyleSheet.hairlineWidth, gap: 2, paddingHorizontal: 14, paddingVertical: 10 },
  claim: { color: colors.ink, fontSize: 19, fontWeight: '700', letterSpacing: -0.3, lineHeight: 24 },
  stake: { color: colors.quiet, fontSize: 15, lineHeight: 20 },
  sides: { flexDirection: 'row', height: HEIGHT },
  side: { justifyContent: 'center', paddingHorizontal: 16 },
  right: { alignItems: 'flex-end' },
  sideText: { color: colors.ink, fontSize: 19, fontWeight: '700', letterSpacing: -0.3 },
  people: { color: colors.quiet, fontSize: 13, lineHeight: 17 },
  dim: { opacity: 0.55 },
  line: { color: colors.quiet, fontSize: 13, lineHeight: 18, paddingHorizontal: 12, paddingTop: 2 },
  buttons: { flexDirection: 'row', gap: 8, paddingTop: 4 },
  error: { color: colors.danger, fontSize: 14, paddingHorizontal: 12 },
});
