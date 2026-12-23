import { toBubbleError, type UploadReservation } from '@bubble/shared';
import { randomUUID } from 'expo-crypto';
import { useCallback, useState } from 'react';

import { api, media } from '@/lib/supabase';
import type { PreparedFile } from './rules';

export type UploadStatus = 'uploading' | 'ready' | 'failed' | 'rejected';

export type UploadItem = {
  key: string;
  file: PreparedFile;
  status: UploadStatus;
  /** Why it failed. A failed file can be retried; a rejected one was refused by the server and must be replaced. */
  problem: string | null;
  requestId: string;
  reservation: UploadReservation | null;
};

/** Where the files are going: a bubble's post, or a direct conversation with one person. */
export type UploadTarget = string | { recipientId: string };

/**
 * Files chosen for a post or message. Each one uploads as soon as it is picked: reserve a slot, send the bytes, then ask the
 * server to verify them. Retrying reuses the reservation, so a file that already arrived is not sent twice.
 */
export function useUploads(target: UploadTarget) {
  const bubbleId = typeof target === 'string' ? target : null;
  const recipientId = typeof target === 'string' ? null : target.recipientId;
  const [items, setItems] = useState<UploadItem[]>([]);

  const patch = useCallback((key: string, change: Partial<UploadItem>) => {
    setItems((current) => current.map((item) => (item.key === key ? { ...item, ...change } : item)));
  }, []);

  const send = useCallback(
    async (item: UploadItem) => {
      patch(item.key, { status: 'uploading', problem: null });
      let reservation = item.reservation;
      try {
        const details = {
          contentType: item.file.contentType,
          byteSize: item.file.byteSize,
          durationMs: item.file.durationMs,
          width: item.file.width,
          height: item.file.height,
          requestId: item.requestId,
        };
        reservation ??= recipientId
          ? await api.beginDmUpload({ recipientId, ...details })
          : await api.beginUpload({ bubbleId: bubbleId!, ...details });
        patch(item.key, { reservation });
        const bytes = await (await fetch(item.file.uri)).arrayBuffer();
        await media.uploadFile(reservation.path, bytes, item.file.contentType);
        await media.finishUpload(reservation.mediaId);
        patch(item.key, { status: 'ready' });
      } catch (error) {
        const failure = toBubbleError(error);
        // The server deletes a file it refuses, so only a different file can succeed.
        patch(item.key, { status: failure.code === 'invalid_input' ? 'rejected' : 'failed', problem: failure.message });
      }
    },
    [bubbleId, recipientId, patch],
  );

  const add = useCallback(
    (files: PreparedFile[]) => {
      const added = files.map<UploadItem>((file) => ({
        key: randomUUID(),
        file,
        status: 'uploading',
        problem: null,
        requestId: randomUUID(),
        reservation: null,
      }));
      setItems((current) => [...current, ...added]);
      for (const item of added) void send(item);
    },
    [send],
  );

  const retry = useCallback(
    (key: string) => {
      const item = items.find((candidate) => candidate.key === key);
      if (item && item.status === 'failed') void send(item);
    },
    [items, send],
  );

  const remove = useCallback((key: string) => setItems((current) => current.filter((item) => item.key !== key)), []);

  const mediaIds = items.flatMap((item) => (item.status === 'ready' && item.reservation ? [item.reservation.mediaId] : []));
  return {
    items,
    add,
    retry,
    remove,
    mediaIds,
    uploading: items.some((item) => item.status === 'uploading'),
    stuck: items.some((item) => item.status === 'failed' || item.status === 'rejected'),
  };
}
