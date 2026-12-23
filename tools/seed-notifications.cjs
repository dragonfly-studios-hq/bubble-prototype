// Drives a second user ("Bob") against the LOCAL Supabase stack so you can watch notifications and live updates
// in the app as yourself. Needs `supabase start`; keys come from `supabase status -o env` (or the env vars below).
//   node tools/seed-notifications.cjs setup <your-email>   Bob creates a bubble and invites you (sign in once first)
//   node tools/seed-notifications.cjs act   <your-email>   Bob replies to your post and DMs you (run it repeatedly)
// After `setup`, accept the invitation in the app. `act` creates a post as you if there isn't one yet.
if (Number(process.versions.node.split('.')[0]) < 20) {
  console.error(`Node ${process.versions.node} is too old; use Node 20 or newer (for example: volta run --node 22 node tools/seed-notifications.cjs ...).`);
  process.exit(1);
}
const { createClient } = require('@supabase/supabase-js');
const { execSync } = require('node:child_process');
const { randomUUID } = require('node:crypto');
const fs = require('node:fs');

const [mode, you] = process.argv.slice(2);
if (!['setup', 'act'].includes(mode) || !you) {
  console.error('Usage: node tools/seed-notifications.cjs <setup|act> <your-email>');
  process.exit(1);
}

const env = Object.fromEntries(
  (process.env.SUPABASE_PUBLISHABLE_KEY && process.env.SUPABASE_SECRET_KEY
    ? []
    : execSync('supabase status -o env', { stdio: ['ignore', 'pipe', 'ignore'] }).toString().split('\n')
  )
    .map((line) => line.match(/^([A-Z_]+)="?(.*?)"?$/))
    .filter(Boolean)
    .map((m) => [m[1], m[2]]),
);
const url = process.env.SUPABASE_URL ?? 'http://127.0.0.1:54321';
const publishable = process.env.SUPABASE_PUBLISHABLE_KEY ?? env.PUBLISHABLE_KEY;
const secret = process.env.SUPABASE_SECRET_KEY ?? env.SECRET_KEY;
const bobEmail = 'bob@example.test';
const stateFile = '/tmp/bubbles-seed.json';
const state = fs.existsSync(stateFile) ? JSON.parse(fs.readFileSync(stateFile, 'utf8')) : {};
const save = () => fs.writeFileSync(stateFile, JSON.stringify(state, null, 2));
const admin = createClient(url, secret, { auth: { persistSession: false } });

async function userByEmail(email) {
  const { data, error } = await admin.auth.admin.listUsers({ perPage: 1000 });
  if (error) throw error;
  return data.users.find((u) => u.email === email);
}

async function signIn(email) {
  if (!(await userByEmail(email))) {
    const { error } = await admin.auth.admin.createUser({ email, email_confirm: true });
    if (error) throw error;
  }
  const { data: link, error } = await admin.auth.admin.generateLink({ type: 'magiclink', email });
  if (error) throw error;
  const client = createClient(url, publishable, { auth: { persistSession: false } });
  const { data, error: verify } = await client.auth.verifyOtp({ token_hash: link.properties.hashed_token, type: 'email' });
  if (verify) throw verify;
  return { client, id: data.user.id };
}

const rpc = async (client, fn, args = {}) => {
  const { data, error } = await client.rpc(fn, args);
  if (error) throw new Error(`${fn}: ${error.message}`);
  return data;
};

(async () => {
  const bob = await signIn(bobEmail);
  await rpc(bob.client, 'save_profile', { p_name: 'Bob Tester' });

  if (mode === 'setup') {
    if (!(await userByEmail(you))) throw new Error(`Sign in to the app as ${you} first.`);
    const bubble = await rpc(bob.client, 'create_bubble', {
      p_name: "Bob's Bubble",
      p_description: 'Seeded for testing notifications',
      p_request: randomUUID(),
    });
    await rpc(bob.client, 'create_invite', { p_bubble: bubble.bubbleId, p_email: you });
    Object.assign(state, { bubbleId: bubble.bubbleId, bobId: bob.id, postId: null });
    save();
    console.log(`Bob invited ${you} to "Bob's Bubble". Accept it in the app (you should see an invitation notification), then run: act`);
    return;
  }

  if (!state.bubbleId) throw new Error('Run setup first.');
  const me = await signIn(you);
  if (!state.postId) {
    const post = await rpc(me.client, 'create_post', {
      p_bubble: state.bubbleId, p_kind: 'update', p_body: 'Hello from me (seeded post)', p_request: randomUUID(),
      p_activity_type: null, p_title: null, p_verdict: null, p_media: [],
    });
    state.postId = post.id;
    save();
    console.log('Created a post as you.');
  }
  const stamp = new Date().toLocaleTimeString();
  await rpc(bob.client, 'add_reply', {
    p_post: state.postId, p_parent: null, p_body: `Bob replied at ${stamp}`, p_request: randomUUID(),
  });
  await rpc(bob.client, 'send_dm', {
    p_recipient: me.id, p_body: `Bob says hi at ${stamp}`, p_request: randomUUID(),
    p_source_post: null, p_source_reply: null, p_media: [],
  });
  console.log(`Bob replied to your post and sent you a DM at ${stamp}.`);
})().catch((error) => {
  console.error(error.message ?? error);
  process.exit(1);
});
