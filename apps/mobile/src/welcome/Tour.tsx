import { useRef, useState } from 'react';
import { Animated, StyleSheet, Text, useColorScheme, useWindowDimensions, View, Pressable } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { TOPS } from '@/looks/looks';
import { colors } from '@/theme';
import { Button } from '@/ui/Button';
import { Art } from './Art';
import { SLIDES } from './slides';

const TEXT = 168;
const FOOT = 128;

/**
 * Five pages on what a bubble is for. The page takes each one's color at the top as you swipe, the way a bubble's own pages
 * do, and the picture on each slides in from the side. It ends by calling `onDone`, whether it was finished or skipped.
 */
export function Tour({ onDone }: { onDone(): void }) {
  const { width } = useWindowDimensions();
  const inset = useSafeAreaInsets();
  const dark = useColorScheme() === 'dark';
  const [x] = useState(() => new Animated.Value(0));
  const [page, setPage] = useState(0);
  const pager = useRef<{ scrollTo(options: { x: number; animated: boolean }): void } | null>(null);
  const last = page === SLIDES.length - 1;
  const still = SLIDES.map((_, i) => i * width);
  const sheet = TEXT + FOOT + inset.bottom;

  const next = () => {
    if (last) return onDone();
    pager.current?.scrollTo({ x: (page + 1) * width, animated: true });
  };

  const top = x.interpolate({ inputRange: still, outputRange: SLIDES.map((slide) => TOPS[slide.theme]), extrapolate: 'clamp' });

  return (
    <Animated.View style={[styles.screen, { backgroundColor: dark ? colors.canvas : top }]}>
      <View style={[styles.head, { paddingTop: inset.top + 8 }]}>
        {last ? null : (
          <Pressable accessibilityRole="button" accessibilityLabel="Skip the tour" hitSlop={12} onPress={onDone} style={styles.skip}>
            <Text style={styles.skipText}>Skip</Text>
          </Pressable>
        )}
      </View>

      {dark ? null : <View style={[styles.sheet, { height: sheet }]} />}

      <Animated.ScrollView
        horizontal
        onMomentumScrollEnd={(event) => setPage(Math.round(event.nativeEvent.contentOffset.x / width))}
        onScroll={Animated.event([{ nativeEvent: { contentOffset: { x } } }], { useNativeDriver: false })}
        pagingEnabled
        ref={(node) => {
          pager.current = node as unknown as typeof pager.current;
        }}
        scrollEventThrottle={16}
        showsHorizontalScrollIndicator={false}
        style={styles.pager}
        testID="tour">
        {SLIDES.map((slide, i) => {
          const at = [(i - 1) * width, i * width, (i + 1) * width];
          const drift = x.interpolate({ inputRange: at, outputRange: [width * 0.4, 0, -width * 0.4], extrapolate: 'clamp' });
          const grow = x.interpolate({ inputRange: at, outputRange: [0.82, 1, 0.82], extrapolate: 'clamp' });
          const fade = x.interpolate({ inputRange: at, outputRange: [0, 1, 0], extrapolate: 'clamp' });
          return (
            <View key={slide.key} style={[styles.page, { paddingBottom: FOOT + inset.bottom, width }]}>
              <Animated.View style={[styles.art, { opacity: fade, transform: [{ translateX: drift }, { scale: grow }] }]}>
                <Art kind={slide.key} />
              </Animated.View>
              <View style={styles.words}>
                <Text accessibilityRole="header" style={styles.title}>
                  {slide.title}
                </Text>
                <Text style={styles.body}>{slide.body}</Text>
              </View>
            </View>
          );
        })}
      </Animated.ScrollView>

      <View style={[styles.foot, { bottom: inset.bottom + 16 }]}>
        <View accessibilityLabel={`Page ${page + 1} of ${SLIDES.length}`} accessible style={styles.dots}>
          {SLIDES.map((slide, i) => {
            const at = [(i - 1) * width, i * width, (i + 1) * width];
            return (
              <Animated.View
                key={slide.key}
                style={[styles.dot, { opacity: x.interpolate({ inputRange: at, outputRange: [0.25, 1, 0.25], extrapolate: 'clamp' }), width: x.interpolate({ inputRange: at, outputRange: [8, 26, 8], extrapolate: 'clamp' }) }]}
              />
            );
          })}
        </View>
        <Button label={last ? 'Let’s go' : 'Next'} onPress={next} />
      </View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  head: { alignItems: 'flex-end', minHeight: 56, paddingHorizontal: 20, zIndex: 2 },
  skip: { backgroundColor: 'rgba(127,127,140,0.22)', borderRadius: 19, justifyContent: 'center', minHeight: 38, paddingHorizontal: 16 },
  skipText: { color: colors.ink, fontSize: 15, fontWeight: '700' },
  sheet: { backgroundColor: colors.canvas, borderTopLeftRadius: 36, borderTopRightRadius: 36, bottom: 0, left: 0, position: 'absolute', right: 0 },
  pager: { flex: 1 },
  page: { justifyContent: 'flex-end' },
  art: { flex: 1, justifyContent: 'center', paddingTop: 4 },
  words: { gap: 10, height: TEXT, paddingHorizontal: 28, paddingTop: 22 },
  title: { color: colors.ink, fontSize: 30, fontWeight: '800', letterSpacing: -0.9 },
  body: { color: colors.quiet, fontSize: 17, lineHeight: 24 },
  foot: { gap: 18, left: 24, position: 'absolute', right: 24 },
  dots: { alignItems: 'center', flexDirection: 'row', gap: 6, justifyContent: 'center' },
  dot: { backgroundColor: colors.ink, borderRadius: 4, height: 8 },
});
