import { LinearGradient } from 'expo-linear-gradient';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { dailyGreeting } from '@/home/greeting';
import { colors } from '@/theme';
import { Icon } from '@/ui/Icon';

type Props = { name: string; pendingInvites: number; onCreate(): void; onJoin(): void };

/** The intro to the Bubbles page: a line for the day and the two ways to get into a bubble. */
export function IntroCard({ name, pendingInvites, onCreate, onJoin }: Props) {
  const { hello, line } = dailyGreeting(name);
  return (
    <LinearGradient colors={[colors.hero, colors.heroDeep]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.card}>
      <Text style={styles.hello}>{hello}</Text>
      <Text accessibilityRole="header" style={styles.line}>
        {line}
      </Text>
      <View style={styles.actions}>
        <Action label="Create bubble" icon="plus.bubble" onPress={onCreate} />
        <Action
          label="Join bubble"
          icon="link"
          badge={pendingInvites}
          accessibilityLabel={pendingInvites > 0 ? `Join a bubble, ${pendingInvites} pending` : 'Join a bubble'}
          onPress={onJoin}
        />
      </View>
    </LinearGradient>
  );
}

function Action({
  label,
  icon,
  badge,
  accessibilityLabel,
  onPress,
}: {
  label: string;
  icon: string;
  badge?: number;
  accessibilityLabel?: string;
  onPress(): void;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
      onPress={onPress}
      style={({ pressed }) => [styles.action, pressed && styles.dim]}>
      <View style={styles.circle}>
        <Icon name={icon} size={26} color="#fff" />
        {badge ? (
          <View accessible={false} style={styles.badge}>
            <Text style={styles.badgeText}>{badge > 9 ? '9+' : badge}</Text>
          </View>
        ) : null}
      </View>
      <Text style={styles.actionLabel}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: { borderRadius: 28, gap: 6, overflow: 'hidden', padding: 22 },
  hello: { color: 'rgba(255,255,255,0.8)', fontSize: 16, fontWeight: '600' },
  line: { color: '#fff', fontSize: 28, fontWeight: '800', lineHeight: 34 },
  actions: { flexDirection: 'row', justifyContent: 'space-around', marginTop: 20 },
  action: { alignItems: 'center', gap: 8, minWidth: 110 },
  circle: { alignItems: 'center', backgroundColor: 'rgba(255,255,255,0.2)', borderRadius: 30, height: 60, justifyContent: 'center', width: 60 },
  actionLabel: { color: '#fff', fontSize: 14, fontWeight: '600' },
  dim: { opacity: 0.7 },
  badge: {
    alignItems: 'center',
    backgroundColor: '#fff',
    borderRadius: 10,
    height: 20,
    justifyContent: 'center',
    minWidth: 20,
    paddingHorizontal: 5,
    position: 'absolute',
    right: -4,
    top: -4,
  },
  badgeText: { color: colors.brand, fontSize: 12, fontWeight: '800' },
});
