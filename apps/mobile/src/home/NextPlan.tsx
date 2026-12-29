import type { Bubble, EventSummary, RsvpResponse } from '@bubble/shared';
import { createContext, useContext, type ReactNode } from 'react';
import { ActionSheetIOS, Pressable, StyleSheet, Text, View } from 'react-native';

import { describeWhere } from '@/events/rules';
import { nightStatus } from '@/hosting/rules';
import { inViewerZone } from '@/home/rules';
import { Pops } from '@/looks/cardLook';
import { Paper } from '@/looks/Paper';
import { nameFont, type Dressed } from '@/looks/looks';
import { choicesFor, rsvpStatus, whenSoon } from '@/plans/rules';
import { colors } from '@/theme';

/** True on a card, which turns pale in the light. Elsewhere these buttons sit on a night page. */
const OnPaper = createContext(false);

/** The one large thing on Home: words on a candy card. */
export function CoverCard({ bubble, pale, title, lines, children, onPress, label, welcome }: { /** The card that starts a bubble: bigger words, and soap bubbles to pop beside them. */ welcome?: boolean; bubble: Dressed; /** The card's color in light mode, if not the bubble's own. */ pale?: string; title: string; lines: string[]; children?: ReactNode; onPress?(): void; label?: string }) {
  return (
    <View style={styles.card}>
      <Paper bubble={bubble} kind="home" pale={pale} />
      <Pressable accessibilityRole={onPress ? 'button' : undefined} accessibilityLabel={label} disabled={!onPress} onPress={onPress} style={[styles.words, welcome && styles.welcome]}>
        <Text numberOfLines={welcome ? 3 : 2} style={[styles.title, nameFont(bubble.look.nameStyle, welcome ? 36 : 32), welcome && styles.shout]}>
          {title}
        </Text>
        {lines.map((line) => (
          <Text key={line} numberOfLines={2} style={styles.line}>
            {line}
          </Text>
        ))}
      </Pressable>
      {children ? <OnPaper.Provider value>
          <View style={styles.foot}>{children}</View>
        </OnPaper.Provider> : null}
      <Pops seed={bubble.id} spot={welcome ? 'welcome' : 'home'} />
    </View>
  );
}

export function CoverButton({ label, name, quiet, disabled, onPress }: { label: string; name?: string; quiet?: boolean; disabled?: boolean; onPress(): void }) {
  const paper = useContext(OnPaper);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={name ?? label}
      accessibilityState={{ disabled: !!disabled }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [styles.button, paper && styles.onPaper, quiet && (paper ? styles.veil : styles.quiet), (pressed || disabled) && styles.dim]}>
      <Text style={[styles.buttonText, paper && styles.onPaperText, quiet && (paper ? styles.veilText : styles.quietText)]}>{label}</Text>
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
  card: { borderRadius: 26, justifyContent: 'flex-end', marginHorizontal: 16, overflow: 'hidden' },
  words: { flexGrow: 1, gap: 3, justifyContent: 'flex-end', paddingHorizontal: 18, paddingTop: 20 },
  welcome: { paddingRight: 118, paddingTop: 26 },
  shout: { fontWeight: '800', letterSpacing: -1.2, lineHeight: 39 },
  title: { color: colors.ink, marginBottom: 2 },
  line: { color: colors.onPaper, fontSize: 15 },
  foot: { alignItems: 'center', flexDirection: 'row', gap: 8, padding: 18, paddingTop: 14 },
  button: { backgroundColor: '#ffffff', borderRadius: 20, justifyContent: 'center', minHeight: 40, paddingHorizontal: 18 },
  quiet: { backgroundColor: 'rgba(255,255,255,0.2)' },
  buttonText: { color: '#141017', fontSize: 15, fontWeight: '700' },
  quietText: { color: '#ffffff', fontWeight: '600' },
  onPaper: { backgroundColor: colors.brand },
  onPaperText: { color: colors.onBrand },
  veil: { backgroundColor: colors.veil },
  veilText: { color: colors.ink, fontWeight: '600' },
  dim: { opacity: 0.6 },
  count: { color: colors.onPaper, fontSize: 14, fontWeight: '600', marginLeft: 'auto' },
});
