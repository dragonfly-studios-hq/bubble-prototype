import type { ActivityType, FeedCursor, Post, ReactionKey, Reply } from '@bubble/shared';

import { describeAttachments } from '@/media/rules';

export const REACTIONS: { key: ReactionKey; emoji: string; label: string }[] = [
  { key: 'like', emoji: '👍', label: 'Like' },
  { key: 'love', emoji: '❤️', label: 'Love' },
  { key: 'laugh', emoji: '😂', label: 'Haha' },
  { key: 'wow', emoji: '😮', label: 'Wow' },
  { key: 'sad', emoji: '😢', label: 'Sad' },
  { key: 'celebrate', emoji: '🎉', label: 'Celebrate' },
];

export const POST_KINDS = [
  { key: 'update', label: 'Tea', hint: 'What’s going on with you?' },
  { key: 'major_update', label: 'Piping hot', hint: 'Big news. Your bubble will want to sit down for this.' },
  { key: 'activity', label: 'Did a thing', hint: 'Somewhere you went or something you tried. Say if you’d recommend it.' },
] as const;

export const ACTIVITIES: { key: ActivityType; label: string; prompt: string; placeholder: string }[] = [
  { key: 'ate', label: 'I ate', prompt: 'Where did you eat?', placeholder: 'Marufuku Ramen' },
  { key: 'cooked', label: 'I cooked', prompt: 'What did you cook?', placeholder: 'Scallion pancakes' },
  { key: 'watched', label: 'I watched', prompt: 'What did you watch?', placeholder: 'Dune 3' },
  { key: 'read', label: 'I read', prompt: 'What did you read?', placeholder: 'Project Hail Mary' },
  { key: 'went', label: 'I went', prompt: 'Where did you go?', placeholder: 'Sausalito by ferry' },
  { key: 'made', label: 'I made', prompt: 'What did you make?', placeholder: 'A lopsided mug' },
  { key: 'bought', label: 'I bought', prompt: 'What did you buy?', placeholder: 'A secondhand pasta roller' },
  { key: 'played', label: 'I played', prompt: 'What did you play?', placeholder: 'A very competitive round of Codenames' },
  { key: 'listened', label: 'I listened', prompt: 'What was on repeat?', placeholder: 'Our fog-run playlist' },
  { key: 'tried', label: 'I tried', prompt: 'What did you try?', placeholder: 'A beginner pottery class' },
  { key: 'hiked', label: 'I hiked', prompt: 'Where did you hike?', placeholder: 'Lands End Trail' },
  { key: 'ran', label: 'I ran', prompt: 'What did you run?', placeholder: 'Sunset Spring 4K' },
  { key: 'live_music', label: 'I saw a show', prompt: 'Who did you see?', placeholder: 'The Fillmore' },
];

/** What each star means, so a rating says the same thing whoever gives it. */
export const RATINGS: { value: number; label: string; meaning: string }[] = [
  { value: 1, label: 'Skip it', meaning: 'Not worth your time or money.' },
  { value: 2, label: 'Meh', meaning: 'Had its moments, but I wouldn’t go back.' },
  { value: 3, label: 'Decent', meaning: 'Fine. Good for some people, not a must.' },
  { value: 4, label: 'Really good', meaning: 'I’d happily do it again.' },
  { value: 5, label: 'Love it', meaning: 'Go. I’d tell everyone about it.' },
];

export const ratingLabel = (rating: number) => RATINGS.find((r) => r.value === rating)?.label ?? '';
/** "★★★★☆" for 4. */
export const starsOf = (rating: number) => '★'.repeat(rating) + '☆'.repeat(5 - rating);
/** "4 stars, Really good", for screen readers and tests. */
export const ratingSummary = (rating: number) => `${rating} ${rating === 1 ? 'star' : 'stars'}, ${ratingLabel(rating)}`;

export const activityLabel = (type: ActivityType) => ACTIVITIES.find((a) => a.key === type)?.label ?? 'I did';

/** The title is the whole sentence for a free-text post ("I ran 10k on Sunday"); older types read "I ate" + title. */
export const activityText = (activity: { type: ActivityType; title: string }) =>
  activity.type === 'did' || activity.type === 'ask' ? activity.title : `${activityLabel(activity.type)} ${activity.title}`;

/** "I ate Marufuku Ramen", or null for a post that isn't an activity. */
export const activityHeadline = (post: Pick<Post, 'activity'>) => (post.activity ? activityText(post.activity) : null);

/** One readable line for screen readers and tests: the headline (activity), stars and text. */
export function postSummary(post: Pick<Post, 'activity' | 'body' | 'attachments'>): string {
  const parts = [
    activityHeadline(post),
    post.activity?.rating ? ratingSummary(post.activity.rating) : null,
    post.body,
    describeAttachments(post.attachments),
  ];
  return parts.filter(Boolean).join('. ');
}

export const kindLabel = (kind: Post['kind']) => POST_KINDS.find((k) => k.key === kind)?.label ?? 'Tea';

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

const DAY = 24 * 60 * MINUTE;
const startOfDay = (date: Date) => new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();

/** "Today", "Yesterday", a weekday within the last week, then "Mar 3" (with the year once it isn't this year). */
export function dayLabel(iso: string, now = Date.now()): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  const today = new Date(now);
  const days = Math.round((startOfDay(today) - startOfDay(date)) / DAY);
  if (days <= 0) return 'Today';
  if (days === 1) return 'Yesterday';
  if (days < 7) return date.toLocaleDateString(undefined, { weekday: 'long' });
  const sameYear = date.getFullYear() === today.getFullYear();
  return date.toLocaleDateString(undefined, sameYear ? { month: 'short', day: 'numeric' } : { month: 'short', day: 'numeric', year: 'numeric' });
}

/** "3:42 PM": the time a message was sent, in the viewer's own time zone. */
export const clockTime = (iso: string): string => {
  const date = new Date(iso);
  return Number.isNaN(date.getTime()) ? '' : date.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
};

/**
 * Whether this message is the first of its day. `items` run newest first, so the first of a day is the one whose
 * older neighbour (the next entry) is from another day, or that has none.
 */
export function startsDay(items: { createdAt: string }[], index: number): boolean {
  const older = items[index + 1];
  const item = items[index];
  if (!item) return false;
  return !older || startOfDay(new Date(older.createdAt)) !== startOfDay(new Date(item.createdAt));
}
