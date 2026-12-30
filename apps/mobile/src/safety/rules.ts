import type { Report, ReportReason, ReportTarget } from '@bubble/shared';

export const REASONS: { key: ReportReason; label: string }[] = [
  { key: 'spam', label: 'Spam' },
  { key: 'harassment', label: 'Harassment or bullying' },
  { key: 'inappropriate', label: 'Inappropriate' },
  { key: 'other', label: 'Something else' },
];

const WORDS = {
  list: 'List entry',
  question: 'question',
  words: 'host’s note',
  need: 'request',
  thanks: 'thank-you note',
  lore: 'Lore',
  event: 'get-together',
  picture: 'picture',
  introduction: 'introduction',
  merge_ask: 'merge invite',
} as const;

export type ReportKind = 'post' | 'reply' | 'chat message' | 'message' | 'person' | (typeof WORDS)[keyof typeof WORDS];

/** Sent to one person, so no bubble's hosts can see it. */
const PRIVATE: readonly ReportKind[] = ['message', 'introduction', 'merge invite'];

export function reportKind(target: ReportTarget): ReportKind {
  if ('personId' in target) return 'person';
  if ('words' in target) return WORDS[target.words];
  if ('chatMessageId' in target) return 'chat message';
  return 'postId' in target ? 'post' : 'replyId' in target ? 'reply' : 'message';
}

/** What happens after a report, in plain words. Something private never reaches bubble admins. */
export function receivedCopy(kind: ReportKind): string {
  if (kind === 'person') return 'This goes to the bubbled team only, not to any bubble’s hosts. The person won’t be told it was you.';
  return PRIVATE.includes(kind)
    ? 'Bubble hosts can’t see what’s sent to you privately, so this goes to the bubbled team only. The person won’t be told it was you.'
    : 'Your bubble’s hosts will review it. They won’t be told it was you, and neither will the person who wrote it.';
}

export function reasonLabel(reason: ReportReason): string {
  return REASONS.find((r) => r.key === reason)?.label ?? 'Something else';
}

export function reportedThing({ kind }: Pick<Report, 'kind'>): ReportKind {
  return kind === 'chat' ? 'chat message' : kind === 'post' || kind === 'reply' ? kind : WORDS[kind];
}

export function reportHeadline(report: Report): string {
  const what = reportedThing(report);
  return `${what.charAt(0).toUpperCase()}${what.slice(1)}${report.author ? ` by ${report.author.displayName}` : ''}`;
}

export function deletionDate(iso: string): string {
  const when = new Date(iso);
  return Number.isNaN(when.getTime()) ? '' : when.toLocaleDateString(undefined, { dateStyle: 'long' });
}

/** How long a bubble can be muted for. `hours: null` lasts until you turn alerts back on. */
export const MUTE_FOR: { label: string; hours: number | null }[] = [
  { label: 'For 1 hour', hours: 1 },
  { label: 'For 8 hours', hours: 8 },
  { label: 'For 1 day', hours: 24 },
  { label: 'For 1 week', hours: 168 },
  { label: 'Until I turn it back on', hours: null },
];

/** "until 9:30 PM" today, "until Fri 9:30 PM" within the week, else a date. Empty for a mute with no end. */
export function mutedUntil(iso: string | null, now = new Date()): string {
  if (!iso) return '';
  const end = new Date(iso);
  if (Number.isNaN(end.getTime())) return '';
  const time = end.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
  if (end.toDateString() === now.toDateString()) return `until ${time}`;
  if (end.getTime() - now.getTime() < 6 * 24 * 3600 * 1000) return `until ${end.toLocaleDateString(undefined, { weekday: 'short' })} ${time}`;
  return `until ${end.toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}`;
}
