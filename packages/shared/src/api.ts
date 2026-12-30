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
  const gameDay = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use a date like 2027-03-01.');
  const createGameInput = z.object({
    bubbleId: z.guid(),
    kind: z.enum(['checkin', 'question']),
    title: z.string().trim().min(1, 'Name the game.').max(60, 'Use up to 60 characters for the name.'),
    theme: z.string().trim().max(40, 'Use up to 40 characters for the theme.').nullish(),
    activity: z.string().trim().max(80, 'Use up to 80 characters for the activity.').nullish(),
    unit: z.string().trim().max(20, 'Use up to 20 characters for the unit.').nullish(),
    startsOn: gameDay,
    weeks: z.union([z.literal(1), z.literal(2), z.literal(4)], { message: 'Choose 1, 2 or 4 weeks.' }),
    today: gameDay,
    requestId: z.guid(),
  });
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
    /** Someone's page, or your own. */
    getPerson: async (userId: string) => call('get_person', { p_user: parseInput(z.guid(), userId) }, s.personPage),
    createBubble: async (input: s.CreateBubbleInput) => {
      const v = parseInput(s.createBubbleInput, input);
      return call('create_bubble', { p_name: v.name, p_description: v.description, p_request: v.requestId, p_vibe: v.vibe }, s.bubbleRef);
    },
    closeBubble: async (bubbleId: string) => {
      await call('close_bubble', { p_bubble: bubbleId }, done);
    },
    /** A host changes the name, description and vibe. */
    updateBubbleDetails: async (input: s.UpdateBubbleDetailsInput) => {
      const v = parseInput(s.updateBubbleDetailsInput, input);
      return call('update_bubble_details', { p_bubble: v.bubbleId, p_name: v.name, p_description: v.description, p_vibe: v.vibe }, s.bubbleDetails);
    },

    createInvite: async (bubbleId: string, address: string) =>
      call('create_invite', { p_bubble: bubbleId, p_email: parseInput(s.email, address) }, s.issuedInvitation),
    revokeInvite: async (invitationId: string) => {
      await call('revoke_invite', { p_invitation: invitationId }, done);
    },
    declineInvite: async (invitationId: string, reason?: string) => {
      const note = reason === undefined ? '' : parseInput(s.declineReason, reason);
      await call('decline_invite', { p_invitation: invitationId, p_reason: note === '' ? null : note }, done);
    },
    createInviteLink: async (bubbleId: string) => call('create_invite_link', { p_bubble: bubbleId }, s.issuedInvitation),
    /** Your connections a host can add to this bubble. */
    listInviteCandidates: async (bubbleId: string) =>
      call('list_invite_candidates', { p_bubble: parseInput(z.guid(), bubbleId) }, s.inviteCandidateList),
    /** Invites a connection. It appears in their Invitations; there is no link to share. */
    inviteConnection: async (bubbleId: string, userId: string) =>
      call('invite_connection', { p_bubble: parseInput(z.guid(), bubbleId), p_user: parseInput(z.guid(), userId) }, s.connectionInvitation),
    /** Opening a link claims it, so it appears in your invitations. */
    claimInviteLink: async (token: string) => call('claim_invite_link', { p_token: token }, s.invitationRef),
    /** Pasting a link joins straight away. */
    joinWithLink: async (token: string) => call('join_with_link', { p_token: token }, s.bubbleRef),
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
    transferHost: async (bubbleId: string, userId: string) => {
      await call('transfer_host', { p_bubble: bubbleId, p_user: userId }, done);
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
     *  An activity post carries `activity`; leave its rating out to just share it (kept out of history). */
    createPost: async (input: {
      bubbleId: string;
      kind: s.PostKind;
      body: string;
      requestId: string;
      activity?: s.ActivityInput;
      /** Ready uploads (see beginUpload and createMediaApi), in display order. A post with files may have no text. */
      mediaIds?: string[];
      /** The same id on each copy of a post shared into several bubbles, so Catch up shows them as one card. */
      crosspostId?: string | null;
    }) => {
      const isActivity = input.kind === 'activity';
      const activity = isActivity ? parseInput(s.activityInput, input.activity) : null;
      if (!isActivity && input.activity) throw new BubbleError('invalid_input', 'Choose a post type.');
      const mediaIds = parseInput(s.mediaIds, input.mediaIds ?? []);
      return call(
        'create_post',
        {
          p_bubble: input.bubbleId,
          p_kind: parseInput(s.postKind, input.kind),
          p_body: parseInput(isActivity || mediaIds.length > 0 ? s.activityComment : s.postBody, input.body),
          p_request: parseInput(s.requestId, input.requestId),
          p_activity_type: activity?.type ?? null,
          p_title: activity?.title ?? null,
          p_rating: activity?.rating ?? null,
          p_media: mediaIds,
          p_crosspost: input.crosspostId ? parseInput(z.guid(), input.crosspostId) : null,
          p_links: activity?.links ?? [],
          p_emoji: activity?.emoji ?? null,
        },
        s.post,
      );
    },
    /** Reserves a slot for one file. Upload to the returned path, then call finishUpload with the media id.
     *  Retrying with the same requestId returns the same reservation. */
    beginUpload: async (input: {
      bubbleId: string;
      contentType: s.MediaType;
      byteSize: number;
      durationMs?: number | null;
      width?: number | null;
      height?: number | null;
      requestId: string;
    }) =>
      call(
        'begin_upload',
        {
          p_bubble: input.bubbleId,
          p_content_type: parseInput(s.mediaType, input.contentType),
          p_byte_size: parseInput(byteSize, input.byteSize),
          p_duration_ms: input.durationMs ?? null,
          p_width: input.width ?? null,
          p_height: input.height ?? null,
          p_request: parseInput(s.requestId, input.requestId),
        },
        s.uploadReservation,
      ),
    getPost: async (postId: string) => call('get_post', { p_post: postId }, s.postThread),
    /** version is the one the editor loaded; a newer version on the server raises version_conflict.
     *  Plain posts can't be emptied; the server enforces that, activity comments may be empty. */
    editPost: async (postId: string, body: string, version: number) =>
      call('edit_post', { p_post: postId, p_body: parseInput(s.activityComment, body), p_version: version }, s.post),
    /** Adds, changes (or with null clears) the author's star rating on an activity post. */
    setRating: async (postId: string, rating: number | null, version: number) =>
      call(
        'set_rating',
        { p_post: postId, p_rating: rating === null ? null : parseInput(s.rating, rating), p_version: version },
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
    /** Exactly one of target.postId / target.replyId / target.messageId. Returns the target's updated reaction counts. */
    setReaction: async (target: { postId: string } | { replyId: string } | { messageId: string }, reaction: s.ReactionKey, on: boolean) =>
      call(
        'set_reaction',
        {
          p_post: 'postId' in target ? target.postId : null,
          p_reply: 'replyId' in target ? target.replyId : null,
          p_reaction: parseInput(s.reactionKey, reaction),
          p_on: on,
          p_message: 'messageId' in target ? target.messageId : null,
        },
        s.reactions,
      ),

    /** Pass the same requestId when retrying the same form; the server then returns the original gathering.
     *  With a `repeat` every gathering of the series is created at once; this returns the first. */
    createEvent: async (input: s.CreateEventInput) => {
      const v = parseInput(s.createEventInput, input);
      return call(
        'create_event',
        {
          p_bubble: v.bubbleId,
          p_title: v.title,
          p_location_kind: v.locationKind,
          p_time_zone: v.timeZone,
          p_time: v.time,
          p_dates: v.dates,
          p_request: v.requestId,
          p_note: v.note,
          p_place: v.place || null,
          p_link: v.link || null,
          p_duration_minutes: v.durationMinutes ?? null,
          p_repeat: v.repeat ?? null,
          p_count: v.count ?? null,
          p_choices: v.choices,
          p_places: v.places,
          p_poll_closes: v.pollCloses ?? null,
          p_reminder: v.reminderMinutes,
          p_cover: v.coverId ?? null,
          p_description: v.description,
          p_times: v.times ?? null,
          p_durations: v.durations ?? null,
          p_place_lat: v.placeCoord?.lat ?? null,
          p_place_lng: v.placeCoord?.lng ?? null,
          p_places_lat: v.placeCoords ? v.placeCoords.map((c) => c?.lat ?? null) : null,
          p_places_lng: v.placeCoords ? v.placeCoords.map((c) => c?.lng ?? null) : null,
        },
        s.eventDetail,
      );
    },
    getEvent: async (eventId: string) => call('get_event', { p_event: eventId }, s.eventDetail),
    /** Upcoming is soonest first; proposed and past are newest first. Pass the previous page's nextCursor to continue. */
    listEvents: async (
      bubbleId: string,
      scope: s.EventScope,
      options: { after?: s.EventCursor | null; limit?: number } = {},
    ) =>
      call(
        'list_events',
        {
          p_bubble: bubbleId,
          p_scope: parseInput(s.eventScope, scope),
          p_after_at: options.after?.at ?? null,
          p_after_id: options.after?.id ?? null,
          p_limit: parseInput(s.feedLimit.default(20), options.limit),
        },
        s.eventPage,
      ),
    /** Confirmed gatherings that aren't over, across all your bubbles, soonest first. `total` is the count in all. */
    listUpcomingPlans: async (options: { after?: s.EventCursor | null; limit?: number } = {}) =>
      call(
        'list_upcoming_plans',
        {
          p_after_at: options.after?.at ?? null,
          p_after_id: options.after?.id ?? null,
          p_limit: parseInput(s.feedLimit.default(20), options.limit),
        },
        s.planPage,
      ),
    /** Everything new across your bubbles and conversations since you joined, newest first: posts (shared posts
     *  once), gatherings, and the latest private message from each person. */
    listCatchUp: async (options: { before?: s.CatchUpCursor | null; limit?: number } = {}) =>
      call(
        'list_catch_up',
        {
          p_before_at: options.before?.at ?? null,
          p_before_id: options.before?.id ?? null,
          p_limit: parseInput(s.feedLimit.default(20), options.limit),
        },
        s.catchUpPage,
      ),
    /** For each of your bubbles: what is new since you last opened it, and its latest activity. */
    listBubbleActivity: async () => call('list_bubble_activity', {}, z.array(s.bubbleActivity)),
    /** Marks one bubble seen as of now; opening a bubble does this. */
    markBubbleSeen: async (bubbleId: string) => {
      await call('mark_bubble_seen', { p_bubble: bubbleId }, done);
    },
    /** Hosts choose how a bubble looks for everyone in it. */
    setBubbleLook: async (input: s.BubbleLookInput) => {
      const v = parseInput(s.bubbleLookInput, input);
      return call(
        'set_bubble_look',
        { p_bubble: v.bubbleId, p_theme: v.theme, p_name_style: v.nameStyle, p_grain: v.grain, p_cover: v.cover, p_photo: v.photoId ?? null, p_backdrop: v.backdrop },
        s.bubbleLook,
      );
    },
    /** A bubble's group chat, newest first: what was said since you joined. */
    getChat: async (bubbleId: string, options: { before?: number | null; limit?: number } = {}) =>
      call(
        'get_chat',
        { p_bubble: parseInput(z.guid(), bubbleId), p_before: options.before ?? null, p_limit: parseInput(s.chatLimit.default(40), options.limit) },
        s.chatPage,
      ),
    /** Text and/or ready files (see beginUpload). Retrying with the same requestId sends once. */
    /** Puts a card in the chat: something you did. Pass the same requestId when retrying. */
    shareUpdate: async (input: { bubbleId: string; type: s.ActivityType; title: string; body: string; rating: number | null; mediaIds: string[]; requestId: string }) =>
      call(
        'share_update',
        {
          p_bubble: parseInput(z.guid(), input.bubbleId),
          p_request: parseInput(s.requestId, input.requestId),
          p_type: parseInput(s.activityType, input.type),
          p_title: parseInput(s.activityTitle, input.title),
          p_body: parseInput(s.activityComment, input.body),
          p_rating: input.rating === null ? null : parseInput(s.rating, input.rating),
          p_media: parseInput(s.mediaIds, input.mediaIds),
        },
        s.chatMessage,
      ),
    /** Shares your own card with another of your bubbles. Its photos have to be uploaded there first. */
    copyUpdate: async (input: { postId: string; bubbleId: string; mediaIds: string[]; requestId: string }) =>
      call(
        'share_update',
        {
          p_bubble: parseInput(z.guid(), input.bubbleId),
          p_request: parseInput(s.requestId, input.requestId),
          p_media: parseInput(s.mediaIds, input.mediaIds),
          p_from: parseInput(z.guid(), input.postId),
        },
        s.chatMessage,
      ),
    sendChat: async (input: { bubbleId: string; body: string; mediaIds?: string[]; replyToId?: string | null; requestId: string }) => {
      const mediaIds = parseInput(s.dmMediaIds, input.mediaIds ?? []);
      return call(
        'send_chat',
        {
          p_bubble: parseInput(z.guid(), input.bubbleId),
          p_body: parseInput(mediaIds.length > 0 ? s.dmOptionalBody : s.dmBody, input.body),
          p_request: parseInput(s.requestId, input.requestId),
          p_reply_to: input.replyToId ? parseInput(z.guid(), input.replyToId) : null,
          p_media: mediaIds,
        },
        s.chatMessage,
      );
    },
    /** Marks everything up to `seq` as read. Never moves backwards. Returns how many are still unread. */
    /** A message and everything answered to it, from any message in the thread. */
    getThread: async (messageId: string) => call('get_thread', { p_message: parseInput(z.guid(), messageId) }, s.chatThread),
    listSuggestions: async (bubbleId: string) => call('list_suggestions', { p_bubble: parseInput(z.guid(), bubbleId) }, s.suggestions),
    suggestFriend: async (input: { bubbleId: string; name: string; why: string; requestId: string }) =>
      call(
        'suggest_friend',
        { p_bubble: input.bubbleId, p_name: parseInput(s.friendName, input.name), p_why: parseInput(s.friendWhy, input.why), p_request: parseInput(s.requestId, input.requestId) },
        s.suggestions,
      ),
    /** The link for a friend a host said yes to. Each call makes a new one and ends the last. */
    friendLink: async (suggestionId: string) => call('friend_link', { p_referral: parseInput(z.guid(), suggestionId) }, s.issuedInvitation),
    setBirthday: async (birthday: s.Birthday | null) =>
      call('set_birthday', { p_month: (birthday?.month ?? null) as number, p_day: (birthday?.day ?? null) as number }, s.birthday.nullable()),
    listNudges: async () => call('list_nudges', {}, s.nudges),
    setNudge: async (input: { words: string; at: string; requestId: string }) =>
      call('set_nudge', { p_words: parseInput(s.nudgeWords, input.words), p_at: input.at, p_request: parseInput(s.requestId, input.requestId) }, s.nudges),
    removeNudge: async (nudgeId: string) => call('remove_nudge', { p_nudge: parseInput(z.guid(), nudgeId) }, s.nudges),
    markChatRead: async (bubbleId: string, seq: number) =>
      call('mark_chat_read', { p_bubble: parseInput(z.guid(), bubbleId), p_seq: parseInput(z.number().int().min(0), seq) }, s.unreadCount),
    /** The author or a bubble admin. */
    deleteChatMessage: async (messageId: string) => {
      await call('delete_chat_message', { p_message: parseInput(z.guid(), messageId) }, done);
    },
    setChatReaction: async (messageId: string, reaction: s.ChatReactionKey, on: boolean) =>
      call('set_chat_reaction', { p_message: parseInput(z.guid(), messageId), p_reaction: parseInput(s.chatReactionKey, reaction), p_on: on }, s.reactions),
    /** Everything on a bubble's List, best first in each part. */
    getList: async (bubbleId: string) => call('get_list', { p_bubble: parseInput(z.guid(), bubbleId) }, s.listItems),
    /** Retrying with the same requestId adds it once. */
    addListItem: async (input: { bubbleId: string; category: s.ListCategory; title: string; requestId: string }) =>
      call(
        'add_list_item',
        {
          p_bubble: parseInput(z.guid(), input.bubbleId),
          p_category: parseInput(s.listCategory, input.category),
          p_title: parseInput(s.listTitle, input.title),
          p_request: parseInput(s.requestId, input.requestId),
        },
        s.listItem,
      ),
    /** Whoever added it, or a bubble admin. */
    removeListItem: async (itemId: string) => {
      await call('remove_list_item', { p_item: parseInput(z.guid(), itemId) }, done);
    },
    /** Two things you haven't chosen between yet, or null. `itemId` keeps one of them fixed; `skip` leaves things out. */
    nextListPair: async (bubbleId: string, category: s.ListCategory, options: { itemId?: string | null; skip?: string[] } = {}) =>
      call(
        'next_list_pair',
        {
          p_bubble: parseInput(z.guid(), bubbleId),
          p_category: parseInput(s.listCategory, category),
          p_item: options.itemId ?? null,
          p_skip: parseInput(z.array(z.guid()), options.skip ?? []),
        },
        s.listPair,
      ),
    /** Says which of two is better. A later pick for the same two replaces it. */
    pickListItem: async (winnerId: string, loserId: string) => {
      await call('pick_list_item', { p_winner: parseInput(z.guid(), winnerId), p_loser: parseInput(z.guid(), loserId) }, done);
    },
    /** Today's question in each of your bubbles, or in just one. The zone sets a bubble's day the first time anyone asks. */
    listQuestions: async (zone: string | null, bubbleId?: string) =>
      call('list_questions', { p_zone: zone, p_bubble: bubbleId ? parseInput(z.guid(), bubbleId) : null }, s.questions),
    /** Earlier questions, newest first. Pass the last one's day for more. */
    listPastQuestions: async (bubbleId: string, options: { before?: string; limit?: number } = {}) =>
      call(
        'list_past_questions',
        { p_bubble: parseInput(z.guid(), bubbleId), p_before: options.before ?? null, p_limit: options.limit ?? 20 },
        s.questions,
      ),
    /** `key` is one of the question's options. The first answer stands. */
    answerQuestion: async (questionId: string, key: string) =>
      call('answer_question', { p_question: parseInput(z.guid(), questionId), p_key: key }, s.question),
    writeQuestion: async (input: s.WriteQuestionInput) => {
      const v = parseInput(s.writeQuestionInput, input);
      const [a, b] = v.kind === 'either' ? [v.a, v.b] : [null, null];
      return call(
        'write_question',
        { p_bubble: v.bubbleId, p_kind: v.kind, p_prompt: v.prompt, p_request: v.requestId, p_option_a: a, p_option_b: b },
        s.writtenQuestion,
      );
    },
    /** Whoever wrote it, or a bubble admin. */
    removeQuestion: async (questionId: string) => {
      await call('remove_question', { p_question: parseInput(z.guid(), questionId) }, done);
    },
    /** Each section holds at most `limit` items (1–10). `actionCount` is the number of actions in all. */
    getHome: async (limit = 5) => call('get_home', { p_limit: parseInput(s.homeLimit, limit) }, s.home),
    /** Your conversations, newest first, with the total of unread messages. */
    listDms: async (options: { before?: s.DmListCursor | null; limit?: number } = {}) =>
      call(
        'list_dms',
        {
          p_before_at: options.before?.createdAt ?? null,
          p_before_id: options.before?.id ?? null,
          p_limit: parseInput(s.dmLimit.default(20), options.limit),
        },
        s.dmList,
      ),
    /** Messages newest first. The thread id is null until the first message is sent. */
    getDm: async (userId: string, options: { before?: number | null; limit?: number } = {}) =>
      call(
        'get_dm',
        {
          p_user: parseInput(z.guid(), userId),
          p_before: options.before ?? null,
          p_limit: parseInput(s.dmLimit.default(30), options.limit),
        },
        s.dmConversation,
      ),
    /** Text and/or ready files (see beginDmUpload). Retrying with the same requestId sends once.
     *  `source` marks a private reply to a post, a reply or a chat message. */
    sendDm: async (input: {
      recipientId: string;
      body: string;
      mediaIds?: string[];
      source?: { postId?: string | null; replyId?: string | null; chatId?: string | null } | null;
      requestId: string;
    }) => {
      const mediaIds = parseInput(s.dmMediaIds, input.mediaIds ?? []);
      const source = parseInput(s.dmSourceInput.nullish(), input.source);
      return call(
        'send_dm',
        {
          p_recipient: parseInput(z.guid(), input.recipientId),
          p_body: parseInput(mediaIds.length > 0 ? s.dmOptionalBody : s.dmBody, input.body),
          p_request: parseInput(s.requestId, input.requestId),
          p_source_post: source?.postId ?? null,
          p_source_reply: source?.replyId ?? null,
          p_source_chat: source?.chatId ?? null,
          p_media: mediaIds,
        },
        s.sentDm,
      );
    },
    /** Reserves a slot for a file in a conversation. Upload to the returned path, then call finishUpload. */
    beginDmUpload: async (input: {
      recipientId: string;
      contentType: s.MediaType;
      byteSize: number;
      durationMs?: number | null;
      width?: number | null;
      height?: number | null;
      requestId: string;
    }) =>
      call(
        'begin_dm_upload',
        {
          p_recipient: parseInput(z.guid(), input.recipientId),
          p_content_type: parseInput(s.mediaType, input.contentType),
          p_byte_size: parseInput(byteSize, input.byteSize),
          p_duration_ms: input.durationMs ?? null,
          p_width: input.width ?? null,
          p_height: input.height ?? null,
          p_request: parseInput(s.requestId, input.requestId),
        },
        s.uploadReservation,
      ),
    /** Marks everything up to `seq` as read. Never moves backwards. */
    markRead: async (threadId: string, seq: number) =>
      call(
        'mark_read',
        { p_thread: parseInput(z.guid(), threadId), p_seq: parseInput(z.number().int().min(0), seq) },
        s.readResult,
      ),
    setBlock: async (userId: string, blocked: boolean) =>
      call('set_block', { p_user: parseInput(z.guid(), userId), p_blocked: blocked }, s.blockResult),
    /** Quiets someone: their activity stops notifying you. They are not told, and nothing else changes. */
    setPersonMute: async (userId: string, muted: boolean) =>
      call('set_person_mute', { p_user: parseInput(z.guid(), userId), p_muted: muted }, s.personMuteResult),
    /** People you are connected to, through a shared bubble or an introduction. */
    listContacts: async (limit = 100) =>
      call('list_contacts', { p_limit: parseInput(s.contactLimit, limit) }, s.contactList),
    /** Your connections who could be introduced to this person. */
    listIntroductionCandidates: async (userId: string) =>
      call('list_introduction_candidates', { p_user: parseInput(z.guid(), userId) }, s.introductionCandidateList),
    /** Asks both people to connect, showing each of them why. A recent "no" is ignored without saying so. */
    introduce: async (userId: string, otherId: string, why: string) =>
      call(
        'introduce',
        { p_user: parseInput(z.guid(), userId), p_other: parseInput(z.guid(), otherId), p_why: parseInput(s.introductionWhy, why) },
        s.introductionResult,
      ),
    /** Introductions waiting for your answer. */
    listIntroductions: async () => call('list_introductions', {}, s.introductionList),
    /** Both people must accept before they are connected. */
    respondToIntroduction: async (introductionId: string, accept: boolean) =>
      call('respond_to_introduction', { p_introduction: parseInput(z.guid(), introductionId), p_accept: accept }, s.introductionAnswer),
    /** Ends a connection made by introduction. */
    removeConnection: async (userId: string) =>
      call('remove_connection', { p_user: parseInput(z.guid(), userId) }, s.removeConnectionResult),
    /** Newest first, with the unread count. Only notifications you can still act on are listed. */
    listNotifications: async (options: { before?: s.NotificationListCursor | null; limit?: number } = {}) =>
      call(
        'list_notifications',
        {
          p_before_at: options.before?.createdAt ?? null,
          p_before_id: options.before?.id ?? null,
          p_limit: parseInput(s.notificationLimit.default(30), options.limit),
        },
        s.notificationList,
      ),
    notificationCount: async () => call('notification_count', {}, s.unreadCount),
    /** Marks the given notifications, or all of them when none are given. Returns the new unread count. */
    markNotificationsRead: async (ids?: string[]) =>
      call('mark_notifications_read', { p_ids: ids ? parseInput(z.array(z.guid()).min(1).max(100), ids) : null }, s.unreadCount),
    /** Registers this phone for push alerts; a token follows whoever registered it last. */
    registerDevice: async (token: string) =>
      call('register_device', { p_token: parseInput(s.deviceToken, token), p_platform: 'ios' }, done),
    unregisterDevice: async (token: string) =>
      call('unregister_device', { p_token: parseInput(s.deviceToken, token) }, done),
    /** A bubble's titles, who holds them and how close everyone is. `zone` is this phone's, used only by a bubble that has none. */
    getTitles: async (bubbleId: string, zone: string | null) =>
      call('get_titles', { p_bubble: parseInput(z.guid(), bubbleId), p_zone: zone }, s.titlesPage),
    /** Hosts only. An empty name goes back to the usual one. */
    setTitle: async (bubbleId: string, key: s.TitleKey, name: string, active: boolean) =>
      call('set_title', { p_bubble: bubbleId, p_key: key, p_name: parseInput(s.titleName, name), p_active: active }, done),
    /** Turns a title down for yourself, or changes your mind. */
    passTitle: async (bubbleId: string, key: s.TitleKey, pass: boolean) =>
      call('pass_title', { p_bubble: bubbleId, p_key: key, p_pass: pass }, done),
    /** Sunday's results you haven't opened, across your bubbles. */
    listSundays: async (zone: string | null) => call('list_sundays', { p_zone: zone }, s.sundays),
    /** The latest results in one bubble, which counts as opening them. Null before the first. */
    getSunday: async (bubbleId: string, zone: string | null) =>
      call('get_sunday', { p_bubble: parseInput(z.guid(), bubbleId), p_zone: zone }, s.sunday.nullable()),
    /** Finished seasons, newest first. */
    listSeasons: async (bubbleId: string) => call('list_seasons', { p_bubble: parseInput(z.guid(), bubbleId) }, s.seasons),
    /** Newest first. */
    listLore: async (bubbleId: string, options: { before?: s.LoreCursor | null; limit?: number } = {}) =>
      call(
        'list_lore',
        { p_bubble: parseInput(z.guid(), bubbleId), p_before_at: options.before?.createdAt ?? null, p_before_id: options.before?.id ?? null, p_limit: options.limit ?? 20 },
        s.lorePage,
      ),
    /** Keeps a chat message for good. One that is already kept comes back as it is. */
    keepAsLore: async (messageId: string, context = '') =>
      call('keep_as_lore', { p_message: parseInput(z.guid(), messageId), p_context: parseInput(s.loreContext, context) }, s.lore),
    /** Writes down something that never made it into the chat. */
    writeLore: async (input: s.WriteLoreInput) => {
      const v = parseInput(s.writeLoreInput, input);
      return call('write_lore', { p_bubble: v.bubbleId, p_text: v.text, p_said_by: v.saidBy, p_context: v.context, p_request: v.requestId }, s.lore);
    },
    removeLore: async (loreId: string) => call('remove_lore', { p_lore: parseInput(z.guid(), loreId) }, done),

    /** Calls something in the chat. You are on yes, and it comes back as the message it became. */
    callBet: async (input: s.CallBetInput) => {
      const v = parseInput(s.callBetInput, input);
      return call('call_bet', { p_bubble: v.bubbleId, p_claim: v.claim, p_stake: v.stake, p_hours: v.hours, p_request: v.requestId }, s.chatMessage);
    },
    /** Picks a side, or none with null. */
    pickSide: async (messageId: string, side: s.BetSide | null) =>
      call('pick_side', { p_message: parseInput(z.guid(), messageId), p_side: side }, s.chatMessage),
    /** Says how a bet ended. It settles once the other side agrees. */
    settleBet: async (messageId: string, result: s.BetResult) =>
      call('settle_bet', { p_message: parseInput(z.guid(), messageId), p_result: result }, s.chatMessage),
    listBets: async (bubbleId: string) => call('list_bets', { p_bubble: parseInput(z.guid(), bubbleId) }, s.betList),

    getDown: async (bubbleId: string) => call('get_down', { p_bubble: parseInput(z.guid(), bubbleId) }, s.down),
    /** Says you are free tonight, or takes it back. Only people who are down too can tell. */
    setDown: async (bubbleId: string, on: boolean, zone: string | null) =>
      call('set_down', { p_bubble: parseInput(z.guid(), bubbleId), p_on: on, p_zone: zone }, s.down),

    listMerges: async () => call('list_merges', {}, s.merges),
    /** Hosts only. Asks a friend to bring one of their bubbles. */
    askMerge: async (input: s.AskMergeInput) => {
      const v = parseInput(s.askMergeInput, input);
      return call(
        'ask_merge',
        { p_bubble: v.bubbleId, p_user: v.userId, p_night: v.night, p_words: v.words, p_zone: v.timeZone, p_request: v.requestId },
        s.mergeRef,
      );
    },
    withdrawMerge: async (askId: string) => call('withdraw_merge', { p_ask: parseInput(z.guid(), askId) }, done),
    /** Says yes with the bubble you're bringing, or no with null. A yes returns the merged bubble. */
    answerMerge: async (askId: string, bubbleId: string | null) =>
      call('answer_merge', { p_ask: parseInput(z.guid(), askId), p_bubble: bubbleId }, s.bubbleRef.nullable()),
    joinMerge: async (mergeId: string, going: boolean) =>
      call('join_merge', { p_merge: parseInput(z.guid(), mergeId), p_going: going }, done),
    /** The photos and people of a merge that has popped. */
    getMerge: async (mergeId: string) => call('get_merge', { p_merge: parseInput(z.guid(), mergeId) }, s.mergeAfter),
    /** Stay in touch with someone, if they pick you too. */
    pickFromMerge: async (mergeId: string, userId: string, on: boolean) =>
      call('pick_from_merge', { p_merge: parseInput(z.guid(), mergeId), p_user: parseInput(z.guid(), userId), p_on: on }, s.mergePick),
    listPastMerges: async (bubbleId: string) => call('list_past_merges', { p_bubble: parseInput(z.guid(), bubbleId) }, s.pastMerges),
    /** Reports something somebody else wrote: a post, a message, or words anywhere in a bubble. Reporting the same thing again changes nothing. */
    report: async (target: s.ReportTarget, reason: s.ReportReason, detail?: string) => {
      const v = parseInput(s.reportTarget, target);
      if ('personId' in v) {
        return call(
          'report_person',
          { p_user: v.personId, p_reason: parseInput(s.reportReason, reason), p_detail: parseInput(s.reportDetail.optional(), detail) || null },
          s.reportReceipt,
        );
      }
      if ('words' in v) {
        return call(
          'report_words',
          {
            p_kind: v.words,
            p_id: v.id,
            p_author: 'authorId' in v ? v.authorId : null,
            p_reason: parseInput(s.reportReason, reason),
            p_detail: parseInput(s.reportDetail.optional(), detail) || null,
          },
          s.reportReceipt,
        );
      }
      if ('chatMessageId' in v) {
        return call(
          'report_chat_message',
          {
            p_message: v.chatMessageId,
            p_reason: parseInput(s.reportReason, reason),
            p_detail: parseInput(s.reportDetail.optional(), detail) || null,
          },
          s.reportReceipt,
        );
      }
      return call(
        'report_content',
        {
          p_post: 'postId' in v ? v.postId : null,
          p_reply: 'replyId' in v ? v.replyId : null,
          p_message: 'messageId' in v ? v.messageId : null,
          p_reason: parseInput(s.reportReason, reason),
          p_detail: parseInput(s.reportDetail.optional(), detail) || null,
        },
        s.reportReceipt,
      );
    },
    /** Open reports about anything in a bubble. Admins only. */
    listReports: async (bubbleId: string) => call('list_reports', { p_bubble: parseInput(z.guid(), bubbleId) }, s.reportList),
    /** `remove` deletes the content; `dismiss` keeps it. Either way every open report about it is closed. */
    resolveReport: async (reportId: string, action: s.ReportAction) => {
      await call('resolve_report', { p_report: parseInput(z.guid(), reportId), p_action: parseInput(s.reportAction, action) }, done);
    },
    listMutes: async () => call('list_mutes', {}, s.mutedBubbles),
    /** Returns every bubble you have muted. */
    setMute: async (bubbleId: string, muted: boolean) =>
      call('set_mute', { p_bubble: parseInput(z.guid(), bubbleId), p_muted: muted }, s.mutedBubbles),
    /** Mutes for 1–720 hours, or until you turn it back on when `hours` is null. */
    muteBubble: async (bubbleId: string, hours: number | null) =>
      call('mute_bubble', { p_bubble: parseInput(z.guid(), bubbleId), p_hours: parseInput(z.number().int().min(1).max(720).nullable(), hours) }, s.muteState),
    getMute: async (bubbleId: string) => call('get_mute', { p_bubble: parseInput(z.guid(), bubbleId) }, s.muteState),
    /** Cards Fizz posted in the last week, newest first: a member's birthday today. */
    listBubbleCards: async (bubbleId: string) => call('list_bubble_cards', { p_bubble: parseInput(z.guid(), bubbleId) }, s.fizzCards),
    /** Games this bubble runs, finished ones included. `today` is the phone's date (YYYY-MM-DD); it must be within a day of the server's. */
    listGames: async (bubbleId: string, today: string) =>
      call('list_games', { p_bubble: parseInput(z.guid(), bubbleId), p_today: parseInput(gameDay, today) }, s.games),
    /** Today's check-in or question for a game, the answers to past questions and, for hosts, the queue. */
    getRound: async (gameId: string, today: string) =>
      call('get_round', { p_game: parseInput(z.guid(), gameId), p_today: parseInput(gameDay, today) }, s.gameRound),
    /** Says whether you did it today; `amount` counts only when the game has a unit. Asking again today replaces your answer. */
    checkIn: async (gameId: string, done: boolean, amount: number | null, today: string) =>
      call(
        'check_in',
        { p_game: parseInput(z.guid(), gameId), p_done: done, p_amount: parseInput(z.number().min(0).max(100000).nullable(), amount), p_today: parseInput(gameDay, today) },
        s.gameRound,
      ),
    /** Answers today's question once; `choice` is the index of the option. */
    answerGameQuestion: async (questionId: string, choice: number, today: string) =>
      call(
        'answer_game_question',
        { p_question: parseInput(z.guid(), questionId), p_choice: parseInput(z.number().int().min(0).max(5), choice), p_today: parseInput(gameDay, today) },
        s.gameRound,
      ),
    getLeaderboard: async (gameId: string, today: string) =>
      call('get_leaderboard', { p_game: parseInput(z.guid(), gameId), p_today: parseInput(gameDay, today) }, s.leaderboard),
    /** Hosts and co-hosts only. Pass the same requestId when retrying so no second game is made. */
    createGame: async (input: {
      bubbleId: string;
      kind: 'checkin' | 'question';
      title: string;
      theme?: string | null;
      activity?: string | null;
      unit?: string | null;
      startsOn: string;
      weeks: 1 | 2 | 4;
      today: string;
      requestId: string;
    }) => {
      const v = parseInput(createGameInput, input);
      return call(
        'create_game',
        {
          p_bubble: v.bubbleId,
          p_kind: v.kind,
          p_title: v.title,
          p_theme: v.theme ?? null,
          p_activity: v.activity ?? null,
          p_unit: v.unit ?? null,
          p_starts_on: v.startsOn,
          p_weeks: v.weeks,
          p_today: v.today,
          p_request: v.requestId,
        },
        s.game,
      );
    },
    /** Hosts and co-hosts only. Scores stay and the winner card posts. */
    endGame: async (gameId: string) => call('end_game', { p_game: parseInput(z.guid(), gameId) }, s.game),
    /** Hosts and co-hosts only. Removes the game and its scores. */
    deleteGame: async (gameId: string) => {
      await call('delete_game', { p_game: parseInput(z.guid(), gameId) }, done);
    },
    /** Hosts and co-hosts only. Queued questions are asked before the bank's. */
    queueQuestion: async (gameId: string, question: string, options: string[], answer: number) =>
      call(
        'queue_question',
        {
          p_game: parseInput(z.guid(), gameId),
          p_question: parseInput(z.string().trim().min(1).max(200), question),
          p_options: parseInput(z.array(z.string().trim().min(1).max(80)).min(2).max(4), options),
          p_answer: parseInput(z.number().int().min(0).max(3), answer),
        },
        s.gameRound,
      ),
    /** Hosts and co-hosts only. Replaces today's question while nobody has answered it. */
    swapQuestion: async (gameId: string, today: string) =>
      call('swap_question', { p_game: parseInput(z.guid(), gameId), p_today: parseInput(gameDay, today) }, s.gameRound),
    /** Your pending request to delete your account, or null. */
    getAccountDeletion: async () => call('get_account_deletion', {}, s.accountDeletion),
    /** Starts a seven day grace period; asking again keeps the original date. */
    requestAccountDeletion: async () => {
      const result = await call('request_account_deletion', {}, s.accountDeletion);
      if (!result) throw new BubbleError('invalid_response', 'Unexpected response from request_account_deletion.');
      return result;
    },
    cancelAccountDeletion: async () => {
      await call('cancel_account_deletion', {}, done);
    },
    /** A new pin goes last. Returns the pins in order. */
    setPin: async (bubbleId: string, pinned: boolean) =>
      call('set_pin', { p_bubble: parseInput(z.guid(), bubbleId), p_pinned: pinned }, s.pinList),
    /** Must name exactly the bubbles that are pinned now. Returns the pins in the new order. */
    reorderPins: async (bubbleIds: string[]) =>
      call('reorder_pins', { p_bubbles: parseInput(z.array(z.guid()).max(s.MAX_PINS), bubbleIds) }, s.pinList),
    /** Confirmed gatherings only. A null response clears your answer. */
    setRsvp: async (eventId: string, response: s.RsvpResponse | null) =>
      call(
        'set_rsvp',
        { p_event: eventId, p_response: response === null ? null : parseInput(s.rsvpResponse, response) },
        s.eventDetail,
      ),
    /** Shares or takes back the keys to one get-together. Only whoever planned it can. */
    setCohost: async (eventId: string, userId: string, on: boolean) =>
      call('set_cohost', { p_event: eventId, p_user: userId, p_on: on }, s.eventDetail),
    /** The host's words to everyone coming. New words replace the last ones. */
    sayToGuests: async (eventId: string, words: string) =>
      call('say_to_guests', { p_event: eventId, p_words: parseInput(s.houseWords, words) }, s.eventDetail),
    addHouseNeed: async (eventId: string, title: string, requestId: string) =>
      call(
        'add_house_need',
        { p_event: eventId, p_title: parseInput(s.houseNeed, title), p_request: parseInput(s.requestId, requestId) },
        s.eventDetail,
      ),
    removeHouseNeed: async (needId: string) => call('remove_house_need', { p_need: needId }, s.eventDetail),
    /** "I've got it", or handing it back. */
    claimHouseNeed: async (needId: string, on: boolean) => call('claim_house_need', { p_need: needId, p_on: on }, s.eventDetail),
    /** From three hours before the start. Tells everyone coming, once. */
    openDoor: async (eventId: string, words = '') =>
      call('open_door', { p_event: eventId, p_words: words.trim() ? parseInput(s.houseWords, words) : null }, s.eventDetail),
    /** Ends the night for everyone. */
    lastCall: async (eventId: string) => call('last_call', { p_event: eventId }, s.eventDetail),
    /** "I'm here". Only while the door is open. */
    arrive: async (eventId: string, here = true) => call('arrive', { p_event: eventId, p_here: here }, s.eventDetail),
    /** Something only the hosts will see, such as an allergy. An empty note takes it back. */
    setGuestNote: async (eventId: string, note: string) =>
      call('set_guest_note', { p_event: eventId, p_note: parseInput(s.guestNote, note) }, s.eventDetail),
    thankHost: async (eventId: string, note = '') =>
      call('thank_host', { p_event: eventId, p_note: parseInput(s.thanksNote, note) }, s.eventDetail),
    listHosted: async (limit = 10) => call('list_hosted', { p_limit: limit }, s.hosted),
    /** A choice poll keeps one vote per member (voting again moves it); a date poll lets you back several dates. */
    vote: async (optionId: string, on = true) => call('vote', { p_option: optionId, p_on: on }, s.eventDetail),
    /** The organizer or a bubble admin picks the winner of the date poll or the place poll, at any time, whatever the
     *  votes say; that is how a tie or an unfinished poll is settled. */
    finalizeEvent: async (eventId: string, optionId: string, version: number) =>
      call('finalize_event', { p_event: eventId, p_option: optionId, p_version: version }, s.eventDetail),
    /** Changes this gathering only. version is the one the editor loaded. */
    editEvent: async (input: s.EditEventInput) => {
      const v = parseInput(s.editEventInput, input);
      return call(
        'edit_event',
        {
          p_event: v.eventId,
          p_title: v.title,
          p_note: v.note,
          p_location_kind: v.locationKind,
          p_place: v.place || null,
          p_link: v.link || null,
          p_date: v.date ?? null,
          p_time: v.time ?? null,
          p_duration_minutes: v.durationMinutes ?? null,
          p_version: v.version,
          p_place_lat: v.placeCoord?.lat ?? null,
          p_place_lng: v.placeCoord?.lng ?? null,
        },
        s.eventDetail,
      );
    },
    /** The edit form: the plan's whole list of dates and places, which of them is selected, and whether to send the poll
     *  again. Options named by id keep their votes; options left out are deleted with theirs. */
    editPlan: async (input: s.EditPlanInput) => {
      const v = parseInput(s.editPlanInput, input);
      return call(
        'edit_plan',
        {
          p_event: v.eventId,
          p_version: v.version,
          p_title: v.title,
          p_note: v.note,
          p_location_kind: v.locationKind,
          p_link: v.link || null,
          p_dates: v.dates.map((d) => d.date),
          p_times: v.dates.map((d) => d.time),
          p_durations: v.dates.map((d) => d.durationMinutes ?? null),
          p_date_ids: v.dates.map((d) => d.id ?? null),
          p_date_selected: v.dateSelected == null ? null : v.dateSelected + 1,
          p_places: v.places.map((p) => p.label),
          p_places_lat: v.places.map((p) => p.coord?.lat ?? null),
          p_places_lng: v.places.map((p) => p.coord?.lng ?? null),
          p_place_ids: v.places.map((p) => p.id ?? null),
          p_place_selected: v.placeSelected == null ? null : v.placeSelected + 1,
          p_resend_dates: v.resendDates,
          p_resend_places: v.resendPlaces,
          p_poll_closes: v.pollCloses ?? null,
        },
        s.eventDetail,
      );
    },
    /** With following, this gathering and every later one in its series are cancelled. */
    cancelEvent: async (eventId: string, version: number, following = false) =>
      call('cancel_event', { p_event: eventId, p_version: version, p_following: following }, s.eventDetail),
    /** Adds ready uploads (see beginUpload) to a gathering: up to 20 at a time, 200 in all. */
    addEventMedia: async (input: { eventId: string; mediaIds: string[]; requestId: string }) =>
      call(
        'add_event_media',
        {
          p_event: input.eventId,
          p_media: parseInput(s.eventMediaIds, input.mediaIds),
          p_request: parseInput(s.requestId, input.requestId),
        },
        s.eventDetail,
      ),
    /** The uploader, the organizer or a bubble admin can remove a picture. */
    removeEventMedia: async (mediaId: string) => call('remove_event_media', { p_media: mediaId }, s.eventDetail),
    /** Everything on a bubble's own page. */
    getFront: async (bubbleId: string) => call('get_front', { p_bubble: parseInput(z.guid(), bubbleId) }, s.front),
    /** For the main page: the latest from all your bubbles, and photos from a while ago. */
    getFrontCards: async () => call('get_front_cards', {}, s.frontCards),
    /** Any post. With `rec` it also gives one to five bubbles to a thing, on a list or on none; `ask` lets people say they can help, and `tags` tells the people it names. Pass the same requestId when retrying. Returns the post's id. */
    postToFront: async (input: { bubbleId: string; headline: string; body: string; mediaIds: string[]; rec?: { thing: string; list: string; score: number } | null; ask?: boolean; tags?: { userId: string; said: string }[]; requestId: string }) =>
      call(
        'post_to_front',
        {
          p_bubble: parseInput(z.guid(), input.bubbleId),
          p_headline: parseInput(s.headline, input.headline),
          p_body: input.body,
          p_request: parseInput(s.requestId, input.requestId),
          p_media: parseInput(z.array(z.guid()).max(s.FRONT_PHOTOS), input.mediaIds),
          ...(input.rec ? { p_thing: input.rec.thing, p_list: input.rec.list, p_score: input.rec.score } : {}),
          ...(input.ask ? { p_ask: true } : {}),
          ...(input.tags?.length ? { p_tags: input.tags } : {}),
        },
        z.guid(),
      ),
    scoreThing: async (thingId: string, score: number, words: string) =>
      call('score_thing', { p_thing: parseInput(z.guid(), thingId), p_score: score, p_words: words }, done),
    /** Says you can help with what a post asks for, or takes it back. */
    offerHelp: async (postId: string, on: boolean) => call('offer_help', { p_post: parseInput(z.guid(), postId), p_on: on }, done),
    /** Moves something you added to another list, or off all of them with an empty name. */
    setThingList: async (thingId: string, list: string) => call('set_thing_list', { p_thing: parseInput(z.guid(), thingId), p_list: list }, done),
    wantThing: async (thingId: string, on: boolean) => call('want_thing', { p_thing: parseInput(z.guid(), thingId), p_on: on }, done),
    /** An album for something that was never a plan here. Returns its id, which works like any gathering's. */
    startAlbum: async (input: { bubbleId: string; title: string; timeZone: string; requestId: string }) =>
      call('start_album', { p_bubble: parseInput(z.guid(), input.bubbleId), p_title: input.title, p_time_zone: input.timeZone, p_request: parseInput(s.requestId, input.requestId) }, z.guid()),
    /** Every night with photos in it, newest first, and recent ones still waiting for their first. */
    listAlbums: async (bubbleId: string) => call('list_albums', { p_bubble: parseInput(z.guid(), bubbleId) }, s.albumCards),
    getAlbum: async (eventId: string) => call('get_album', { p_event: parseInput(z.guid(), eventId) }, s.album),
    /** Your photo of the night. Choosing another one moves it. */
    pickPhoto: async (mediaId: string, on: boolean) => call('pick_photo', { p_media: parseInput(z.guid(), mediaId), p_on: on }, s.album),
  };
}

