import { describe, expect, it } from 'vitest';
import { judge, messagesFor } from '../../../supabase/functions/_shared/push';

const tokens = ['ExponentPushToken[a]', 'ExponentPushToken[b]'];

describe('push delivery', () => {
  it('builds one message per device carrying only the generic text and ids', () => {
    const messages = messagesFor({
      jobId: 'j',
      tokens,
      title: 'Bubble',
      body: 'You have a new message.',
      data: { kind: 'message', notificationId: 'n' },
    });
    expect(messages.map((m) => m.to)).toEqual(tokens);
    expect(messages[0]).toMatchObject({ title: 'Bubble', body: 'You have a new message.', data: { kind: 'message', notificationId: 'n' } });
  });

  it('counts a job as sent when any device accepted it and drops dead tokens', () => {
    expect(judge(tokens, [{ status: 'ok' }, { status: 'error', details: { error: 'DeviceNotRegistered' } }])).toEqual({
      outcome: 'sent',
      error: null,
      badTokens: [tokens[1]],
    });
  });

  it('gives up when every device is gone, and retries other failures', () => {
    const gone = { status: 'error', details: { error: 'DeviceNotRegistered' } } as const;
    expect(judge(tokens, [gone, gone])).toMatchObject({ outcome: 'dead', badTokens: tokens });
    expect(judge(tokens, [{ status: 'error', message: 'rate limited' }, { status: 'ok' }]).outcome).toBe('sent');
    expect(judge(tokens, [{ status: 'error', message: 'rate limited' }, gone])).toEqual({
      outcome: 'retry',
      error: 'DeviceNotRegistered',
      badTokens: [tokens[1]],
    });
  });

  it('retries when Expo is unreachable or answers with the wrong number of tickets', () => {
    expect(judge(tokens, null).outcome).toBe('retry');
    expect(judge(tokens, [{ status: 'ok' }]).outcome).toBe('retry');
  });
});
