import type { UploadReservation } from '@bubble/shared';

import { api, media } from '@/lib/supabase';
import type { PreparedFile } from './rules';

/** Where a file is going: a bubble's post, or a direct conversation with one person. */
export type UploadTarget = string | { recipientId: string };

/**
 * Sends one file: reserve a slot, send the bytes, then ask the server to verify them. Pass the reservation from an
 * earlier attempt to skip straight to sending, so a file that already arrived is not reserved twice.
 */
export async function transferFile(
  target: UploadTarget,
  file: PreparedFile,
  requestId: string,
  reservation: UploadReservation | null,
  onReserved: (reservation: UploadReservation) => void,
): Promise<UploadReservation> {
  const details = {
    contentType: file.contentType,
    byteSize: file.byteSize,
    durationMs: file.durationMs,
    width: file.width,
    height: file.height,
    requestId,
  };
  const reserved =
    reservation ??
    (typeof target === 'string'
      ? await api.beginUpload({ bubbleId: target, ...details })
      : await api.beginDmUpload({ recipientId: target.recipientId, ...details }));
  onReserved(reserved);
  const bytes = await (await fetch(file.uri)).arrayBuffer();
  await media.uploadFile(reserved.path, bytes, file.contentType);
  await media.finishUpload(reserved.mediaId);
  return reserved;
}
