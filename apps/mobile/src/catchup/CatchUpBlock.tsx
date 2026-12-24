import { useRouter } from 'expo-router';
import { Pressable, StyleSheet, Text } from 'react-native';

import { Block } from '@/home/Sheet';
import { colors } from '@/theme';
import { CatchUpRow } from './CatchUpRow';
import { describeCatchUp, unreadCatchUpLabel } from './rules';
import type { useCatchUp } from './useCatchUp';

export const CATCH_UP_WIDGET_SIZE = 5;

/** The latest things others did in your bubbles, with a way to see all of it. */
export function CatchUpBlock({ catchUp }: { catchUp: ReturnType<typeof useCatchUp> }) {
  const router = useRouter();
  const shown = catchUp.items.slice(0, CATCH_UP_WIDGET_SIZE);
  if (shown.length === 0) return null;
  return (
    <Block title="Catch up" hint={catchUp.unread > 0 ? unreadCatchUpLabel(catchUp.unread) : undefined}>
      {shown.map((item) => (
        <CatchUpRow key={`${item.kind}-${item.id}`} item={item} onOpen={() => router.push(describeCatchUp(item).href)} />
      ))}
      {catchUp.hasMore || catchUp.items.length > CATCH_UP_WIDGET_SIZE ? (
        <Pressable accessibilityRole="button" onPress={() => router.push('/catch-up')} style={({ pressed }) => [styles.more, pressed && styles.pressed]}>
          <Text style={styles.moreLabel}>Show all</Text>
        </Pressable>
      ) : null}
    </Block>
  );
}

const styles = StyleSheet.create({
  more: { paddingHorizontal: 16, paddingVertical: 10 },
  moreLabel: { color: colors.brand, fontSize: 16, fontWeight: '600' },
  pressed: { opacity: 0.7 },
});
