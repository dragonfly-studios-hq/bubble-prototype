import { z } from 'zod';

const id = z.guid();
const text = (min: number, max: number, message: string) =>
  z.string().trim().min(min, message).max(max, message);

// Inputs mirror the server's rules so forms can fail fast; the server stays the authority.
export const displayName = text(1, 60, 'Use a display name of 1–60 characters.');
export const bubbleName = text(1, 60, 'Use a bubble name of 1–60 characters.');
export const bubbleDescription = z.string().max(280, 'Use a description of up to 280 characters.').default('');
export const email = z
  .string()
  .trim()
  .max(254, 'Enter a valid email address.')
  .regex(/^[^\s@]+@[^\s@]+\.[^\s@]+$/, 'Enter a valid email address.')
  .transform((v) => v.toLowerCase());
export const role = z.enum(['admin', 'member']);
export const decision = z.enum(['approve', 'decline']);
export const requestId = z.uuid('A request id is required.');

export const postKind = z.enum(['update', 'major_update', 'activity', 'plan']);
// Limits from the design: 4 files per post, 20 MB each after compression, 30 s videos. The server enforces them too.
export const MEDIA_LIMITS = { maxFiles: 4, maxBytes: 20 * 1024 * 1024, maxVideoMs: 30_000 } as const;
export const mediaType = z.enum(['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'video/mp4']);
export const mediaIds = z.array(z.guid()).max(MEDIA_LIMITS.maxFiles, 'Use up to 4 files in a post.');
export const activityType = z.enum([
  'ate', 'watched', 'read', 'went', 'made', 'bought', 'played', 'listened', 'tried', 'hiked', 'ran', 'live_music',
  // The composer's free-text titles: something you did, or a question you are asking.
  'did', 'ask',
]);
// The three-way verdict is derived from the stars on the server (4–5 high, 3 mixed, 1–2 skip).
export const verdict = z.enum(['highly_recommend', 'mixed', 'would_skip']);
export const rating = z.number().int().min(1, 'Choose 1 to 5 stars.').max(5, 'Choose 1 to 5 stars.');
export const reactionKey = z.enum(['like', 'love', 'laugh', 'wow', 'sad', 'celebrate']);
export const postBody = text(1, 2000, 'Use 1–2000 characters for a post.');
export const activityTitle = text(1, 120, 'Use 1–120 characters for what you did.');
/** Words in a title that link somewhere: a book to its Open Library page, a place to the map, a person tagged with "@". */
const linkText = z.string().min(1).max(120);
export const titleLink = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('book'), text: linkText, url: z.string().regex(/^https:\/\/openlibrary\.org\/(works|books)\/OL\d+[WM]$/) }),
  z.object({ kind: z.literal('place'), text: linkText, lat: z.number().min(-90).max(90), lng: z.number().min(-180).max(180) }),
  z.object({ kind: z.literal('member'), text: z.string().regex(/^@./).max(120), userId: z.guid() }),
]);
export const TITLE_LINKS_MAX = 5;
/** The one emoji that labels a post: 📖 for reading, 🧑‍🍳 for cooking, ❓ for a question. */
export const postEmoji = z
  .string()
  .trim()
  .min(1)
  .max(12, 'Choose one emoji for the label.')
  .regex(/^[\u{1F000}-\u{1FAFF}\u2300-\u23FF\u2600-\u27BF\u2B00-\u2BFF\u200D\uFE0F]+$/u, 'Choose one emoji for the label.');
// An activity's commentary is optional, so it may be empty; plain posts use postBody.
export const activityComment = z.string().trim().max(2000, 'Use up to 2000 characters for a comment.');
export const activityInput = z.object({
  type: activityType,
  title: activityTitle,
  rating: rating.nullish(),
  links: z.array(titleLink).max(TITLE_LINKS_MAX).optional(),
  emoji: postEmoji.nullish(),
});
export const replyBody = text(1, 1000, 'Use 1–1000 characters for a reply.');
export const feedLimit = z.number().int().min(1).max(50);

// Events. Limits mirror the server so forms fail fast.
export const EVENT_LIMITS = { maxDates: 10, maxPlaces: 10, maxChoices: 10, maxPictures: 20, picturesPerAdd: 4 } as const;
/** A plan reminds people this long before it starts unless the host chooses otherwise. */
export const DEFAULT_REMINDER_MINUTES = 120;
export const eventLocationKind = z.enum(['in_person', 'online']);
export const eventRepeat = z.enum(['daily', 'weekly', 'fortnightly', 'monthly']);
export const eventScope = z.enum(['upcoming', 'proposed', 'past']);
export const eventStatus = z.enum(['proposed', 'confirmed', 'cancelled']);
export const rsvpResponse = z.enum(['yes', 'maybe', 'no']);
export const eventTitle = text(1, 120, 'Use 1–120 characters for the title.');
export const eventNote = z.string().trim().max(1000, 'Use up to 1000 characters for the note.');
export const eventLink = z
  .string()
  .trim()
  .max(500, 'Enter a link that starts with https://.')
  .regex(/^https:\/\/\S+$/, 'Enter a link that starts with https://.');
const eventDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Choose a date.');
const eventTime = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Choose a start time.');
const eventLength = z.number().int().min(15, 'Choose a length between 15 minutes and 24 hours.').max(1440, 'Choose a length between 15 minutes and 24 hours.');
export const eventMediaIds = z
  .array(z.guid())
  .min(1, 'Choose at least one file.')
  .max(EVENT_LIMITS.picturesPerAdd, 'Use up to 4 files at a time.');
/** What to look up on the map. */
export const placeQuery = z.string().trim().min(2, 'Enter at least 2 characters to search for.').max(120, 'Use up to 120 characters to search for.');
const placeResult = z.object({
  name: z.string(),
  address: z.string(),
  label: z.string().min(1).max(200),
  lat: z.number().min(-90).max(90),
  lng: z.number().min(-180).max(180),
});
export const placeSearchReply = z.object({ results: z.array(placeResult).max(8) });
/** What to look up as a book: a title, or a title and an author. */
export const bookQuery = z.string().trim().min(2, 'Enter at least 2 characters to search for.').max(120, 'Use up to 120 characters to search for.');
const bookResult = z.object({
  title: z.string().min(1).max(120),
  author: z.string().max(120),
  url: z.string().regex(/^https:\/\/openlibrary\.org\/works\/OL\d+W$/),
});
export const bookSearchReply = z.object({ results: z.array(bookResult).max(5) });

/** What the plan-assist function reads out of a description. Every field may be missing. */
export const planAutofill = z.object({
  title: z.string().nullable(),
  kind: z.enum(['in_person', 'online']).nullable(),
  link: z.string().nullable(),
  dates: z.array(z.object({ date: eventDate, time: eventTime.nullable(), durationMinutes: eventLength.nullable() })).max(EVENT_LIMITS.maxDates),
  places: z.array(z.string()).max(EVENT_LIMITS.maxPlaces),
  note: z.string().nullable(),
});
export const planAutofillReply = z.union([
  z.object({ available: z.literal(false) }),
  z.object({ available: z.literal(true), autofill: planAutofill }),
]);
const coverOption = z.object({ mediaId: z.guid(), path: z.string().min(1) });
export const planCoversReply = z.union([
  z.object({ available: z.literal(false) }),
  z.object({ available: z.literal(true), covers: z.array(coverOption).min(1).max(3) }),
]);
const choiceLabel = text(1, 80, 'Use up to 80 characters for each option.');
const placeLabel = text(1, 200, 'Use up to 200 characters for the place.');
/** Where a place is on the map. */
export const mapPoint = z.object({
  lat: z.number().min(-90, 'Choose a place on the map.').max(90, 'Choose a place on the map.'),
  lng: z.number().min(-180, 'Choose a place on the map.').max(180, 'Choose a place on the map.'),
});

const eventDetails = {
  title: eventTitle,
  note: eventNote.default(''),
  locationKind: eventLocationKind,
  place: z.string().trim().max(200, 'Use up to 200 characters for the place.').nullish(),
  link: eventLink.nullish(),
  durationMinutes: eventLength.nullish(),
};
function placeRules(
  v: { locationKind: string; place?: string | null; link?: string | null; places?: string[]; placeOpen?: boolean },
  ctx: z.RefinementCtx,
) {
  const voting = (v.places?.length ?? 0) > 0 || v.placeOpen === true;
  if (v.locationKind === 'in_person' && !v.place && !voting) ctx.addIssue({ code: 'custom', message: 'Enter a place for the event.' });
  if (v.locationKind === 'online' && !v.link) ctx.addIssue({ code: 'custom', message: 'Enter a link for the event.' });
}

/** One date and one place make a confirmed plan. 2–10 dates and/or 2–10 places (in person only) make polls that
 *  close at `pollCloses`, a time before the plan starts; the host decides after that. `description` is what the host
 *  wrote about the plan; it becomes the plan's post. `reminderMinutes` is how long before the start people are
 *  reminded (null: never). `repeat` and `count` still work but the app no longer offers them, and a repeating plan
 *  takes one date, no places and no poll. `choices` adds a poll (2–10 options) to every gathering. */
