import type { EventSummary, RsvpResponse } from '@bubble/shared';
import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { describeWhen, describeWhere } from '@/events/rules';
import { nightStatus } from '@/hosting/rules';
import { inViewerZone } from '@/home/rules';
import { colors } from '@/theme';
import { choicesFor, rsvpStatus } from './rules';

type Props = {
  event: EventSummary;
  bubbleName: string;
  busy: boolean;
  /** Side padding; 16 lines up with a block heading, 0 inside a card that has its own. */
  inset?: number;
  /** No vertical padding, for a row that sits inside something with its own spacing. */
  flush?: boolean;
  onOpen(): void;
  onRespond(response: RsvpResponse): void;
};

/** One upcoming plan: what, where, when, and where the member stands, with a one-tap way to change their mind. */
export function PlanRow({ event, bubbleName, busy, inset = 16, flush, onOpen, onRespond }: Props) {
  const [choosing, setChoosing] = useState(false);
  const shown = inViewerZone(event);
  const where = describeWhere(shown);
  const status = rsvpStatus(event.myResponse);
  const night = nightStatus(event);
  const asking = !night && (event.myResponse === null || choosing);

  function answer(response: RsvpResponse) {
    setChoosing(false);
    onRespond(response);
  }

  return (
    <View style={[styles.row, { paddingHorizontal: inset }, flush && styles.flush]}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={[event.title, bubbleName, describeWhen(shown), where].filter(Boolean).join(', ')}
        onPress={onOpen}
        style={({ pressed }) => [styles.text, pressed && styles.pressed]}>
        <Text style={styles.title}>{event.title}</Text>
        <Text style={styles.when}>{describeWhen(shown)}</Text>
        <Text style={styles.line}>{[bubbleName, where].filter(Boolean).join(' · ')}</Text>
      </Pressable>
      <View style={styles.answer}>
        <Text style={styles.status}>
          {night ?? `${status.emoji} ${status.text}`}
        </Text>
        {!asking && !night && status.change ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`${status.change} for ${event.title}`}
            disabled={busy}
            hitSlop={8}
            onPress={() => (status.shortcut ? answer(status.shortcut) : setChoosing(true))}
            style={({ pressed }) => (pressed || busy) && styles.pressed}>
            <Text style={styles.change}>{status.change}</Text>
          </Pressable>
        ) : null}
      </View>
      {asking ? (
        <View accessibilityLabel={`Your answer to ${event.title}`} style={styles.choices}>
          {choicesFor(event.myResponse).map((choice) => (
            <Pressable
              key={choice.response}
              accessibilityRole="button"
              accessibilityLabel={`${choice.label} to ${event.title}`}
              disabled={busy}
              onPress={() => answer(choice.response)}
              style={({ pressed }) => [styles.choice, (pressed || busy) && styles.pressed]}>
              <Text style={styles.choiceLabel}>
                {choice.emoji} {choice.label}
              </Text>
            </Pressable>
          ))}
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { gap: 10, paddingVertical: 12 },
  flush: { paddingVertical: 0 },
  text: { gap: 2 },
  pressed: { opacity: 0.6 },
  title: { color: colors.ink, fontSize: 18, fontWeight: '700' },
  when: { color: colors.brand, fontSize: 15, fontWeight: '600' },
  line: { color: colors.quiet, fontSize: 15 },
  answer: { alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between' },
  status: { color: colors.ink, fontSize: 15, fontWeight: '600' },
  change: { color: colors.brand, fontSize: 15, fontWeight: '700' },
  choices: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  choice: { backgroundColor: colors.wash, borderRadius: 18, justifyContent: 'center', minHeight: 40, paddingHorizontal: 14 },
  choiceLabel: { color: colors.ink, fontSize: 15, fontWeight: '600' },
});
