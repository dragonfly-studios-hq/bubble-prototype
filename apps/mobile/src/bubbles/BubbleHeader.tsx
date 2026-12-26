import type { Bubble } from '@bubble/shared';
import { LinearGradient } from 'expo-linear-gradient';
import type { ReactNode } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { useAuth } from '@/auth/AuthProvider';
import { Cover, Grain } from '@/looks/Cover';
import { nameFont, type Dressed } from '@/looks/looks';
import { colors } from '@/theme';
import { Icon } from '@/ui/Icon';

/** The top of a bubble: its cover, and its name the way its hosts styled it. `photoUri` is a cover not uploaded yet. */
export function BubbleHeader({ bubble, members, top = 0, left, right, onPress, photoUri }: { bubble: Dressed; members: Bubble['members']; top?: number; left?: ReactNode; right?: ReactNode; onPress?(): void; photoUri?: string }) {
  const userId = useAuth().session?.user.id;
  const names = [...members.filter((m) => m.userId === userId).map(() => 'You'), ...members.filter((m) => m.userId !== userId).map((m) => m.displayName)];
  const who = names.length <= 1 ? 'Just you so far' : names.length <= 4 ? names.join(', ') : `${names.slice(0, 3).join(', ')} and ${names.length - 3} more`;
  return (
    <View style={[styles.header, { paddingTop: top }]}>
      <Cover bubble={bubble} photoUri={photoUri} />
      <LinearGradient colors={['rgba(14,11,17,0.3)', 'rgba(14,11,17,0.08)', 'rgba(14,11,17,0.72)']} style={StyleSheet.absoluteFill} />
      {bubble.look.grain ? <Grain strength={0.26} /> : null}
      <View style={styles.bar}>
        {left ?? <View />}
        <View style={styles.right}>{right}</View>
      </View>
      <Pressable
        accessibilityRole={onPress ? 'button' : undefined}
        accessibilityLabel={onPress ? `${bubble.name}. Members and settings` : undefined}
        disabled={!onPress}
        onPress={onPress}
        style={styles.words}>
        <Text accessibilityRole={onPress ? undefined : 'header'} numberOfLines={2} style={[styles.name, nameFont(bubble.look.nameStyle, 30)]}>
          {bubble.name}
        </Text>
        <Text numberOfLines={1} style={styles.who}>
          {who}
        </Text>
      </Pressable>
    </View>
  );
}

/** A round control that stays readable on any cover. */
export function CoverIcon({ icon, label, onPress }: { icon: string; label: string; onPress(): void }) {
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} hitSlop={6} onPress={onPress} style={({ pressed }) => [styles.icon, pressed && styles.pressed]}>
      <Icon name={icon} size={18} color="#ffffff" />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  header: { backgroundColor: colors.night, overflow: 'hidden' },
  bar: { alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between', minHeight: 48, paddingHorizontal: 12 },
  right: { flexDirection: 'row', gap: 8 },
  words: { gap: 2, paddingBottom: 14, paddingHorizontal: 18, paddingTop: 26 },
  name: { color: '#ffffff' },
  who: { color: 'rgba(255,255,255,0.86)', fontSize: 14 },
  icon: { alignItems: 'center', backgroundColor: 'rgba(14,11,17,0.42)', borderRadius: 19, height: 38, justifyContent: 'center', width: 38 },
  pressed: { opacity: 0.6 },
});
