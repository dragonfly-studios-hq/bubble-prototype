import { schemas, type Reply } from '@bubble/shared';
import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { api } from '@/lib/supabase';
import { colors } from '@/theme';
import { Button } from '@/ui/Button';
import { Field } from '@/ui/Field';
import { useAction } from '@/ui/useAction';
import { useRequestId } from '@/ui/useRequestId';

type Props = {
  postId: string;
  /** Set when answering a top-level reply. */
  replyingTo: Reply | null;
  onCancelReplyingTo(): void;
  onSent(): void | Promise<void>;
  /** Takes over what was written, and says whether it did: something said to the agent isn't a reply. */
  onAsk?(text: string): boolean;
};

export function ReplyComposer({ postId, replyingTo, onCancelReplyingTo, onSent, onAsk }: Props) {
  const action = useAction();
  const request = useRequestId(replyingTo?.id ?? '');
  const [body, setBody] = useState('');
  const [fieldProblem, setFieldProblem] = useState<string | null>(null);

  async function send() {
    const parsed = schemas.replyBody.safeParse(body);
    if (!parsed.success) {
      setFieldProblem(parsed.error.issues[0]?.message ?? 'Check your reply and try again.');
      return;
    }
    setFieldProblem(null);
    if (onAsk?.(parsed.data)) return setBody('');
    const ok = await action.run(async () => {
      await api.addReply({ postId, parentId: replyingTo?.id ?? null, body: parsed.data, requestId: request.id });
    });
    if (!ok) return;
    setBody('');
    request.renew();
    onCancelReplyingTo();
    await onSent();
  }

  const problem = fieldProblem ?? action.problem;
  return (
    <View style={styles.wrap}>
      {replyingTo ? (
        <View style={styles.context}>
          <Text style={styles.contextText}>Replying to {replyingTo.authorName}</Text>
          <Button label="Cancel" variant="quiet" onPress={onCancelReplyingTo} />
        </View>
      ) : null}
      <Field
        label="Write a reply"
        maxLength={1000}
        multiline
        onChangeText={(text) => {
          setBody(text);
          request.renew();
        }}
        placeholder="Say something kind"
        value={body}
      />
      {problem ? (
        <Text accessibilityRole="alert" style={styles.error}>
          {problem}
        </Text>
      ) : null}
      <Button label="Send reply" busy={action.busy} onPress={send} />
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: 12 },
  context: { alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between' },
  contextText: { color: colors.quiet, fontSize: 15 },
  error: { color: colors.danger, fontSize: 15 },
});
