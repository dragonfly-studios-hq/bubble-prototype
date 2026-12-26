import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { useAccount } from '@/account/AccountProvider';
import { useAuth } from '@/auth/AuthProvider';
import { HostedNights } from '@/hosting/HostedNights';
import { DeletionPanel } from '@/safety/DeletionPanel';
import { colors } from '@/theme';
import { Button } from '@/ui/Button';
import { Divider } from '@/ui/Divider';
import { Backdrop } from '@/ui/Backdrop';
import { ScreenTitle } from '@/ui/ScreenTitle';
import { Section } from '@/ui/Section';
import { Segments } from '@/ui/Segments';
import { MODES, useMode } from '@/ui/appearance';

export default function Profile() {
  const { account } = useAccount();
  const { signOut } = useAuth();
  const { mode, choose } = useMode();
  return (
    <Backdrop>
      <SafeAreaView edges={['top']} style={styles.screen}>
        <ScrollView contentContainerStyle={styles.body} contentInsetAdjustmentBehavior="automatic">
          <ScreenTitle title="You" />
          {account ? (
            <View style={styles.identity}>
              <Text style={styles.name}>{account.displayName}</Text>
              <Text style={styles.copy}>{account.email}</Text>
            </View>
          ) : null}
          <HostedNights />
          <Section title="Appearance" hint="Automatic follows your phone.">
            <Segments label="Appearance" options={MODES} value={mode} onChange={choose} />
          </Section>
          <Divider />
          <View style={styles.actions}>
            <Button label="Sign out" variant="plain" onPress={() => signOut()} />
          </View>
          <DeletionPanel />
        </ScrollView>
      </SafeAreaView>
    </Backdrop>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  body: { gap: 20, paddingHorizontal: 24, paddingVertical: 16 },
  identity: { gap: 4 },
  name: { color: colors.ink, fontSize: 22, fontWeight: '700' },
  copy: { color: colors.quiet, fontSize: 16 },
  actions: { gap: 8 },
});
