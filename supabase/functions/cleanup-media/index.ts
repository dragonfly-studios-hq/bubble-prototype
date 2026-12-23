// Deletes files nobody can reach any more: uploads never attached to a post within 24 hours, and the files of
// deleted posts. Call it with the service role key on a schedule (hourly is plenty).
import { createClient } from 'npm:@supabase/supabase-js@2';

const BUCKET = 'bubble-media';

const reply = (status: number, body: Record<string, unknown>) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

Deno.serve(async (request) => {
  const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
  if (request.headers.get('Authorization') !== `Bearer ${serviceKey}`) return reply(401, { message: 'Not allowed.' });
  const admin = createClient(Deno.env.get('SUPABASE_URL')!, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const { data: stale, error } = await admin.rpc('stale_media', { p_limit: 100 });
  if (error) return reply(500, { message: 'Could not list stale files.' });
  const items = stale as { id: string; path: string }[];
  if (items.length === 0) return reply(200, { removed: 0 });

  // A missing object is fine (an upload that never arrived); only a failed removal keeps the row for next time.
  const { error: removeError } = await admin.storage.from(BUCKET).remove(items.map((item) => item.path));
  if (removeError) return reply(500, { message: 'Could not remove files.' });
  await admin.rpc('forget_media', { p_ids: items.map((item) => item.id) });
  return reply(200, { removed: items.length });
});
