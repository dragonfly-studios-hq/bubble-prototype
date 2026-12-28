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

export type ReportKind = 'post' | 'reply' | 'chat message' | 'message' | (typeof WORDS)[keyof typeof WORDS];

/** Sent to one person, so no bubble's hosts can see it. */
const PRIVATE: readonly ReportKind[] = ['message', 'introduction', 'merge invite'];

export function reportKind(target: ReportTarget): ReportKind {
  if ('words' in target) return WORDS[target.words];
  if ('chatMessageId' in target) return 'chat message';
  return 'postId' in target ? 'post' : 'replyId' in target ? 'reply' : 'message';
}

/** What happens after a report, in plain words. Something private never reaches bubble admins. */
export function receivedCopy(kind: ReportKind): string {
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
