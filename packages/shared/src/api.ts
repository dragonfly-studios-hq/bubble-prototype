import { z } from 'zod';
import { BubbleError, toBubbleError } from './errors';
import * as s from './schemas';

type RpcResult = PromiseLike<{ data: unknown; error: unknown }>;
/** Any Supabase client satisfies this, so the package does not depend on a client version. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type RpcClient = { rpc: (fn: any, args?: any) => RpcResult };

function parseInput<T extends z.ZodType>(schema: T, value: unknown): z.output<T> {
  const result = schema.safeParse(value);
  if (!result.success) throw new BubbleError('invalid_input', result.error.issues[0]?.message ?? 'Check your input.');
  return result.data;
}

export function createApi(client: RpcClient) {
  async function call<T extends z.ZodType>(fn: string, args: Record<string, unknown>, output: T): Promise<z.output<T>> {
    let response;
    try {
      response = await client.rpc(fn, args);
    } catch (error) {
      throw toBubbleError(error);
    }
    if (response.error) throw toBubbleError(response.error);
    const parsed = output.safeParse(response.data);
    if (!parsed.success) throw new BubbleError('invalid_response', `Unexpected response from ${fn}.`);
    return parsed.data;
  }
  const done = z.null().or(z.undefined());

  return {
    getAccount: (inviteToken?: string) =>
      call('get_account', { p_invite_token: inviteToken ?? null }, s.account),
    saveProfile: async (name: string) => {
      await call('save_profile', { p_name: parseInput(s.displayName, name) }, done);
    },
    getProfile: async (userId: string) => call('get_profile', { p_user: parseInput(z.guid(), userId) }, s.profile),

    /** Pass the same requestId when retrying the same attempt; the server then returns the original bubble. */
    createBubble: async (input: s.CreateBubbleInput) => {
      const v = parseInput(s.createBubbleInput, input);
      return call('create_bubble', { p_name: v.name, p_description: v.description, p_request: v.requestId }, s.bubbleRef);
    },
    closeBubble: async (bubbleId: string) => {
      await call('close_bubble', { p_bubble: bubbleId }, done);
    },

    createInvite: async (bubbleId: string, address: string) =>
      call('create_invite', { p_bubble: bubbleId, p_email: parseInput(s.email, address) }, s.issuedInvitation),
    revokeInvite: async (invitationId: string) => {
      await call('revoke_invite', { p_invitation: invitationId }, done);
    },
    declineInvite: async (invitationId: string) => {
      await call('decline_invite', { p_invitation: invitationId }, done);
    },
    acceptInvite: async (input: s.AcceptInviteInput) => {
      const v = parseInput(s.acceptInviteInput, input);
      return call(
        'accept_invite',
        { p_token: 'token' in v ? v.token : null, p_invitation: 'invitationId' in v ? v.invitationId : null },
        s.bubbleRef,
      );
    },

    refer: async (bubbleId: string, address: string) =>
      call('refer', { p_bubble: bubbleId, p_email: parseInput(s.email, address) }, s.referralPending),
    reviewReferral: async (referralId: string, choice: z.infer<typeof s.decision>) =>
      call('review_referral', { p_referral: referralId, p_decision: parseInput(s.decision, choice) }, s.referralReview),

    setMemberRole: async (bubbleId: string, userId: string, newRole: s.Role) => {
      await call('set_member_role', { p_bubble: bubbleId, p_user: userId, p_role: parseInput(s.role, newRole) }, done);
    },
    leaveBubble: async (bubbleId: string, successorId?: string) => {
      await call('leave_bubble', { p_bubble: bubbleId, p_successor: successorId ?? null }, done);
    },
    removeMember: async (bubbleId: string, userId: string) => {
      await call('remove_member', { p_bubble: bubbleId, p_user: userId }, done);
    },
  };
}

export type BubbleApi = ReturnType<typeof createApi>;
