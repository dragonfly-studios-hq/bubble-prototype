import type { UploadReservation } from '@bubble/shared';
import { randomUUID } from 'expo-crypto';

import type { PreparedFile } from '@/media/rules';
import { transferFile } from '@/media/transfer';

const AT_ONCE = 3;
type Sent = { requestId: string; reservation: UploadReservation | null; ready: boolean };
/** How far each file got, so trying again picks up where it stopped and nothing is sent twice. */
const sent = new WeakMap<PreparedFile, Sent>();

/** Uploads files to a bubble and returns their ids in the same order. Throws the first problem once the rest have settled. */
export async function uploadAll(bubbleId: string, files: PreparedFile[]): Promise<string[]> {
  const queue = [...files];
  let trouble: unknown = null;
  const worker = async () => {
    for (let file = queue.shift(); file; file = queue.shift()) {
      const mine = sent.get(file) ?? { requestId: randomUUID(), reservation: null, ready: false };
      sent.set(file, mine);
      if (mine.ready) continue;
      try {
        await transferFile(bubbleId, file, mine.requestId, mine.reservation, (reservation) => (mine.reservation = reservation));
        mine.ready = true;
      } catch (error) {
        trouble ??= error;
      }
    }
  };
  await Promise.all(Array.from({ length: AT_ONCE }, worker));
  if (trouble) throw trouble;
  return files.map((file) => sent.get(file)!.reservation!.mediaId);
}
