import type { Attachment } from '@bubble/shared';
import { File, Paths } from 'expo-file-system';
import { Image } from 'expo-image';
import { useVideoPlayer, VideoView } from 'expo-video';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { signedUrls } from './useSignedUrls';
import { isVideoFile } from './rules';

type Props = {
  attachments: Attachment[];
  index: number | null;
  urls: Record<string, string>;
  onClose: () => void;
  onIndex: (index: number) => void;
};

/** Full-screen view of one file, with previous/next when a post has several. */
export function MediaViewer({ attachments, index, urls, onClose, onIndex }: Props) {
  const item = index === null ? null : attachments[index];
  return (
    <Modal animationType="fade" onRequestClose={onClose} presentationStyle="fullScreen" visible={!!item}>
      <SafeAreaView style={styles.screen}>
        <View style={styles.bar}>
          <Text style={styles.count}>{index === null ? '' : `${index + 1} of ${attachments.length}`}</Text>
          <Pressable accessibilityRole="button" accessibilityLabel="Close" hitSlop={12} onPress={onClose} style={styles.close}>
            <Text style={styles.closeText}>Close</Text>
          </Pressable>
        </View>
        <View style={styles.stage}>
          {item ? (
            isVideoFile(item) ? (
              <VideoStage key={item.id} item={item} />
            ) : urls[item.path] ? (
              <Image
                accessibilityLabel="Photo"
                cachePolicy="disk"
                contentFit="contain"
                source={{ uri: urls[item.path], cacheKey: item.path }}
                style={styles.fill}
              />
            ) : (
              <Text style={styles.note}>This photo isn’t available right now.</Text>
            )
          ) : null}
        </View>
        {index !== null && attachments.length > 1 ? (
          <View style={styles.nav}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Previous"
              accessibilityState={{ disabled: index === 0 }}
              disabled={index === 0}
              onPress={() => onIndex(index - 1)}
              style={[styles.step, index === 0 && styles.off]}>
              <Text style={styles.stepText}>‹ Previous</Text>
            </Pressable>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Next"
              accessibilityState={{ disabled: index === attachments.length - 1 }}
              disabled={index === attachments.length - 1}
              onPress={() => onIndex(index + 1)}
              style={[styles.step, index === attachments.length - 1 && styles.off]}>
              <Text style={styles.stepText}>Next ›</Text>
            </Pressable>
          </View>
        ) : null}
      </SafeAreaView>
    </Modal>
  );
}

/**
 * Videos are saved to the cache before playing. A signed link only lives a minute, which is too short to
 * stream a whole clip or scrub through it, and a saved copy also replays without another download.
 */
export function VideoStage({ item }: { item: Attachment }) {
  const [uri, setUri] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let live = true;
    const target = new File(Paths.cache, `${item.id}.mp4`);
    const ready = target.exists
      ? Promise.resolve(target.uri)
      : signedUrls([item.path]).then(async (found) => {
          const url = found[item.path];
          if (!url) throw new Error('No link');
          return (await File.downloadFileAsync(url, target, { idempotent: true })).uri;
        });
    ready.then((value) => live && setUri(value)).catch(() => live && setFailed(true));
    return () => {
      live = false;
    };
  }, [item.id, item.path]);

  if (failed) return <Text style={styles.note}>This video isn’t available right now.</Text>;
  if (!uri) return <ActivityIndicator accessibilityLabel="Loading video" color="#fff" />;
  return <Player uri={uri} />;
}

function Player({ uri }: { uri: string }) {
  const player = useVideoPlayer(uri, (instance) => {
    instance.play();
  });
  return <VideoView contentFit="contain" nativeControls player={player} style={styles.fill} />;
}

const styles = StyleSheet.create({
  screen: { backgroundColor: '#000', flex: 1 },
  bar: { alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between', paddingHorizontal: 16, paddingVertical: 8 },
  count: { color: '#fff', fontSize: 15 },
  close: { minHeight: 44, justifyContent: 'center' },
  closeText: { color: '#fff', fontSize: 17, fontWeight: '600' },
  stage: { alignItems: 'center', flex: 1, justifyContent: 'center' },
  fill: { height: '100%', width: '100%' },
  note: { color: '#fff', fontSize: 16, paddingHorizontal: 24, textAlign: 'center' },
  nav: { flexDirection: 'row', justifyContent: 'space-between', paddingHorizontal: 16 },
  step: { minHeight: 44, justifyContent: 'center', paddingHorizontal: 8 },
  stepText: { color: '#fff', fontSize: 17 },
  off: { opacity: 0.35 },
});
