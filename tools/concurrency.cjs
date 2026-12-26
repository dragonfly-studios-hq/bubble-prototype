// Races admin-affecting RPCs against the local Supabase database (`supabase start`).
// pgTAP runs in one transaction and cannot prove these; this opens real concurrent sessions.
const { Client } = require('pg');
const assert = require('node:assert/strict');

const url = process.env.DATABASE_URL || 'postgresql://postgres:postgres@127.0.0.1:54322/postgres';
const uid = (n) => `00000000-0000-4000-8000-0000000009${String(n).padStart(2, '0')}`;

async function connect() {
  const client = new Client({ connectionString: url });
  await client.connect();
  return client;
}

async function begin(client, n) {
  await client.query('begin');
  await client.query("select set_config('request.jwt.claims', $1, true)", [JSON.stringify({ sub: uid(n), role: 'authenticated' })]);
  await client.query('set local role authenticated');
}

const attempt = async (client, sql, params) => {
  try {
    await client.query(sql, params);
    return 'ok';
  } catch (error) {
    return error.message;
  }
};

async function cleanup(admin) {
  await admin.query("delete from bubble_private.bubbles where name = 'Race Test'");
  await admin.query('delete from auth.users where id = any($1::uuid[])', [[1, 2, 3, 4, 5, 6].map(uid)]);
}

