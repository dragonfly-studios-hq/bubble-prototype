import { Alert, ScrollView, StyleSheet, Text } from 'react-native';

import { useAccount } from '@/account/AccountProvider';
import { BirthdayPicker } from '@/account/BirthdayPicker';
import { useAuth } from '@/auth/AuthProvider';
import { usePerson } from '@/people/usePerson';
import { DeletionPanel } from '@/safety/DeletionPanel';
import { colors } from '@/theme';
import { DARKS, darkKey } from '@/dark';
import { chooseDark, MODES, useMode } from '@/ui/appearance';
import { Button } from '@/ui/Button';
import { Section } from '@/ui/Section';
import { Segments } from '@/ui/Segments';

/** The parts of your account that aren't about you. */
export default function Settings() {
  const { account } = useAccount();
  const { session, signOut } = useAuth();
  const { person, refresh } = usePerson(session?.user.id);
  const { mode, choose } = useMode();
  return (
    <ScrollView contentContainerStyle={styles.body} contentInsetAdjustmentBehavior="automatic" style={styles.screen}>
      <Section title="Appearance" hint="Automatic follows your phone.">
        <Segments label="Appearance" options={MODES} value={mode} onChange={choose} />
      </Section>
      {mode === 'light' ? null : (
        <Section title="Dark color" hint="The app opens again to change it.">
          <Segments label="Dark color" options={DARKS} value={darkKey} onChange={(key) => void chooseDark(key).catch(() => Alert.alert('Couldn’t change it', 'Try again.'))} />
        </Section>
      )}
      <BirthdayPicker saved={person?.birthday} onSaved={() => void refresh()} />
      <Section title="Account">
        <Text style={styles.copy}>{account?.email}</Text>
        <Button label="Sign out" variant="soft" onPress={() => signOut()} />
      </Section>
      <DeletionPanel />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: { backgroundColor: colors.canvas, flex: 1 },
  body: { gap: 30, padding: 20, paddingBottom: 40 },
  copy: { color: colors.quiet, fontSize: 16 },
});
