// Builds Expo push requests from claimed jobs and turns Expo's tickets into outcomes. Plain TypeScript with no
// runtime APIs, so the same code runs in the Edge Function and in Vitest.

export type PushJob = {
  jobId: string;
  tokens: string[];
  title: string;
  body: string;
  data: { kind: string; notificationId: string };
};

export type ExpoMessage = {
  to: string;
  title: string;
  body: string;
  data: PushJob['data'];
  sound: 'default';
  priority: 'high';
};

export type ExpoTicket = { status: 'ok'; id?: string } | { status: 'error'; message?: string; details?: { error?: string } };

export type Outcome = { outcome: 'sent' | 'retry' | 'dead'; error: string | null; badTokens: string[] };

export const EXPO_PUSH_URL = 'https://exp.host/--/api/v2/push/send';

/** One message per device. Text is whatever the database produced, which never includes names or content. */
export const messagesFor = (job: PushJob): ExpoMessage[] =>
  job.tokens.map((to) => ({ to, title: job.title, body: job.body, data: job.data, sound: 'default', priority: 'high' }));

/**
 * `tickets` lines up with `tokens`. A job is sent when any device accepted it. Tokens Expo says are gone are
 * reported so the database forgets them. Anything else (including no tickets at all) is retried, and the
 * database gives up after a few attempts.
 */
export function judge(tokens: string[], tickets: ExpoTicket[] | null): Outcome {
  if (!tickets || tickets.length !== tokens.length) {
    return { outcome: 'retry', error: 'Expo did not return a ticket for every device.', badTokens: [] };
  }
  const badTokens: string[] = [];
  let accepted = false;
  let lastError: string | null = null;
  tickets.forEach((ticket, i) => {
    if (ticket.status === 'ok') {
      accepted = true;
      return;
    }
    lastError = ticket.details?.error ?? ticket.message ?? 'Expo rejected the message.';
    if (ticket.details?.error === 'DeviceNotRegistered') badTokens.push(tokens[i]!);
  });
  if (accepted) return { outcome: 'sent', error: null, badTokens };
  // Every device is gone: nothing left to try.
  if (badTokens.length === tokens.length) return { outcome: 'dead', error: 'DeviceNotRegistered', badTokens };
  return { outcome: 'retry', error: lastError, badTokens };
}
