import DateTimePicker from '@react-native-community/datetimepicker';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { colors } from '@/theme';
import { addDays, fromDateString, fromTimeString, toDateString, toTimeString } from './rules';

type DateProps = { label: string; value: string; onChange(value: string): void; onRemove?: () => void };

/** A calendar day, chosen with the system picker. */
export function DateRow({ label, value, onChange, onRemove }: DateProps) {
  return (
    <View style={styles.row}>
      <Text style={styles.label}>{label}</Text>
      <DateTimePicker
        accessibilityLabel={label}
        display="compact"
        minimumDate={fromDateString(toDateString(new Date()))}
        mode="date"
        onValueChange={(_event, date) => onChange(toDateString(date))}
        value={fromDateString(value)}
      />
      {onRemove ? (
        <Pressable accessibilityRole="button" accessibilityLabel={`Remove ${label}`} hitSlop={8} onPress={onRemove}>
          <Text style={styles.remove}>✕</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

export function TimeRow({ label, value, onChange }: { label: string; value: string; onChange(value: string): void }) {
  return (
    <View style={styles.row}>
      <Text style={styles.label}>{label}</Text>
      <DateTimePicker
        accessibilityLabel={label}
        display="compact"
        minuteInterval={5}
        mode="time"
        onValueChange={(_event, date) => onChange(toTimeString(date))}
        value={fromTimeString(value)}
      />
    </View>
  );
}

export const tomorrow = () => addDays(toDateString(new Date()), 1);

const styles = StyleSheet.create({
  row: { alignItems: 'center', flexDirection: 'row', gap: 12, justifyContent: 'space-between', minHeight: 44 },
  label: { color: colors.ink, flex: 1, fontSize: 16, fontWeight: '600' },
  remove: { color: colors.quiet, fontSize: 18, paddingHorizontal: 6 },
});
