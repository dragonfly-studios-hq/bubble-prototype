// A plan drawn as a ticket: a date you can answer. The same in a bubble and on the calendar.
import type { ReactNode } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { fromDateString } from '@/events/rules';
import { Squish } from '@/looks/cardLook';
import { Paper } from '@/looks/Paper';
import { colors } from '@/theme';
import { Tap } from './parts';

type Props = { date: string; title: string; lines: string[]; still?: boolean; onPress(): void; onLongPress?(): void; children: ReactNode; /** Goes on its own line, under the buttons. */ foot?: ReactNode };
export function TicketFace({ date, title, lines, still, onPress, onLongPress, children, foot }: Props) {
  const day = fromDateString(date);
  const word = (options: Intl.DateTimeFormatOptions) => day.toLocaleDateString('en-US', options).toUpperCase();
  return (
    <Squish disabled={still} onLongPress={onLongPress} onPress={onPress} style={s.ticket}>
      <Paper />
      <View style={s.sticker}><Text style={s.dow}>{word({ weekday: 'short' })}</Text><Text style={s.num}>{day.getDate()}</Text><Text style={s.dow}>{word({ month: 'short' })}</Text></View>
      <View style={{ flex: 1, gap: 3 }}>
        <Text style={s.title}>{title}</Text>
        {lines.map((line) => <Text key={line} style={s.sub}>{line}</Text>)}
        <View style={{ flexDirection: 'row', gap: 8, paddingTop: 10 }}>{children}</View>
        {foot ? <View style={{ paddingTop: 8 }}>{foot}</View> : null}
      </View>
    </Squish>
  );
}

export const Answers = ({ going, unsure, onGoing, onUnsure }: { going: boolean; unsure: boolean; onGoing(): void; onUnsure(): void }) => (
  <>
    <Tap icon={going ? 'checkmark' : undefined} label={going ? 'You’re in' : 'I’m in'} onPress={onGoing} quiet={unsure} veil />
    <Tap icon={unsure ? 'checkmark' : undefined} label="Not sure" onPress={onUnsure} quiet={!unsure} veil />
  </>
);

const s = StyleSheet.create({
  ticket: { borderRadius: 26, flexDirection: 'row', gap: 18, overflow: 'hidden', padding: 18 },
  sticker: { alignItems: 'center', alignSelf: 'center', backgroundColor: '#ffffff', borderRadius: 18, height: 96, justifyContent: 'center', transform: [{ rotate: '-7deg' }], width: 68 },
  dow: { color: '#17131b', fontSize: 13, fontWeight: '700', letterSpacing: 0.6 },
  num: { color: '#17131b', fontSize: 42, fontWeight: '700', letterSpacing: -1.5, lineHeight: 46 },
  title: { color: colors.paperInk, fontSize: 21, fontWeight: '700', letterSpacing: -0.4 },
  sub: { color: colors.onPaper, fontSize: 14, lineHeight: 19 },
});
