import type { ReactNode } from 'react';
import { Pressable, StyleSheet, Text } from 'react-native';

import { colors } from '@/theme';
import { Icon } from '@/ui/Icon';
import { SwipeRow } from '@/ui/SwipeRow';

type Props = {
  /** Names the row for screen readers, e.g. "Date option 1: Sat, Mar 7". */
  label: string;
  /** A green check says this is the one the plan uses. */
  selected: boolean;
  /** False when it is the only option, which is selected whatever you do. */
  canSelect: boolean;
  votes: number;
  onSelect(): void;
  onPress(): void;
  onDelete?: () => void;
  children: ReactNode;
};

/** A date or place on the edit form: tap the circle to choose it, tap the row to change it, slide it left to delete. */
export function SelectRow({ label, selected, canSelect, votes, onSelect, onPress, onDelete, children }: Props) {
  return (
    <SwipeRow label={label} onPress={onPress} onDelete={onDelete}>
      <Pressable
        accessibilityRole="radio"
        accessibilityLabel={`Choose ${label}`}
        accessibilityState={{ selected, disabled: !canSelect }}
        disabled={!canSelect}
        hitSlop={8}
        onPress={onSelect}>
        <Icon name={selected ? 'checkmark.circle.fill' : 'circle'} size={24} color={selected ? colors.good : colors.quiet} />
      </Pressable>
      {children}
      {votes > 0 ? <Text style={styles.votes}>{votes === 1 ? '1 vote' : `${votes} votes`}</Text> : null}
    </SwipeRow>
  );
}

const styles = StyleSheet.create({
  votes: { color: colors.quiet, fontSize: 13 },
});
