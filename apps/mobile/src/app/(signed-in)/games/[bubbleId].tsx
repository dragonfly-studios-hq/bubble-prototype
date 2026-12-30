import { useLocalSearchParams, useRouter } from 'expo-router';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { useAccount } from '@/account/AccountProvider';
import { gameLine, points } from '@/games/rules';
import { useGames } from '@/games/useGames';
import { colors } from '@/theme';
import { Button } from '@/ui/Button';
import { Icon } from '@/ui/Icon';
import { Section } from '@/ui/Section';

/** Every game a bubble has played or is playing. Finished ones stay here with their leaderboards. */
export default function Games() {
  const { bubbleId } = useLocalSearchParams<{ bubbleId: string }>();
  const router = useRouter();
  const { account } = useAccount();
  const games = useGames(bubbleId);
  const isAdmin = account?.bubbles.find((b) => b.id === bubbleId)?.role === 'admin';
  const live = games.filter((g) => g.state !== 'complete');
  const past = games.filter((g) => g.state === 'complete');
  const open = (id: string) => router.push({ pathname: '/game/[id]', params: { id } });
  const row = (game: (typeof games)[number]) => (
    <Pressable accessibilityRole="button" accessibilityLabel={`${game.title}. ${gameLine(game)}`} key={game.id} onPress={() => open(game.id)} style={({ pressed }) => [s.row, pressed && { opacity: 0.6 }]}>
      <Text style={s.emoji}>{game.kind === 'checkin' ? '✅' : '❓'}</Text>
      <View style={{ flex: 1 }}>
        <Text numberOfLines={1} style={s.title}>{game.title}</Text>
        <Text numberOfLines={2} style={s.line}>{gameLine(game)}</Text>
        {game.state !== 'upcoming' ? <Text style={s.meta}>{points(game.myPoints)}{game.myRank ? ` · #${game.myRank} of ${game.players}` : ''}</Text> : null}
      </View>
      <Icon name="chevron.right" size={14} color={colors.quiet} />
    </Pressable>
  );
  return (
    <ScrollView contentContainerStyle={s.body} contentInsetAdjustmentBehavior="automatic" style={s.screen}>
      {isAdmin ? <Button label="New game" disabled={live.length >= 2} onPress={() => router.push({ pathname: '/new-game/[bubbleId]', params: { bubbleId } })} /> : null}
      {isAdmin && live.length >= 2 ? <Text style={s.line}>A bubble can run two games at a time. End one to start another.</Text> : null}
      <Section title="Playing now">{live.length === 0 ? <Text style={s.line}>{isAdmin ? 'No games yet. Start one.' : 'No games yet. A host can start one.'}</Text> : live.map(row)}</Section>
      {past.length > 0 ? <Section title="Finished">{past.map(row)}</Section> : null}
    </ScrollView>
  );
}

const s = StyleSheet.create({
  screen: { backgroundColor: colors.canvas, flex: 1 },
  body: { gap: 22, padding: 16, paddingBottom: 120 },
  row: { alignItems: 'center', flexDirection: 'row', gap: 12, minHeight: 64 },
  emoji: { fontSize: 26 },
  title: { color: colors.ink, fontSize: 17, fontWeight: '700' },
  line: { color: colors.quiet, fontSize: 15 },
  meta: { color: colors.quiet, fontSize: 13, fontWeight: '600' },
});
