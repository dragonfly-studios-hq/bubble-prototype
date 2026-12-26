import type { CatchUpItem } from '@bubble/shared';
import type { ReactNode } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { formatWhen } from '@/feed/rules';
import { initialOf } from '@/messages/rules';
import { colors } from '@/theme';
import { Avatar } from '@/ui/Avatar';
import { bylineLabel, bylineText } from './rules';

/** One post in the feed, edge to edge and divided from the next by a hairline: who it is from, where it went and when, then whatever it carries. */
export function FeedCard({ item, children }: { item: CatchUpItem; children: ReactNode }) {
  const { who, where } = bylineText(item);
  return (
    <View style={styles.post}>
      <View style={styles.head}>
        <Avatar initial={initialOf(item.author.displayName)} seed={item.author.userId} size={40} />
        <View style={styles.who}>
          <Text accessibilityLabel={bylineLabel(item)} numberOfLines={2} style={styles.byline}>
            <Text style={styles.name}>{who}</Text>
            {where ? <Text style={styles.where}>{`  →  ${where}`}</Text> : null}
          </Text>
          <Text style={styles.when}>{formatWhen(item.at)}</Text>
        </View>
      </View>
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  post: { backgroundColor: colors.card, borderBottomColor: colors.edge, borderBottomWidth: StyleSheet.hairlineWidth, gap: 12, paddingBottom: 16, paddingHorizontal: 16, paddingTop: 16 },
  head: { alignItems: 'center', flexDirection: 'row', gap: 10 },
  who: { flex: 1, gap: 1 },
  byline: { flexShrink: 1 },
  name: { color: colors.ink, fontSize: 16, fontWeight: '800' },
  where: { color: colors.quiet, fontSize: 15, fontWeight: '600' },
  when: { color: colors.quiet, fontSize: 13 },
});
