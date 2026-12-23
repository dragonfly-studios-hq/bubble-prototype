import { useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { useAuth } from '@/auth/AuthProvider';
import { completeSignIn, type CallbackParams } from '@/auth/callback';
import { supabase } from '@/lib/supabase';
import { colors } from '@/theme';
import { Button } from '@/ui/Button';

export default function AuthCallback() {
  const router = useRouter();
  const params = useLocalSearchParams<CallbackParams>();
  const { status } = useAuth();
  const [problem, setProblem] = useState<string | null>(null);
  const [exchanged, setExchanged] = useState(false);
  const { code, error, error_description } = params;

  useEffect(() => {
    let live = true;
    completeSignIn(supabase, { code, error, error_description }).then((result) => {
      if (!live) return;
      if (result.ok) setExchanged(true);
      else setProblem(result.message);
    });
    return () => {
      live = false;
    };
  }, [code, error, error_description]);

  // The signed-in screens are only reachable once the auth listener has reported the new session.
  useEffect(() => {
    if (exchanged && status === 'signedIn') router.replace('/');
  }, [exchanged, status, router]);

  return (
    <SafeAreaView style={styles.screen}>
      <View style={styles.body}>
        {problem ? (
          <>
            <Text accessibilityRole="header" style={styles.title}>
              Sign-in didn’t work
            </Text>
            <Text style={styles.copy}>{problem}</Text>
            <Button label="Back to sign in" onPress={() => router.replace(status === 'signedIn' ? '/' : '/sign-in')} />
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
