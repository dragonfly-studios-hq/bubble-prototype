import type { Report, ReportReason, ReportTarget } from '@bubble/shared';

export const REASONS: { key: ReportReason; label: string }[] = [
  { key: 'spam', label: 'Spam' },
  { key: 'harassment', label: 'Harassment or bullying' },
  { key: 'inappropriate', label: 'Inappropriate' },
  { key: 'other', label: 'Something else' },
];

export type ReportKind = 'post' | 'reply' | 'chat message' | 'message';

export function reportKind(target: ReportTarget): ReportKind {
  if ('chatMessageId' in target) return 'chat message';
  return 'postId' in target ? 'post' : 'replyId' in target ? 'reply' : 'message';
}

/** What happens after a report, in plain words. A private message never reaches bubble admins. */
export function receivedCopy(kind: ReportKind): string {
  return kind === 'message'
    ? 'Bubble hosts can’t see private messages, so this goes to the bubbled team only. The person won’t be told it was you.'
    : 'Your bubble’s hosts will review it. They won’t be told it was you, and neither will the person who wrote it.';
}

export function reasonLabel(reason: ReportReason): string {
  return REASONS.find((r) => r.key === reason)?.label ?? 'Something else';
}

export function reportHeadline(report: Report): string {
  const what = report.kind === 'post' ? 'Post' : report.kind === 'chat' ? 'Chat message' : 'Reply';
  return `${what}${report.author ? ` by ${report.author.displayName}` : ''}`;
}

export function deletionDate(iso: string): string {
  const when = new Date(iso);
  return Number.isNaN(when.getTime()) ? '' : when.toLocaleDateString(undefined, { dateStyle: 'long' });
}
