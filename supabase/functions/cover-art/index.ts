// Finds the real cover or album art for what someone says they are listening to, reading or watching, so the post can
// carry it. Signed-in members of the bubble only. The search is iTunes Search (no key); set COVER_SEARCH_URL to a
// compatible server to use another. Only the short search text is sent there. Each picture is checked, then stored as
// a ready file owned by the caller in that bubble, the way plan-assist stores a generated cover, so a post can attach it.
import { createClient } from 'npm:@supabase/supabase-js@2';
import { cleanQuery, isCoverKind, MAX_COVER_BYTES, parseItunes, searchParams, type CoverCandidate, type CoverKind } from '../_shared/cover-art.ts';
import { inspectMedia } from '../_shared/media.ts';
import { sniffImage } from '../_shared/plan-assist.ts';

const SEARCH_URL = Deno.env.get('COVER_SEARCH_URL') ?? 'https://itunes.apple.com/search';
// A server the operator named may serve its pictures from its own host too.
const EXTRA_HOSTS = Deno.env.get('COVER_SEARCH_URL') ? [new URL(SEARCH_URL).hostname] : [];
const BUCKET = 'bubble-media';
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const CACHE_MS = 10 * 60_000;
// Each search stores pictures, so each person is limited.
const MIN_GAP_MS = 1_500;
const PER_HOUR = 60;

const cache = new Map<string, { at: number; found: CoverCandidate[] }>();
const lastSearch = new Map<string, number>();
const searchLog = new Map<string, number[]>();

const reply = (status: number, body: Record<string, unknown>) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
const unavailable = () => reply(200, { available: false });

const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
  auth: { persistSession: false, autoRefreshToken: false },
});

async function search(query: string, kind: CoverKind): Promise<CoverCandidate[] | null> {
  const key = `${kind}:${query.toLowerCase()}`;
  const cached = cache.get(key);
  if (cached && Date.now() - cached.at < CACHE_MS) return cached.found;
  const url = new URL(SEARCH_URL);
  url.search = searchParams(query, kind).toString();
  const response = await fetch(url, { headers: { Accept: 'application/json' }, signal: AbortSignal.timeout(8_000) }).catch(() => null);
  if (!response?.ok) return null;
  const found = parseItunes(await response.json().catch(() => null), kind, EXTRA_HOSTS);
  if (cache.size > 500) cache.clear();
  cache.set(key, { at: Date.now(), found });
  return found;
}

/** The picture's bytes, or null when it is slow, missing or over the limit. */
async function download(url: string): Promise<Uint8Array | null> {
  const response = await fetch(url, { signal: AbortSignal.timeout(8_000), redirect: 'error' }).catch(() => null);
  if (!response?.ok || !response.body) return null;
  if (Number(response.headers.get('content-length') ?? 0) > MAX_COVER_BYTES) return null;
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    for await (const chunk of response.body) {
      size += chunk.length;
      if (size > MAX_COVER_BYTES) return null;
      chunks.push(chunk);
    }
  } catch {
    return null;
  }
  const bytes = new Uint8Array(size);
  let at = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, at);
    at += chunk.length;
  }
  return bytes;
}

Deno.serve(async (request) => {
  if (request.method !== 'POST') return reply(405, { message: 'Use POST.' });
  const token = request.headers.get('Authorization')?.replace(/^Bearer\s+/i, '');
  const { data: auth } = token ? await admin.auth.getUser(token) : { data: { user: null } };
  const user = auth.user;
  if (!user || !token) return reply(401, { message: 'Your session has ended. Sign in again.' });

  const input = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  const bubbleId = input?.bubbleId;
  const query = cleanQuery(input?.query);
  const kind = input?.kind;
  if (typeof bubbleId !== 'string' || !UUID.test(bubbleId)) return reply(422, { message: 'Choose a bubble.' });
  if (!query) return reply(422, { message: 'Enter 2–120 characters to search for.' });
  if (!isCoverKind(kind)) return reply(422, { message: 'Choose music, movie, show, book or podcast.' });

  const now = Date.now();
  if (now - (lastSearch.get(user.id) ?? 0) < MIN_GAP_MS) return reply(429, { message: 'Wait a moment and try again.' });
  const recent = (searchLog.get(user.id) ?? []).filter((at) => now - at < 3_600_000);
  if (recent.length >= PER_HOUR) return reply(429, { message: 'You’ve looked up a lot of covers. Try again later.' });
  lastSearch.set(user.id, now);
  searchLog.set(user.id, [...recent, now]);

  // Asked as the caller, so the bubble's own rules decide whether they are in it.
  const asCaller = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_ANON_KEY')!, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { headers: { Authorization: `Bearer ${token}` } },
  });
  const member = await asCaller.rpc('list_feed', { p_bubble: bubbleId, p_limit: 1 });
  if (member.error) return reply(404, { message: 'Bubble not found.' });

  const found = await search(query, kind);
  if (!found?.length) return unavailable();

  const stored = await Promise.all(
    found.map(async (candidate) => {
      const bytes = await download(candidate.artwork);
      const info = bytes ? sniffImage(bytes) : null;
      if (!bytes || !info || !inspectMedia(bytes, info.contentType).ok) return null;
      const { data, error } = await admin.rpc('create_generated_media', {
        p_user: user.id,
        p_bubble: bubbleId,
        p_content_type: info.contentType,
        p_byte_size: bytes.length,
        p_width: info.width,
        p_height: info.height,
      });
      if (error) return null;
      const put = await admin.storage.from(BUCKET).upload(data.path, bytes, { contentType: info.contentType, upsert: false });
      if (put.error) {
        await admin.rpc('forget_media', { p_ids: [data.mediaId] });
        return null;
      }
      return { mediaId: data.mediaId as string, path: data.path as string, title: candidate.title, subtitle: candidate.subtitle };
    }),
  );
  const covers = stored.filter((cover) => cover !== null);
  return covers.length ? reply(200, { available: true, covers }) : unavailable();
});
