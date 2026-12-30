import { useLocalSearchParams, useRouter } from 'expo-router';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { PersonActions } from '@/people/PersonActions';
import { PersonView } from '@/people/PersonView';
import { usePerson } from '@/people/usePerson';
import { colors } from '@/theme';
import { Backdrop } from '@/ui/Backdrop';
import { Button } from '@/ui/Button';
import { Icon } from '@/ui/Icon';

/** Somebody you know, and what the two of you share. */
export default function Person() {
  const { userId } = useLocalSearchParams<{ userId: string }>();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { person, problem, refresh } = usePerson(userId);
  return (
    <Backdrop>
      <ScrollView contentContainerStyle={[styles.body, { paddingBottom: insets.bottom + 24, paddingTop: insets.top + 44 }]}>
        {person ? (
          <>
            <PersonView person={person} />
            {person.mine ? null : (
              <View style={styles.actions}>
                <Button label="Message" onPress={() => router.push({ pathname: '/messages/[userId]', params: { userId } })} />
                <Button label={`Introduce ${person.displayName} to someone`} variant="quiet" onPress={() => router.push({ pathname: '/introduce/[userId]', params: { userId, name: person.displayName } })} />
                <PersonActions person={person} onChanged={refresh} />
              </View>
            )}
          </>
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
      </ScrollView>
      <Pressable accessibilityRole="button" accessibilityLabel="Back" onPress={() => (router.canGoBack() ? router.back() : router.replace('/'))} style={({ pressed }) => [styles.back, { top: insets.top + 6 }, pressed && styles.pressed]}>
        <Icon name="chevron.left" size={20} color={colors.ink} />
      </Pressable>
    </Backdrop>
  );
}

const styles = StyleSheet.create({
  body: { gap: 30, paddingHorizontal: 20 },
  actions: { gap: 4 },
  copy: { color: colors.quiet, fontSize: 16, lineHeight: 23, textAlign: 'center' },
  back: { alignItems: 'center', height: 44, justifyContent: 'center', left: 4, position: 'absolute', width: 44 },
  pressed: { opacity: 0.6 },
});
