import { schemas, toBubbleError, type Contact } from '@bubble/shared';
import { randomUUID } from 'expo-crypto';
import { LinearGradient } from 'expo-linear-gradient';
import { useRouter } from 'expo-router';
import { useState } from 'react';
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Switch, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { useAccount } from '@/account/AccountProvider';
import { ConnectionPicker } from '@/bubbles/ConnectionPicker';
import { IssuedCard } from '@/bubbles/InvitePanels';
import { useNameSuggestions } from '@/bubbles/useNameSuggestions';
import { api } from '@/lib/supabase';
import { colors } from '@/theme';
import { Button } from '@/ui/Button';
import { Icon } from '@/ui/Icon';
import { useAction } from '@/ui/useAction';

const DESCRIPTION_MAX = 280;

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
  const router = useRouter();
  const { refresh } = useAccount();
  const action = useAction();
  const retry = useAction();
  const [description, setDescription] = useState('');
  const [name, setName] = useState('');
  const [writing, setWriting] = useState(false);
  const [chosen, setChosen] = useState<ReadonlyMap<string, Contact>>(new Map());
  const [wantLink, setWantLink] = useState(false);
  const [fieldProblem, setFieldProblem] = useState<string | null>(null);
  const [outcome, setOutcome] = useState<Outcome | null>(null);
  // One id per form, so a retry after a dropped connection returns the same bubble instead of a second one.
  const [requestId] = useState(() => randomUUID());
  const { ideas, shuffle } = useNameSuggestions(description);

  // Only a name that is on offer, or one you typed yourself, counts; ideas that have gone from the screen don't.
  const chosenName = ideas.length === 0 ? '' : writing ? name : ideas.includes(name) ? name : '';

  function toggle(person: Contact) {
    setChosen((current) => {
      const next = new Map(current);
      if (!next.delete(person.userId)) next.set(person.userId, person);
      return next;
    });
  }

  async function submit() {
    const parsed = schemas.createBubbleInput.safeParse({ name: chosenName, description, requestId });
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
        router.replace({ pathname: '/bubble/[id]', params: { id: bubbleId } });
      } else {
        setOutcome({ bubbleId, ...sent });
      }
    });
  }

  const open = (bubbleId: string) => router.replace({ pathname: '/bubble/[id]', params: { id: bubbleId } });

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
        <ScrollView contentContainerStyle={styles.body} contentInsetAdjustmentBehavior="automatic" keyboardShouldPersistTaps="handled">
          <LinearGradient colors={[colors.hero, colors.heroDeep]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.hero}>
            <Text accessibilityRole="header" style={styles.line}>
              What’s your bubble about?
            </Text>
            <TextInput
              accessibilityLabel="Description"
              maxLength={DESCRIPTION_MAX}
              multiline
              onChangeText={setDescription}
              placeholder="Hiking friends who love a Saturday trail and a good snack"
              placeholderTextColor="rgba(255,255,255,0.6)"
              style={styles.description}
              value={description}
            />
            <Text style={styles.counter}>
              {description.length}/{DESCRIPTION_MAX}
            </Text>
            {ideas.length > 0 && writing ? (
              <View style={styles.names}>
                <View style={styles.namesHead}>
                  <Text style={styles.hello}>Name it</Text>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel="Back to name ideas"
                    hitSlop={8}
                    onPress={() => {
                      setWriting(false);
                      setName('');
                    }}>
                    <Text style={styles.shuffle}>See ideas</Text>
                  </Pressable>
                </View>
                <TextInput
                  accessibilityLabel="Bubble name"
                  autoFocus
                  maxLength={60}
                  onChangeText={setName}
                  placeholder="Type your bubble’s name"
                  placeholderTextColor={colors.quiet}
                  style={styles.nameInput}
                  value={name}
                />
              </View>
            ) : ideas.length > 0 ? (
              <View style={styles.names}>
                <View style={styles.namesHead}>
                  <Text style={styles.hello}>Pick a name</Text>
                  <Pressable accessibilityRole="button" accessibilityLabel="Show other names" hitSlop={8} onPress={shuffle}>
                    <Text style={styles.shuffle}>Shuffle</Text>
                  </Pressable>
                </View>
                {ideas.map((idea) => {
                  const on = chosenName === idea;
                  return (
                    <Pressable
                      key={idea}
                      accessibilityRole="button"
                      accessibilityLabel={`Name it ${idea}`}
                      accessibilityState={{ selected: on }}
                      onPress={() => setName(idea)}
                      style={({ pressed }) => [styles.idea, on && styles.ideaOn, pressed && styles.dim]}>
                      <Text style={styles.ideaText}>{idea}</Text>
                      {on ? <Icon name="checkmark.circle.fill" size={22} color={colors.brand} /> : null}
                    </Pressable>
                  );
                })}
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Write my own name"
                  onPress={() => {
                    setWriting(true);
                    setName('');
                  }}
                  style={({ pressed }) => [styles.idea, pressed && styles.dim]}>
                  <Text style={styles.ideaText}>Write my own</Text>
                  <Icon name="pencil" size={18} color={colors.brand} />
                </Pressable>
              </View>
            ) : null}
          </LinearGradient>

          <ConnectionPicker locked={action.busy} onToggle={toggle} selected={chosen} />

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
        <View style={styles.footer}>
          <Text style={styles.note}>You’ll be its first host. Invitations go out when you create it.</Text>
          <Button label="Create bubble" busy={action.busy} onPress={submit} />
        </View>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.canvas },
  flex: { flex: 1 },
  body: { gap: 22, padding: 16, paddingBottom: 24 },
  hero: { borderRadius: 28, gap: 12, overflow: 'hidden', padding: 22 },
  line: { color: '#fff', fontSize: 26, fontWeight: '800', lineHeight: 32 },
  hello: { color: 'rgba(255,255,255,0.8)', fontSize: 15, fontWeight: '600' },
  description: {
    backgroundColor: 'rgba(255,255,255,0.18)',
    borderRadius: 16,
    color: '#fff',
    fontSize: 17,
    minHeight: 96,
    paddingHorizontal: 14,
    paddingTop: 12,
    paddingBottom: 12,
    textAlignVertical: 'top',
  },
  counter: { color: 'rgba(255,255,255,0.7)', fontSize: 13, marginTop: -6, textAlign: 'right' },
  names: { gap: 8, marginTop: 4 },
  namesHead: { alignItems: 'baseline', flexDirection: 'row', justifyContent: 'space-between' },
  shuffle: { color: '#fff', fontSize: 15, fontWeight: '700' },
  idea: {
    alignItems: 'center',
    backgroundColor: '#fff',
    borderColor: '#fff',
    borderRadius: 16,
    borderWidth: 2,
    flexDirection: 'row',
    justifyContent: 'space-between',
    minHeight: 52,
    paddingHorizontal: 16,
  },
  ideaOn: { borderColor: colors.ink },
  ideaText: { color: colors.ink, fontSize: 18, fontWeight: '700' },
  dim: { opacity: 0.7 },
  nameInput: { backgroundColor: '#fff', borderRadius: 16, color: colors.ink, fontSize: 18, fontWeight: '600', minHeight: 52, paddingHorizontal: 16 },
  linkRow: { alignItems: 'center', backgroundColor: '#fff', borderColor: colors.edge, borderRadius: 18, borderWidth: 1, flexDirection: 'row', gap: 14, paddingHorizontal: 16, paddingVertical: 12 },
  linkTitle: { color: colors.ink, flex: 1, fontSize: 17, fontWeight: '700' },
  footer: { backgroundColor: colors.canvas, borderTopColor: colors.edge, borderTopWidth: 1, gap: 8, padding: 16 },
  note: { color: colors.quiet, fontSize: 13, textAlign: 'center' },
  copy: { color: colors.quiet, fontSize: 17, lineHeight: 24 },
  doneTitle: { color: colors.ink, fontSize: 28, fontWeight: '800' },
  error: { color: colors.danger, fontSize: 15 },
});
