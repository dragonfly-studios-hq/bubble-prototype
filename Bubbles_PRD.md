# Bubbles | Product requirements

**Private beta · Draft 1.0 · December 21, 2026**  
**Platforms** — iOS via TestFlight and mobile web  
**Companion documents** — [Technical design](Bubbles_Technical_Design.md) · [Cost breakdown](Bubbles_Cost_Breakdown.md)

## 1. What we are building

Bubbles gives groups of people who know each other a private place to share life updates, remember recommendations and make plans. Each group is a **bubble**. People can belong to several bubbles and choose where each post goes.

**Beta question** — Will friends return to an invitation-only group to act on something another member shared, even when the organizer stops prompting them?

**Pilot** — Start with 10–20 groups of roughly 5–15 people. Expand toward 100–500 registered testers once privacy and reliability checks pass. Invite groups with different routines, such as a weekly run club, a family and friends who meet occasionally.

## 2. A complete member journey

1. Maya creates a bubble called Saturday Brunch. She invites Dev by email. He opens the link on mobile web, verifies the address and accepts.
2. Dev refers Ana. Maya approves the referral. Ana joins only after accepting her own invitation.
3. Ana posts “I ate at Marufuku Ramen,” adds a photo and opts into a recommendation. The group can find it later under **Bubble info → Recommendations**.
4. Dev opens the original post, asks the group about Saturday and creates a date poll. Maya votes and RSVPs. The confirmed event appears on Home.
5. Maya privately replies to Ana about a ride. Only their DM contains the reply. Other members see the original discussion.
6. The next day, Ana sees a short bio generated from her onboarding answers. She edits it and shares it with Saturday Brunch. Her other bubbles see nothing.

## 3. Product scope

The requirements below define the proposed beta. The decisions in section 7 are working defaults that can change before release.

### B01 · Accounts and profiles

- Support verified email sign-in on both platforms. Preserve an invitation through authentication. A signed-in user can also find pending invitations for their verified address.
- Require a display name. Offer a photo, a manually written bio, interests and optional personality questions. Let people skip questions, revisit them and opt out of generation.
- Show another member only the bubble names they share with the viewer. Keep email, personality answers and unshared bios private.
- A user without memberships sees **Create a bubble** and pending invitations. There is no public directory or open join link.

**Acceptance** — An invited person can start on web and continue on iOS with the same account. Someone viewing their profile cannot discover unrelated group names or private answers.

### B02 · Membership and administration

| Actor | Allowed actions |
|---|---|
| Creator | Create a named bubble, become its first admin and invite others |
| Admin | Invite, approve or decline referrals, revoke pending invites, manage members and assign admins |
| Member | Refer someone, contribute content, pin or mute the bubble and leave |
| Invitee | Review limited invitation details, accept or decline |

- Allow one to three admins per active bubble, including the creator. The last admin must transfer the role before leaving or explicitly close the bubble.
- Use email-bound, single-use invitations that expire after seven days. Reissuing a link invalidates its predecessor. Approval of a referral creates an invitation.
- Removing someone or leaving ends access to bubble history, files, live updates and future reminders. Other memberships remain intact.

**Acceptance** — A forwarded link fails for a different email. Two simultaneous promotions cannot create a fourth admin. A removed member reopening a saved post link sees no content.

### B03 · Home

| Section | First version |
|---|---|
| Recommended actions | Pending invitations, referrals awaiting admin review, open polls and events awaiting an RSVP |
| Pinned bubbles | Personal, reorderable shortcuts across devices |
| Recent conversations | Recent bubble threads and DMs, labelled by source and ordered by latest activity |
| Upcoming events | Next confirmed gatherings across joined bubbles, displayed in the viewer’s time zone |
| Daily Bio | Private preview with edit, share and dismiss actions for opted-in members |

**Acceptance** — Tapping a prompt opens the correct item. Completing an RSVP clears the prompt on both clients. Empty sections collapse. A first-time creator sees an invitation action.

### B04 · Feed, media and recommendations

- Each bubble has a chronological feed. Members can post a major life update, plain update, activity, event or shared Daily Bio. Support threaded replies and reactions.
- Offer activity choices such as **I ate**, **I watched**, **I read**, **I went** and **I made**. Allow a custom title and optional commentary.
- Default to **Just sharing**. Members can explicitly add a verdict such as **Highly recommend**, **Mixed** or **Would skip**.
- Support multiple photos, short videos and GIFs on every post type, including events. Preserve the draft after a failed upload and allow retry or removal.
- In **Bubble info**, show members, admins, past and upcoming events, and recommendation history grouped or filtered by activity type. Open the original thread from each entry.

**Acceptance** — Sharing a restaurant without a verdict leaves it out of history. Adding, editing or clearing a verdict updates the same entry. Deleting the post removes the entry. Other bubbles never inherit it.

### B05 · Events

- Support a fixed date or a date poll, start time, time zone, in-person location or online link, optional choice polls and Yes/No/Maybe RSVPs.
- Let the organizer finalize a date, edit or cancel a gathering and create weekly or monthly series. Show proposed dates separately from confirmed events.
- Each occurrence has its own RSVPs, votes and pictures. Members can open past gatherings from Bubble info.

**Acceptance** — Voting for dinner and RSVPing this Friday leaves next Friday untouched. A cancelled event disappears from upcoming events and stops generating reminders.

