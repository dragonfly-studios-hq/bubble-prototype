// Verifies a client's direct upload and marks it ready. The client may not call the database for this itself:
// the byte checks (real type, size, video length) only run here, with the service role.
import { createClient } from 'npm:@supabase/supabase-js@2';
import { inspectMedia } from '../_shared/media.ts';

const BUCKET = 'bubble-media';
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const reply = (status: number, body: Record<string, unknown>) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

Deno.serve(async (request) => {
  if (request.method !== 'POST') return reply(405, { message: 'Use POST.' });
  const token = request.headers.get('Authorization')?.replace(/^Bearer\s+/i, '');
  const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data: auth } = token ? await admin.auth.getUser(token) : { data: { user: null } };
  if (!auth.user) return reply(401, { message: 'Your session has ended. Sign in again.' });

  const { mediaId } = await request.json().catch(() => ({}));
  if (typeof mediaId !== 'string' || !UUID.test(mediaId)) return reply(400, { message: 'Choose a file to finish.' });

  const { data: info, error: infoError } = await admin.rpc('upload_info', { p_media: mediaId, p_user: auth.user.id });
  if (infoError) return reply(404, { message: 'Upload not found.' });
  if (info.state === 'ready') return reply(200, { mediaId, state: 'ready' });

  const { data: file, error: downloadError } = await admin.storage.from(BUCKET).download(info.path);
  if (downloadError || !file) return reply(409, { message: 'The upload did not arrive. Try again.' });

  const bytes = new Uint8Array(await file.arrayBuffer());
  const verdict = inspectMedia(bytes, info.contentType);
  if (!verdict.ok) {
    await admin.storage.from(BUCKET).remove([info.path]);
    await admin.rpc('reject_upload', { p_media: mediaId });
    return reply(422, { message: verdict.message });
  }

  const { error } = await admin.rpc('complete_upload', {
    p_media: mediaId,
    p_byte_size: bytes.length,
    p_duration_ms: verdict.durationMs,
  });
  if (error) return reply(500, { message: 'Could not finish the upload. Try again.' });
  return reply(200, { mediaId, state: 'ready' });
});
