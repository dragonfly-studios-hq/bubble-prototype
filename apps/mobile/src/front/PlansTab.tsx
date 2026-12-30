// What's coming up in this bubble, on a calendar. A day with a plan is drawn as the bubble itself.
import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { fromDateString, toDateString } from '@/events/rules';
import { AnyBubble } from '@/looks/AnyBubble';
import { colors } from '@/theme';
import { Ticket } from './Cards';
import { Tap, type Room } from './parts';
import { t, useGo } from './shared';
import { ME, type Data, type Post } from './store';

const WEEKS = 5;
/** Soonest first, and only what hasn't gone by. */
export function comingUp(posts: Post[], today = toDateString(new Date())): Post[] {
  return posts.filter((p) => p.kind === 'plan' && p.date! >= today).sort((a, b) => `${a.date}${a.time}`.localeCompare(`${b.date}${b.time}`));
}
/** A plan nobody has heard from you about. */
export const waiting = (post: Post) => !post.going.includes(ME) && !post.unsure.includes(ME);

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

export function PlansTab({ data, room }: { data: Data; room: Room }) {
  const { go } = useGo();
  const today = toDateString(new Date());
  const plans = comingUp(data.posts, today);
  const [picked, setPicked] = useState<string | null>(null);
  const [weeks, setWeeks] = useState(WEEKS);
  const days = daysFrom(today, weeks, plans.at(-1)?.date);
  const day = picked && picked >= today ? picked : (plans[0]?.date ?? today);
  const on = plans.filter((p) => p.date === day);
  const said = fromDateString(day).toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' });
  return (
    <View style={{ gap: 20, paddingHorizontal: 14, paddingTop: 4 }}>
      <View>
        <View accessibilityElementsHidden style={s.week}>{['S', 'M', 'T', 'W', 'T', 'F', 'S'].map((letter, i) => <Text key={i} style={s.letter}>{letter}</Text>)}</View>
        <View style={s.grid}>
          {days.map((date) => {
            const at = fromDateString(date);
            const count = plans.filter((p) => p.date === date).length;
            const gone = date < today;
            const name = at.toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' });
            return (
              <Pressable accessibilityLabel={`${name}${count > 0 ? `, ${count === 1 ? '1 plan' : `${count} plans`}` : ''}`} accessibilityRole="button" accessibilityState={{ disabled: gone, selected: date === day }} disabled={gone} key={date} onPress={() => setPicked(date)} style={s.day}>
                {at.getDate() === 1 ? <Text style={s.month}>{at.toLocaleDateString('en-US', { month: 'short' })}</Text> : null}
                <View style={[s.ring, date === day && { borderColor: colors.ink }]}>
                  {count > 0 ? <View style={s.bubble}><AnyBubble bubble={room} size={40} /></View> : date === today ? <View style={[s.bubble, s.today]} /> : null}
                  <Text style={[s.num, count > 0 && s.over, gone && { opacity: 0.35 }]}>{at.getDate()}</Text>
                </View>
              </Pressable>
            );
          })}
        </View>
        <Pressable accessibilityRole="button" hitSlop={8} onPress={() => setWeeks(days.length / 7 + 4)} style={s.later}><Text style={s.laterText}>More weeks</Text></Pressable>
      </View>
      {on.map((p) => <Ticket key={p.id} post={p} room={room} />)}
      {on.length === 0 ? (
        <View style={{ gap: 14, paddingHorizontal: 6 }}>
          <View style={{ gap: 3 }}><Text style={t.section}>{said}</Text><Text style={[t.body, { color: colors.quiet }]}>Nothing on yet.</Text></View>
          <Tap label="Make a plan" onPress={() => go({ s: 'write', k: 'plan', x: day })} />
        </View>
      ) : null}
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
  today: { backgroundColor: colors.wash, borderRadius: 20, height: 40, width: 40 },
  num: { color: colors.ink, fontSize: 18, fontVariant: ['tabular-nums'], fontWeight: '500' },
  over: { color: '#ffffff', fontWeight: '800', textShadowColor: 'rgba(0,0,0,0.6)', textShadowRadius: 5 },
  later: { alignSelf: 'center', paddingHorizontal: 16, paddingTop: 6 },
  laterText: { color: colors.quiet, fontSize: 15, fontWeight: '600' },
});