export const createEventInput = z
  .object({
    bubbleId: id,
    ...eventDetails,
    description: z.string().trim().max(2000, 'Use up to 2000 characters for the description.').default(''),
    timeZone: z.string().min(1, 'Choose a time zone.'),
    time: eventTime,
    // With `times` and `durations`, every date has its own start and (optional) length, in the order of `dates`; a date
    // without an entry starts at `time`. `durationMinutes` is then ignored. `placeCoord` and `placeCoords` (in the
    // order of `places`) put the places on a map.
    times: z.array(eventTime).max(EVENT_LIMITS.maxDates).optional(),
    durations: z.array(eventLength.nullable()).max(EVENT_LIMITS.maxDates).optional(),
    placeCoord: mapPoint.nullish(),
    placeCoords: z.array(mapPoint.nullable()).max(EVENT_LIMITS.maxPlaces).optional(),
    dates: z
      .array(eventDate)
      .min(1, 'Choose a date.')
      .max(EVENT_LIMITS.maxDates, 'Choose up to 10 dates.')
      .refine((v) => new Set(v).size === v.length, 'Choose different dates.'),
    places: z
      .array(placeLabel)
      .max(EVENT_LIMITS.maxPlaces, 'Choose 2–10 places, or enter one.')
      .default([])
      .refine((v) => v.length !== 1, 'Choose 2–10 places, or enter one.')
      .refine((v) => new Set(v.map((c) => c.toLowerCase())).size === v.length, 'Choose different places.'),
    pollCloses: z.iso.datetime({ offset: true, message: 'Choose when voting closes.' }).nullish(),
    reminderMinutes: z
      .number()
      .int()
      .min(5, 'Choose when to remind people.')
      .max(10080, 'Choose when to remind people.')
      .nullable()
      .default(DEFAULT_REMINDER_MINUTES),
    coverId: z.guid().nullish(),
    repeat: eventRepeat.nullish(),
    count: z.number().int().min(2, 'Choose 2–52 gatherings.').max(52, 'Choose 2–52 gatherings.').nullish(),
    choices: z
      .array(choiceLabel)
      .max(EVENT_LIMITS.maxChoices, 'Choose 2–10 options, or none.')
      .default([])
      .refine((v) => v.length !== 1, 'Choose 2–10 options, or none.')
      .refine((v) => new Set(v.map((c) => c.toLowerCase())).size === v.length, 'Choose different options.'),
    requestId,
  })
  .superRefine((v, ctx) => {
    placeRules(v, ctx);
    if (v.places.length > 0 && v.locationKind !== 'in_person') {
      ctx.addIssue({ code: 'custom', message: 'Choose in person to let people vote on places.' });
    }
    if (v.places.length > 0 && v.place) {
      ctx.addIssue({ code: 'custom', message: 'Enter a place, or let people vote on several.' });
    }
    const polling = v.dates.length > 1 || v.places.length > 1;
    if (polling && !v.pollCloses) ctx.addIssue({ code: 'custom', message: 'Choose when voting closes.' });
    if (!polling && v.pollCloses) ctx.addIssue({ code: 'custom', message: 'Choose no voting deadline for a plan without a poll.' });
    if (v.repeat && v.dates.length !== 1) ctx.addIssue({ code: 'custom', message: 'Choose one date to repeat.' });
    if (v.repeat && !v.count) ctx.addIssue({ code: 'custom', message: 'Choose 2–52 gatherings.' });
    if ((v.times?.length ?? 0) > v.dates.length || (v.durations?.length ?? 0) > v.dates.length) {
      ctx.addIssue({ code: 'custom', message: 'Choose a start time for each date.' });
    }
    if (!v.repeat && v.count) ctx.addIssue({ code: 'custom', message: 'Choose how often it repeats.' });
  });

/** A confirmed gathering needs `date` and `time` (they may change); a proposed one takes neither. `placeOpen` says the
 *  place is still being voted on, so it may stay empty. */
export const editEventInput = z
  .object({
    eventId: id,
    ...eventDetails,
    placeOpen: z.boolean().default(false),
    placeCoord: mapPoint.nullish(),
    date: eventDate.nullish(),
    time: eventTime.nullish(),
    version: z.number().int(),
  })
  .superRefine(placeRules);

/** What the edit form sends: the plan's whole list of dates and places, in order. An `id` names an option that is
 *  already on the plan (its votes are kept); without one it is new, and an option left out is deleted with its votes.
 *  `dateSelected` and `placeSelected` are the positions (from 0) of the selected ones, or null for none yet. Resending
 *  opens the poll again until `pollCloses`. */
