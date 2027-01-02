import type { BubbleTheme } from '@bubble/shared';
import { useEffect, useState, type ReactNode } from 'react';
import { Animated, KeyboardAvoidingView, Platform, Pressable, StyleSheet, Text, useColorScheme, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { TOPS } from '@/looks/looks';
import { colors } from '@/theme';
import { Icon } from '@/ui/Icon';

/** Each step comes in with a short fade and a small rise. Give it a new `key` for each step. */
function Fade({ children }: { children: ReactNode }) {
  const [shown] = useState(() => new Animated.Value(0));
  useEffect(() => {
    Animated.timing(shown, { duration: 240, toValue: 1, useNativeDriver: true }).start();
  }, [shown]);
  const rise = shown.interpolate({ inputRange: [0, 1], outputRange: [14, 0] });
  return <Animated.View style={[styles.flex, { opacity: shown, transform: [{ translateY: rise }] }]}>{children}</Animated.View>;
}

type Props = {
  step: number;
  steps: number;
  tone: BubbleTheme;
  title: string;
  subtitle?: string;
  onClose?(): void;
  onBack?(): void;
  children: ReactNode;
  footer?: ReactNode;
};

/**
 * The page every step sits on: the bubble feed's look, a color at the top that follows the cover you pick and a
 * rounded sheet under it. The steps are counted at the top, with back and close beside them, and the buttons stay at the bottom.
 */
export function Frame({ step, steps, tone, title, subtitle, onClose, onBack, children, footer }: Props) {
  const inset = useSafeAreaInsets();
  const dark = useColorScheme() === 'dark';
  return (
    <View style={[styles.screen, { backgroundColor: dark ? colors.canvas : TOPS[tone] }]}>
      <View style={[styles.head, { paddingTop: inset.top + 6 }]}>
        <View style={styles.side}>
          {onBack ? (
            <Pressable accessibilityRole="button" accessibilityLabel="Back" hitSlop={10} onPress={onBack} style={styles.round}>
              <Icon name="chevron.left" size={18} color={colors.ink} />
            </Pressable>
          ) : null}
        </View>
        <View accessibilityLabel={`Step ${step + 1} of ${steps}`} accessible style={styles.dots}>
          {Array.from({ length: steps }, (_, i) => (
            <View key={i} style={[styles.dot, i === step && styles.dotOn, i <= step && styles.dotDone]} />
          ))}
        </View>
        <View style={[styles.side, { alignItems: 'flex-end' }]}>
          {onClose ? (
            <Pressable accessibilityRole="button" accessibilityLabel="Close" hitSlop={10} onPress={onClose} style={styles.round}>
              <Icon name="xmark" size={16} color={colors.ink} />
            </Pressable>
          ) : null}
        </View>
      </View>

      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={styles.sheet}>
        <Fade key={step}>
          <View style={styles.titles}>
            <Text accessibilityRole="header" style={styles.title}>
              {title}
            </Text>
            {subtitle ? <Text style={styles.subtitle}>{subtitle}</Text> : null}
          </View>
          <View style={styles.flex}>{children}</View>
        </Fade>
        {footer ? <View style={[styles.footer, { paddingBottom: Math.max(inset.bottom, 14) }]}>{footer}</View> : null}
      </KeyboardAvoidingView>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  flex: { flex: 1 },
  head: { alignItems: 'center', flexDirection: 'row', paddingBottom: 14, paddingHorizontal: 16 },
  side: { width: 44 },
  round: { alignItems: 'center', backgroundColor: 'rgba(255,255,255,0.55)', borderRadius: 19, height: 38, justifyContent: 'center', width: 38 },
  dots: { alignItems: 'center', flex: 1, flexDirection: 'row', gap: 6, justifyContent: 'center' },
  dot: { backgroundColor: 'rgba(23,19,27,0.18)', borderRadius: 4, height: 8, width: 8 },
  dotDone: { backgroundColor: 'rgba(23,19,27,0.5)' },
  dotOn: { backgroundColor: '#17131b', width: 26 },
  sheet: { backgroundColor: colors.canvas, borderTopLeftRadius: 36, borderTopRightRadius: 36, flex: 1, overflow: 'hidden' },
  titles: { gap: 6, paddingHorizontal: 22, paddingBottom: 14, paddingTop: 26 },
  title: { color: colors.ink, fontSize: 28, fontWeight: '800', letterSpacing: -0.8 },
  subtitle: { color: colors.quiet, fontSize: 16, lineHeight: 22 },
  footer: { gap: 8, paddingHorizontal: 20, paddingTop: 10 },
});
