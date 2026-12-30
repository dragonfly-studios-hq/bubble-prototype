import { schemas, toBubbleError, type BubbleVibe, type Contact } from '@bubble/shared';
import { randomUUID } from 'expo-crypto';
import { useRouter } from 'expo-router';
import { useState } from 'react';
import { Keyboard, KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Switch, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { useAccount } from '@/account/AccountProvider';
import { ConnectionPicker } from '@/bubbles/ConnectionPicker';
import { IssuedCard } from '@/bubbles/InvitePanels';
import { useNameSuggestions } from '@/bubbles/useNameSuggestions';
import { api } from '@/lib/supabase';
import { colors } from '@/theme';
import { Button } from '@/ui/Button';
import { Icon } from '@/ui/Icon';
import { InfoButton } from '@/ui/InfoButton';
import { useAction } from '@/ui/useAction';
import { useLines } from '@/ui/useLines';

const DESCRIPTION_MAX = 280;
const VIBES: { key: BubbleVibe; label: string; line: string }[] = [
  { key: 'chill', label: 'Chill', line: 'Easygoing' },
  { key: 'society', label: 'Society', line: 'A bit more formal' },
];

type Failed = { person: Contact; message: string };
type Outcome = { bubbleId: string; invited: number; failed: Failed[]; token: string | null; linkProblem: string | null };

// Someone who already has the invitation, or is already in, needs no second attempt.
const alreadyDone = (code: string) => code === 'already_invited' || code === 'already_member';

/** Invites each person and, when asked, makes one link. Each part reports on its own, so a failure never undoes the rest. */
async function invite(bubbleId: string, people: Contact[], wantLink: boolean): Promise<Omit<Outcome, 'bubbleId'>> {
  const failed: Failed[] = [];
  let invited = 0;
  for (const person of people) {
    try {
      await api.inviteConnection(bubbleId, person.userId);
      invited += 1;
    } catch (error) {
      const failure = toBubbleError(error);
      if (alreadyDone(failure.code)) invited += 1;
      else failed.push({ person, message: failure.message });
    }
  }
  let token: string | null = null;
  let linkProblem: string | null = null;
  if (wantLink) {
    try {
      token = (await api.createInviteLink(bubbleId)).token;
    } catch (error) {
      linkProblem = toBubbleError(error).message;
    }
  }
  return { invited, failed, token, linkProblem };
}

export default function CreateBubble() {
  const lines = useLines();
  const router = useRouter();
  const { refresh } = useAccount();
  const action = useAction();
  const retry = useAction();
  const [description, setDescription] = useState('');
  const [name, setName] = useState('');
  const [writing, setWriting] = useState(false);
  const [chosen, setChosen] = useState<ReadonlyMap<string, Contact>>(new Map());
  const [wantLink, setWantLink] = useState(false);
  const [vibe, setVibe] = useState<BubbleVibe>('chill');
  const [fieldProblem, setFieldProblem] = useState<string | null>(null);
  const [outcome, setOutcome] = useState<Outcome | null>(null);
  // One id per form, so a retry after a dropped connection returns the same bubble instead of a second one.
  const [requestId] = useState(() => randomUUID());
  const { ideas, shuffle } = useNameSuggestions(description);

  const chosenName = ideas.length === 0 ? '' : name;
  // The name you picked stays on offer while you go on typing and the other ideas change.
  const offered = writing || chosenName === '' || ideas.includes(chosenName) ? ideas : [chosenName, ...ideas.slice(0, -1)];

  function toggle(person: Contact) {
    setChosen((current) => {
      const next = new Map(current);
      if (!next.delete(person.userId)) next.set(person.userId, person);
      return next;
    });
  }

  async function submit() {
    const parsed = schemas.createBubbleInput.safeParse({ name: chosenName, description, vibe, requestId });
    if (!parsed.success) {
      setFieldProblem(parsed.error.issues[0]?.message ?? 'Check the details and try again.');
      return;
    }
    setFieldProblem(null);
    await action.run(async () => {
      const { bubbleId } = await api.createBubble(parsed.data);
      const sent = await invite(bubbleId, [...chosen.values()], wantLink);
      await refresh();
      if (sent.failed.length === 0 && !sent.token && !sent.linkProblem) {
        router.replace({ pathname: '/feed/[id]', params: { id: bubbleId } });
      } else {
        setOutcome({ bubbleId, ...sent });
      }
    });
  }

  const open = (bubbleId: string) => router.replace({ pathname: '/feed/[id]', params: { id: bubbleId } });

  if (outcome) {
    const { bubbleId, failed, token, linkProblem } = outcome;
    const again = () =>
      void retry.run(async () => {
        const sent = await invite(bubbleId, failed.map((f) => f.person), linkProblem !== null);
        setOutcome({ bubbleId, invited: outcome.invited + sent.invited, failed: sent.failed, token: sent.token, linkProblem: sent.linkProblem });
        await refresh();
      });
    return (
      <SafeAreaView edges={['bottom']} style={styles.screen}>
        <ScrollView contentContainerStyle={styles.body} contentInsetAdjustmentBehavior="automatic">
          <Text accessibilityRole="header" style={styles.doneTitle}>
            Your bubble is ready
          </Text>
          {outcome.invited > 0 ? (
            <Text style={styles.copy}>
              Invited {outcome.invited} {outcome.invited === 1 ? 'person' : 'people'}. They’ll see it under Invitations.
            </Text>
          ) : null}
          {failed.map((f) => (
            <Text key={f.person.userId} accessibilityRole="alert" style={styles.error}>
              Couldn’t invite {f.person.displayName}: {f.message}
            </Text>
          ))}
          {linkProblem ? (
            <Text accessibilityRole="alert" style={styles.error}>
              Couldn’t make the invite link: {linkProblem}
            </Text>
          ) : null}
          {retry.problem ? (
            <Text accessibilityRole="alert" style={styles.error}>
              {retry.problem}
            </Text>
          ) : null}
          {failed.length > 0 || linkProblem ? <Button label="Try again" variant="quiet" busy={retry.busy} onPress={again} /> : null}
          {token ? (
            <IssuedCard bubbleName={chosenName.trim()} issued={{ email: null, token }} onDone={() => open(bubbleId)} />
          ) : (
            <Button label="Open bubble" onPress={() => open(bubbleId)} />
          )}
        </ScrollView>
      </SafeAreaView>
    );
  }

  const problem = fieldProblem ?? action.problem;
  return (
    <SafeAreaView edges={['bottom']} style={styles.screen}>
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={styles.flex}>
        <ScrollView contentContainerStyle={styles.body} contentInsetAdjustmentBehavior="automatic" keyboardDismissMode="on-drag" keyboardShouldPersistTaps="handled">
          <View style={styles.hero}>
            <Text accessibilityRole="header" style={styles.line}>
              What’s your bubble about?
            </Text>
            <TextInput
              accessibilityLabel="Description"
              maxLength={DESCRIPTION_MAX}
              multiline
              onChangeText={setDescription}
              placeholder="Write something…"
              placeholderTextColor={colors.quiet}
              style={styles.description}
              value={description}
            />
            <Text style={styles.counter}>
              {description.length}/{DESCRIPTION_MAX}
            </Text>
            {ideas.length > 0 ? (
              <View style={styles.names}>
                <View style={styles.namesHead}>
                  <Text style={styles.hello}>Pick a name</Text>
                  <Pressable accessibilityRole="button" accessibilityLabel="Show other names" hitSlop={8} onPress={shuffle}>
                    <Text style={styles.shuffle}>Shuffle</Text>
                  </Pressable>
                </View>
                <View style={styles.ideas}>
                  {offered.map((idea) => {
                    const on = !writing && chosenName === idea;
                    return (
                      <Pressable
                        key={idea}
                        accessibilityRole="button"
                        accessibilityLabel={`Name it ${idea}`}
                        accessibilityState={{ selected: on }}
                        onPress={() => {
                          setName(idea);
                          setWriting(false);
                          Keyboard.dismiss();
                        }}
                        style={({ pressed }) => [styles.chip, on && styles.chipOn, pressed && styles.dim]}>
                        <Text style={[styles.chipText, on && styles.chipTextOn]}>{idea}</Text>
                      </Pressable>
                    );
                  })}
                </View>
                <View style={[styles.idea, writing && lines.chosen]}>
                  <TextInput
                    accessibilityLabel="Write my own name"
                    maxLength={60}
                    onBlur={() => {
                      if (name.trim() === '') setWriting(false);
                    }}
                    onChangeText={(text) => {
                      setWriting(true);
                      setName(text);
                    }}
                    onFocus={() => {
                      if (!writing) setName('');
                      setWriting(true);
                    }}
                    placeholder="Write my own"
                    placeholderTextColor={colors.quiet}
                    style={styles.ownInput}
                    value={writing ? name : ''}
                  />
                  <Icon name="pencil" size={18} color={colors.brand} />
                </View>
              </View>
            ) : null}
          </View>

          <ConnectionPicker locked={action.busy} onToggle={toggle} selected={chosen} />

          <View style={styles.vibes}>
            <View style={styles.namesHead}>
              <Text style={styles.linkTitle}>Vibe</Text>
              <InfoButton title="Vibe" message="Chill is for friends hanging out. Society is for clubs and circles that like a bit more order. It sets the tone of the bubble." />
            </View>
            <View style={styles.vibeRow}>
              {VIBES.map((option) => {
                const on = vibe === option.key;
                return (
                  <Pressable
                    key={option.key}
                    accessibilityRole="button"
                    accessibilityLabel={option.label}
                    accessibilityState={{ selected: on }}
                    onPress={() => setVibe(option.key)}
                    style={({ pressed }) => [styles.vibe, on && styles.vibeOn, pressed && styles.dim]}>
                    <Text style={[styles.vibeName, on && styles.chipTextOn]}>{option.label}</Text>
                    <Text style={[styles.vibeLine, on && styles.chipTextOn]}>{option.line}</Text>
                  </Pressable>
                );
              })}
            </View>
          </View>

          <View style={styles.linkRow}>
            <Text style={styles.linkTitle}>Invite link</Text>
            <Switch accessibilityLabel="Invite link" onValueChange={setWantLink} trackColor={{ true: colors.brand }} value={wantLink} />
          </View>

          {problem ? (
            <Text accessibilityRole="alert" style={styles.error}>
              {problem}
            </Text>
          ) : null}
        </ScrollView>
      </KeyboardAvoidingView>
      {/* Outside the keyboard's view, so the names have the room while you type. */}
      <View style={styles.footer}>
        <Text style={styles.note}>You’ll be its first host. Invitations go out when you create it.</Text>
        <Button label="Create bubble" busy={action.busy} onPress={submit} />
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.canvas },
  flex: { flex: 1 },
  body: { gap: 22, padding: 16, paddingBottom: 24 },
  hero: { backgroundColor: colors.card, borderColor: colors.edge, borderRadius: 28, borderWidth: StyleSheet.hairlineWidth, gap: 12, overflow: 'hidden', padding: 22 },
  line: { color: colors.ink, fontSize: 26, fontWeight: '800', lineHeight: 32 },
  hello: { color: colors.quiet, fontSize: 15, fontWeight: '600' },
  description: {
    backgroundColor: colors.wash,
    borderRadius: 16,
    color: colors.ink,
    fontSize: 17,
    minHeight: 96,
    paddingHorizontal: 14,
    paddingTop: 12,
    paddingBottom: 12,
    textAlignVertical: 'top',
  },
  counter: { color: colors.quiet, fontSize: 13, marginTop: -6, textAlign: 'right' },
  names: { gap: 8, marginTop: 4 },
  namesHead: { alignItems: 'baseline', flexDirection: 'row', justifyContent: 'space-between' },
  shuffle: { color: colors.ink, fontSize: 15, fontWeight: '700' },
  idea: {
    alignItems: 'center',
    backgroundColor: colors.card,
    borderColor: colors.edge,
    borderRadius: 16,
    borderWidth: 2,
    flexDirection: 'row',
    justifyContent: 'space-between',
    minHeight: 52,
    paddingHorizontal: 16,
  },
  ideas: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: { backgroundColor: colors.wash, borderRadius: 22, justifyContent: 'center', minHeight: 44, paddingHorizontal: 16 },
  chipOn: { backgroundColor: colors.ink },
  chipText: { color: colors.ink, fontSize: 16, fontWeight: '700' },
  chipTextOn: { color: colors.canvas },
  dim: { opacity: 0.7 },
  ownInput: { color: colors.ink, flex: 1, fontSize: 18, fontWeight: '700', minHeight: 48 },
  linkRow: { alignItems: 'center', backgroundColor: colors.card, borderColor: colors.edge, borderRadius: 18, borderWidth: 1, flexDirection: 'row', gap: 14, paddingHorizontal: 16, paddingVertical: 12 },
  linkTitle: { color: colors.ink, flex: 1, fontSize: 17, fontWeight: '700' },
  vibes: { backgroundColor: colors.card, borderColor: colors.edge, borderRadius: 18, borderWidth: 1, gap: 12, padding: 16 },
  vibeRow: { flexDirection: 'row', gap: 10 },
  vibe: { backgroundColor: colors.wash, borderRadius: 16, flex: 1, gap: 2, minHeight: 64, padding: 14 },
  vibeOn: { backgroundColor: colors.ink },
  vibeName: { color: colors.ink, fontSize: 17, fontWeight: '800' },
  vibeLine: { color: colors.quiet, fontSize: 13 },
  footer: { backgroundColor: colors.canvas, borderTopColor: colors.edge, borderTopWidth: 1, gap: 8, padding: 16 },
  note: { color: colors.quiet, fontSize: 13, textAlign: 'center' },
  copy: { color: colors.quiet, fontSize: 17, lineHeight: 24 },
  doneTitle: { color: colors.ink, fontSize: 28, fontWeight: '800' },
  error: { color: colors.danger, fontSize: 15 },
});