export type BubbleApi = ReturnType<typeof createApi>;

const byteSize = z.number().int().min(1, 'Choose a file up to 20 MB.').max(s.MEDIA_LIMITS.maxBytes, 'Choose a file up to 20 MB.');
const BUCKET = 'bubble-media';
/** Signed URLs live this long; keep them out of long-lived caches and refresh on demand. */
export const SIGNED_URL_SECONDS = 60;

/** The parts of a Supabase client used for files, so the package does not depend on a client version. */
export type MediaClient = {
  storage: {
    from: (bucket: string) => {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      upload: (path: string, body: any, options: { contentType: string; upsert: boolean }) => PromiseLike<{ error: unknown }>;
      createSignedUrls: (
        paths: string[],
        expiresIn: number,
      ) => PromiseLike<{ data: { path: string | null; signedUrl: string | null }[] | null; error: unknown }>;
    };
  };
  functions: { invoke: (name: string, options: { body: Record<string, unknown> }) => PromiseLike<{ data: unknown; error: unknown }> };
};

// The Edge Function replies with { message } and a status; supabase-js hands back the raw Response as `context`.
async function functionError(error: unknown): Promise<BubbleError> {
  const context = (error as { context?: { status?: number; json?: () => Promise<unknown> } } | null)?.context;
  const body = (await context?.json?.().catch(() => null)) as { message?: string } | null;
  if (body?.message) {
    if (context?.status === 401) return new BubbleError('unauthenticated', body.message);
    if (context?.status === 422) return new BubbleError('invalid_input', body.message);
    if (context?.status === 404) return new BubbleError('not_found', body.message);
    return new BubbleError('network', body.message);
  }
  return toBubbleError(error);
}

