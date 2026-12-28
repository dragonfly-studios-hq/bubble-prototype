import type { Bubble } from '@bubble/shared';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { useAuth } from '@/auth/AuthProvider';
import { AnyBubble } from '@/looks/AnyBubble';
import { nameFont, type Dressed } from '@/looks/looks';
import { SoapBubble } from '@/looks/SoapBubble';
import { colors } from '@/theme';
import { Icon } from '@/ui/Icon';
import { whoLine } from './rules';

type Props = { bubble: Bubble; top: number; /** On a page inside the bubble, its name; the bubble's goes under it. */ title?: string; onBack(): void; onPress(): void };

/** The top of a bubble's own screen: its picture and name at the left. Tapping it opens everything else about the bubble. */
export function BubbleBar({ bubble, top, title, onBack, onPress }: Props) {
  const userId = useAuth().session?.user.id;
  return (
    <View style={[styles.line, { paddingTop: top + 4 }]}>
      <Pressable accessibilityRole="button" accessibilityLabel="Back" onPress={onBack} style={({ pressed }) => [styles.icon, pressed && styles.pressed]}>
        <Icon name="chevron.left" size={20} color={colors.ink} />
      </Pressable>
      <Pressable accessibilityRole="button" accessibilityLabel={title ? `${title}, ${bubble.name}` : `${bubble.name}. Members, List, plans and Lore`} onPress={onPress} style={({ pressed }) => [styles.who, pressed && styles.pressed]}>
        <AnyBubble bubble={bubble} size={44} />
        <View style={styles.beside}>
          <Text numberOfLines={1} style={[styles.name, title ? styles.title : nameFont(bubble.look.nameStyle, 21)]}>
            {title ?? bubble.name}
          </Text>
          <Text numberOfLines={1} style={styles.members}>
            {title ? bubble.name : whoLine(bubble.members, userId)}
          </Text>
        </View>
      </Pressable>
    </View>
  );
}

/** How the top will look with a style not saved yet. `photoUri` is a cover not uploaded yet. */
export function BubbleBarPreview({ bubble, members, photoUri }: { bubble: Dressed; members: Bubble['members']; photoUri?: string }) {
  const userId = useAuth().session?.user.id;
  return (
    <View style={[styles.tall, styles.preview]}>
      <SoapBubble bubble={bubble} photoUri={photoUri} size={TALL} />
      <View style={styles.under}>
        <Text adjustsFontSizeToFit minimumFontScale={0.7} numberOfLines={1} style={[styles.name, nameFont(bubble.look.nameStyle, 30)]}>
          {bubble.name}
        </Text>
        <Text numberOfLines={1} style={styles.members}>
          {whoLine(members, userId)}
        </Text>
      </View>
    </View>
  );
}

const TALL = 84;

const styles = StyleSheet.create({
  tall: { alignItems: 'center', gap: 4, paddingBottom: 6 },
  preview: { paddingTop: 16 },
  line: { alignItems: 'center', flexDirection: 'row', paddingBottom: 6, paddingHorizontal: 4 },
  who: { alignItems: 'center', flex: 1, flexDirection: 'row', gap: 10, minHeight: 48, paddingRight: 12 },
  title: { fontSize: 21, fontWeight: '700' },
  under: { alignItems: 'center', alignSelf: 'stretch', paddingHorizontal: 28 },
  beside: { flex: 1 },
  icon: { alignItems: 'center', height: 44, justifyContent: 'center', width: 44 },
  name: { color: colors.ink },
  members: { color: colors.quiet, fontSize: 13, lineHeight: 17 },
  pressed: { opacity: 0.6 },
});
