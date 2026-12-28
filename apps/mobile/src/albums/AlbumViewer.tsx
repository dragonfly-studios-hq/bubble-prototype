import type { AlbumFile } from '@bubble/shared';
import { Image } from 'expo-image';
import { useState } from 'react';
import { ActionSheetIOS, FlatList, Modal, Pressable, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { SafeAreaProvider, useSafeAreaInsets } from 'react-native-safe-area-context';

import { VideoStage } from '@/media/MediaViewer';
import { isVideoFile } from '@/media/rules';
import { useSignedUrls } from '@/media/useSignedUrls';
import { CoverIcon } from '@/ui/CoverIcon';
import { Icon } from '@/ui/Icon';
import { shareFile } from './save';

type Props = {
  files: AlbumFile[];
  /** The file it opens on, or null while it is closed. */
  openId: string | null;
  userId: string;
  busy: boolean;
  onPick(file: AlbumFile): void;
  onRemove(file: AlbumFile): void;
  onReport(file: AlbumFile): void;
  onClose(): void;
};

/** An album one photo at a time. Swipe through, and choose the one that sums up the night. */
export function AlbumViewer(props: Props) {
  return (
    <Modal animationType="fade" onRequestClose={props.onClose} presentationStyle="fullScreen" visible={props.openId !== null}>
      <SafeAreaProvider>{props.openId !== null ? <Pages {...props} openId={props.openId} /> : null}</SafeAreaProvider>
    </Modal>
  );
}

function Pages({ files, openId, userId, busy, onPick, onRemove, onReport, onClose }: Props & { openId: string }) {
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const [start] = useState(() => Math.max(0, files.findIndex((file) => file.id === openId)));
  const [index, setIndex] = useState(start);
  const [problem, setProblem] = useState<string | null>(null);
  const at = Math.min(index, files.length - 1);
  // Only this one and the ones beside it are fetched.
  const { urls } = useSignedUrls(files.slice(Math.max(0, at - 1), at + 2).map((file) => file.path));
  const file = files[at];
  if (!file) return null;
  const mine = file.by.userId === userId;

  const more = () => {
    const options = [...(file.canRemove ? [{ label: 'Remove', run: () => onRemove(file) }] : []), ...(mine ? [] : [{ label: 'Report', run: () => onReport(file) }])];
    ActionSheetIOS.showActionSheetWithOptions({ options: [...options.map((o) => o.label), 'Cancel'], cancelButtonIndex: options.length, destructiveButtonIndex: 0 }, (chosen) => options[chosen]?.run());
  };
  const save = () => {
    setProblem(null);
    shareFile(file).catch(() => setProblem('That didn’t download. Try again.'));
  };

  return (
    <View style={styles.page}>
      <FlatList
        horizontal
        pagingEnabled
        data={files}
        keyExtractor={(item) => item.id}
        initialScrollIndex={start}
        getItemLayout={(_, i) => ({ index: i, length: width, offset: width * i })}
        initialNumToRender={1}
        windowSize={3}
        showsHorizontalScrollIndicator={false}
        onMomentumScrollEnd={({ nativeEvent }) => {
          setIndex(Math.max(0, Math.min(files.length - 1, Math.round(nativeEvent.contentOffset.x / width))));
          setProblem(null);
        }}
        renderItem={({ item, index: i }) => (
          <View style={[styles.stage, { width }, isVideoFile(item) && { paddingBottom: insets.bottom + 110, paddingTop: insets.top + 56 }]}>
            {isVideoFile(item) ? (
              i === at ? <VideoStage item={item} /> : null
            ) : urls[item.path] ? (
              <Image accessibilityLabel={`Photo ${i + 1} of ${files.length}, from ${item.by.displayName}`} cachePolicy="disk" contentFit="contain" source={{ uri: urls[item.path], cacheKey: item.path }} style={styles.fill} />
            ) : null}
          </View>
        )}
      />
      <View style={[styles.bar, { top: insets.top + 6 }]}>
        <CoverIcon icon="xmark" label="Close" onPress={onClose} />
        <Text style={styles.count}>
          {at + 1} of {files.length}
        </Text>
        <CoverIcon icon="ellipsis" label="More" onPress={more} />
      </View>
      <View style={[styles.foot, { paddingBottom: insets.bottom + 10 }]}>
        {problem ? (
          <Text accessibilityRole="alert" style={styles.problem}>
            {problem}
          </Text>
        ) : null}
        <Text style={styles.by}>
          {mine ? 'You' : file.by.displayName}
          {file.picks > 0 ? <Text style={styles.picks}> · {file.picks === 1 ? '1 pick' : `${file.picks} picks`}</Text> : null}
        </Text>
        <View style={styles.row}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={file.picked ? 'Your photo of the night. Take it back' : 'Make it your photo of the night'}
            accessibilityState={{ selected: file.picked, disabled: busy }}
            disabled={busy}
            onPress={() => onPick(file)}
            style={({ pressed }) => [styles.pick, file.picked && styles.picked, pressed && styles.pressed]}>
            <Icon name={file.picked ? 'star.fill' : 'star'} size={18} color={file.picked ? '#0e0b11' : '#ffffff'} />
            <Text style={[styles.pickText, file.picked && styles.pickedText]}>{file.picked ? 'Your photo of the night' : 'Photo of the night'}</Text>
          </Pressable>
          <CoverIcon icon="square.and.arrow.up" label="Save or share" onPress={save} />
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  page: { backgroundColor: '#000000', flex: 1 },
  stage: { alignItems: 'center', justifyContent: 'center' },
  fill: { height: '100%', width: '100%' },
  bar: { alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between', left: 14, position: 'absolute', right: 14 },
  count: { color: '#ffffff', fontSize: 15, fontWeight: '600' },
  foot: { backgroundColor: 'rgba(0,0,0,0.55)', bottom: 0, gap: 10, left: 0, paddingHorizontal: 18, paddingTop: 12, position: 'absolute', right: 0 },
  by: { color: '#ffffff', fontSize: 17, fontWeight: '700' },
  picks: { color: 'rgba(255,255,255,0.8)', fontWeight: '400' },
  row: { alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between' },
  pick: { alignItems: 'center', backgroundColor: 'rgba(255,255,255,0.18)', borderRadius: 22, flexDirection: 'row', gap: 8, minHeight: 44, paddingHorizontal: 18 },
  picked: { backgroundColor: '#ffffff' },
  pickText: { color: '#ffffff', fontSize: 16, fontWeight: '600' },
  pickedText: { color: '#0e0b11' },
  pressed: { opacity: 0.7 },
  problem: { color: '#ffffff', fontSize: 15, fontWeight: '600' },
});
