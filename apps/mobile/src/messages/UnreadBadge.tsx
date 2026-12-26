import { StyleSheet, Text } from 'react-native';

import { colors } from '@/theme';
import { badgeText, unreadLabel } from './rules';

/** A count of unread things (messages unless a label is given). Renders nothing at zero. */
export function UnreadBadge({ count, label }: { count: number; label?: string }) {
  if (count <= 0) return null;
  return (
    <Text accessibilityLabel={label ?? unreadLabel(count)} style={styles.badge}>
      {badgeText(count)}
    </Text>
  );
}

const styles = StyleSheet.create({
  badge: {
    backgroundColor: colors.brand,
    borderRadius: 11,
    color: colors.onBrand,
    fontSize: 13,
    fontWeight: '700',
    minWidth: 22,
    overflow: 'hidden',
    paddingHorizontal: 7,
    paddingVertical: 2,
    textAlign: 'center',
  },
});
