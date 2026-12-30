// Turns something a member asks for ("move it to Jan 10", "remind me on Friday") into one step the app can offer.
// It changes nothing itself: the app shows the step, and the member's own tap carries it out with their own access.
// It uses the same AI service as plan-assist (LLM_BASE_URL, LLM_API_KEY, LLM_MODEL). It is off unless AGENT_ENABLED is
// "true" and there is a key; while it is off the app shows no sign of it.
import { createClient } from 'npm:@supabase/supabase-js@2';
import { agentMessages, MAX_ASK, parseStep, readPlan } from '../_shared/agent.ts';
import { realDate } from '../_shared/plan-assist.ts';

const BASE_URL = (Deno.env.get('LLM_BASE_URL') ?? 'https://api.openai.com/v1').replace(/\/+$/, '');
const API_KEY = Deno.env.get('LLM_API_KEY') ?? '';
const MODEL = Deno.env.get('LLM_MODEL') ?? 'gpt-4o-mini';
const ON = API_KEY !== '' && Deno.env.get('AGENT_ENABLED') === 'true';

// Each call costs money, so each person is limited. Kept in memory, so a restart resets it.
const MIN_GAP_MS = 1_500;
const PER_HOUR = 40;
const log = new Map<string, number[]>();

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

  const input = await request.json().catch(() => ({}));
  if (!ON) return reply(200, { available: false });
  if (input.action === 'status') return reply(200, { available: true });

  const ask = typeof input.ask === 'string' ? input.ask.trim() : '';
  const today = realDate(input.today);
  if (!ask || ask.length > MAX_ASK || !today) return reply(422, { message: 'Ask in up to 500 characters.' });
  const clock = typeof input.now === 'string' && /^\d{2}:\d{2}$/.test(input.now) ? input.now : '12:00';
  const plan = readPlan(input.plan);
  // Only narrows what Fizz may suggest. Carrying a step out is checked again by the database, as the person.
  const can = { place: input.can?.place === true, game: input.can?.game === true };

  const now = Date.now();
  const recent = (log.get(auth.user.id) ?? []).filter((at) => now - at < 3_600_000);
  if (recent.length >= PER_HOUR || now - (recent.at(-1) ?? 0) < MIN_GAP_MS) return reply(429, { message: 'Wait a moment and try again.' });
  log.set(auth.user.id, [...recent, now]);

  const response = await fetch(`${BASE_URL}/chat/completions`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${API_KEY}` },
    body: JSON.stringify({ model: MODEL, response_format: { type: 'json_object' }, messages: agentMessages(ask, today, clock, plan, can) }),
    signal: AbortSignal.timeout(20_000),
  }).catch(() => null);
  const data = response?.ok ? await response.json().catch(() => null) : null;
  const content = data?.choices?.[0]?.message?.content;
  if (typeof content !== 'string') return reply(502, { message: 'I can’t help right now. Try again in a bit.' });
  return reply(200, { available: true, step: parseStep(content, today, plan, can) });
});
