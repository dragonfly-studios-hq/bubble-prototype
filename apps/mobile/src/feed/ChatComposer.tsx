import { schemas } from '@bubble/shared';
import { useRouter } from 'expo-router';
import { useRef, useState } from 'react';
import { Keyboard, Platform, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';

import { api } from '@/lib/supabase';
import { AttachmentTray } from '@/media/AttachmentTray';
import { pickFiles, takePhoto } from '@/media/pick';
import { remainingSlots } from '@/media/rules';
import { useUploads } from '@/media/useUploads';
import { colors } from '@/theme';
import { Icon } from '@/ui/Icon';
import { useAction } from '@/ui/useAction';
import { useRequestId } from '@/ui/useRequestId';
import { AddMenu, type AddChoice } from './AddMenu';

type Props = { bubbleId: string; bubbleName: string; onSent(): void };

/**
 * The message box at the bottom of a bubble: text, the + pop-up, and up to four photos or videos. Sending posts an
 * update to the bubble. Every change to the draft gets a new request id; a retry after a dropped connection reuses it.
 */
export function ChatComposer({ bubbleId, bubbleName, onSent }: Props) {
  const router = useRouter();
  const action = useAction();
  const uploads = useUploads(bubbleId);
  const request = useRequestId(uploads.mediaIds.join(','));
  const [body, setBody] = useState('');
  const [problem, setProblem] = useState<string | null>(null);
  const [menu, setMenu] = useState(false);
  const pending = useRef<AddChoice | null>(null);

  const hasMedia = uploads.items.length > 0;
  const canSend = body.trim().length > 0 || uploads.mediaIds.length > 0;

  async function attach(source: 'library' | 'camera') {
    setProblem(null);
    try {
      const picked = source === 'library' ? await pickFiles(remainingSlots(uploads.items.length)) : await takePhoto();
      uploads.add(picked.files.slice(0, remainingSlots(uploads.items.length)));
      setProblem(picked.problems[0] ?? null);
    } catch {
      setProblem(
        source === 'library'
          ? 'We couldn’t open your photos. Check that bubbled can access them in Settings.'
          : 'We couldn’t open the camera. Check that bubbled can access it in Settings.',
      );
    }
  }

  function run(choice: AddChoice) {
    if (choice === 'life-update') router.push({ pathname: '/new-post', params: { bubbleId, kind: 'major_update' } });
    else if (choice === 'plan') router.push({ pathname: '/new-event', params: { bubbleId } });
    else if (remainingSlots(uploads.items.length) === 0) setProblem('You can add up to 4 photos or videos.');
    else void attach(choice === 'add-photo' ? 'library' : 'camera');
  }

  function choose(choice: AddChoice) {
    // iOS can't present a picker or a new screen while the pop-up is still closing, so wait for it.
    if (Platform.OS === 'ios') {
      pending.current = choice;
      setMenu(false);
    } else {
      setMenu(false);
      run(choice);
    }
  }

  function dismissed() {
    const choice = pending.current;
    pending.current = null;
    if (choice) run(choice);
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
    const parsed = (uploads.mediaIds.length > 0 ? schemas.activityComment : schemas.postBody).safeParse(body);
    if (!parsed.success) {
      setProblem(parsed.error.issues[0]?.message ?? 'Check your message and try again.');
      return;
    }
    setProblem(null);
    const ok = await action.run(async () => {
      await api.createPost({ bubbleId, kind: 'update', body: parsed.data, mediaIds: uploads.mediaIds, requestId: request.id });
      setBody('');
      for (const item of uploads.items) uploads.remove(item.key);
      request.renew();
      onSent();
    });
    return ok;
  }

  const shown = problem ?? action.problem;
  return (
    <View style={styles.wrap}>
      {hasMedia ? <AttachmentTray items={uploads.items} onPick={() => void attach('library')} onRetry={uploads.retry} onRemove={uploads.remove} /> : null}
      <View style={styles.row}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Add"
          hitSlop={6}
          onPress={() => {
            Keyboard.dismiss();
            setMenu(true);
          }}
          style={styles.plus}>
          <Icon name="plus" size={20} color={colors.ink} />
        </Pressable>
        <TextInput
          accessibilityLabel={`Message ${bubbleName}`}
          maxLength={2000}
          multiline
          onChangeText={(text) => {
            setBody(text);
            request.renew();
          }}
          placeholder="Message"
          placeholderTextColor={colors.quiet}
          style={styles.input}
          value={body}
        />
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Send"
          accessibilityState={{ disabled: !canSend || action.busy }}
          disabled={!canSend || action.busy}
          hitSlop={6}
          onPress={() => void send()}
          style={[styles.send, (!canSend || action.busy) && styles.sendOff]}>
          <Icon name="arrow.up" size={20} color="#fff" />
        </Pressable>
      </View>
      {shown ? (
        <Text accessibilityRole="alert" style={styles.error}>
          {shown}
        </Text>
      ) : null}
      <AddMenu visible={menu} onClose={() => setMenu(false)} onChoose={choose} onDismissed={dismissed} />
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { backgroundColor: colors.canvas, borderTopColor: colors.edge, borderTopWidth: 1, gap: 8, paddingHorizontal: 12, paddingVertical: 10 },
  row: { alignItems: 'flex-end', flexDirection: 'row', gap: 8 },
  plus: { alignItems: 'center', backgroundColor: colors.wash, borderRadius: 22, height: 44, justifyContent: 'center', width: 44 },
  input: {
    backgroundColor: '#fff',
    borderColor: colors.edge,
    borderRadius: 22,
    borderWidth: 1,
    color: colors.ink,
    flex: 1,
    fontSize: 17,
    maxHeight: 120,
    minHeight: 44,
    paddingHorizontal: 16,
    paddingTop: 11,
    paddingBottom: 11,
  },
  send: { alignItems: 'center', backgroundColor: colors.brand, borderRadius: 22, height: 44, justifyContent: 'center', width: 44 },
  sendOff: { opacity: 0.35 },
  error: { color: colors.danger, fontSize: 15 },
});
