// Helps a host write a plan: fills in the form from their description, and makes cover pictures to choose from. It also
// reads a chat message into a card.
// Signed-in members only. Both talk to an OpenAI-compatible service, set by LLM_BASE_URL, LLM_API_KEY, LLM_MODEL
// (text) and LLM_IMAGE_MODEL / LLM_IMAGE_SIZE (pictures). With no LLM_API_KEY the function says it is unavailable and
// the app carries on without it. `tools/mock-llm.cjs` is a stand-in service for working without a real key.
import { createClient } from 'npm:@supabase/supabase-js@2';
import {
  autofillMessages,
  COVER_COUNT,
  coverPrompts,
  fromBase64,
  MAX_DESCRIPTION,
  MIN_DESCRIPTION,
  parseAutofill,
  realDate,
  sniffImage,
} from '../_shared/plan-assist.ts';
import { cardMessages, parseCard } from '../_shared/update-card.ts';

const BUCKET = 'bubble-media';
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MAX_IMAGE_BYTES = 20 * 1024 * 1024;

const BASE_URL = (Deno.env.get('LLM_BASE_URL') ?? 'https://api.openai.com/v1').replace(/\/+$/, '');
const API_KEY = Deno.env.get('LLM_API_KEY') ?? '';
const MODEL = Deno.env.get('LLM_MODEL') ?? 'gpt-4o-mini';
const IMAGE_MODEL = Deno.env.get('LLM_IMAGE_MODEL') ?? 'gpt-image-1';
const IMAGE_SIZE = Deno.env.get('LLM_IMAGE_SIZE') ?? '1536x1024';

// Each call costs money, so each person is limited. Kept in memory, so a restart resets it.
const MIN_GAP_MS = { autofill: 1_000, card: 1_000, covers: 4_000 };
const COVERS_PER_HOUR = 30;
const lastCall = new Map<string, number>();
const coverLog = new Map<string, number[]>();

const reply = (status: number, body: Record<string, unknown>) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
const unavailable = () => reply(200, { available: false });

async function llm(path: string, body: Record<string, unknown>, timeoutMs: number) {
  const response = await fetch(`${BASE_URL}${path}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${API_KEY}` },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(timeoutMs),
  }).catch(() => null);
  if (!response?.ok) return null;
  return await response.json().catch(() => null);
}

async function pictureBytes(prompt: string): Promise<Uint8Array | null> {
  const data = await llm('/images/generations', { model: IMAGE_MODEL, prompt, size: IMAGE_SIZE, n: 1 }, 120_000);
  const item = data?.data?.[0];
  if (typeof item?.b64_json === 'string') return fromBase64(item.b64_json);
  if (typeof item?.url === 'string') {
    const file = await fetch(item.url, { signal: AbortSignal.timeout(30_000) }).catch(() => null);
    return file?.ok ? new Uint8Array(await file.arrayBuffer()) : null;
  }
  return null;
}

Deno.serve(async (request) => {
  if (request.method !== 'POST') return reply(405, { message: 'Use POST.' });
  const token = request.headers.get('Authorization')?.replace(/^Bearer\s+/i, '');
  const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data: auth } = token ? await admin.auth.getUser(token) : { data: { user: null } };
  const user = auth.user;
  if (!user) return reply(401, { message: 'Your session has ended. Sign in again.' });

  const input = await request.json().catch(() => ({}));
  const action = (['autofill', 'card', 'covers'] as const).find((name) => name === input.action);
  if (!action) return reply(422, { message: 'Choose autofill, card or covers.' });
  const description = typeof input.description === 'string' ? input.description.trim() : '';
  if (description.length > MAX_DESCRIPTION) return reply(422, { message: 'Use up to 2000 characters for the description.' });

  if (!API_KEY) return unavailable();

  const now = Date.now();
  if (now - (lastCall.get(`${action}:${user.id}`) ?? 0) < MIN_GAP_MS[action]) return reply(429, { message: 'Wait a moment and try again.' });

  if (action === 'autofill') {
    const today = realDate(input.today);
    const timeZone = typeof input.timeZone === 'string' && input.timeZone.length <= 64 ? input.timeZone : 'UTC';
    if (description.length < MIN_DESCRIPTION || !today) return reply(422, { message: 'Describe the plan first.' });
    lastCall.set(`autofill:${user.id}`, now);
    const data = await llm(
      '/chat/completions',
      { model: MODEL, temperature: 0.2, response_format: { type: 'json_object' }, messages: autofillMessages(description, today, timeZone) },
      20_000,
    );
    const content = data?.choices?.[0]?.message?.content;
    if (typeof content !== 'string') return reply(502, { message: 'Autofill isn’t available right now.' });
    return reply(200, { available: true, autofill: parseAutofill(content, today) });
  }

  if (action === 'card') {
    if (!description) return reply(422, { message: 'Say what you did first.' });
    lastCall.set(`card:${user.id}`, now);
    const data = await llm('/chat/completions', { model: MODEL, response_format: { type: 'json_object' }, messages: cardMessages(description) }, 8_000);
    const content = data?.choices?.[0]?.message?.content;
    if (typeof content !== 'string') return reply(502, { message: 'That isn’t available right now.' });
    return reply(200, { available: true, card: parseCard(content) });
  }

  const bubbleId = input.bubbleId;
  const title = typeof input.title === 'string' ? input.title.trim().slice(0, 120) : '';
  if (typeof bubbleId !== 'string' || !UUID.test(bubbleId)) return reply(422, { message: 'Choose a bubble.' });
  if (!title && description.length < MIN_DESCRIPTION) return reply(422, { message: 'Describe the plan first.' });

  const recent = (coverLog.get(user.id) ?? []).filter((at) => now - at < 3_600_000);
  if (recent.length + COVER_COUNT > COVERS_PER_HOUR) return reply(429, { message: 'You’ve made a lot of covers. Try again later.' });
  coverLog.set(user.id, [...recent, ...Array(COVER_COUNT).fill(now)]);
  lastCall.set(`covers:${user.id}`, now);

  let notMember = false;
  const made = await Promise.all(
    coverPrompts(title, description).map(async (prompt) => {
      const bytes = await pictureBytes(prompt);
      const info = bytes && bytes.length <= MAX_IMAGE_BYTES ? sniffImage(bytes) : null;
      if (!bytes || !info) return null;
      const { data, error } = await admin.rpc('create_generated_media', {
        p_user: user.id,
        p_bubble: bubbleId,
        p_content_type: info.contentType,
        p_byte_size: bytes.length,
        p_width: info.width,
        p_height: info.height,
      });
      if (error) {
        if (/Bubble not found/i.test(error.message)) notMember = true;
        return null;
      }
      const stored = await admin.storage.from(BUCKET).upload(data.path, bytes, { contentType: info.contentType, upsert: false });
      if (stored.error) {
        await admin.rpc('forget_media', { p_ids: [data.mediaId] });
        return null;
      }
      return { mediaId: data.mediaId as string, path: data.path as string };
    }),
  );
  if (notMember) return reply(404, { message: 'Bubble not found.' });
  const covers = made.filter((cover) => cover !== null);
  if (covers.length === 0) return reply(502, { message: 'Covers aren’t available right now. Try again.' });
  return reply(200, { available: true, covers });
});
