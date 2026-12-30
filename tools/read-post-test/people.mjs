// Checks who the AI offers to tag. Each post, then the members it should name (- for nobody).
//   SDKS=/folder/with/node_modules node tools/read-post-test/people.mjs
import { createRequire } from 'node:module';
import { checkReading, question, SCHEMA, SYSTEM } from '../../supabase/functions/_shared/read-post.ts';

const people = ['Mira', 'Dev', 'Sam', 'May', 'Will', 'Mark', 'Grace Kim', 'Bob Tester', 'Theo'];
const context = { lists: ['Movies', 'Food'], things: [], people };
const POSTS = `
Dinner at Lucali with Mira and Dev :: Mira, Dev
dinner w mira and dev at lucali!! :: Mira, Dev
Sam made the best ramen of my life :: Sam
who else is coming? Theo's already in :: Theo
May and I finally saw Dune 3 :: May
flights to Lisbon in May are so cheap rn :: -
we should go back in may :: -
Will you guys be around tonight? :: -
Will finally beat me at chess :: Will
I will never eat there again :: -
Mark my words, this place is closing :: -
Mark brought his new dog to the park :: Mark
Grace is moving to Oakland!! :: Grace Kim
that meal was a moment of grace :: -
Bob and Theo ran the half marathon :: Bob Tester, Theo
watched Bob's Burgers all day :: -
Uncle Sam took half my bonus :: -
Sam Altman was at the next table lol :: -
the new Samsung is huge :: -
the dev team shipped at 2am :: -
dev is teaching me to surf :: Dev
Dev Patel is so good in this :: -
happy birthday Mira!!! :: Mira
@Mira you have to try Golden Diner :: -
@Mira and Dev split the check for once :: Dev
Theo you'd love this book :: Theo
miss you Sam :: Sam
My sister Grace had her baby :: -
Sam and Mira and Theo and I got lost in the fog :: Sam, Mira, Theo
the Theo James movie was awful :: -
May's place at 8? :: May
Whiplash with Theo was intense :: Theo
going to Mark's Deli for lunch :: -
got a will written finally, adulting :: -
I got the job! :: -
mira's cooking tonight, come hungry :: Mira
Will Ferrell cracked me up :: -
Gracie carried us at trivia :: Grace Kim
anyone want my old desk? :: -
Bobby fell asleep at the movies again :: Bob Tester
`.trim().split('\n').map((row) => row.split(' :: '));

process.loadEnvFile(new URL('../../supabase/functions/.env', import.meta.url));
const Anthropic = createRequire(`${process.env.SDKS}/`)('@anthropic-ai/sdk').default;
const client = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY, maxRetries: 1, timeout: 20_000 });
async function read(post, quick) {
  const answer = await client.messages.create({
    model: 'claude-haiku-5-5', max_tokens: quick ? 400 : 3000, thinking: { type: quick ? 'disabled' : 'adaptive' },
    output_config: { effort: 'low', format: { type: 'json_schema', schema: SCHEMA } },
    system: [{ type: 'text', text: SYSTEM, cache_control: { type: 'ephemeral' } }],
    messages: [{ role: 'user', content: question(post, context) }],
  });
  return checkReading(answer.content.find((block) => block.type === 'text')?.text ?? '', post, context);
}
for (const quick of [true, false]) {
  const queue = [...POSTS];
  const wrong = [];
  await Promise.all(Array.from({ length: 5 }, async () => {
    for (let next = queue.shift(); next; next = queue.shift()) {
      const [post, want] = next;
      const got = await read(post, quick).then((reading) => reading?.people.map((one) => one.name) ?? [], (error) => [`failed ${error.status ?? ''}`]);
      const right = want === '-' ? [] : want.split(', ');
      if ([...got].sort().join() !== [...right].sort().join()) wrong.push(`  ${post}  ->  ${got.join(', ') || 'nobody'}, not ${want === '-' ? 'nobody' : want}`);
    }
  }));
  console.log(`${quick ? 'Quick' : 'Careful'}: ${POSTS.length - wrong.length} of ${POSTS.length}\n${wrong.join('\n')}`);
}
