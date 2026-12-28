import type { Title } from '@bubble/shared';
import { Redirect, useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useState } from 'react';
import { ActionSheetIOS, ActivityIndicator, Alert, Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';

import { useAccount } from '@/account/AccountProvider';
import { useAuth } from '@/auth/AuthProvider';
import { api } from '@/lib/supabase';
import { initialOf } from '@/messages/rules';
import { colors } from '@/theme';
import { SeasonMarks } from '@/titles/SeasonMarks';
import { KINDS, nextLine, raceLine, seasonName, titleName } from '@/titles/rules';
import { useTitles } from '@/titles/useTitles';
import { Avatar } from '@/ui/Avatar';
import { Button } from '@/ui/Button';
import { useAction } from '@/ui/useAction';
import { useNow } from '@/ui/useNow';

/** A bubble's titles: who holds each, and how close everyone else is. */
export default function Titles() {
  const { bubbleId } = useLocalSearchParams<{ bubbleId: string }>();
  const router = useRouter();
  const { account } = useAccount();
  const { session } = useAuth();
  const { page, problem, refresh } = useTitles(bubbleId);
  const action = useAction();
  const now = useNow();
  const [refreshing, setRefreshing] = useState(false);
  useFocusEffect(
    useCallback(() => {
      void refresh();
    }, [refresh]),
  );

  const bubble = account?.bubbles.find((b) => b.id === bubbleId);
  const userId = session?.user.id;
  if (!bubble || !userId) return <Redirect href="/" />;
  const isAdmin = bubble.role === 'admin';

  const change = (work: () => Promise<unknown>) =>
    void action.run(async () => {
      await work();
      await refresh();
    });
  const rename = (title: Title) =>
    Alert.prompt(
      `Rename ${titleName(title)}`,
      'Up to 24 characters. Leave it empty for the usual name.',
      [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Save', onPress: (text?: string) => change(() => api.setTitle(bubbleId, title.key, text ?? '', true)) },
      ],
      'plain-text',
      title.name ?? '',
    );

  function menu(title: Title) {
    const options = [
      ...(title.active
        ? [
            title.passed
              ? { label: 'Put me back in the running', run: () => change(() => api.passTitle(bubbleId, title.key, false)) }
              : { label: 'Never give this one to me', run: () => change(() => api.passTitle(bubbleId, title.key, true)) },
          ]
        : []),
      ...(isAdmin && title.active
        ? [
            { label: 'Rename it', run: () => rename(title) },
            { label: 'Drop it for everyone', run: () => change(() => api.setTitle(bubbleId, title.key, title.name ?? '', false)) },
          ]
        : []),
      ...(isAdmin && !title.active ? [{ label: 'Bring it back', run: () => change(() => api.setTitle(bubbleId, title.key, title.name ?? '', true)) }] : []),
    ];
    ActionSheetIOS.showActionSheetWithOptions(
      { title: titleName(title), message: KINDS[title.key].how, options: [...options.map((o) => o.label), 'Cancel'], cancelButtonIndex: options.length },
      (index) => options[index]?.run(),
    );
  }

  async function onRefresh() {
    setRefreshing(true);
    await refresh();
    setRefreshing(false);
  }

  const shown = action.problem ?? problem;
  const live = page?.titles.filter((title) => title.active) ?? [];
  const dropped = isAdmin ? (page?.titles.filter((title) => !title.active) ?? []) : [];
  return (
    <ScrollView
      contentContainerStyle={styles.body}
      contentInsetAdjustmentBehavior="automatic"
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.brand} />}
      style={styles.screen}>
      {shown ? (
        <Text accessibilityRole="alert" style={styles.error}>
          {shown}
        </Text>
      ) : null}
      {page ? (
        <>
          <View style={styles.season}>
            <View style={styles.top}>
              <Text accessibilityRole="header" style={styles.heading}>
                {seasonName(page.season.number)}
              </Text>
              <Text style={styles.week}>Week {page.season.week} of 8</Text>
            </View>
            <SeasonMarks bubble={bubble} marks={page.season.marks} size={34} />
            <Text style={styles.hint}>A bubble fills in for each week you get together. {live.length > 0 ? nextLine(page.nextAt, now) : ''}</Text>
            {page.last !== null ? <Button label="See Sunday’s results" variant="soft" onPress={() => router.push({ pathname: '/sunday/[bubbleId]', params: { bubbleId } })} /> : null}
          </View>
          <View>
            {live.map((title) => (
              <TitleRow key={title.key} title={title} userId={userId} busy={action.busy} onPress={() => menu(title)} />
            ))}
            {live.length === 0 ? <Text style={styles.hint}>Titles are off in this bubble.</Text> : null}
          </View>
          {dropped.length > 0 ? (
            <View>
              <Text accessibilityRole="header" style={styles.small}>
                Dropped
              </Text>
              {dropped.map((title) => (
                <Pressable key={title.key} accessibilityRole="button" disabled={action.busy} onPress={() => menu(title)} style={({ pressed }) => [styles.dropped, pressed && styles.pressed]}>
                  <Text style={styles.line}>{titleName(title)}</Text>
                </Pressable>
              ))}
            </View>
          ) : null}
        </>
      ) : problem ? (
        <Button label="Try again" onPress={() => void refresh()} />
      ) : (
        <ActivityIndicator color={colors.brand} />
      )}
    </ScrollView>
  );
}

