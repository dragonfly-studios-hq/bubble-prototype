import type { Contact, DmMessage, DmSource, DmThread } from '@bubble/shared';

const PREVIEW = 90;

/** '99+' past 99, so a badge never grows wide. */
export const badgeText = (count: number) => (count > 99 ? '99+' : String(count));

export const unreadLabel = (count: number) => (count === 1 ? '1 unread message' : `${count} unread messages`);

/** The first letter of a name, for an avatar. Profile photos come later. */
export const initialOf = (name: string) => Array.from(name.trim())[0]?.toUpperCase() ?? '?';

const clip = (text: string, max = PREVIEW) => {
  const flat = text.replace(/\s+/g, ' ').trim();
  return flat.length > max ? `${flat.slice(0, max - 1)}…` : flat;
};

/** The last message as one line for a list: "You: …", or what it carried when it had no words. */
export function threadPreviewLine(thread: DmThread): string {
  const last = thread.lastMessage;
  if (!last) return 'No messages yet';
  const files = last.attachmentCount;
  const text = clip(last.body) || (files === 1 ? 'Sent a file' : `Sent ${files} files`);
  return last.senderId === thread.other.userId ? text : `You: ${text}`;
}

/** Why sending is switched off. The reason is deliberately the same for a block and a lost shared bubble. */
export function sendBlockReason(thread: DmThread): string | null {
  if (thread.canSend) return null;
  return thread.blockedByMe
    ? `You blocked ${thread.other.displayName}. Unblock them to send messages.`
    : 'You can’t send messages to this person right now. You can still read this conversation.';
}

/** The quote shown above a private reply, or null for an ordinary message. */
export function sourceQuote(source: DmSource | null): { heading: string; excerpt: string | null } | null {
  if (!source) return null;
  const what = source.kind === 'chat' ? 'message' : source.kind;
  if (!source.available) return { heading: `Replying to a ${what} that’s no longer available`, excerpt: null };
  return {
    heading: `Replying to ${source.authorName}’s ${what} in ${source.bubbleName}`,
    excerpt: source.excerpt || null,
  };
}

/** Puts a newly sent message first, unless it is already there (a retry returns the original). */
export function withNewest<T extends { id: string }>(messages: T[], sent: T): T[] {
  return messages.some((m) => m.id === sent.id) ? messages : [sent, ...messages];
}

/** Adds an older page after the messages already shown, skipping any that overlap. */
export function withOlder<T extends { id: string }>(messages: T[], older: T[]): T[] {
  const seen = new Set(messages.map((m) => m.id));
  return [...messages, ...older.filter((m) => !seen.has(m.id))];
}

/** Keeps the newest copy of each message when a refresh overlaps what is already shown. */
export function withRefreshed(messages: DmMessage[], fresh: DmMessage[]): DmMessage[] {
  const ids = new Set(fresh.map((m) => m.id));
  return [...fresh, ...messages.filter((m) => !ids.has(m.id))].sort((a, b) => b.seq - a.seq);
}

export const messageSummary = (message: DmMessage) =>
  [message.body, message.attachments.length > 0 ? `${message.attachments.length} attached` : ''].filter(Boolean).join(', ');

/** People matching what was typed in the contact search, by name or by a bubble they share. */
export function filterContacts(contacts: Contact[], query: string): Contact[] {
  const needle = query.trim().toLowerCase();
  if (!needle) return contacts;
  return contacts.filter(
    (c) => c.displayName.toLowerCase().includes(needle) || c.bubbles.some((b) => b.toLowerCase().includes(needle)),
  );
}

/** What a contact row says under the name: shared bubbles, or that you were introduced. */
export const contactDetail = (contact: Contact, separator = ' · ') => (contact.bubbles.length > 0 ? contact.bubbles.join(separator) : 'Introduced');

/** The newest message number on screen; what to mark as read. Null when nothing is shown. */
export const newestSeq = (messages: { seq: number }[]) => (messages.length > 0 ? Math.max(...messages.map((m) => m.seq)) : null);
