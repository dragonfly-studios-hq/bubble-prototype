import { ScrollView, StyleSheet, Text } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { useAccount } from '@/account/AccountProvider';
import { DeletionPanel } from '@/safety/DeletionPanel';
import { colors } from '@/theme';

export default function AccountScreen() {
  const { account } = useAccount();
  return (
    <SafeAreaView edges={['bottom']} style={styles.screen}>
      <ScrollView contentContainerStyle={styles.body} contentInsetAdjustmentBehavior="automatic">
        {account ? <Text style={styles.copy}>Signed in as {account.email}</Text> : null}
        <DeletionPanel />
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.canvas },
  body: { gap: 24, padding: 20 },
  copy: { color: colors.quiet, fontSize: 16 },
});
