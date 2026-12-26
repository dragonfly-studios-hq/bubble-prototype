import { toBubbleError, type Contact } from '@bubble/shared';
import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { api } from '@/lib/supabase';
import { contactDetail } from '@/messages/rules';
import { colors } from '@/theme';
import { Field } from '@/ui/Field';
import { useLines } from '@/ui/useLines';
import { MAX_DESTINATIONS, bubbleDestination, personDestination, selectablePeople, type Destination } from './rules';

type Props = {
  bubbles: { id: string; name: string }[];
  chosen: Destination[];
  onToggle: (place: Destination) => void;
  /** People get a plain message, so they are unavailable for post types that need a bubble. */
  peopleLocked: boolean;
  disabled?: boolean;
};

type People = { status: 'loading' } | { status: 'ready'; contacts: Contact[] } | { status: 'error'; problem: string };

const PEOPLE_SHOWN = 6;

/** Where the post goes: tick any of your bubbles and people. */
export function DestinationPicker({ bubbles, chosen, onToggle, peopleLocked, disabled = false }: Props) {
  const lines = useLines();
  const [people, setPeople] = useState<People>({ status: 'loading' });
  const [query, setQuery] = useState('');
  const [all, setAll] = useState(false);

  useEffect(() => {
    let live = true;
    api
      .listContacts()
      .then((contacts) => live && setPeople({ status: 'ready', contacts }))
      .catch((error) => live && setPeople({ status: 'error', problem: toBubbleError(error).message }));
    return () => {
      live = false;
    };
  }, []);

  const full = chosen.length >= MAX_DESTINATIONS;
  const row = (place: Destination, detail: string, locked: boolean) => {
    const on = chosen.some((d) => d.key === place.key);
    const off = disabled || locked || (full && !on);
    return (
      <Pressable
        key={place.key}
        accessibilityRole="checkbox"
        accessibilityLabel={`${place.kind === 'bubble' ? 'Post to' : 'Message'} ${place.name}`}
        accessibilityState={{ checked: on, disabled: off }}
        disabled={off}
        onPress={() => onToggle(place)}
        style={({ pressed }) => [styles.row, off && !on && styles.off, pressed && styles.pressed]}>
        <View style={styles.text}>
          <Text style={styles.name}>{place.name}</Text>
          {detail ? (
            <Text numberOfLines={1} style={styles.detail}>
              {detail}
            </Text>
          ) : null}
        </View>
        <View style={[styles.box, on && [styles.boxOn, lines.chosen]]}>{on ? <Text style={styles.tick}>✓</Text> : null}</View>
      </Pressable>
    );
  };

  const matches = people.status === 'ready' ? selectablePeople(people.contacts, query) : [];
  const shown = all || query.trim() ? matches : matches.slice(0, PEOPLE_SHOWN);
  return (
    <View style={styles.wrap}>
      {bubbles.length > 0 ? <Text style={styles.heading}>Bubbles</Text> : null}
      {bubbles.map((bubble) => row(bubbleDestination(bubble), '', false))}
      <Text style={styles.heading}>People</Text>
      {peopleLocked ? <Text style={styles.detail}>Switch to Update to send this to people.</Text> : null}
      {people.status === 'loading' ? <Text style={styles.detail}>Loading people…</Text> : null}
      {people.status === 'error' ? <Text style={styles.detail}>We couldn’t load your people. {people.problem}</Text> : null}
      {people.status === 'ready' && people.contacts.length > PEOPLE_SHOWN ? (
        <Field label="Search people" autoCapitalize="none" onChangeText={setQuery} placeholder="Name or bubble" value={query} />
      ) : null}
      {people.status === 'ready' && matches.length === 0 ? (
        <Text style={styles.detail}>{people.contacts.length === 0 ? 'People you share a bubble with will show up here.' : 'No one matches that.'}</Text>
      ) : null}
      {shown.map((person) => row(personDestination(person), contactDetail(person), peopleLocked))}
      {!all && !query.trim() && matches.length > PEOPLE_SHOWN ? (
        <Pressable accessibilityRole="button" onPress={() => setAll(true)} style={styles.more}>
          <Text style={styles.moreText}>Show all {matches.length} people</Text>
        </Pressable>
      ) : null}
      {full ? <Text style={styles.detail}>You can choose up to {MAX_DESTINATIONS} places.</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: 4 },
  heading: { color: colors.quiet, fontSize: 13, fontWeight: '700', letterSpacing: 0.4, marginTop: 8, textTransform: 'uppercase' },
  row: { alignItems: 'center', flexDirection: 'row', gap: 12, minHeight: 52, paddingVertical: 6 },
  pressed: { opacity: 0.6 },
  off: { opacity: 0.4 },
  text: { flex: 1 },
  name: { color: colors.ink, fontSize: 17, fontWeight: '600' },
  detail: { color: colors.quiet, fontSize: 14 },
  box: { alignItems: 'center', borderColor: colors.edge, borderRadius: 11, borderWidth: 2, height: 24, justifyContent: 'center', width: 24 },
  boxOn: { backgroundColor: colors.brand },
  tick: { color: colors.onBrand, fontSize: 14, fontWeight: '800' },
  more: { minHeight: 44, justifyContent: 'center' },
  moreText: { color: colors.brand, fontSize: 15, fontWeight: '600' },
});
