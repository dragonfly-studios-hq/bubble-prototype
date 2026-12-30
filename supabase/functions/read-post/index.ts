// Reads a post while it is being written and says what the app could offer: a rating, an ask or a plan.
// Signed-in members only. It talks to Claude with ANTHROPIC_API_KEY, which stays on the server and never reaches the
// app. With no key it says it is unavailable. Posts are not logged or saved here.
import Anthropic from 'npm:@anthropic-ai/sdk@1.25.0';
import { createClient } from 'npm:@supabase/supabase-js@2';
import { checkReading, MAX_POST, question, readContext, SCHEMA, SYSTEM } from '../_shared/read-post.ts';

const API_KEY = Deno.env.get('ANTHROPIC_API_KEY') ?? '';
const MODEL = Deno.env.get('READ_POST_MODEL') ?? 'claude-haiku-5-5';
// A late offer is no use, so it gives up early and never tries twice.
const claude = API_KEY ? new Anthropic({ apiKey: API_KEY, timeout: 6_000, maxRetries: 0 }) : null;

// Each call costs money, so each person is limited. Kept in memory, so a restart resets it.
// One post takes about ten reads while it is typed.
const PER_HOUR = 900;
const log = new Map<string, number[]>();

const reply = (status: number, body: Record<string, unknown>) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
  auth: { persistSession: false, autoRefreshToken: false },
});

Deno.serve(async (request) => {
  if (request.method !== 'POST') return reply(405, { message: 'Use POST.' });
  const token = request.headers.get('Authorization')?.replace(/^Bearer\s+/i, '');
  const { data: auth } = token ? await admin.auth.getUser(token) : { data: { user: null } };
  if (!auth.user) return reply(401, { message: 'Your session has ended. Sign in again.' });
  if (!claude) return reply(200, { available: false });

  const input = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  const post = typeof input?.text === 'string' ? input.text : '';
  if (!input || !post.trim() || post.length > MAX_POST) return reply(422, { message: 'Write something first.' });

  const now = Date.now();
  const recent = (log.get(auth.user.id) ?? []).filter((at) => now - at < 3_600_000);
  if (recent.length >= PER_HOUR) return reply(429, { message: 'Wait a little and try again.' });
  log.set(auth.user.id, [...recent, now]);

  const context = readContext(input);
  const quick = input.quick === true;
  try {
    const answer = await claude.messages.create({
      model: MODEL,
      // Quick reads keep up with typing. The last one thinks a little, which makes clearly fewer mistakes (tools/read-post-test).
      max_tokens: quick ? 400 : 3000,
      thinking: { type: quick ? 'disabled' : 'adaptive' },
      output_config: { effort: 'low', format: { type: 'json_schema', schema: SCHEMA } },
      system: [{ type: 'text', text: SYSTEM, cache_control: { type: 'ephemeral' } }],
      messages: [{ role: 'user', content: question(post, context) }],
    });
    const said = answer.content.find((block) => block.type === 'text');
    // Declined or cut short: there is simply nothing to offer.
    const reading = answer.stop_reason === 'end_turn' && said?.type === 'text' ? checkReading(said.text, post, context) : null;
    return reply(200, { available: true, reading });
  } catch (error) {
    console.error('read-post', error instanceof Anthropic.APIError ? `${error.status} ${error.type ?? ''}` : 'failed');
    return reply(502, { message: 'That isn’t available right now.' });
  }
});
