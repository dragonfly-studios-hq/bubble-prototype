import { Canvas, Path, Skia } from '@shopify/react-native-skia';
import { StyleSheet } from 'react-native';

import { pressed } from './rules';

/** Two bubbles pressed together, one for each side. The wall between them leans away from the side with more people. */
export function Press({ width, height, lean, yes, no }: { width: number; height: number; lean: number; yes: string; no: string }) {
  const [left, right] = pressed(width, height, lean).map((d) => Skia.Path.MakeFromSVGString(d));
  return (
    <Canvas pointerEvents="none" style={StyleSheet.absoluteFill}>
      {left ? <Path path={left} color={yes} /> : null}
      {right ? <Path path={right} color={no} /> : null}
    </Canvas>
  );
}
