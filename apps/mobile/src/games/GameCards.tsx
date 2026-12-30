// The games a bubble is playing, as cards on its front page. Tapping one opens today's round.
import type { Game } from '@bubble/shared';
import { useRouter } from 'expo-router';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { colors } from '@/theme';
import { Icon } from '@/ui/Icon';
import { gameLine, points } from './rules';

export function GameCards({ games }: { games: Game[] }) {
  const router = useRouter();
  const live = games.filter((g) => g.state !== 'complete');
  if (live.length === 0) return null;
  return (
    <View style={{ gap: 14, paddingHorizontal: 14, paddingBottom: 14 }}>
      {live.map((game) => {
        const waiting = game.state === 'running' && !game.playedToday;
        return (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`${game.title}. ${gameLine(game)}`}
            key={game.id}
            onPress={() => router.push({ pathname: '/game/[id]', params: { id: game.id } })}
            style={({ pressed }) => [s.card, pressed && { opacity: 0.7 }]}>
            <Text style={s.emoji}>{game.kind === 'checkin' ? '✅' : '❓'}</Text>
            <View style={{ flex: 1, gap: 2 }}>
              <Text numberOfLines={1} style={s.title}>{game.title}</Text>
              <Text numberOfLines={2} style={s.line}>{gameLine(game)}</Text>
              {game.state === 'running' ? <Text style={s.meta}>{points(game.myPoints)}{game.myRank ? ` · #${game.myRank} of ${game.players}` : ''}</Text> : null}
            </View>
            {waiting ? <View accessibilityLabel="Waiting for you" style={s.dot} /> : null}
            <Icon name="chevron.right" size={14} color={colors.quiet} />
          </Pressable>
        );
      })}
    </View>
  );
}

const s = StyleSheet.create({
  card: { alignItems: 'center', backgroundColor: colors.card, borderColor: colors.edge, borderRadius: 22, borderWidth: 1, flexDirection: 'row', gap: 12, padding: 16 },
  emoji: { fontSize: 26 },
  title: { color: colors.ink, fontSize: 18, fontWeight: '700' },
  line: { color: colors.ink, fontSize: 15 },
  meta: { color: colors.quiet, fontSize: 13, fontWeight: '600' },
  dot: { backgroundColor: colors.brand, borderRadius: 5, height: 10, width: 10 },
});
