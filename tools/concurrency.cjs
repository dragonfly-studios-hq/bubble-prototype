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
