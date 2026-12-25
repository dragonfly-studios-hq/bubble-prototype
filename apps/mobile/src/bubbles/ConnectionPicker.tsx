import { toBubbleError, type Contact } from '@bubble/shared';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';

import { api } from '@/lib/supabase';
import { colors } from '@/theme';
import { Icon } from '@/ui/Icon';

type Load = { status: 'loading' } | { status: 'error'; problem: string } | { status: 'ready'; people: Contact[] };

/** Search your connections and tap to invite. Nobody is listed until you type, and the people you've chosen stay pinned on top. Blocked people are left out. */
export function ConnectionPicker({ selected, onToggle, locked }: { selected: ReadonlyMap<string, Contact>; onToggle(person: Contact): void; locked?: boolean }) {
  const [load, setLoad] = useState<Load>({ status: 'loading' });
  const [attempt, setAttempt] = useState(0);
  const [query, setQuery] = useState('');

  useEffect(() => {
    let live = true;
    api
      .listContacts()
      .then((people) => live && setLoad({ status: 'ready', people: people.filter((p) => !p.blockedByMe) }))
      .catch((error) => live && setLoad({ status: 'error', problem: toBubbleError(error).message }));
    return () => {
      live = false;
    };
  }, [attempt]);

  const people = load.status === 'ready' ? load.people : [];
  const needle = query.trim().toLowerCase();
  const matches = needle ? people.filter((p) => !selected.has(p.userId) && p.displayName.toLowerCase().includes(needle)) : [];
  const alreadyChosen = needle ? people.some((p) => selected.has(p.userId) && p.displayName.toLowerCase().includes(needle)) : false;

  function pick(person: Contact) {
    onToggle(person);
    setQuery('');
  }

  return (
    <View style={styles.wrap}>
      <View style={styles.head}>
        <Text accessibilityRole="header" style={styles.title}>
          Invite people
        </Text>
      </View>
      {load.status === 'loading' ? (
        <ActivityIndicator color={colors.brand} style={styles.pad} />
      ) : load.status === 'error' ? (
        <View style={styles.pad}>
          <Text style={styles.quiet}>{load.problem}</Text>
          <Pressable
            accessibilityRole="button"
            onPress={() => {
              setLoad({ status: 'loading' });
              setAttempt((n) => n + 1);
            }}>
            <Text style={styles.link}>Try again</Text>
          </Pressable>
        </View>
      ) : people.length === 0 ? (
        <Text style={styles.quiet}>Your connections show up here once you share a bubble with someone. Use an invite link to bring in someone new.</Text>
      ) : (
        <>
          {selected.size > 0 ? (
            <View style={styles.chips}>
              {[...selected.values()].map((person) => (
                <Pressable
                  key={person.userId}
                  accessibilityRole="button"
                  accessibilityLabel={`Remove ${person.displayName}`}
                  disabled={locked}
                  onPress={() => onToggle(person)}
                  style={({ pressed }) => [styles.chip, pressed && styles.dim]}>
                  <Text style={styles.chipText}>{person.displayName}</Text>
                  <Icon name="xmark" size={12} color={colors.onBrand} />
                </Pressable>
              ))}
            </View>
          ) : null}
          <View style={styles.search}>
            <Icon name="magnifyingglass" size={18} />
            <TextInput
              accessibilityLabel="Search your connections"
              autoCapitalize="none"
              autoCorrect={false}
              onChangeText={setQuery}
              placeholder="Search your connections"
              placeholderTextColor={colors.quiet}
              returnKeyType="search"
              style={styles.searchInput}
              value={query}
            />
          </View>
          {matches.map((person) => (
            <Pressable
              key={person.userId}
              accessibilityRole="button"
              accessibilityLabel={`Invite ${person.displayName}`}
              disabled={locked}
              onPress={() => pick(person)}
              style={({ pressed }) => [styles.row, pressed && styles.dim]}>
              <View style={styles.who}>
                <Text style={styles.name}>{person.displayName}</Text>
                {person.bubbles.length ? (
                  <Text numberOfLines={1} style={styles.sub}>
                    {person.bubbles.join(' · ')}
                  </Text>
                ) : null}
              </View>
              <Icon name="plus" size={18} color={colors.brand} />
            </Pressable>
          ))}
          {needle && matches.length === 0 && !alreadyChosen ? <Text style={styles.quiet}>No one called “{query.trim()}” in your connections.</Text> : null}
        </>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: 10 },
  head: { alignItems: 'baseline', flexDirection: 'row', justifyContent: 'space-between' },
  title: { color: colors.ink, fontSize: 20, fontWeight: '800' },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: { alignItems: 'center', backgroundColor: colors.brand, borderRadius: 18, flexDirection: 'row', gap: 8, minHeight: 36, paddingHorizontal: 14 },
  chipText: { color: colors.onBrand, fontSize: 15, fontWeight: '700' },
  pad: { paddingVertical: 12 },
  quiet: { color: colors.quiet, fontSize: 15, lineHeight: 21 },
  link: { color: colors.brand, fontSize: 15, fontWeight: '700', paddingVertical: 6 },
  search: { alignItems: 'center', backgroundColor: colors.card, borderColor: colors.edge, borderRadius: 14, borderWidth: 1, flexDirection: 'row', gap: 8, paddingHorizontal: 14 },
  searchInput: { color: colors.ink, flex: 1, fontSize: 16, minHeight: 46 },
  row: { alignItems: 'center', flexDirection: 'row', gap: 12, justifyContent: 'space-between', paddingVertical: 10 },
  dim: { opacity: 0.6 },
  who: { flex: 1, gap: 2 },
  name: { color: colors.ink, fontSize: 17, fontWeight: '600' },
  sub: { color: colors.quiet, fontSize: 13 },
});
