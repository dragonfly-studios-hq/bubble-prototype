// Each line finishes "Hi <name>,". One per day, so Home says something new each morning without any server.
const LINES = [
  'let’s seize the day.',
  'go and make today a good one.',
  'someone’s waiting to hear from you.',
  'small hellos make big days.',
  'your people are a message away.',
  'today is a good day to catch up.',
  'make a plan, any plan.',
  'good things start with a hello.',
  'let’s make some noise.',
  'who are you thinking about today?',
  'be the reason someone smiles.',
  'a little effort goes a long way.',
  'say yes to something fun.',
  'the best plans start as ideas.',
  'bring your people together.',
  'today has your name on it.',
  'share something worth sharing.',
  'good company makes any day better.',
  'let’s get the good stuff going.',
  'start small, say hi.',
  'someone will be glad you showed up.',
  'it’s a great day to plan something.',
  'keep your circle close.',
  'make time for the people who matter.',
  'let’s see what’s new.',
  'go on, start the conversation.',
  'a fresh day, a fresh start.',
  'spread a little joy today.',
  'your bubbles missed you.',
  'make today count.',
  'good things happen when we show up.',
];

const DAY = 24 * 60 * 60 * 1000;

/** The day's line for this person, using their own calendar day so it changes at their midnight. */
export function dailyGreeting(name: string, now = new Date()) {
  const day = Math.floor((now.getTime() - now.getTimezoneOffset() * 60_000) / DAY);
  return { hello: `Hi ${name},`, line: LINES[day % LINES.length]! };
}
