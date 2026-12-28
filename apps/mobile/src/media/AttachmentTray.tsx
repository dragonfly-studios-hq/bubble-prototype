import { Image } from 'expo-image';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { colors } from '@/theme';
import { Icon } from '@/ui/Icon';
import { formatDuration, isVideoFile, remainingSlots } from './rules';
import type { UploadItem } from './useUploads';

/** What the tray needs of a file. Files not yet sent can use status 'ready' and no problem. */
export type TrayItem = Pick<UploadItem, 'key' | 'file' | 'status'> & { problem?: string | null };

type Props = {
  items: TrayItem[];
  onPick: () => void;
  /** Offers the camera as well, when set. */
  onCamera?: () => void;
  onRetry?: (key: string) => void;
  onRemove: (key: string) => void;
};

/** The files chosen for a post: a thumbnail each with its upload status, a way to remove it, and "Add" while there is room. */
export function AttachmentTray({ items, onPick, onCamera, onRetry, onRemove }: Props) {
  const slots = remainingSlots(items.length);
  return (
    <View style={styles.tray}>
      {items.map((item, index) => {
        const video = isVideoFile({ contentType: item.file.contentType });
        const noun = video ? 'video' : 'photo';
        return (
          <View key={item.key} style={styles.cell}>
            <View accessibilityLabel={`${noun} ${index + 1}, ${statusText(item)}`} accessible style={styles.thumb}>
              {video ? (
                <View style={styles.video}>
                  <Text style={styles.play}>▶</Text>
                  <Text style={styles.length}>{formatDuration(item.file.durationMs)}</Text>
                </View>
              ) : (
                <Image accessibilityIgnoresInvertColors contentFit="cover" source={{ uri: item.file.uri }} style={styles.fill} />
              )}
              {item.status !== 'ready' ? (
                <View style={[styles.cover, item.status === 'uploading' ? styles.busy : styles.bad]}>
                  <Text style={styles.status}>{item.status === 'uploading' ? 'Uploading…' : 'Failed'}</Text>
                </View>
              ) : null}
            </View>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`Remove ${noun} ${index + 1}`}
              hitSlop={8}
              onPress={() => onRemove(item.key)}
              style={styles.remove}>
              <Text style={styles.removeText}>✕</Text>
            </Pressable>
            {item.status === 'failed' && onRetry ? (
              <Pressable accessibilityRole="button" accessibilityLabel={`Retry ${noun} ${index + 1}`} onPress={() => onRetry(item.key)} style={styles.retry}>
                <Text style={styles.retryText}>Retry</Text>
              </Pressable>
            ) : null}
          </View>
        );
      })}
      {slots > 0 ? (
        <Pressable accessibilityRole="button" accessibilityLabel="Add photos or videos" onPress={onPick} style={styles.add}>
          <Text style={styles.addText}>＋</Text>
          <Text style={styles.addLabel}>{items.length === 0 ? 'Photo or video' : 'Add'}</Text>
        </Pressable>
      ) : null}
      {slots > 0 && onCamera ? (
        <Pressable accessibilityRole="button" accessibilityLabel="Take a photo" onPress={onCamera} style={styles.add}>
          <Icon name="camera" size={22} color={colors.ink} />
          <Text style={styles.addLabel}>Camera</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

export function statusText(item: Pick<TrayItem, 'status' | 'problem'>) {
  if (item.status === 'ready') return 'ready';
  if (item.status === 'uploading') return 'uploading';
  return item.problem ?? 'failed';
}

const styles = StyleSheet.create({
  tray: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  cell: { alignItems: 'center', gap: 4, width: 92 },
  thumb: { backgroundColor: colors.wash, borderRadius: 10, height: 92, overflow: 'hidden', width: 92 },
  fill: { flex: 1 },
  video: { alignItems: 'center', backgroundColor: colors.night, flex: 1, gap: 2, justifyContent: 'center' },
  play: { color: colors.onNight, fontSize: 22 },
  length: { color: colors.onNight, fontSize: 12, fontWeight: '600' },
  cover: { alignItems: 'center', bottom: 0, justifyContent: 'center', left: 0, position: 'absolute', right: 0, top: 0 },
  busy: { backgroundColor: 'rgba(0,0,0,0.45)' },
  bad: { backgroundColor: 'rgba(179,38,30,0.92)' },
  status: { color: colors.onNight, fontSize: 12, fontWeight: '600' },
  remove: { alignItems: 'center', backgroundColor: colors.night, borderRadius: 12, height: 24, justifyContent: 'center', position: 'absolute', right: -6, top: -6, width: 24 },
  removeText: { color: colors.onNight, fontSize: 12, fontWeight: '700' },
  retry: { minHeight: 32, justifyContent: 'center' },
  retryText: { color: colors.brand, fontSize: 14, fontWeight: '600' },
  add: { alignItems: 'center', borderColor: colors.edge, borderRadius: 10, borderStyle: 'dashed', borderWidth: 1.5, height: 92, justifyContent: 'center', width: 92 },
  addText: { color: colors.brand, fontSize: 24 },
  addLabel: { color: colors.brand, fontSize: 12, fontWeight: '600' },
});
