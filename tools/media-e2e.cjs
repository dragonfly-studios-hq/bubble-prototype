// End-to-end media check against the LOCAL Supabase stack (needs `supabase start` and `supabase functions serve`).
// Env: SUPABASE_PUBLISHABLE_KEY, SUPABASE_SECRET_KEY, and SUPABASE_SERVICE_ROLE_JWT (SERVICE_ROLE_KEY from
// `supabase status -o env`; the Edge Runtime only accepts that JWT form for the cleanup function).
// Run: node tools/media-e2e.cjs <bubbleId> <memberEmailA> <memberEmailB> <outsiderEmail> <fixtureDir>
// The fixture dir needs photo.jpg, clip.mp4 (under 30 s), long.mp4 (over 30 s) and clip.mov (QuickTime).
const { createClient } = require('@supabase/supabase-js');
const { randomUUID } = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');

const url = process.env.SUPABASE_URL ?? 'http://127.0.0.1:54321';
const publishable = process.env.SUPABASE_PUBLISHABLE_KEY;
const secret = process.env.SUPABASE_SECRET_KEY;
const serviceJwt = process.env.SUPABASE_SERVICE_ROLE_JWT;
if (!publishable || !secret || !serviceJwt) {
  throw new Error('Set SUPABASE_PUBLISHABLE_KEY, SUPABASE_SECRET_KEY and SUPABASE_SERVICE_ROLE_JWT (see `supabase status -o env`).');
}

const [bubble, emailA, emailB, outsider, dir] = process.argv.slice(2);
const admin = createClient(url, secret, { auth: { persistSession: false } });

async function signIn(email) {
  const client = createClient(url, publishable, { auth: { persistSession: false } });
  const { data: link, error } = await admin.auth.admin.generateLink({ type: 'magiclink', email });
  if (error) throw error;
  const { error: verify } = await client.auth.verifyOtp({ token_hash: link.properties.hashed_token, type: 'email' });
  if (verify) throw verify;
  return client;
}

const rpc = async (client, fn, args) => {
  const { data, error } = await client.rpc(fn, args);
  if (error) throw new Error(`${fn}: ${error.message}`);
  return data;
};

async function reserve(client, file, type, durationMs = null) {
  const bytes = fs.readFileSync(path.join(dir, file));
  const reservation = await rpc(client, 'begin_upload', {
    p_bubble: bubble, p_content_type: type, p_byte_size: bytes.length, p_duration_ms: durationMs,
    p_width: null, p_height: null, p_request: randomUUID(),
  });
  return { ...reservation, bytes };
}

async function upload(client, reservation, bytes = reservation.bytes, type) {
  return client.storage.from('bubble-media').upload(reservation.path, bytes, { contentType: type, upsert: false });
}

async function finish(client, mediaId) {
  const { data: { session } } = await client.auth.getSession();
  const response = await fetch(`${url}/functions/v1/finish-upload`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${session.access_token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ mediaId }),
  });
  return { status: response.status, body: await response.json() };
}

