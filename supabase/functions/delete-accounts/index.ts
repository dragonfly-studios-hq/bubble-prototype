// Finishes account deletions whose seven day grace period has ended. Call it with the service role key on a
// schedule (hourly is plenty), then let cleanup-media remove the files it detached. For each account it first
// hands over or closes any bubble the person alone administers, then deletes the auth user, which removes
// everything they wrote through the foreign keys. An account that fails is left for the next run.
import { createClient } from 'npm:@supabase/supabase-js@2';

const reply = (status: number, body: Record<string, unknown>) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

Deno.serve(async (request) => {
  const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
  if (request.headers.get('Authorization') !== `Bearer ${serviceKey}`) return reply(401, { message: 'Not allowed.' });
  const admin = createClient(Deno.env.get('SUPABASE_URL')!, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const { data, error } = await admin.rpc('due_account_deletions', { p_limit: 20 });
  if (error) return reply(500, { message: 'Could not list accounts.' });
  const due = data as string[];

  let deleted = 0;
  let failed = 0;
  for (const userId of due) {
    const prepared = await admin.rpc('prepare_account_deletion', { p_user: userId });
    const removed = prepared.error ? prepared : await admin.auth.admin.deleteUser(userId);
    if (removed.error) failed += 1;
    else deleted += 1;
  }
  return reply(200, { deleted, failed });
});