/** Direct uploads and reading. Files never pass through the database: the client uploads to the reserved path,
 *  the finish-upload function checks the real bytes, and members read through short-lived signed URLs. */
export function createMediaApi(client: MediaClient) {
  const files = () => client.storage.from(BUCKET);
  return {
    /** Uploads to the path from beginUpload. Safe to repeat: a copy that already arrived counts as success. */
    uploadFile: async (path: string, body: unknown, contentType: s.MediaType) => {
      let response;
      try {
        response = await files().upload(path, body, { contentType: parseInput(s.mediaType, contentType), upsert: false });
      } catch (error) {
        throw toBubbleError(error);
      }
      const message = (response.error as { message?: string } | null)?.message;
      if (response.error && !/already exists|duplicate/i.test(message ?? '')) throw toBubbleError(response.error);
    },
    /** Asks the server to verify the uploaded file. A rejected file is deleted; reserve and upload a new one. */
    finishUpload: async (mediaId: string) => {
      let response;
      try {
        response = await client.functions.invoke('finish-upload', { body: { mediaId } });
      } catch (error) {
        throw toBubbleError(error);
      }
      if (response.error) throw await functionError(response.error);
      const parsed = finished.safeParse(response.data);
      if (!parsed.success) throw new BubbleError('invalid_response', 'Unexpected response from finish-upload.');
    },
    /** Maps each readable path to a signed URL valid for SIGNED_URL_SECONDS. Paths you cannot read are omitted. */
    signedUrls: async (paths: string[]): Promise<Record<string, string>> => {
      if (paths.length === 0) return {};
      let response;
      try {
        response = await files().createSignedUrls(paths, SIGNED_URL_SECONDS);
      } catch (error) {
        throw toBubbleError(error);
      }
      if (response.error || !response.data) throw toBubbleError(response.error);
      const urls: Record<string, string> = {};
      for (const item of response.data) if (item.path && item.signedUrl) urls[item.path] = item.signedUrl;
      return urls;
    },
  };
}

