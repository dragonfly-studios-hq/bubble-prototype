import type { Down } from '@bubble/shared';
import { ActionSheetIOS, Pressable, StyleSheet, Text, View } from 'react-native';

import { colors } from '@/theme';
import { Faces } from '@/ui/Faces';
import { SmallButton } from '@/ui/SmallButton';
import { downLine } from './rules';

/** One line above the chat while you're down tonight. A plan is one tap away as soon as someone else is too. */
export function DownStrip({ down, onPlan, onTakeBack }: { down: Down; onPlan(): void; onTakeBack(): void }) {
  const line = downLine(down);
  const matched = down.people.length > 0;
  const menu = () =>
    ActionSheetIOS.showActionSheetWithOptions({ options: ['I’m not down anymore', 'Cancel'], cancelButtonIndex: 1, destructiveButtonIndex: 0 }, (index) => {
      if (index === 0) onTakeBack();
    });
  return (
    <View style={styles.strip}>
      <Pressable accessibilityRole="button" accessibilityLabel={`${(line ?? '').replace(/\.$/, '')}. Change`} onPress={menu} style={({ pressed }) => [styles.words, pressed && styles.pressed]}>
        {matched ? <Faces people={down.people} /> : null}
        <Text numberOfLines={2} style={[styles.line, matched && styles.matched]}>
          {line}
        </Text>
      </Pressable>
      {matched ? <SmallButton label="Make a plan" onPress={onPlan} /> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  strip: { alignItems: 'center', flexDirection: 'row', gap: 10, minHeight: 48, paddingHorizontal: 16, paddingVertical: 5 },
  words: { alignItems: 'center', flex: 1, flexDirection: 'row', gap: 8, minHeight: 38 },
  line: { color: colors.quiet, flex: 1, fontSize: 14, lineHeight: 18 },
  matched: { color: colors.ink, fontSize: 15, fontWeight: '600' },
  pressed: { opacity: 0.6 },
});
