import { toBubbleError, type UploadReservation } from '@bubble/shared';
import { randomUUID } from 'expo-crypto';
import { useCallback, useState } from 'react';

import type { PreparedFile } from './rules';
import { transferFile, type UploadTarget } from './transfer';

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
      try {
        const where = recipientId ? { recipientId } : bubbleId!;
        await transferFile(where, item.file, item.requestId, item.reservation, (reservation) => patch(item.key, { reservation }));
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
