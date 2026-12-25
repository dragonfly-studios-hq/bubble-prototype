import type { Bubble } from '@bubble/shared';
import { LinearGradient } from 'expo-linear-gradient';
import type { ReactNode } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { CoverIcon } from '@/bubbles/BubbleHeader';
import { Cover, Grain } from '@/looks/Cover';
import { nameFont } from '@/looks/looks';
import { colors } from '@/theme';

type Props = { bubble: Bubble; eyebrow?: string; title: string; line?: string; children?: ReactNode; foot?: ReactNode; onClose(): void };

/** A whole screen over the bubble's cover, dark in both modes, for the few moments that deserve one. */
export function NightPage({ bubble, eyebrow, title, line, children, foot, onClose }: Props) {
  const insets = useSafeAreaInsets();
  return (
    <View style={styles.page}>
      <Cover bubble={bubble} />
      <LinearGradient colors={['rgba(14,11,17,0.4)', 'rgba(14,11,17,0.5)', 'rgba(14,11,17,0.92)']} locations={[0, 0.3, 0.75]} style={StyleSheet.absoluteFill} />
      <Grain />
      <View style={[styles.bar, { paddingTop: insets.top + 6 }]}>
        <CoverIcon icon="xmark" label="Close" onPress={onClose} />
      </View>
      <ScrollView contentContainerStyle={[styles.body, !foot && { paddingBottom: insets.bottom + 28 }]} showsVerticalScrollIndicator={false} style={styles.fill}>
        <View style={styles.words}>
          {eyebrow ? <Text style={styles.eyebrow}>{eyebrow}</Text> : null}
          <Text accessibilityRole="header" style={[styles.title, nameFont(bubble.look.nameStyle, 42), { lineHeight: 52 }]}>
            {title}
          </Text>
          {line ? <Text style={styles.line}>{line}</Text> : null}
        </View>
        {children}
      </ScrollView>
      {foot ? <View style={[styles.foot, { paddingBottom: insets.bottom + 12 }]}>{foot}</View> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  page: { backgroundColor: colors.night, flex: 1 },
  fill: { flex: 1 },
  bar: { flexDirection: 'row', paddingHorizontal: 14 },
  body: { flexGrow: 1, gap: 26, justifyContent: 'flex-end', paddingBottom: 20, paddingHorizontal: 22, paddingTop: 60 },
  words: { gap: 8 },
  eyebrow: { color: 'rgba(255,255,255,0.9)', fontSize: 15, fontWeight: '600' },
  title: { color: '#ffffff' },
  line: { color: 'rgba(255,255,255,0.9)', fontSize: 18, lineHeight: 25 },
  foot: { alignItems: 'flex-start', gap: 6, paddingHorizontal: 22, paddingTop: 8 },
});
