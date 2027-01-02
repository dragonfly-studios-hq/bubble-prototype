import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { PGlite } from '@electric-sql/pglite';
import { setupDb } from '../../../tools/pglite-db.cjs';
import { BubbleError, schemas, createApi, createMediaApi, newRequestId, toBubbleError, type MediaClient, type MediaType, type RpcClient } from '../src';

// Runs the real migration in PGlite and calls it through the same client wrapper the apps use,
// so these tests fail if a schema here drifts from what the database actually returns.
const uid = (n: number) => `00000000-0000-4000-8000-00000000000${n}`;
const db = new PGlite();

function clientFor(n: number): RpcClient {
  return {
    rpc: async (fn: string, args: Record<string, unknown> = {}) => {
      const keys = Object.keys(args);
      const call = `select public.${fn}(${keys.map((k, i) => `${k} => $${i + 1}`).join(', ')}) as value`;
      try {
        const value = await db.transaction(async (tx) => {
          await tx.exec('set local role authenticated');
          await tx.query("select set_config('request.jwt.claim.sub', $1, true)", [uid(n)]);
          return (await tx.query<{ value: unknown }>(call, keys.map((k) => args[k]))).rows[0]!.value;
        });
        // PostgREST reports a void function as null; PGlite renders it as an empty string.
        return { data: value === '' ? null : (value ?? null), error: null };
      } catch (error) {
        return { data: null, error: { message: (error as Error).message } };
      }
    },
  };
}

const alice = createApi(clientFor(1));
const bob = createApi(clientFor(2));
const cara = createApi(clientFor(3));
const eve = createApi(clientFor(5));

async function code(promise: Promise<unknown>) {
  try {
    await promise;
  } catch (error) {
    return (error as BubbleError).code;
  }
  return 'resolved';
}

beforeAll(async () => {
  await setupDb(db);
  await db.query(
    `insert into auth.users values ($1,'alice@example.test',now()),($2,'bob@example.test',now()),
     ($3,'cara@example.test',now()),($4,'eve@example.test',null)`,
    [uid(1), uid(2), uid(3), uid(5)],
  );
}, 60_000);
afterAll(() => db.close());

describe('API against the real migration', () => {
  let bubbleId: string;

  it('creates a profile and a bubble, and replays a retried request id', async () => {
    expect((await alice.getAccount()).displayName).toBeNull();
    await alice.saveProfile('  Alice ');
    const requestId = newRequestId();
    const created = await alice.createBubble({ name: ' Brunch ', description: 'Weekends', requestId });
    bubbleId = created.bubbleId;
    expect(await alice.createBubble({ name: 'Brunch', description: 'Weekends', requestId })).toEqual(created);
    expect(await code(alice.createBubble({ name: 'Other', requestId }))).toBe('request_conflict');

    const account = await alice.getAccount();
    expect(account.displayName).toBe('Alice');
    expect(account.bubbles[0]).toMatchObject({ name: 'Brunch', description: 'Weekends', role: 'admin' });
  });

  it('invites by email, accepts by link token, and hides admin data from members', async () => {
    const issued = await alice.createInvite(bubbleId, ' BOB@example.test ');
    await bob.saveProfile('Bob');
    const pending = await bob.getAccount(issued.token);
    expect(pending.invitations[0]).toMatchObject({ bubbleName: 'Brunch', invitedBy: 'Alice', fromLink: true });
    expect((await bob.getAccount()).invitations[0]?.fromLink).toBe(false);

    expect(await code(cara.acceptInvite({ token: issued.token }))).toBe('profile_required');
    await cara.saveProfile('Cara');
    expect(await code(cara.acceptInvite({ token: issued.token }))).toBe('invitation_unavailable');

    expect(await bob.acceptInvite({ token: issued.token })).toEqual({ bubbleId });
    expect(await code(bob.acceptInvite({ token: issued.token }))).toBe('invitation_unavailable');
    const member = (await bob.getAccount()).bubbles[0]!;
    expect(member.role).toBe('member');
    expect(member.invitations).toEqual([]);
    expect(member.members.map((m) => m.displayName)).toEqual(['Alice', 'Bob']);
  });

  it('queues referrals for admin review', async () => {
    expect(await bob.refer(bubbleId, 'dan@example.test')).toEqual({ status: 'pending' });
    expect(await bob.refer(bubbleId, 'dan@example.test')).toEqual({ status: 'pending' });
    const [pending] = (await alice.getAccount()).bubbles[0]!.referrals;
    expect(pending).toMatchObject({ email: 'dan@example.test', referredBy: 'Bob' });
    expect(await code(bob.reviewReferral(pending!.id, 'approve'))).toBe('not_found');
    const issued = await alice.reviewReferral(pending!.id, 'approve');
    expect(issued).toMatchObject({ token: expect.any(String) });
    await bob.refer(bubbleId, 'erin@example.test');
    const [next] = (await alice.getAccount()).bubbles[0]!.referrals;
    expect(await alice.reviewReferral(next!.id, 'decline')).toEqual({ status: 'declined' });
  });

  it('enforces roles, profiles and leaving', async () => {
    expect(await code(bob.setMemberRole(bubbleId, uid(2), 'admin'))).toBe('forbidden');
    await alice.setMemberRole(bubbleId, uid(2), 'admin');
    expect(await code(alice.setMemberRole(bubbleId, uid(2), 'owner' as never))).toBe('invalid_input');
    await alice.setMemberRole(bubbleId, uid(2), 'member');
    expect(await code(alice.setMemberRole(bubbleId, uid(1), 'member'))).toBe('last_admin');
    expect(await code(alice.leaveBubble(bubbleId))).toBe('last_admin');

    expect(await alice.getProfile(uid(2))).toEqual({ userId: uid(2), displayName: 'Bob', sharedBubbles: ['Brunch'] });
    expect(await code(cara.getProfile(uid(2)))).toBe('not_found');

    await alice.leaveBubble(bubbleId, uid(2));
    expect((await alice.getAccount()).bubbles).toEqual([]);
    expect(await code(alice.removeMember(bubbleId, uid(2)))).toBe('forbidden');
    await bob.closeBubble(bubbleId);
    expect((await bob.getAccount()).bubbles).toEqual([]);
  });

  it('refuses unverified accounts', async () => {
    expect(await code(eve.getAccount())).toBe('email_not_verified');
  });
});

describe('feed against the real migration', () => {
  // A person can host at most three bubbles, so each suite releases the ones it made.
  afterAll(async () => { await cara.closeBubble(bubbleId); });
  let bubbleId: string;
  const asked = (n: number) => `10000000-0000-4000-8000-0000000000${String(n).padStart(2, '0')}`;

  it('posts, pages, replies, reacts, edits and deletes', async () => {
    bubbleId = (await cara.createBubble({ name: 'Feed', requestId: asked(1) })).bubbleId;
    const { token } = await cara.createInvite(bubbleId, 'bob@example.test');
    await bob.acceptInvite({ token });

    const first = await bob.createPost({ bubbleId, kind: 'update', body: ' First ', requestId: asked(2) });
    expect(first).toMatchObject({ body: 'First', authorName: 'Bob', version: 1, replyCount: 0, reactions: [] });
    expect((await bob.createPost({ bubbleId, kind: 'update', body: 'First', requestId: asked(2) })).id).toBe(first.id);
    for (let i = 3; i < 8; i++) await cara.createPost({ bubbleId, kind: 'major_update', body: `Post ${i}`, requestId: asked(i) });

    const page1 = await bob.listFeed(bubbleId, { limit: 4 });
    expect(page1.items).toHaveLength(4);
    const page2 = await bob.listFeed(bubbleId, { limit: 4, before: page1.nextCursor });
    expect(page2.items).toHaveLength(2);
    expect(page2.nextCursor).toBeNull();
    expect(new Set([...page1.items, ...page2.items].map((p) => p.id)).size).toBe(6);

    const reply = await cara.addReply({ postId: first.id, body: 'Hi Bob', requestId: asked(20) });
    const nested = await bob.addReply({ postId: first.id, parentId: reply.id, body: 'Hi!', requestId: asked(21) });
    expect(nested.parentId).toBe(reply.id);
    expect(await code(bob.addReply({ postId: first.id, parentId: nested.id, body: 'deep', requestId: asked(22) }))).toBe('not_found');

    expect(await bob.setReaction({ postId: first.id }, 'love', true)).toEqual([{ reaction: 'love', count: 1, mine: true }]);
    expect(await cara.setReaction({ replyId: reply.id }, 'laugh', true)).toEqual([{ reaction: 'laugh', count: 1, mine: true }]);
    expect(await bob.setReaction({ postId: first.id }, 'love', false)).toEqual([]);

    const thread = await cara.getPost(first.id);
    expect(thread.post.replyCount).toBe(2);
    expect(thread.replies.map((r) => r.id)).toEqual([reply.id, nested.id]);

    const edited = await bob.editPost(first.id, 'First!', 1);
    expect(edited).toMatchObject({ body: 'First!', version: 2 });
    expect(await code(bob.editPost(first.id, 'stale', 1))).toBe('version_conflict');
    expect(await code(cara.editPost(first.id, 'mine now', 2))).toBe('forbidden');

    await cara.deleteReply(nested.id);
    await cara.deletePost(first.id);
    expect(await code(bob.getPost(first.id))).toBe('not_found');
    expect(await code(eve.listFeed(bubbleId))).toBe('email_not_verified');
  });

  it('shares activities, keeps recommendation history and filters it', async () => {
    const ramen = await bob.createPost({
      bubbleId, kind: 'activity', body: '', requestId: asked(30), activity: { type: 'ate', title: ' Marufuku Ramen ' },
    });
    expect(ramen.activity).toEqual({ type: 'ate', title: 'Marufuku Ramen', verdict: null, rating: null, links: [], emoji: null });
    expect((await bob.listRecommendations(bubbleId)).items).toEqual([]);

    const book = await bob.createPost({
      bubbleId, kind: 'activity', body: 'Loved it', requestId: asked(31),
      activity: { type: 'read', title: 'Project Hail Mary', rating: 5 },
    });
    const linked = await bob.createPost({
      bubbleId, kind: 'activity', body: '', requestId: asked(32),
      activity: {
        type: 'read', title: 'I am reading Dune at Dolores Park',
        links: [
          { kind: 'book', text: 'Dune', url: 'https://openlibrary.org/works/OL893415W' },
          { kind: 'place', text: 'Dolores Park', lat: 37.76, lng: -122.43 },
        ],
      },
    });
    expect(linked.activity?.links).toHaveLength(2);
    const tagged = await bob.createPost({
      bubbleId, kind: 'activity', body: '', requestId: asked(34),
      activity: { type: 'did', title: '@Cara ran a 10k', emoji: '🏃', links: [{ kind: 'member', text: '@Cara', userId: uid(3) }] },
    });
    expect(tagged.activity).toMatchObject({ emoji: '🏃', links: [{ kind: 'member', text: '@Cara', userId: uid(3) }] });
    expect(tagged.authorId).toBe(uid(2));
    const mentions = (await cara.listNotifications()).items.filter((n) => n.kind === 'mention');
    expect(mentions).toHaveLength(1);
    expect(mentions[0]).toMatchObject({ postId: tagged.id, actor: { userId: uid(2) } });
    expect(await code(bob.createPost({
      bubbleId, kind: 'activity', body: '', requestId: asked(35),
      activity: { type: 'did', title: '@Eve ran', links: [{ kind: 'member', text: '@Eve', userId: uid(5) }] },
    }))).toBe('invalid_input');
    expect(await code(bob.createPost({
      bubbleId, kind: 'activity', body: '', requestId: asked(33),
      activity: { type: 'read', title: 'Dune', links: [{ kind: 'place', text: 'Elsewhere', lat: 1, lng: 1 }] },
    }))).toBe('invalid_input');
    const rated = await bob.setRating(ramen.id, 3, ramen.version);
    expect(rated).toMatchObject({ version: 2, activity: { verdict: 'mixed', rating: 3 } });
    expect(await code(bob.setRating(ramen.id, 1, 1))).toBe('version_conflict');
    expect(await code(cara.setRating(ramen.id, null, 2))).toBe('forbidden');

    const history = await cara.listRecommendations(bubbleId);
    expect(history.items.map((e) => [e.postId, e.verdict, e.authorName])).toEqual([
      [book.id, 'highly_recommend', 'Bob'],
      [ramen.id, 'mixed', 'Bob'],
    ]);
    expect((await cara.listRecommendations(bubbleId, { type: 'read' })).items).toHaveLength(1);
    expect((await bob.listRecommendations(bubbleId, { limit: 1 })).nextCursor).not.toBeNull();

    expect((await bob.setRating(ramen.id, null, 2)).activity?.rating).toBeNull();
    expect((await cara.listRecommendations(bubbleId)).items).toHaveLength(1);
    expect(await bob.editPost(ramen.id, '', 3)).toMatchObject({ body: '' });
    await bob.deletePost(book.id);
    expect((await cara.listRecommendations(bubbleId)).items).toEqual([]);
    expect(await code(eve.listRecommendations(bubbleId))).toBe('email_not_verified');
  });

  it('reserves uploads and attaches finished files to posts', async () => {
    const reserve = (n: number, contentType: MediaType = 'image/jpeg', durationMs: number | null = null) =>
      bob.beginUpload({ bubbleId, contentType, byteSize: 5000, durationMs, requestId: asked(40 + n) });
    // Stands in for the finish-upload function, which is the only thing allowed to mark a file ready.
    const finish = (mediaId: string, durationMs: number | null = null) =>
      db.query('select public.complete_upload($1, 4800, $2)', [mediaId, durationMs]);

    const photo = await reserve(1);
    expect(await reserve(1)).toEqual(photo);
    expect(photo.path).toBe(`${bubbleId}/${photo.mediaId}`);
    const draft = { bubbleId, kind: 'update' as const, body: '', requestId: asked(50), mediaIds: [photo.mediaId] };
    expect(await code(bob.createPost(draft))).toBe('invalid_input');

    await finish(photo.mediaId);
    const post = await bob.createPost(draft);
    expect(post.attachments).toEqual([
      { id: photo.mediaId, path: photo.path, contentType: 'image/jpeg', byteSize: 4800, durationMs: null, width: null, height: null },
    ]);
    expect(await bob.createPost(draft)).toEqual(post);
    expect((await cara.getPost(post.id)).post.attachments).toHaveLength(1);
    expect(await code(cara.createPost({ ...draft, requestId: asked(51), body: 'mine now' }))).toBe('invalid_input');

    const clip = await reserve(2, 'video/mp4', 5000);
    await finish(clip.mediaId, 5000);
    const activity = await bob.createPost({
      bubbleId, kind: 'activity', body: '', requestId: asked(52), activity: { type: 'watched', title: 'A film' }, mediaIds: [clip.mediaId],
    });
    expect(activity.attachments[0]).toMatchObject({ contentType: 'video/mp4', durationMs: 5000 });

    expect(await code(reserve(3, 'video/mp4', 31000))).toBe('invalid_input');
    expect(await code(eve.beginUpload({ bubbleId, contentType: 'image/png', byteSize: 5, requestId: asked(60) }))).toBe('email_not_verified');
    expect(await bob.editPost(post.id, '', post.version)).toMatchObject({ body: '', attachments: [{ id: photo.mediaId }] });
    await bob.deletePost(post.id);
    const stale = await db.query<{ stale: { id: string }[] }>('select public.stale_media(100) as stale');
    expect(stale.rows[0]!.stale.map((item) => item.id)).toEqual([photo.mediaId]);
  });

  it('rejects bad feed input without calling the server', async () => {
    const rpc = vi.fn();
    const api = createApi({ rpc });
    const five = Array.from({ length: 5 }, () => uid(1));
    expect(await code(api.createPost({ bubbleId, kind: 'update', body: 'x', requestId: newRequestId(), mediaIds: five }))).toBe('invalid_input');
    expect(await code(api.createPost({ bubbleId, kind: 'update', body: 'x', requestId: newRequestId(), mediaIds: ['nope'] }))).toBe('invalid_input');
    expect(await code(api.beginUpload({ bubbleId, contentType: 'image/svg+xml' as never, byteSize: 5, requestId: newRequestId() }))).toBe('invalid_input');
    expect(await code(api.beginUpload({ bubbleId, contentType: 'image/png', byteSize: 20 * 1024 * 1024 + 1, requestId: newRequestId() }))).toBe('invalid_input');
    expect(await code(api.createPost({ bubbleId, kind: 'activity', body: '', requestId: newRequestId() }))).toBe('invalid_input');
    expect(
      await code(api.createPost({ bubbleId, kind: 'activity', body: '', requestId: newRequestId(), activity: { type: 'flew' as never, title: 'x' } })),
    ).toBe('invalid_input');
    expect(
      await code(api.createPost({ bubbleId, kind: 'update', body: 'x', requestId: newRequestId(), activity: { type: 'ate', title: 'x' } })),
    ).toBe('invalid_input');
    expect(await code(api.setRating(bubbleId, 6, 1))).toBe('invalid_input');
    expect(await code(api.createPost({ bubbleId, kind: 'update', body: '  ', requestId: newRequestId() }))).toBe('invalid_input');
    expect(await code(api.createPost({ bubbleId, kind: 'poll' as never, body: 'x', requestId: newRequestId() }))).toBe('invalid_input');
    expect(await code(api.addReply({ postId: bubbleId, body: 'x'.repeat(1001), requestId: newRequestId() }))).toBe('invalid_input');
    expect(await code(api.setReaction({ postId: bubbleId }, 'angry' as never, true))).toBe('invalid_input');
    expect(await code(api.listFeed(bubbleId, { limit: 500 }))).toBe('invalid_input');
    expect(rpc).not.toHaveBeenCalled();
  });
});

