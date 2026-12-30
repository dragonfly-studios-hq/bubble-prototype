/**
 * What the card on Home asks after "Hey Sam,": one line a day, written to suit the day it lands on, Sunday first.
 * Keep them to what a friend would text. No slogans, no puns, nothing about the app.
 */
export const DAILY_LINES = [
  ['how was last night?', 'doing anything today?', 'who’s up for lunch?', 'lazy one today?', 'good weekend?'],
  ['how was the weekend?', 'what did I miss?', 'how was your Sunday?', 'anything good this week?', 'who did you see this weekend?'],
  ['eaten anything good?', 'what are you watching?', 'how’s the week going?', 'seen anyone lately?', 'been anywhere new?'],
  ['any plans for Friday?', 'what’s for dinner?', 'heard from anyone?', 'read anything good?', 'what’s everyone up to?'],
  ['who’s around this weekend?', 'anyone free tomorrow?', 'what’s the plan?', 'busy this weekend?', 'going anywhere this weekend?'],
  ['what’s happening tonight?', 'going out or staying in?', 'who’s out tonight?', 'dinner somewhere?', 'long week?'],
  ['up to much today?', 'late one last night?', 'what’s everyone doing?', 'who’s around today?', 'anywhere good tonight?'],
] as const;

/** Changes at midnight on the phone, and everyone sees the same line on the same date. No line comes back for five weeks. */
export function dailyLine(now: number): string {
  const day = new Date(now);
  const n = Math.round(Date.UTC(day.getFullYear(), day.getMonth(), day.getDate()) / 86_400_000);
  const lines = DAILY_LINES[day.getDay()]!;
  // Day 3 was a Sunday, so weeks turn over on Sundays.
  return lines[Math.floor((n - 3) / 7) % lines.length]!;
}

/** "Hey Sam,": just the first name, the way people say it. */
export const hey = (name: string | null) => {
  const first = name?.trim().split(/\s+/)[0];
  return first ? `Hey ${first},` : 'Hey,';
};
