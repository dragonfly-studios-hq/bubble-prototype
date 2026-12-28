import type { House, ReportTarget } from '@bubble/shared';
import { useState } from 'react';
import { ActionSheetIOS, Alert, Pressable, StyleSheet, Text, View } from 'react-native';

import { ReportSheet } from '@/safety/ReportSheet';
import { colors } from '@/theme';
import { Section } from '@/ui/Section';
import { SmallButton } from '@/ui/SmallButton';

type Props = { needs: House['needs']; hosting: boolean; userId: string; busy: boolean; onAdd(): void; onClaim(id: string, on: boolean): void; onRemove(id: string): void };

/** What the house is short of, and who's bringing it. Hosts add; anyone can take one. */
export function HouseNeeds({ needs, hosting, userId, busy, onAdd, onClaim, onRemove }: Props) {
  const [reporting, setReporting] = useState<ReportTarget | null>(null);
  if (needs.length === 0 && !hosting) return null;

  const manage = (need: House['needs'][number]) =>
    Alert.alert(need.title, undefined, [
      ...(need.claimedBy ? [{ text: 'Ask someone else', onPress: () => onClaim(need.id, false) }] : []),
      { text: 'Remove', style: 'destructive' as const, onPress: () => onRemove(need.id) },
      { text: 'Cancel', style: 'cancel' as const },
    ]);
  const guestMenu = (need: House['needs'][number]) =>
    ActionSheetIOS.showActionSheetWithOptions({ title: need.title, options: ['Report', 'Cancel'], cancelButtonIndex: 1, destructiveButtonIndex: 0 }, (index) => {
      if (index === 0) setReporting({ words: 'need', id: need.id });
    });

  return (
    <Section title={hosting ? 'The house needs' : 'Bring something?'}>
      {needs.length > 0 ? (
        <View style={styles.card}>
          {needs.map((need) => {
            const mine = need.claimedBy?.userId === userId;
            const free = need.claimedBy === null;
            const who = mine ? 'You’ve got it' : free ? 'Nobody yet' : `${need.claimedBy!.displayName}’s got it`;
            return (
              <View key={need.id} style={styles.row}>
                <Pressable accessibilityRole="button" accessibilityLabel={`${need.title}, ${who}`} disabled={busy} onPress={() => (hosting ? manage(need) : guestMenu(need))} style={styles.words}>
                  <Text style={styles.title}>{need.title}</Text>
                  <Text style={styles.who}>{who}</Text>
                </Pressable>
                {mine || (free && !hosting) ? (
                  <SmallButton label={mine ? 'Hand back' : 'I’ve got it'} name={mine ? `Hand back ${need.title}` : `I’ve got ${need.title}`} quiet={mine} disabled={busy} onPress={() => onClaim(need.id, !mine)} />
                ) : null}
              </View>
            );
          })}
        </View>
      ) : null}
      {hosting ? (
        <Pressable accessibilityRole="button" disabled={busy} hitSlop={8} onPress={onAdd} style={({ pressed }) => pressed && styles.dim}>
          <Text style={styles.add}>{needs.length === 0 ? 'Ask for ice, chairs, a playlist…' : 'Ask for something else'}</Text>
        </Pressable>
      ) : null}
      <ReportSheet target={reporting} onClose={() => setReporting(null)} />
    </Section>
  );
}

const styles = StyleSheet.create({
  card: { backgroundColor: colors.card, borderRadius: 20, paddingHorizontal: 16, paddingVertical: 4 },
  row: { alignItems: 'center', flexDirection: 'row', gap: 12, minHeight: 60, paddingVertical: 8 },
  words: { flex: 1, gap: 2 },
  title: { color: colors.ink, fontSize: 17, fontWeight: '600' },
  who: { color: colors.quiet, fontSize: 14 },
  add: { color: colors.quiet, fontSize: 16, fontWeight: '600', paddingVertical: 6 },
  dim: { opacity: 0.6 },
});
