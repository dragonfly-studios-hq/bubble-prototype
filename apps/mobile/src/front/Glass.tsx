// Apple's liquid glass, for the few things that float over posts and photos. Older iPhones get the solid look.
import { GlassView, isGlassEffectAPIAvailable, isLiquidGlassAvailable } from 'expo-glass-effect';
import type { ReactNode } from 'react';
import { Pressable, StyleSheet, Text, useColorScheme, View, type StyleProp, type ViewStyle } from 'react-native';
import { colors, plain } from '@/theme';
import { Icon } from '@/ui/Icon';

export const GLASS = isLiquidGlassAvailable() && isGlassEffectAPIAvailable();

/** In the dark, cards going by underneath are pale, so the glass carries the page's color to keep its words readable. */
const TINT = `${plain(colors.wash, 'dark')}e6`;

export function Glass({ children, style, press, dark, clear }: { children: ReactNode; style?: StyleProp<ViewStyle>; press?: boolean; dark?: boolean; /** Nothing pale goes by underneath, so it needs no color of its own. */ clear?: boolean }) {
  const mode = useColorScheme() === 'dark' || dark ? 'dark' : 'light';
  if (!GLASS) return <View style={[s.solid, dark && s.night, style]}>{children}</View>;
  return <GlassView colorScheme={mode} glassEffectStyle="regular" isInteractive={press} tintColor={mode === 'dark' && !dark && !clear ? TINT : undefined} style={style}>{children}</GlassView>;
}

export function GlassButton({ icon, label, text, size = 44, dark, onPress }: { icon: string; label: string; text?: string; size?: number; dark?: boolean; onPress(): void }) {
  const ink = dark ? '#ffffff' : colors.ink;
  return (
    <Glass dark={dark} press style={{ borderRadius: size / 2 }}>
      <Pressable accessibilityLabel={label} accessibilityRole="button" hitSlop={6} onPress={onPress} style={[s.press, { height: size }, text ? { paddingHorizontal: 22 } : { width: size }]}>
        <Icon name={icon} size={text ? 17 : 20} color={ink} />
        {text ? <Text style={[s.text, { color: ink }]}>{text}</Text> : null}
      </Pressable>
    </Glass>
  );
}

const s = StyleSheet.create({
  solid: { backgroundColor: colors.card, borderColor: colors.edge, borderWidth: StyleSheet.hairlineWidth },
  night: { backgroundColor: '#1c1822', borderColor: '#ffffff22' },
  press: { alignItems: 'center', flexDirection: 'row', gap: 8, justifyContent: 'center' },
  text: { fontSize: 17, fontWeight: '600' },
});
