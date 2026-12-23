import { useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect } from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { useAuth } from '@/auth/AuthProvider';
import { parseInviteToken, pendingInvite } from '@/auth/invite';
import { colors } from '@/theme';
import { Button } from '@/ui/Button';

// Opened from an invitation link (bubble://invite/<token>). The token is kept until the person
// has signed in and can see the invitation, even if sign-in takes an email round trip.
export default function InviteLink() {
  const router = useRouter();
  const { token } = useLocalSearchParams<{ token: string }>();
  const parsed = parseInviteToken(token);
  const { status } = useAuth();
  const home = status === 'signedIn' ? '/' : '/sign-in';

  useEffect(() => {
    if (parsed) pendingInvite.set(parsed).then(() => router.replace(home));
  }, [parsed, home, router]);

  return (
    <SafeAreaView style={styles.screen}>
      <View style={styles.body}>
        {parsed === null ? (
          <>
            <Text accessibilityRole="header" style={styles.title}>
              That invitation link doesn’t look right
            </Text>
            <Text style={styles.copy}>Ask the person who invited you to send a new one.</Text>
            <Button label="Continue" onPress={() => router.replace(home)} />
          </>
        ) : (
          <ActivityIndicator color={colors.brand} size="large" />
        )}
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.canvas },
  body: { flex: 1, gap: 16, justifyContent: 'center', paddingHorizontal: 28 },
  title: { color: colors.ink, fontSize: 28, fontWeight: '700' },
  copy: { color: colors.quiet, fontSize: 18 },
});
