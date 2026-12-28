import type { EventScope } from '@bubble/shared';
import { Redirect, Stack, useLocalSearchParams } from 'expo-router';
import { StyleSheet } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { useAccount } from '@/account/AccountProvider';
import { PlansTab } from '@/events/PlansTab';
import { SCOPES } from '@/events/rules';
import { colors } from '@/theme';

/** A bubble's get-togethers on their own page, for links that go straight to past ones. */
export default function Events() {
  const { bubbleId, scope } = useLocalSearchParams<{ bubbleId: string; scope?: EventScope }>();
  const { account, refresh } = useAccount();
  const bubble = account?.bubbles.find((b) => b.id === bubbleId);
  if (!bubble) return <Redirect href="/" />;
  return (
    <SafeAreaView edges={['bottom']} style={styles.screen}>
      <Stack.Screen options={{ title: `${bubble.name} plans` }} />
      <PlansTab bubble={bubble} initial={SCOPES.some((s) => s.key === scope) ? scope : 'upcoming'} onGone={refresh} />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({ screen: { backgroundColor: colors.canvas, flex: 1 } });
