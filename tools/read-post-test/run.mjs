// Runs every post in posts.txt (or new-posts.txt, when named) through each AI with the same words the read-post function uses, and counts mistakes,
// speed and cost. Keys come from supabase/functions/.env and are never printed. It spends real money: well under $1.
//   SDKS=/folder/with/node_modules node tools/read-post-test/run.mjs          (--dry checks the scoring for free)
import { readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { checkReading, question, SCHEMA, SYSTEM } from '../../supabase/functions/_shared/read-post.ts';

const here = new URL('.', import.meta.url);
const dry = process.argv.includes('--dry');
const AT_ONCE = 5;
const split = (text, by) => text.split(by).map((part) => part.trim()).filter(Boolean);

let context;
const posts = [];
for (const line of readFileSync(new URL(process.argv.slice(2).find((arg) => arg.endsWith('.txt')) ?? 'posts.txt', here), 'utf8').split('\n')) {
  if (!line.trim() || line.startsWith('#')) continue;
  if (line.startsWith('@')) {
    const [lists, things, people] = line.slice(1).split('|');
    context = { lists: split(lists, ','), things: split(things, ','), people: split(people, ',') };
    continue;
  }
  const [post, thing, list, flags = ''] = line.split('::').map((part) => part.trim());
  posts.push({ post, context, things: thing.split('/'), list, flags: split(flags, '/') });
}

const bare = (text) => text.normalize('NFD').replace(/\p{M}/gu, '').replace(/[^\p{L}\p{N}]+/gu, ' ').trim().toLowerCase().replace(/^the /, '');
/** Every way the answer is off. "extra" is an offer nobody should see, which is worse than one that is missing. */
function mistakes({ things, list, flags }, got) {
  const out = [];
  // The app shows only the plan when there is one.
  const said = got?.plan && flags.includes('p') ? undefined : got?.thing?.said;
  const hidden = got?.plan && flags.includes('p') ? '' : got?.unnamed;
  if (things.includes('?') && !things.includes('-') && !hidden && !said) out.push('missed the unnamed thing');
  if (hidden && !things.includes('?')) out.push(`extra unnamed "${hidden}"`);
  if (!said && !things.includes('-') && !things.includes('?')) out.push('missed the thing');
  else if (said && things.every((name) => name === '-' || name === '?')) out.push(`extra thing "${said}"`);
  else if (said && !things.some((name) => bare(name) === bare(said))) out.push(`wrong thing "${said}"`);
  else if (said && list === '+' && got.list) out.push(`forced into "${got.list}"`);
  else if (said && list === '+' && !got.names.length) out.push('no name for a new list');
  else if (said && list && list !== '~' && list !== '+' && got.list !== list) out.push(`list "${got.list || 'none'}", not "${list}"`);
  const want = { ask: flags.includes('a'), plan: flags.includes('p') };
  if (flags[0] === '?a') return got?.plan ? [...out, 'extra plan'] : out;
  if (flags.length === 2) return got?.ask || got?.plan ? out : [...out, 'missed ask or plan'];
  // An invitation often asks something too, and the app shows only the plan then.
  if (got?.plan && !want.plan) out.push('extra plan');
  if (!got?.plan && want.plan) out.push('missed plan');
  if (got?.ask && !want.ask && !want.plan) out.push('extra ask');
  if (!got?.ask && want.ask) out.push('missed ask');
  return out;
}

if (!dry) process.loadEnvFile(new URL('../../supabase/functions/.env', here));
const load = dry ? null : createRequire(`${process.env.SDKS}/`);
function claude(model, thinking) {
  const Anthropic = load('@anthropic-ai/sdk').default;
  const client = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY, maxRetries: 0, timeout: 20_000 });
  return async (post, context) => {
    const answer = await client.messages.create({
      model,
      max_tokens: thinking ? 3000 : 400,
      thinking: { type: thinking ? 'adaptive' : 'disabled' },
      output_config: { effort: 'low', format: { type: 'json_schema', schema: SCHEMA } },
      system: [{ type: 'text', text: SYSTEM, cache_control: { type: 'ephemeral' } }],
      messages: [{ role: 'user', content: question(post, context) }],
    });
    const { input_tokens: fresh, output_tokens: out, cache_read_input_tokens: read = 0, cache_creation_input_tokens: made = 0 } = answer.usage;
    const text = answer.stop_reason === 'end_turn' ? answer.content.find((block) => block.type === 'text')?.text : '';
    return { text: text ?? '', dollars: (fresh * 0.1 + made * 0.125 + read * 0.01 + out * 0.5) / 1e6 };
  };
}
function openai(model, effort) {
  const OpenAI = load('openai').default;
  const client = new OpenAI({ apiKey: process.env.OPENAI_API_KEY, maxRetries: 0, timeout: 20_000 });
  return async (post, context) => {
    const answer = await client.responses.create({
      model,
      store: false,
      max_output_tokens: effort === 'none' ? 400 : 3000,
      reasoning: { effort },
      instructions: SYSTEM,
      input: question(post, context),
      text: { format: { type: 'json_schema', name: 'reading', schema: SCHEMA, strict: true } },
    });
    const read = answer.usage.input_tokens_details?.cached_tokens ?? 0;
    return { text: answer.status === 'completed' ? answer.output_text : '', dollars: ((answer.usage.input_tokens - read) * 0.1 + read * 0.01 + answer.usage.output_tokens * 0.5) / 1e6 };
  };
}
/** Gives back the right answers, or nothing at all, to check the scoring itself. */
const pretend = (right) => (post) => {
  const { things, list, flags, context } = posts.find((item) => item.post === post);
  const name = things[0];
  return { dollars: 0, text: right ? JSON.stringify({ thing: name === '-' || name === '?' ? null : { said: name, name }, unnamed: name === '?' ? 'thing' : '', list: context.lists.includes(list) ? list : '', names: ['New'], ask: flags.includes('a'), plan: flags.includes('p') }) : '' };
};

