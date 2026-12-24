import type { UploadReservation } from '@bubble/shared';
import { randomUUID } from 'expo-crypto';
import { useCallback, useRef, useState } from 'react';

import type { PreparedFile } from './rules';
import { transferFile, type UploadTarget } from './transfer';

export type DraftFile = { key: string; file: PreparedFile };

type Sent = { requestId: string; reservation: UploadReservation | null; done: boolean };

/**
 * Files chosen for a post that may go to several places. Nothing is sent until you post: each place gets its own
 * copy of every file, so deleting one copy, or leaving that bubble, never touches the others. `uploadTo` is safe to
 * call again after a failure; files that already arrived for that place are not sent twice.
 */
export function useDraftFiles() {
  const [files, setFiles] = useState<DraftFile[]>([]);
  const sent = useRef(new Map<string, Sent>());

  const add = useCallback((picked: PreparedFile[]) => {
    setFiles((current) => [...current, ...picked.map((file) => ({ key: randomUUID(), file }))]);
  }, []);

  const remove = useCallback((key: string) => {
    setFiles((current) => current.filter((draft) => draft.key !== key));
    for (const id of [...sent.current.keys()]) if (id.endsWith(`|${key}`)) sent.current.delete(id);
  }, []);

  /** Uploads every file to one place and returns their media ids in order. `place` names that place, for retries. */
  const uploadTo = useCallback(
    async (target: UploadTarget, place: string) => {
      const ids: string[] = [];
      for (const draft of files) {
        const id = `${place}|${draft.key}`;
        const entry = sent.current.get(id) ?? { requestId: randomUUID(), reservation: null, done: false };
        sent.current.set(id, entry);
        if (!entry.done) {
          try {
            entry.reservation = await transferFile(target, draft.file, entry.requestId, entry.reservation, (r) => (entry.reservation = r));
          } catch (error) {
            throw new FileFailure(draft.key, error);
          }
          entry.done = true;
        }
        ids.push(entry.reservation!.mediaId);
      }
      return ids;
    },
    [files],
  );

  return { files, add, remove, uploadTo };
}

/** Which file an upload failed on, so the screen can drop a file the server refused. */
export class FileFailure extends Error {
  constructor(
    readonly fileKey: string,
    readonly reason: unknown,
  ) {
    super('A file did not upload.');
  }
}
