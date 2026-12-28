import { schemas } from '@bubble/shared';
import { useState, type ReactNode } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';

import { AttachmentTray } from '@/media/AttachmentTray';
import { pickFiles } from '@/media/pick';
import { remainingSlots } from '@/media/rules';
import type { PreparedFile } from '@/media/rules';
import type { UploadTarget } from '@/media/transfer';
import { useUploads } from '@/media/useUploads';
import { colors } from '@/theme';
import { Icon } from '@/ui/Icon';
import { useAction } from '@/ui/useAction';
import { useRequestId } from '@/ui/useRequestId';

export type Draft = { body: string; mediaIds: string[]; requestId: string };

type Props = {
  /** Where files go: a bubble, or one person. */
  target: UploadTarget;
  /** Who it is for, as in "Message Mary". */
  name: string;
  /** What this message answers. When it changes, a retry is no longer the same message. */
  scope?: string;
  /** Shown above the text: what is being answered. */
  context?: ReactNode;
  /** Turns the plus into a menu of more than files. `choose` opens the photos, and is missing once no more fit. */
  onPlus?(choose: (() => void) | undefined): void;
  /** Shown just above the text while it is being written: something to do with it instead of sending it. */
  offer?(draft: { body: string; files: PreparedFile[]; /** The files that have arrived, and whether that is all of them. */ mediaIds: string[]; ready: boolean; clear(): void }): ReactNode;
  /** Colours of the send button. */
  tint?: { background: string; text: string };
  /** Sends the draft. Throwing keeps it in place to try again. */
  onSend(draft: Draft): Promise<void>;
};

/** Text and up to four files. Every change to the draft gets a new request id; a retry reuses it. */
export function Composer({ target, name, scope = '', context, tint, offer, onPlus, onSend }: Props) {
  const action = useAction();
  const uploads = useUploads(target);
  const request = useRequestId(`${uploads.mediaIds.join(',')}|${scope}`);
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
    await action.run(async () => {
      await onSend({ body: parsed.data, mediaIds: uploads.mediaIds, requestId: request.id });
      clear();
    });
  }

  function clear() {
    setBody('');
    for (const item of uploads.items) uploads.remove(item.key);
    request.renew();
  }

  const full = remainingSlots(uploads.items.length) === 0;
  const empty = body.trim() === '' && uploads.items.length === 0;
  const shown = problem ?? action.problem;
  return (
    <View style={styles.wrap}>
      {context}
      {uploads.items.length > 0 ? (
        <AttachmentTray items={uploads.items} onPick={choose} onRetry={uploads.retry} onRemove={uploads.remove} />
      ) : null}
      {offer?.({ body, files: uploads.items.map((item) => item.file), mediaIds: uploads.mediaIds, ready: !uploads.uploading && !uploads.stuck, clear })}
      <View style={styles.row}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={onPlus ? 'Add' : 'Add photos or videos'}
          disabled={full && !onPlus}
          hitSlop={6}
          onPress={() => (onPlus ? onPlus(full ? undefined : () => void choose()) : void choose())}
          style={styles.attach}>
          <Icon name="plus" size={21} color={colors.ink} />
        </Pressable>
        <TextInput
          accessibilityLabel={`Message ${name}`}
          maxLength={schemas.DM_LIMITS.maxBody}
          multiline
          onChangeText={(text) => {
            setBody(text);
            request.renew();
          }}
          placeholder={`Message ${name}`}
          placeholderTextColor={colors.quiet}
          style={styles.input}
          value={body}
        />
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Send"
          accessibilityState={{ busy: action.busy, disabled: action.busy }}
          disabled={action.busy}
          onPress={() => void send()}
          style={({ pressed }) => [styles.send, tint && { backgroundColor: tint.background }, (empty || action.busy) && styles.idle, pressed && styles.dim]}>
          {action.busy ? <ActivityIndicator color={tint?.text ?? colors.onBrand} /> : <Icon name="arrow.up" size={18} color={tint?.text ?? colors.onBrand} />}
        </Pressable>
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
  wrap: { gap: 8, paddingHorizontal: 12, paddingVertical: 8 },
  row: { alignItems: 'flex-end', flexDirection: 'row', gap: 8 },
  attach: { alignItems: 'center', height: 44, justifyContent: 'center', width: 36 },
  input: {
    backgroundColor: colors.card,
    borderColor: colors.edge,
    borderRadius: 22,
    borderWidth: StyleSheet.hairlineWidth,
    color: colors.ink,
    flex: 1,
    fontSize: 17,
    maxHeight: 120,
    minHeight: 44,
    paddingHorizontal: 14,
    paddingBottom: 11,
    paddingTop: 11,
  },
  send: { alignItems: 'center', backgroundColor: colors.brand, borderRadius: 22, height: 44, justifyContent: 'center', width: 44 },
  dim: { opacity: 0.6 },
  idle: { opacity: 0.4 },
  error: { color: colors.danger, fontSize: 15 },
});
