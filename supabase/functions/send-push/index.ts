// Delivers queued push alerts through Expo. Call it with the service role key on a schedule (every minute or
// two). Each job is claimed with a short lease, so overlapping runs never send the same alert twice, and a run
// that dies leaves its jobs to be retried. Set EXPO_ACCESS_TOKEN if the Expo project enforces enhanced security.
import { createClient } from 'npm:@supabase/supabase-js@2';
import { EXPO_PUSH_URL, judge, messagesFor, type ExpoTicket, type PushJob } from '../_shared/push.ts';

const reply = (status: number, body: Record<string, unknown>) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

Deno.serve(async (request) => {
  const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
  if (request.headers.get('Authorization') !== `Bearer ${serviceKey}`) return reply(401, { message: 'Not allowed.' });
  const admin = createClient(Deno.env.get('SUPABASE_URL')!, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const { data, error } = await admin.rpc('claim_push_jobs', { p_limit: 50 });
  if (error) return reply(500, { message: 'Could not claim jobs.' });
  const jobs = data as PushJob[];
  const headers: Record<string, string> = { 'Content-Type': 'application/json', Accept: 'application/json' };
  const expoToken = Deno.env.get('EXPO_ACCESS_TOKEN');
  if (expoToken) headers.Authorization = `Bearer ${expoToken}`;

  const counts = { sent: 0, retry: 0, dead: 0 };
  for (const job of jobs) {
    let tickets: ExpoTicket[] | null = null;
    try {
      const response = await fetch(EXPO_PUSH_URL, { method: 'POST', headers, body: JSON.stringify(messagesFor(job)) });
      if (response.ok) tickets = ((await response.json()) as { data?: ExpoTicket[] }).data ?? null;
    } catch {
      tickets = null;
    }
    const result = judge(job.tokens, tickets);
    counts[result.outcome] += 1;
    await admin.rpc('finish_push_job', {
      p_job: job.jobId,
      p_outcome: result.outcome,
      p_error: result.error,
      p_bad_tokens: result.badTokens,
    });
  }
  return reply(200, { claimed: jobs.length, ...counts });
});
