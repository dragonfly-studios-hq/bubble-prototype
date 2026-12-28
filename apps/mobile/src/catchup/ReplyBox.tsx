import { useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';

import { colors } from '@/theme';
import { useAction } from '@/ui/useAction';
import { useRequestId } from '@/ui/useRequestId';

type Props = {
  /** What screen readers call the text box and the send button: "Write a reply to Mary", "Send reply to Mary". */
  inputLabel: string;
  sendLabel: string;
  placeholder: string;
  /** Sends the text. Throw to show a problem; the same request id is reused on a retry. */
  onSend(body: string, requestId: string): Promise<void>;
  onSent(): void;
};

/** A small inline reply: one line that grows, and a Send button. */
export function ReplyBox({ inputLabel, sendLabel, placeholder, onSend, onSent }: Props) {
  const action = useAction();
  const request = useRequestId();
  const [body, setBody] = useState('');
  const text = body.trim();

  async function send() {
    if (!text) return;
    const ok = await action.run(() => onSend(text, request.id));
    if (!ok) return;
    setBody('');
    request.renew();
    onSent();
  }

  return (
    <View style={styles.wrap}>
      <View style={styles.row}>
        <TextInput
          accessibilityLabel={inputLabel}
          maxLength={1000}
          multiline
          onChangeText={(value) => {
            setBody(value);
            request.renew();
          }}
          placeholder={placeholder}
          placeholderTextColor={colors.quiet}
          style={styles.input}
          value={body}
        />
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={sendLabel}
          accessibilityState={{ disabled: !text || action.busy }}
          disabled={!text || action.busy}
          onPress={send}
          style={({ pressed }) => [styles.send, (!text || action.busy || pressed) && styles.dim]}>
          {action.busy ? <ActivityIndicator color={colors.onBrand} /> : <Text style={styles.sendLabel}>Send</Text>}
        </Pressable>
      </View>
      {action.problem ? (
        <Text accessibilityRole="alert" style={styles.error}>
          {action.problem}
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: 6 },
  row: { alignItems: 'flex-end', flexDirection: 'row', gap: 8 },
  input: { backgroundColor: colors.canvas, borderRadius: 18, color: colors.ink, flex: 1, fontSize: 16, maxHeight: 120, minHeight: 44, paddingHorizontal: 14, paddingTop: 12, paddingBottom: 12 },
  send: { alignItems: 'center', backgroundColor: colors.brand, borderRadius: 18, height: 44, justifyContent: 'center', paddingHorizontal: 16 },
  sendLabel: { color: colors.onBrand, fontSize: 15, fontWeight: '700' },
  dim: { opacity: 0.5 },
  error: { color: colors.danger, fontSize: 14 },
});