const finished = z.object({ mediaId: z.guid(), state: z.literal('ready') });
export type MediaApi = ReturnType<typeof createMediaApi>;

/** Looking up places to put on a map, through the place-search function. */
export function createPlaceApi(client: Pick<MediaClient, 'functions'>) {
  return {
    /** Up to 8 matches for a name or address, best first. */
    searchPlaces: async (query: string): Promise<s.PlaceResult[]> => {
      const text = parseInput(s.placeQuery, query);
      let response;
      try {
        response = await client.functions.invoke('place-search', { body: { query: text } });
      } catch (error) {
        throw toBubbleError(error);
      }
      if (response.error) throw await functionError(response.error);
      const parsed = s.placeSearchReply.safeParse(response.data);
      if (!parsed.success) throw new BubbleError('invalid_response', 'Unexpected response from place-search.');
      return parsed.data.results;
    },
  };
}
export type PlaceApi = ReturnType<typeof createPlaceApi>;

/** Looking up books for a title, through the book-search function (backed by Open Library). */
export function createBookApi(client: Pick<MediaClient, 'functions'>) {
  return {
    /** Up to 5 matches, best first, each with its Open Library page. */
    searchBooks: async (query: string): Promise<s.BookResult[]> => {
      const text = parseInput(s.bookQuery, query);
      let response;
      try {
        response = await client.functions.invoke('book-search', { body: { query: text } });
      } catch (error) {
        throw toBubbleError(error);
      }
      if (response.error) throw await functionError(response.error);
      const parsed = s.bookSearchReply.safeParse(response.data);
      if (!parsed.success) throw new BubbleError('invalid_response', 'Unexpected response from book-search.');
      return parsed.data.results;
    },
  };
}
export type BookApi = ReturnType<typeof createBookApi>;

