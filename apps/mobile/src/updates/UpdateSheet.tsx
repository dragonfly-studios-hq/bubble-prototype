import type { Bubble, ChatMessage } from '@bubble/shared';
import { useEffect, useRef, useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';

import { ratingCue } from '@/compose/title';
import { api, planAssist } from '@/lib/supabase';
import { categoryLabel } from '@/list/rules';
import type { Theme } from '@/looks/looks';
import { AttachmentTray } from '@/media/AttachmentTray';
import { pickFiles } from '@/media/pick';
import { remainingSlots, type PreparedFile } from '@/media/rules';
import { FileFailure, useDraftFiles } from '@/media/useDraftFiles';
import { colors } from '@/theme';
import { Button } from '@/ui/Button';
import { Icon } from '@/ui/Icon';
import { useAction } from '@/ui/useAction';
import { useRequestId } from '@/ui/useRequestId';
import type { Draft } from './draft';
import { KINDS, kindOf, listFor, type UpdateType } from './kinds';
import { RatingSlider } from './RatingSlider';

type Props = {
  bubble: Bubble;
  theme: Theme;
  /** What was being typed, and how the phone read it. */
  text: string;
  from: Draft;
  /** Photos already added to the message. */
  files: PreparedFile[];
  onClose(): void;
  onMade(message: ChatMessage): void;
};

/** The card, filled in from what you typed. Everything on it can be changed before anyone sees it. */
export function UpdateSheet({ bubble, theme, text, from, files, onClose, onMade }: Props) {
  const action = useAction();
  const { files: photos, add, remove, uploadTo } = useDraftFiles();
  const [type, setType] = useState<UpdateType>(from.type);
  const [title, setTitle] = useState(from.title);
  const [body, setBody] = useState(from.body);
  const [rating, setRating] = useState<number | null>(() => ratingCue(text));
  const [problem, setProblem] = useState<string | null>(null);
  const touched = useRef(false);
  const request = useRequestId([type, title, body, rating, photos.map((photo) => photo.key)].join('|'));

  // A language model reads the message properly when there is one. It never writes over what the person has changed.
  useEffect(() => {
    let live = true;
    add(files);
    void (async () => {
      try {
        const card = await planAssist.readUpdate(text);
        if (!live || !card || card.type === 'ask' || touched.current) return;
        setType(card.type);
        setTitle(card.title);
        setBody(card.body);
      } catch {
        // The phone's own reading is already on the card.
      }
    })();
    return () => {
      live = false;
    };
    // Once, for the message the sheet was opened with.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const change =
    <T,>(set: (value: T) => void) =>
    (value: T) => {
      touched.current = true;
      set(value);
    };

  async function choose() {
    setProblem(null);
    try {
      const picked = await pickFiles(remainingSlots(photos.length));
      add(picked.files);
      setProblem(picked.problems[0] ?? null);
    } catch {
      setProblem('We couldn’t open your photos. Check that bubbled can access them in Settings.');
    }
  }

  const share = () =>
    void action.run(async () => {
      try {
        const mediaIds = await uploadTo(bubble.id, bubble.id);
        onMade(await api.shareUpdate({ bubbleId: bubble.id, type, title, body, rating, mediaIds, requestId: request.id }));
      } catch (error) {
        throw error instanceof FileFailure ? error.reason : error;
      }
    });

  const area = listFor(type);
  const listed = area !== 'other' ? `Goes on the List under ${categoryLabel(area)}.` : rating ? 'Goes on the List.' : null;
  const where = [listed, photos.length > 0 ? 'Photos join the albums.' : null].filter(Boolean).join(' ');
  const shown = problem ?? action.problem;
  return (
    <Modal animationType="slide" onRequestClose={onClose} presentationStyle="pageSheet" visible>
      <View style={styles.page}>
        <View style={styles.bar}>
          <Text accessibilityRole="header" style={styles.heading}>
            Spill the tea
          </Text>
          <Pressable accessibilityRole="button" accessibilityLabel="Close" hitSlop={10} onPress={onClose} style={styles.close}>
            <Icon name="xmark" size={16} color={colors.ink} />
          </Pressable>
        </View>
        <ScrollView automaticallyAdjustKeyboardInsets contentContainerStyle={styles.body} keyboardDismissMode="interactive" keyboardShouldPersistTaps="handled">
          <View>
            <ScrollView accessibilityLabel="What kind of thing" accessibilityRole="radiogroup" contentContainerStyle={styles.kinds} horizontal keyboardShouldPersistTaps="handled" showsHorizontalScrollIndicator={false} style={styles.strip}>
              {/* What it was read as comes first, so the choice is in view without scrolling. */}
              {[kindOf(from.type), ...KINDS.filter((kind) => kind.key !== from.type)].map((kind) => {
                const on = kind.key === type;
                return (
                  <Pressable
                    key={kind.key}
                    accessibilityRole="radio"
                    accessibilityLabel={kind.verb}
                    accessibilityState={{ selected: on }}
                    onPress={() => change(setType)(kind.key)}
                    style={[styles.kind, on && styles.kindOn]}>
                    <Icon name={kind.icon} size={16} color={on ? colors.ink : colors.quiet} />
                    {on ? <Text style={styles.verb}>{kind.verb}</Text> : null}
                  </Pressable>
                );
              })}
            </ScrollView>
            <TextInput
              accessibilityLabel="What it was"
              maxLength={80}
              multiline
              onChangeText={(value) => change(setTitle)(value.replace(/\n/g, ' '))}
              placeholder="What was it?"
              placeholderTextColor={colors.quiet}
              style={styles.title}
              submitBehavior="blurAndSubmit"
              value={title}
            />
            <TextInput
              accessibilityLabel="Details"
              maxLength={500}
              multiline
              onChangeText={change(setBody)}
              placeholder="Add a few details"
              placeholderTextColor={colors.quiet}
              style={styles.details}
              value={body}
            />
          </View>
          <AttachmentTray items={photos.map((photo) => ({ ...photo, status: 'ready' as const }))} onPick={() => void choose()} onRemove={remove} />
          <RatingSlider onChange={change(setRating)} theme={theme} value={rating} />
          {shown ? (
            <Text accessibilityRole="alert" style={styles.error}>
              {shown}
            </Text>
          ) : null}
          <View style={styles.send}>
            <Button busy={action.busy} disabled={title.trim() === ''} label="Spill it" onPress={share} />
            {where ? <Text style={styles.where}>{where}</Text> : null}
          </View>
        </ScrollView>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  page: { backgroundColor: colors.canvas, flex: 1 },
  bar: { alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between', paddingHorizontal: 20, paddingTop: 18 },
  heading: { color: colors.ink, fontSize: 17, fontWeight: '600' },
  close: { alignItems: 'center', height: 44, justifyContent: 'center', width: 32 },
  body: { gap: 26, padding: 20, paddingBottom: 40, paddingTop: 10 },
  strip: { marginHorizontal: -20 },
  kinds: { gap: 6, paddingHorizontal: 20 },
  kind: { alignItems: 'center', borderRadius: 18, flexDirection: 'row', gap: 7, height: 36, justifyContent: 'center', minWidth: 40, paddingHorizontal: 11 },
  kindOn: { backgroundColor: colors.wash },
  verb: { color: colors.ink, fontSize: 15, fontWeight: '600' },
  title: { color: colors.ink, fontSize: 30, fontWeight: '700', letterSpacing: -0.6, paddingBottom: 4, paddingTop: 16 },
  details: { color: colors.ink, fontSize: 17, lineHeight: 23, minHeight: 48, paddingTop: 4, textAlignVertical: 'top' },
  send: { gap: 10 },
  where: { color: colors.quiet, fontSize: 14, textAlign: 'center' },
  error: { color: colors.danger, fontSize: 15 },
});
