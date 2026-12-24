import { toBubbleError, type Contact } from '@bubble/shared';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';

import { api } from '@/lib/supabase';
import { colors } from '@/theme';
import { Icon } from '@/ui/Icon';

const FIRST = 5;

type Load = { status: 'loading' } | { status: 'error'; problem: string } | { status: 'ready'; people: Contact[] };

/** Your connections, searchable, with a tick to choose who to invite. Blocked people are left out. */
export function ConnectionPicker({ selected, onToggle, locked }: { selected: ReadonlySet<string>; onToggle(person: Contact): void; locked?: boolean }) {
  const [load, setLoad] = useState<Load>({ status: 'loading' });
  const [attempt, setAttempt] = useState(0);
  const [query, setQuery] = useState('');
  const [all, setAll] = useState(false);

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
  const matches = needle ? people.filter((p) => p.displayName.toLowerCase().includes(needle)) : people;
  const shown = needle || all ? matches : matches.slice(0, FIRST);

  return (
    <View style={styles.wrap}>
      <View style={styles.head}>
        <Text accessibilityRole="header" style={styles.title}>
          Invite people
        </Text>
        {selected.size > 0 ? <Text style={styles.count}>{selected.size} selected</Text> : null}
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
          {shown.map((person) => {
            const on = selected.has(person.userId);
            return (
              <Pressable
                key={person.userId}
                accessibilityRole="checkbox"
                accessibilityLabel={`Invite ${person.displayName}`}
                accessibilityState={{ checked: on, disabled: !!locked }}
                disabled={locked}
                onPress={() => onToggle(person)}
                style={({ pressed }) => [styles.row, pressed && styles.dim]}>
                <View style={styles.who}>
                  <Text style={styles.name}>{person.displayName}</Text>
                  {person.bubbles.length ? (
                    <Text numberOfLines={1} style={styles.sub}>
                      {person.bubbles.join(' · ')}
                    </Text>
                  ) : null}
                </View>
                <View style={[styles.box, on && styles.boxOn]}>{on ? <Icon name="checkmark" size={14} color="#fff" /> : null}</View>
              </Pressable>
            );
          })}
          {needle && matches.length === 0 ? <Text style={styles.quiet}>No one called “{query.trim()}” in your connections.</Text> : null}
          {!needle && !all && matches.length > FIRST ? (
            <Pressable accessibilityRole="button" onPress={() => setAll(true)}>
              <Text style={styles.link}>Show all {matches.length} people</Text>
            </Pressable>
          ) : null}
        </>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: 10 },
  head: { alignItems: 'baseline', flexDirection: 'row', justifyContent: 'space-between' },
  title: { color: colors.ink, fontSize: 20, fontWeight: '800' },
  count: { color: colors.brand, fontSize: 14, fontWeight: '700' },
  pad: { paddingVertical: 12 },
  quiet: { color: colors.quiet, fontSize: 15, lineHeight: 21 },
  link: { color: colors.brand, fontSize: 15, fontWeight: '700', paddingVertical: 6 },
  search: { alignItems: 'center', backgroundColor: '#fff', borderColor: colors.edge, borderRadius: 14, borderWidth: 1, flexDirection: 'row', gap: 8, paddingHorizontal: 14 },
  searchInput: { color: colors.ink, flex: 1, fontSize: 16, minHeight: 46 },
  row: { alignItems: 'center', flexDirection: 'row', gap: 12, justifyContent: 'space-between', paddingVertical: 10 },
  dim: { opacity: 0.6 },
  who: { flex: 1, gap: 2 },
  name: { color: colors.ink, fontSize: 17, fontWeight: '600' },
  sub: { color: colors.quiet, fontSize: 13 },
  box: { alignItems: 'center', borderColor: colors.edge, borderRadius: 12, borderWidth: 2, height: 26, justifyContent: 'center', width: 26 },
  boxOn: { backgroundColor: colors.brand, borderColor: colors.brand },
});
