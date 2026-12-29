import type { BubbleBackdrop } from '@bubble/shared';
import { Canvas, Fill, Shader, Skia } from '@shopify/react-native-skia';
import { useFocusEffect } from 'expo-router';
import { useCallback, useMemo, useState } from 'react';
import { AccessibilityInfo, StyleSheet, useColorScheme, View } from 'react-native';
import { useDerivedValue, useFrameCallback, useSharedValue } from 'react-native-reanimated';

import { DARK } from '@/dark';
import { SHADER, wallsAt } from './livingShader';
import type { Theme } from './looks';

const FRAME = 1000 / 30;

/** How strong the soap film is, how many page widths it takes to thin out, and how much stays below that. Words sit straight on it outside bubbles, so it is softer there. */
const FILM = { full: [0.62, 2.35, 0], page: [0.5, 2, 0.4], quiet: [0.3, 1.9, 0.55], card: [1, 6, 1] };
export type FilmStrength = keyof typeof FILM;

const effect = Skia.RuntimeEffect.Make(SHADER);

/** The colour of a hex string as three numbers from 0 to 1. */
const rgb = (hex: string) => [1, 3, 5].map((at) => parseInt(hex.slice(at, at + 2), 16) / 255);

const NIGHT = rgb(DARK.canvas);

/**
 * The slow, moving backdrop inside a bubble: walls of foam at the edges, or a soap film draining down from the top.
 * It rests while the screen is away and holds still for people who ask for less motion.
 */
export function Living({ kind, theme, strength = 'full' }: { kind: BubbleBackdrop; theme: Theme; strength?: FilmStrength }) {
  const dark = useColorScheme() === 'dark';
  const tint = useMemo(() => rgb(theme.a), [theme.a]);
  const [width, setWidth] = useState(0);
  const clock = useSharedValue(20);
  const last = useSharedValue(0);

  const { setActive } = useFrameCallback(({ timestamp }) => {
    const passed = timestamp - last.get();
    if (passed < FRAME - 4) return;
    last.set(timestamp);
    // After a rest the picture carries on from where it stopped.
    clock.set(clock.get() + Math.min(passed, 100) / 1000);
  }, false);

  useFocusEffect(
    useCallback(() => {
      let here = true;
      const motion = (reduced: boolean) => {
        if (here) setActive(!reduced);
      };
      void AccessibilityInfo.isReduceMotionEnabled().then(motion, () => undefined);
      const calm = AccessibilityInfo.addEventListener('reduceMotionChanged', motion);
      return () => {
        here = false;
        setActive(false);
        calm.remove();
      };
    }, [setActive]),
  );

  const uniforms = useDerivedValue(() => {
    const seconds = clock.get();
    return { T: seconds, D: dark ? 1 : 0, B: NIGHT, K: kind === 'film' ? 1 : 0, W: Math.max(width, 1), M: FILM[strength], C: tint, S: wallsAt(seconds).flat() };
  });

  // Without it the plain page still shows.
  if (!effect) return null;
  return (
    <View accessible={false} pointerEvents="none" style={[StyleSheet.absoluteFill, styles.clip]}>
      {/* Drawn at half size and scaled up: soft shapes look the same and the phone does a quarter of the work. */}
      <View onLayout={({ nativeEvent }) => setWidth(nativeEvent.layout.width)} style={styles.half}>
        {width > 0 && (
          <Canvas style={styles.fill}>
            <Fill>
              <Shader source={effect} uniforms={uniforms} />
            </Fill>
          </Canvas>
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  clip: { overflow: 'hidden' },
  half: { height: '50%', transform: [{ scale: 2 }], transformOrigin: 'top left', width: '50%' },
  fill: { flex: 1 },
});