describe('events against the real migration', () => {
  // A person can host at most three bubbles, so each suite releases the ones it made.
  afterAll(async () => { await cara.closeBubble(bubbleId); });
  let bubbleId: string;
  const asked = (n: number) => `20000000-0000-4000-8000-0000000000${String(n).padStart(2, '0')}`;
  const day = (offset: number) => new Date(Date.now() + offset * 86_400_000).toISOString().slice(0, 10);
  const soon = () => new Date(Date.now() + 3_600_000).toISOString();
  const base = { timeZone: 'UTC', time: '18:30', locationKind: 'in_person' as const, place: 'The park' };

  beforeAll(async () => {
    bubbleId = (await cara.createBubble({ name: 'Events', requestId: asked(1) })).bubbleId;
    await bob.acceptInvite({ token: (await cara.createInvite(bubbleId, 'bob@example.test')).token });
  });

  it('creates, RSVPs, lists and cancels a fixed gathering', async () => {
    const input = { ...base, bubbleId, title: ' Picnic ', dates: [day(5)], requestId: asked(2), durationMinutes: 120 };
    const picnic = await bob.createEvent(input);
    expect(picnic).toMatchObject({
      title: 'Picnic', status: 'confirmed', organizerName: 'Bob', localTime: '18:30', series: null, myResponse: null,
      counts: { yes: 0, maybe: 0, no: 0 }, attachments: [], polls: [], version: 1,
    });
    expect(picnic.startsAt).toBe(`${day(5)}T18:30:00+00:00`);
    expect((await bob.createEvent(input)).id).toBe(picnic.id);

    expect((await cara.setRsvp(picnic.id, 'yes')).myResponse).toBe('yes');
    const going = await bob.setRsvp(picnic.id, 'maybe');
    expect(going.counts).toEqual({ yes: 1, maybe: 1, no: 0 });
    expect(going.responses.map((r) => [r.name, r.response])).toEqual([['Bob', 'maybe'], ['Cara', 'yes']]);
    expect((await bob.setRsvp(picnic.id, null)).myResponse).toBeNull();

    const upcoming = await cara.listEvents(bubbleId, 'upcoming');
    expect(upcoming.items.map((e) => [e.title, e.myResponse, e.counts.yes])).toEqual([['Picnic', 'yes', 1]]);
    expect(upcoming.nextCursor).toBeNull();

    expect(await code(cara.cancelEvent(picnic.id, 1))).toBe('resolved');
    expect(await code(bob.editEvent({ ...input, eventId: picnic.id, date: day(5), version: 1 }))).toBe('version_conflict');
    expect((await cara.listEvents(bubbleId, 'upcoming')).items).toEqual([]);
    expect((await cara.listEvents(bubbleId, 'past')).items.map((e) => [e.title, e.status])).toEqual([['Picnic', 'cancelled']]);
    expect(await code(bob.setRsvp(picnic.id, 'yes'))).toBe('invalid_input');
    expect(await code(eve.getEvent(picnic.id))).toBe('email_not_verified');
  });

  it('polls for a date, votes, and lets only the organizer finalize', async () => {
    const proposed = await bob.createEvent({
      ...base, bubbleId, title: 'Game night', dates: [day(12), day(10), day(11)], requestId: asked(3), choices: ['Catan', 'Chess'],
      pollCloses: soon(),
    });
    expect(proposed).toMatchObject({ status: 'proposed', startsAt: null, localDate: null });
    expect(proposed.polls.map((p) => p.kind)).toEqual(['choice', 'date']);
    const [choice, dates] = [proposed.polls[0]!, proposed.polls[1]!];
    expect(dates.options.map((o) => o.startsAt?.slice(0, 10))).toEqual([day(10), day(11), day(12)]);
    expect((await cara.listEvents(bubbleId, 'proposed')).items.map((e) => e.title)).toEqual(['Game night']);

    await cara.vote(dates.options[0]!.id);
    const both = await cara.vote(dates.options[1]!.id);
    expect(both.polls[1]!.options.map((o) => [o.votes, o.mine])).toEqual([[1, true], [1, true], [0, false]]);
    await cara.vote(choice.options[0]!.id);
    const moved = await cara.vote(choice.options[1]!.id);
    expect(moved.polls[0]!.options.map((o) => o.votes)).toEqual([0, 1]);
    expect(moved.polls[0]!.options[1]!.voters).toEqual([{ userId: uid(3), name: 'Cara' }]);

    expect(await code(cara.finalizeEvent(proposed.id, dates.options[0]!.id, 1))).toBe('resolved');
  });

  it('finalizes a poll, closes voting and then takes RSVPs', async () => {
    const proposed = await bob.createEvent({ ...base, bubbleId, title: 'Hike', dates: [day(20), day(21)], requestId: asked(4), pollCloses: soon() });
    const [first, second] = proposed.polls[0]!.options;
    expect(await code(bob.setRsvp(proposed.id, 'yes'))).toBe('invalid_input');
    expect(await code(bob.finalizeEvent(proposed.id, second!.id, 9))).toBe('version_conflict');
    const confirmed = await bob.finalizeEvent(proposed.id, second!.id, 1);
    expect(confirmed).toMatchObject({ status: 'confirmed', localDate: day(21), version: 2 });
    expect(confirmed.polls[0]).toMatchObject({ closed: true });
    expect(confirmed.polls[0]!.options.map((o) => o.chosen)).toEqual([false, true]);
    expect(await code(cara.vote(first!.id))).toBe('invalid_input');
    expect((await cara.setRsvp(proposed.id, 'maybe')).myResponse).toBe('maybe');
  });

  it('makes a plan with a conversation, a place poll and a host-set reminder', async () => {
    const plan = await bob.createEvent({
      ...base, bubbleId, title: 'Dinner', place: null, dates: [day(14), day(15)], places: ['Luigi\'s', 'Thai House'],
      pollCloses: soon(), reminderMinutes: 60, description: 'Somewhere nice', requestId: asked(20),
    });
    expect(plan).toMatchObject({ status: 'proposed', place: null, placeOpen: true, reminderMinutes: 60 });
    expect(plan.polls.map((p) => [p.kind, p.closesAt !== null])).toEqual([['date', true], ['place', true]]);
    const thread = await cara.getPost(plan.postId!);
    expect(thread.post).toMatchObject({ kind: 'plan', body: 'Somewhere nice', plan: { id: plan.id, title: 'Dinner' } });
    expect((await cara.getEvent(plan.id)).reminderMinutes).toBe(60);

    const [luigi, thai] = plan.polls[1]!.options;
    await cara.vote(luigi!.id);
    const both = await cara.vote(thai!.id);
    expect(both.polls[1]!.options.map((o) => o.mine)).toEqual([true, true]);
    const decided = await bob.finalizeEvent(plan.id, thai!.id, 1);
    expect(decided).toMatchObject({ place: 'Thai House', placeOpen: false, status: 'proposed' });
    expect(decided.polls[1]).toMatchObject({ closed: true });
  });

  it('gives each date its own time and length, and each place a pin', async () => {
    const plan = await bob.createEvent({
      ...base, bubbleId, title: 'Hangout', place: null, dates: [day(16), day(15)], times: ['09:00', '19:30'], durations: [null, 90],
      places: ['Luigi\'s', 'Corner Cafe'], placeCoords: [{ lat: 37.77, lng: -122.42 }, null], pollCloses: soon(), requestId: asked(24),
    });
    const [early, late] = plan.polls[0]!.options;
    expect([early!.durationMinutes, late!.durationMinutes]).toEqual([90, null]);
    expect(plan.polls[1]!.options.map((o) => [o.latitude, o.longitude])).toEqual([[37.77, -122.42], [null, null]]);
    const dated = await bob.finalizeEvent(plan.id, early!.id, 1);
    expect(dated).toMatchObject({ status: 'confirmed', localTime: '19:30', durationMinutes: 90 });
    const placed = await bob.finalizeEvent(plan.id, plan.polls[1]!.options[0]!.id, 2);
    expect(placed).toMatchObject({ place: 'Luigi\'s', placeLat: 37.77, placeLng: -122.42 });
    expect(await code(bob.createEvent({ ...base, bubbleId, title: 'Bad', dates: [day(16)], times: ['09:00', '10:00'], requestId: asked(25) })))
      .toBe('invalid_input');
    expect(await code(bob.createEvent({ ...base, bubbleId, title: 'Bad', dates: [day(16)], placeCoord: { lat: 120, lng: 0 }, requestId: asked(26) })))
      .toBe('invalid_input');
  });

  it('refuses a poll without a deadline, and a reminder out of range', async () => {
    const poll = { ...base, bubbleId, dates: [day(30), day(31)], requestId: asked(21) };
    expect(await code(bob.createEvent({ ...poll, title: 'No deadline' }))).toBe('invalid_input');
    expect(await code(bob.createEvent({ ...poll, title: 'Too late', pollCloses: new Date(Date.now() + 40 * 86_400_000).toISOString() })))
      .toBe('invalid_input');
    expect(await code(bob.createEvent({ ...base, bubbleId, title: 'Reminder', dates: [day(30)], reminderMinutes: 2, requestId: asked(22) })))
      .toBe('invalid_input');
    expect(await code(bob.createEvent({ ...base, bubbleId, title: 'One place', place: null, dates: [day(30)], places: ['A'], requestId: asked(23) })))
      .toBe('invalid_input');
  });

  it('creates a weekly series whose gatherings have their own answers, and cancels the rest', async () => {
    const first = await bob.createEvent({
      ...base, bubbleId, title: 'Run club', dates: [day(30)], requestId: asked(5), repeat: 'weekly', count: 3, choices: ['Hills', 'Flat'],
    });
    expect(first.series).toMatchObject({ frequency: 'weekly', number: 1, count: 3 });
    const upcoming = (await bob.listEvents(bubbleId, 'upcoming')).items.filter((e) => e.series?.id === first.series!.id);
    expect(upcoming.map((e) => [e.series!.number, e.localDate])).toEqual([[1, day(30)], [2, day(37)], [3, day(44)]]);

    await bob.setRsvp(upcoming[0]!.id, 'yes');
    expect((await bob.getEvent(upcoming[1]!.id)).myResponse).toBeNull();
    const second = await bob.getEvent(upcoming[1]!.id);
    await bob.vote(second.polls[0]!.options[0]!.id);
    expect((await bob.getEvent(upcoming[2]!.id)).polls[0]!.options[0]!.votes).toBe(0);

    await bob.cancelEvent(second.id, second.version, true);
    const left = (await bob.listEvents(bubbleId, 'upcoming')).items.filter((e) => e.series?.id === first.series!.id);
    expect(left.map((e) => e.series!.number)).toEqual([1]);
    expect(await code(bob.cancelEvent(first.id, 1, true))).toBe('resolved');
  });

  it('pages lists with the cursor', async () => {
    const page1 = await bob.listEvents(bubbleId, 'past', { limit: 1 });
    expect(page1.items).toHaveLength(1);
    expect(page1.nextCursor).not.toBeNull();
    const page2 = await bob.listEvents(bubbleId, 'past', { limit: 50, after: page1.nextCursor });
    expect(page2.items.map((e) => e.id)).not.toContain(page1.items[0]!.id);
    expect(await code(bob.listEvents(bubbleId, 'past', { after: { at: new Date().toISOString(), id: uid(1) }, limit: 0 }))).toBe('invalid_input');
  });

  it('adds and removes pictures', async () => {
    const event = await bob.createEvent({ ...base, bubbleId, title: 'Photos', dates: [day(8)], requestId: asked(6) });
    const reserved = await bob.beginUpload({ bubbleId, contentType: 'image/png', byteSize: 4000, requestId: asked(7) });
    await db.query('select public.complete_upload($1, 3900, null)', [reserved.mediaId]);
    const added = await bob.addEventMedia({ eventId: event.id, mediaIds: [reserved.mediaId], requestId: asked(8) });
    expect(added.attachments).toEqual([
      { id: reserved.mediaId, path: reserved.path, contentType: 'image/png', byteSize: 3900, durationMs: null, width: null, height: null, ownerId: uid(2) },
    ]);
    expect(await bob.addEventMedia({ eventId: event.id, mediaIds: [reserved.mediaId], requestId: asked(8) })).toEqual(added);
    expect((await cara.getEvent(event.id)).attachments).toHaveLength(1);
    expect((await cara.removeEventMedia(reserved.mediaId)).attachments).toEqual([]);
  });

  it('rejects bad event input without calling the server', async () => {
    const rpc = vi.fn();
    const api = createApi({ rpc });
    const ok = { ...base, bubbleId, title: 'x', dates: [day(3)], requestId: newRequestId() };
    expect(await code(api.createEvent({ ...ok, title: ' ' }))).toBe('invalid_input');
    expect(await code(api.createEvent({ ...ok, time: '7pm' }))).toBe('invalid_input');
    expect(await code(api.createEvent({ ...ok, dates: [] }))).toBe('invalid_input');
    expect(await code(api.createEvent({ ...ok, dates: [day(3), day(3)] }))).toBe('invalid_input');
    expect(await code(api.createEvent({ ...ok, dates: Array.from({ length: 11 }, (_, i) => day(i + 3)) }))).toBe('invalid_input');
    expect(await code(api.createEvent({ ...ok, place: null }))).toBe('invalid_input');
    expect(await code(api.createEvent({ ...ok, locationKind: 'online', link: 'http://meet.example' }))).toBe('invalid_input');
    expect(await code(api.createEvent({ ...ok, repeat: 'weekly' }))).toBe('invalid_input');
    expect(await code(api.createEvent({ ...ok, repeat: 'weekly', count: 1 }))).toBe('invalid_input');
    expect(await code(api.createEvent({ ...ok, repeat: 'weekly', count: 3, dates: [day(3), day(4)] }))).toBe('invalid_input');
    expect(await code(api.createEvent({ ...ok, count: 3 }))).toBe('invalid_input');
    expect(await code(api.createEvent({ ...ok, choices: ['Only'] }))).toBe('invalid_input');
    expect(await code(api.createEvent({ ...ok, choices: ['Tacos', 'tacos'] }))).toBe('invalid_input');
    expect(await code(api.createEvent({ ...ok, durationMinutes: 5 }))).toBe('invalid_input');
    expect(await code(api.setRsvp(bubbleId, 'perhaps' as never))).toBe('invalid_input');
    expect(await code(api.listEvents(bubbleId, 'someday' as never))).toBe('invalid_input');
    expect(await code(api.addEventMedia({ eventId: bubbleId, mediaIds: [], requestId: newRequestId() }))).toBe('invalid_input');
    expect(await code(api.addEventMedia({ eventId: bubbleId, mediaIds: Array.from({ length: 21 }, () => uid(1)), requestId: newRequestId() }))).toBe('invalid_input');
    expect(rpc).not.toHaveBeenCalled();
  });
});

