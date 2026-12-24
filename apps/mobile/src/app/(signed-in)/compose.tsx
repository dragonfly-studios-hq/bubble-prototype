import { useRouter } from 'expo-router';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { useAccount } from '@/account/AccountProvider';
import { colors } from '@/theme';
import { Divider } from '@/ui/Divider';
import { Backdrop } from '@/ui/Glass';

/** Choose which bubble a new post goes to. */
export default function Compose() {
  const router = useRouter();
  const { account } = useAccount();
  const bubbles = account?.bubbles ?? [];
  return (
    <Backdrop>
      <ScrollView contentInsetAdjustmentBehavior="automatic" contentContainerStyle={styles.body}>
        {bubbles.length === 0 ? <Text style={styles.empty}>Create or join a bubble first, then you can post to it.</Text> : null}
        {bubbles.map((bubble, index) => (
          <View key={bubble.id}>
            {index > 0 ? <Divider /> : null}
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`Post to ${bubble.name}`}
              onPress={() => router.replace({ pathname: '/new-post', params: { bubbleId: bubble.id } })}
              style={({ pressed }) => [styles.row, pressed && styles.pressed]}>
              <Text style={styles.name}>{bubble.name}</Text>
            </Pressable>
          </View>
        ))}
      </ScrollView>
    </Backdrop>
  );
}

const styles = StyleSheet.create({
  body: { padding: 16 },
  row: { paddingHorizontal: 8, paddingVertical: 16 },
  pressed: { opacity: 0.6 },
  name: { color: colors.ink, fontSize: 18, fontWeight: '600' },
  empty: { color: colors.quiet, fontSize: 16, padding: 8 },
});
