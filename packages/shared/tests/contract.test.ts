import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { PGlite } from '@electric-sql/pglite';
import { setupDb } from '../../../tools/pglite-db.cjs';
import { BubbleError, createApi, newRequestId, toBubbleError, type RpcClient } from '../src';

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
});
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
    expect((await bob.getAccount()).invitations[0]?.fromLink).toBeNull();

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
