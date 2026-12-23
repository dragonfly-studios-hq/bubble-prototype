import { useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { toBubbleError, type Account as AccountData } from '@bubble/shared';

import { useAuth } from '@/auth/AuthProvider';
import { pendingInvite } from '@/auth/invite';
import { api } from '@/lib/supabase';
import { colors } from '@/theme';
import { Button } from '@/ui/Button';

// Placeholder landing screen: proves the session reaches the database. Profile and bubbles replace it.
export default function AccountScreen() {
  const { session, signOut } = useAuth();
  const [account, setAccount] = useState<AccountData | null>(null);
  const [problem, setProblem] = useState<string | null>(null);

  useEffect(() => {
    let live = true;
    (async () => {
      try {
        const result = await api.getAccount((await pendingInvite.get()) ?? undefined);
        if (live) setAccount(result);
      } catch (error) {
        if (live) setProblem(toBubbleError(error).message);
      }
    })();
    return () => {
      live = false;
    };
  }, []);

  const invitation = account?.invitations.find((i) => i.fromLink) ?? account?.invitations[0];
  return (
    <SafeAreaView style={styles.screen}>
      <View style={styles.body}>
        <Text style={styles.eyebrow}>Signed in</Text>
        <Text accessibilityRole="header" style={styles.title}>
          {account?.displayName ?? 'Welcome'}
        </Text>
        <Text style={styles.copy}>{session?.user.email}</Text>
        {account ? (
          <Text style={styles.copy}>
            {account.bubbles.length === 0 ? 'No bubbles yet.' : `${account.bubbles.length} bubble(s)`}
          </Text>
        ) : null}
        {invitation ? (
          <View style={styles.card}>
            <Text style={styles.cardTitle}>Invitation to {invitation.bubbleName}</Text>
            {invitation.invitedBy ? <Text style={styles.copy}>From {invitation.invitedBy}</Text> : null}
          </View>
        ) : null}
        {problem ? (
          <Text accessibilityRole="alert" style={styles.error}>
            {problem}
          </Text>
        ) : null}
      </View>
      <View style={styles.footer}>
        <Button label="Sign out" variant="quiet" onPress={() => signOut()} />
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.canvas },
  body: { flex: 1, justifyContent: 'center', paddingHorizontal: 28 },
  footer: { paddingHorizontal: 28, paddingBottom: 12 },
  eyebrow: { color: colors.brand, fontSize: 13, fontWeight: '700', letterSpacing: 1, textTransform: 'uppercase' },
  title: { color: colors.ink, fontSize: 40, fontWeight: '700', marginTop: 8 },
  copy: { color: colors.quiet, fontSize: 18, marginTop: 8 },
  card: { backgroundColor: colors.wash, borderRadius: 16, marginTop: 24, padding: 16 },
  cardTitle: { color: colors.ink, fontSize: 18, fontWeight: '600' },
  error: { color: '#b3261e', fontSize: 15, marginTop: 16 },
});