export const editPlanInput = z
  .object({
    eventId: id,
    version: z.number().int(),
    title: eventTitle,
    note: eventNote.default(''),
    locationKind: eventLocationKind,
    link: eventLink.nullish(),
    dates: z
      .array(
        z.object({
          id: z.guid().nullish(),
          date: eventDate,
          time: eventTime,
          durationMinutes: eventLength.nullish(),
        }),
      )
      .min(1, 'Choose a date.')
      .max(EVENT_LIMITS.maxDates, 'Choose up to 10 dates.')
      .refine((v) => new Set(v.map((d) => d.date)).size === v.length, 'Choose different dates.'),
    dateSelected: z.number().int().min(0).nullish(),
    places: z
      .array(z.object({ id: z.guid().nullish(), label: placeLabel, coord: mapPoint.nullish() }))
      .max(EVENT_LIMITS.maxPlaces, 'Choose up to 10 places.')
      .default([])
      .refine((v) => new Set(v.map((p) => p.label.toLowerCase())).size === v.length, 'Choose different places.'),
    placeSelected: z.number().int().min(0).nullish(),
    resendDates: z.boolean().default(false),
    resendPlaces: z.boolean().default(false),
    pollCloses: z.iso.datetime({ offset: true, message: 'Choose when voting closes.' }).nullish(),
  })
  .superRefine((v, ctx) => {
    if (v.locationKind === 'online' && !v.link) ctx.addIssue({ code: 'custom', message: 'Enter a link for the event.' });
    if (v.locationKind === 'in_person' && v.places.length === 0) ctx.addIssue({ code: 'custom', message: 'Enter a place for the event.' });
    if (v.locationKind === 'online' && v.places.length > 0) ctx.addIssue({ code: 'custom', message: 'An online plan has no places.' });
    if (v.dateSelected != null && v.dateSelected >= v.dates.length) ctx.addIssue({ code: 'custom', message: 'Choose one of the dates.' });
    if (v.placeSelected != null && v.placeSelected >= v.places.length) ctx.addIssue({ code: 'custom', message: 'Choose one of the places.' });
    if (v.resendDates && v.dates.length < 2) ctx.addIssue({ code: 'custom', message: 'Choose at least two dates to vote on.' });
    if (v.resendPlaces && v.places.length < 2) ctx.addIssue({ code: 'custom', message: 'Choose at least two places to vote on.' });
    if ((v.resendDates || v.resendPlaces) && !v.pollCloses) ctx.addIssue({ code: 'custom', message: 'Choose when voting closes.' });
  });

export const createBubbleInput = z.object({ name: bubbleName, description: bubbleDescription, requestId });
export const acceptInviteInput = z.union([
  z.object({ token: z.string().min(1) }),
  z.object({ invitationId: id }),
]);

const timestamp = z.string();

export const bubbleMember = z.object({ userId: id, displayName: z.string(), role });
/** A pending invitation as the hosts see it. `person` is a connection a host added; `name` says who. */
export const sentInvitation = z.object({
  id,
  email: z.string().nullable(),
  name: z.string().nullable(),
  kind: z.enum(['email', 'link', 'person']),
  expiresAt: timestamp,
});
/** How long a reason for declining an invitation can be. */
export const declineReasonMax = 144;
export const declineReason = z.string().trim().max(declineReasonMax);
export const inviteReply = z.object({ id, name: z.string().nullable(), reason: z.string().nullable(), at: timestamp });
export const pendingReferral = z.object({ id, email: z.string(), referredBy: z.string(), createdAt: timestamp });
export const bubble = z.object({
  id,
  name: z.string(),
  description: z.string(),
  role,
  members: z.array(bubbleMember),
  // Only populated for admins.
  invitations: z.array(sentInvitation),
  // Invitations declined in the last 30 days, for admins only.
  inviteReplies: z.array(inviteReply),
  referrals: z.array(pendingReferral),
});
export const receivedInvitation = z.object({
  id,
  bubbleName: z.string(),
  invitedBy: z.string().nullable(),
  expiresAt: timestamp,
  fromLink: z.boolean().nullable(),
});
export const account = z.object({
  email: z.string(),
  displayName: z.string().nullable(),
  bubbles: z.array(bubble),
  invitations: z.array(receivedInvitation),
  /** How many bubbles this person hosts; the limit is three. */
  hosting: z.number().int(),
});
export const profile = z.object({ userId: id, displayName: z.string(), sharedBubbles: z.array(z.string()) });
export const bubbleRef = z.object({ bubbleId: id });
export const invitationRef = z.object({ invitationId: id });
// The raw token exists only in this response. Show or send it now; it cannot be recovered later.
export const issuedInvitation = z.object({ invitationId: id, token: z.string(), expiresAt: timestamp });
export const referralPending = z.object({ status: z.literal('pending') });
export const referralReview = z.union([issuedInvitation, z.object({ status: z.literal('declined') })]);

