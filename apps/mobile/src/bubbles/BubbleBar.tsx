import type { Bubble } from '@bubble/shared';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { useAuth } from '@/auth/AuthProvider';
import { AnyBubble } from '@/looks/AnyBubble';
import { nameFont } from '@/looks/looks';
import { colors } from '@/theme';
import { Icon } from '@/ui/Icon';
import { whoLine } from './rules';

type Props = { bubble: Bubble; top: number; onBack(): void; onPress(): void; /** Hosts only. */ onStyle?(): void };

/** The top of a bubble's own screen: one line, straight on its moving backdrop, so the group's look runs the whole height. */
export function BubbleBar({ bubble, top, onBack, onPress, onStyle }: Props) {
  const userId = useAuth().session?.user.id;
  return (
    <View style={[styles.bar, { paddingTop: top + 2 }]}>
      <BarIcon icon="chevron.left" label="Back" onPress={onBack} />
      <Pressable accessibilityRole="button" accessibilityLabel={`${bubble.name}. Members and settings`} onPress={onPress} style={({ pressed }) => [styles.who, pressed && styles.pressed]}>
        <AnyBubble bubble={bubble} size={46} />
        <View style={styles.words}>
          <Text numberOfLines={1} style={[styles.name, nameFont(bubble.look.nameStyle, 21)]}>
            {bubble.name}
          </Text>
          <Text numberOfLines={1} style={styles.members}>
            {whoLine(bubble.members, userId)}
          </Text>
        </View>
      </Pressable>
      {onStyle ? <BarIcon icon="paintbrush" label="Make it yours" onPress={onStyle} /> : null}
      <BarIcon icon="ellipsis" label="Members and settings" onPress={onPress} />
    </View>
  );
}

function BarIcon({ icon, label, onPress }: { icon: string; label: string; onPress(): void }) {
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={onPress} style={({ pressed }) => [styles.icon, pressed && styles.pressed]}>
      <Icon name={icon} size={20} color={colors.ink} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  bar: { alignItems: 'center', flexDirection: 'row', paddingBottom: 6, paddingHorizontal: 4 },
  icon: { alignItems: 'center', height: 44, justifyContent: 'center', width: 44 },
  who: { alignItems: 'center', flex: 1, flexDirection: 'row', gap: 10, minHeight: 52 },
  words: { flex: 1 },
  name: { color: colors.ink },
  members: { color: colors.quiet, fontSize: 13, lineHeight: 17 },
  pressed: { opacity: 0.6 },
});
