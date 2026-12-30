import type { Notification } from '@bubble/shared';

export type NotificationRow = { type: 'heading'; id: string; label: string } | { type: 'item'; id: string; item: Notification };

const DAY = 86_400_000;
const startOfDay = (t: number) => {
  const d = new Date(t);
  return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
};

/** The heading a notification sits under: Today, Yesterday, This week, or its month. */
export function dayHeading(createdAt: string, now: number): string {
  const at = new Date(createdAt).getTime();
  if (Number.isNaN(at)) return 'Earlier';
  const days = Math.round((startOfDay(now) - startOfDay(at)) / DAY);
  if (days <= 0) return 'Today';
  if (days === 1) return 'Yesterday';
  if (days < 7) return 'This week';
  const when = new Date(at);
  const sameYear = when.getFullYear() === new Date(now).getFullYear();
  return when.toLocaleString(undefined, sameYear ? { month: 'long' } : { month: 'long', year: 'numeric' });
}

/** The newest-first list with a heading row each time the day group changes. */
export function groupNotifications(items: Notification[], now: number): NotificationRow[] {
  const rows: NotificationRow[] = [];
  let last: string | null = null;
  for (const item of items) {
    const label = dayHeading(item.createdAt, now);
    if (label !== last) {
      rows.push({ type: 'heading', id: `heading:${label}:${item.id}`, label });
      last = label;
    }
    rows.push({ type: 'item', id: item.id, item });
  }
  return rows;
}