export const reactionSummary = z.object({ reaction: reactionKey, count: z.number(), mine: z.boolean() });
export const reactions = z.array(reactionSummary);
export const activity = z.object({
  type: activityType,
  title: z.string(),
  verdict: verdict.nullable(),
  rating: rating.nullable(),
  links: z.array(titleLink).default([]),
  /** The label chosen for the post, if any. */
  emoji: z.string().nullish(),
});
export const attachment = z.object({
  id,
  path: z.string(),
  contentType: mediaType,
  byteSize: z.number(),
  durationMs: z.number().nullable(),
  width: z.number().nullable(),
  height: z.number().nullable(),
});
export const uploadReservation = z.object({ mediaId: id, path: z.string() });
export const eventSeries = z.object({ id, frequency: eventRepeat, number: z.number(), count: z.number() });
export const rsvpCounts = z.object({ yes: z.number(), maybe: z.number(), no: z.number() });
/** What lists show. Counts include current members only. */
export const eventSummary = z.object({
  id,
  bubbleId: id,
  title: z.string(),
  status: eventStatus,
  // Null until a proposed gathering gets its date.
  startsAt: timestamp.nullable(),
  timeZone: z.string(),
  localDate: z.string().nullable(),
  localTime: z.string(),
  durationMinutes: z.number().nullable(),
  locationKind: eventLocationKind,
  // Null while the place is still being voted on (placeOpen) and for online plans.
  place: z.string().nullable(),
  placeOpen: z.boolean(),
  // Where the place is on a map, when it was chosen from a search.
  placeLat: z.number().nullish(),
  placeLng: z.number().nullish(),
  organizerId: id,
  organizerName: z.string(),
  // The plan's post, where its replies live. Null for a repeating plan.
  postId: id.nullish(),
  cover: attachment.nullish(),
  series: eventSeries.nullable(),
  myResponse: rsvpResponse.nullable(),
  counts: rsvpCounts,
});
export const post = z.object({
  id,
  bubbleId: id,
  kind: postKind,
  body: z.string(),
  version: z.number(),
  authorId: id,
  authorName: z.string(),
  createdAt: timestamp,
  editedAt: timestamp.nullable(),
  replyCount: z.number(),
  reactions,
  activity: activity.nullable(),
  // A summary of the plan, on a post of kind 'plan'.
  plan: eventSummary.nullish(),
  attachments: z.array(attachment),
});
export const reply = z.object({
  id,
  postId: id,
  parentId: id.nullable(),
  body: z.string(),
  authorId: id,
  authorName: z.string(),
  createdAt: timestamp,
  reactions,
});
export const feedCursor = z.object({ createdAt: timestamp, id });
export const feedPage = z.object({ items: z.array(post), nextCursor: feedCursor.nullable() });
export const postThread = z.object({ post, replies: z.array(reply) });
export const recommendation = z.object({
  postId: id,
  activityType,
  title: z.string(),
  verdict,
  rating,
  authorId: id,
  authorName: z.string(),
  createdAt: timestamp,
});
export const recommendationPage = z.object({ items: z.array(recommendation), nextCursor: feedCursor.nullable() });

export const pollVoter = z.object({ userId: id, name: z.string() });
export const pollOption = z.object({
  id,
  // A choice option has a label; a date option has startsAt, and localDate is that day in the event's time zone.
  label: z.string().nullable(),
  startsAt: timestamp.nullable(),
  localDate: z.string().nullable(),
  // A date option may have its own length; a place option may be on a map.
  durationMinutes: z.number().nullish(),
  latitude: z.number().nullish(),
  longitude: z.number().nullish(),
  chosen: z.boolean(),
  votes: z.number(),
  mine: z.boolean(),
  voters: z.array(pollVoter),
});
export const poll = z.object({
  id,
  kind: z.enum(['date', 'place', 'choice']),
  closed: z.boolean(),
  // When voting stops; null when it never does. After it, the host decides.
  closesAt: timestamp.nullish(),
  options: z.array(pollOption),
});
export const eventResponse = z.object({ userId: id, name: z.string(), response: rsvpResponse });
export const eventAttachment = attachment.extend({ ownerId: id });
export const eventDetail = eventSummary.extend({
  note: z.string(),
  link: z.string().nullable(),
  version: z.number(),
  createdAt: timestamp,
  editedAt: timestamp.nullable(),
  // Minutes before the start that members are reminded; null for none.
  reminderMinutes: z.number().nullable(),
  responses: z.array(eventResponse),
  polls: z.array(poll),
  attachments: z.array(eventAttachment),
});
export const eventCursor = z.object({ at: timestamp, id });
export const eventPage = z.object({ items: z.array(eventSummary), nextCursor: eventCursor.nullable() });
/** Upcoming plans across all bubbles; `total` counts every one, not just this page. */
export const planPage = eventPage.extend({ total: z.number() });

/** One bubble's activity: how much is new since you last opened it, and its latest post or gathering. */
export const bubbleActivity = z.object({
  bubbleId: id,
  unread: z.number(),
  last: z
    .object({
      at: timestamp,
      kind: z.enum(['post', 'event']),
      postKind: postKind.nullable(),
      /** A short preview: the post, or the title of an activity or gathering. */
      text: z.string(),
      mine: z.boolean(),
      actor: z.object({ userId: id, displayName: z.string() }),
    })
    .nullable(),
});

