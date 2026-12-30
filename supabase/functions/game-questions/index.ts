// Writes a few questions for a question-of-the-day game, on the game's theme, and queues them behind the host's own.
// It is off unless GAME_AI_ENABLED is "true" and there is a key; while it is off the app shows no sign of it.
// It uses the same AI service as plan-assist (LLM_BASE_URL, LLM_API_KEY, LLM_MODEL). Every question is checked in
// _shared/game-questions.ts and then by the service's moderation check (set LLM_MODERATION=off for a service without
// one, such as tools/mock-llm.cjs). Only a host or co-host of the game's bubble can ask, and the database checks that
// again before anything is queued.
import { createClient } from 'npm:@supabase/supabase-js@2';
import { BATCH, moderationText, parseQuestions, questionMessages, unflagged } from '../_shared/game-questions.ts';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const BASE_URL = (Deno.env.get('LLM_BASE_URL') ?? 'https://api.openai.com/v1').replace(/\/+$/, '');
const API_KEY = Deno.env.get('LLM_API_KEY') ?? '';
const MODEL = Deno.env.get('LLM_MODEL') ?? 'gpt-4o-mini';
const MODERATE = Deno.env.get('LLM_MODERATION') !== 'off';
const ON = API_KEY !== '' && Deno.env.get('GAME_AI_ENABLED') === 'true';

// Each call costs money, so each person is limited. Kept in memory, so a restart resets it.
const MIN_GAP_MS = 5_000;
const PER_HOUR = 10;
const log = new Map<string, number[]>();

const reply = (status: number, body: Record<string, unknown>) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

async function llm(path: string, body: Record<string, unknown>) {
  const response = await fetch(`${BASE_URL}${path}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${API_KEY}` },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(25_000),
  }).catch(() => null);
  return response?.ok ? await response.json().catch(() => null) : null;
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
  if (!ON) return reply(200, { available: false });
  if (input.action === 'status') return reply(200, { available: true });
  if (typeof input.gameId !== 'string' || !UUID.test(input.gameId)) return reply(422, { message: 'Choose a game.' });

  const now = Date.now();
  const recent = (log.get(user.id) ?? []).filter((at) => now - at < 3_600_000);
  if (recent.length >= PER_HOUR || now - (recent.at(-1) ?? 0) < MIN_GAP_MS) return reply(429, { message: 'Wait a moment and try again.' });

  const brief = await admin.rpc('game_ai_brief', { p_user: user.id, p_game: input.gameId });
  if (brief.error) return reply(404, { message: 'Game not found.' });
  const { theme, room, avoid } = brief.data as { theme: string; room: number; avoid: string[] };
  if (room < 1) return reply(422, { message: 'Use up the questions you have first.' });
  log.set(user.id, [...recent, now]);

  const data = await llm('/chat/completions', {
    model: MODEL,
    temperature: 0.8,
    response_format: { type: 'json_object' },
    messages: questionMessages(theme, avoid, BATCH),
  });
  let questions = parseQuestions(data?.choices?.[0]?.message?.content, avoid, room);
  if (questions.length > 0 && MODERATE) {
    const checked = await llm('/moderations', { input: questions.map(moderationText) });
    questions = unflagged(questions, checked);
  }
  if (questions.length === 0) return reply(502, { message: 'I couldn’t write good questions just now. Try again.' });

  const queued = await admin.rpc('queue_ai_questions', { p_user: user.id, p_game: input.gameId, p_items: questions });
  if (queued.error) return reply(404, { message: 'Game not found.' });
  return reply(200, { available: true, added: queued.data as number });
});
