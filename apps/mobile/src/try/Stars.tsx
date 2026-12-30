// TRIAL: a recommendation in stars, one to five. A slider to give it, a row to show it.
import { useNavigation } from 'expo-router';
import { useEffect, useState } from 'react';
import { Text, View, type ColorValue, type GestureResponderEvent } from 'react-native';
import { colors } from '@/theme';
import { Icon } from '@/ui/Icon';

export const STAR_WORDS = ['Skip it', 'Not for me', 'It’s fine', 'Really good', 'Love it'] as const;
export const starWord = (n: number) => STAR_WORDS[Math.min(5, Math.max(1, Math.round(n))) - 1]!;

/** Drag across the stars, or tap one. Whole stars only. */
export function StarSlider({ value, onChange }: { value: number; onChange(n: number): void }) {
  const [w, setW] = useState(0);
  // Swiping anywhere goes back on new iPhones, and would take the page away mid-slide.
  const nav = useNavigation();
  useEffect(() => {
    nav.setOptions({ gestureEnabled: false });
    return () => nav.setOptions({ gestureEnabled: true });
  }, [nav]);
  const at = ({ nativeEvent }: GestureResponderEvent) => w > 30 && onChange(Math.min(5, Math.max(1, Math.ceil((nativeEvent.locationX / w) * 5))));
  return (
    <View style={{ gap: 4 }}>
      <View
        accessible
        accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
        accessibilityLabel="Your recommendation"
        accessibilityRole="adjustable"
        accessibilityValue={{ text: `${value} of 5 stars, ${starWord(value)}` }}
        onAccessibilityAction={(e) => onChange(Math.min(5, Math.max(1, value + (e.nativeEvent.actionName === 'increment' ? 1 : -1))))}
        onLayout={(e) => setW(e.nativeEvent.layout.width)}
        onMoveShouldSetResponder={() => true}
        onResponderGrant={at}
        onResponderMove={at}
        onResponderTerminationRequest={() => false}
        onStartShouldSetResponder={() => true}
        style={{ alignSelf: 'flex-start', flexDirection: 'row', gap: 6, paddingVertical: 6 }}>
        {[1, 2, 3, 4, 5].map((n) => (
          <View key={n} pointerEvents="none"><Icon name={n <= value ? 'star.fill' : 'star'} size={38} color={n <= value ? colors.ink : colors.quiet} /></View>
        ))}
      </View>
      <Text style={{ color: colors.ink, fontSize: 17, fontWeight: '600' }}>{starWord(value)}</Text>
    </View>
  );
}

/** The stars a post was given, small, to sit on a card. */
export function StarRow({ n, on, size = 16 }: { n: number; on: ColorValue; size?: number }) {
  return (
    <View accessible accessibilityLabel={`Recommended ${n} out of 5 stars`} style={{ flexDirection: 'row', gap: 2 }}>
      {[1, 2, 3, 4, 5].map((i) => <Icon key={i} name={i <= n ? 'star.fill' : 'star'} size={size} color={on} />)}
    </View>
  );
}
