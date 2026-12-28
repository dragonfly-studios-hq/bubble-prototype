import { toBubbleError, type UploadReservation } from '@bubble/shared';
import { randomUUID } from 'expo-crypto';
import { useRef, useState } from 'react';

import { api } from '@/lib/supabase';
import { pickFiles } from '@/media/pick';
import type { PreparedFile } from '@/media/rules';
import { transferFile } from '@/media/transfer';
import { albumSlots } from './rules';

type Waiting = { file: PreparedFile; requestId: string; reservation: UploadReservation | null; ready: boolean };

const AT_ONCE = 3;

/**
 * Puts photos and videos in an album in one step: choose them and they go in. Whatever doesn't make it is kept, so
 * trying again sends only those, and never twice.
 */
export function useAddToAlbum(eventId: string, bubbleId: string | undefined, onAdded: () => Promise<void>) {
  const waiting = useRef<Waiting[]>([]);
  const batch = useRef({ ids: '', requestId: '' });
  const [progress, setProgress] = useState<{ sent: number; total: number } | null>(null);
  const [left, setLeft] = useState(0);
  const [problem, setProblem] = useState<string | null>(null);

  async function send() {
    if (!bubbleId || waiting.current.length === 0) return;
    const all = waiting.current;
    const queue = all.filter((item) => !item.ready);
    let sent = all.length - queue.length;
    let trouble: string | null = null;
    const refused = new Set<Waiting>();
    setProblem(null);
    setProgress({ sent, total: all.length });
    const worker = async () => {
      for (let item = queue.shift(); item; item = queue.shift()) {
        const mine = item;
        try {
          await transferFile(bubbleId, mine.file, mine.requestId, mine.reservation, (reservation) => (mine.reservation = reservation));
          mine.ready = true;
          sent += 1;
          setProgress({ sent, total: all.length });
        } catch (error) {
          const failure = toBubbleError(error);
          trouble = failure.message;
          // The server deletes a file it refuses, so trying the same one again can't work.
          if (failure.code === 'invalid_input') refused.add(mine);
        }
      }
    };
    await Promise.all(Array.from({ length: AT_ONCE }, worker));
    const ready = all.filter((item) => item.ready);
    let rest = all.filter((item) => !refused.has(item));
    if (ready.length > 0) {
      const mediaIds = ready.map((item) => item.reservation!.mediaId);
      const ids = mediaIds.join(',');
      if (batch.current.ids !== ids) batch.current = { ids, requestId: randomUUID() };
      try {
        await api.addEventMedia({ eventId, mediaIds, requestId: batch.current.requestId });
        rest = rest.filter((item) => !item.ready);
        await onAdded();
      } catch (error) {
        trouble = toBubbleError(error).message;
      }
    }
    waiting.current = rest;
    setLeft(rest.length);
    setProblem(trouble);
    setProgress(null);
  }

  async function choose(used: number) {
    setProblem(null);
    let skipped: string | null = null;
    try {
      const picked = await pickFiles(Math.max(0, albumSlots(used) - waiting.current.length));
      skipped = picked.problems[0] ?? null;
      waiting.current = [...waiting.current, ...picked.files.map((file) => ({ file, requestId: randomUUID(), reservation: null, ready: false }))];
      if (picked.files.length > 0) await send();
    } catch {
      setProblem('We couldn’t open your photos. Check that bubbled can access them in Settings.');
      return;
    }
    if (skipped) setProblem((current) => current ?? skipped);
  }

  function drop() {
    waiting.current = [];
    setLeft(0);
    setProblem(null);
  }

  return { choose, retry: send, drop, progress, left, problem };
}
