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

export type Role = z.infer<typeof role>;
export type Bubble = z.infer<typeof bubble>;
export type BubbleMember = z.infer<typeof bubbleMember>;
export type Account = z.infer<typeof account>;
export type ReceivedInvitation = z.infer<typeof receivedInvitation>;
export type Profile = z.infer<typeof profile>;
export type IssuedInvitation = z.infer<typeof issuedInvitation>;
export type ReferralReview = z.infer<typeof referralReview>;
export type CreateBubbleInput = z.input<typeof createBubbleInput>;
export type AcceptInviteInput = z.infer<typeof acceptInviteInput>;
