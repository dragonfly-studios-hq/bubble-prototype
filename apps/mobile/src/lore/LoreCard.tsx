import type { Bubble, Lore } from '@bubble/shared';
import { LinearGradient } from 'expo-linear-gradient';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { Cover, Grain } from '@/looks/Cover';
import { nameFont } from '@/looks/looks';
import { MediaGrid } from '@/media/MediaGrid';
import { colors } from '@/theme';
import { dateOf, quoted } from './rules';

type Props = { lore: Lore; bubble: Bubble; userId: string; /** The newest one gets the bubble's cover behind it. */ first: boolean; onMenu(): void };

/** One thing the group won't let go of. */
export function LoreCard({ lore, bubble, userId, first, onMenu }: Props) {
  const photos = lore.attachments.length > 0;
  const night = first && !photos;
  const on = night ? styles.onNight : null;
  const who = lore.saidBy ? (lore.saidBy.userId === userId ? 'You' : lore.saidBy.displayName) : null;
  const words = quoted(lore);
  return (
    <View style={[styles.card, night && styles.night]}>
      {night ? (
        <>
          <Cover bubble={bubble} />
          <LinearGradient colors={['rgba(14,11,17,0.35)', 'rgba(14,11,17,0.85)']} style={StyleSheet.absoluteFill} />
          <Grain />
        </>
      ) : null}
      {photos ? (
        <View style={styles.media}>
          <MediaGrid attachments={lore.attachments} onHold={onMenu} />
        </View>
      ) : null}
      <Pressable
        accessibilityRole="button"
        accessibilityHint="Shows who kept it"
        accessibilityLabel={[words || 'A photo or video', who, lore.context, dateOf(lore)].filter(Boolean).join('. ')}
        delayLongPress={280}
        onLongPress={onMenu}
        onPress={onMenu}
        style={({ pressed }) => [styles.words, night && styles.wordsNight, pressed && styles.pressed]}>
        {words ? <Text style={[styles.text, nameFont(bubble.look.nameStyle, words.length > 90 ? 20 : first ? 30 : 24), on]}>{words}</Text> : null}
        {who || lore.context ? (
          <Text style={[styles.story, on]}>
            {who ? <Text style={styles.who}>{who}</Text> : null}
            {who && lore.context ? '. ' : ''}
            {lore.context}
          </Text>
        ) : null}
        <Text style={[styles.date, night && styles.dateNight]}>{dateOf(lore)}</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  card: { backgroundColor: colors.card, borderRadius: 24, overflow: 'hidden' },
  night: { backgroundColor: colors.night },
  pressed: { opacity: 0.85 },
  media: { padding: 6, paddingBottom: 0 },
  words: { gap: 8, padding: 20 },
  wordsNight: { justifyContent: 'flex-end', minHeight: 220 },
  text: { color: colors.ink },
  story: { color: colors.ink, fontSize: 16, lineHeight: 22 },
  who: { fontWeight: '700' },
  date: { color: colors.quiet, fontSize: 13 },
  onNight: { color: '#ffffff' },
  dateNight: { color: 'rgba(255,255,255,0.8)' },
});
