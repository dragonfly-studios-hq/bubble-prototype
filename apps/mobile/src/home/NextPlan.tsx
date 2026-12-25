import type { Bubble, EventSummary, RsvpResponse } from '@bubble/shared';
import { LinearGradient } from 'expo-linear-gradient';
import type { ReactNode } from 'react';
import { ActionSheetIOS, Pressable, StyleSheet, Text, View } from 'react-native';

import { describeWhere } from '@/events/rules';
import { nightStatus } from '@/hosting/rules';
import { inViewerZone } from '@/home/rules';
import { Cover, Grain } from '@/looks/Cover';
import { nameFont, type Dressed } from '@/looks/looks';
import { choicesFor, rsvpStatus, whenSoon } from '@/plans/rules';
import { colors } from '@/theme';

/** The one large thing on Home: words over a bubble's cover. */
export function CoverCard({ bubble, title, lines, children, onPress, label }: { bubble: Dressed; title: string; lines: string[]; children?: ReactNode; onPress?(): void; label?: string }) {
  return (
    <View style={styles.card}>
      <Cover bubble={bubble} />
      <LinearGradient colors={['rgba(14,11,17,0.12)', 'rgba(14,11,17,0.82)']} style={StyleSheet.absoluteFill} />
      <Grain />
      <Pressable accessibilityRole={onPress ? 'button' : undefined} accessibilityLabel={label} disabled={!onPress} onPress={onPress} style={styles.words}>
        <Text numberOfLines={2} style={[styles.title, nameFont(bubble.look.nameStyle, 28)]}>
          {title}
        </Text>
        {lines.map((line) => (
          <Text key={line} numberOfLines={2} style={styles.line}>
            {line}
          </Text>
        ))}
      </Pressable>
      {children ? <View style={styles.foot}>{children}</View> : null}
    </View>
  );
}

export function CoverButton({ label, name, quiet, disabled, onPress }: { label: string; name?: string; quiet?: boolean; disabled?: boolean; onPress(): void }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={name ?? label}
      accessibilityState={{ disabled: !!disabled }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [styles.button, quiet && styles.quiet, (pressed || disabled) && styles.dim]}>
      <Text style={[styles.buttonText, quiet && styles.quietText]}>{label}</Text>
    </Pressable>
  );
}

type Props = { event: EventSummary; bubble: Bubble; busy: boolean; onOpen(): void; onRespond(response: RsvpResponse): void };

/** The next plan across your bubbles, and one tap to say you're in. */
export function NextPlan({ event, bubble, busy, onOpen, onRespond }: Props) {
  const shown = inViewerZone(event);
  const when = whenSoon(shown);
  const where = [bubble.name, describeWhere(shown)].filter(Boolean).join(' · ');
  const answered = event.myResponse !== null;
  const status = rsvpStatus(event.myResponse);
  const night = nightStatus(event);

  function more() {
    const choices = choicesFor(event.myResponse);
    ActionSheetIOS.showActionSheetWithOptions({ title: event.title, options: [...choices.map((c) => c.label), 'Cancel'], cancelButtonIndex: choices.length }, (index) => {
      const choice = choices[index];
      if (choice) onRespond(choice.response);
    });
  }

  return (
    <CoverCard bubble={bubble} title={event.title} lines={[when, where]} label={[event.title, when, where].join(', ')} onPress={onOpen}>
      {night ? (
        <CoverButton label={night} name={`${night}. Open ${event.title}`} quiet={event.phase !== 'open'} onPress={onOpen} />
      ) : answered ? (
        <CoverButton label={status.text} name={`${status.text}. Change your answer to ${event.title}`} quiet disabled={busy} onPress={more} />
      ) : (
        <>
          <CoverButton label="I’m in" name={`I’m in for ${event.title}`} disabled={busy} onPress={() => onRespond('yes')} />
          <CoverButton label="Not sure" name={`Not sure about ${event.title}`} quiet disabled={busy} onPress={more} />
        </>
      )}
      {event.counts.yes > 0 ? <Text style={styles.count}>{event.counts.yes} going</Text> : null}
    </CoverCard>
  );
}

const styles = StyleSheet.create({
  card: { backgroundColor: colors.night, borderRadius: 26, justifyContent: 'flex-end', marginHorizontal: 16, minHeight: 236, overflow: 'hidden' },
  words: { flexGrow: 1, gap: 3, justifyContent: 'flex-end', paddingHorizontal: 18, paddingTop: 72 },
  title: { color: colors.onNight, marginBottom: 2 },
  line: { color: 'rgba(255,255,255,0.88)', fontSize: 15 },
  foot: { alignItems: 'center', flexDirection: 'row', gap: 8, padding: 18, paddingTop: 14 },
  button: { backgroundColor: '#ffffff', borderRadius: 20, justifyContent: 'center', minHeight: 40, paddingHorizontal: 18 },
  quiet: { backgroundColor: 'rgba(255,255,255,0.2)' },
  buttonText: { color: '#141017', fontSize: 15, fontWeight: '700' },
  quietText: { color: '#ffffff', fontWeight: '600' },
  dim: { opacity: 0.6 },
  count: { color: 'rgba(255,255,255,0.88)', fontSize: 14, fontWeight: '600', marginLeft: 'auto' },
});