describe('home against the real migration', () => {
  // A person can host at most three bubbles, so each suite releases the ones it made.
  afterAll(async () => { await cara.closeBubble(brunch); await cara.closeBubble(hiking); });
  const asked = (n: number) => `40000000-0000-4000-8000-0000000000${String(n).padStart(2, '0')}`;
  const day = (offset: number) => new Date(Date.now() + offset * 86_400_000).toISOString().slice(0, 10);
  const base = { timeZone: 'UTC', time: '18:30', locationKind: 'in_person' as const, place: 'The park' };
  let brunch: string;
  let hiking: string;

  beforeAll(async () => {
    brunch = (await cara.createBubble({ name: 'Home brunch', requestId: asked(1) })).bubbleId;
    hiking = (await cara.createBubble({ name: 'Home hiking', requestId: asked(2) })).bubbleId;
    await bob.acceptInvite({ token: (await cara.createInvite(brunch, 'bob@example.test')).token });
  });

  it('asks for what only you can do, but never for an RSVP', async () => {
    expect((await cara.getHome(10)).actions.filter((a) => a.bubbleId === hiking).map((a) => a.kind)).toEqual(['invite']);
    const event = await cara.createEvent({ ...base, bubbleId: brunch, title: 'Picnic', dates: [day(5)], requestId: asked(3) });
    const here = async () => (await bob.getHome(10)).actions.filter((a) => a.bubbleId === brunch);
    expect(await here()).toEqual([]);
    expect((await bob.getHome(10)).events.filter((e) => e.bubbleId === brunch).map((e) => e.id)).toEqual([event.id]);
  });

  it('lists upcoming plans across bubbles, with a total and a cursor', async () => {
    const ids = [
      (await cara.createEvent({ ...base, bubbleId: brunch, title: 'Later', dates: [day(9)], requestId: asked(7) })).id,
      (await cara.createEvent({ ...base, bubbleId: hiking, title: 'Sooner', dates: [day(8)], requestId: asked(8) })).id,
    ];
    const mine = (page: { items: { id: string }[] }) => page.items.filter((e) => ids.includes(e.id)).map((e) => e.id);
    const all = await cara.listUpcomingPlans({ limit: 50 });
    expect(mine(all)).toEqual([ids[1], ids[0]]);
    expect(all.total).toBe(all.items.length);
    const first = await cara.listUpcomingPlans({ limit: 1 });
    expect(first.total).toBe(all.total);
    expect(first.items).toHaveLength(1);
    expect(first.nextCursor).not.toBeNull();
    expect((await cara.listUpcomingPlans({ limit: 50, after: first.nextCursor })).items.map((e) => e.id)).not.toContain(first.items[0]?.id);
    expect(mine(await bob.listUpcomingPlans({ limit: 50 }))).toEqual([ids[0]]);
    expect(await code(cara.listUpcomingPlans({ limit: 0 }))).toBe('invalid_input');
  });

  it('lists recent threads by their latest activity', async () => {
    const older = await cara.createPost({ bubbleId: brunch, kind: 'update', body: 'Older', requestId: asked(4) });
    await cara.createPost({ bubbleId: brunch, kind: 'update', body: 'Newer', requestId: asked(5) });
    // PGlite's clock ticks in milliseconds; a reply in the same tick would not count as newer.
    await new Promise((resolve) => setTimeout(resolve, 5));
    await bob.addReply({ postId: older.id, body: 'Bumped', requestId: asked(6) });
    const recent = (await bob.getHome(10)).recent.flatMap((t) =>
      t.source === 'bubble' && t.bubbleId === brunch && t.post.kind !== 'plan' ? [t] : [],
    );
    expect(recent.map((t) => [t.post.body, t.source, t.bubbleName])).toEqual([
      ['Older', 'bubble', 'Home brunch'],
      ['Newer', 'bubble', 'Home brunch'],
    ]);
    expect((await bob.getHome(1)).recent).toHaveLength(1);
  });

  it('pins, reorders and unpins, and refuses a stale order', async () => {
    expect(await cara.setPin(brunch, true)).toEqual([{ id: brunch, name: 'Home brunch' }]);
    expect((await cara.setPin(hiking, true)).map((p) => p.name)).toEqual(['Home brunch', 'Home hiking']);
    expect((await cara.reorderPins([hiking, brunch])).map((p) => p.name)).toEqual(['Home hiking', 'Home brunch']);
    expect((await cara.getHome()).pins.map((p) => p.name)).toEqual(['Home hiking', 'Home brunch']);
    expect(await code(cara.reorderPins([hiking]))).toBe('version_conflict');
    expect(await code(bob.setPin(hiking, true))).toBe('not_found');
    expect((await cara.setPin(hiking, false)).map((p) => p.name)).toEqual(['Home brunch']);
    expect((await bob.getHome()).pins).toEqual([]);
  });

  it('rejects bad input without calling the server', async () => {
    const rpc = vi.fn();
    const api = createApi({ rpc });
    expect(await code(api.getHome(0))).toBe('invalid_input');
    expect(await code(api.getHome(11))).toBe('invalid_input');
    expect(await code(api.setPin('nope', true))).toBe('invalid_input');
    expect(await code(api.reorderPins(Array.from({ length: 7 }, () => uid(1))))).toBe('invalid_input');
    expect(rpc).not.toHaveBeenCalled();
  });
});

