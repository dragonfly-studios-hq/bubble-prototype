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
  'ate', 'watched', 'read', 'went', 'made', 'bought', 'played', 'listened', 'tried', 'hiked', 'ran', 'live_music', 'cooked',
  // The composer's free-text titles: something you did, or a question you are asking.
  'did', 'ask',
]);
// The three-way verdict is derived from the stars on the server (4–5 high, 3 mixed, 1–2 skip).
export const verdict = z.enum(['highly_recommend', 'mixed', 'would_skip']);
export const rating = z.number().int().min(1, 'Choose 1 to 5 stars.').max(5, 'Choose 1 to 5 stars.');
export const reactionKey = z.enum(['like', 'love', 'laugh', 'wow', 'sad', 'celebrate']);
/** Words to react with in the chat, beside the emoji. A fixed list; the app shows each one as its label ("let's go"). */
export const wordReactionKey = z.enum(['wtf', 'lets_go', 'fr', 'iconic', 'no_way', 'goated', 'ack', 'same', 'ty', 'bless']);

// The ranges the database accepts for an emoji reaction (`bubble_private.is_chat_reaction`), checked by code point.
const EMOJI_RANGES: [number, number][] = [
  [0x1f000, 0x1faff],
  [0x2190, 0x2bff],
  [0x203c, 0x203c],
  [0x2049, 0x2049],
  [0x2122, 0x2122],
  [0x2139, 0x2139],
  [0x3030, 0x3030],
  [0x303d, 0x303d],
  [0x3297, 0x3297],
  [0x3299, 0x3299],
  [0xa9, 0xa9],
  [0xae, 0xae],
  [0x200d, 0x200d],
  [0xfe0f, 0xfe0f],
];
/** Whether the text is made only of emoji characters (a family or a flag is several joined), up to 12 of them. */
export function isEmojiReaction(value: string): boolean {
  const points = Array.from(value, (c) => c.codePointAt(0) ?? 0);
  return points.length >= 1 && points.length <= 12 && points.every((p) => EMOJI_RANGES.some(([from, to]) => p >= from && p <= to));
}
/** Any emoji, as itself. */
export const emojiReaction = z.string().refine(isEmojiReaction, 'Choose a reaction.');
export const chatReactionKey = z.union([reactionKey, wordReactionKey, emojiReaction]);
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
export const EVENT_LIMITS = { maxDates: 10, maxPlaces: 10, maxChoices: 10, maxPictures: 200, picturesPerAdd: 20 } as const;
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
  .max(EVENT_LIMITS.picturesPerAdd, 'Use up to 20 files at a time.');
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
/** What a chat message says someone did, read into a card. Null when it doesn't say. */
export const updateDraft = z.object({ type: activityType, title: activityTitle, body: activityComment });
export const updateDraftReply = z.union([
  z.object({ available: z.literal(false) }),
  z.object({ available: z.literal(true), card: updateDraft.nullable() }),
]);
/** What the AI sees in a post being written. The app only offers it, and the person decides. */
export const postReading = z.object({
  thing: z.object({ said: z.string().min(1), name: z.string().min(1) }).nullable(),
  /** What they had but did not name, such as "movie". */
  unnamed: z.string(),
  list: z.string(),
  names: z.array(z.string()),
  ask: z.boolean(),
  plan: z.boolean(),
  /** Members it names, so they can be tagged. */
  people: z.array(z.object({ said: z.string().min(1), name: z.string().min(1) })).default([]),
});
export type PostReading = z.infer<typeof postReading>;
export const postReadingReply = z.union([
  z.object({ available: z.literal(false) }),
  z.object({ available: z.literal(true), reading: postReading.nullable() }),
]);
export const planAutofillReply = z.union([
  z.object({ available: z.literal(false) }),
  z.object({ available: z.literal(true), autofill: planAutofill }),
]);
const coverOption = z.object({ mediaId: z.guid(), path: z.string().min(1) });
export const planCoversReply = z.union([
  z.object({ available: z.literal(false) }),
  z.object({ available: z.literal(true), covers: z.array(coverOption).min(1).max(3) }),
]);
export const COVER_ART_KINDS = ['music', 'movie', 'show', 'book', 'podcast'] as const;
/** The real cover or album art for something someone says they are enjoying, already stored and ready to attach. */
export const coverArtReply = z.union([
  z.object({ available: z.literal(false) }),
  z.object({ available: z.literal(true), covers: z.array(coverOption.extend({ title: z.string(), subtitle: z.string() })).max(3) }),
]);
/** One step the agent suggests. Nothing happens until the person agrees to it. */
export const agentStep = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('move_plan'), date: eventDate, time: eventTime }),
  z.object({ kind: z.literal('remind'), words: z.string().min(1).max(140), date: eventDate, time: eventTime }),
  z.object({ kind: z.literal('set_place'), place: z.string().min(1).max(200) }),
  z.object({
    kind: z.literal('create_game'),
    game: z.enum(['checkin', 'question']),
    title: z.string().min(1).max(60),
    activity: z.string().max(80).nullable(),
    unit: z.string().max(20).nullable(),
    weeks: z.union([z.literal(1), z.literal(2), z.literal(4)]),
  }),
  z.object({ kind: z.literal('say'), words: z.string().min(1).max(200) }),
]);
export const agentReply = z.object({ available: z.boolean(), step: agentStep.optional() });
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

