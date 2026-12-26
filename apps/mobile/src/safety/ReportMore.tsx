import type { ReportTarget } from '@bubble/shared';
import { useState } from 'react';
import { ActionSheetIOS, Pressable, StyleSheet } from 'react-native';

import { colors } from '@/theme';
import { Icon } from '@/ui/Icon';
import { ReportSheet } from './ReportSheet';

/** Three quiet dots beside something somebody else wrote. `name` says whose words they are, for VoiceOver. */
export function ReportMore({ target, name }: { target: ReportTarget; name: string }) {
  const [open, setOpen] = useState(false);
  const menu = () =>
    ActionSheetIOS.showActionSheetWithOptions({ options: ['Report', 'Cancel'], cancelButtonIndex: 1, destructiveButtonIndex: 0 }, (index) => {
      if (index === 0) setOpen(true);
    });
  return (
    <>
      <Pressable accessibilityRole="button" accessibilityLabel={`Options for ${name}`} hitSlop={12} onPress={menu} style={({ pressed }) => [styles.dots, pressed && styles.pressed]}>
        <Icon name="ellipsis" size={16} color={colors.quiet} />
      </Pressable>
      <ReportSheet target={open ? target : null} onClose={() => setOpen(false)} />
    </>
  );
}

const styles = StyleSheet.create({
  dots: { alignItems: 'center', height: 28, justifyContent: 'center', width: 28 },
  pressed: { opacity: 0.5 },
});