### B06 · DMs and private replies

- Allow two people with an active shared bubble to start or continue one DM thread, even if they share multiple bubbles. Support text, photos, videos and GIFs.
- **Reply privately** on a bubble post or reply opens a DM with the author and clearly names the recipient before sending. Show a link to the source only while access permits.
- Maintain unread counts across devices. Allow blocking and reporting. A block prevents new DMs in either direction.

**Acceptance** — A private reply causes no group reply, count change or group notification. If the pair loses its last shared bubble, the working policy in section 7 applies.

### B07 · Daily Bio

During profile creation, offer interests and 5–10 optional prompts. Examples include “What role do you play on a group trip?”, “What do friends ask you for advice about?” and “What kind of humour feels like you?”

**Example** — For someone who likes travel, plans group trips and enjoys dry humour, a draft might read “I have a spreadsheet for spontaneous adventures.”

- Explain what will be sent to the AI provider. Require opt-in. Use approved traits and recent generated bios only. Exclude DMs, group content, contact details and private free-text answers by default.
- Generate once on the first visit of each local day. Return the same draft across devices. Offer edit, regenerate, history, delete, disable and share controls.
- Keep each draft private. The user previews the final text, selects one or more bubbles and explicitly shares. Show the destination list before posting.
- If generation fails, keep Home usable and offer retry or manual writing. Avoid invented personal events, sensitive inferences and repetitive jokes.

**Acceptance** — Opening the app twice does not generate twice. Sharing to two of three bubbles creates two independent posts. Disabling generation stops future requests and preserves the manually written profile bio.

### B08 · Notifications, safety and privacy

- Provide in-app notifications on both platforms and opt-in iOS push for invitations, messages, replies and reminders. Support per-bubble mute and privacy-preserving previews.
- Let members report content, block DMs, delete their own posts and request account deletion. Give admins a way to remove reported group content and members. Route private-message reports to the beta operator.
- Explain access rules, AI processing, retention and deletion in plain language before enrollment. Document a support contact and a reporting workflow.

**Acceptance** — A muted bubble produces no optional push alerts. A private-message report does not grant a bubble admin access to the conversation.

## 4. How we will evaluate the beta

Proposed targets guide the pilot. Evaluate both raw counts and percentages while the sample is small.

| Measure | Definition | Initial target |
|---|---|---:|
| Seven-day activation | New bubbles reaching three members and two distinct contributors within seven days, divided by bubbles at least seven days old | ≥60% |
| Week-four group retention | Activated groups with at least two distinct contributors on days 22–28 after creation, divided by activated groups old enough to measure | ≥40% |
| Invitation conversion | Unique invitations accepted within seven days, excluding reissues and revoked invitations | ≥50% |
| Recommendation reuse | Unique viewers opening an original thread from history, divided by unique history viewers per week | Track baseline |
| Daily Bio sharing | Members sharing at least one draft divided by members viewing a draft that week | Track baseline |

For group metrics, count posts, replies, votes and RSVPs. Exclude passive opens, private DMs and automatic generation. Track aggregate events without recording message text, photos or personality answers.

## 5. Delivery and launch gates

| Milestone | Demonstration required |
|---|---|
| 1 · Shared web beta | Two real accounts join by invitation, post and reply from separate sessions. A third account cannot read the thread. |
| 2 · iOS and mobile web | One person signs in on both clients. Posts, uploads, unread counts and membership changes converge after reconnect. |
| 3 · Social features | Complete the member journey in section 2, including the date poll, private reply and selective bio sharing. |
| 4 · Pilot release | Pass the [technical release checks](Bubbles_Technical_Design.md#9-release-checks), verify TestFlight and the HTTPS web build, and confirm support and usage monitoring. |

**Release blockers** — Any cross-bubble disclosure, lost acknowledged write, unauthorized DM or automatic publication of a private bio. Pause expansion until each issue is fixed and covered by a regression test.

## 6. Outside the initial beta

Android distribution, public discovery, paid subscriptions, algorithmic feed ranking, AI analysis of private conversations, automated weekly recaps and long-form video streaming. A desktop-specific redesign can follow feedback on mobile web.

## 7. Decisions to confirm

| Decision | Proposed default | Why it matters |
|---|---|---|
| Access to old posts | New members see existing bubble history. Show this clearly before an admin invites someone. | Determines who can read earlier posts and recommendations |
| Last shared bubble lost | Keep existing DMs readable, disable new sends and hide inaccessible source previews | Preserves conversations while enforcing the shared-bubble rule |
| Additional sign-in methods | Start with verified email. Add Apple and Google sign-in later. | Keeps the first invitation flow consistent across clients |
| Bio generation and sharing | Generate on first daily visit, allow three alternatives, retain drafts for 30 days. Published copies remain until separately deleted. | Sets privacy expectations and bounds API usage |
| Media limits | Up to four attachments per post or DM, 30 seconds per video, 20 MB per file after compression | Controls mobile upload time and hosting costs |

## 8. Starting point

The [tested prototype commit](https://github.com/utkarshroy17/bubble-prototype/tree/1a2c8c00c6583dc88fe1044e701c922e101538ce) demonstrated a local feed, recommendations and recurring plans. A separate project README describes Supabase account and invitation work plus mock DMs. Confirm which newer files exist before estimating reuse. All release gates require real accounts and shared persistence.