const actionBase = { id, bubbleName: z.string(), dueAt: timestamp.nullable() };
/** Something only this member can do. `id` is the thing to open: an invitation, a bubble or a gathering. */
export const homeAction = z.discriminatedUnion('kind', [
  z.object({
    ...actionBase,
    kind: z.literal('invitation'),
    bubbleId: z.null(),
    invitedBy: z.string().nullable(),
    expiresAt: timestamp,
    fromLink: z.boolean(),
  }),
  z.object({ ...actionBase, kind: z.literal('referral'), bubbleId: id, count: z.number() }),
  z.object({ ...actionBase, kind: z.literal('invite'), bubbleId: id }),
  z.object({ ...actionBase, kind: z.literal('poll'), bubbleId: id, title: z.string(), pollKind: z.enum(['date', 'choice']) }),
]);
export const pinnedBubble = z.object({ id, name: z.string() });
export const pinList = z.array(pinnedBubble);
// Direct messages. A message is 1–2000 characters, or empty when it carries files.
export const DM_LIMITS = { maxFiles: 4, maxBody: 2000 } as const;
export const dmBody = text(1, DM_LIMITS.maxBody, 'Use 1–2000 characters for a message.');
export const dmOptionalBody = z.string().trim().max(DM_LIMITS.maxBody, 'Use 1–2000 characters for a message.');
export const dmMediaIds = z.array(z.guid()).max(DM_LIMITS.maxFiles, 'Use up to 4 files in a message.');
export const dmLimit = z.number().int().min(1).max(50);
export const contactLimit = z.number().int().min(1).max(200);
export const dmLastMessage = z.object({
  senderId: id,
  body: z.string(),
  attachmentCount: z.number(),
  createdAt: timestamp,
});
export const dmPerson = z.object({ userId: id, displayName: z.string() });
/** The viewer's side of a conversation. `id` is null until the first message is sent. */
export const dmThread = z.object({
  id: id.nullable(),
  other: dmPerson,
  lastSeq: z.number(),
  readSeq: z.number(),
  unread: z.number(),
  lastMessageAt: timestamp.nullable(),
  // False once you no longer share a bubble or either of you has blocked the other. History stays readable.
  canSend: z.boolean(),
  blockedByMe: z.boolean(),
  /** True when you are connected through an introduction, which can be removed from the conversation. */
  introduced: z.boolean(),
  lastMessage: dmLastMessage.nullable(),
});
/** What a private reply was about, resolved under your current access; unavailable when it was deleted or you lost access. */
export const dmSource = z.discriminatedUnion('available', [
  z.object({ kind: z.enum(['post', 'reply']), available: z.literal(false) }),
  z.object({
    kind: z.enum(['post', 'reply']),
    available: z.literal(true),
    postId: id,
    replyId: id.nullable(),
    bubbleId: id,
    bubbleName: z.string(),
    authorName: z.string(),
    excerpt: z.string(),
  }),
]);
export const dmMessage = z.object({
  id,
  threadId: id,
  seq: z.number(),
  senderId: id,
  senderName: z.string(),
  body: z.string(),
  createdAt: timestamp,
  source: dmSource.nullable(),
  attachments: z.array(attachment),
});
/** Newest first. Pass `nextBefore` back as `before` for older messages. */
export const dmConversation = z.object({
  thread: dmThread,
  messages: z.array(dmMessage),
  nextBefore: z.number().nullable(),
});
export const sentDm = z.object({ thread: dmThread, message: dmMessage });

const feedBubble = z.object({ id, name: z.string() });
const feedAuthor = z.object({ userId: id, displayName: z.string() });
/** One post, or the same post shared into several bubbles you are in: one copy per bubble, the newest first.
 *  `id` is the first copy's post. Reactions and replies belong to the copy they are made on. */
export const catchUpPost = z.object({
  kind: z.literal('post'),
  id,
  at: timestamp,
  mine: z.boolean(),
  author: feedAuthor,
  copies: z.array(z.object({ bubble: feedBubble, post })).min(1),
});
export const catchUpEvent = z.object({
  kind: z.literal('event'),
  id,
  at: timestamp,
  mine: z.boolean(),
  author: feedAuthor,
  bubble: feedBubble,
  note: z.string().nullable(),
  event: eventSummary,
});
/** The latest message the other person sent you in a conversation. */
export const catchUpDm = z.object({
  kind: z.literal('dm'),
  id,
  at: timestamp,
  mine: z.literal(false),
  author: feedAuthor,
  message: dmMessage.extend({ reactions }),
});
export const catchUpItem = z.discriminatedUnion('kind', [catchUpPost, catchUpEvent, catchUpDm]);
export const catchUpCursor = z.object({ at: timestamp, id });
export const catchUpPage = z.object({ items: z.array(catchUpItem), nextCursor: catchUpCursor.nullable() });
export const dmListCursor = z.object({ createdAt: timestamp, id });
export const dmList = z.object({
  items: z.array(dmThread),
  nextCursor: dmListCursor.nullable(),
  unreadTotal: z.number(),
});
export const readResult = z.object({ thread: dmThread, unreadTotal: z.number() });
export const blockResult = z.object({ userId: id, blockedByMe: z.boolean() });
export const contact = z.object({
  userId: id,
  displayName: z.string(),
  bubbles: z.array(z.string()),
  blockedByMe: z.boolean(),
});
export const contactList = z.array(contact);
/** Someone you could introduce to the person you are talking to. */
export const introductionCandidate = z.object({ userId: id, displayName: z.string() });
export const introductionCandidateList = z.array(introductionCandidate);
/** A connection of yours a host can add to a bubble. */
export const inviteCandidate = z.object({ userId: id, displayName: z.string() });
export const inviteCandidateList = z.array(inviteCandidate);
export const connectionInvitation = z.object({ invitationId: id, expiresAt: timestamp });
export const introductionResult = z.object({ id: id.nullable(), status: z.literal('pending') });
/** An introduction waiting for your answer: `introducedBy` suggests you meet `person`. */
export const introduction = z.object({
  id,
  createdAt: timestamp,
  expiresAt: timestamp,
  introducedBy: dmPerson,
  person: dmPerson,
});
export const introductionList = z.array(introduction);
export const introductionAnswer = z.object({
  id,
  status: z.enum(['pending', 'connected', 'declined', 'expired']),
  connected: z.boolean(),
});
/** `stillConnected` is true when you also share a bubble, so you can keep messaging. */
export const removeConnectionResult = z.object({ userId: id, stillConnected: z.boolean() });
/** A message the sender chose to start from a post or a reply. Both ids are optional; a reply implies its post. */
export const dmSourceInput = z.object({ postId: id.nullish(), replyId: id.nullish() });

