import type { ChatMessage, EventSummary, RsvpResponse } from '@bubble/shared';
import { useRouter } from 'expo-router';
import { ActionSheetIOS, Pressable, StyleSheet, Text, View } from 'react-native';

import { hasStarted } from '@/albums/rules';
import { describeWhere } from '@/events/rules';
import { PlanCover } from '@/events/PlanCover';
import { inViewerZone } from '@/home/rules';
import { nightStatus } from '@/hosting/rules';
import { api } from '@/lib/supabase';
import type { Theme } from '@/looks/looks';
import { choicesFor, rsvpStatus, whenSoon } from '@/plans/rules';
import { colors } from '@/theme';
import { Icon } from '@/ui/Icon';
import { useAction } from '@/ui/useAction';
import { ThreadChip } from './ThreadChip';

type Props = {
  message: ChatMessage & { plan: EventSummary };
  /** Who planned it, for screen readers. */
  name: string;
  theme: Theme;
  onHold(): void;
  /** Your answer changed: the message as it is now. */
  onChange(message: ChatMessage): void;
  onStale(): void;
  /** Opens the thread; left out inside one. */
  onThread?(): void;
  /** How many replies the thread has. */
  replies?: number;
};

/** A plan in the chat: what, when and where, and one tap to say you're in. Tapping it opens the plan. */
export function PlanCard({ message, name, theme, onHold, onChange, onStale, onThread, replies = 0 }: Props) {
  const router = useRouter();
  const action = useAction();
  const { plan } = message;
  const shown = inViewerZone(plan);
  const off = plan.status === 'cancelled';
  const voting = plan.status === 'proposed';
  const when = off ? 'Called off' : voting ? 'Vote on a date' : whenSoon(shown);
  const where = describeWhere(shown);
  const night = nightStatus(plan);
  // Once it has started, the card is the way into its album.
  const started = hasStarted(plan);
  const album = (more: { add?: string }) => router.push({ pathname: '/album/[eventId]', params: { eventId: plan.id, ...more } });
  const status = rsvpStatus(plan.myResponse);
  const open = () => router.push({ pathname: '/event/[eventId]', params: { eventId: plan.id } });

  const respond = (response: RsvpResponse) =>
    void action.run(async () => {
      const saved = await api.setRsvp(plan.id, response);
      onChange({ ...message, plan: { ...plan, myResponse: saved.myResponse, counts: saved.counts } });
    }, onStale);

  function more() {
    const choices = choicesFor(plan.myResponse);
    ActionSheetIOS.showActionSheetWithOptions({ title: plan.title, options: [...choices.map((c) => c.label), 'Cancel'], cancelButtonIndex: choices.length }, (index) => {
      const choice = choices[index];
      if (choice) respond(choice.response);
    });
  }

  const button = (label: string, spoken: string, main: boolean, onPress: () => void) => (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={spoken}
      disabled={action.busy}
      onPress={onPress}
      style={({ pressed }) => [styles.button, main && { backgroundColor: theme.mine }, (pressed || action.busy) && styles.pressed]}>
      <Text style={[styles.buttonText, main && { color: theme.onMine }]}>{label}</Text>
    </Pressable>
  );

  return (
    <View style={styles.card}>
      <Pressable
        accessibilityRole="button"
        accessibilityActions={[{ name: 'menu', label: 'React, answer or more' }]}
        accessibilityHint="Opens the plan. Press and hold for more"
        accessibilityLabel={[`${name} planned ${plan.title}`, when, where].filter(Boolean).join(', ')}
        delayLongPress={280}
        onAccessibilityAction={onHold}
        onLongPress={onHold}
        onPress={open}
        style={({ pressed }) => pressed && styles.pressed}>
        {plan.cover ? (
          <View style={styles.cover}>
            <PlanCover cover={plan.cover} />
          </View>
        ) : null}
        <View style={styles.words}>
          <View style={styles.kind}>
            <Icon name="calendar" size={14} color={colors.quiet} />
            <Text style={styles.small}>Plan</Text>
          </View>
          <Text style={[styles.title, off && styles.off]}>{plan.title}</Text>
          <Text style={styles.when}>{when}</Text>
          {where ? <Text style={styles.where}>{where}</Text> : null}
        </View>
      </Pressable>
      {off ? null : (
        <View style={styles.foot}>
          {voting ? (
            button('Vote', `Vote on a date for ${plan.title}`, true, open)
          ) : started ? (
            <>
              {button('Add photos', `Add photos to the ${plan.title} album`, true, () => album({ add: '1' }))}
              {button('Album', `Open the ${plan.title} album`, false, () => album({}))}
            </>
          ) : night ? (
            button(night, `${night}. Open ${plan.title}`, false, open)
          ) : plan.myResponse ? (
            button(status.text, `${status.text}. Change your answer to ${plan.title}`, false, more)
          ) : (
            <>
              {button('I’m in', `I’m in for ${plan.title}`, true, () => respond('yes'))}
              {button('Not sure', `Not sure about ${plan.title}`, false, more)}
            </>
          )}
          {plan.counts.yes > 0 && !started ? <Text style={styles.count}>{plan.counts.yes} going</Text> : null}
        </View>
      )}
      {onThread ? (
        <View style={styles.chip}>
          <ThreadChip count={replies} onPress={onThread} />
        </View>
      ) : null}
      {action.problem ? (
        <Text accessibilityRole="alert" style={styles.error}>
          {action.problem}
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  card: { alignSelf: 'stretch', backgroundColor: colors.card, borderColor: colors.edge, borderRadius: 20, borderWidth: StyleSheet.hairlineWidth, overflow: 'hidden', padding: 8 },
  cover: { borderRadius: 13, height: 130, marginBottom: 4, overflow: 'hidden' },
  words: { gap: 3, paddingHorizontal: 8, paddingVertical: 6 },
  pressed: { opacity: 0.7 },
  kind: { alignItems: 'center', flexDirection: 'row', gap: 6 },
  small: { color: colors.quiet, fontSize: 13, fontWeight: '500' },
  title: { color: colors.ink, fontSize: 20, fontWeight: '700', letterSpacing: -0.3, lineHeight: 25 },
  off: { textDecorationLine: 'line-through' },
  when: { color: colors.ink, fontSize: 16, lineHeight: 21 },
  where: { color: colors.quiet, fontSize: 15, lineHeight: 20 },
  foot: { alignItems: 'center', flexDirection: 'row', gap: 8, paddingBottom: 6, paddingHorizontal: 8, paddingTop: 6 },
  button: { backgroundColor: colors.wash, borderRadius: 19, justifyContent: 'center', minHeight: 38, paddingHorizontal: 16 },
  buttonText: { color: colors.ink, fontSize: 15, fontWeight: '600' },
  count: { color: colors.quiet, fontSize: 14, fontWeight: '500', marginLeft: 'auto' },
  chip: { paddingHorizontal: 4 },
  error: { color: colors.danger, fontSize: 14, paddingBottom: 6, paddingHorizontal: 8 },
});