async function main() {
  const admin = await connect();
  await cleanup(admin);
  for (let n = 1; n <= 6; n += 1) {
    await admin.query('insert into auth.users (id, email, email_confirmed_at) values ($1, $2, now())', [uid(n), `race${n}@example.test`]);
  }

  const [a, b] = [await connect(), await connect()];
  try {
    await begin(admin, 1);
    await admin.query("select public.save_profile('Race 1')");
    const bubbleId = (await admin.query("select public.create_bubble('Race Test', '', gen_random_uuid()) as r")).rows[0].r.bubbleId;
    await admin.query('commit');

    // Alice invites four people; they accept and become members.
    for (let n = 2; n <= 5; n += 1) {
      await begin(admin, 1);
      const token = (await admin.query('select public.create_invite($1, $2) as r', [bubbleId, `race${n}@example.test`])).rows[0].r.token;
      await admin.query('commit');
      await begin(admin, n);
      await admin.query('select public.save_profile($1)', [`Race ${n}`]);
      await admin.query('select public.accept_invite($1)', [token]);
      await admin.query('commit');
    }
    await begin(admin, 1);
    await admin.query("select public.set_member_role($1, $2, 'admin')", [bubbleId, uid(2)]);
    await admin.query('commit');

    // Two admins each try to take the third admin slot while the first holds its transaction open.
    await begin(a, 1);
    await begin(b, 2);
    const first = await attempt(a, "select public.set_member_role($1, $2, 'admin')", [bubbleId, uid(3)]);
    const secondPending = attempt(b, "select public.set_member_role($1, $2, 'admin')", [bubbleId, uid(4)]);
    await new Promise((resolve) => setTimeout(resolve, 300));
    await a.query('commit');
    const second = await secondPending;
    await b.query('commit').catch(() => {});

    const results = [first, second];
    assert.equal(results.filter((r) => r === 'ok').length, 1, `exactly one promotion wins: ${results}`);
    assert.ok(results.some((r) => /at most three admins/.test(r)), `the loser is refused: ${results}`);
    const admins = (await admin.query("select count(*)::int as n from bubble_private.members where bubble_id = $1 and role = 'admin' and status = 'active'", [bubbleId])).rows[0].n;
    assert.equal(admins, 3, 'the bubble has exactly three admins');

    // Two admins demote each other at once; one admin must remain.
    await begin(admin, 1);
    await admin.query("select public.set_member_role($1, $2, 'member')", [bubbleId, uid(3)]).catch(() => {});
    await admin.query("select public.set_member_role($1, $2, 'member')", [bubbleId, uid(4)]).catch(() => {});
    await admin.query('commit');
    await begin(a, 1);
    await begin(b, 2);
    const demoteA = await attempt(a, "select public.set_member_role($1, $2, 'member')", [bubbleId, uid(2)]);
    const demoteB = attempt(b, "select public.set_member_role($1, $2, 'member')", [bubbleId, uid(1)]);
    await new Promise((resolve) => setTimeout(resolve, 300));
    await a.query('commit');
    const demoteBResult = await demoteB;
    await b.query('commit').catch(() => {});
    const remaining = (await admin.query("select count(*)::int as n from bubble_private.members where bubble_id = $1 and role = 'admin' and status = 'active'", [bubbleId])).rows[0].n;
    assert.ok(remaining >= 1, `a bubble always keeps an admin (${demoteA} / ${demoteBResult})`);

    // Two devices of one person message Alice while the first transaction is still open: the second waits for the
    // thread, and the messages are numbered 1 and 2 with no duplicate or gap.
    await begin(a, 2);
    await begin(b, 2);
    const sentA = await attempt(a, "select public.send_dm($1, 'one', gen_random_uuid())", [uid(1)]);
    const sentBPending = attempt(b, "select public.send_dm($1, 'two', gen_random_uuid())", [uid(1)]);
    await new Promise((resolve) => setTimeout(resolve, 300));
    await a.query('commit');
    const sentB = await sentBPending;
    await b.query('commit');
    assert.deepEqual([sentA, sentB], ['ok', 'ok'], 'both messages are accepted');
    const seqs = (await admin.query('select seq from bubble_private.messages where sender_id = $1 order by seq', [uid(2)])).rows.map((r) => Number(r.seq));
    assert.deepEqual(seqs, [1, 2], 'messages are numbered once each, without gaps');

    // The same send retried from two places at once is stored once.
    await begin(a, 2);
    await begin(b, 2);
    const retryId = '10000000-0000-4000-8000-000000000001';
    const retryA = await attempt(a, "select public.send_dm($1, 'retry', $2)", [uid(1), retryId]);
    const retryBPending = attempt(b, "select public.send_dm($1, 'retry', $2)", [uid(1), retryId]);
    await new Promise((resolve) => setTimeout(resolve, 300));
    await a.query('commit');
    const retryB = await retryBPending;
    await b.query('commit');
    assert.deepEqual([retryA, retryB], ['ok', 'ok'], 'both attempts succeed');
    const stored = (await admin.query("select count(*)::int as n from bubble_private.messages where body = 'retry' and sender_id = $1", [uid(2)])).rows[0].n;
    assert.equal(stored, 1, 'a retried send creates one message');

    // Two members open the bubble at the same moment on a new day: they get the same question.
    const listBubble = (await admin.query("insert into bubble_private.bubbles (name, created_by) values ('Race Test', $1) returning id", [uid(1)])).rows[0].id;
    await admin.query("insert into bubble_private.members (bubble_id, user_id, role) values ($1, $2, 'admin'), ($1, $3, 'member')", [listBubble, uid(1), uid(2)]);
    await begin(a, 1);
    await begin(b, 2);
    const askedA = (await a.query("select public.list_questions('UTC', $1) -> 0 ->> 'id' as id", [listBubble])).rows[0].id;
    const askedBPending = b.query("select public.list_questions('UTC', $1) -> 0 ->> 'id' as id", [listBubble]);
    await new Promise((resolve) => setTimeout(resolve, 300));
    await a.query('commit');
    const askedB = (await askedBPending).rows[0].id;
    await b.query('commit');
    assert.ok(askedA, 'there is a question');
    assert.equal(askedB, askedA, 'everyone gets the same question');

    // Two members pick at the same moment: the ranking counts both.
    const items = (await admin.query("insert into bubble_private.list_items (bubble_id, category, title, added_by) select $1, 'food', t, $2 from unnest(array['One', 'Two', 'Three']) t returning id", [listBubble, uid(1)])).rows.map((r) => r.id);
    await begin(a, 1);
    await begin(b, 2);
    const pickA = await attempt(a, 'select public.pick_list_item($1, $2)', [items[0], items[1]]);
    const pickBPending = attempt(b, 'select public.pick_list_item($1, $2)', [items[2], items[0]]);
    await new Promise((resolve) => setTimeout(resolve, 300));
    await a.query('commit');
    const pickB = await pickBPending;
    await b.query('commit');
    assert.deepEqual([pickA, pickB], ['ok', 'ok'], 'both picks are accepted');
    const order = (await admin.query('select title from bubble_private.list_items where bubble_id = $1 order by score desc', [listBubble])).rows.map((r) => r.title);
    assert.deepEqual(order, ['Three', 'One', 'Two'], 'the ranking takes both picks into account');

    console.log('concurrency checks passed');
  } finally {
    await a.end();
    await b.end();
    await cleanup(admin);
    await admin.end();
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