/** A thread ordered by its latest activity: a bubble post thread or a direct conversation. */
export const homeThread = z.discriminatedUnion('source', [
  z.object({
    source: z.literal('bubble'),
    bubbleId: id,
    bubbleName: z.string(),
    activityAt: timestamp,
    post,
  }),
  z.object({ source: z.literal('dm'), activityAt: timestamp, thread: dmThread }),
]);
export const home = z.object({
  actions: z.array(homeAction),
  actionCount: z.number(),
  unreadMessages: z.number(),
  pins: pinList,
  recent: z.array(homeThread),
  events: z.array(eventSummary),
});
/** What a notification points at. Text and bodies are never copied here; the app opens the target to read them. */
export const notificationKind = z.enum(['invitation', 'message', 'reply', 'reminder', 'reaction', 'member_joined', 'event_created', 'event_updated', 'mention']);
export const notification = z.object({
  id,
  kind: notificationKind,
  createdAt: timestamp,
  readAt: timestamp.nullable(),
  /** For a reminder: `24h` (the day before) or `1h`. */
  detail: z.string().nullable(),
  postId: id.nullable(),
  replyId: id.nullable(),
  threadId: id.nullable(),
  invitationId: id.nullable(),
  actor: z.object({ userId: id, displayName: z.string() }).nullable(),
  bubble: z.object({ id, name: z.string() }).nullable(),
  event: z.object({ id, title: z.string(), startsAt: timestamp.nullable(), timeZone: z.string() }).nullable(),
});
export const notificationListCursor = z.object({ createdAt: timestamp, id });
export const notificationList = z.object({
  items: z.array(notification),
  nextCursor: notificationListCursor.nullable(),
  unread: z.number(),
});
export const notificationLimit = z.number().int().min(1).max(50);
/** Unread notifications; capped at 100. */
export const unreadCount = z.number().int().min(0);
export const deviceToken = z.string().min(10).max(300);

// Safety. Reports name one thing; reporters are never shown to the person reported or to bubble admins.
export const reportReason = z.enum(['spam', 'harassment', 'inappropriate', 'other']);
export const reportDetail = z.string().trim().max(500, 'Use up to 500 characters of detail.');
export const reportTarget = z.union([
  z.object({ postId: id }),
  z.object({ replyId: id }),
  z.object({ messageId: id }),
]);
export const reportReceipt = z.object({ id, status: z.literal('received') });
export const report = z.object({
  id,
  kind: z.enum(['post', 'reply']),
  reason: reportReason,
  detail: z.string(),
  /** What the content says now, or what it said when reported if it has gone. */
  excerpt: z.string().nullable(),
  postId: id.nullable(),
  replyId: id.nullable(),
  createdAt: timestamp,
  author: z.object({ userId: id, displayName: z.string() }).nullable(),
});
export const reportList = z.array(report);
export const reportAction = z.enum(['remove', 'dismiss']);
/** Bubbles you have muted. A muted bubble sends no push alerts; its notifications still appear in your inbox. */
export const mutedBubbles = z.array(id);
export const accountDeletion = z.object({ requestedAt: timestamp, deleteAfter: timestamp }).nullable();

/** What changed, never what it contains. The app refetches under its own access. */
export const liveScope = z.enum(['feed', 'events', 'members', 'invitations', 'dm', 'notifications', 'introductions']);
/** The private channel a person listens on. Matches the topic the database publishes to. */
export const userChannel = (userId: string) => `user:${userId}`;
export const liveSignal = z.object({
  scope: liveScope,
  bubbleId: id.nullish(),
  threadId: id.nullish(),
});
export const MAX_PINS = 6;
export const homeLimit = z.number().int().min(1).max(10);

