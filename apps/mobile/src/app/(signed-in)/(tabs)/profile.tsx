import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { useAccount } from '@/account/AccountProvider';
import { useAuth } from '@/auth/AuthProvider';
import { DeletionPanel } from '@/safety/DeletionPanel';
import { colors } from '@/theme';
import { Button } from '@/ui/Button';
import { Backdrop, Glass } from '@/ui/Glass';

export default function Profile() {
  const { account } = useAccount();
  const { signOut } = useAuth();
  return (
    <Backdrop>
      <SafeAreaView edges={['top']} style={styles.screen}>
        <ScrollView contentContainerStyle={styles.body} contentInsetAdjustmentBehavior="automatic">
          <Text accessibilityRole="header" style={styles.title}>
            Profile
          </Text>
          {account ? (
            <Glass style={styles.card}>
              <Text style={styles.name}>{account.displayName}</Text>
              <Text style={styles.copy}>{account.email}</Text>
            </Glass>
          ) : null}
          <View style={styles.actions}>
            <Button label="Sign out" variant="quiet" onPress={() => signOut()} />
          </View>
          <DeletionPanel />
        </ScrollView>
      </SafeAreaView>
    </Backdrop>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  body: { gap: 20, padding: 24 },
  title: { color: colors.ink, fontSize: 40, fontWeight: '700' },
  card: { gap: 2, padding: 18 },
  name: { color: colors.ink, fontSize: 22, fontWeight: '700' },
  copy: { color: colors.quiet, fontSize: 16 },
  actions: { gap: 8 },
});
