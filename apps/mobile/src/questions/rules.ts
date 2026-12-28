import type { Bubble, EventSummary, Merges, Question, Sunday } from '@bubble/shared';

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

/** The question in one line. A choice between two things says what they are, as its prompt only sets the scene. */
export const inOneLine = (question: Question) => (question.kind === 'who' ? question.prompt : question.options.map((option) => option.label).join(' or ') + '?');

/** Under the answers: who is still to come, without naming anyone. */
export function answeredLine(question: Question, members: number): string {
  if (question.mine === null) return question.answered === 0 ? 'Be the first to answer.' : `${question.answered} ${question.answered === 1 ? 'has' : 'have'} answered. Answer to see.`;
  if (question.answered <= 1) return 'You’re first. Come back to see what they say.';
  return question.answered >= members ? 'Everyone has answered.' : `${question.answered} of ${members} have answered.`;
}

/** The one to put in front of you: not answered yet, and with the most friends' answers waiting behind it. */
export function nextQuestion(questions: Question[], bubbles: Bubble[]): Question | undefined {
  return bubbles.flatMap((bubble) => questions.filter((q) => q.bubbleId === bubble.id && q.mine === null)).sort((a, b) => b.answered - a.answered)[0];
}

/**
 * Home shows one card. A plan that needs your answer or starts within a day comes first, then last
 * night's merge, then Sunday's results, then a question, then whichever plan is next.
 */
export function cardFor(plan: EventSummary | undefined, question: Question | undefined, sunday?: Sunday, now = Date.now(), popped?: Merges['popped'][number]): 'plan' | 'popped' | 'sunday' | 'question' | 'none' {
  const soon = plan?.startsAt ? Date.parse(plan.startsAt) - now < DAY : false;
  if (plan && ((plan.myResponse === null && !plan.hosting) || soon)) return 'plan';
  if (popped) return 'popped';
  if (sunday) return 'sunday';
  if (question) return 'question';
  return plan ? 'plan' : 'none';
}

/**
 * "Yesterday", or the date. Both are plain dates, so they are read as dates rather than as moments, and yesterday is
 * the day before the bubble's own today, which starts at five in the morning.
 */
export function dayLabel(day: string, today: string | undefined): string {
  const date = new Date(`${day}T12:00:00Z`);
  if (today && Date.parse(`${today}T12:00:00Z`) - date.getTime() === DAY) return 'Yesterday';
  return date.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', timeZone: 'UTC' });
}

/** When a question just written will be asked. */
export const askedWhen = (ahead: number) =>
  ahead === 0 ? 'It’s the next one everyone gets.' : `Everyone gets it after the ${ahead === 1 ? 'one' : ahead} already waiting.`;
