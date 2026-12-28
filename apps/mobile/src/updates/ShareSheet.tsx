import { toBubbleError, type Attachment, type ChatUpdate } from '@bubble/shared';
import { randomUUID } from 'expo-crypto';
import { File, Paths } from 'expo-file-system';
import { useRef, useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { useAccount } from '@/account/AccountProvider';
import { api } from '@/lib/supabase';
import type { PreparedFile } from '@/media/rules';
import { transferFile } from '@/media/transfer';
import { signedUrls } from '@/media/useSignedUrls';
import { colors } from '@/theme';
import { Button } from '@/ui/Button';
import { Icon } from '@/ui/Icon';

/** Every bubble keeps its own copy of a photo, so sharing a card brings its files along. */
async function bring(files: Attachment[], bubbleId: string): Promise<string[]> {
  const urls = await signedUrls(files.map((file) => file.path));
  return Promise.all(
    files.map(async (file) => {
      const local = new File(Paths.cache, `share-${file.id}`);
      const url = urls[file.path];
      if (!local.exists) {
        if (!url) throw new Error('We couldn’t get the photos. Try again.');
        await File.downloadFileAsync(url, local, { idempotent: true });
      }
      const ready: PreparedFile = { uri: local.uri, contentType: file.contentType, byteSize: file.byteSize, durationMs: file.durationMs, width: file.width ?? 1, height: file.height ?? 1 };
      return (await transferFile(bubbleId, ready, randomUUID(), null, () => undefined)).mediaId;
    }),
  );
}

type Props = { update: ChatUpdate | null; /** The bubble it is already in. */ from: string; onClose(): void };

/** Your own card, sent on to your other bubbles. */
export function ShareSheet({ update, from, onClose }: Props) {
  return (
    <Modal animationType="slide" onRequestClose={onClose} presentationStyle="pageSheet" visible={update !== null}>
      {update ? <Share from={from} onClose={onClose} update={update} /> : null}
    </Modal>
  );
}

function Share({ update, from, onClose }: Props & { update: ChatUpdate }) {
  const { account } = useAccount();
  const others = (account?.bubbles ?? []).filter((bubble) => bubble.id !== from && !bubble.merge);
  const [chosen, setChosen] = useState<string[]>([]);
  const [done, setDone] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  // Files and request ids are kept per bubble, so trying again never shares it twice.
  const sent = useRef(new Map<string, { requestId: string; mediaIds?: string[] }>());

  async function share() {
    setBusy(true);
    setProblem(null);
    const failed: string[] = [];
    for (const bubbleId of chosen.filter((id) => !done.includes(id))) {
      const entry = sent.current.get(bubbleId) ?? { requestId: randomUUID() };
      sent.current.set(bubbleId, entry);
      try {
        entry.mediaIds ??= await bring(update.attachments, bubbleId);
        await api.copyUpdate({ postId: update.postId, bubbleId, mediaIds: entry.mediaIds, requestId: entry.requestId });
        setDone((current) => [...current, bubbleId]);
      } catch (error) {
        const name = others.find((bubble) => bubble.id === bubbleId)?.name ?? 'That bubble';
        const failure = toBubbleError(error);
        failed.push(/doesn’t have it yet/.test(failure.message) ? `${name} already has it.` : `${name}: ${failure.message}`);
      }
    }
    setBusy(false);
    if (failed.length === 0) onClose();
    else setProblem(failed.join('\n'));
  }

  return (
    <View style={styles.page}>
      <View style={styles.bar}>
        <Text accessibilityRole="header" numberOfLines={1} style={styles.heading}>
          Share {update.title}
        </Text>
        <Pressable accessibilityRole="button" accessibilityLabel="Close" hitSlop={10} onPress={onClose} style={styles.close}>
          <Icon name="xmark" size={16} color={colors.ink} />
        </Pressable>
      </View>
      <ScrollView contentContainerStyle={styles.body}>
        {others.length === 0 ? <Text style={styles.copy}>This is your only bubble so far.</Text> : null}
        {others.map((bubble) => {
          const sentAlready = done.includes(bubble.id);
          const on = sentAlready || chosen.includes(bubble.id);
          return (
            <Pressable
              key={bubble.id}
              accessibilityRole="checkbox"
              accessibilityLabel={bubble.name}
              accessibilityState={{ checked: on, disabled: busy || sentAlready }}
              disabled={busy || sentAlready}
              onPress={() => setChosen((current) => (on ? current.filter((id) => id !== bubble.id) : [...current, bubble.id]))}
              style={({ pressed }) => [styles.row, pressed && styles.pressed]}>
              <Text numberOfLines={1} style={styles.name}>
                {bubble.name}
              </Text>
              <Icon name={on ? 'checkmark.circle.fill' : 'circle'} size={22} color={on ? colors.brand : colors.quiet} />
            </Pressable>
          );
        })}
        {problem ? (
          <Text accessibilityRole="alert" style={styles.error}>
            {problem}
          </Text>
        ) : null}
        {others.length > 0 ? <Button busy={busy} disabled={chosen.every((id) => done.includes(id))} label="Share" onPress={() => void share()} /> : null}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  page: { backgroundColor: colors.canvas, flex: 1 },
  bar: { alignItems: 'center', flexDirection: 'row', gap: 12, justifyContent: 'space-between', paddingHorizontal: 20, paddingTop: 18 },
  heading: { color: colors.ink, flexShrink: 1, fontSize: 20, fontWeight: '700' },
  close: { alignItems: 'center', height: 44, justifyContent: 'center', width: 32 },
  body: { gap: 14, padding: 20, paddingTop: 6 },
  row: { alignItems: 'center', borderBottomColor: colors.edge, borderBottomWidth: StyleSheet.hairlineWidth, flexDirection: 'row', gap: 12, justifyContent: 'space-between', minHeight: 54 },
  pressed: { opacity: 0.6 },
  name: { color: colors.ink, flexShrink: 1, fontSize: 17, fontWeight: '500' },
  copy: { color: colors.quiet, fontSize: 16 },
  error: { color: colors.danger, fontSize: 15, lineHeight: 21 },
});
