import { useState } from 'react';
import { Modal, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { colors } from '@/theme';
import { BubbleMenu } from '@/ui/BubbleMenu';
import { Button } from '@/ui/Button';
import { durationOptions, type DateSlot, type DurationKey } from './form';
import { DateRow, TimeRow } from './PickerRows';

type Props = {
  /** The date being added or changed; null keeps the sheet closed. */
  slot: DateSlot | null;
  title: string;
  /** Dates already on the plan, which this one can't repeat. */
  taken: string[];
  onSave(slot: DateSlot): void;
  onClose(): void;
};

/** One date with its start time and, if you like, how long it lasts. */
export function DateSheet({ slot, title, taken, onSave, onClose }: Props) {
  return (
    <Modal animationType="slide" presentationStyle="pageSheet" visible={slot !== null} onRequestClose={onClose}>
      {slot ? <Form slot={slot} title={title} taken={taken} onSave={onSave} onClose={onClose} /> : null}
    </Modal>
  );
}

function Form({ slot, title, taken, onSave, onClose }: Omit<Props, 'slot'> & { slot: DateSlot }) {
  const [date, setDate] = useState(slot.date);
  const [time, setTime] = useState(slot.time);
  const [duration, setDuration] = useState<DurationKey>(slot.duration);
  const repeated = taken.includes(date);
  return (
    <SafeAreaView style={styles.screen}>
      <ScrollView contentContainerStyle={styles.body} keyboardShouldPersistTaps="handled">
        <Text accessibilityRole="header" style={styles.title}>
          {title}
        </Text>
        <View style={styles.card}>
          <DateRow label="Date" value={date} onChange={setDate} />
          <TimeRow label="Start time" value={time} onChange={setTime} />
        </View>
        <BubbleMenu label="Duration" caption="Duration" icon="clock" options={durationOptions(duration === 'none' ? null : Number(duration))} value={duration} onChange={setDuration} />
        {repeated ? (
          <Text accessibilityRole="alert" style={styles.error}>
            That date is already on the plan. Choose a different one.
          </Text>
        ) : null}
        <Button label="Save" disabled={repeated} onPress={() => onSave({ date, time, duration })} />
        <Button label="Cancel" variant="quiet" onPress={onClose} />
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { backgroundColor: colors.canvas, flex: 1 },
  body: { gap: 16, padding: 20 },
  title: { color: colors.ink, fontSize: 22, fontWeight: '700' },
  card: { backgroundColor: colors.card, borderColor: colors.edge, borderRadius: 14, borderWidth: 1, gap: 4, paddingHorizontal: 14, paddingVertical: 6 },
  error: { color: colors.danger, fontSize: 15 },
});
