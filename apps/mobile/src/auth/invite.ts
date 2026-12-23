import * as SecureStore from 'expo-secure-store';

const KEY = 'bubble.pendingInvite';

// Invitation tokens are 64 hex characters (see create_invite). Anything else is not one of ours.
export function parseInviteToken(value: string | string[] | undefined): string | null {
  const token = Array.isArray(value) ? value[0] : value;
  return token && /^[0-9a-f]{64}$/i.test(token) ? token.toLowerCase() : null;
}

// Accepts a pasted link (bubble://invite/<token>), a forwarded message containing one, or the bare token.
export function extractInviteToken(text: string): string | null {
  const found = /(?<![0-9a-f])[0-9a-f]{64}(?![0-9a-f])/i.exec(text);
  return found ? found[0].toLowerCase() : null;
}

// Kept across sign-in so a link opened while signed out still works after the email round trip.
export const pendingInvite = {
  get: () => SecureStore.getItemAsync(KEY),
  set: (token: string) => SecureStore.setItemAsync(KEY, token),
  clear: () => SecureStore.deleteItemAsync(KEY),
};