async function main() {
  const a = await signIn(emailA);
  const b = await signIn(emailB);
  const eve = await signIn(outsider);
  const results = [];
  const check = async (name, fn) => {
    await fn();
    results.push(name);
    console.log('ok  ', name);
  };

  let photo;
  await check('photo: reserve, upload, finish, attach to a post', async () => {
    photo = await reserve(a, 'photo.jpg', 'image/jpeg');
    const { error } = await upload(a, photo, photo.bytes, 'image/jpeg');
    assert.equal(error, null);
    const done = await finish(a, photo.mediaId);
    assert.equal(done.status, 200, JSON.stringify(done.body));
    assert.equal((await finish(a, photo.mediaId)).status, 200, 'finishing twice is fine');
    const post = await rpc(a, 'create_post', {
      p_bubble: bubble, p_kind: 'update', p_body: 'Look at this', p_request: randomUUID(), p_media: [photo.mediaId],
    });
    assert.equal(post.attachments.length, 1);
    assert.equal(post.attachments[0].contentType, 'image/jpeg');
    photo.postId = post.id;
  });

  await check('a member can sign a URL and download the exact bytes', async () => {
    const { data, error } = await b.storage.from('bubble-media').createSignedUrl(photo.path, 60);
    assert.equal(error, null);
    const body = Buffer.from(await (await fetch(data.signedUrl)).arrayBuffer());
    assert.ok(body.equals(photo.bytes));
    const feed = await rpc(b, 'list_feed', { p_bubble: bubble, p_before_at: null, p_before_id: null, p_limit: 5 });
    assert.ok(feed.items.some((p) => p.id === photo.postId && p.attachments.length === 1));
  });

  await check('an outsider cannot sign or read the file', async () => {
    const { data, error } = await eve.storage.from('bubble-media').createSignedUrl(photo.path, 60);
    assert.ok(error || !data?.signedUrl);
    const direct = await eve.storage.from('bubble-media').download(photo.path);
    assert.ok(direct.error);
  });

  await check('an outsider cannot reserve an upload in the bubble', async () => {
    await assert.rejects(reserve(eve, 'photo.jpg', 'image/jpeg'));
  });

  await check('a member cannot upload onto someone else’s reservation', async () => {
    const mine = await reserve(a, 'photo.jpg', 'image/jpeg');
    const { error } = await upload(b, mine, mine.bytes, 'image/jpeg');
    assert.ok(error);
  });

  await check('a finished upload cannot be overwritten', async () => {
    const { error } = await upload(a, photo, Buffer.from('replacement'), 'image/jpeg');
    assert.ok(error);
  });

  await check('a file that is not what it claims is rejected and removed', async () => {
    const fake = await reserve(a, 'photo.jpg', 'image/png');
    const { error } = await upload(a, fake, fake.bytes, 'image/png');
    assert.equal(error, null);
    const done = await finish(a, fake.mediaId);
    assert.equal(done.status, 422);
    const gone = await admin.storage.from('bubble-media').download(fake.path);
    assert.ok(gone.error, 'object removed');
    await assert.rejects(rpc(a, 'create_post', {
      p_bubble: bubble, p_kind: 'update', p_body: 'x', p_request: randomUUID(), p_media: [fake.mediaId],
    }), /finished uploading/);
  });

  await check('finishing without an upload fails and nothing becomes attachable', async () => {
    const empty = await reserve(a, 'photo.jpg', 'image/jpeg');
    assert.equal((await finish(a, empty.mediaId)).status, 409);
    await assert.rejects(rpc(a, 'create_post', {
      p_bubble: bubble, p_kind: 'update', p_body: 'x', p_request: randomUUID(), p_media: [empty.mediaId],
    }), /finished uploading/);
  });

  await check('someone else cannot finish my upload', async () => {
    const mine = await reserve(a, 'photo.jpg', 'image/jpeg');
    await upload(a, mine, mine.bytes, 'image/jpeg');
    assert.equal((await finish(b, mine.mediaId)).status, 404);
    await assert.rejects(rpc(b, 'create_post', {
      p_bubble: bubble, p_kind: 'update', p_body: 'x', p_request: randomUUID(), p_media: [mine.mediaId],
    }));
  });

  await check('an MP4 under 30 s is accepted with its real duration', async () => {
    const clip = await reserve(a, 'clip.mp4', 'video/mp4', 5000);
    assert.equal((await upload(a, clip, clip.bytes, 'video/mp4')).error, null);
    assert.equal((await finish(a, clip.mediaId)).status, 200);
    const post = await rpc(a, 'create_post', {
      p_bubble: bubble, p_kind: 'update', p_body: '', p_request: randomUUID(), p_media: [clip.mediaId, photo.mediaId].slice(0, 1),
    });
    assert.ok(Math.abs(post.attachments[0].durationMs - 5000) < 200, `duration ${post.attachments[0].durationMs}`);
  });

  await check('a video that is really over 30 s is rejected even if declared short', async () => {
    const long = await reserve(a, 'long.mp4', 'video/mp4', 20000);
    assert.equal((await upload(a, long, long.bytes, 'video/mp4')).error, null);
    const done = await finish(a, long.mediaId);
    assert.equal(done.status, 422);
    assert.match(done.body.message, /30 seconds/);
  });

  await check('a QuickTime file declared as MP4 is rejected with a retry message', async () => {
    const mov = await reserve(a, 'clip.mov', 'video/mp4', 3000);
    assert.equal((await upload(a, mov, mov.bytes, 'video/mp4')).error, null);
    assert.equal((await finish(a, mov.mediaId)).status, 422);
  });

  await check('an oversized declaration is refused before any upload', async () => {
    await assert.rejects(rpc(a, 'begin_upload', {
      p_bubble: bubble, p_content_type: 'image/jpeg', p_byte_size: 20971521, p_duration_ms: null,
      p_width: null, p_height: null, p_request: randomUUID(),
    }), /20 MB/);
  });

  await check('deleting the post lets cleanup remove the file', async () => {
    await rpc(a, 'delete_post', { p_post: photo.postId });
    const { data: { session } } = await a.auth.getSession();
    const denied = await fetch(`${url}/functions/v1/cleanup-media`, {
      method: 'POST', headers: { Authorization: `Bearer ${session.access_token}` },
    });
    assert.equal(denied.status, 401, 'only the service key may run cleanup');
    const run = await fetch(`${url}/functions/v1/cleanup-media`, {
      method: 'POST', headers: { Authorization: `Bearer ${serviceJwt}` },
    });
    const summary = await run.json();
    assert.equal(run.status, 200, JSON.stringify(summary));
    assert.ok(summary.removed >= 1);
    const gone = await admin.storage.from('bubble-media').download(photo.path);
    assert.ok(gone.error, 'object removed from storage');
    const stale = await rpc(admin, 'stale_media', { p_limit: 100 });
    assert.ok(!stale.some((item) => item.id === photo.mediaId), 'row forgotten');
  });

  console.log(`\n${results.length} checks passed`);
}

main().catch((error) => {
  console.error('FAILED:', error.message);
  process.exit(1);
});