describe('direct messages against the real migration', () => {
  // A person can host at most three bubbles, so each suite releases the ones it made.
  afterAll(async () => { await cara.closeBubble(club); });
  const asked = (n: number) => `50000000-0000-4000-8000-0000000000${String(n).padStart(2, '0')}`;
  let club: string;

  beforeAll(async () => {
    club = (await cara.createBubble({ name: 'DM club', requestId: asked(20) })).bubbleId;
    await bob.acceptInvite({ token: (await cara.createInvite(club, 'bob@example.test')).token });
  });

  it('starts empty, sends once per request id and pages newest first', async () => {
    expect(await cara.getDm(uid(2))).toMatchObject({ thread: { id: null, canSend: true, unread: 0 }, messages: [], nextBefore: null });
    const first = await cara.sendDm({ recipientId: uid(2), body: ' Hello Bob ', requestId: asked(1) });
    expect(first.message).toMatchObject({ seq: 1, body: 'Hello Bob', senderName: 'Cara', source: null, attachments: [] });
    expect((await cara.sendDm({ recipientId: uid(2), body: 'Hello Bob', requestId: asked(1) })).message.id).toBe(first.message.id);
    expect(await code(cara.sendDm({ recipientId: uid(2), body: 'Different', requestId: asked(1) }))).toBe('request_conflict');
    await cara.sendDm({ recipientId: uid(2), body: 'Second', requestId: asked(2) });
    await cara.sendDm({ recipientId: uid(2), body: 'Third', requestId: asked(3) });
    const page = await bob.getDm(uid(3), { limit: 2 });
    expect(page.messages.map((m) => m.body)).toEqual(['Third', 'Second']);
    expect(page.nextBefore).toBe(2);
    expect((await bob.getDm(uid(3), { before: page.nextBefore, limit: 2 })).messages.map((m) => m.body)).toEqual(['Hello Bob']);
  });

  it('counts unread, shows it in the inbox and on Home, and clears it with markRead', async () => {
    const inbox = await bob.listDms();
    expect(inbox.unreadTotal).toBe(3);
    expect(inbox.items[0]).toMatchObject({ unread: 3, other: { displayName: 'Cara' }, lastMessage: { body: 'Third', attachmentCount: 0 } });
    const home = await bob.getHome(10);
    expect(home.unreadMessages).toBe(3);
    expect(home.recent.find((t) => t.source === 'dm')).toMatchObject({ thread: { other: { userId: uid(3) }, unread: 3 } });
    const read = await bob.markRead(inbox.items[0]!.id!, 99);
    expect(read).toMatchObject({ unreadTotal: 0, thread: { readSeq: 3, unread: 0 } });
    expect((await bob.markRead(inbox.items[0]!.id!, 1)).thread.readSeq).toBe(3);
    expect((await bob.getHome(10)).unreadMessages).toBe(0);
  });

  it('carries a private reply and hides it once the source is gone', async () => {
    const post = await cara.createPost({ bubbleId: club, kind: 'update', body: 'Anyone for tacos?', requestId: asked(4) });
    const sent = await bob.sendDm({ recipientId: uid(3), body: 'Count me in', source: { postId: post.id }, requestId: asked(5) });
    expect(sent.message.source).toMatchObject({ kind: 'post', available: true, postId: post.id, authorName: 'Cara', excerpt: 'Anyone for tacos?' });
    const reply = await bob.addReply({ postId: post.id, body: 'I can bring salsa', requestId: asked(10) });
    const about = await cara.sendDm({ recipientId: uid(2), body: 'Thanks!', source: { replyId: reply.id }, requestId: asked(11) });
    expect(about.message.source).toMatchObject({ kind: 'reply', available: true, authorName: 'Bob', excerpt: 'I can bring salsa', bubbleName: 'DM club' });
  });

  it('lists the people you share a bubble with', async () => {
    expect((await cara.listContacts()).map((c) => [c.displayName, c.blockedByMe])).toContainEqual(['Bob', false]);
    expect((await cara.listContacts()).some((c) => c.userId === uid(3))).toBe(false);
  });

  it('blocks without telling the other person who did it', async () => {
    expect(await cara.setBlock(uid(2), true)).toEqual({ userId: uid(2), blockedByMe: true });
    expect(await cara.getDm(uid(2))).toMatchObject({ thread: { canSend: false, blockedByMe: true } });
    expect(await bob.getDm(uid(3))).toMatchObject({ thread: { canSend: false, blockedByMe: false } });
    expect(await code(bob.sendDm({ recipientId: uid(3), body: 'Hi?', requestId: asked(6) }))).toBe('cannot_message');
    expect(await code(cara.sendDm({ recipientId: uid(2), body: 'Hi?', requestId: asked(7) }))).toBe('cannot_message');
    expect((await bob.getDm(uid(3))).messages.length).toBeGreaterThan(0);
    await cara.setBlock(uid(2), false);
    expect((await bob.getDm(uid(3))).thread.canSend).toBe(true);
  });

  it('refuses strangers, yourself and bad input', async () => {
    expect(await code(alice.sendDm({ recipientId: uid(3), body: 'Hi', requestId: asked(8) }))).toBe('cannot_message');
    expect(await code(cara.sendDm({ recipientId: uid(3), body: 'Hi', requestId: asked(9) }))).toBe('invalid_input');
    expect(await code(alice.getDm(uid(3)))).toBe('not_found');
    expect(await code(eve.listDms())).toBe('email_not_verified');
    const rpc = vi.fn();
    const api = createApi({ rpc });
    expect(await code(api.sendDm({ recipientId: uid(2), body: '   ', requestId: newRequestId() }))).toBe('invalid_input');
    expect(await code(api.sendDm({ recipientId: uid(2), body: 'x'.repeat(2001), requestId: newRequestId() }))).toBe('invalid_input');
    expect(await code(api.sendDm({ recipientId: uid(2), body: 'x', mediaIds: Array.from({ length: 5 }, () => uid(1)), requestId: newRequestId() }))).toBe('invalid_input');
    expect(await code(api.getDm('nope'))).toBe('invalid_input');
    expect(await code(api.listDms({ limit: 51 }))).toBe('invalid_input');
    expect(rpc).not.toHaveBeenCalled();
  });
});

describe('media client', () => {
  const failing = (message: string, status: number) => ({
    message: 'Edge Function returned a non-2xx status code',
    context: { status, json: async () => ({ message }) },
  });
  function media(overrides: { upload?: unknown; invoke?: unknown; signed?: unknown } = {}) {
    const upload = vi.fn().mockResolvedValue(overrides.upload ?? { error: null });
    const createSignedUrls = vi.fn().mockResolvedValue(overrides.signed ?? { data: [], error: null });
    const invoke = vi.fn().mockResolvedValue(overrides.invoke ?? { data: { mediaId: uid(1), state: 'ready' }, error: null });
    const client = { storage: { from: () => ({ upload, createSignedUrls }) }, functions: { invoke } } as unknown as MediaClient;
    return { api: createMediaApi(client), upload, createSignedUrls, invoke };
  }

  it('uploads without overwriting, and treats an already-arrived copy as success', async () => {
    const ok = media();
    await ok.api.uploadFile('a/b', new ArrayBuffer(1), 'image/jpeg');
    expect(ok.upload).toHaveBeenCalledWith('a/b', expect.any(ArrayBuffer), { contentType: 'image/jpeg', upsert: false });
    await media({ upload: { error: { message: 'The resource already exists' } } }).api.uploadFile('a/b', 1, 'image/png');
    expect(await code(media({ upload: { error: { message: 'new row violates row-level security policy' } } }).api.uploadFile('a/b', 1, 'image/png'))).toBe('forbidden');
    expect(await code(media({ upload: { error: new TypeError('Network request failed') } }).api.uploadFile('a/b', 1, 'image/png'))).toBe('network');
  });

  it('turns finish-upload failures into messages a person can act on', async () => {
    expect(await code(media().api.finishUpload(uid(1)))).toBe('resolved');
    const rejected = media({ invoke: { data: null, error: failing('That video is longer than 30 seconds. Choose a shorter one.', 422) } });
    await expect(rejected.api.finishUpload(uid(1))).rejects.toMatchObject({ code: 'invalid_input', message: expect.stringContaining('30 seconds') });
    expect(await code(media({ invoke: { data: null, error: failing('The upload did not arrive. Try again.', 409) } }).api.finishUpload(uid(1)))).toBe('network');
    expect(await code(media({ invoke: { data: null, error: failing('Your session has ended.', 401) } }).api.finishUpload(uid(1)))).toBe('unauthenticated');
    expect(await code(media({ invoke: { data: { state: 'pending' }, error: null } }).api.finishUpload(uid(1)))).toBe('invalid_response');
  });

  it('signs only readable paths, for 60 seconds', async () => {
    const signed = media({
      signed: { data: [{ path: 'a/1', signedUrl: 'https://x/1' }, { path: null, signedUrl: '' }, { path: 'a/2', signedUrl: '' }], error: null },
    });
    expect(await signed.api.signedUrls(['a/1', 'a/2', 'a/3'])).toEqual({ 'a/1': 'https://x/1' });
    expect(signed.createSignedUrls).toHaveBeenCalledWith(['a/1', 'a/2', 'a/3'], 60);
    expect(await signed.api.signedUrls([])).toEqual({});
    expect(signed.createSignedUrls).toHaveBeenCalledTimes(1);
  });
});

describe('input validation', () => {
  it('rejects bad input without calling the server', async () => {
    const rpc = vi.fn();
    const api = createApi({ rpc });
    expect(await code(api.saveProfile('   '))).toBe('invalid_input');
    expect(await code(api.createInvite(uid(1), 'nobody'))).toBe('invalid_input');
    expect(await code(api.createBubble({ name: 'x', description: 'y'.repeat(281), requestId: newRequestId() }))).toBe('invalid_input');
    expect(await code(api.createBubble({ name: 'x', requestId: 'nope' }))).toBe('invalid_input');
    expect(await code(api.acceptInvite({} as never))).toBe('invalid_input');
    expect(rpc).not.toHaveBeenCalled();
  });

  it('flags responses that do not match the contract', async () => {
    const api = createApi({ rpc: async () => ({ data: { bubbles: 'nope' }, error: null }) });
    expect(await code(api.getAccount())).toBe('invalid_response');
  });
});

describe('notifications against the real migration', () => {
  // A person can host at most three bubbles, so each suite releases the ones it made.
  afterAll(async () => { await cara.closeBubble(club); });
  const asked = (n: number) => `60000000-0000-4000-8000-0000000000${String(n).padStart(2, '0')}`;
  let club: string;

  beforeAll(async () => {
    club = (await cara.createBubble({ name: 'Notify club', requestId: asked(1) })).bubbleId;
    await bob.acceptInvite({ token: (await cara.createInvite(club, 'bob@example.test')).token });
    await bob.markNotificationsRead();
  });

  it('lists replies without their text and counts them until read', async () => {
    const post = await bob.createPost({ bubbleId: club, kind: 'update', body: 'Private plans', requestId: asked(2) });
    await cara.addReply({ postId: post.id, body: 'Secret reply', requestId: asked(3) });
    const list = await bob.listNotifications();
    expect(list.unread).toBe(1);
    expect(list.items.filter((n) => n.postId === post.id)).toHaveLength(1);
    expect(list.items[0]).toMatchObject({
      kind: 'reply',
      readAt: null,
      postId: post.id,
      actor: { userId: uid(3), displayName: 'Cara' },
      bubble: { id: club, name: 'Notify club' },
    });
    expect(JSON.stringify(list)).not.toMatch(/Private plans|Secret reply/);
    expect(await bob.notificationCount()).toBe(1);
    expect(await bob.markNotificationsRead([list.items[0]!.id])).toBe(0);
    expect((await bob.listNotifications()).items[0]!.readAt).not.toBeNull();
    expect(await bob.markNotificationsRead()).toBe(0);
  });

  it('collapses a conversation into one notification and clears it when read', async () => {
    await cara.sendDm({ recipientId: uid(2), body: 'one', requestId: asked(4) });
    await cara.sendDm({ recipientId: uid(2), body: 'two', requestId: asked(5) });
    const list = await bob.listNotifications();
    expect(list.items.filter((n) => n.kind === 'message')).toHaveLength(0);
    expect(list.unread).toBe(0);
    const convo = await bob.getDm(uid(3));
    await bob.markRead(convo.thread.id!, convo.messages[0]!.seq);
    expect(await bob.notificationCount()).toBe(0);
  });

  it('tells people about reactions, newcomers and new gatherings', async () => {
    const post = await bob.createPost({ bubbleId: club, kind: 'update', body: 'Bobs news', requestId: asked(10) });
    await cara.setReaction({ postId: post.id }, 'love', true);
    await cara.setReaction({ postId: post.id }, 'like', true);
    const reacted = (await bob.listNotifications()).items.filter((n) => n.kind === 'reaction');
    expect(reacted).toHaveLength(1);
    expect(reacted[0]).toMatchObject({ postId: post.id, actor: { userId: uid(3) }, bubble: { id: club } });
    await cara.setReaction({ postId: post.id }, 'love', false);
    await cara.setReaction({ postId: post.id }, 'like', false);
    expect((await bob.listNotifications()).items.filter((n) => n.kind === 'reaction')).toHaveLength(0);
    await bob.setReaction({ postId: post.id }, 'like', true);
    expect((await bob.listNotifications()).items.filter((n) => n.kind === 'reaction')).toHaveLength(0);

    const date = new Date(Date.now() + 5 * 86_400_000).toISOString().slice(0, 10);
    const picnic = await bob.createEvent({
      bubbleId: club, title: 'Picnic', dates: [date], requestId: asked(11), timeZone: 'UTC', time: '18:30',
      locationKind: 'in_person', place: 'The park',
    });
    const planned = (await cara.listNotifications()).items.filter((n) => n.kind === 'event_created');
    expect(planned).toHaveLength(1);
    expect(planned[0]).toMatchObject({ event: { id: picnic.id, title: 'Picnic' }, actor: { userId: uid(2) } });
    expect((await bob.listNotifications()).items.filter((n) => n.kind === 'event_created')).toHaveLength(0);

    const edited = await bob.editPlan({
      eventId: picnic.id, version: picnic.version, title: 'Picnic', locationKind: 'in_person',
      dates: [{ date, time: '18:30' }, { date: new Date(Date.now() + 6 * 86_400_000).toISOString().slice(0, 10), time: '10:00' }],
      dateSelected: 0, places: [{ label: 'The park' }], resendDates: true,
      pollCloses: new Date(Date.now() + 86_400_000).toISOString(),
    });
    expect(edited.polls[0]).toMatchObject({ kind: 'date', closed: false });
    expect(edited.polls[0]!.options.map((o) => [o.chosen, o.durationMinutes])).toEqual([[true, null], [false, null]]);
    const updated = (await cara.listNotifications()).items.filter((n) => n.kind === 'event_updated');
    expect(updated).toHaveLength(1);
    expect(updated[0]).toMatchObject({ detail: 'poll', event: { id: picnic.id }, actor: { userId: uid(2) } });
    expect((await bob.listNotifications()).items.filter((n) => n.kind === 'event_updated')).toHaveLength(0);

    const joined = (await cara.listNotifications()).items.filter((n) => n.kind === 'member_joined');
    expect(joined).toHaveLength(1);
    expect(joined[0]).toMatchObject({ actor: { userId: uid(2) }, bubble: { id: club } });
  });

  it('pages with a cursor', async () => {
    const post = await bob.createPost({ bubbleId: club, kind: 'update', body: 'Paging', requestId: asked(12) });
    await cara.addReply({ postId: post.id, body: 'Another', requestId: asked(13) });
    const page = await bob.listNotifications({ limit: 1 });
    expect(page.items).toHaveLength(1);
    expect(page.nextCursor).not.toBeNull();
    const rest = await bob.listNotifications({ before: page.nextCursor });
    expect(rest.items.length).toBeGreaterThan(0);
    expect(rest.items.map((n) => n.id)).not.toContain(page.items[0]!.id);
  });

  it('registers and unregisters a device', async () => {
    await bob.registerDevice('ExponentPushToken[contract-test]');
    await bob.registerDevice('ExponentPushToken[contract-test]');
    await bob.unregisterDevice('ExponentPushToken[contract-test]');
    expect(await code(bob.registerDevice('short'))).toBe('invalid_input');
  });

  it('broadcasts signals that match the live schema and carry no content', async () => {
    const rows = await db.query<{ topic: string; payload: unknown }>(
      'select topic, payload from realtime.messages where topic = $1',
      [schemas.userChannel(uid(2))],
    );
    expect(rows.rows.length).toBeGreaterThan(0);
    for (const row of rows.rows) {
      expect(schemas.liveSignal.parse(row.payload)).toBeDefined();
      expect(JSON.stringify(row.payload)).not.toMatch(/Private plans|Secret reply|one|two/);
    }
  });
});

