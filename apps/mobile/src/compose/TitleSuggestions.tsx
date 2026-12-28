import type { TitleLink } from '@bubble/shared';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { colors } from '@/theme';

import type { Suggestion } from './typeahead';

const ICONS = { place: '📍 ', book: '📖 ', member: '👤 ' } as const;

/** Up to four ways to finish the title, right under it. */
export function TitleSuggestions({ suggestions, onPick }: { suggestions: Suggestion[]; onPick: (suggestion: Suggestion) => void }) {
  if (suggestions.length === 0) return null;
  return (
    <View accessibilityLabel="Suggestions" style={styles.list}>
      {suggestions.map((suggestion) => (
        <Pressable
          key={suggestion.key}
          accessibilityRole="button"
          accessibilityLabel={suggestion.detail ? `${suggestion.label}, ${suggestion.detail}` : suggestion.label}
          onPress={() => onPick(suggestion)}
          style={styles.row}>
          <Text numberOfLines={1} style={styles.label}>
            {suggestion.link ? ICONS[suggestion.link.kind] : ''}
            {suggestion.label}
            {suggestion.detail ? <Text style={styles.detail}>{`  ${suggestion.detail}`}</Text> : null}
          </Text>
        </Pressable>
      ))}
    </View>
  );
}

/** The words in the title that link somewhere, each with a way to take the link off. */
export function LinkChips({ links, onRemove, disabled }: { links: TitleLink[]; onRemove: (link: TitleLink) => void; disabled?: boolean }) {
  if (links.length === 0) return null;
  return (
    <View style={styles.chips}>
      {links.map((link) => (
        <Pressable
          key={`${link.kind}:${link.text}`}
          accessibilityRole="button"
          accessibilityLabel={`Remove link from ${link.text}`}
          disabled={disabled}
          onPress={() => onRemove(link)}
          style={styles.chip}>
          <Text numberOfLines={1} style={styles.chipText}>
            {ICONS[link.kind]}
            {link.text}  ✕
          </Text>
        </Pressable>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  list: { backgroundColor: colors.card, borderColor: colors.edge, borderRadius: 12, borderWidth: 1, overflow: 'hidden' },
  row: { justifyContent: 'center', minHeight: 44, paddingHorizontal: 14, paddingVertical: 8 },
  label: { color: colors.ink, fontSize: 16, fontWeight: '600' },
  detail: { color: colors.quiet, fontSize: 14, fontWeight: '400' },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: { backgroundColor: colors.card, borderColor: colors.edge, borderRadius: 16, borderWidth: 1, justifyContent: 'center', minHeight: 36, paddingHorizontal: 12 },
  chipText: { color: colors.ink, fontSize: 14, fontWeight: '600' },
});