const runs = dry
  ? { 'all right': pretend(true), 'all empty': pretend(false) }
  : {
      ...(process.env.ANTHROPIC_API_KEY && { 'Claude Haiku 5.5': claude('claude-haiku-5-5', false), 'Claude Haiku 5.5, thinking a little': claude('claude-haiku-5-5', true) }),
      ...(process.env.OPENAI_API_KEY && { 'GPT-6 Luna': openai('gpt-6-luna', 'none'), 'GPT-6 Luna, thinking a little': openai('gpt-6-luna', 'low') }),
    };

async function run(name, ask) {
  await Promise.resolve(ask(posts[0].post, posts[0].context)).catch(() => null); // The first call also opens the connection.
  const queue = posts.map((item, i) => [i, item]);
  const rows = [];
  await Promise.all(Array.from({ length: AT_ONCE }, async () => {
    for (let next = queue.shift(); next; next = queue.shift()) {
      const [i, item] = next;
      const from = performance.now();
      try {
        const { text, dollars } = await ask(item.post, item.context);
        const got = checkReading(text, item.post, item.context);
        rows[i] = { post: item.post, ms: performance.now() - from, dollars, got, wrong: mistakes(item, got) };
      } catch (error) {
        rows[i] = { post: item.post, ms: 0, dollars: 0, got: null, wrong: [], failed: `${error.status ?? ''} ${error.name}` };
      }
    }
  }));
  const done = rows.filter((row) => !row.failed);
  const ms = done.map((row) => row.ms).sort((a, b) => a - b);
  const at = (share) => Math.round(ms[Math.min(ms.length - 1, Math.floor(ms.length * share))] ?? 0);
  const failed = rows.filter((row) => row.failed);
  return {
    name, rows,
    line: { right: `${done.filter((row) => !row.wrong.length).length} of ${done.length}`, extra: done.filter((row) => row.wrong.some((w) => /^(extra|wrong)/.test(w))).length, missed: done.filter((row) => row.wrong.some((w) => w.startsWith('missed'))).length, 'other': done.filter((row) => row.wrong.some((w) => /^(list|forced|no name)/.test(w))).length, 'half within ms': at(0.5), '95% within ms': at(0.95), '$ per 1,000 reads': +((done.reduce((sum, row) => sum + row.dollars, 0) / (done.length || 1)) * 1000).toFixed(3), failed: failed.length ? `${failed.length} (${failed[0].failed})` : 0 },
  };
}

// ONLY=Haiku runs just the ones with that in their name.
const results = await Promise.all(Object.entries(runs).filter(([name]) => name.includes(process.env.ONLY ?? '')).map(([name, ask]) => run(name, ask)));
console.table(Object.fromEntries(results.map(({ name, line }) => [name, line])));
if (!dry) {
  writeFileSync(`${process.env.SDKS}/results-${process.argv.includes('new-posts.txt') ? 'new' : 'main'}.json`, JSON.stringify(results, null, 1));
  for (const { name, rows } of results) {
    console.log(`\n${name}`);
    for (const row of rows) if (row.wrong.length) console.log(`  ${row.post}  ->  ${row.wrong.join('; ')}`);
  }
}
