import type { Hosted } from '@bubble/shared';
import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useState } from 'react';
import { Pressable, StyleSheet, Text } from 'react-native';

import { formatDay } from '@/events/rules';
import { api } from '@/lib/supabase';
import { colors } from '@/theme';
import { Section } from '@/ui/Section';
import { hostedLine } from './rules';

/** The nights you've hosted, on your own page. Nothing at all until there is one. */
export function HostedNights() {
  const router = useRouter();
  const [hosted, setHosted] = useState<Hosted | null>(null);
  useFocusEffect(
    useCallback(() => {
      // Worth showing, not worth an error message.
      api.listHosted(3).then(setHosted).catch(() => {});
    }, []),
  );
  if (!hosted || hosted.nights === 0) return null;
  return (
    <Section title="Your nights" hint={hostedLine(hosted.nights, hosted.thanks)}>
      {hosted.items.map((night) => (
        <Pressable
          key={night.id}
          accessibilityRole="button"
          onPress={() => router.push({ pathname: '/event/[eventId]', params: { eventId: night.id } })}
          style={({ pressed }) => [styles.row, pressed && styles.dim]}>
          <Text style={styles.title}>{night.title}</Text>
          <Text style={styles.line}>
            {formatDay(night.localDate)} · {night.guests} {night.guests === 1 ? 'guest' : 'guests'}
          </Text>
        </Pressable>
      ))}
    </Section>
  );
}

const styles = StyleSheet.create({
  row: { gap: 2, minHeight: 44, justifyContent: 'center' },
  title: { color: colors.ink, fontSize: 17, fontWeight: '600' },
  line: { color: colors.quiet, fontSize: 15 },
  dim: { opacity: 0.6 },
});
