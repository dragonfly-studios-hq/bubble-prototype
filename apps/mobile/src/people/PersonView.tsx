import type { PersonPage } from '@bubble/shared';
import { useRouter } from 'expo-router';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { useAccount } from '@/account/AccountProvider';
import { Pile } from '@/albums/Pile';
import { categoryLabel } from '@/list/rules';
import { AnyBubble } from '@/looks/AnyBubble';
import { nameFont, steady, THEMES } from '@/looks/looks';
import { initialOf } from '@/messages/rules';
import { colors } from '@/theme';
import { titleName } from '@/titles/rules';
import { Avatar } from '@/ui/Avatar';
import { Section } from '@/ui/Section';
import { birthdayLine, connectedLine, hostLine, togetherLine } from './rules';
import { Venn } from './Venn';

/** A person, told through what they've done: their photos, nights, titles, and what people wrote down. Nobody fills this in, and nobody is counted against anybody. */
export function PersonView({ person }: { person: PersonPage }) {
  const router = useRouter();
  const { account } = useAccount();
  const find = (id: string) => account?.bubbles.find((b) => b.id === id);
  const shared = person.bubbles.flatMap((id) => find(id) ?? []);
  const hosted = hostLine(person);
  const connected = connectedLine(person);
  const brought = (id: string) => person.broughtBy.find((b) => b.bubbleId === id)?.name;
  return (
    <View style={styles.page}>
      <View style={styles.top}>
        {person.photos.length > 0 ? (
          <View style={styles.photos}>
            <Pile files={person.photos} seed={person.userId} theme={THEMES[steady(person.userId) % THEMES.length]!} />
          </View>
        ) : (
          <Avatar initial={initialOf(person.displayName)} seed={person.userId} size={96} />
        )}
        <Text accessibilityRole="header" style={styles.name}>
          {person.displayName}
        </Text>
        <Text style={styles.story}>{[togetherLine(person), hosted].filter(Boolean).join(' ')}</Text>
        {person.birthday ? <Text style={styles.line}>Birthday {birthdayLine(person.birthday)}</Text> : null}
        {connected ? <Text style={styles.line}>{connected}</Text> : null}
      </View>

      {person.mine ? null : <Venn name={person.displayName} common={person.bubbles.length} />}

      {person.titles.length > 0 ? (
        <Section title={person.mine ? 'You hold' : 'Holds'}>
          {person.titles.map((title) => (
            <Pressable key={`${title.bubbleId}${title.key}`} accessibilityRole="button" onPress={() => router.push({ pathname: '/titles/[bubbleId]', params: { bubbleId: title.bubbleId } })} style={({ pressed }) => pressed && styles.pressed}>
              <Text style={styles.title}>{titleName(title)}</Text>
              <Text style={styles.line}>{find(title.bubbleId)?.name}</Text>
            </Pressable>
          ))}
        </Section>
      ) : null}

      {person.said.length > 0 ? (
        <Section title={person.mine ? 'You said it' : 'On the record'}>
          {person.said.map((quote) => (
            <Pressable key={quote.id} accessibilityRole="button" onPress={() => router.push({ pathname: '/feed/[id]', params: { id: quote.bubbleId, tab: 'lore' } })} style={({ pressed }) => pressed && styles.pressed}>
              <Text style={[styles.quote, nameFont('classic', 24)]}>“{quote.text}”</Text>
              <Text style={styles.line}>{find(quote.bubbleId)?.name}</Text>
            </Pressable>
          ))}
        </Section>
      ) : null}

      {person.finds.length > 0 ? (
        <Section title={person.mine ? 'Your best finds' : 'Best finds'}>
          {person.finds.map((found) => (
            <Pressable key={found.id} accessibilityRole="button" onPress={() => router.push({ pathname: '/feed/[id]', params: { id: found.bubbleId, tab: 'list' } })} style={({ pressed }) => pressed && styles.pressed}>
              <Text style={styles.title}>{found.title}</Text>
              <Text style={styles.line}>
                No. {found.rank} in {categoryLabel(found.category)}, {find(found.bubbleId)?.name}
              </Text>
            </Pressable>
          ))}
        </Section>
      ) : null}

      {!person.mine && shared.length > 0 ? (
        <Section title="Both in">
          <View style={styles.bubbles}>
            {shared.map((bubble) => (
              <Pressable key={bubble.id} accessibilityRole="button" accessibilityLabel={`Open ${bubble.name}`} onPress={() => router.push({ pathname: '/feed/[id]', params: { id: bubble.id } })} style={({ pressed }) => [styles.bubble, pressed && styles.pressed]}>
                <AnyBubble bubble={bubble} size={68} />
                <Text numberOfLines={2} style={styles.under}>
                  {bubble.name}
                </Text>
                {brought(bubble.id) ? <Text style={styles.brought}>with {brought(bubble.id)}</Text> : null}
              </Pressable>
            ))}
          </View>
        </Section>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  page: { gap: 30 },
  top: { alignItems: 'center', gap: 8 },
  photos: { alignSelf: 'stretch' },
  name: { color: colors.ink, fontSize: 36, fontWeight: '700', letterSpacing: -0.8, marginTop: 6, textAlign: 'center' },
  story: { color: colors.ink, fontSize: 18, lineHeight: 26, paddingHorizontal: 8, textAlign: 'center' },
  title: { color: colors.ink, fontSize: 18, fontWeight: '600' },
  quote: { color: colors.ink, lineHeight: 30 },
  line: { color: colors.quiet, fontSize: 15, lineHeight: 21 },
  bubbles: { flexDirection: 'row', flexWrap: 'wrap', gap: 14 },
  bubble: { alignItems: 'center', gap: 4, width: 88 },
  under: { color: colors.ink, fontSize: 14, fontWeight: '600', textAlign: 'center' },
  brought: { color: colors.quiet, fontSize: 13, textAlign: 'center' },
  pressed: { opacity: 0.6 },
});
