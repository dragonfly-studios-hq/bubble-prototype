/**
 * What the card on Home says after "Hey Sam,": one line a day, written to suit the day it lands on, Sunday first.
 * Dry and a little witty, the way a funny friend texts. A pun now and then. Short enough for three lines on the card.
 */
export const DAILY_LINES = [
  ['tomorrow isn’t real yet.', 'laundry, or literally anything else?', 'call your mom. Then your friends.', 'a nap is a plan too.', 'good day to pop by somewhere.'],
  ['Monday again. Bold of it.', 'four sleeps till Friday.', 'we don’t have to talk about it.', 'the weekend left you on read.', 'who let the weekend leave?'],
  ['it’s only Tuesday. Sorry.', 'Tuesday. Monday with better PR.', 'nothing ever happens on a Tuesday.', 'tacos won’t eat themselves.', 'still thinking about lunch?'],
  ['halfway. Don’t look down.', 'Wednesday. The middle child of days.', 'whose idea was five days?', 'you could cancel something today.', 'leftovers, or leaving the house?'],
  ['somebody make a plan. Not it.', '“let’s do something” is not a plan.', 'one of you has to text first.', 'Thursday is Friday with a job.', 'basically Friday. Act natural.'],
  ['you made it. Mostly.', 'close the laptop. Slowly.', 'sweatpants or real pants?', 'early night? Sure.', 'make plans or cancel plans?'],
  ['text the funny one.', 'zero meetings today. Go wild.', 'you’ve got thyme. Cook something.', 'errands are just sad field trips.', 'it’s too nice to stay in. Probably.'],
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
