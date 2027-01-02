// The + button, and the small glass menu that opens out of it.
import { useState } from 'react';
import { Animated, Pressable, StyleSheet, Text, View } from 'react-native';
import { colors } from '@/theme';
import { Icon } from '@/ui/Icon';
import { Glass, GlassButton } from './Glass';
import { line } from './shared';

export type Choice = { icon: string; label: string; run(): void };

/** Fills the page while it is open, so a tap anywhere else puts it away. It goes last on the page, over everything. */
export function PlusMenu({ choices, bottom, right, size = 56 }: { choices: Choice[]; bottom: number; right: number; size?: number }) {
  const [open, setOpen] = useState(false);
  const [at] = useState(() => new Animated.Value(0));
  const show = () => {
    at.setValue(0);
    setOpen(true);
    Animated.spring(at, { toValue: 1, friction: 7, tension: 130, useNativeDriver: true }).start();
  };
  const pick = (choice: Choice) => {
    setOpen(false);
    choice.run();
  };
  return (
    <View accessibilityViewIsModal={open} pointerEvents="box-none" style={StyleSheet.absoluteFill}>
      {open ? <Pressable accessibilityLabel="Close the menu" accessibilityRole="button" onPress={() => setOpen(false)} style={StyleSheet.absoluteFill} /> : null}
      {open ? (
        // Glass goes missing under anything see-through, so it only grows and never fades.
        <Animated.View style={[s.menu, { bottom: bottom + size + 10, right, transform: [{ scale: at.interpolate({ inputRange: [0, 1], outputRange: [0.4, 1] }) }] }]}>
          <Glass style={s.glass}>
            {choices.map((choice, i) => (
              <Pressable accessibilityRole="menuitem" key={choice.label} onPress={() => pick(choice)} style={({ pressed }) => [s.choice, i > 0 && s.rule, pressed && { opacity: 0.5 }]}>
                <Icon name={choice.icon} size={22} color={colors.ink} />
                <Text style={s.text}>{choice.label}</Text>
              </Pressable>
            ))}
          </Glass>
        </Animated.View>
      ) : null}
      <View style={{ bottom, position: 'absolute', right }}>
        <GlassButton icon={open ? 'xmark' : 'plus'} label={open ? 'Close' : 'Make something'} onPress={() => (open ? setOpen(false) : show())} size={size} />
      </View>
    </View>
  );
}

/** The + at the top of the page, and the small glass menu that drops out of it. */
export function DropMenu({ choices, size = 44 }: { choices: Choice[]; size?: number }) {
  const [open, setOpen] = useState(false);
  const [at] = useState(() => new Animated.Value(0));
  const show = () => {
    at.setValue(0);
    setOpen(true);
    Animated.spring(at, { toValue: 1, friction: 7, tension: 130, useNativeDriver: true }).start();
  };
  return (
    <View style={{ zIndex: 20 }}>
      {open ? <Pressable accessibilityLabel="Close the menu" accessibilityRole="button" onPress={() => setOpen(false)} style={s.away} /> : null}
      <GlassButton icon={open ? 'xmark' : 'plus'} label={open ? 'Close' : 'Make something'} onPress={() => (open ? setOpen(false) : show())} size={size} />
      {open ? (
        <Animated.View style={[s.drop, { top: size + 8, transform: [{ scale: at.interpolate({ inputRange: [0, 1], outputRange: [0.4, 1] }) }] }]}>
          <Glass style={s.glass}>
            {choices.map((choice, i) => (
              <Pressable accessibilityRole="menuitem" key={choice.label} onPress={() => { setOpen(false); choice.run(); }} style={({ pressed }) => [s.choice, i > 0 && s.rule, pressed && { opacity: 0.5 }]}>
                <Icon name={choice.icon} size={22} color={colors.ink} />
                <Text style={s.text}>{choice.label}</Text>
              </Pressable>
            ))}
          </Glass>
        </Animated.View>
      ) : null}
    </View>
  );
}

const s = StyleSheet.create({
  menu: { position: 'absolute', transformOrigin: 'bottom right' },
  drop: { position: 'absolute', right: 0, transformOrigin: 'top right' },
  away: { bottom: -1600, left: -400, position: 'absolute', right: -40, top: -300 },
  glass: { borderRadius: 28, minWidth: 226, paddingHorizontal: 8, paddingVertical: 6 },
  choice: { alignItems: 'center', flexDirection: 'row', gap: 14, height: 58, paddingHorizontal: 14 },
  rule: { borderColor: colors.edge, borderTopWidth: line },
  text: { color: colors.ink, fontSize: 18, fontWeight: '600', letterSpacing: -0.2 },
});
