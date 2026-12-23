import type { DmMessage } from '@bubble/shared';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { formatWhen } from '@/feed/rules';
import { MediaGrid } from '@/media/MediaGrid';
import { colors } from '@/theme';
import { messageSummary, sourceQuote } from './rules';

/**
 * One message, mine on the right. A private reply carries a quote of what it answers. Pass `onReport` for
 * someone else's message: pressing and holding it, or the Report action in VoiceOver, opens the report form.
 */
export function MessageBubble({ message, mine, onReport }: { message: DmMessage; mine: boolean; onReport?(): void }) {
  const quote = sourceQuote(message.source);
  const who = mine ? 'You' : message.senderName;
  return (
    <Pressable
      accessible
      accessibilityActions={onReport ? [{ name: 'report', label: 'Report message' }] : undefined}
      onAccessibilityAction={onReport ? () => onReport() : undefined}
      onLongPress={onReport}
      delayLongPress={400}
      accessibilityLabel={`${who}, ${formatWhen(message.createdAt)}: ${messageSummary(message)}`}
      style={[styles.row, mine ? styles.mine : styles.theirs]}>
      <View style={[styles.bubble, mine ? styles.bubbleMine : styles.bubbleTheirs]}>
        {quote ? (
          <View style={[styles.quote, mine ? styles.quoteMine : styles.quoteTheirs]}>
            <Text style={[styles.quoteHead, mine && styles.onBrand]}>{quote.heading}</Text>
            {quote.excerpt ? (
              <Text numberOfLines={3} style={[styles.quoteText, mine && styles.onBrand]}>
                {quote.excerpt}
              </Text>
            ) : null}
          </View>
        ) : null}
        {message.attachments.length > 0 ? <MediaGrid attachments={message.attachments} /> : null}
        {message.body ? <Text style={[styles.body, mine && styles.onBrand]}>{message.body}</Text> : null}
      </View>
      <Text style={styles.when}>{formatWhen(message.createdAt)}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: { gap: 2, maxWidth: '85%' },
  mine: { alignItems: 'flex-end', alignSelf: 'flex-end' },
  theirs: { alignItems: 'flex-start', alignSelf: 'flex-start' },
  bubble: { borderRadius: 18, gap: 8, paddingHorizontal: 14, paddingVertical: 10 },
  bubbleMine: { backgroundColor: colors.brand },
  bubbleTheirs: { backgroundColor: '#fff', borderColor: colors.edge, borderWidth: 1 },
  body: { color: colors.ink, fontSize: 17, lineHeight: 23 },
  onBrand: { color: '#fff' },
  quote: { borderLeftWidth: 3, gap: 2, paddingLeft: 8 },
  quoteMine: { borderLeftColor: 'rgba(255,255,255,0.6)' },
  quoteTheirs: { borderLeftColor: colors.brand },
  quoteHead: { color: colors.quiet, fontSize: 13, fontWeight: '700' },
  quoteText: { color: colors.quiet, fontSize: 14, lineHeight: 19 },
  when: { color: colors.quiet, fontSize: 12, paddingHorizontal: 6 },
});
