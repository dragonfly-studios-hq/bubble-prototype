import { useRouter } from 'expo-router';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { useAuth } from '@/auth/AuthProvider';
import { HostedNights } from '@/hosting/HostedNights';
import { PersonView } from '@/people/PersonView';
import { usePerson } from '@/people/usePerson';
import { colors } from '@/theme';
import { Backdrop } from '@/ui/Backdrop';
import { Button } from '@/ui/Button';
import { Icon } from '@/ui/Icon';

/** You, as your bubbles know you. */
export default function Profile() {
  const router = useRouter();
  const { person, problem, refresh } = usePerson(useAuth().session?.user.id);
  return (
    <Backdrop>
      <SafeAreaView edges={['top']} style={styles.screen}>
        <ScrollView contentContainerStyle={styles.body} contentInsetAdjustmentBehavior="automatic">
          {person ? (
            <PersonView person={person} />
          ) : problem ? (
            <>
              <Text accessibilityRole="alert" style={styles.copy}>
                {problem}
              </Text>
              <Button label="Try again" onPress={() => void refresh()} />
            </>
          ) : (
            <ActivityIndicator color={colors.brand} />
          )}
          <HostedNights />
        </ScrollView>
        <Pressable accessibilityRole="button" accessibilityLabel="Settings" onPress={() => router.push('/settings')} style={({ pressed }) => [styles.settings, pressed && styles.pressed]}>
          <Icon name="gearshape" size={21} color={colors.ink} />
        </Pressable>
      </SafeAreaView>
    </Backdrop>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  body: { gap: 30, paddingBottom: 110, paddingHorizontal: 20, paddingTop: 48 },
  copy: { color: colors.quiet, fontSize: 16, lineHeight: 23, textAlign: 'center' },
  settings: { alignItems: 'center', height: 44, justifyContent: 'center', position: 'absolute', right: 10, top: 62, width: 44 },
  pressed: { opacity: 0.6 },
});
