import { toBubbleError } from '@bubble/shared';
import { LinearGradient } from 'expo-linear-gradient';
import { useRouter } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';

import { useAccount } from '@/account/AccountProvider';
import { extractInviteToken } from '@/auth/invite';
import { api } from '@/lib/supabase';
import { colors } from '@/theme';
import { Icon } from '@/ui/Icon';
import { dailyGreeting } from './greeting';

/** The intro to Home: a daily line for the member and the three things they most often want to do. */
export function Hero({ name }: { name: string }) {
  const router = useRouter();
  const { account, refresh } = useAccount();
  const [joining, setJoining] = useState(false);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const { hello, line } = dailyGreeting(name);

  async function join() {
    const token = extractInviteToken(text);
    if (!token) {
      setProblem('Paste the invite link you were sent.');
      return;
    }
    setBusy(true);
    setProblem(null);
    try {
      const { bubbleId } = await api.joinWithLink(token);
      setText('');
      setJoining(false);
      await refresh();
      router.push({ pathname: '/feed/[id]', params: { id: bubbleId } });
    } catch (error) {
      setProblem(toBubbleError(error).message);
    } finally {
      setBusy(false);
    }
  }

  function post() {
    const bubbles = account?.bubbles ?? [];
    if (bubbles.length === 1) router.push({ pathname: '/new-post', params: { bubbleId: bubbles[0]!.id } });
    else router.push('/compose');
  }

  return (
    <LinearGradient colors={[colors.hero, colors.heroDeep]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.card}>
      <Text style={styles.hello}>{hello}</Text>
      <Text accessibilityRole="header" style={styles.line}>
        {line}
      </Text>
      <View style={styles.actions}>
        <Action label="Create" icon="plus.bubble" onPress={() => router.push('/create-bubble')} />
        <Action
          label="Join"
          icon="link"
          selected={joining}
          onPress={() => {
            setJoining((on) => !on);
            setProblem(null);
          }}
        />
        <Action label="Post" icon="square.and.pencil" onPress={post} />
      </View>
      {joining ? (
        <View style={styles.form}>
          <TextInput
            accessibilityLabel="Invite link"
            autoCapitalize="none"
            autoCorrect={false}
            editable={!busy}
            onChangeText={setText}
            onSubmitEditing={join}
            placeholder="Paste invite link"
            placeholderTextColor="rgba(255,255,255,0.6)"
            returnKeyType="join"
            style={styles.input}
            value={text}
          />
          {problem ? (
            <Text accessibilityRole="alert" style={styles.error}>
              {problem}
            </Text>
          ) : null}
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Join with this link"
            accessibilityState={{ busy, disabled: busy }}
            disabled={busy}
            onPress={join}
            style={({ pressed }) => [styles.join, (pressed || busy) && styles.dim]}>
            <Text style={styles.joinLabel}>{busy ? 'Joining…' : 'Join'}</Text>
          </Pressable>
        </View>
      ) : null}
    </LinearGradient>
  );
}

function Action({ label, icon, onPress, selected }: { label: string; icon: string; onPress(): void; selected?: boolean }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label === 'Post' ? 'Post an update' : label === 'Join' ? 'Join a bubble' : 'Create a bubble'}
      accessibilityState={{ selected: !!selected }}
      onPress={onPress}
      style={({ pressed }) => [styles.action, pressed && styles.dim]}>
      <View style={[styles.circle, selected && styles.circleOn]}>
        <Icon name={icon} size={26} color="#fff" />
      </View>
      <Text style={styles.actionLabel}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: { borderRadius: 28, gap: 6, marginHorizontal: 16, overflow: 'hidden', padding: 22 },
  hello: { color: 'rgba(255,255,255,0.8)', fontSize: 16, fontWeight: '600' },
  line: { color: '#fff', fontSize: 28, fontWeight: '800', lineHeight: 34 },
  actions: { flexDirection: 'row', justifyContent: 'space-between', marginTop: 20, paddingHorizontal: 8 },
  action: { alignItems: 'center', gap: 8, minWidth: 72 },
  circle: { alignItems: 'center', backgroundColor: 'rgba(255,255,255,0.2)', borderRadius: 30, height: 60, justifyContent: 'center', width: 60 },
  circleOn: { backgroundColor: 'rgba(255,255,255,0.36)' },
  actionLabel: { color: '#fff', fontSize: 14, fontWeight: '600' },
  dim: { opacity: 0.7 },
  form: { gap: 10, marginTop: 18 },
  input: {
    backgroundColor: 'rgba(255,255,255,0.18)',
    borderRadius: 14,
    color: '#fff',
    fontSize: 16,
    minHeight: 48,
    paddingHorizontal: 14,
  },
  error: { color: '#ffd9d6', fontSize: 15 },
  join: { alignItems: 'center', backgroundColor: '#fff', borderRadius: 14, justifyContent: 'center', minHeight: 48 },
  joinLabel: { color: colors.brand, fontSize: 17, fontWeight: '700' },
});
