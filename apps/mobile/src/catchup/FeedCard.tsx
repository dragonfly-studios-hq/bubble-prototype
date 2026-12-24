import type { CatchUpItem } from '@bubble/shared';
import type { ReactNode } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { formatWhen } from '@/feed/rules';
import { colors } from '@/theme';
import { bylineLabel, bylineText } from './rules';

/** One card in the feed: who it is from and where it went, when, then whatever the card carries. */
export function FeedCard({ item, children }: { item: CatchUpItem; children: ReactNode }) {
  const { who, where } = bylineText(item);
  return (
    <View style={styles.card}>
      <View style={styles.head}>
        <Text accessibilityLabel={bylineLabel(item)} numberOfLines={2} style={styles.byline}>
          <Text style={styles.who}>{who}</Text>
          {where ? <Text style={styles.where}>{`  →  ${where}`}</Text> : null}
        </Text>
        <Text style={styles.when}>{formatWhen(item.at)}</Text>
      </View>
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  card: { backgroundColor: '#fff', borderColor: colors.edge, borderRadius: 22, borderWidth: 1, gap: 12, marginHorizontal: 16, padding: 16 },
  head: { alignItems: 'baseline', flexDirection: 'row', gap: 8, justifyContent: 'space-between' },
  byline: { flexShrink: 1 },
  who: { color: colors.ink, fontSize: 16, fontWeight: '800' },
  where: { color: colors.quiet, fontSize: 15, fontWeight: '600' },
  when: { color: colors.quiet, fontSize: 13 },
});
