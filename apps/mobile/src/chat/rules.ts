import type { ChatMessage } from '@bubble/shared';

import { activityText } from '@/feed/rules';

const BREAK_MS = 10 * 60_000;

/**
 * Joins the newest page to what is already loaded. Messages deleted since then disappear; older ones scrolled back to
 * stay. When the page no longer reaches what was loaded, it replaces it, so no gap is hidden.
 */
export function joinPages(shown: ChatMessage[], fresh: ChatMessage[], reachesStart: boolean): { messages: ChatMessage[]; keptOlder: boolean } {
  const oldest = fresh[fresh.length - 1]?.seq;
  if (reachesStart || oldest === undefined || !shown.some((m) => m.seq >= oldest)) return { messages: fresh, keptOlder: false };
  const older = shown.filter((m) => m.seq < oldest);
  return { messages: [...fresh, ...older], keptOlder: older.length > 0 };
}

export type Row = {
  message: ChatMessage;
  /** First of a run by the same person, so it carries their name. */
  first: boolean;
  /** Last of a run, so it carries their picture. */
  last: boolean;
  /** Shown above when the talk picks up again after a pause. */
  time: string | null;
};

/** "7:42 PM" today, "Mon 7:42 PM" this week, otherwise the date. */
export function chatTime(iso: string, now = new Date()): string {
  const at = new Date(iso);
  if (Number.isNaN(at.getTime())) return '';
  const clock = at.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
  const midnight = (date: Date) => new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();
  const days = Math.round((midnight(now) - midnight(at)) / 86_400_000);
  if (days <= 0) return clock;
  if (days === 1) return `Yesterday ${clock}`;
  if (days < 7) return `${at.toLocaleDateString(undefined, { weekday: 'short' })} ${clock}`;
  return `${at.toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}, ${clock}`;
}

/** Groups messages (newest first) into runs, so names and pictures aren't repeated on every line. */
export function rowsOf(messages: ChatMessage[], now = new Date()): Row[] {
  const pause = (newer: ChatMessage | undefined, older: ChatMessage | undefined) =>
    !newer || !older || Date.parse(newer.createdAt) - Date.parse(older.createdAt) > BREAK_MS;
  return messages.map((message, index) => {
    const older = messages[index + 1];
    const newer = messages[index - 1];
    const starts = pause(message, older);
    return {
      message,
      first: starts || older?.senderId !== message.senderId,
      last: pause(newer, message) || newer?.senderId !== message.senderId,
      time: starts ? chatTime(message.createdAt, now) : null,
    };
  });
}

/** A message in a few words, for a quote or a screen reader. */
export function chatSummary(message: Pick<ChatMessage, 'body' | 'attachments' | 'bet' | 'update' | 'plan'>): string {
  if (message.bet) return `Called it: ${message.body}`;
  if (message.plan) return `Plan: ${message.plan.title}`;
  if (message.update) return activityText(message.update);
  const files = message.attachments.length;
  return [message.body, files === 0 ? '' : files === 1 ? 'a photo or video' : `${files} photos or videos`].filter(Boolean).join(', ');
}

export const repliesLine = (count: number) => (count === 1 ? '1 reply' : `${count} replies`);
