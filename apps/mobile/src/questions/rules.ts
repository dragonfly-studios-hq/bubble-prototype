import type { Question } from '@bubble/shared';

const DAY = 24 * 60 * 60 * 1000;

export type Tally = { key: string; label: string; names: string[]; share: number };

/** What everyone said, most popular first. Choices nobody made are left out when the question is about a friend. */
export function tally(question: Question, userId: string): Tally[] {
  const answers = question.answers ?? [];
  const rows = question.options.map((option) => {
    const given = answers.filter((answer) => answer.key === option.key);
    return {
      key: option.key,
      label: option.key === userId ? 'You' : option.label,
      names: given.map((answer) => (answer.userId === userId ? 'You' : answer.displayName)),
      share: answers.length === 0 ? 0 : given.length / answers.length,
    };
  });
  return rows.filter((row) => question.kind !== 'who' || row.names.length > 0).sort((a, b) => b.names.length - a.names.length);
}

/** Under the answers: who is still to come, without naming anyone. */
export function answeredLine(question: Question, members: number): string {
  if (question.mine === null) return question.answered === 0 ? 'Be the first to answer.' : `${question.answered} ${question.answered === 1 ? 'has' : 'have'} answered. Answer to see.`;
  if (question.answered <= 1) return 'You’re first. Come back to see what they say.';
  return question.answered >= members ? 'Everyone has answered.' : `${question.answered} of ${members} have answered.`;
}

/** "Yesterday", or the date. Both are plain dates, so they are read as dates rather than as moments. */
export function dayLabel(day: string, today: string | undefined): string {
  const date = new Date(`${day}T12:00:00Z`);
  if (today && Date.parse(`${today}T12:00:00Z`) - date.getTime() === DAY) return 'Yesterday';
  return date.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', timeZone: 'UTC' });
}

/** When a question just written will be asked. */
export const askedWhen = (ahead: number) =>
  ahead === 0 ? 'It’s the next one everyone gets.' : `Everyone gets it after the ${ahead === 1 ? 'one' : ahead} already waiting.`;
