import { describe, expect, it } from 'vitest';

import { createGameQuestionsApi } from '../src/api';

const GAME = '00000000-0000-4000-8000-0000000000a1';
const client = (data: unknown) => {
  const calls: unknown[] = [];
  return { calls, functions: { invoke: async (name: string, options: unknown) => (calls.push([name, options]), { data, error: null }) } } as never;
};

describe('the game questions client', () => {
  it('reports whether the service is on', async () => {
    expect(await createGameQuestionsApi(client({ available: true })).isOn()).toBe(true);
    expect(await createGameQuestionsApi(client({ available: false })).isOn()).toBe(false);
  });

  it('resolves to how many were added, or null when the service is off', async () => {
    const on = client({ available: true, added: 4 });
    expect(await createGameQuestionsApi(on).write(GAME)).toBe(4);
    expect((on as unknown as { calls: unknown[] }).calls[0]).toEqual(['game-questions', { body: { gameId: GAME } }]);
    expect(await createGameQuestionsApi(client({ available: false })).write(GAME)).toBeNull();
  });

  it('refuses a game id that is not one, and a reply it does not understand', async () => {
    await expect(createGameQuestionsApi(client({ available: true })).write('nope')).rejects.toThrow();
    await expect(createGameQuestionsApi(client({ surprise: 1 })).isOn()).rejects.toMatchObject({ code: 'invalid_response' });
  });
});
