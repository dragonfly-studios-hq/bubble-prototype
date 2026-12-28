import type { Bubble, ChatMessage } from '@bubble/shared';
import { useState } from 'react';
import { Keyboard, Pressable, StyleSheet, Text } from 'react-native';

import type { Theme } from '@/looks/looks';
import type { PreparedFile } from '@/media/rules';
import { colors } from '@/theme';
import { Icon } from '@/ui/Icon';
import { draftFrom, type Draft } from './draft';
import { kindOf } from './kinds';
import { UpdateSheet } from './UpdateSheet';

type Props = { bubble: Bubble; theme: Theme; draft: { body: string; files: PreparedFile[]; clear(): void }; onMade(message: ChatMessage): void };

/** One quiet line above the message box when what is being typed is something you did: make it a card instead. */
export function Offer({ bubble, theme, draft, onMade }: Props) {
  const [open, setOpen] = useState<{ from: Draft; text: string; files: PreparedFile[] } | null>(null);
  const from = draftFrom(draft.body);
  return (
    <>
      {from && !open ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`Spill it: make a card for ${from.title}`}
          onPress={() => {
            Keyboard.dismiss();
            setOpen({ from, text: draft.body, files: draft.files });
          }}
          style={({ pressed }) => [styles.offer, pressed && styles.pressed]}>
          <Icon name={kindOf(from.type).icon} size={15} color={colors.ink} />
          <Text style={styles.label}>Spill it</Text>
          <Text numberOfLines={1} style={styles.title}>
            {from.title}
          </Text>
        </Pressable>
      ) : null}
      {open ? (
        <UpdateSheet
          bubble={bubble}
          files={open.files}
          from={open.from}
          onClose={() => setOpen(null)}
          onMade={(message) => {
            setOpen(null);
            draft.clear();
            onMade(message);
          }}
          text={open.text}
          theme={theme}
        />
      ) : null}
    </>
  );
}

const styles = StyleSheet.create({
  offer: { alignItems: 'center', alignSelf: 'flex-start', backgroundColor: colors.card, borderColor: colors.edge, borderRadius: 18, borderWidth: StyleSheet.hairlineWidth, flexDirection: 'row', gap: 7, marginLeft: 44, maxWidth: '80%', minHeight: 36, paddingHorizontal: 13 },
  pressed: { opacity: 0.6 },
  label: { color: colors.ink, fontSize: 15, fontWeight: '600' },
  title: { color: colors.quiet, flexShrink: 1, fontSize: 15 },
});
