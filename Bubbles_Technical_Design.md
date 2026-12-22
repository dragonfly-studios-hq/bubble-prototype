# Bubbles | Technical design

**Private beta · Draft 1.0 · December 21, 2026**  
**Scope** — iOS, mobile web and a shared managed backend for 100–500 registered testers  
**Companion documents** — [Product requirements](Bubbles_PRD.md) · [Cost breakdown](Bubbles_Cost_Breakdown.md)

## 1. Architecture decision

Use a single Supabase project for the live beta. PostgreSQL owns persistent state and authorization. Both clients use the same typed API contracts. Database functions handle atomic operations. Edge Functions integrate with email, push and AI providers. Keep separate API servers, Redis and dedicated video infrastructure out of the initial deployment.

The first deliverable is a complete invite → join → post → reply flow on mobile web with three test accounts. Two should be able to participate and one must be denied. Build the native client against those tested contracts.

| Component | Choice | Responsibility |
|---|---|---|
| iOS | React Native, Expo, TypeScript, TestFlight | Native navigation, media picker, secure session storage, push and deep links |
| Mobile web | Existing responsive web UI, incrementally migrated to TypeScript, static Netlify deployment | Browser onboarding, invite fallback and core feature parity |
| Shared client package | TypeScript, generated database types and schema validation | Commands, queries, cursors, error codes and shared test fixtures |
| Backend | Supabase Auth, PostgreSQL, Data API and Edge Functions | Identity, permissions, business rules and third-party calls |
| Live updates | Private Realtime Broadcast channels | Signal that authorized clients should refresh changed records |
| Media | Private Supabase Storage buckets | Direct uploads and controlled reads |
| Jobs | PostgreSQL outbox, Supabase Queues and Cron | Reliable delivery attempts, reminders, cleanup and retries |
| External providers | Resend, Expo Push Service and OpenAI Responses API | Mail, iOS push and Daily Bio drafts |

## 2. Migration from the prototype

