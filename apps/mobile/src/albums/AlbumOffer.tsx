import type { AlbumCard } from '@bubble/shared';
import { useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Keyboard, Pressable, StyleSheet, Text } from 'react-native';

import { api } from '@/lib/supabase';
import { colors } from '@/theme';
import { Icon } from '@/ui/Icon';
import { useAction } from '@/ui/useAction';
import { useRequestId } from '@/ui/useRequestId';
import { freshAlbum } from './rules';

type Props = { bubbleId: string; draft: { mediaIds: string[]; ready: boolean; clear(): void } };

/** Photos on their way into the chat just after a plan: put them in its album instead, where they won't get lost. */
export function AlbumOffer({ bubbleId, draft }: Props) {
  const router = useRouter();
  const action = useAction();
  const request = useRequestId(draft.mediaIds.join(','));
  const [album, setAlbum] = useState<AlbumCard | null>(null);

  useEffect(() => {
    let live = true;
    void (async () => {
      try {
        const albums = await api.listAlbums(bubbleId);
        if (live) setAlbum(freshAlbum(albums));
      } catch {
        // Sending them to the chat still works.
      }
    })();
    return () => {
      live = false;
    };
  }, [bubbleId]);

  if (!album) return null;
  const waiting = action.busy || !draft.ready;
  const put = () => {
    Keyboard.dismiss();
    void action.run(async () => {
      await api.addEventMedia({ eventId: album.eventId, mediaIds: draft.mediaIds, requestId: request.id });
      draft.clear();
      router.push({ pathname: '/album/[eventId]', params: { eventId: album.eventId } });
    });
  };
  return (
    <>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`Put them in the ${album.title} album`}
        accessibilityState={{ disabled: waiting }}
        disabled={waiting}
        onPress={put}
        style={({ pressed }) => [styles.offer, (pressed || waiting) && styles.dim]}>
        {action.busy ? <ActivityIndicator color={colors.ink} size="small" /> : <Icon name="photo.stack" size={16} color={colors.ink} />}
        <Text style={styles.label}>Add to album</Text>
        <Text numberOfLines={1} style={styles.title}>
          {album.title}
        </Text>
      </Pressable>
      {action.problem ? (
        <Text accessibilityRole="alert" style={styles.error}>
          {action.problem}
        </Text>
      ) : null}
    </>
  );
}

const styles = StyleSheet.create({
  offer: { alignItems: 'center', alignSelf: 'flex-start', backgroundColor: colors.card, borderColor: colors.edge, borderRadius: 18, borderWidth: StyleSheet.hairlineWidth, flexDirection: 'row', gap: 7, marginLeft: 44, maxWidth: '80%', minHeight: 36, paddingHorizontal: 13 },
  dim: { opacity: 0.6 },
  label: { color: colors.ink, fontSize: 15, fontWeight: '600' },
  title: { color: colors.quiet, flexShrink: 1, fontSize: 15 },
  error: { color: colors.danger, fontSize: 14, marginLeft: 44 },
});
