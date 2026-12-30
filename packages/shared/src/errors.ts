export type BubbleErrorCode =
  | 'unauthenticated'
  | 'email_not_verified'
  | 'profile_required'
  | 'invalid_input'
  | 'forbidden'
  | 'cannot_message'
  | 'not_found'
  | 'invitation_unavailable'
  | 'request_conflict'
  | 'admin_limit'
  | 'host_limit'
  | 'last_admin'
  | 'too_many_pending'
  | 'already_member'
  | 'already_invited'
  | 'already_connected'
  | 'already_listed'
  | 'not_member'
  | 'version_conflict'
  | 'game_limit'
  | 'game_closed'
  | 'already_answered'
  | 'network'
  | 'invalid_response'
  | 'unknown';

export class BubbleError extends Error {
  readonly code: BubbleErrorCode;

  constructor(code: BubbleErrorCode, message: string) {
    super(message);
    this.name = 'BubbleError';
    this.code = code;
  }
}

// The server's messages are part of the database contract (pgTAP asserts them), so they are matched here.
const byMessage: [RegExp, BubbleErrorCode][] = [
  [/verified email/i, 'email_not_verified'],
  [/display name first/i, 'profile_required'],
  [/different input/i, 'request_conflict'],
  [/No active invitation|No invitation available|invitation link can’t be used/i, 'invitation_unavailable'],
  [/host at most three|hosts three bubbles/i, 'host_limit'],
  [/at most three admins/i, 'admin_limit'],
  [/at least one admin|take over as admin/i, 'last_admin'],
  [/too many pending/i, 'too_many_pending'],
  [/already a member|already in that bubble/i, 'already_member'],
  [/already has a pending invitation/i, 'already_invited'],
  [/already connected/i, 'already_connected'],
  [/already on the List/i, 'already_listed'],
  [/not an active member/i, 'not_member'],
  [/changed by someone else|pins changed|already has that/i, 'version_conflict'],
  [/two games at a time|already has a question of the day/i, 'game_limit'],
  [/already answered|You already answered/i, 'already_answered'],
  [/game is already over|game has no check-in|game is not running/i, 'game_closed'],
  [/can't send messages/i, 'cannot_message'],
  [/Only a bubble admin|Only the author|Only the organizer|Only the host|Only the guests|Only the two bubbles|Use leave|row-level security|can only introduce|can’t introduce/i, 'forbidden'],
  [/not found|not available|no longer available|No referral available/i, 'not_found'],
  [/^(Use a |Use 1–|Use up to |Use up the |Enter a |Choose |Provide |You can pin |A request id|Keep the |Check the links|Check the people|You can open the door|You can thank|The door isn’t|This get-together is over|You’re the host|This bet is|You called it|One merge at a time)/, 'invalid_input'],
];

/** Normalizes anything thrown by a Supabase call into a BubbleError with a stable code. */
export function toBubbleError(error: unknown): BubbleError {
  if (error instanceof BubbleError) return error;
  const { message = '', code } = (error ?? {}) as { message?: string; code?: string };
  if (code === '42501') return new BubbleError('forbidden', 'You do not have access to that.');
  if (code === 'PGRST301' || code === 'PGRST302' || /JWT/.test(message)) {
    return new BubbleError('unauthenticated', 'Your session has ended. Sign in again.');
  }
  for (const [pattern, mapped] of byMessage) if (pattern.test(message)) return new BubbleError(mapped, message);
  // The last three come from the gateway when a service behind it is down.
  if (/fetch|network|timed? ?out|name resolution|upstream|service unavailable/i.test(message)) {
    return new BubbleError('network', 'Could not reach bubbled. Check your connection and try again.');
  }
  return new BubbleError('unknown', message || 'Something went wrong. Try again.');
}