The [reviewed GitHub commit](https://github.com/utkarshroy17/bubble-prototype/tree/1a2c8c00c6583dc88fe1044e701c922e101538ce) writes the whole demo to an IndexedDB key named `snapshot`. In a two-tab test, a saved reply vanished after a stale tab created a bubble. A reload showed the original reply count. Replacing each full snapshot with a full server snapshot would reproduce the same failure.

1. Locate the newer account portal and SQL migration described in the supplied README. Review its grants, sign-in callback, invitation implementation and tests before introducing new migrations. Their deployment is unverified.
2. Preserve the mock experience as an isolated demo build. Keep sample users, fixed dates, reset controls and fixture data out of real accounts. Never import demo snapshots into live tables.
3. Replace `BubbleStore.write` calls with narrow operations such as `create_post`, `add_reply` and `set_rsvp`. Generate stable request IDs on the client. Persist each change independently.
4. Replace hard-coded Home prompts and client-side full-feed sorting with scoped, paginated reads. Reuse activity labels, layout, event examples and UI tests. Rebuild native components in React Native.
5. Run the two-tab regression and membership tests before adding new content types. Keep browser storage for drafts and cached reads only. Clear user-scoped data on sign-out or access loss.

## 3. Data model

Use UUIDs, server-assigned UTC timestamps and foreign keys. Store IANA time zone names for daily generation and recurring plans. Profile display names are mutable labels. All references use IDs.

| PRD | Principal tables | Constraints and ownership |
|---|---|---|
| B01 | `profiles`, `user_preferences` | Profile ID references the Auth user. Keep email in Auth. Time zone and preferences are owner-only. |
| B02 | `bubbles`, `bubble_members`, `invitations`, `referrals` | One current membership per bubble and user. Roles are admin or member. Store status, joined/left timestamps, invite digest, intended email, expiry and decision. |
| B03 | `pinned_bubbles`, `notification_preferences` | Per-user pin order and mute state. Ignore pins for inactive memberships. |
| B04 | `posts`, `replies`, `reactions`, `activities`, `recommendations` | A post belongs to one bubble. Activity extends one post. An optional unique recommendation references that activity. Derive history by query. |
| B05 | `event_series`, `event_occurrences`, `rsvps`, `polls`, `poll_options`, `votes` | Series holds recurrence and local time. Each occurrence has an ID and status. Unique RSVP per occurrence and member. Bind each vote to a valid option of its poll. |
| B06 | `dm_threads`, `messages`, `dm_read_state`, `blocks` | Unique ordered pair of distinct user IDs. Messages can reference an original post or reply. One read cursor per participant and thread. |
| B07 | `interests`, `user_interests`, `personality_questions`, `personality_answers`, `bio_preferences`, `daily_bios`, `bio_variants`, `bio_shares` | Private daily record unique on user and local date. Variants belong to that record. Sharing links an approved text copy to a post in each selected group. |
| B08 | `device_tokens`, `notifications`, `reports`, `outbox` | Scope notifications and devices to owners. Restrict reports to authorized reviewers. Deduplicate delivery jobs by event and destination. |
| Shared | `media_objects`, `attachments`, `request_keys` | Each attachment has exactly one parent. Record owner, content type, byte size, object key, visibility scope and upload state. Deduplicate mutations by actor, operation and request ID. |

**Indexes** — Start with active memberships by user and by bubble, posts by `(bubble_id, created_at DESC, id DESC)`, replies by post and time, events by bubble and start, messages by thread and sequence, and pending invitations by normalized email. Use keyset pagination with a stable ID tie-breaker. Review actual query plans before adding indexes.

## 4. Authorization and state changes

Enable [row-level security](https://supabase.com/docs/guides/database/postgres/row-level-security) on exposed tables, grant only necessary operations and keep sensitive tables in an unexposed schema. If available, preserve the account beta’s `bubble_private` boundary. Derive actors from the verified session. Clients cannot assign their own author, admin role or trusted email.

| Resource | Read rule | Mutation rule |
|---|---|---|
| Bubble content and attachments | Current active member of an active bubble | Current members create. Authors edit their own content. Admins may moderate within their bubble. |
| Membership and admission | Member directory scoped to active members. Invite details limited to recipient and authorized admins. | Transactional functions enforce admin rights, referral approval and recipient acceptance. |
| Profile | Self or authorized shared-member view | Owner only. Return only shared bubble names to other members. |
| DMs | Thread participants only, including retained history | Require a current shared bubble and no block on every send. Admin status grants no DM access. |
| Personality and bio drafts | Owner only | Owner-approved generation and sharing. Published text inherits the destination bubble’s rules. |

### Admission and admin limits

- **Invitation** — Generate a random token, persist its digest and set a seven-day expiry. Email a single-use link. Support acceptance from the authenticated invite list after the same verified-email check. Avoid logging raw links. Lock the invite row, check state and recipient, write membership and mark accepted in one transaction.
- **Referral** — A member proposes an email. An admin approves or declines. Approval creates a pending invitation. Limit repeated submissions and return generic responses to avoid account enumeration.
- **Admin changes** — Serialize role changes by locking the bubble row. Count active admins inside the transaction. Reject a fourth admin or a departure that leaves an active bubble without an admin. Transfer and departure commit together.
- **Revocation** — Reject future reads and writes, cancel pending notifications, drop subscriptions and invalidate cached content. Already downloaded bytes cannot be recalled. Recheck authorization when resolving every private reply source.

## 5. Client contracts and delivery semantics

The names below describe proposed operations. Map `rpc` calls to PostgreSQL functions and `edge` calls to authenticated Edge Functions. Use the same contract tests on web and iOS.

| Operation | Key inputs | Result |
|---|---|---|
| `rpc.create_bubble` | Name, description, request ID | Bubble and first admin, atomically |
| `edge.invite` / `rpc.accept_invite` | Bubble and recipient / token or pending invite ID | Delivery state / active membership |
| `rpc.refer` / `rpc.review_referral` | Bubble, email / referral ID, decision | Pending referral / invitation or decline |
| `rpc.get_home` | Viewer session, section limits | Actions, pins, recent threads and DMs, next events and bio status |
| `rpc.list_feed` / `rpc.create_post` | Bubble, cursor / kind, text, activity, verdict, attachment IDs | Authorized page / committed post |
| `rpc.add_reply` / `rpc.set_verdict` | Post, text or verdict, expected version on edits | New reply / updated recommendation history |
| `rpc.create_event` / `rpc.set_rsvp` / `rpc.vote` | Schedule and zone / occurrence / poll and choice | Committed plan or member response |
| `edge.begin_upload` / `edge.finish_upload` | Destination, size and type / upload ID | Scoped upload permission / verified object ID |
| `rpc.send_dm` / `rpc.mark_read` | Recipient, optional source, text and files / thread cursor | Canonical thread, message sequence / monotonic read state |
| `edge.daily_bio` / `rpc.share_bio` | Generate or retry / approved variant, edited text, destinations | Private draft or pending status / created post IDs |

**Write contract** — Return an acknowledged item only after commit. A retry with the same request ID returns the original result. Reject reuse with different payloads. Use a version condition for edits and show a conflict if another client saved first. A failed upload must not create a broken post.

**Realtime** — Save the domain change and outbox entry in the same transaction. Send a minimal refresh signal over authorized [private channels](https://supabase.com/docs/guides/realtime/subscribing-to-database-changes). Fetch the actual record under current access rules. On reconnect, reconcile from the last cursor and deduplicate by ID. No message bodies or private quotes in broadcast payloads or push alerts.

**Delivery** — Workers consume [queued jobs](https://supabase.com/docs/guides/queues), recheck membership, mute state and event status, retry transient failures with backoff and isolate repeatedly failing jobs. Deduplicate provider calls where supported. Reconcile missed changes from the database even if push delivery fails.

## 6. Feature-specific design

### Events and Home

Store a local start time and time zone on the event series. Materialize upcoming occurrences in a rolling window with a unique series/date key. Generate each from the original local rule to avoid daylight-saving drift. Clamp a monthly event on the 31st to February’s final day, then return to March 31. Scope dinner votes, photos and RSVPs to the selected gathering. A date poll becomes a confirmed occurrence only after organizer selection.

Home uses bounded queries against the viewer’s active memberships. Rank outstanding decisions by deadline, recent chats by last message or reply, and confirmed events by start time. Derive prompts from unresolved actions. Load the bio independently so that AI latency never delays Home.

### Private replies and media

For a private reply, verify that the recipient authored the source and both participants can access that source when sending. Store the reference and the sender’s new text. Resolve the original preview at read time. Replace revoked or deleted sources with “Original unavailable.” Never copy a bubble attachment into the DM automatically.

Use [private buckets](https://supabase.com/docs/guides/storage/buckets/fundamentals). Clients compress, request scoped upload permission and upload directly. Verify file signature, type, ownership, size and video duration before linking files. Reject unsupported encodings with a retry message. Start with JPEG, PNG, WebP, GIF and client-normalized MP4. Enforce four files, 20 MB per file and 30 seconds per video. Avoid autoplay. Delete abandoned uploads after 24 hours.

Prefer authorized downloads for sensitive files. Where playback requires signed URLs, expire them within 60 seconds and refresh only after an access check. A previously issued URL can work until expiry. Test playback and revocation on physical iPhones.

### Daily Bio

1. Check opt-in, saved IANA time zone and local date. Acquire a unique user/day generation slot before calling the model. A second client receives the saved draft or a pending response. Expire abandoned leases and bound retries.
2. Read only approved traits, interests, tone and a short history of recent generated lines. Keep raw answers, account identifiers, DMs and group activity out of prompts. Treat user text as data. Keep keys in [Edge Function secrets](https://supabase.com/docs/guides/functions/secrets).
3. Call the OpenAI Responses API using `gpt-6-luna` as the initial candidate, `store: false` and a [structured output schema](https://developers.openai.com/api/docs/guides/structured-outputs) containing `bio`, `theme` and `tone`. Request a natural first-person line of at most 120 characters. Reject unsupported claims, sensitive inferences, duplicates and malformed results. Handle refusals and timeouts explicitly.
4. Store the approved draft privately. Allow three user-requested alternatives per local day. Track prompt version, usage, latency and outcome without logging raw prompts. On failure, offer manual entry. Retain drafts for 30 days by default.
5. On explicit sharing, recheck every destination in one transaction. If access changed, fail the batch and let the user revise the selection. Create one independent post per bubble. Draft deletion must not silently delete published posts.

Explain applicable [provider data controls](https://developers.openai.com/api/docs/guides/your-data) during opt-in. Disabling response storage does not eliminate all provider retention. Test quality using varied fictional profiles over 30 simulated days before enabling generation broadly.

## 7. Operations and privacy

- Use local Supabase and synthetic fixtures for development. Run schema and policy tests in CI. Keep the single hosted beta project separate from local development.
- Ship backward-compatible migrations before either client. Maintain compatibility with earlier TestFlight builds. Use independent flags for AI, video and push. Roll back a client without reversing committed user data.
- Keep private payloads, invite tokens, signed URLs and emails out of analytics and crash logs. Disable session replay on private surfaces. Track aggregate activation, response times, failed sends, queue age, upload failures and provider usage.
- Apply per-account and per-IP limits to authentication, invites, generation and uploads. Route abuse reports to a restricted review queue. Document account deletion and media cleanup before onboarding testers.
- Test database restore on an isolated target. [Database backups exclude Storage objects](https://supabase.com/docs/guides/platform/backups). Decide whether to fund independent media backups before promising recovery of user uploads.
- Watch egress, storage, live connections, message fan-out, function calls and daily email quotas. Add workers, cache or separate services only after measurements identify a bottleneck.

## 8. Implementation sequence

| Stage | Deliverable | Exit condition |
|---|---|---|
| 1 | Verify the newer account code, model access rules and migrate the first web flow | Real accounts, invite-only admission and two-tab regression pass |
| 2 | Implement iOS shell, shared contracts, Home and media | Same account works across both platforms, including reconnect |
| 3 | Complete recommendations, events, DMs and notifications | Private replies and per-occurrence tests pass |
| 4 | Add personality onboarding and Daily Bio | Consent, generation limits and selective sharing pass |
| 5 | Run the pilot, measure cost and review failures weekly | No unresolved privacy or acknowledged-write-loss defects |

## 9. Release checks

Run with two members, a nonmember, a removed member and two concurrent clients. Automate SQL and policy tests with pgTAP, browser journeys with Playwright and native smoke tests with Maestro or equivalent.

| Test | Expected result |
|---|---|
| B01–02 · Wrong email, expired, revoked or reused invite | No unauthorized membership or group content returned |
| B02 · Two admins concurrently fill the final slot | Exactly one promotion succeeds. Last-admin departure is guarded. |
| B03–04 · Reply in tab A, create a bubble in stale tab B, reload both | Both changes survive. Retrying either request creates no duplicate. |
| B04 · Edit or clear a recommendation and remove a member | Correct history, no new reads or media grants for the former member |
| B05 · Two Fridays, month-end and daylight-saving transition | Separate answers and media, stable local schedule, correct reminder cancellation |
| B06 · Private reply, block, source deletion and loss of last shared group | No group leak, no forbidden sends, no unauthorized quote or file preview |
| B07 · Two devices open together, provider times out, share to selected groups | One generation slot, usable Home, no automatic or duplicate posts |
| B08 · Notifications, offline replay and recovery | No muted or stale reminders, no duplicate messages, documented restore limits |
| Pilot load | Simulate 50 concurrent users. Proposed targets are p95 Home API under 1 second and p95 live message visibility under 2 seconds on a healthy network. Record measured results before expanding. |

These checks are planned for the multi-user beta. Prior prototype testing covered local behavior only.
