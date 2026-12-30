// Cuts posts off part way, as they are while someone types, and counts offers that would show up and then have to go away.
//   SDKS=/folder/with/node_modules node tools/read-post-test/typing.mjs
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { checkReading, question, SCHEMA, SYSTEM } from '../../supabase/functions/_shared/read-post.ts';

process.loadEnvFile(new URL('../../supabase/functions/.env', import.meta.url));
const Anthropic = createRequire(`${process.env.SDKS}/`)('@anthropic-ai/sdk').default;
const client = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY, maxRetries: 1, timeout: 20_000 });
const cuts = [];
for (const file of ['posts.txt', 'new-posts.txt']) {
  let context;
  for (const line of readFileSync(new URL(file, import.meta.url), 'utf8').split('\n')) {
    if (!line.trim() || line.startsWith('#')) continue;
    const parts = (text, by) => text.split(by).map((part) => part.trim()).filter(Boolean);
    if (line.startsWith('@')) {
      const [lists, things, people] = line.slice(1).split('|');
      context = { lists: parts(lists, ','), things: parts(things, ','), people: parts(people, ','), typing: true };
      continue;
    }
    const [post, thing, , flags = ''] = line.split('::').map((part) => part.trim());
    const words = post.split(' ');
    if (words.length < 5) continue;
    const share = [0.4, 0.6, 0.8][cuts.length % 3];
    cuts.push({ post, cut: `${words.slice(0, Math.max(2, Math.round(words.length * share))).join(' ')} `, context, rate: thing !== '-' && !flags.includes('p'), ask: flags.includes('a'), plan: flags.includes('p') });
  }
}
async function run(name, thinking) {
  const queue = [...cuts], bad = [], times = [];
  let early = 0, offers = 0;
  await Promise.all(Array.from({ length: 8 }, async () => {
    for (let item = queue.shift(); item; item = queue.shift()) {
      const from = performance.now();
      const answer = await client.messages.create({ model: 'claude-haiku-5-5', max_tokens: 3000, thinking: { type: thinking }, output_config: { effort: 'low', format: { type: 'json_schema', schema: SCHEMA } }, system: [{ type: 'text', text: SYSTEM, cache_control: { type: 'ephemeral' } }], messages: [{ role: 'user', content: question(item.cut, item.context) }] });
      times.push(performance.now() - from);
      const got = checkReading(answer.content.find((block) => block.type === 'text')?.text ?? '', item.cut, item.context);
      const shown = got?.plan ? ['plan'] : [got?.ask && 'ask', (got?.thing || got?.unnamed) && 'rate'].filter(Boolean);
      if (shown.length) offers += 1;
      if (shown.length && shown.every((offer) => item[offer])) early += 1;
      const wrong = shown.filter((offer) => !item[offer]);
      if (wrong.length) bad.push(`${item.cut}| ${item.post.slice(item.cut.length)}  ->  ${wrong.join('+')} ${got.thing?.name ?? got.unnamed}`);
    }
  }));
  times.sort((a, b) => a - b);
  console.log(`\n${name}: ${cuts.length} cut posts, ${offers} with an offer, ${early} right already, ${bad.length} that would go away. Half within ${Math.round(times[times.length >> 1])} ms, 95% within ${Math.round(times[Math.floor(times.length * 0.95)])} ms`);
  for (const line of bad) console.log(`  ${line}`);
}
await run('No thinking', 'disabled');
await run('Thinking a little', 'adaptive');
