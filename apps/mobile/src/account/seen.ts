import * as SecureStore from 'expo-secure-store';

// Small flags kept on this phone, one set per person, so a shared phone tells each of them apart.
// Keys may only hold letters, digits, dots, dashes and underscores.
const keyOf = (userId: string, what: string) => `bubbled.${what}.${userId}`;
const LIMIT = 200;

export async function tourSeen(userId: string): Promise<boolean> {
  try {
    return (await SecureStore.getItemAsync(keyOf(userId, 'tour'))) === '1';
  } catch {
    return true;
  }
}

export async function markTourSeen(userId: string): Promise<void> {
  try {
    await SecureStore.setItemAsync(keyOf(userId, 'tour'), '1');
  } catch {
    // The tour may show once more; nothing is lost.
  }
}

/** Invitations this person has already been shown as cards, whether they joined or skipped. */
export async function seenInvitations(userId: string): Promise<Set<string>> {
  try {
    const raw = await SecureStore.getItemAsync(keyOf(userId, 'invites'));
    const ids: unknown = raw ? JSON.parse(raw) : [];
    return new Set(Array.isArray(ids) ? ids.filter((id): id is string => typeof id === 'string') : []);
  } catch {
    return new Set();
  }
}

export async function markInvitationsSeen(userId: string, ids: string[]): Promise<void> {
  if (ids.length === 0) return;
  try {
    const all = [...(await seenInvitations(userId)), ...ids];
    await SecureStore.setItemAsync(keyOf(userId, 'invites'), JSON.stringify([...new Set(all)].slice(-LIMIT)));
  } catch {
    // They would be shown again next time, which is the safe way to get it wrong.
  }
}
