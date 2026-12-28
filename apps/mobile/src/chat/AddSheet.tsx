import { useRef } from 'react';
import { Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { colors } from '@/theme';
import { Icon } from '@/ui/Icon';

export type AddItem = {
  icon: string;
  label: string;
  hint?: string;
  /** Wait until the sheet is gone, for things iOS can't open on top of it. */
  after?: boolean;
  run(): void;
};

/** Everything you can start in a bubble, behind the one plus beside the message box. */
export function AddSheet({ items, onClose }: { items: AddItem[] | null; onClose(): void }) {
  const { bottom } = useSafeAreaInsets();
  const waiting = useRef<(() => void) | null>(null);
  const pick = (item: AddItem) => {
    if (item.after) waiting.current = item.run;
    onClose();
    if (!item.after) item.run();
  };
  const gone = () => {
    const run = waiting.current;
    waiting.current = null;
    run?.();
  };
  return (
    <Modal animationType="fade" onDismiss={gone} onRequestClose={onClose} transparent visible={items !== null}>
      <Pressable accessibilityLabel="Close" onPress={onClose} style={styles.shade} />
      <View accessibilityViewIsModal style={[styles.sheet, { paddingBottom: bottom + 8 }]}>
        {items?.map((item, index) => (
          <Pressable
            key={item.label}
            accessibilityRole="button"
            accessibilityLabel={item.hint ? `${item.label}. ${item.hint}` : item.label}
            onPress={() => pick(item)}
            style={({ pressed }) => [styles.row, pressed && styles.pressed]}>
            <Icon name={item.icon} size={21} color={colors.ink} />
            <View style={[styles.words, index > 0 && styles.line]}>
              <Text style={styles.label}>{item.label}</Text>
              {item.hint ? <Text style={styles.hint}>{item.hint}</Text> : null}
            </View>
          </Pressable>
        ))}
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  shade: { backgroundColor: 'rgba(10,8,12,0.45)', flex: 1 },
  sheet: { backgroundColor: colors.card, borderTopLeftRadius: 28, borderTopRightRadius: 28, bottom: 0, left: 0, paddingLeft: 22, paddingTop: 10, position: 'absolute', right: 0 },
  row: { alignItems: 'center', flexDirection: 'row', gap: 16 },
  words: { alignItems: 'center', borderTopColor: 'transparent', borderTopWidth: StyleSheet.hairlineWidth, flex: 1, flexDirection: 'row', gap: 12, justifyContent: 'space-between', minHeight: 54, paddingRight: 22 },
  line: { borderTopColor: colors.edge },
  label: { color: colors.ink, fontSize: 17, fontWeight: '600' },
  hint: { color: colors.quiet, flexShrink: 1, fontSize: 14, textAlign: 'right' },
  pressed: { opacity: 0.6 },
});
