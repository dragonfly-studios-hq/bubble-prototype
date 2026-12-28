import type { Attachment } from '@bubble/shared';
import { File, Paths } from 'expo-file-system';
import { Share } from 'react-native';

import { isVideoFile } from '@/media/rules';
import { signedUrls } from '@/media/useSignedUrls';

/** Opens the phone's own share sheet with the full file, which has "Save Image" in it. */
export async function shareFile(item: Attachment) {
  const kind = isVideoFile(item) ? 'mp4' : item.contentType === 'image/jpeg' ? 'jpg' : item.contentType.split('/')[1];
  const target = new File(Paths.cache, `${item.id}.${kind}`);
  if (!target.exists) {
    const url = (await signedUrls([item.path]))[item.path];
    if (!url) throw new Error('No link');
    await File.downloadFileAsync(url, target, { idempotent: true });
  }
  await Share.share({ url: target.uri });
}
