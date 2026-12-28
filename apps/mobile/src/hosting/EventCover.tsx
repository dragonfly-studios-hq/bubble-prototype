import type { Bubble, EventDetail, RsvpResponse } from '@bubble/shared';
import { LinearGradient } from 'expo-linear-gradient';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { CoverIcon } from '@/ui/CoverIcon';
import { PlanCover } from '@/events/PlanCover';
import { describeWhere } from '@/events/rules';
import { inViewerZone } from '@/home/rules';
import { Cover, Grain } from '@/looks/Cover';
import { nameFont } from '@/looks/looks';
import { whenSoon } from '@/plans/rules';
import { colors } from '@/theme';
import { canOpenDoor, canThank, eyebrow, hostsOf, lengthLabel, listNames } from './rules';

const ANSWERS: { key: RsvpResponse; label: string }[] = [
  { key: 'yes', label: 'I’m in' },
  { key: 'maybe', label: 'Maybe' },
  { key: 'no', label: 'Can’t' },
];

type Props = {
  event: EventDetail;
  bubble: Bubble;
  userId: string;
  now: number;
  busy: boolean;
  onClose(): void;
  /** For whoever runs it. */
  onMenu?: () => void;
  /** For everyone else. */
  onReport?: () => void;
  onAnswer(response: RsvpResponse): void;
  onOpenDoor(): void;
  onArrive(here: boolean): void;
  onThank(): void;
};

/** The night itself: what it is, whose it is, and the one thing to do about it right now. */
export function EventCover({ event, bubble, userId, now, busy, onClose, onMenu, onReport, onAnswer, onOpenDoor, onArrive, onThank }: Props) {
  const cancelled = event.status === 'cancelled';
  const where = [describeWhere(event), bubble.name].filter(Boolean).join(' · ');
  const hosts = listNames(hostsOf(event).map((h) => h.displayName));
  const inside = !!event.house?.inside.some((p) => p.userId === userId);
  const thanked = !!event.house?.thanks.some((t) => t.userId === userId);
  return (
    <View style={styles.cover}>
      {event.cover ? <PlanCover cover={event.cover} /> : <Cover bubble={bubble} />}
      <LinearGradient colors={['rgba(14,11,17,0.3)', 'rgba(14,11,17,0.36)', 'rgba(14,11,17,0.86)']} style={StyleSheet.absoluteFill} />
      <Grain />
      <View style={styles.bar}>
        <CoverIcon icon="xmark" label="Close" onPress={onClose} />
        {onMenu ? <CoverIcon icon="ellipsis" label="Manage" onPress={onMenu} /> : null}
        {onReport ? <CoverIcon icon="ellipsis" label="Options" onPress={onReport} /> : null}
      </View>
      <View style={styles.words}>
        <Text style={styles.eyebrow}>{eyebrow(event)}</Text>
        <Text accessibilityRole="header" style={[styles.title, nameFont(bubble.look.nameStyle, 38), cancelled && styles.struck]}>
          {event.title}
        </Text>
        <Text style={styles.line}>
          {whenSoon(inViewerZone(event), new Date(now))}
          {event.durationMinutes && event.phase === 'planned' ? `, ${lengthLabel(event.durationMinutes).toLowerCase()}` : ''}
        </Text>
        {where ? <Text style={styles.line}>{where}</Text> : null}
      </View>
      {canOpenDoor(event, now) ? <Big label="Open the door" busy={busy} onPress={onOpenDoor} /> : null}
      {!event.hosting && event.phase === 'planned' ? (
        <View accessibilityLabel="Are you coming?" accessibilityRole="radiogroup" style={styles.answers}>
          {ANSWERS.map((answer) => {
            const on = event.myResponse === answer.key;
            return (
              <Pressable
                key={answer.key}
                accessibilityRole="radio"
                accessibilityLabel={answer.label}
                accessibilityState={{ checked: on, disabled: busy }}
                disabled={busy}
                onPress={() => onAnswer(answer.key)}
                style={({ pressed }) => [styles.answer, on && styles.on, pressed && styles.dim]}>
                <Text style={[styles.answerText, on && styles.onText]}>{answer.label}</Text>
              </Pressable>
            );
          })}
        </View>
      ) : null}
      {!event.hosting && event.phase === 'open' ? (
        inside ? (
          <View style={styles.inside}>
            <Text style={styles.insideText}>You’re in. {hosts} {event.house!.cohosts.length > 0 ? 'know' : 'knows'}.</Text>
            <Pressable accessibilityRole="button" accessibilityLabel="I’m not here yet" disabled={busy} hitSlop={10} onPress={() => onArrive(false)}>
              <Text style={styles.undo}>Undo</Text>
            </Pressable>
          </View>
        ) : (
          <>
            <Big label="I’m here" busy={busy} onPress={() => onArrive(true)} />
            <Text style={styles.hint}>{event.locationKind === 'online' ? `${hosts} will see you’ve joined.` : `${hosts} will know to get the door.`}</Text>
          </>
        )
      ) : null}
      {canThank(event, userId) ? <Big label={thanked ? 'Change your thank-you' : 'Thank the host'} quiet={thanked} busy={busy} onPress={onThank} /> : null}
    </View>
  );
}

function Big({ label, quiet, busy, onPress }: { label: string; quiet?: boolean; busy: boolean; onPress(): void }) {
  return (
    <Pressable accessibilityRole="button" accessibilityState={{ disabled: busy }} disabled={busy} onPress={onPress} style={({ pressed }) => [styles.big, quiet && styles.bigQuiet, (pressed || busy) && styles.dim]}>
      <Text style={[styles.bigText, quiet && styles.answerText]}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  cover: { backgroundColor: colors.night, minHeight: 400, overflow: 'hidden', paddingBottom: 22 },
  bar: { flexDirection: 'row', justifyContent: 'space-between', padding: 14 },
  words: { flexGrow: 1, gap: 4, justifyContent: 'flex-end', paddingHorizontal: 20, paddingTop: 40 },
  eyebrow: { color: '#ffffff', fontSize: 15, fontWeight: '700' },
  title: { color: '#ffffff', lineHeight: 50, marginBottom: 2 },
  struck: { textDecorationLine: 'line-through' },
  line: { color: 'rgba(255,255,255,0.9)', fontSize: 16, lineHeight: 22 },
  answers: { flexDirection: 'row', gap: 8, marginHorizontal: 20, marginTop: 20 },
  answer: { alignItems: 'center', backgroundColor: 'rgba(255,255,255,0.2)', borderRadius: 25, flex: 1, justifyContent: 'center', minHeight: 50 },
  on: { backgroundColor: '#ffffff' },
  answerText: { color: '#ffffff', fontSize: 16, fontWeight: '600' },
  onText: { color: '#141017', fontWeight: '700' },
  big: { alignItems: 'center', backgroundColor: '#ffffff', borderRadius: 29, justifyContent: 'center', marginHorizontal: 20, marginTop: 20, minHeight: 58 },
  bigQuiet: { backgroundColor: 'rgba(255,255,255,0.2)' },
  bigText: { color: '#141017', fontSize: 19, fontWeight: '700' },
  hint: { color: 'rgba(255,255,255,0.86)', fontSize: 14, marginTop: 10, textAlign: 'center' },
  inside: { alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between', marginHorizontal: 20, marginTop: 20, minHeight: 40 },
  insideText: { color: '#ffffff', flex: 1, fontSize: 18, fontWeight: '700' },
  undo: { color: 'rgba(255,255,255,0.86)', fontSize: 15, fontWeight: '600' },
  dim: { opacity: 0.6 },
});