function TitleRow({ title, userId, busy, onPress }: { title: Title; userId: string; busy: boolean; onPress(): void }) {
  const { holder } = title;
  const name = titleName(title);
  const held = title.standings.find((p) => p.userId === holder?.userId)?.count;
  const who = holder ? `${holder.userId === userId ? 'You' : holder.displayName}${held ? `, ${KINDS[title.key].count(held)}` : ''}` : 'Up for grabs';
  const race = title.passed ? 'You’re sitting this one out.' : raceLine(title, userId);
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={`${name}. ${who}. ${race}`} disabled={busy} onPress={onPress} style={({ pressed }) => [styles.row, pressed && styles.pressed]}>
      {holder ? <Avatar initial={initialOf(holder.displayName)} seed={holder.userId} size={46} /> : <View style={styles.nobody} />}
      <View style={styles.words}>
        <Text style={styles.name}>{name}</Text>
        <Text style={styles.who}>{who}</Text>
        <Text style={styles.line}>{race}</Text>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  screen: { backgroundColor: colors.canvas, flex: 1 },
  body: { gap: 22, padding: 16, paddingBottom: 48 },
  error: { color: colors.danger, fontSize: 15 },
  season: { backgroundColor: colors.card, borderRadius: 22, gap: 14, padding: 18 },
  top: { alignItems: 'baseline', flexDirection: 'row', justifyContent: 'space-between' },
  heading: { color: colors.ink, fontSize: 24, fontWeight: '700', letterSpacing: -0.4 },
  week: { color: colors.quiet, fontSize: 15 },
  hint: { color: colors.quiet, fontSize: 15, lineHeight: 21 },
  row: { flexDirection: 'row', gap: 14, paddingHorizontal: 2, paddingVertical: 13 },
  pressed: { opacity: 0.6 },
  nobody: { borderColor: colors.line, borderRadius: 23, borderStyle: 'dashed', borderWidth: 1.5, height: 46, opacity: 0.6, width: 46 },
  words: { flex: 1, gap: 2 },
  name: { color: colors.ink, fontSize: 19, fontWeight: '700', letterSpacing: -0.2 },
  who: { color: colors.ink, fontSize: 15 },
  line: { color: colors.quiet, fontSize: 15, lineHeight: 20 },
  small: { color: colors.quiet, fontSize: 14, fontWeight: '600' },
  dropped: { justifyContent: 'center', minHeight: 44 },
});