/**
 * Help writing a plan, through the plan-assist function. Both calls resolve to null when the service isn't set up, so
 * the form can carry on without it. Real failures throw.
 */
export function createPlanAssistApi(client: Pick<MediaClient, 'functions'>) {
  async function invoke<T extends z.ZodType>(body: Record<string, unknown>, output: T): Promise<z.output<T>> {
    let response;
    try {
      response = await client.functions.invoke('plan-assist', { body });
    } catch (error) {
      throw toBubbleError(error);
    }
    if (response.error) throw await functionError(response.error);
    const parsed = output.safeParse(response.data);
    if (!parsed.success) throw new BubbleError('invalid_response', 'Unexpected response from plan-assist.');
    return parsed.data;
  }
  return {
    /** The details a description names: title, dates, places and so on. */
    autofill: async (description: string, today: string, timeZone: string): Promise<s.PlanAutofill | null> => {
      const reply = await invoke({ action: 'autofill', description, today, timeZone }, s.planAutofillReply);
      return reply.available ? reply.autofill : null;
    },
    /** What a message says someone did, as a card to check. Null when the helper is off or it doesn't say. */
    readUpdate: async (text: string): Promise<s.UpdateDraft | null> => {
      const reply = await invoke({ action: 'card', description: text }, s.updateDraftReply);
      return reply.available ? reply.card : null;
    },
    /** Three generated cover pictures, already stored and ready to choose as the plan's cover. */
    makeCovers: async (bubbleId: string, title: string, description: string): Promise<s.PlanCover[] | null> => {
      const reply = await invoke({ action: 'covers', bubbleId: parseInput(z.guid(), bubbleId), title, description }, s.planCoversReply);
      return reply.available ? reply.covers : null;
    },
  };
}
export type PlanAssistApi = ReturnType<typeof createPlanAssistApi>;