describe('safety against the real migration', () => {
  const asked = (n: number) => `70000000-0000-4000-8000-0000000000${String(n).padStart(2, '0')}`;
  let club: string;
  let postId: string;
  let replyId: string;

  beforeAll(async () => {
    club = (await cara.createBubble({ name: 'Safety club', requestId: asked(1) })).bubbleId;
    await bob.acceptInvite({ token: (await cara.createInvite(club, 'bob@example.test')).token });
    postId = (await cara.createPost({ bubbleId: club, kind: 'update', body: 'A post', requestId: asked(2) })).id;
    replyId = (await bob.addReply({ postId, body: 'Not nice', requestId: asked(3) })).id;
  });

  it('mutes and unmutes a bubble you belong to', async () => {
    expect(await bob.listMutes()).toEqual([]);
    expect(await bob.setMute(club, true)).toEqual([club]);
    expect(await bob.listMutes()).toEqual([club]);
    expect(await bob.setMute(club, false)).toEqual([]);
    expect(await code(alice.setMute(club, true))).toBe('not_found');
    expect(await bob.getMute(club)).toEqual({ muted: false, until: null });
    const timed = await bob.muteBubble(club, 8);
    expect(timed.muted).toBe(true);
    expect(timed.until).not.toBeNull();
    expect(await bob.listMutes()).toEqual([club]);
    expect(await bob.muteBubble(club, null)).toEqual({ muted: true, until: null });
    expect(await code(bob.muteBubble(club, 0))).toBe('invalid_input');
    await bob.setMute(club, false);
    expect(await code(alice.muteBubble(club, 1))).toBe('not_found');
  });

  it('reports to admins without naming the reporter, and lets them remove or keep the content', async () => {
    const receipt = await cara.report({ replyId }, 'harassment', 'rude');
    expect(receipt.status).toBe('received');
    expect((await cara.report({ replyId }, 'harassment')).id).toBe(receipt.id);
    const open = await cara.listReports(club);
    expect(open).toHaveLength(1);
    expect(open[0]).toMatchObject({ kind: 'reply', reason: 'harassment', excerpt: 'Not nice', postId, author: { displayName: 'Bob' } });
    expect(JSON.stringify(open)).not.toMatch(/reporter/i);
    expect(await code(bob.listReports(club))).toBe('forbidden');
    await cara.resolveReport(receipt.id, 'remove');
    expect(await cara.listReports(club)).toEqual([]);
    expect((await bob.getPost(postId)).replies).toHaveLength(0);
  });

  it('keeps a private-message report away from bubble admins and rejects bad targets', async () => {
    const sent = await bob.sendDm({ recipientId: uid(3), body: 'Hello there', requestId: asked(4) });
    expect((await cara.report({ messageId: sent.message.id }, 'spam')).status).toBe('received');
    expect(await cara.listReports(club)).toEqual([]);
    expect(await code(bob.report({ messageId: sent.message.id }, 'spam'))).not.toBe('resolved');
    expect(await code(cara.report({ postId }, 'spam'))).not.toBe('resolved');
    // @ts-expect-error a report needs a known reason
    expect(await code(cara.report({ postId }, 'boring'))).toBe('invalid_input');
  });

  it('reports words left around a bubble, and a thank-you by its author', async () => {
    const item = await bob.addListItem({ bubbleId: club, category: 'food', title: 'Rude pie', requestId: asked(5) });
    expect(await code(bob.report({ words: 'list', id: item.id }, 'spam'))).not.toBe('resolved');
    const receipt = await cara.report({ words: 'list', id: item.id }, 'inappropriate');
    expect(await cara.listReports(club)).toMatchObject([{ id: receipt.id, kind: 'list', excerpt: 'Rude pie', postId: null, author: { displayName: 'Bob' } }]);
    await cara.resolveReport(receipt.id, 'remove');
    expect(await cara.listReports(club)).toEqual([]);
    expect(await code(cara.report({ words: 'list', id: item.id }, 'spam'))).toBe('not_found');
    expect(await code(cara.report({ words: 'thanks', id: item.id, authorId: uid(2) }, 'spam'))).toBe('not_found');
    // @ts-expect-error a thank-you is found by its author too
    expect(await code(cara.report({ words: 'thanks', id: item.id }, 'spam'))).toBe('invalid_input');
  });

  it('requests, shows and cancels account deletion', async () => {
    expect(await alice.getAccountDeletion()).toBeNull();
    const requested = await alice.requestAccountDeletion();
    expect(new Date(requested.deleteAfter).getTime() - new Date(requested.requestedAt).getTime()).toBe(7 * 86_400_000);
    expect(await alice.getAccountDeletion()).toEqual(requested);
    expect((await alice.requestAccountDeletion()).requestedAt).toBe(requested.requestedAt);
    await alice.cancelAccountDeletion();
    expect(await alice.getAccountDeletion()).toBeNull();
  });
});

describe('invite links against the real migration', () => {
  let club: string;
  const asked = (n: number) => `80000000-0000-4000-8000-0000000000${String(n).padStart(2, '0')}`;
  beforeAll(async () => {
    club = (await alice.createBubble({ name: 'Link club', requestId: asked(40) })).bubbleId;
  });
  afterAll(async () => {
    await alice.closeBubble(club);
  });

  it('lets a pasted link join directly and burns it', async () => {
    const link = await alice.createInviteLink(club);
    expect(link.token).toMatch(/^[0-9a-f]{64}$/);
    expect((await alice.getAccount()).bubbles.find((b) => b.id === club)?.invitations[0]).toMatchObject({ kind: 'link', email: null });

    expect(await bob.joinWithLink(link.token)).toEqual({ bubbleId: club });
    expect(await code(cara.joinWithLink(link.token))).toBe('invitation_unavailable');
    expect(await code(alice.joinWithLink((await alice.createInviteLink(club)).token))).toBe('already_member');
  });

  it('claims a link on open, then declines it with a reason the host can read', async () => {
    const link = await alice.createInviteLink(club);
    const { invitationId } = await cara.claimInviteLink(link.token);
    expect((await cara.getAccount(link.token)).invitations).toEqual([
      expect.objectContaining({ id: invitationId, bubbleName: 'Link club', invitedBy: 'Alice', fromLink: true }),
    ]);
    expect(await code(bob.claimInviteLink(link.token))).toBe('invitation_unavailable');

    expect(await code(cara.declineInvite(invitationId, 'x'.repeat(145)))).toBe('invalid_input');
    await cara.declineInvite(invitationId, '  Too busy  ');
    expect((await cara.getAccount()).invitations).toEqual([]);
    const replies = (await alice.getAccount()).bubbles.find((b) => b.id === club)!.inviteReplies;
    expect(replies).toEqual([expect.objectContaining({ name: 'Cara', reason: 'Too busy' })]);
    expect(await code(cara.acceptInvite({ token: link.token }))).toBe('invitation_unavailable');
  });

  it('caps how many bubbles one person hosts', async () => {
    const mine = (await alice.getAccount()).hosting;
    const made: string[] = [];
    for (let n = mine; n < 3; n += 1) made.push((await alice.createBubble({ name: `Cap ${n}`, requestId: asked(50 + n) })).bubbleId);
    expect(await code(alice.createBubble({ name: 'Too many', requestId: asked(60) }))).toBe('host_limit');
    for (const id of made) await alice.closeBubble(id);
  });
});

describe('connections and introductions against the real migration', () => {
  const asked = (n: number) => `a0000000-0000-4000-8000-0000000000${String(n).padStart(2, '0')}`;
  // Fresh people, so nothing earlier in this file already connects them.
  const dan = createApi(clientFor(6));
  const fay = createApi(clientFor(7));
  let bubbles: [typeof alice, string][];

  beforeAll(async () => {
    await db.query(`insert into auth.users values ($1,'dan@example.test',now()),($2,'fay@example.test',now())`, [uid(6), uid(7)]);
    await dan.saveProfile('Dan');
    await fay.saveProfile('Fay');
    const mine = (await alice.createBubble({ name: 'Intro brunch', requestId: asked(1) })).bubbleId;
    const theirs = (await fay.createBubble({ name: 'Intro hiking', requestId: asked(2) })).bubbleId;
    await dan.joinWithLink((await alice.createInviteLink(mine)).token);
    await alice.joinWithLink((await fay.createInviteLink(theirs)).token);
    bubbles = [[alice, mine], [fay, theirs]];
  });
  afterAll(async () => {
    for (const [owner, id] of bubbles) await owner.closeBubble(id);
  });

  it('connects two people only after both accept, then lets them message', async () => {
    expect((await alice.listIntroductionCandidates(uid(6))).map((c) => c.displayName)).toEqual(['Fay']);
    expect(await code(dan.getDm(uid(7)))).toBe('not_found');

    const sent = await alice.introduce(uid(6), uid(7), 'You both sail');
    expect(sent.status).toBe('pending');
    expect(await alice.introduce(uid(7), uid(6), 'You both sail')).toEqual(sent);
    expect(await alice.listIntroductions()).toEqual([]);

    const [waiting] = await dan.listIntroductions();
    expect(waiting).toMatchObject({ id: sent.id, introducedBy: { displayName: 'Alice' }, person: { displayName: 'Fay' } });
    expect(await dan.respondToIntroduction(waiting!.id, true)).toMatchObject({ status: 'pending', connected: false });
    expect(await dan.listIntroductions()).toEqual([]);
    expect(await code(dan.getDm(uid(7)))).toBe('not_found');

    expect(await fay.respondToIntroduction(waiting!.id, true)).toMatchObject({ status: 'connected', connected: true });
    expect(await dan.getDm(uid(7))).toMatchObject({ thread: { canSend: true, introduced: true } });
    await dan.sendDm({ recipientId: uid(7), body: 'Alice says hi', requestId: asked(3) });
    expect((await fay.listContacts()).find((c) => c.userId === uid(6))).toMatchObject({ displayName: 'Dan', bubbles: [] });
    expect(await code(alice.introduce(uid(6), uid(7), 'You both sail'))).toBe('already_connected');
  });

  it('removes an introduced connection from the conversation', async () => {
    expect(await dan.removeConnection(uid(7))).toEqual({ userId: uid(7), stillConnected: false });
    expect(await fay.getDm(uid(6))).toMatchObject({ thread: { canSend: false, introduced: false } });
    expect(await code(dan.sendDm({ recipientId: uid(7), body: 'Still there?', requestId: asked(4) }))).toBe('cannot_message');
    expect(await code(dan.removeConnection(uid(7)))).toBe('not_found');
  });

  it('keeps a declined introduction quiet and rejects bad requests', async () => {
    await alice.introduce(uid(6), uid(7), 'You both sail');
    const [offer] = await fay.listIntroductions();
    expect(await fay.respondToIntroduction(offer!.id, false)).toMatchObject({ status: 'declined', connected: false });
    expect(await alice.introduce(uid(6), uid(7), 'You both sail')).toMatchObject({ status: 'pending' });
    expect(await dan.listIntroductions()).toEqual([]);
    expect(await code(alice.respondToIntroduction(offer!.id, true))).toBe('not_found');
    expect(await code(eve.introduce(uid(6), uid(7), 'You both sail'))).toBe('email_not_verified');
    expect(await code(dan.introduce(uid(1), uid(6), 'You both sail'))).toBe('invalid_input');
    expect(await code(createApi({ rpc: vi.fn() }).introduce('nope', uid(7), 'You both sail'))).toBe('invalid_input');
  });
});

describe('adding connections to a bubble against the real migration', () => {
  // Fresh people again: Gus hosts, Hal shares a bubble with Gus, Ivy is a stranger.
  const gus = createApi(clientFor(8));
  const hal = createApi(clientFor(9));
  const stamp = (n: number) => `a1000000-0000-4000-8000-0000000000${String(n).padStart(2, '0')}`;
  let bubbles: [typeof gus, string][];
  let target: string;

  beforeAll(async () => {
    await db.query(`insert into auth.users values ($1,'gus@example.test',now()),($2,'hal@example.test',now())`, [uid(8), uid(9)]);
    await gus.saveProfile('Gus');
    await hal.saveProfile('Hal');
    const club = (await gus.createBubble({ name: 'Gus club', requestId: stamp(1) })).bubbleId;
    const walks = (await hal.createBubble({ name: 'Hal walks', requestId: stamp(2) })).bubbleId;
    await gus.joinWithLink((await hal.createInviteLink(walks)).token);
    target = club;
    bubbles = [[gus, club], [hal, walks]];
  });
  afterAll(async () => {
    for (const [owner, id] of bubbles) await owner.closeBubble(id);
  });

  it('invites a connection into the bubble, with no link to share', async () => {
    expect((await gus.listInviteCandidates(target)).map((c) => c.displayName)).toEqual(['Hal']);
    const sent = await gus.inviteConnection(target, uid(9));
    expect(sent).not.toHaveProperty('token');
    expect((await gus.listInviteCandidates(target))).toEqual([]);
    expect((await gus.getAccount()).bubbles.find((b) => b.id === target)?.invitations).toMatchObject([{ kind: 'person', name: 'Hal', email: null }]);
    expect((await hal.getAccount()).invitations).toMatchObject([{ id: sent.invitationId, bubbleName: 'Gus club', invitedBy: 'Gus' }]);
    expect(await code(gus.inviteConnection(target, uid(9)))).toBe('already_invited');
    expect(await code(hal.inviteConnection(target, uid(8)))).toBe('forbidden');
    await hal.acceptInvite({ invitationId: sent.invitationId });
    expect(await code(gus.inviteConnection(target, uid(9)))).toBe('already_member');
  });

  it('refuses strangers and bad ids', async () => {
    expect(await code(gus.inviteConnection(target, uid(1)))).toBe('not_found');
    expect(await code(createApi({ rpc: vi.fn() }).inviteConnection('nope', uid(9)))).toBe('invalid_input');
  });
});

