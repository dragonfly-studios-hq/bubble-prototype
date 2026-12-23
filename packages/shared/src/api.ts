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

    /** Newest first. Pass the previous page's nextCursor to continue; a null nextCursor means the end. */
    listFeed: async (bubbleId: string, options: { before?: s.FeedCursor | null; limit?: number } = {}) =>
      call(
        'list_feed',
        {
          p_bubble: bubbleId,
          p_before_at: options.before?.createdAt ?? null,
          p_before_id: options.before?.id ?? null,
          p_limit: parseInput(s.feedLimit.default(20), options.limit),
        },
        s.feedPage,
      ),
    /** Pass the same requestId when retrying the same draft; the server then returns the original post.
     *  An activity post carries `activity`; leave its verdict out to just share it (kept out of history). */
    createPost: async (input: {
      bubbleId: string;
      kind: s.PostKind;
      body: string;
      requestId: string;
      activity?: s.ActivityInput;
    }) => {
      const isActivity = input.kind === 'activity';
      const activity = isActivity ? parseInput(s.activityInput, input.activity) : null;
      if (!isActivity && input.activity) throw new BubbleError('invalid_input', 'Choose a post type.');
      return call(
        'create_post',
        {
          p_bubble: input.bubbleId,
          p_kind: parseInput(s.postKind, input.kind),
          p_body: parseInput(isActivity ? s.activityComment : s.postBody, input.body),
          p_request: parseInput(s.requestId, input.requestId),
          p_activity_type: activity?.type ?? null,
          p_title: activity?.title ?? null,
          p_verdict: activity?.verdict ?? null,
        },
        s.post,
      );
    },
    getPost: async (postId: string) => call('get_post', { p_post: postId }, s.postThread),
    /** version is the one the editor loaded; a newer version on the server raises version_conflict.
     *  Plain posts can't be emptied; the server enforces that, activity comments may be empty. */
    editPost: async (postId: string, body: string, version: number) =>
      call('edit_post', { p_post: postId, p_body: parseInput(s.activityComment, body), p_version: version }, s.post),
    /** Adds, changes (or with null clears) the author's recommendation on an activity post. */
    setVerdict: async (postId: string, verdict: s.Verdict | null, version: number) =>
      call(
        'set_verdict',
        { p_post: postId, p_verdict: verdict === null ? null : parseInput(s.verdict, verdict), p_version: version },
        s.post,
      ),
    /** Recommendation history, newest first, optionally for one activity type. Same paging as listFeed. */
    listRecommendations: async (
      bubbleId: string,
      options: { type?: s.ActivityType | null; before?: s.FeedCursor | null; limit?: number } = {},
    ) =>
      call(
        'list_recommendations',
        {
          p_bubble: bubbleId,
          p_type: options.type ? parseInput(s.activityType, options.type) : null,
          p_before_at: options.before?.createdAt ?? null,
          p_before_id: options.before?.id ?? null,
          p_limit: parseInput(s.feedLimit.default(20), options.limit),
        },
        s.recommendationPage,
      ),
    deletePost: async (postId: string) => {
      await call('delete_post', { p_post: postId }, done);
    },
    addReply: async (input: { postId: string; parentId?: string | null; body: string; requestId: string }) =>
      call(
        'add_reply',
        {
          p_post: input.postId,
          p_parent: input.parentId ?? null,
          p_body: parseInput(s.replyBody, input.body),
          p_request: parseInput(s.requestId, input.requestId),
        },
        s.reply,
      ),
    deleteReply: async (replyId: string) => {
      await call('delete_reply', { p_reply: replyId }, done);
    },
    /** Exactly one of target.postId / target.replyId. Returns the target's updated reaction counts. */
    setReaction: async (target: { postId: string } | { replyId: string }, reaction: s.ReactionKey, on: boolean) =>
      call(
        'set_reaction',
        {
          p_post: 'postId' in target ? target.postId : null,
          p_reply: 'replyId' in target ? target.replyId : null,
          p_reaction: parseInput(s.reactionKey, reaction),
          p_on: on,
        },
        s.reactions,
      ),
  };
}

export type BubbleApi = ReturnType<typeof createApi>;
