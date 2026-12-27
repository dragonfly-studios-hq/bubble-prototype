import { Modal, Pressable, StyleSheet, Text, View } from 'react-native';

import { colors } from '@/theme';
import { Glass } from '@/ui/Glass';
import { Icon } from '@/ui/Icon';

export type AddChoice = 'life-update' | 'plan' | 'add-photo' | 'take-photo';

const CHOICES: { key: AddChoice; label: string; icon: string }[] = [
  { key: 'life-update', label: 'Share life update', icon: 'sparkles' },
  { key: 'plan', label: 'Create plan', icon: 'calendar' },
  { key: 'add-photo', label: 'Add photo', icon: 'photo' },
  { key: 'take-photo', label: 'Take photo', icon: 'camera' },
];

type Props = {
  visible: boolean;
  onClose(): void;
  onChoose(choice: AddChoice): void;
  /** Runs once the pop-up has finished closing, so a picker or camera isn't opened over it. */
  onDismissed(): void;
};

/** The pop-up above the message box's + button. */
export function AddMenu({ visible, onClose, onChoose, onDismissed }: Props) {
  return (
    <Modal animationType="fade" transparent visible={visible} onRequestClose={onClose} onDismiss={onDismissed}>
      <Pressable accessibilityLabel="Close" accessibilityRole="button" onPress={onClose} style={styles.backdrop}>
        <Glass style={styles.menu}>
          {CHOICES.map(({ key, label, icon }) => (
            <Pressable
              key={key}
              accessibilityRole="button"
              accessibilityLabel={label}
              onPress={() => onChoose(key)}
              style={({ pressed }) => [styles.row, pressed && styles.pressed]}>
              <View style={styles.icon}>
                <Icon name={icon} size={22} color={colors.ink} />
              </View>
              <Text style={styles.label}>{label}</Text>
            </Pressable>
          ))}
        </Glass>
      </Pressable>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { backgroundColor: 'rgba(64,39,79,0.18)', flex: 1, justifyContent: 'flex-end', paddingBottom: 96, paddingHorizontal: 12 },
  menu: { alignSelf: 'flex-start', borderRadius: 24, minWidth: 250, paddingVertical: 8 },
  row: { alignItems: 'center', flexDirection: 'row', gap: 14, minHeight: 50, paddingHorizontal: 18 },
  pressed: { backgroundColor: 'rgba(64,39,79,0.07)' },
  icon: { alignItems: 'center', width: 26 },
  label: { color: colors.ink, fontSize: 17, fontWeight: '600' },
});