describe('catch up against the real migration', () => {
  // Gus and Hal again, in a new bubble.
  const gus = createApi(clientFor(8));
  const hal = createApi(clientFor(9));
  const stamp = (n: number) => `a2000000-0000-4000-8000-0000000000${String(n).padStart(2, '0')}`;
  let bubbleId: string;

  beforeAll(async () => {
    bubbleId = (await gus.createBubble({ name: 'Catch club', requestId: stamp(1) })).bubbleId;
    await hal.joinWithLink((await gus.createInviteLink(bubbleId)).token);
  });
  afterAll(async () => { await gus.closeBubble(bubbleId); });

  it('shows what you and others posted and planned, newest first, a page at a time', async () => {
    const post = await gus.createPost({ bubbleId, kind: 'update', body: 'Hello', requestId: stamp(2) });
    const dinner = await gus.createEvent({
      bubbleId, title: 'Dinner', dates: [new Date(Date.now() + 5 * 86_400_000).toISOString().slice(0, 10)], timeZone: 'UTC',
      time: '19:00', locationKind: 'in_person', place: 'Home', requestId: stamp(3),
    });
    const page = await hal.listCatchUp();
    expect(page.nextCursor).toBeNull();
    expect(page.items).toMatchObject([
      { kind: 'event', id: dinner.id, mine: false, bubble: { id: bubbleId, name: 'Catch club' }, author: { displayName: 'Gus' }, event: { title: 'Dinner' } },
      { kind: 'post', id: post.id, mine: false, author: { displayName: 'Gus' }, copies: [{ bubble: { id: bubbleId }, post: { id: post.id, body: 'Hello' } }] },
    ]);
    expect((await gus.listCatchUp()).items).toMatchObject([{ id: dinner.id, mine: true }, { id: post.id, mine: true }]);

    const first = await hal.listCatchUp({ limit: 1 });
    expect(first.items.map((i) => i.id)).toEqual([dinner.id]);
    expect((await hal.listCatchUp({ limit: 1, before: first.nextCursor })).items.map((i) => i.id)).toEqual([post.id]);
  });

  it('shows the latest private message from each person, and lets you react to it', async () => {
    await gus.sendDm({ recipientId: uid(9), body: 'Psst', requestId: stamp(4) });
    const dm = (await hal.listCatchUp()).items[0];
    expect(dm).toMatchObject({ kind: 'dm', mine: false, author: { displayName: 'Gus' }, message: { body: 'Psst', reactions: [] } });
    if (dm?.kind !== 'dm') throw new Error('expected a message');
    expect(await hal.setReaction({ messageId: dm.message.id }, 'laugh', true)).toEqual([{ reaction: 'laugh', count: 1, mine: true }]);
    const again = (await hal.listCatchUp()).items[0];
    expect(again).toMatchObject({ kind: 'dm', message: { reactions: [{ reaction: 'laugh', count: 1, mine: true }] } });
    expect((await gus.listCatchUp()).items[0]?.kind).not.toBe('dm');
  });

  it('refuses a bad limit', async () => {
    expect(await code(hal.listCatchUp({ limit: 500 }))).toBe('invalid_input');
  });

  it('shows a post shared into two bubbles as one card with both copies', async () => {
    const other = (await gus.createBubble({ name: 'Second club', requestId: stamp(5) })).bubbleId;
    try {
      await hal.joinWithLink((await gus.createInviteLink(other)).token);
      const crosspostId = stamp(6);
      const one = await gus.createPost({ bubbleId, kind: 'update', body: 'Both clubs', requestId: stamp(7), crosspostId });
      const two = await gus.createPost({ bubbleId: other, kind: 'update', body: 'Both clubs', requestId: stamp(8), crosspostId });
      const card = (await hal.listCatchUp()).items.find((i) => i.kind === 'post' && i.copies.some((c) => c.post.id === one.id));
      expect(card?.kind === 'post' && card.copies.map((c) => c.post.id).sort()).toEqual([one.id, two.id].sort());
      expect(await code(gus.createPost({ bubbleId: other, kind: 'update', body: 'Twice', requestId: stamp(9), crosspostId }))).toBe('invalid_input');
      expect(await code(hal.createPost({ bubbleId, kind: 'update', body: 'Mine', requestId: stamp(10), crosspostId }))).toBe('invalid_input');
    } finally {
      await gus.closeBubble(other);
    }
  });
});

describe('bubble activity against the real migration', () => {
  // Gus and Hal once more, in another new bubble.
  const gus = createApi(clientFor(8));
  const hal = createApi(clientFor(9));
  const stamp = (n: number) => `a3000000-0000-4000-8000-0000000000${String(n).padStart(2, '0')}`;
  let bubbleId: string;

  beforeAll(async () => {
    bubbleId = (await gus.createBubble({ name: 'Activity club', requestId: stamp(1) })).bubbleId;
    await hal.joinWithLink((await gus.createInviteLink(bubbleId)).token);
  });
  afterAll(async () => { await gus.closeBubble(bubbleId); });

  const entry = async (api: typeof gus) => (await api.listBubbleActivity()).find((e) => e.bubbleId === bubbleId);

  it('counts what is new, previews the latest and clears when the bubble is opened', async () => {
    expect(await entry(hal)).toMatchObject({ unread: 0, last: null });
    await gus.createPost({ bubbleId, kind: 'update', body: 'Hello   there', requestId: stamp(2) });
    expect(await entry(hal)).toMatchObject({
      unread: 1,
      last: { kind: 'post', postKind: 'update', text: 'Hello there', mine: false, actor: { displayName: 'Gus' } },
    });
    expect(await entry(gus)).toMatchObject({ unread: 0, last: { mine: true } });

    await hal.markBubbleSeen(bubbleId);
    expect(await entry(hal)).toMatchObject({ unread: 0 });
  });

  it('refuses a bubble you are not in', async () => {
    expect(await code(createApi(clientFor(1)).markBubbleSeen(bubbleId))).toBe('not_found');
  });
});

describe('error mapping and ids', () => {
  it('maps transport and auth failures', () => {
    expect(toBubbleError(new TypeError('Failed to fetch')).code).toBe('network');
    expect(toBubbleError({ code: 'PGRST301', message: 'JWT expired' }).code).toBe('unauthenticated');
    expect(toBubbleError({ code: '42501', message: 'permission denied' }).code).toBe('forbidden');
    expect(toBubbleError({ message: 'boom' }).code).toBe('unknown');
  });

  it('creates unique v4 request ids, with or without randomUUID', () => {
    const v4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
    expect(newRequestId()).toMatch(v4);
    expect(newRequestId()).not.toBe(newRequestId());
    const original = globalThis.crypto.randomUUID;
    Object.defineProperty(globalThis.crypto, 'randomUUID', { value: undefined, configurable: true });
    try {
      expect(newRequestId()).toMatch(v4);
    } finally {
      Object.defineProperty(globalThis.crypto, 'randomUUID', { value: original, configurable: true });
    }
  });
});

describe('Group chat and looks against the real migration', () => {
  const host = createApi(clientFor(1));
  const guest = createApi(clientFor(2));
  const outsider = createApi(clientFor(3));
  let club: string;
  let first: Awaited<ReturnType<typeof host.sendChat>>;

  beforeAll(async () => {
    await db.query("delete from bubble_private.blocks");
    club = (await db.query<{ id: string }>("insert into bubble_private.bubbles (name, created_by) values ('Supper', $1) returning id", [uid(1)])).rows[0]!.id;
    await db.query("insert into bubble_private.members (bubble_id, user_id, role) values ($1, $2, 'admin'), ($1, $3, 'member')", [club, uid(1), uid(2)]);
  });

  const chatOf = async (api: typeof host) => (await api.listBubbleActivity()).find((b) => b.bubbleId === club)!.chat;

  it('sends once per request id, counts unread and clears it on reading', async () => {
    const requestId = newRequestId();
    expect(await chatOf(guest)).toEqual({ unread: 0, last: null });
    first = await host.sendChat({ bubbleId: club, body: ' ok where are we eating ', requestId });
    expect(first).toMatchObject({ body: 'ok where are we eating', seq: 1, senderName: 'Alice', replyTo: null, reactions: [], attachments: [] });
    expect((await host.sendChat({ bubbleId: club, body: 'ok where are we eating', requestId })).id).toBe(first.id);
    expect(await chatOf(guest)).toMatchObject({ unread: 1, last: { text: 'ok where are we eating', mine: false, attachmentCount: 0 } });
    expect((await chatOf(host)).unread).toBe(0);
    expect(await guest.markChatRead(club, 99)).toBe(0);
    expect(await guest.getChat(club)).toMatchObject({ readSeq: 1, unread: 0, nextBefore: null });
  });

  it('answers, reacts, pages and deletes', async () => {
    const answer = await guest.sendChat({ bubbleId: club, body: 'ramen', replyToId: first.id, requestId: newRequestId() });
    expect(answer.replyTo).toEqual({ id: first.id, senderName: 'Alice', excerpt: 'ok where are we eating' });
    expect(await host.setChatReaction(answer.id, 'love', true)).toEqual([{ reaction: 'love', count: 1, mine: true }]);
    expect(await host.setChatReaction(answer.id, 'lets_go', true)).toEqual([{ reaction: 'lets_go', count: 1, mine: true }, { reaction: 'love', count: 1, mine: true }]);
    expect(await code(host.setChatReaction(answer.id, 'lets go' as never, true))).toBe('invalid_input');
    expect(await host.setChatReaction(answer.id, 'lets_go', false)).toEqual([{ reaction: 'love', count: 1, mine: true }]);
    expect(await host.setChatReaction(answer.id, '🔥', true)).toContainEqual({ reaction: '🔥', count: 1, mine: true });
    expect(await code(host.setChatReaction(answer.id, 'ok 🔥', true))).toBe('invalid_input');
    expect(await host.setChatReaction(answer.id, '🔥', false)).toEqual([{ reaction: 'love', count: 1, mine: true }]);
    const page = await host.getChat(club, { limit: 1 });
    expect(page).toMatchObject({ newestSeq: answer.seq, nextBefore: null, messages: [{ id: first.id, thread: { count: 1, people: [{ displayName: answer.senderName }] } }] });
    expect(await host.getThread(answer.id)).toMatchObject({ rootId: first.id, bubbleId: club, messages: [{ id: first.id }, { id: answer.id, threadId: first.id }] });
    expect(await code(guest.deleteChatMessage(first.id))).toBe('forbidden');
    await host.deleteChatMessage(first.id);
    expect((await guest.getChat(club)).messages[0]!.replyTo).toEqual({ id: null, senderName: null, excerpt: null });
  });

  it('brings a friend in with one host’s yes, and knows birthdays and reminders', async () => {
    const [asked] = await guest.suggestFriend({ bubbleId: club, name: 'Sam', why: 'Funny', requestId: newRequestId() });
    expect(asked).toMatchObject({ name: 'Sam', status: 'pending', canSend: false });
    const [waiting] = (await host.getAccount()).bubbles.find((b) => b.id === club)!.referrals;
    expect(waiting).toMatchObject({ name: 'Sam', why: 'Funny', email: null });
    expect(await host.reviewReferral(waiting!.id, 'approve')).toEqual({ status: 'approved' });
    expect((await guest.listSuggestions(club))[0]).toMatchObject({ status: 'approved', canSend: true });
    expect((await guest.friendLink(asked!.id)).token).toMatch(/^[0-9a-f]{64}$/);
    expect(await guest.setBirthday({ month: 2, day: 29 })).toEqual({ month: 2, day: 29 });
    expect(await host.getPerson(uid(2))).toMatchObject({ birthday: { month: 2, day: 29 }, broughtBy: [] });
    expect(await guest.setBirthday(null)).toBeNull();
    const [nudge] = await guest.setNudge({ words: 'Cake', at: new Date(Date.now() + 3_600_000).toISOString(), requestId: newRequestId() });
    expect(nudge).toMatchObject({ words: 'Cake' });
    expect(await guest.removeNudge(nudge!.id)).toEqual([]);
  });

  it('shows when you connected, quiets a person, and reports them to the operator', async () => {
    const page = await host.getPerson(uid(2));
    expect(page.connectedSince).toMatch(/^\d{4}-\d{2}-\d{2}T/);
    expect(page.mutedByMe).toBe(false);
    expect((await host.getPerson(uid(1))).connectedSince).toBeNull();
    expect(await host.setPersonMute(uid(2), true)).toEqual({ userId: uid(2), mutedByMe: true });
    expect((await host.getPerson(uid(2))).mutedByMe).toBe(true);
    expect((await guest.getPerson(uid(1))).mutedByMe).toBe(false);
    expect(await host.setPersonMute(uid(2), false)).toEqual({ userId: uid(2), mutedByMe: false });
    expect(await host.report({ personId: uid(2) }, 'spam', 'Sends junk')).toMatchObject({ status: 'received' });
  });

  it('shows Fizz’s birthday card to everyone in the bubble, and not when the birthday is hidden', async () => {
    expect(await host.listBubbleCards(club)).toEqual([]);
    await guest.setBirthday({ month: 7, day: 14 });
    await db.query("select bubble_private.post_birthday_cards('2027-07-14 10:00+00')");
    const [card] = await host.listBubbleCards(club);
    expect(card).toMatchObject({ kind: 'birthday', subjectId: uid(2), message: { senderName: 'Fizz' } });
    expect(card!.message.body).toMatch(/birthday/);
    expect((await guest.listBubbleCards(club))).toHaveLength(1);
    expect(await code(outsider.listBubbleCards(club))).toBe('not_found');
    await guest.setBirthday(null);
    await db.query("select bubble_private.post_birthday_cards('2028-07-14 10:00+00')");
    expect(await host.listBubbleCards(club)).toHaveLength(1);
  });

  it('runs a check-in game: hosts make it, members play it, and ties share a rank', async () => {
    const today = new Date().toISOString().slice(0, 10);
    const requestId = newRequestId();
    const make = { bubbleId: club, kind: 'checkin' as const, title: 'Run club', activity: 'Did you run?', unit: 'km', startsOn: today, weeks: 2 as const, today, requestId };
    expect(await code(guest.createGame({ ...make, requestId: newRequestId() }))).toBe('forbidden');
    expect(await code(host.createGame({ ...make, weeks: 3 as never }))).toBe('invalid_input');
    const game = await host.createGame(make);
    expect((await host.createGame(make)).id).toBe(game.id);
    await host.createGame({ ...make, kind: 'question', requestId: newRequestId() });
    expect(await code(host.createGame({ ...make, requestId: newRequestId() }))).toBe('game_limit');
    const round = await guest.checkIn(game.id, true, 5, today);
    expect(round.game).toMatchObject({ myPoints: 1, playedToday: true });
    expect(await code(outsider.getRound(game.id, today))).toBe('not_found');
    expect(await code(guest.checkIn(game.id, true, null, '2000-01-01'))).toBe('invalid_input');
    const board = await host.getLeaderboard(game.id, today);
    expect(board.rows[0]).toMatchObject({ points: 1, rank: 1 });
    expect(await code(guest.endGame(game.id))).toBe('forbidden');
    expect((await host.endGame(game.id)).state).toBe('complete');
    expect(await code(host.endGame(game.id))).toBe('game_closed');
    const cards = await guest.listBubbleCards(club);
    expect(cards.find((c) => c.kind === 'winner')).toMatchObject({ gameId: game.id, message: { senderName: 'Fizz' } });
  });

  it('keeps outsiders out and sends reports to hosts', async () => {
    expect(await code(outsider.getChat(club))).toBe('not_found');
    expect(await code(outsider.sendChat({ bubbleId: club, body: 'hi', requestId: newRequestId() }))).toBe('not_found');
    expect(await code(host.sendChat({ bubbleId: club, body: '  ', requestId: newRequestId() }))).toBe('invalid_input');
    const rude = await guest.sendChat({ bubbleId: club, body: 'rude', requestId: newRequestId() });
    expect(await host.report({ chatMessageId: rude.id }, 'other')).toMatchObject({ status: 'received' });
    const [open] = await host.listReports(club);
    expect(open).toMatchObject({ kind: 'chat', excerpt: 'rude', author: { displayName: 'Bob' } });
    await host.resolveReport(open!.id, 'remove');
    expect((await host.getChat(club)).messages.some((m) => m.id === rude.id)).toBe(false);
  });

  it('lets hosts, and only hosts, choose a look', async () => {
    const look = async () => (await guest.getAccount()).bubbles.find((b) => b.id === club)!.look;
    expect(await look()).toEqual({ theme: null, nameStyle: 'clean', grain: true, cover: null, photo: null, backdrop: null });
    const chosen = { bubbleId: club, theme: 'cherry', nameStyle: 'poster', grain: false, cover: null, backdrop: 'film' } as const;
    expect(await code(guest.setBubbleLook(chosen))).toBe('forbidden');
    await host.setBubbleLook(chosen);
    expect(await look()).toEqual({ theme: 'cherry', nameStyle: 'poster', grain: false, cover: null, photo: null, backdrop: 'film' });
    expect(await code(host.setBubbleLook({ ...chosen, cover: 'photo' }))).toBe('invalid_input');
  });
});

