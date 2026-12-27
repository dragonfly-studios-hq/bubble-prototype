import { toBubbleError, type PlanCover } from '@bubble/shared';
import { Image } from 'expo-image';
import { randomUUID } from 'expo-crypto';
import { LinearGradient } from 'expo-linear-gradient';
import { useState } from 'react';
import { ActivityIndicator, Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { pickPhoto } from '@/media/pick';
import { transferFile } from '@/media/transfer';
import { useSignedUrls } from '@/media/useSignedUrls';
import { colors } from '@/theme';
import { Button } from '@/ui/Button';
import { Icon } from '@/ui/Icon';
import type { CoverStatus } from './useCovers';

type Props = {
  open: boolean;
  bubbleId: string;
  /** The cover now chosen for the plan, if any. */
  chosen: PlanCover | null;
  options: PlanCover[];
  status: CoverStatus;
  /** Enough has been written to make a picture from. */
  canMake: boolean;
  onMake(): void;
  /** Save the pick; null removes the cover. */
  onSave(cover: PlanCover | null): void;
  onClose(): void;
};

/** One picture, or a wash while it loads. */
export function CoverTile({ cover, selected, onPress, label }: { cover: PlanCover | null; selected?: boolean; onPress?: () => void; label: string }) {
  const { urls } = useSignedUrls(cover ? [cover.path] : []);
  const url = cover ? urls[cover.path] : undefined;
  return (
    <Pressable
      accessibilityLabel={label}
      accessibilityRole="button"
      accessibilityState={{ selected: !!selected, busy: !cover }}
      disabled={!cover || !onPress}
      onPress={onPress}
      style={[styles.tile, selected && styles.tileOn]}>
      <LinearGradient colors={['#e9defa', '#f3ecfb']} style={StyleSheet.absoluteFill} />
      {url && cover ? <Image accessibilityIgnoresInvertColors cachePolicy="disk" contentFit="cover" source={{ uri: url, cacheKey: cover.path }} style={StyleSheet.absoluteFill} /> : null}
      {!cover ? <ActivityIndicator color={colors.brand} /> : null}
      {selected ? (
        <View style={styles.check}>
          <Icon name="checkmark" size={14} color="#fff" />
        </View>
      ) : null}
    </Pressable>
  );
}

/** Pick one of the generated covers, make new ones, or use a photo of your own. */
export function CoverSheet({ open, ...rest }: Props) {
  return (
    <Modal animationType="slide" presentationStyle="pageSheet" visible={open} onRequestClose={rest.onClose}>
      {open ? <Form {...rest} /> : null}
    </Modal>
  );
}

function Form({ bubbleId, chosen, options, status, canMake, onMake, onSave, onClose }: Omit<Props, 'open'>) {
  const [picked, setPicked] = useState<PlanCover | null>(chosen);
  const [own, setOwn] = useState<PlanCover | null>(chosen && !options.some((o) => o.mediaId === chosen.mediaId) ? chosen : null);
  const [uploading, setUploading] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  async function upload() {
    setProblem(null);
    setUploading(true);
    try {
      const { files, problems } = await pickPhoto();
      if (problems[0]) setProblem(problems[0]);
      const file = files[0];
      if (!file) return;
      const reserved = await transferFile(bubbleId, file, randomUUID(), null, () => {});
      const cover = { mediaId: reserved.mediaId, path: reserved.path };
      setOwn(cover);
      setPicked(cover);
    } catch (error) {
      setProblem(toBubbleError(error).message || 'We couldn’t upload that photo. Try again.');
    } finally {
      setUploading(false);
    }
  }

  const loading = status === 'loading';
  const tiles: PlanCover[] = [...(own ? [own] : []), ...options];
  return (
    <SafeAreaView style={styles.screen}>
      <ScrollView contentContainerStyle={styles.body} keyboardShouldPersistTaps="handled">
        <Text accessibilityRole="header" style={styles.title}>
          Choose a cover
        </Text>
        {tiles.map((cover, index) => (
          <CoverTile
            key={cover.mediaId}
            cover={cover}
            label={cover === own ? 'Your photo' : `Cover option ${index + 1 - (own ? 1 : 0)}`}
            selected={picked?.mediaId === cover.mediaId}
            onPress={() => setPicked(cover)}
          />
        ))}
        {loading ? [0, 1, 2].map((n) => <CoverTile key={`loading-${n}`} cover={null} label="Making a cover" />) : null}
        {status === 'unavailable' ? <Text style={styles.quiet}>Covers can’t be made yet. You can use a photo of your own.</Text> : null}
        {status === 'failed' ? <Text style={styles.quiet}>We couldn’t make covers just now. Try again, or use a photo of your own.</Text> : null}
        {status === 'idle' && !canMake ? <Text style={styles.quiet}>Describe your plan first and covers appear here. Or use a photo of your own.</Text> : null}
        {problem ? (
          <Text accessibilityRole="alert" style={styles.error}>
            {problem}
          </Text>
        ) : null}
      </ScrollView>
      <View style={styles.footer}>
        <Button label="Use this cover" disabled={!picked || loading || uploading} onPress={() => onSave(picked)} />
        {status !== 'unavailable' ? <Button label={options.length > 0 ? 'Make new covers' : 'Make covers'} variant="quiet" disabled={!canMake || loading} onPress={onMake} /> : null}
        <Button label="Choose your own photo" variant="quiet" busy={uploading} onPress={upload} />
        {chosen ? <Button label="Remove cover" variant="danger" onPress={() => onSave(null)} /> : null}
        <Button label="Cancel" variant="plain" onPress={onClose} />
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { backgroundColor: colors.canvas, flex: 1 },
  body: { gap: 14, padding: 20 },
  footer: { borderTopColor: colors.edge, borderTopWidth: StyleSheet.hairlineWidth, gap: 4, paddingHorizontal: 20, paddingTop: 10 },
  title: { color: colors.ink, fontSize: 22, fontWeight: '700' },
  tile: { alignItems: 'center', aspectRatio: 16 / 10, borderColor: 'transparent', borderRadius: 20, borderWidth: 3, justifyContent: 'center', overflow: 'hidden', width: '100%' },
  tileOn: { borderColor: colors.ink },
  check: { alignItems: 'center', backgroundColor: colors.ink, borderRadius: 13, height: 26, justifyContent: 'center', position: 'absolute', right: 10, top: 10, width: 26 },
  quiet: { color: colors.quiet, fontSize: 15 },
  error: { color: colors.danger, fontSize: 15 },
});