export type Role = z.infer<typeof role>;
export type PostKind = z.infer<typeof postKind>;
export type ActivityType = z.infer<typeof activityType>;
export type Verdict = z.infer<typeof verdict>;
export type Activity = z.infer<typeof activity>;
export type Attachment = z.infer<typeof attachment>;
export type MediaType = z.infer<typeof mediaType>;
export type UploadReservation = z.infer<typeof uploadReservation>;
export type ActivityInput = z.infer<typeof activityInput>;
export type Recommendation = z.infer<typeof recommendation>;
export type RecommendationPage = z.infer<typeof recommendationPage>;
export type EventScope = z.infer<typeof eventScope>;
export type EventStatus = z.infer<typeof eventStatus>;
export type EventRepeat = z.infer<typeof eventRepeat>;
export type EventLocationKind = z.infer<typeof eventLocationKind>;
export type RsvpResponse = z.infer<typeof rsvpResponse>;
export type EventSummary = z.infer<typeof eventSummary>;
export type EventDetail = z.infer<typeof eventDetail>;
export type EventPage = z.infer<typeof eventPage>;
export type PlanPage = z.infer<typeof planPage>;
export type CatchUpPost = z.infer<typeof catchUpPost>;
export type CatchUpEvent = z.infer<typeof catchUpEvent>;
export type CatchUpDm = z.infer<typeof catchUpDm>;
export type CatchUpItem = z.infer<typeof catchUpItem>;
export type CatchUpCursor = z.infer<typeof catchUpCursor>;
export type CatchUpPage = z.infer<typeof catchUpPage>;
export type BubbleActivity = z.infer<typeof bubbleActivity>;
export type HomeAction = z.infer<typeof homeAction>;
export type PinnedBubble = z.infer<typeof pinnedBubble>;
export type HomeThread = z.infer<typeof homeThread>;
export type DmThread = z.infer<typeof dmThread>;
export type DmMessage = z.infer<typeof dmMessage>;
export type DmSource = z.infer<typeof dmSource>;
export type DmConversation = z.infer<typeof dmConversation>;
export type DmList = z.infer<typeof dmList>;
export type DmListCursor = z.infer<typeof dmListCursor>;
export type SentDm = z.infer<typeof sentDm>;
export type Contact = z.infer<typeof contact>;
export type IntroductionCandidate = z.infer<typeof introductionCandidate>;
export type InviteCandidate = z.infer<typeof inviteCandidate>;
export type Introduction = z.infer<typeof introduction>;
export type Notification = z.infer<typeof notification>;
export type NotificationKind = z.infer<typeof notificationKind>;
export type NotificationList = z.infer<typeof notificationList>;
export type NotificationListCursor = z.infer<typeof notificationListCursor>;
export type LiveScope = z.infer<typeof liveScope>;
export type LiveSignal = z.infer<typeof liveSignal>;
export type Home = z.infer<typeof home>;
export type EventCursor = z.infer<typeof eventCursor>;
export type Poll = z.infer<typeof poll>;
export type PlaceResult = z.infer<typeof placeResult>;
export type BookResult = z.infer<typeof bookResult>;
export type TitleLink = z.infer<typeof titleLink>;
export type PlanAutofill = z.infer<typeof planAutofill>;
export type PlanCover = z.infer<typeof coverOption>;
export type PollOption = z.infer<typeof pollOption>;
export type CreateEventInput = z.input<typeof createEventInput>;
export type EditEventInput = z.input<typeof editEventInput>;
export type EditPlanInput = z.input<typeof editPlanInput>;
export type ReactionKey = z.infer<typeof reactionKey>;
export type ReactionSummary = z.infer<typeof reactionSummary>;
export type Post = z.infer<typeof post>;
export type Reply = z.infer<typeof reply>;
export type FeedCursor = z.infer<typeof feedCursor>;
export type FeedPage = z.infer<typeof feedPage>;
export type PostThread = z.infer<typeof postThread>;
export type Bubble = z.infer<typeof bubble>;
export type BubbleMember = z.infer<typeof bubbleMember>;
export type Account = z.infer<typeof account>;
export type InviteReply = z.infer<typeof inviteReply>;
export type ReceivedInvitation = z.infer<typeof receivedInvitation>;
export type Profile = z.infer<typeof profile>;
export type IssuedInvitation = z.infer<typeof issuedInvitation>;
export type ReferralReview = z.infer<typeof referralReview>;
export type CreateBubbleInput = z.input<typeof createBubbleInput>;
export type AcceptInviteInput = z.infer<typeof acceptInviteInput>;
export type ReportReason = z.infer<typeof reportReason>;
export type ReportTarget = z.infer<typeof reportTarget>;
export type ReportReceipt = z.infer<typeof reportReceipt>;
export type Report = z.infer<typeof report>;
export type ReportAction = z.infer<typeof reportAction>;
export type AccountDeletion = z.infer<typeof accountDeletion>;