/** Reads a post while it is being written, through the read-post function. */
export function createPostReaderApi(client: Pick<MediaClient, 'functions'>) {
  return {
    /**
     * `available` is false until the service has a key. A null reading means there is nothing to offer.
     * `typing` says more words are coming. `quick` answers sooner and misses a little more.
     */
    read: async (input: { text: string; lists: string[]; things: string[]; people: string[]; typing?: boolean; quick?: boolean }): Promise<z.output<typeof s.postReadingReply>> => {
      let response;
      try {
        response = await client.functions.invoke('read-post', { body: input });
      } catch (error) {
        throw toBubbleError(error);
      }
      if (response.error) throw await functionError(response.error);
      const parsed = s.postReadingReply.safeParse(response.data);
      if (!parsed.success) throw new BubbleError('invalid_response', 'Unexpected response from read-post.');
      return parsed.data;
    },
  };
}
export type PostReaderApi = ReturnType<typeof createPostReaderApi>;

/** The agent, through the agent function. It only suggests a step; the app carries it out once the person agrees. */
export function createAgentApi(client: Pick<MediaClient, 'functions'>) {
  async function invoke(body: Record<string, unknown>) {
    let response;
    try {
      response = await client.functions.invoke('agent', { body });
    } catch (error) {
      throw toBubbleError(error);
    }
    if (response.error) throw await functionError(response.error);
    const parsed = s.agentReply.safeParse(response.data);
    if (!parsed.success) throw new BubbleError('invalid_response', 'Unexpected response from agent.');
    return parsed.data;
  }
  return {
    /** False until the service has a key and is switched on. */
    isOn: async () => (await invoke({ action: 'status' })).available,
    /** `can` says what this person may do here, so Fizz only suggests those steps. The server still checks when the step is carried out. */
    ask: async (input: { ask: string; today: string; now: string; plan: { title: string; date: string; time: string } | null; can?: { place?: boolean; game?: boolean } }) =>
      (await invoke(input)).step ?? null,
  };
}
export type AgentApi = ReturnType<typeof createAgentApi>;

/** AI-written questions for a question game, through the game-questions function. Only hosts and co-hosts get any. */
export function createGameQuestionsApi(client: Pick<MediaClient, 'functions'>) {
  async function invoke(body: Record<string, unknown>) {
    let response;
    try {
      response = await client.functions.invoke('game-questions', { body });
    } catch (error) {
      throw toBubbleError(error);
    }
    if (response.error) throw await functionError(response.error);
    const parsed = s.gameQuestionsReply.safeParse(response.data);
    if (!parsed.success) throw new BubbleError('invalid_response', 'Unexpected response from game-questions.');
    return parsed.data;
  }
  return {
    /** False until the service has a key and is switched on. */
    isOn: async () => (await invoke({ action: 'status' })).available,
    /** Queues a few new questions on the game's theme. Resolves to how many were added, or null when the service is off. */
    write: async (gameId: string): Promise<number | null> => {
      const reply = await invoke({ gameId: parseInput(z.guid(), gameId) });
      return reply.available ? (reply.added ?? 0) : null;
    },
  };
}
export type GameQuestionsApi = ReturnType<typeof createGameQuestionsApi>;
