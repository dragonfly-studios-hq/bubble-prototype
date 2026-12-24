import { useRouter } from 'expo-router';
import { StyleSheet, View } from 'react-native';

import { colors } from '@/theme';
import { Button } from '@/ui/Button';
import { Glass } from '@/ui/Glass';
import { Section } from '@/ui/Section';
import { CatchUpRow } from './CatchUpRow';
import { describeCatchUp, unreadCatchUpLabel } from './rules';
import type { useCatchUp } from './useCatchUp';

export const CATCH_UP_WIDGET_SIZE = 5;

/** The latest things others did in your bubbles, with a way to see all of it. Renders nothing when there is none. */
export function CatchUpWidget({ catchUp }: { catchUp: ReturnType<typeof useCatchUp> }) {
  const router = useRouter();
  const shown = catchUp.items.slice(0, CATCH_UP_WIDGET_SIZE);
  if (shown.length === 0) return null;
  return (
    <Section title="Catch up" hint={catchUp.unread > 0 ? unreadCatchUpLabel(catchUp.unread) : undefined}>
      <Glass>
        {shown.map((item, index) => (
          <View key={`${item.kind}-${item.id}`} style={index > 0 && styles.divider}>
            <CatchUpRow item={item} onOpen={() => router.push(describeCatchUp(item).href)} />
          </View>
        ))}
        {catchUp.hasMore || catchUp.items.length > CATCH_UP_WIDGET_SIZE ? (
          <View style={styles.divider}>
            <Button label="Show all" variant="quiet" onPress={() => router.push('/catch-up')} />
          </View>
        ) : null}
      </Glass>
    </Section>
  );
}

const styles = StyleSheet.create({
  divider: { borderTopColor: colors.edge, borderTopWidth: StyleSheet.hairlineWidth },
});
