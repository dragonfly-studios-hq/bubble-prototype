import type { Birthday } from '@bubble/shared';
import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { Chips } from '@/feed/Chips';
import { api } from '@/lib/supabase';
import { birthdayLine } from '@/people/rules';
import { colors } from '@/theme';
import { Button } from '@/ui/Button';
import { Section } from '@/ui/Section';
import { useAction } from '@/ui/useAction';

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'].map((label, i) => ({ key: String(i + 1), label }));
const DAYS = [31, 29, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];

/** Your birthday, as a day and a month. `saved` is undefined until it is known. */
export function BirthdayPicker({ saved, onSaved }: { saved: Birthday | null | undefined; onSaved(birthday: Birthday | null): void }) {
  const action = useAction();
  const [open, setOpen] = useState(false);
  const [month, setMonth] = useState('1');
  if (saved === undefined) return null;
  const at = Number(month);

  const save = (birthday: Birthday | null) =>
    action.run(async () => {
      onSaved(await api.setBirthday(birthday));
      setOpen(false);
    });
  const start = () => {
    setMonth(String(saved?.month ?? 1));
    setOpen(true);
  };

  return (
    <Section title="Birthday" hint="Your people hear about it the day before. We never ask for the year.">
      {open ? (
        <View style={styles.pick}>
          <Chips label="Month" options={MONTHS} value={month} onChange={setMonth} />
          <View style={styles.days}>
            {Array.from({ length: DAYS[at - 1]! }, (_, i) => i + 1).map((day) => {
              const on = saved?.month === at && saved.day === day;
              return (
                <Pressable key={day} accessibilityRole="button" accessibilityLabel={birthdayLine({ month: at, day })} accessibilityState={{ selected: on, disabled: action.busy }} disabled={action.busy} onPress={() => void save({ month: at, day })} style={({ pressed }) => [styles.day, on && styles.on, pressed && styles.pressed]}>
                  <Text style={[styles.number, on && styles.onNumber]}>{day}</Text>
                </Pressable>
              );
            })}
          </View>
          {saved ? <Button busy={action.busy} label="Take it off" variant="quiet" onPress={() => void save(null)} /> : null}
        </View>
      ) : (
        <Button label={saved ? birthdayLine(saved) : 'Add your birthday'} variant="soft" onPress={start} />
      )}
      {action.problem ? (
        <Text accessibilityRole="alert" style={styles.error}>
          {action.problem}
        </Text>
      ) : null}
    </Section>
  );
}

const styles = StyleSheet.create({
  pick: { gap: 12 },
  days: { flexDirection: 'row', flexWrap: 'wrap' },
  day: { alignItems: 'center', borderRadius: 24, height: 46, justifyContent: 'center', width: '14.28%' },
  on: { backgroundColor: colors.brand },
  number: { color: colors.ink, fontSize: 17, fontVariant: ['tabular-nums'] },
  onNumber: { color: colors.onBrand, fontWeight: '700' },
  pressed: { opacity: 0.5 },
  error: { color: colors.danger, fontSize: 15 },
});
