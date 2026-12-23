import type { FeedCursor, Post, ReactionKey, Reply } from '@bubble/shared';

export const REACTIONS: { key: ReactionKey; emoji: string; label: string }[] = [
  { key: 'like', emoji: '👍', label: 'Like' },
  { key: 'love', emoji: '❤️', label: 'Love' },
  { key: 'laugh', emoji: '😂', label: 'Haha' },
  { key: 'wow', emoji: '😮', label: 'Wow' },
  { key: 'sad', emoji: '😢', label: 'Sad' },
  { key: 'celebrate', emoji: '🎉', label: 'Celebrate' },
];

export const POST_KINDS = [
  { key: 'update', label: 'Update', hint: 'Share something with your bubble.' },
  { key: 'major_update', label: 'Major life update', hint: 'Big news your bubble should not miss.' },
] as const;

export const kindLabel = (kind: Post['kind']) => POST_KINDS.find((k) => k.key === kind)?.label ?? 'Update';

/** Only the author edits; the author or a bubble admin deletes. The server enforces the same rules. */
export const canEdit = (item: { authorId: string }, userId: string) => item.authorId === userId;
export const canDelete = (item: { authorId: string }, userId: string, isAdmin: boolean) => isAdmin || item.authorId === userId;

export type Feed = { items: Post[]; cursor: FeedCursor | null };

/** Appends an older page, skipping anything already shown (a post can shift between pages while people post). */
export function appendPage(feed: Feed, page: { items: Post[]; nextCursor: FeedCursor | null }): Feed {
  const seen = new Set(feed.items.map((p) => p.id));
  return { items: [...feed.items, ...page.items.filter((p) => !seen.has(p.id))], cursor: page.nextCursor };
}

/**
 * Replaces the newest part of the feed with fresh data while keeping older pages the person already scrolled to,
 * so coming back to the feed neither jumps to the top nor shows stale newer posts.
 */
export function refreshWindow(feed: Feed, fresh: { items: Post[]; nextCursor: FeedCursor | null }): Feed {
  const last = fresh.items.at(-1);
  const at = last ? feed.items.findIndex((p) => p.id === last.id) : -1;
  if (fresh.nextCursor === null || at === -1) return { items: fresh.items, cursor: fresh.nextCursor };
  const tail = feed.items.slice(at + 1);
  return { items: [...fresh.items, ...tail], cursor: feed.cursor };
}

/** Replies come back oldest first; a top-level reply is followed by its own answers. */
export function threadReplies(replies: Reply[]): { reply: Reply; nested: boolean }[] {
  const byParent = new Map<string, Reply[]>();
  for (const r of replies) if (r.parentId) byParent.set(r.parentId, [...(byParent.get(r.parentId) ?? []), r]);
  return replies
    .filter((r) => !r.parentId)
    .flatMap((r) => [{ reply: r, nested: false }, ...(byParent.get(r.id) ?? []).map((n) => ({ reply: n, nested: true }))]);
}

const MINUTE = 60_000;

export function formatWhen(iso: string, now = Date.now()): string {
  const then = Date.parse(iso);
  if (Number.isNaN(then)) return '';
  const age = Math.max(0, now - then);
  if (age < MINUTE) return 'Just now';
  if (age < 60 * MINUTE) return `${Math.floor(age / MINUTE)}m ago`;
  if (age < 24 * 60 * MINUTE) return `${Math.floor(age / (60 * MINUTE))}h ago`;
  if (age < 7 * 24 * 60 * MINUTE) return `${Math.floor(age / (24 * 60 * MINUTE))}d ago`;
  return new Date(then).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}