describe('The List and the daily question against the real migration', () => {
  const host = createApi(clientFor(1));
  const guest = createApi(clientFor(2));
  const outsider = createApi(clientFor(3));
  let club: string;

  beforeAll(async () => {
    await db.query('delete from bubble_private.blocks');
    club = (await db.query<{ id: string }>("insert into bubble_private.bubbles (name, created_by) values ('Listers', $1) returning id", [uid(1)])).rows[0]!.id;
    await db.query("insert into bubble_private.members (bubble_id, user_id, role) values ($1, $2, 'admin'), ($1, $3, 'member')", [club, uid(1), uid(2)]);
  });

  it('adds, compares, ranks and removes', async () => {
    const requestId = newRequestId();
    const mott = await host.addListItem({ bubbleId: club, category: 'food', title: ' Mott Street ', requestId });
    expect(mott).toMatchObject({ title: 'Mott Street', rank: null, picks: 0, wins: 0, postId: null, addedBy: { displayName: 'Alice' } });
    expect((await host.addListItem({ bubbleId: club, category: 'food', title: 'Mott Street', requestId })).id).toBe(mott.id);
    expect(await code(guest.addListItem({ bubbleId: club, category: 'food', title: 'MOTT STREET', requestId: newRequestId() }))).toBe('already_listed');
    expect(await guest.nextListPair(club, 'food')).toBeNull();
    const joe = await guest.addListItem({ bubbleId: club, category: 'food', title: 'Joe', requestId: newRequestId() });
    const pair = await guest.nextListPair(club, 'food', { itemId: joe.id });
    expect([pair!.a.id, pair!.b.id]).toEqual([joe.id, mott.id]);
    expect(await guest.nextListPair(club, 'food', { itemId: joe.id, skip: [mott.id] })).toBeNull();
    await guest.pickListItem(joe.id, mott.id);
    expect((await host.getList(club)).map((i) => [i.title, i.rank])).toEqual([['Joe', 1], ['Mott Street', 2]]);
    expect(await code(guest.removeListItem(mott.id))).toBe('forbidden');
    await host.removeListItem(mott.id);
    expect((await host.getList(club)).map((i) => i.picks)).toEqual([0]);
    expect(await code(outsider.getList(club))).toBe('not_found');
  });

  it('asks one question a day in a game, and hides the answers until you give yours', async () => {
    const day = new Date().toISOString().slice(0, 10);
    const make = { bubbleId: club, kind: 'question' as const, title: 'Question of the day', startsOn: day, weeks: 1 as const, today: day, timeZone: 'Europe/London' };
    const { id } = await host.createGame({ ...make, requestId: newRequestId() });
    expect(await code(host.createGame({ ...make, requestId: newRequestId() }))).toBe('game_limit');
    expect(await code(host.writeQuestion({ kind: 'either', bubbleId: club, prompt: 'Pineapple?', a: 'Yes', b: ' ', requestId: newRequestId() }))).toBe('invalid_input');
    expect(await host.writeQuestion({ kind: 'either', bubbleId: club, prompt: 'Pineapple?', a: 'Yes', b: 'No', requestId: newRequestId() })).toMatchObject({ ahead: 0 });
    const { question: today } = await guest.getRound(id, day);
    expect(today).toMatchObject({ prompt: 'Pineapple?', open: true, mine: null, answered: 0, answers: null, author: { displayName: 'Alice' } });
    expect(await host.answerGameQuestion(today!.id, 'a', day)).toMatchObject({ streak: 1, game: { myPoints: 1, playedToday: true }, question: { mine: 'a', answers: [{ key: 'a', displayName: 'Alice' }] } });
    expect((await guest.getRound(id, day)).question).toMatchObject({ id: today!.id, answered: 1, answers: null });
    expect(await code(guest.answerGameQuestion(today!.id, 'z', day))).toBe('invalid_input');
    expect((await guest.answerGameQuestion(today!.id, 'b', day)).question!.answers).toHaveLength(2);
    expect(await code(outsider.answerGameQuestion(today!.id, 'a', day))).toBe('not_found');
    expect((await host.getRound(id, day)).past).toEqual([]);
    expect(await code(guest.removeQuestion(today!.id))).toBe('forbidden');
    await host.removeQuestion(today!.id);
    expect((await host.getRound(id, day)).question!.prompt).not.toBe('Pineapple?');
  });
});

describe('hosting against the real migration', () => {
  const host = createApi(clientFor(1));
  const guest = createApi(clientFor(2));
  let event: string;

  beforeAll(async () => {
    await db.query('delete from bubble_private.blocks');
    const club = (await db.query<{ id: string }>("insert into bubble_private.bubbles (name, created_by) values ('Hosts', $1) returning id", [uid(2)])).rows[0]!.id;
    await db.query("insert into bubble_private.members (bubble_id, user_id, role) values ($1, $2, 'admin'), ($1, $3, 'member')", [club, uid(2), uid(1)]);
    const made = await host.createEvent({
      bubbleId: club, title: 'Dinner', locationKind: 'in_person', place: 'Ana’s', timeZone: 'UTC', time: '19:00',
      dates: [new Date(Date.now() + 5 * 864e5).toISOString().slice(0, 10)], requestId: newRequestId(),
    });
    event = made.id;
    expect(made).toMatchObject({ phase: 'planned', hosting: true, house: { needs: [], words: null, guestNotes: [] } });
  });

  it('runs a night from the first words to the thank-you', async () => {
    await guest.setRsvp(event, 'yes');
    expect(await code(guest.sayToGuests(event, 'hi'))).toBe('forbidden');
    expect((await host.sayToGuests(event, ' Shoes off ')).house!.words).toMatchObject({ text: 'Shoes off', by: { displayName: 'Alice' } });
    const need = (await host.addHouseNeed(event, 'Ice', newRequestId())).house!.needs[0]!;
    expect((await guest.claimHouseNeed(need.id, true)).house!.needs[0]!.claimedBy).toMatchObject({ displayName: 'Bob' });
    expect(await code(host.claimHouseNeed(need.id, true))).toBe('version_conflict');
    expect((await guest.setGuestNote(event, 'No peanuts')).house).toMatchObject({ myNote: 'No peanuts', guestNotes: null });
    expect((await host.getEvent(event)).house!.guestNotes).toMatchObject([{ displayName: 'Bob', note: 'No peanuts' }]);
    expect(await code(host.openDoor(event))).toBe('invalid_input');
    expect(await code(guest.arrive(event))).toBe('invalid_input');

    await db.query("update bubble_private.event_occurrences set starts_at = now() + interval '1 hour' where id = $1", [event]);
    expect(await host.openDoor(event, 'Come up')).toMatchObject({ phase: 'open', house: { words: { text: 'Come up' } } });
    expect((await guest.arrive(event)).house!.inside).toMatchObject([{ displayName: 'Bob' }]);
    expect((await host.setCohost(event, uid(2), true)).house!.cohosts).toHaveLength(1);
    expect((await guest.getEvent(event)).hosting).toBe(true);
    await host.setCohost(event, uid(2), false);
    expect(await host.lastCall(event)).toMatchObject({ phase: 'over' });
    expect((await guest.thankHost(event, 'Best night')).house!.thanks).toMatchObject([{ displayName: 'Bob', note: 'Best night' }]);
    expect(await code(host.thankHost(event))).toBe('forbidden');
    expect(await host.listHosted()).toMatchObject({ nights: 1, thanks: 1, items: [{ title: 'Dinner', guests: 1, thanks: 1 }] });
    expect((await host.listNotifications()).items.map((n) => n.kind)).toEqual(expect.arrayContaining(['arrived', 'thanks']));
    expect((await host.removeHouseNeed(need.id)).house!.needs).toEqual([]);
  });
});

