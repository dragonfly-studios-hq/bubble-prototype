import type { Bubble, EventDetail } from '@bubble/shared';
import { useRouter } from 'expo-router';
import { ActionSheetIOS, Alert, Pressable, StyleSheet, Text, View } from 'react-native';

import { deviceTimeZone } from '@/events/rules';
import { colors } from '@/theme';
import { Button } from '@/ui/Button';
import { Icon } from '@/ui/Icon';
import { Section } from '@/ui/Section';
import { guestsOf, listNames, opensLabel } from './rules';

type Props = { event: EventDetail; bubble: Bubble; userId: string; now: number; busy: boolean; onSay(words: string): void; onShare(userId: string, on: boolean): void; onLastCall(): void };

/** The host's own part of the page: who to expect, what they told you, and the few things only a host can do. */
export function HostTools({ event, bubble, userId, now, busy, onSay, onShare, onLastCall }: Props) {
  const router = useRouter();
  const house = event.house!;
  const { coming, deciding } = guestsOf(event);
  const open = event.phase === 'open';
  const owner = event.organizerId === userId;
  const guests = [...coming, ...deciding];
  const tiles = open
    ? [{ n: house.inside.length, label: 'inside' }, { n: coming.filter((g) => !house.inside.some((p) => p.userId === g.userId)).length, label: 'on the way' }]
    : [{ n: coming.length, label: 'coming' }, { n: deciding.length, label: 'deciding' }];

  const say = () =>
    Alert.prompt('Say something', 'Everyone who’s coming will see it.', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Send', onPress: (words?: string) => words?.trim() && onSay(words) },
    ]);

  function share() {
    const people = bubble.members.filter((m) => m.userId !== userId);
    const has = (id: string) => house.cohosts.some((c) => c.userId === id);
    ActionSheetIOS.showActionSheetWithOptions(
      {
        title: 'Share the keys',
        message: 'They can do everything a host can, for this one night.',
        options: [...people.map((p) => (has(p.userId) ? `Take back from ${p.displayName}` : p.displayName)), 'Cancel'],
        cancelButtonIndex: people.length,
      },
      (index) => {
        const person = people[index];
        if (person) onShare(person.userId, !has(person.userId));
      },
    );
  }

  return (
    <>
      <View style={styles.tiles}>
        {tiles.map((tile) => (
          <View key={tile.label} accessible accessibilityLabel={`${tile.n} ${tile.label}`} style={styles.tile}>
            <Text style={styles.number}>{tile.n}</Text>
            <Text style={styles.label}>{tile.label}</Text>
          </View>
        ))}
      </View>
      {house.guestNotes && house.guestNotes.length > 0 ? (
        <Section title="Good to know">
          {house.guestNotes.map((note) => (
            <Text key={note.userId} style={styles.note}>
              <Text style={styles.strong}>{note.displayName}</Text> {note.note}
            </Text>
          ))}
        </Section>
      ) : null}
      <Section title="Only you can">
        <View style={styles.card}>
          <Tool icon="quote.bubble" label="Say something" detail="A few words to everyone coming" busy={busy} onPress={say} />
          {owner && bubble.members.length > 1 ? (
            <Tool icon="key" label="Share the keys" detail={house.cohosts.length > 0 ? `${listNames(house.cohosts.map((c) => c.displayName))} can host too` : 'Let someone host with you'} busy={busy} onPress={share} />
          ) : null}
          {guests.length > 1 ? (
            <Tool
              icon="person.2"
              label="Introduce two guests"
              detail="So nobody only knows you"
              busy={busy}
              onPress={() => router.push({ pathname: '/introduce', params: { among: guests.map((g) => g.userId).join(',') } })}
            />
          ) : null}
        </View>
        {open ? (
          <Button
            label="Last call"
            variant="soft"
            disabled={busy}
            onPress={() => Alert.alert('Call it a night?', 'The door closes and this page becomes the morning after.', [{ text: 'Not yet', style: 'cancel' }, { text: 'Last call', onPress: onLastCall }])}
          />
        ) : Date.parse(house.opensFrom) > now ? (
          <Text style={styles.later}>You can open the door {opensLabel(house, now, deviceTimeZone())}.</Text>
        ) : null}
      </Section>
    </>
  );
}

function Tool({ icon, label, detail, busy, onPress }: { icon: string; label: string; detail: string; busy: boolean; onPress(): void }) {
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={`${label}. ${detail}`} disabled={busy} onPress={onPress} style={({ pressed }) => [styles.tool, (pressed || busy) && styles.dim]}>
      <Icon name={icon} size={22} color={colors.ink} />
      <View style={styles.words}>
        <Text style={styles.toolLabel}>{label}</Text>
        <Text numberOfLines={1} style={styles.detail}>
          {detail}
        </Text>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  tiles: { flexDirection: 'row', gap: 10 },
  tile: { backgroundColor: colors.card, borderRadius: 20, flex: 1, paddingHorizontal: 16, paddingVertical: 14 },
  number: { color: colors.ink, fontSize: 34, fontWeight: '700', letterSpacing: -1 },
  label: { color: colors.quiet, fontSize: 15 },
  note: { color: colors.ink, fontSize: 17, lineHeight: 24 },
  strong: { fontWeight: '700' },
  card: { backgroundColor: colors.card, borderRadius: 20, paddingHorizontal: 16, paddingVertical: 4 },
  tool: { alignItems: 'center', flexDirection: 'row', gap: 14, minHeight: 60, paddingVertical: 8 },
  words: { flex: 1, gap: 2 },
  toolLabel: { color: colors.ink, fontSize: 17, fontWeight: '600' },
  detail: { color: colors.quiet, fontSize: 14 },
  later: { color: colors.quiet, fontSize: 15, paddingTop: 2 },
  dim: { opacity: 0.6 },
});