/** Chill is the easygoing kind of bubble, Society the formal one. */
export const bubbleVibe = z.enum(['chill', 'society']);
export const createBubbleInput = z.object({ name: bubbleName, description: bubbleDescription, requestId, vibe: bubbleVibe.default('chill') });
/** What a host can change about a bubble after it is made. The cover is set with `bubbleLookInput`. */
export const updateBubbleDetailsInput = z.object({ bubbleId: id, name: bubbleName, description: bubbleDescription, vibe: bubbleVibe });
export const bubbleDetails = z.object({ name: z.string(), description: z.string(), vibe: bubbleVibe });
export const acceptInviteInput = z.union([
  z.object({ token: z.string().min(1) }),
  z.object({ invitationId: id }),
]);

const timestamp = z.string();

export const attachment = z.object({
  id,
  path: z.string(),
  contentType: mediaType,
  byteSize: z.number(),
  durationMs: z.number().nullable(),
  width: z.number().nullable(),
  height: z.number().nullable(),
});
/** How a bubble looks to everyone in it. Hosts choose. A null theme means nobody has picked one yet, so the app gives
 *  the bubble a steady theme of its own; a null cover is the soap film. */
export const bubbleTheme = z.enum(['pearl', 'midnight', 'lagoon', 'cherry', 'moss', 'butter']);
export const nameStyle = z.enum(['clean', 'poster', 'classic']);
export const bubbleCover = z.enum(['photo']);
/** What moves behind everything inside a bubble: walls of foam, or the skin of a soap bubble. */
export const bubbleBackdrop = z.enum(['foam', 'film']);
export const bubbleLook = z.object({
  theme: bubbleTheme.nullable(),
  nameStyle,
  grain: z.boolean(),
  cover: bubbleCover.nullable(),
  /** The uploaded picture when the cover is `photo`. */
  photo: attachment.nullable(),
  /** Null until a host picks one; the app then gives the bubble a steady one of its own. */
  backdrop: bubbleBackdrop.nullable(),
});
export const bubbleLookInput = z.object({
  bubbleId: id,
  theme: bubbleTheme.nullable(),
  nameStyle,
  grain: z.boolean(),
  cover: bubbleCover.nullable(),
  /** A ready upload for a new photo cover. Leave out to keep the photo the bubble has. */
  photoId: id.nullish(),
  backdrop: bubbleBackdrop.nullable(),
});