describe('titles, Sunday and Lore against the real migration', () => {
  const host = createApi(clientFor(1));
  const guest = createApi(clientFor(2));
  const outsider = createApi(clientFor(3));
  let club: string;

  beforeAll(async () => {
    await db.query('delete from bubble_private.blocks');
    club = (await db.query<{ id: string }>("insert into bubble_private.bubbles (name, created_by) values ('Legends', $1) returning id", [uid(1)])).rows[0]!.id;
    await db.query(
      "insert into bubble_private.members (bubble_id, user_id, role, joined_at) values ($1, $2, 'admin', now() - interval '1 year'), ($1, $3, 'member', now() - interval '1 year')",
      [club, uid(1), uid(2)],
    );
  });
  const titleOf = async (key: string) => (await guest.getTitles(club, null)).titles.find((t) => t.key === key)!;

  it('starts a season with nothing in it', async () => {
    expect(await host.getTitles(club, 'Europe/London')).toMatchObject({ season: { number: 1, week: 1, marks: Array(8).fill(null) }, last: null });
    expect((await host.getTitles(club, null)).titles.map((t) => [t.key, t.holder, t.active])).toEqual(
      ['host', 'around', 'taste', 'talk', 'late', 'maybe', 'oracle'].map((key) => [key, null, true]),
    );
    expect(await guest.getSunday(club, null)).toBeNull();
    expect(await guest.listSundays(null)).toEqual([]);
    expect(await guest.listSeasons(club)).toEqual([]);
    expect(await code(outsider.getTitles(club, null))).toBe('not_found');
  });

  it('hands out titles once a week and closes the season after eight', async () => {
    await db.query("update bubble_private.bubbles set season_anchor = season_anchor - 7 where id = $1", [club]);
    await db.query(
      `with e as (insert into bubble_private.event_occurrences (bubble_id, organizer_id, title, location_kind, place, time_zone, local_time, local_date, starts_at, duration_minutes, status)
         select $1, $2, 'Dinner', 'in_person', 'Home', 'UTC', '20:00', current_date, bubble_private.sunday_at($1, 0) + interval '1 hour', 60, 'confirmed' returning id)
       insert into bubble_private.rsvps (occurrence_id, user_id, response) select id, $3, 'yes' from e`,
      [club, uid(1), uid(2)],
    );
    expect(await titleOf('host')).toMatchObject({ holder: { displayName: 'Alice' }, standings: [{ displayName: 'Alice', count: 1 }] });
    const results = await guest.getSunday(club, null);
    expect(results).toMatchObject({ week: 1, season: 1, number: 1, gatherings: 1, titles: [{ key: 'host', holder: { displayName: 'Alice' }, from: null, moved: true, count: 1 }] });
    expect(results!.marks.slice(0, 2)).toEqual([true, null]);
    expect((await guest.getSunday(club, null))!.seen).toBe(true);

    expect(await code(guest.setTitle(club, 'host', 'Boss', true))).toBe('forbidden');
    expect(await code(host.setTitle(club, 'host', 'x'.repeat(25), true))).toBe('invalid_input');
    await host.setTitle(club, 'host', 'Boss', true);
    await host.passTitle(club, 'host', true);
    expect(await titleOf('host')).toMatchObject({ name: 'Boss', holder: null, standings: [], passed: false });
    await host.passTitle(club, 'host', false);

    await db.query("update bubble_private.bubbles set season_anchor = season_anchor - 49 where id = $1", [club]);
    await db.query("update bubble_private.event_occurrences set starts_at = starts_at - interval '49 days' where bubble_id = $1", [club]);
    const [season] = await guest.listSeasons(club);
    expect(season).toMatchObject({ number: 1, gatherings: 1, photos: 0, titles: [{ key: 'host', name: 'Boss', holder: { displayName: 'Alice' } }] });
    expect(season!.marks.filter(Boolean)).toHaveLength(1);
    expect((await guest.getTitles(club, null)).season).toMatchObject({ number: 2, week: 1 });
  });

  it('keeps messages and lines as Lore', async () => {
    const said = await guest.sendChat({ bubbleId: club, body: 'I’ll be there in five.', requestId: newRequestId() });
    expect(said.lore).toBe(false);
    const kept = await host.keepAsLore(said.id, 'Bob arrived 94 minutes later');
    expect(kept).toMatchObject({ text: 'I’ll be there in five.', context: 'Bob arrived 94 minutes later', saidBy: { displayName: 'Bob' }, addedBy: { displayName: 'Alice' }, attachments: [] });
    expect((await guest.getChat(club)).messages[0]!.lore).toBe(true);
    const line = { bubbleId: club, text: 'The Lisbon incident', saidBy: null, context: '', requestId: newRequestId() };
    const written = await guest.writeLore(line);
    expect((await guest.writeLore(line)).id).toBe(written.id);
    expect(await code(guest.writeLore({ ...line, text: ' ', requestId: newRequestId() }))).toBe('invalid_input');
    const first = await host.listLore(club, { limit: 1 });
    expect(first.items.map((l) => l.text)).toEqual(['The Lisbon incident']);
    expect((await host.listLore(club, { before: first.nextCursor })).items.map((l) => l.id)).toEqual([kept.id]);
    expect((await guest.listNotifications()).items.some((n) => n.kind === 'lore' && n.detail === kept.id)).toBe(true);
    await guest.removeLore(kept.id);
    expect(await code(host.removeLore(kept.id))).toBe('not_found');
    expect(await code(outsider.listLore(club))).toBe('not_found');
  });
});

describe('bets, Down tonight and merges against the real migration', () => {
  const host = createApi(clientFor(1));
  const guest = createApi(clientFor(2));
  const friend = createApi(clientFor(3));
  let club: string;
  let gym: string;

  beforeAll(async () => {
    await db.query('delete from bubble_private.blocks');
    const make = async (name: string, by: number, also: number) => {
      const id = (await db.query<{ id: string }>('insert into bubble_private.bubbles (name, created_by) values ($1, $2) returning id', [name, uid(by)])).rows[0]!.id;
      await db.query("insert into bubble_private.members (bubble_id, user_id, role) values ($1, $2, 'admin'), ($1, $3, 'member')", [id, uid(by), uid(also)]);
      return id;
    };
    club = await make('Supper', 1, 2);
    gym = await make('Gym', 3, 1);
  });

  it('settles a bet once the losing side agrees', async () => {
    const input = { bubbleId: club, claim: 'Bob will be late', stake: 'Loser brings dessert', hours: 24 as const, requestId: newRequestId() };
    const called = await host.callBet(input);
    expect(called).toMatchObject({ body: 'Bob will be late', bet: { stake: 'Loser brings dessert', mine: 'yes', said: null, result: null } });
    expect((await host.callBet(input)).id).toBe(called.id);
    expect(await code(host.callBet({ ...input, claim: ' ', requestId: newRequestId() }))).toBe('invalid_input');
    expect(await code(host.pickSide(called.id, 'no'))).toBe('invalid_input');
    expect(await code(friend.pickSide(called.id, 'no'))).toBe('not_found');
    expect((await guest.pickSide(called.id, 'no')).bet).toMatchObject({ mine: 'no', no: [{ displayName: 'Bob' }] });
    expect((await host.settleBet(called.id, 'yes')).bet).toMatchObject({ said: { result: 'yes', side: 'yes', by: { displayName: 'Alice' } }, result: null });
    expect((await guest.listNotifications()).items[0]).toMatchObject({ kind: 'bet_said', detail: called.id });
    expect((await guest.listBets(club)).open).toHaveLength(1);
    expect((await guest.settleBet(called.id, 'yes')).bet).toMatchObject({ said: null, result: 'yes' });
    expect((await guest.listBets(club)).settled.map((m) => m.id)).toEqual([called.id]);
    expect(await code(guest.settleBet(called.id, 'no'))).toBe('invalid_input');
    expect((await host.getTitles(club, null)).titles.find((t) => t.key === 'oracle')!.standings).toMatchObject([{ displayName: 'Alice', count: 1 }]);
  });

  it('says who is down only to people who are', async () => {
    expect(await host.setDown(club, true, 'Europe/London')).toMatchObject({ on: true, people: [] });
    expect(await guest.getDown(club)).toMatchObject({ on: false, people: [] });
    expect(await guest.setDown(club, true, null)).toMatchObject({ on: true, people: [{ displayName: 'Alice' }] });
    expect((await host.listNotifications()).items[0]!.kind).toBe('down');
    expect(await host.setDown(club, false, null)).toMatchObject({ on: false, people: [] });
    expect(await code(friend.getDown(club))).toBe('not_found');
  });

  it('merges two bubbles for a night, then pops', async () => {
    const night = new Date(Date.now() + 2 * 86_400_000).toISOString().slice(0, 10);
    const ask = { bubbleId: club, userId: uid(3), night, words: 'You lift, we eat', timeZone: 'UTC', requestId: newRequestId() };
    expect(await code(guest.askMerge({ ...ask, requestId: newRequestId() }))).toBe('forbidden');
    const asked = await host.askMerge(ask);
    expect((await host.listMerges()).sent).toMatchObject([{ id: asked.id, bubbleId: club, to: { displayName: 'Cara' }, declined: false }]);
    expect((await friend.listMerges()).asks).toMatchObject([{ id: asked.id, bubble: { name: 'Supper' }, words: 'You lift, we eat', night }]);
    const merged = (await friend.answerMerge(asked.id, gym))!;
    expect(await code(friend.answerMerge(asked.id, null))).toBe('not_found');
    expect((await host.getAccount()).bubbles.find((b) => b.id === merged.bubbleId)).toMatchObject({ name: 'Supper × Gym', merge: { night, from: ['Supper', 'Gym'] } });
    expect(await code(host.createInviteLink(merged.bubbleId))).toBe('forbidden');
    expect(await code(host.askMerge({ ...ask, requestId: newRequestId() }))).toBe('invalid_input');
    expect((await guest.listMerges()).offers).toMatchObject([{ id: merged.bubbleId, mine: { name: 'Supper' }, theirs: { name: 'Gym' }, going: 2 }]);
    await guest.joinMerge(merged.bubbleId, true);
    await db.query("update bubble_private.merges set pops_at = now() - interval '1 minute' where bubble_id = $1", [merged.bubbleId]);
    expect((await guest.listMerges()).popped).toMatchObject([{ id: merged.bubbleId, bubble: { name: 'Supper × Gym' } }]);
    const after = await guest.getMerge(merged.bubbleId);
    expect(after).toMatchObject({ from: ['Supper', 'Gym'], choosing: true, photos: [], people: [{ displayName: 'Alice', connected: true }, { displayName: 'Cara', from: 'Gym', picked: false }] });
    expect(await guest.pickFromMerge(merged.bubbleId, uid(3), true)).toEqual({ connected: false });
    expect(await friend.pickFromMerge(merged.bubbleId, uid(2), true)).toEqual({ connected: true });
    expect(await guest.listPastMerges(club)).toMatchObject([{ id: merged.bubbleId, with: 'Gym', people: 3 }]);
    expect((await guest.listNotifications()).items.map((n) => n.kind)).toEqual(expect.arrayContaining(['merge_popped', 'connected']));
  });
});

describe('smart posts against the real migration', () => {
  const host = createApi(clientFor(1));
  const guest = createApi(clientFor(2));
  const outsider = createApi(clientFor(3));
  let club: string;

  beforeAll(async () => {
    await db.query('delete from bubble_private.blocks');
    club = (await db.query<{ id: string }>("insert into bubble_private.bubbles (name, created_by) values ('Posters', $1) returning id", [uid(1)])).rows[0]!.id;
    await db.query("insert into bubble_private.members (bubble_id, user_id, role) values ($1, $2, 'admin'), ($1, $3, 'member')", [club, uid(1), uid(2)]);
  });

  it('posts with flair and a poll, and the page shows them', async () => {
    const base = { bubbleId: club, headline: 'Dinner?', body: '', mediaIds: [] };
    const requestId = newRequestId();
    const input = { ...base, flair: { sticker: '🍕', cover: 'sunset' }, poll: ['Tacos', 'Pizza'], requestId };
    const id = await host.postToFront(input);
    expect(await host.postToFront(input)).toBe(id);
    expect(await code(host.postToFront({ ...base, poll: ['Tacos'], requestId: newRequestId() }))).toBe('invalid_input');
    expect(await code(host.postToFront({ ...base, poll: ['Tacos', 'tacos'], requestId: newRequestId() }))).toBe('invalid_input');
    expect(await code(host.postToFront({ ...base, flair: { cover: 'Not A Look' }, requestId: newRequestId() }))).toBe('invalid_input');
    const plain = await host.postToFront({ ...base, headline: 'Plain', requestId: newRequestId() });
    const posts = (await guest.getFront(club)).posts;
    const post = posts.find((p) => p.id === id)!;
    expect(post.flair).toEqual({ sticker: '🍕', cover: 'sunset' });
    expect(post.poll!.options.map((o) => [o.text, o.votes])).toEqual([['Tacos', []], ['Pizza', []]]);
    expect(posts.find((p) => p.id === plain)).toMatchObject({ flair: null, poll: null });
  });

  it('gives each member one vote that can move or be taken back', async () => {
    const find = async (who: typeof host) => (await who.getFront(club)).posts.find((p) => p.title === 'Dinner?')!.poll!.options;
    const [tacos, pizza] = await find(host);
    await guest.voteInPoll(tacos!.id);
    await guest.voteInPoll(pizza!.id);
    expect((await find(host)).map((o) => o.votes)).toEqual([[], [uid(2)]]);
    await guest.voteInPoll(tacos!.id, false);
    expect((await find(host)).map((o) => o.votes)).toEqual([[], [uid(2)]]);
    await guest.voteInPoll(pizza!.id, false);
    expect((await find(host)).map((o) => o.votes)).toEqual([[], []]);
    expect(await code(outsider.voteInPoll(tacos!.id))).toBe('not_found');
    expect(await code(guest.voteInPoll('nope'))).toBe('invalid_input');
  });

  it('replies with a recommendation that is saved once and shown on the reply', async () => {
    const post = (await host.getFront(club)).posts.find((p) => p.title === 'Plain')!;
    const input = { postId: post.id, body: 'Try this', requestId: newRequestId(), rec: { thing: 'Hot Ones', list: 'Shows', score: 4 } };
    const reply = await guest.replyWithRec(input);
    expect((await guest.replyWithRec(input)).id).toBe(reply.id);
    expect(await code(guest.replyWithRec({ ...input, requestId: newRequestId(), rec: { ...input.rec, score: 9 } }))).toBe('invalid_input');
    expect(await code(outsider.replyWithRec({ ...input, requestId: newRequestId() }))).toBe('not_found');
    const shown = (await host.getFront(club)).posts.find((p) => p.id === post.id)!.replies;
    expect(shown).toMatchObject([{ id: reply.id, text: 'Try this', rec: { title: 'Hot Ones', list: 'Shows', n: 4 } }]);
    expect((await host.getFront(club)).things.filter((t) => t.title === 'Hot Ones')).toHaveLength(1);
  });
});
