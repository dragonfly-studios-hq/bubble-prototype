import { toBubbleError, type Contact, type BubbleTheme } from '@bubble/shared';

import { api } from '@/lib/supabase';
import type { PreparedFile } from '@/media/rules';
import { transferFile } from '@/media/transfer';

export type Failed = { person: Contact; message: string };
export type Sent = { invited: number; failed: Failed[] };

/** The cover a host has picked for the new bubble: one of its colors, or a photo from their library. */
export type CoverChoice = { kind: 'theme'; theme: BubbleTheme } | { kind: 'photo'; file: PreparedFile };

// Someone who already has the invitation, or is already in, needs no second attempt.
const alreadyDone = (code: string) => code === 'already_invited' || code === 'already_member';

/** Sets the bubble's cover. A photo is uploaded first. Throws with a message for the person if either step fails. */
export async function setCover(bubbleId: string, cover: CoverChoice, requestId: string): Promise<void> {
  if (cover.kind === 'theme') {
    await api.setBubbleLook({ bubbleId, theme: cover.theme, nameStyle: 'clean', grain: false, cover: null, photoId: undefined, backdrop: null });
    return;
  }
  const upload = await transferFile(bubbleId, cover.file, requestId, null, () => undefined);
  await api.setBubbleLook({ bubbleId, theme: null, nameStyle: 'clean', grain: false, cover: 'photo', photoId: upload.mediaId, backdrop: null });
}

export const problemOf = (error: unknown) => toBubbleError(error).message;

/** Invites each person. Every one reports on its own, so a failure never undoes the rest. */
export async function inviteAll(bubbleId: string, people: Contact[]): Promise<Sent> {
  const failed: Failed[] = [];
  let invited = 0;
  for (const person of people) {
    try {
      await api.inviteConnection(bubbleId, person.userId);
      invited += 1;
    } catch (error) {
      const failure = toBubbleError(error);
      if (alreadyDone(failure.code)) invited += 1;
      else failed.push({ person, message: failure.message });
    }
  }
  return { invited, failed };
}
