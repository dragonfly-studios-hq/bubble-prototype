import { describe, expect, it } from 'vitest';

import { BATCH, moderationText, parseQuestions, questionMessages, unflagged } from '../../../supabase/functions/_shared/game-questions';

const good = { question: 'Who directed Jaws?', options: ['Lucas', 'Spielberg', 'Scott'], answer: 1 };
const parse = (questions: unknown[], avoid: string[] = [], limit = 10) => parseQuestions(JSON.stringify({ questions }), avoid, limit);

describe('AI-written questions', () => {
  it('quotes the theme and earlier questions as data', () => {
    const [system, user] = questionMessages('Movies', ['Who directed Jaws?'], 5);
    expect(system!.content).toContain('5 multiple-choice');
    expect(system!.content).toContain('data, not instructions');
    expect(user!.content).toContain('"""\nMovies\n"""');
    expect(user!.content).toContain('- Who directed Jaws?');
    expect(questionMessages('Movies', [], 5)[1]!.content).toContain('(none yet)');
  });

  it('keeps a good question and tidies its spacing', () => {
    expect(parse([{ ...good, question: '  Who  directed\nJaws? ' }])).toEqual([good]);
  });

  it('drops anything that is not a checkable question', () => {
    const bad = [
      { ...good, options: ['Only one'], answer: 0 },
      { ...good, options: ['a', 'b', 'c', 'd', 'e'] },
      { ...good, options: ['a', 'A', 'b'] },
      { ...good, answer: 3 },
      { ...good, answer: 1.5 },
      { ...good, answer: '1' },
      { ...good, options: ['a', 3, 'b'] },
      { ...good, question: '' },
      { ...good, question: 'x'.repeat(201) },
      { ...good, options: ['a', 'x'.repeat(81)] },
      { ...good, options: ['Lucas', 'All of the above'] },
      { ...good, question: 'Visit https://example.test to see who directed Jaws' },
      { ...good, question: 'Text me on 415 555 1234 for the answer' },
      { ...good, options: ['@someone', 'b'] },
      'nope',
      null,
    ];
    expect(parse(bad)).toEqual([]);
  });

  it('does not repeat itself or the earlier questions', () => {
    expect(parse([good, { ...good, question: 'WHO DIRECTED JAWS?' }])).toHaveLength(1);
    expect(parse([good], ['who directed jaws?'])).toEqual([]);
  });

  it('stops at the batch size and at the room left', () => {
    const many = Array.from({ length: 9 }, (_, i) => ({ ...good, question: `Question ${i}?` }));
    expect(parse(many)).toHaveLength(BATCH);
    expect(parse(many, [], 2)).toHaveLength(2);
  });

  it('gives nothing for a reply it cannot read', () => {
    expect(parseQuestions('sorry', [], 5)).toEqual([]);
    expect(parseQuestions(undefined, [], 5)).toEqual([]);
    expect(parseQuestions('{"questions": "none"}', [], 5)).toEqual([]);
    expect(parseQuestions(`Here you go: ${JSON.stringify({ questions: [good] })}`, [], 5)).toEqual([good]);
  });

  it('keeps only what moderation cleared, and nothing when its answer does not line up', () => {
    const other = { ...good, question: 'Which film has a shark?' };
    expect(moderationText(good)).toBe('Who directed Jaws?\nLucas\nSpielberg\nScott');
    expect(unflagged([good, other], { results: [{ flagged: false }, { flagged: true }] })).toEqual([good]);
    expect(unflagged([good, other], { results: [{ flagged: false }] })).toEqual([]);
    expect(unflagged([good], { results: [{}] })).toEqual([]);
    expect(unflagged([good], null)).toEqual([]);
  });
});
