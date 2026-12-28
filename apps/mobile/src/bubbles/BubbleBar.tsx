import type { Bubble } from '@bubble/shared';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { useAuth } from '@/auth/AuthProvider';
import { AnyBubble } from '@/looks/AnyBubble';
import { nameFont, type Dressed } from '@/looks/looks';
import { SoapBubble } from '@/looks/SoapBubble';
import { colors } from '@/theme';
import { Icon } from '@/ui/Icon';
import { whoLine } from './rules';

type Props = { bubble: Bubble; top: number; /** Small, on one line, to leave more room below. */ folded: boolean; onBack(): void; onPress(): void; /** Hosts only. */ onStyle?(): void };

/** The top of a bubble's own screen: its picture with its name under it, straight on the moving backdrop. Folded, it is a single line. */
export function BubbleBar({ bubble, top, folded, onBack, onPress, onStyle }: Props) {
  return (
    <View style={{ paddingTop: top }}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${bubble.name}. Members and settings`}
        onPress={onPress}
        style={({ pressed }) => [folded ? styles.line : styles.tall, pressed && styles.pressed]}>
        <AnyBubble bubble={bubble} size={folded ? 46 : TALL} />
        <Names bubble={bubble} folded={folded} members={bubble.members} />
      </Pressable>
      <View pointerEvents="box-none" style={[styles.icons, { top: top + 6 }]}>
        <BarIcon icon="chevron.left" label="Back" onPress={onBack} />
        <View style={styles.right}>
          {onStyle ? <BarIcon icon="paintbrush" label="Make it yours" onPress={onStyle} /> : null}
          <BarIcon icon="ellipsis" label="Members and settings" onPress={onPress} />
        </View>
      </View>
    </View>
  );
}

/** How the top will look with a style not saved yet. `photoUri` is a cover not uploaded yet. */
export function BubbleBarPreview({ bubble, members, photoUri }: { bubble: Dressed; members: Bubble['members']; photoUri?: string }) {
  return (
    <View style={[styles.tall, styles.preview]}>
      <SoapBubble bubble={bubble} photoUri={photoUri} size={TALL} />
      <Names bubble={bubble} folded={false} members={members} />
    </View>
  );
}

function Names({ bubble, members, folded }: { bubble: Dressed; members: Bubble['members']; folded: boolean }) {
  const userId = useAuth().session?.user.id;
  return (
    <View style={folded ? styles.beside : styles.under}>
      <Text adjustsFontSizeToFit={!folded} minimumFontScale={0.7} numberOfLines={1} style={[styles.name, nameFont(bubble.look.nameStyle, folded ? 21 : 30)]}>
        {bubble.name}
      </Text>
      <Text numberOfLines={1} style={styles.members}>
        {whoLine(members, userId)}
      </Text>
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

const TALL = 84;

const styles = StyleSheet.create({
  tall: { alignItems: 'center', gap: 4, paddingBottom: 6 },
  preview: { paddingTop: 16 },
  line: { alignItems: 'center', flexDirection: 'row', gap: 10, minHeight: 56, paddingBottom: 6, paddingLeft: 48, paddingRight: 96 },
  under: { alignItems: 'center', alignSelf: 'stretch', paddingHorizontal: 28 },
  beside: { flex: 1 },
  icons: { flexDirection: 'row', justifyContent: 'space-between', left: 4, position: 'absolute', right: 4 },
  right: { flexDirection: 'row' },
  icon: { alignItems: 'center', height: 44, justifyContent: 'center', width: 44 },
  name: { color: colors.ink },
  members: { color: colors.quiet, fontSize: 13, lineHeight: 17 },
  pressed: { opacity: 0.6 },
});
