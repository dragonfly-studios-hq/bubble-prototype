import { Pressable, StyleSheet } from 'react-native';

import { Icon } from './Icon';

/** A round control that stays readable on any cover. */
export function CoverIcon({ icon, label, onPress }: { icon: string; label: string; onPress(): void }) {
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} hitSlop={6} onPress={onPress} style={({ pressed }) => [styles.icon, pressed && styles.pressed]}>
      <Icon name={icon} size={18} color="#ffffff" />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  icon: { alignItems: 'center', backgroundColor: 'rgba(14,11,17,0.42)', borderRadius: 19, height: 38, justifyContent: 'center', width: 38 },
  pressed: { opacity: 0.6 },
});
