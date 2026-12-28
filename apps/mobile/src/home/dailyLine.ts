/** The big words on the card that creates or joins a bubble, one for each day. */
export const DAILY_LINES = [
  'Start with your people',
  'Who haven’t you seen lately?',
  'Get everyone in one place',
  'Someone has to start it',
  'Who’s free this week?',
  'Make a place for your people',
  'Round up the usual suspects',
  'Who would you call first?',
  'Bring the group back',
  'Old friends count too',
  'Who’s missing from here?',
  'Small groups, good nights',
  'Your people are waiting',
  'Who makes you laugh?',
] as const;

/** Changes at midnight on the phone, and everyone sees the same line on the same date. */
export function dailyLine(now: number): string {
  const day = new Date(now);
  const n = Math.round(Date.UTC(day.getFullYear(), day.getMonth(), day.getDate()) / 86_400_000);
  return DAILY_LINES[n % DAILY_LINES.length]!;
}
