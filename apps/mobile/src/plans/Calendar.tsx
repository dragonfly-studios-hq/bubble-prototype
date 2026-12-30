// Weeks from this one on. A day with a plan is drawn as the bubble it is in.
import type { Bubble } from '@bubble/shared';
import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { fromDateString, toDateString } from '@/events/rules';
import { AnyBubble } from '@/looks/AnyBubble';
import { colors } from '@/theme';

const WEEKS = 5;
/** Whole weeks from this one, long enough to reach the last plan. */
export function daysFrom(today: string, weeks: number, last?: string): string[] {
  const first = fromDateString(today);
  first.setDate(first.getDate() - first.getDay());
  const day = (n: number) => toDateString(new Date(first.getFullYear(), first.getMonth(), first.getDate() + n));
  let count = weeks * 7;
  // A plan a year out would make a very long page, and More weeks gets there too.
  while (last && day(count - 1) < last && count < 26 * 7) count += 7;
  return Array.from({ length: count }, (_, n) => day(n));
}

type Props = { today: string; /** The one with the ring around it. */ day: string; /** Each plan's day, and whose it is. */ plans: { date: string; bubble?: Bubble }[]; onPick(date: string): void };
export function Calendar({ today, day, plans, onPick }: Props) {
  const [weeks, setWeeks] = useState(WEEKS);
  const last = plans.map((plan) => plan.date).sort().at(-1);
  const days = daysFrom(today, weeks, last);
  return (
    <View>
      <View accessibilityElementsHidden style={s.week}>{['S', 'M', 'T', 'W', 'T', 'F', 'S'].map((letter, i) => <Text key={i} style={s.letter}>{letter}</Text>)}</View>
      <View style={s.grid}>
        {days.map((date) => {
          const at = fromDateString(date);
          const on = plans.filter((plan) => plan.date === date);
          const whose = [...new Map(on.flatMap(({ bubble }) => (bubble ? [[bubble.id, bubble] as const] : []))).values()];
          const gone = date < today;
          const name = at.toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' });
          const said = on.length > 0 ? `, ${on.length === 1 ? '1 plan' : `${on.length} plans`}` : '';
          return (
            <Pressable accessibilityLabel={`${name}${said}`} accessibilityRole="button" accessibilityState={{ disabled: gone, selected: date === day }} disabled={gone} key={date} onPress={() => onPick(date)} style={s.day}>
              {at.getDate() === 1 ? <Text style={s.month}>{at.toLocaleDateString('en-US', { month: 'short' })}</Text> : null}
              <View style={[s.ring, date === day && { borderColor: colors.ink }]}>
                {whose[0] ? <View style={s.bubble}><AnyBubble bubble={whose[0]} size={40} /></View> : date === today || on.length > 0 ? <View style={[s.bubble, s.today]} /> : null}
                <Text style={[s.num, !!whose[0] && s.over, gone && { opacity: 0.35 }]}>{at.getDate()}</Text>
                {whose[1] ? <View style={s.second}><AnyBubble bubble={whose[1]} size={20} /></View> : null}
              </View>
            </Pressable>
          );
        })}
      </View>
      <Pressable accessibilityRole="button" hitSlop={8} onPress={() => setWeeks(days.length / 7 + 4)} style={s.later}><Text style={s.laterText}>More weeks</Text></Pressable>
    </View>
  );
}

const s = StyleSheet.create({
  week: { flexDirection: 'row' },
  letter: { color: colors.quiet, flex: 1, fontSize: 13, fontWeight: '600', paddingBottom: 6, textAlign: 'center' },
  grid: { flexDirection: 'row', flexWrap: 'wrap' },
  day: { alignItems: 'center', height: 58, justifyContent: 'center', width: `${100 / 7}%` },
  month: { color: colors.quiet, fontSize: 11, fontWeight: '700', position: 'absolute', top: -5 },
  ring: { alignItems: 'center', borderColor: 'transparent', borderRadius: 24, borderWidth: 2, height: 48, justifyContent: 'center', width: 48 },
  bubble: { left: 2, position: 'absolute', top: 2 },
  second: { bottom: -3, position: 'absolute', right: -3 },
  today: { backgroundColor: colors.wash, borderRadius: 20, height: 40, width: 40 },
  num: { color: colors.ink, fontSize: 18, fontVariant: ['tabular-nums'], fontWeight: '500' },
  over: { color: '#ffffff', fontWeight: '800', textShadowColor: 'rgba(0,0,0,0.6)', textShadowRadius: 5 },
  later: { alignSelf: 'center', paddingHorizontal: 16, paddingTop: 6 },
  laterText: { color: colors.quiet, fontSize: 15, fontWeight: '600' },
});
