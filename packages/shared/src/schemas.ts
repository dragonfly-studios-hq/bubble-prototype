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

export const postKind = z.enum(['update', 'major_update', 'activity']);
// Limits from the design: 4 files per post, 20 MB each after compression, 30 s videos. The server enforces them too.
export const MEDIA_LIMITS = { maxFiles: 4, maxBytes: 20 * 1024 * 1024, maxVideoMs: 30_000 } as const;
export const mediaType = z.enum(['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'video/mp4']);
export const mediaIds = z.array(z.guid()).max(MEDIA_LIMITS.maxFiles, 'Use up to 4 files in a post.');
export const activityType = z.enum([
  'ate', 'watched', 'read', 'went', 'made', 'bought', 'played', 'listened', 'tried', 'hiked', 'ran', 'live_music',
]);
export const verdict = z.enum(['highly_recommend', 'mixed', 'would_skip']);
export const reactionKey = z.enum(['like', 'love', 'laugh', 'wow', 'sad', 'celebrate']);
export const postBody = text(1, 2000, 'Use 1–2000 characters for a post.');
export const activityTitle = text(1, 120, 'Use 1–120 characters for what you did.');
// An activity's commentary is optional, so it may be empty; plain posts use postBody.
export const activityComment = z.string().trim().max(2000, 'Use up to 2000 characters for a comment.');
export const activityInput = z.object({ type: activityType, title: activityTitle, verdict: verdict.nullish() });
export const replyBody = text(1, 1000, 'Use 1–1000 characters for a reply.');
export const feedLimit = z.number().int().min(1).max(50);

export const createBubbleInput = z.object({ name: bubbleName, description: bubbleDescription, requestId });
export const acceptInviteInput = z.union([
  z.object({ token: z.string().min(1) }),
  z.object({ invitationId: id }),
]);

const timestamp = z.string();

export const bubbleMember = z.object({ userId: id, displayName: z.string(), role });
export const sentInvitation = z.object({ id, email: z.string(), expiresAt: timestamp });
export const pendingReferral = z.object({ id, email: z.string(), referredBy: z.string(), createdAt: timestamp });
export const bubble = z.object({
  id,
  name: z.string(),
  description: z.string(),
  role,
  members: z.array(bubbleMember),
  // Only populated for admins.
  invitations: z.array(sentInvitation),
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
});
export const profile = z.object({ userId: id, displayName: z.string(), sharedBubbles: z.array(z.string()) });
export const bubbleRef = z.object({ bubbleId: id });
// The raw token exists only in this response. Show or send it now; it cannot be recovered later.
export const issuedInvitation = z.object({ invitationId: id, token: z.string(), expiresAt: timestamp });
export const referralPending = z.object({ status: z.literal('pending') });
export const referralReview = z.union([issuedInvitation, z.object({ status: z.literal('declined') })]);

export const reactionSummary = z.object({ reaction: reactionKey, count: z.number(), mine: z.boolean() });
export const reactions = z.array(reactionSummary);
export const activity = z.object({ type: activityType, title: z.string(), verdict: verdict.nullable() });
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
  authorId: id,
  authorName: z.string(),
  createdAt: timestamp,
});
export const recommendationPage = z.object({ items: z.array(recommendation), nextCursor: feedCursor.nullable() });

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
export type ReceivedInvitation = z.infer<typeof receivedInvitation>;
export type Profile = z.infer<typeof profile>;
export type IssuedInvitation = z.infer<typeof issuedInvitation>;
export type ReferralReview = z.infer<typeof referralReview>;
export type CreateBubbleInput = z.input<typeof createBubbleInput>;
export type AcceptInviteInput = z.infer<typeof acceptInviteInput>;