export const bubbleMember = z.object({ userId: id, displayName: z.string(), role, host: z.boolean().optional() });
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
/** Someone a member wants to bring in: a friend's name and why, or an email address. */
export const pendingReferral = z.object({ id, email: z.string().nullable(), name: z.string().nullable(), why: z.string(), referredBy: z.string(), createdAt: timestamp });
export const FRIEND_LIMITS = { name: 60, why: 140 } as const;
export const friendName = text(1, FRIEND_LIMITS.name, 'Use 1–60 characters for their name.');
export const friendWhy = z.string().trim().max(FRIEND_LIMITS.why, 'Use up to 140 characters for the reason.');
/** Your own suggestions for a bubble. `canSend` means a host said yes and the link is yours to send. */
export const suggestion = z.object({ id, name: z.string(), why: z.string(), status: z.enum(['pending', 'approved', 'declined', 'joined']), canSend: z.boolean() });
export const suggestions = z.array(suggestion);
export const bubble = z.object({
  id,
  name: z.string(),
  description: z.string(),
  vibe: bubbleVibe,
  look: bubbleLook,
  /** Set when this is two bubbles sharing one night. It pops at `popsAt`. The bubble has the first one's look; `other` is the second's. */
  merge: z.object({ night: z.string(), popsAt: timestamp, from: z.array(z.string()).length(2), other: bubbleLook.nullable() }).nullable(),
  role,
  /** The one host (the creator, or whoever they handed it to). Everyone else with the admin role is a co-host. */
  hostId: id.nullish(),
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
  /** Enough about the bubble to decide on. */
  bubble: z.object({ id, name: z.string(), look: bubbleLook }),
  description: z.string(),
  members: z.number().int(),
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
export const referralReview = z.union([issuedInvitation, z.object({ status: z.enum(['approved', 'declined']) })]);
export const birthday = z.object({ month: z.number(), day: z.number() });
/** Reminders you asked for that are still to come. */
export const nudge = z.object({ id, words: z.string(), at: timestamp });
export const nudges = z.array(nudge);
export const nudgeWords = text(1, 140, 'Use 1–140 characters for the reminder.');

export const reactionSummary = z.object({ reaction: chatReactionKey, count: z.number(), mine: z.boolean() });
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
export const uploadReservation = z.object({ mediaId: id, path: z.string() });
export const eventSeries = z.object({ id, frequency: eventRepeat, number: z.number(), count: z.number() });
export const eventPhase = z.enum(['planned', 'open', 'over']);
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
  /** Where the night is: planned, open once the host opens the door, over. Null without a date, or once cancelled. */
  phase: eventPhase.nullable(),
  /** True when you are the host, or have been given the keys. */
  hosting: z.boolean(),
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
const housePerson = z.object({ userId: id, displayName: z.string() });
const houseNote = housePerson.extend({ note: z.string() });
export const HOUSE_LIMITS = { words: 200, need: 60, needs: 20, guestNote: 120, thanks: 200, cohosts: 3 } as const;
export const houseWords = text(1, HOUSE_LIMITS.words, 'Use 1–200 characters for your words.');
export const houseNeed = text(1, HOUSE_LIMITS.need, 'Use 1–60 characters for what you need.');
export const guestNote = z.string().trim().max(HOUSE_LIMITS.guestNote, 'Use up to 120 characters for your note.');
export const thanksNote = z.string().trim().max(HOUSE_LIMITS.thanks, 'Use up to 200 characters for your note.');
/** The host's side of a get-together. */
export const house = z.object({
  /** The earliest the door can be opened. */
  opensFrom: timestamp,
  openedAt: timestamp.nullable(),
  words: z.object({ text: z.string(), by: housePerson.nullable(), at: timestamp }).nullable(),
  cohosts: z.array(housePerson),
  needs: z.array(z.object({ id, title: z.string(), claimedBy: housePerson.nullable() })),
  inside: z.array(housePerson),
  myNote: z.string().nullable(),
  /** What guests want the host to know. Null unless you are hosting. */
  guestNotes: z.array(houseNote).nullable(),
  thanks: z.array(houseNote),
});
/** Nights you hosted that people came to, newest first. */
export const hosted = z.object({
  nights: z.number(),
  thanks: z.number(),
  items: z.array(z.object({ id, title: z.string(), bubbleId: id, localDate: z.string(), guests: z.number(), thanks: z.number() })),
});
export const eventDetail = eventSummary.extend({
  house: house.nullable(),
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
  /** The group chat: how many messages are unread, and the last one you can see. */
  chat: z.object({
    unread: z.number(),
    last: z
      .object({
        at: timestamp,
        text: z.string(),
        attachmentCount: z.number(),
        mine: z.boolean(),
        actor: z.object({ userId: id, displayName: z.string() }),
      })
      .nullable(),
  }),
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
  /** Who introduced you and what they said, for the top of the conversation. */
  introduction: z.object({ by: dmPerson, why: z.string(), at: timestamp }).nullable(),
  lastMessage: dmLastMessage.nullable(),
});
/** What a private reply was about, resolved under your current access; unavailable when it was deleted or you lost access. */
export const dmSource = z.discriminatedUnion('available', [
  z.object({ kind: z.enum(['post', 'reply', 'chat']), available: z.literal(false) }),
  z.object({
    kind: z.enum(['post', 'reply', 'chat']),
    available: z.literal(true),
    postId: id.nullable(),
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

// Bets. Never any money: a claim, two sides and whatever the loser has to do.
const bettor = z.object({ userId: id, displayName: z.string() });
export const betSide = z.enum(['yes', 'no']);
export const betResult = z.enum(['yes', 'no', 'off']);
export const BET_LIMITS = { claim: 140, stake: 80 } as const;
/** How long people have to pick a side, in hours. */
export const betHours = z.union([z.literal(1), z.literal(24), z.literal(168)]);
/** The claim itself is the message it belongs to. */
export const bet = z.object({
  stake: z.string(),
  closesAt: timestamp,
  mine: betSide.nullable(),
  yes: z.array(bettor),
  no: z.array(bettor),
  /** What one side says happened, while the other hasn't agreed. It stands after a day. */
  said: z.object({ result: betResult, by: bettor.nullable(), side: betSide.nullable() }).nullable(),
  /** The two sides have disagreed, so it no longer settles by itself. */
  disputed: z.boolean(),
  result: betResult.nullable(),
  settledAt: timestamp.nullable(),
});

// Group chat. One conversation per bubble, with the same limits as private messages.
export const chatLimit = z.number().int().min(1).max(100);
/** A card in the chat: something its sender did. It is a post too, so it is also in The Tea. */
export const chatUpdate = z.object({
  postId: id,
  type: activityType,
  title: z.string(),
  body: z.string(),
  rating: z.number().nullable(),
  attachments: z.array(attachment),
});
export const chatMessage = z.object({
  id,
  bubbleId: id,
  seq: z.number(),
  senderId: id,
  senderName: z.string(),
  body: z.string(),
  createdAt: timestamp,
  /** What it answers. The fields are null when that message was deleted or isn't yours to read. */
  replyTo: z.object({ id: id.nullable(), senderName: z.string().nullable(), excerpt: z.string().nullable() }).nullable(),
  /** The message that started the thread it is in. */
  threadId: id.nullable(),
  /** The thread it started: how many answers, the last of them, and up to three people, latest first. */
  thread: z.object({ count: z.number(), lastAt: timestamp, people: z.array(z.object({ userId: id, displayName: z.string() })) }).nullable(),
  reactions,
  /** Someone has kept it as Lore. */
  lore: z.boolean(),
  bet: bet.nullable(),
  update: chatUpdate.nullable(),
  /** A plan made in this bubble. */
  plan: eventSummary.nullable(),
  attachments: z.array(attachment),
});
/** A thread, oldest first. The first message is missing if you can't read it. */
export const chatThread = z.object({ rootId: id, bubbleId: id, messages: z.array(chatMessage) });
/** Newest first, without what was said in threads. Pass `nextBefore` back as `before` for older messages. */
export const chatPage = z.object({
  messages: z.array(chatMessage),
  nextBefore: z.number().nullable(),
  /** The last thing said anywhere in the chat, threads included. */
  newestSeq: z.number(),
  readSeq: z.number(),
  unread: z.number(),
});

export const callBetInput = z.object({
  bubbleId: id,
  claim: text(1, BET_LIMITS.claim, 'Use 1–140 characters for what you’re calling.'),
  stake: z.string().trim().max(BET_LIMITS.stake, 'Use up to 80 characters for what the loser does.').default(''),
  hours: betHours,
  requestId,
});
export const betList = z.object({ open: z.array(chatMessage), settled: z.array(chatMessage) });

/** Free tonight, kept quiet. `people` is empty until you are down and somebody else is too. */
export const down = z.object({ on: z.boolean(), until: timestamp, people: z.array(bettor) });

// Merge: two bubbles for one night.
export const bubbleCard = z.object({ id, name: z.string(), look: bubbleLook });
export const MERGE_LIMITS = { words: 140, days: 30 } as const;
export const askMergeInput = z.object({
  bubbleId: id,
  userId: id,
  night: eventDate,
  words: z.string().trim().max(MERGE_LIMITS.words, 'Use up to 140 characters to say why.').default(''),
  timeZone: z.string().min(1, 'Choose a time zone.'),
  requestId,
});
export const mergeRef = z.object({ id });
/** A friend asking you to bring one of your bubbles. */
export const mergeAsk = z.object({ id, by: bettor, bubble: bubbleCard, night: z.string(), words: z.string() });
/** A merge one of your bubbles is in, waiting for you to say whether you are coming. */
export const mergeOffer = z.object({ id, night: z.string(), mine: bubbleCard, theirs: bubbleCard, going: z.number() });
export const merges = z.object({
  asks: z.array(mergeAsk),
  offers: z.array(mergeOffer),
  /** Popped in the last week, and not opened yet. */
  popped: z.array(z.object({ id, night: z.string(), bubble: bubbleCard })),
  /** What the bubbles you run have asked for. */
  sent: z.array(z.object({ id, bubbleId: id, to: bettor, night: z.string(), declined: z.boolean() })),
});
/** What is left once a merge has popped. */
export const mergeAfter = z.object({
  id,
  night: z.string(),
  bubble: bubbleCard,
  from: z.array(z.string()).length(2),
  /** You can still say who you clicked with. */
  choosing: z.boolean(),
  people: z.array(bettor.extend({ from: z.string(), connected: z.boolean(), picked: z.boolean() })),
  photos: z.array(attachment),
});
export const mergePick = z.object({ connected: z.boolean() });
export const pastMerge = z.object({ id, night: z.string(), poppedAt: timestamp, with: z.string(), people: z.number() });
export const pastMerges = z.array(pastMerge);

// Titles, Sunday's results and Lore
const person = z.object({ userId: id, displayName: z.string() });
export const titleKey = z.enum(['host', 'around', 'taste', 'talk', 'late', 'maybe', 'oracle']);
/** One entry per week of a season: whether the group got together, or null while there is still time. */
const marks = z.array(z.boolean().nullable()).length(8);
/** Who held a title after a Sunday's results. `from` is whoever they took it from; `moved` is true for a new holder. */
export const settledTitle = z.object({
  key: titleKey,
  /** Null for the usual name. */
  name: z.string().nullable(),
  holder: person,
  count: z.number(),
  from: person.nullable(),
  moved: z.boolean(),
});
export const title = z.object({
  key: titleKey,
  name: z.string().nullable(),
  active: z.boolean(),
  /** The count it takes to hold it at all. */
  needs: z.number(),
  /** As of last Sunday. */
  holder: person.nullable(),
  /** You asked not to hold it. */
  passed: z.boolean(),
  /** Live, highest first. */
  standings: z.array(person.extend({ count: z.number() })),
});
export const titlesPage = z.object({
  season: z.object({ number: z.number(), week: z.number(), marks }),
  /** When titles next change hands. */
  nextAt: timestamp,
  /** The latest results, if there is anything in them. */
  last: z.number().nullable(),
  titles: z.array(title),
});
export const titleName = z.string().trim().max(24, 'Use up to 24 characters for a title.');
export const sunday = z.object({
  bubbleId: id,
  week: z.number(),
  at: timestamp,
  season: z.number(),
  /** Which week of the season it closed, 1 to 8. */
  number: z.number(),
  gatherings: z.number(),
  marks,
  titles: z.array(settledTitle),
  seen: z.boolean(),
});
export const sundays = z.array(sunday);
export const season = z.object({
  number: z.number(),
  from: timestamp,
  to: timestamp,
  marks,
  gatherings: z.number(),
  photos: z.number(),
  titles: z.array(settledTitle),
});
export const seasons = z.array(season);
export const loreContext = z.string().trim().max(120, 'Use up to 120 characters for the story.');
/** A night's photos and videos, kept by the whole bubble. It belongs to a get-together, so nobody has to make one. */
export const albumCard = z.object({
  eventId: id,
  bubbleId: id,
  title: z.string(),
  at: timestamp,
  photos: z.number(),
  videos: z.number(),
  /** How many people have added something, and how many of the files are the viewer's. */
  people: z.number(),
  mine: z.number(),
  /** Up to five for the front, the photo of the night first and videos last. */
  front: z.array(attachment),
});
export const albumCards = z.array(albumCard);
export const albumFile = attachment.extend({
  by: person,
  /** How many chose it as their photo of the night, and whether the viewer did. */
  picks: z.number(),
  picked: z.boolean(),
  canRemove: z.boolean(),
});
export const album = albumCard.extend({
  /** Takes new files, from the start of the night on. */
  open: z.boolean(),
  files: z.array(albumFile),
  /** Who was there and hasn't added anything yet. */
  waitingFor: z.array(person),
});
export const lore = z.object({
  id,
  bubbleId: id,
  /** Empty for a photo nobody wrote anything with. */
  text: z.string(),
  context: z.string(),
  saidBy: person.nullable(),
  /** Null once whoever kept it has deleted their account. */
  addedBy: person.nullable(),
  /** When the message was sent; null for something written down later. */
  saidAt: timestamp.nullable(),
  createdAt: timestamp,
  canRemove: z.boolean(),
  attachments: z.array(attachment),
});
export const loreCursor = z.object({ createdAt: timestamp, id });
export const lorePage = z.object({ items: z.array(lore), nextCursor: loreCursor.nullable() });
export const writeLoreInput = z.object({
  bubbleId: id,
  text: z.string().trim().min(1, 'Use 1–280 characters for Lore.').max(280, 'Use 1–280 characters for Lore.'),
  saidBy: id.nullable(),
  context: loreContext,
  requestId: id,
});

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
export const personMuteResult = z.object({ userId: id, mutedByMe: z.boolean() });
export const contact = z.object({
  userId: id,
  displayName: z.string(),
  bubbles: z.array(z.string()),
  blockedByMe: z.boolean(),
});
export const contactList = z.array(contact);
/** Someone you could introduce to the person you are talking to. */
export const introductionCandidate = z.object({
  userId: id,
  displayName: z.string(),
  /** They already share a bubble, so they may have met. */
  together: z.boolean(),
});
export const INTRODUCTION_WHY_MAX = 140;
export const introductionWhy = text(1, INTRODUCTION_WHY_MAX, 'Use 1–140 characters to say why.');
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
  /** The introducer's reason. Empty when they gave none. */
  why: z.string(),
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
/** A message the sender chose to start from a post, a reply or a chat message. Set one; a reply implies its post. */
export const dmSourceInput = z.object({ postId: id.nullish(), replyId: id.nullish(), chatId: id.nullish() });

// The List: one ranking a bubble builds together, kept in five parts because a film and a taco can't be compared.
export const listCategory = z.enum(['food', 'watch', 'books', 'music', 'places', 'other']);
export const listTitle = z.string().trim().min(1, 'Give it a name.').max(80, 'Use up to 80 characters for the name.');
const namedPerson = z.object({ userId: id, displayName: z.string() });
export const listItem = z.object({
  id,
  category: listCategory,
  title: z.string(),
  /** Its place in its own ranking; null until somebody compares it with something. */
  rank: z.number().nullable(),
  /** How many times it has been in a pick, and how many of those it won. */
  picks: z.number(),
  wins: z.number(),
  /** The recommendation it came from, if any. */
  postId: id.nullable(),
  createdAt: timestamp,
  addedBy: namedPerson,
  /** What people said about it on their cards, newest first. */
  takes: z.array(z.object({ postId: id, by: namedPerson, body: z.string(), rating: rating.nullable(), createdAt: timestamp, attachments: z.array(attachment) })),
});
/** Someone's page: only what the viewer shares with them. On your own, that is everything. */
export const personPage = z.object({
  userId: id,
  displayName: z.string(),
  mine: z.boolean(),
  /** The bubbles both of you are in, by name. */
  bubbles: z.array(id),
  /** Nights you were both at, nights they hosted, and how many times they were thanked. */
  nights: z.number(),
  hosted: z.number(),
  thanks: z.number(),
  /** How many introductions of yours worked out. Null on anyone else's page. */
  introduced: z.number().nullable(),
  /** A day and a month; for people who share a bubble with them. */
  birthday: birthday.nullable(),
  /** Who they came to each bubble with. */
  broughtBy: z.array(z.object({ bubbleId: id, name: z.string() })),
  introducedBy: person.nullable(),
  last: z.object({ eventId: id, title: z.string(), at: timestamp }).nullable(),
  titles: z.array(z.object({ bubbleId: id, key: titleKey, name: z.string().nullable() })),
  photos: z.array(attachment),
  /** What they brought to a List that ended up in its top three. */
  finds: z.array(z.object({ id, title: z.string(), category: listCategory, bubbleId: id, rank: z.number() })),
  /** Things they said that somebody kept as Lore. */
  said: z.array(z.object({ id, text: z.string(), bubbleId: id })),
  /** When the two of you became connected. Null on your own page. */
  connectedSince: timestamp.nullable(),
  /** Whether you have muted them: their activity no longer notifies you. */
  mutedByMe: z.boolean(),
});
export const listItems = z.array(listItem);
export const listPair = z.object({ a: listItem, b: listItem }).nullable();

// A question of the day. `answers` is null until you have answered it, or its day is over.
export const questionPrompt = z.string().trim().min(1, 'Write a question.').max(120, 'Use up to 120 characters for the question.');
export const questionOption = z.string().trim().min(1, 'Write both choices.').max(80, 'Use up to 80 characters for each choice.');
export const question = z.object({
  id,
  bubbleId: id,
  day: z.string(),
  /** Whether it can still be answered. */
  open: z.boolean(),
  kind: z.enum(['who', 'either', 'list']),
  prompt: z.string(),
  /** The member who wrote it; null for one of the app's own. */
  author: namedPerson.nullable(),
  /** The key is a person's id when the question is about a friend, otherwise "a" or "b". */
  options: z.array(z.object({ key: z.string(), label: z.string() })),
  mine: z.string().nullable(),
  answered: z.number(),
  answers: z.array(namedPerson.extend({ key: z.string() })).nullable(),
});
export const questions = z.array(question);
export const writeQuestionInput = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('who'), bubbleId: id, prompt: questionPrompt, requestId }),
  z.object({ kind: z.literal('either'), bubbleId: id, prompt: questionPrompt, a: questionOption, b: questionOption, requestId }),
]);
/** How many questions are waiting ahead of the one just written. */
export const writtenQuestion = z.object({ id, ahead: z.number() });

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
export const notificationKind = z.enum(['invitation', 'message', 'reply', 'reminder', 'reaction', 'member_joined', 'event_created', 'event_updated', 'chat',
  'cohost', 'host_said', 'door_open', 'arrived', 'thanks', 'introduction', 'connected', 'matched', 'sunday', 'lore', 'bet_said', 'bet_settled', 'down', 'merge_ask', 'merge_yes', 'merge_on', 'merge_popped', 'album',
  'thread', 'suggested', 'suggestion_yes', 'birthday', 'nudge', 'mention', 'photos', 'offer', 'game']);
export const notification = z.object({
  id,
  kind: notificationKind,
  createdAt: timestamp,
  readAt: timestamp.nullable(),
  /** For a reminder: `24h` (the day before) or `1h`. For `matched`: the name of the second person. For `lore` and bets: which
   *  one. For a merge: the name of the other bubble. For a thread: the
   *  message that started it. For a suggested friend: their name. For a reminder you asked for: its words.
   *  For `photos`: how many. */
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
/** Words people leave around a bubble. */
const placedWords = z.enum(['list', 'question', 'words', 'need', 'thanks', 'lore', 'event', 'picture']);
/** What `words` means for each: the thing's own id, or the get-together's for host words and thank-you notes. */
export const wordsKind = z.enum([...placedWords.options, 'introduction', 'merge_ask']);
export const reportTarget = z.union([
  z.object({ postId: id }),
  z.object({ replyId: id }),
  z.object({ messageId: id }),
  z.object({ chatMessageId: id }),
  z.object({ words: wordsKind.exclude(['thanks']), id }),
  z.object({ words: z.literal('thanks'), id, authorId: id }),
  /** Somebody, rather than something they wrote. Goes to the operator, not to a bubble's hosts. */
  z.object({ personId: id }),
]);
export const reportReceipt = z.object({ id, status: z.literal('received') });
export const report = z.object({
  id,
  kind: z.enum(['post', 'reply', 'chat', ...placedWords.options]),
  reason: reportReason,
  detail: z.string(),
  /** What the content says now, or what it said when reported if it has gone. */
  excerpt: z.string().nullable(),
  postId: id.nullable(),
  replyId: id.nullable(),
  /** The get-together it belongs to, so a host can go and look. */
  eventId: id.nullable(),
  createdAt: timestamp,
  author: z.object({ userId: id, displayName: z.string() }).nullable(),
});
export const reportList = z.array(report);
export const reportAction = z.enum(['remove', 'dismiss']);
/** Bubbles you have muted. A muted bubble sends no push alerts; its notifications still appear in your inbox. */
export const mutedBubbles = z.array(id);
/** Whether one bubble is muted right now. `until` is null when the mute lasts until you turn it back on. */
export const muteState = z.object({ muted: z.boolean(), until: timestamp.nullable() });
export type MuteState = z.infer<typeof muteState>;
/** A card Fizz posted in a bubble: a birthday today, or a game's winner. It is a chat message, so it takes replies and reactions. */
export const fizzCard = z.object({ kind: z.enum(['birthday', 'winner']), subjectId: id.nullable(), gameId: id.nullable(), message: chatMessage });
export const fizzCards = z.array(fizzCard);
export type FizzCard = z.infer<typeof fizzCard>;

/** A game a bubble runs: a daily check-in or a question of the day. `state` follows the dates and an early end. */
export const game = z.object({
  id,
  bubbleId: id,
  kind: z.enum(['checkin', 'question']),
  title: z.string(),
  activity: z.string().nullable(),
  unit: z.string().nullable(),
  startsOn: eventDate,
  endsOn: eventDate,
  weeks: z.number().int(),
  state: z.enum(['upcoming', 'running', 'complete']),
  endedEarly: z.boolean(),
  players: z.number().int(),
  myPoints: z.number().int(),
  myRank: z.number().int().nullable(),
  playedToday: z.boolean(),
  winners: z.array(z.string()),
});
export type Game = z.infer<typeof game>;
export const games = z.array(game);
/** What to show for a game today: your check-in or the question, and the questions before today. */
export const gameRound = z.object({
  game,
  today: eventDate,
  checkin: z.object({ done: z.boolean(), amount: z.number().nullable() }).nullish(),
  streak: z.number().int().optional(),
  question: question.nullish(),
  past: questions.default([]),
});
export type GameRound = z.infer<typeof gameRound>;
export const leaderboardRow = z.object({ userId: id, name: z.string(), points: z.number().int(), rank: z.number().int() });
export const leaderboard = z.object({ game, rows: z.array(leaderboardRow) });
export type Leaderboard = z.infer<typeof leaderboard>;
export const accountDeletion = z.object({ requestedAt: timestamp, deleteAfter: timestamp }).nullable();

/** What changed, never what it contains. The app refetches under its own access. */
/** A sticker and a built-in cover look, picked on the post. */
export const postFlair = z.object({ sticker: z.string().optional(), cover: z.string().optional() });
/** The flair a post may be written with. */
export const postFlairInput = z.object({ sticker: z.string().min(1).max(16).optional(), cover: z.string().regex(/^[a-z_]{2,16}$/).optional() }).strict();
/** Two to six distinct choices for a poll. */
export const postPollInput = z
  .array(z.string().trim().min(1, 'Use 1–60 characters for each choice.').max(60, 'Use 1–60 characters for each choice.'))
  .min(2, 'Give the poll 2–6 choices.')
  .max(6, 'Give the poll 2–6 choices.')
  .refine((choices) => new Set(choices.map((c) => c.toLowerCase())).size === choices.length, 'Each choice should be different.');
/** What a reply recommends, and what its author gave it. */
const replyRec = z.object({ thingId: id, title: z.string(), list: z.string(), n: z.number() });
/** A bubble's own page, in one read. Everyone is an id; `people` has the names, including those who left. */
export const frontPost = z.object({
  id,
  kind: z.enum(['tea', 'rec', 'plan']),
  by: id,
  at: timestamp,
  title: z.string(),
  body: z.string(),
  photos: z.array(z.string()),
  thingId: id.nullable(),
  /** Whether it asks the bubble for something, and who said they can help. */
  asks: z.boolean(),
  helpers: z.array(id),
  /** Who is tagged, and the words in the post that name them. */
  tags: z.array(z.object({ id, said: z.string() })).default([]),
  canRemove: z.boolean(),
  loves: z.array(id),
  /** Who gave each other reaction. */
  reacts: z.partialRecord(chatReactionKey, z.array(id)).default({}),
  replies: z.array(z.object({ id, by: id, text: z.string(), rec: replyRec.nullable().default(null) })),
  flair: postFlair.nullable().default(null),
  /** Each choice, and who picked it. Everyone has one vote. */
  poll: z.object({ options: z.array(z.object({ id, text: z.string(), votes: z.array(id) })) }).nullable().default(null),
  plan: z.object({ eventId: id, date: z.string(), time: z.string(), place: z.string(), going: z.array(id), unsure: z.array(id) }).nullable(),
});
export const front = z.object({
  people: z.array(z.object({ id, name: z.string(), here: z.boolean() })),
  posts: z.array(frontPost),
  things: z.array(
    /** `list` is empty when it isn't on one. */
    z.object({ id, list: z.string(), title: z.string(), by: id.nullable(), photo: z.string().nullable(), scores: z.array(z.object({ by: id, n: z.number(), text: z.string() })), wants: z.array(id) }),
  ),
  albums: z.array(z.object({ id, title: z.string(), at: timestamp, canRename: z.boolean(), photos: z.array(attachment.extend({ by: id, at: timestamp })) })),
  lines: z.array(z.object({ id, text: z.string(), by: id.nullable(), story: z.string(), at: timestamp, canRemove: z.boolean() })),
});
/** The card under your bubbles: the newest posts, and old albums. */
export const latestCard = z.object({ bubbleId: id, name: z.string(), post: frontPost, photo: z.string().nullable(), score: z.number().nullable() });
export const memoryCard = z.object({ bubbleId: id, albumId: id, title: z.string(), at: timestamp, photo: z.string(), people: z.array(z.object({ id, name: z.string() })) });
export const frontCards = z.object({ latest: z.array(latestCard), memories: z.array(memoryCard) });
export const headline = z.string().trim().min(1, 'Write a headline.').max(120, 'Use up to 120 characters for the headline.');
export const FRONT_PHOTOS = 10;

export const liveScope = z.enum(['feed', 'events', 'members', 'invitations', 'dm', 'notifications', 'introductions', 'chat', 'list', 'question', 'titles', 'lore', 'down', 'merge']);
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
export type ChatUpdate = z.infer<typeof chatUpdate>;
export type UpdateDraft = z.infer<typeof updateDraft>;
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
export type EventPhase = z.infer<typeof eventPhase>;
export type House = z.infer<typeof house>;
export type Hosted = z.infer<typeof hosted>;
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
export type Front = z.infer<typeof front>;
export type FrontPost = z.infer<typeof frontPost>;
export type PostFlair = z.infer<typeof postFlair>;
export type CoverArtReply = z.infer<typeof coverArtReply>;
export type LatestCard = z.infer<typeof latestCard>;
export type MemoryCard = z.infer<typeof memoryCard>;
export type FrontCards = z.infer<typeof frontCards>;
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
export type WordReactionKey = z.infer<typeof wordReactionKey>;
export type ChatReactionKey = z.infer<typeof chatReactionKey>;
export type ReactionSummary = z.infer<typeof reactionSummary>;
export type Post = z.infer<typeof post>;
export type Reply = z.infer<typeof reply>;
export type FeedCursor = z.infer<typeof feedCursor>;
export type FeedPage = z.infer<typeof feedPage>;
export type PostThread = z.infer<typeof postThread>;
export type BubbleTheme = z.infer<typeof bubbleTheme>;
export type BubbleVibe = z.infer<typeof bubbleVibe>;
export type NameStyle = z.infer<typeof nameStyle>;
export type BubbleBackdrop = z.infer<typeof bubbleBackdrop>;
export type BubbleCover = z.infer<typeof bubbleCover>;
export type BubbleLook = z.infer<typeof bubbleLook>;
export type BubbleLookInput = z.input<typeof bubbleLookInput>;
export type ChatMessage = z.infer<typeof chatMessage>;
export type ChatPage = z.infer<typeof chatPage>;
export type ListCategory = z.infer<typeof listCategory>;
export type ListItem = z.infer<typeof listItem>;
export type ListPair = NonNullable<z.infer<typeof listPair>>;
export type Question = z.infer<typeof question>;
export type WriteQuestionInput = z.input<typeof writeQuestionInput>;
export type Bubble = z.infer<typeof bubble>;
export type BubbleMember = z.infer<typeof bubbleMember>;
export type Account = z.infer<typeof account>;
export type InviteReply = z.infer<typeof inviteReply>;
export type ReceivedInvitation = z.infer<typeof receivedInvitation>;
export type Profile = z.infer<typeof profile>;
export type IssuedInvitation = z.infer<typeof issuedInvitation>;
export type ReferralReview = z.infer<typeof referralReview>;
export type CreateBubbleInput = z.input<typeof createBubbleInput>;
export type UpdateBubbleDetailsInput = z.input<typeof updateBubbleDetailsInput>;
export type AcceptInviteInput = z.infer<typeof acceptInviteInput>;
export type ReportReason = z.infer<typeof reportReason>;
export type ReportTarget = z.infer<typeof reportTarget>;
export type ReportReceipt = z.infer<typeof reportReceipt>;
export type Report = z.infer<typeof report>;
export type ReportAction = z.infer<typeof reportAction>;
export type AccountDeletion = z.infer<typeof accountDeletion>;
export type TitleKey = z.infer<typeof titleKey>;
export type Title = z.infer<typeof title>;
export type SettledTitle = z.infer<typeof settledTitle>;
export type TitlesPage = z.infer<typeof titlesPage>;
export type Sunday = z.infer<typeof sunday>;
export type Season = z.infer<typeof season>;
export type Lore = z.infer<typeof lore>;
export type Bet = z.infer<typeof bet>;
export type BetHours = z.infer<typeof betHours>;
export type BetList = z.infer<typeof betList>;
export type BetResult = z.infer<typeof betResult>;
export type BetSide = z.infer<typeof betSide>;
export type BubbleCard = z.infer<typeof bubbleCard>;
export type CallBetInput = z.input<typeof callBetInput>;
export type AskMergeInput = z.input<typeof askMergeInput>;
export type Down = z.infer<typeof down>;
export type MergeAfter = z.infer<typeof mergeAfter>;
export type MergeAsk = z.infer<typeof mergeAsk>;
export type MergeOffer = z.infer<typeof mergeOffer>;
export type Merges = z.infer<typeof merges>;
export type PastMerge = z.infer<typeof pastMerge>;
export type AlbumCard = z.infer<typeof albumCard>;
export type ChatThread = z.infer<typeof chatThread>;
export type Suggestion = z.infer<typeof suggestion>;
export type Birthday = z.infer<typeof birthday>;
export type Nudge = z.infer<typeof nudge>;
export type AgentStep = z.infer<typeof agentStep>;
export type PersonPage = z.infer<typeof personPage>;
export type AlbumFile = z.infer<typeof albumFile>;
export type Album = z.infer<typeof album>;
export type LoreCursor = z.infer<typeof loreCursor>;
export type WriteLoreInput = z.input<typeof writeLoreInput>;
