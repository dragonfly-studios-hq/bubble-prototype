import { useRouter } from 'expo-router';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { useAccount } from '@/account/AccountProvider';
import { InvitationCard } from '@/account/InvitationCard';
import { hasUnusableLink, orderInvitations } from '@/account/invitations';
import { useAuth } from '@/auth/AuthProvider';
import { colors } from '@/theme';
import { AccountRefresh } from '@/ui/AccountRefresh';
import { Button } from '@/ui/Button';

// Interim landing screen. Bubbles, the feed and Home replace it in later steps.
export default function Landing() {
  const router = useRouter();
  const { signOut } = useAuth();
  const { account, linkToken, problem, dismissLink } = useAccount();
  if (!account) return null;

  return (
    <SafeAreaView style={styles.screen}>
      <ScrollView contentContainerStyle={styles.body} refreshControl={<AccountRefresh />}>
        <Text style={styles.eyebrow}>Signed in as {account.email}</Text>
        <Text accessibilityRole="header" style={styles.title}>
          Hi, {account.displayName}
        </Text>
        {account.bubbles.length === 0 ? <Text style={styles.copy}>You’re not in any bubbles yet.</Text> : null}
        {account.bubbles.map((bubble) => (
          <Pressable
            key={bubble.id}
            accessibilityRole="button"
            accessibilityLabel={bubble.name}
            onPress={() => router.push({ pathname: '/bubble/[id]', params: { id: bubble.id } })}
            style={({ pressed }) => [styles.bubble, pressed && styles.pressed]}>
            <Text style={styles.bubbleName}>{bubble.name}</Text>
            <Text style={styles.bubbleMeta}>
              {bubble.members.length} {bubble.members.length === 1 ? 'member' : 'members'}
              {bubble.role === 'admin' ? ' · Admin' : ''}
            </Text>
          </Pressable>
        ))}
        <Button label="Create a bubble" variant={account.bubbles.length === 0 ? 'primary' : 'quiet'} onPress={() => router.push('/create-bubble')} />

        {hasUnusableLink(account, linkToken) ? (
          <View style={styles.notice}>
            <Text style={styles.noticeText}>
              That invitation link can’t be used with this account. It may be for a different email address, have
              expired, or already been used. Ask the person who invited you for a new one.
            </Text>
            <Button label="Dismiss" variant="quiet" onPress={dismissLink} />
          </View>
        ) : null}

        {orderInvitations(account.invitations).map((invitation) => (
          <InvitationCard key={invitation.id} invitation={invitation} />
        ))}

        {problem ? (
          <Text accessibilityRole="alert" style={styles.error}>
            {problem}
          </Text>
        ) : null}
      </ScrollView>
      <View style={styles.footer}>
        <Button label="Sign out" variant="quiet" onPress={() => signOut()} />
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.canvas },
  body: { flexGrow: 1, gap: 16, justifyContent: 'center', paddingHorizontal: 28, paddingVertical: 24 },
  footer: { paddingHorizontal: 28, paddingBottom: 12 },
  eyebrow: { color: colors.brand, fontSize: 13, fontWeight: '700', letterSpacing: 0.5 },
  title: { color: colors.ink, fontSize: 40, fontWeight: '700' },
  copy: { color: colors.quiet, fontSize: 18 },
  bubble: { backgroundColor: '#fff', borderColor: colors.edge, borderRadius: 16, borderWidth: 1, gap: 2, padding: 16 },
  pressed: { opacity: 0.7 },
  bubbleName: { color: colors.ink, fontSize: 19, fontWeight: '600' },
  bubbleMeta: { color: colors.quiet, fontSize: 15 },
  notice: { backgroundColor: '#fdf0ee', borderRadius: 16, gap: 4, padding: 16 },
  noticeText: { color: '#7a2b24', fontSize: 15, lineHeight: 21 },
  error: { color: '#b3261e', fontSize: 15 },
});
