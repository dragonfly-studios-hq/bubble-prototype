import { schemas } from '@bubble/shared';
import { useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';

import { api } from '@/lib/supabase';
import { AttachmentTray } from '@/media/AttachmentTray';
import { pickFiles } from '@/media/pick';
import { remainingSlots } from '@/media/rules';
import { useUploads } from '@/media/useUploads';
import { colors } from '@/theme';
import { Button } from '@/ui/Button';
import { useAction } from '@/ui/useAction';
import { useRequestId } from '@/ui/useRequestId';

export type PrivateReply = { postId: string | null; replyId: string | null; label: string };

type Props = {
  recipientId: string;
  recipientName: string;
  /** Set when this message answers a post or a reply; the person can drop it to send an ordinary message. */
  replyingTo: PrivateReply | null;
  onDropReply(): void;
  onSent(sent: Awaited<ReturnType<typeof api.sendDm>>): void;
};

/** Text and up to four files for one person. Every change to the draft gets a new request id; a retry reuses it. */
export function DmComposer({ recipientId, recipientName, replyingTo, onDropReply, onSent }: Props) {
  const action = useAction();
  const uploads = useUploads({ recipientId });
  const request = useRequestId(`${uploads.mediaIds.join(',')}|${replyingTo?.postId ?? ''}|${replyingTo?.replyId ?? ''}`);
  const [body, setBody] = useState('');
  const [problem, setProblem] = useState<string | null>(null);

  async function choose() {
    setProblem(null);
    try {
      const picked = await pickFiles(remainingSlots(uploads.items.length));
      uploads.add(picked.files);
      setProblem(picked.problems[0] ?? null);
    } catch {
      setProblem('We couldn’t open your photos. Check that bubbled can access them in Settings.');
    }
  }

  async function send() {
    if (uploads.uploading) {
      setProblem('Wait for your files to finish uploading.');
      return;
    }
    if (uploads.stuck) {
      setProblem('Retry or remove the files that didn’t upload, then send.');
      return;
    }
    const parsed = (uploads.mediaIds.length > 0 ? schemas.dmOptionalBody : schemas.dmBody).safeParse(body);
    if (!parsed.success) {
      setProblem(parsed.error.issues[0]?.message ?? 'Check your message and try again.');
      return;
    }
    setProblem(null);
    const ok = await action.run(async () => {
      const sent = await api.sendDm({
        recipientId,
        body: parsed.data,
        mediaIds: uploads.mediaIds,
        source: replyingTo ? { postId: replyingTo.postId, replyId: replyingTo.replyId } : null,
        requestId: request.id,
      });
      setBody('');
      for (const item of uploads.items) uploads.remove(item.key);
      request.renew();
      onSent(sent);
    });
    if (ok && replyingTo) onDropReply();
  }

  const shown = problem ?? action.problem;
  return (
    <View style={styles.wrap}>
      {replyingTo ? (
        <View style={styles.context}>
          <Text style={styles.contextText}>Replying privately to {replyingTo.label}. Only {recipientName} will see this.</Text>
          <Pressable accessibilityRole="button" accessibilityLabel="Send as an ordinary message instead" hitSlop={8} onPress={onDropReply}>
            <Text style={styles.drop}>✕</Text>
          </Pressable>
        </View>
      ) : null}
      {uploads.items.length > 0 ? (
        <AttachmentTray items={uploads.items} onPick={choose} onRetry={uploads.retry} onRemove={uploads.remove} />
      ) : null}
      <View style={styles.row}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Add photos or videos"
          disabled={remainingSlots(uploads.items.length) === 0}
          hitSlop={6}
          onPress={choose}
          style={styles.attach}>
          <Text style={styles.attachText}>＋</Text>
        </Pressable>
        <TextInput
          accessibilityLabel={`Message ${recipientName}`}
          maxLength={schemas.DM_LIMITS.maxBody}
          multiline
          onChangeText={(text) => {
            setBody(text);
            request.renew();
          }}
          placeholder={`Message ${recipientName}`}
          placeholderTextColor={colors.quiet}
          style={styles.input}
          value={body}
        />
        <View style={styles.send}>
          <Button label="Send" busy={action.busy} onPress={() => void send()} />
        </View>
      </View>
      {shown ? (
        <Text accessibilityRole="alert" style={styles.error}>
          {shown}
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { backgroundColor: colors.canvas, borderTopColor: colors.edge, borderTopWidth: 1, gap: 8, padding: 12 },
  context: { alignItems: 'center', backgroundColor: colors.wash, borderRadius: 12, flexDirection: 'row', gap: 8, padding: 10 },
  contextText: { color: colors.ink, flex: 1, fontSize: 14, lineHeight: 19 },
  drop: { color: colors.quiet, fontSize: 16, fontWeight: '700', paddingHorizontal: 4 },
  row: { alignItems: 'flex-end', flexDirection: 'row', gap: 8 },
  attach: { alignItems: 'center', height: 44, justifyContent: 'center', width: 36 },
  attachText: { color: colors.brand, fontSize: 26 },
  input: {
    backgroundColor: '#fff',
    borderColor: colors.edge,
    borderRadius: 20,
    borderWidth: 1,
    color: colors.ink,
    flex: 1,
    fontSize: 17,
    maxHeight: 120,
    minHeight: 44,
    paddingHorizontal: 14,
    paddingTop: 10,
  },
  send: { minWidth: 72 },
  error: { color: '#b3261e', fontSize: 15 },
});
