# Bubble

Bubble has two separate experiences. The **account beta** supports real email registration, display names, private bubbles, and invitations through Supabase. The **mock walkthrough** lets visitors explore feeds, plans, and DMs as Utkarsh Roy without a backend. The account portal never reads the demo fixtures or its IndexedDB snapshot.

![Bubble home, showing Utkarsh’s six circles](preview.png)

## Enable real registration and invitations

1. **Database:** Create a Supabase project, then run `supabase link --project-ref YOUR-PROJECT-REF` and `supabase db push` to apply [`supabase/migrations/202612220001_core.sql`](supabase/migrations/202612220001_core.sql). The migration **replaces** the earlier account-beta schema and drops its `bubble_private` data, so don’t apply it to a project that holds accounts you want to keep. Keep `bubble_private` out of the Data API’s exposed schemas. The `public` schema must be exposed for the RPCs. The browser has no direct access to membership, invitation or referral tables.
2. **Email sign-in:** In Supabase Authentication, enable the Email provider, allow new users to sign up, and turn **Confirm email** on. Leave anonymous sign-ins off. Keep the **Confirm signup** and **Magic link** templates pointing to `{{ .ConfirmationURL }}`. Configure **custom SMTP** for delivery to real users; the default service is restricted and rate-limited.
3. **Callback:** In Authentication → URL Configuration, set **Site URL** to your live HTTPS origin. Add the exact account callback to **Redirect URLs**, for example `https://YOUR-SITE.netlify.app/account.html`. Include a deployment subdirectory if applicable. For local testing, also add `http://localhost:8000/account.html`. Open the emailed link in the **same browser** that requested it.
4. **Build:** Get the project URL and **publishable** (`sb_publishable_…`) key from Supabase. If Netlify builds from Git, set `BUBBLE_SUPABASE_URL` and `BUBBLE_SUPABASE_PUBLISHABLE_KEY` in its build environment and redeploy; [`netlify.toml`](netlify.toml) sets the build and publish directory. For a manual build or Netlify Drop, run:

   ```sh
   cd ~/Hustle/bubble-prototype
   npm ci
   export BUBBLE_SUPABASE_URL='https://YOUR-PROJECT-REF.supabase.co'
   export BUBBLE_SUPABASE_PUBLISHABLE_KEY='YOUR_SB_PUBLISHABLE_KEY'
   python3 tools/package-site.py
   ```

   Use Node 22+ for the build. Upload `dist/site/` to your host. The settings are intentionally public; **never use a service-role key, secret key, database password, or SMTP credentials here**. SMTP credentials belong only in Supabase. Without the two build settings the package remains demo-only.

**First two users:** Register with your email, follow the link, and set your display name. You start with no bubbles. Create one, enter your neighbor’s email, and choose **Create invitation link**. Copy the link into a message, or select **Open email draft** and send it yourself. Invitations are not automatically emailed. Your neighbor signs in with the specified email and explicitly accepts; use **Refresh** to see their name in the member list. An already signed-in recipient can also find the pending invite without the link. Links expire after seven days, are single-use, and can be revoked; reissuing one replaces the old link. Forwarding a link to a different email does not grant membership.

Configured deployments open the account portal at `/` and `/account.html`. The **Explore the fictional demo** link opens the walkthrough; older `#/…` demo links still work. Real accounts do not yet have live posts, plans, or DMs.

## Host only the mock demo

1. From this directory run `python3 tools/package-site.py`. It produces **`dist/site/`** and **`dist/bubble-demo.zip`**. The ZIP has `index.html` at its root.
2. Drag **`dist/site/`** onto [Netlify Drop](https://app.netlify.com/drop), or upload its contents to your static host. Only publish that folder, not the repository. No server functions, build step on the host, redirects, or environment variables are needed.
3. Share the HTTPS address from your host. To share a particular seeded thread, profile, or plan, open it and copy the address bar. Routes starting with `#/` work on refresh, including on hosts that serve the site in a subdirectory.

**Preview locally** (from the repository root):

```sh
python3 tools/package-site.py
python3 -m http.server 8000 --bind 127.0.0.1 --directory dist/site
```

Open <http://localhost:8000/>. Stop the preview with Ctrl+C. The localhost address is only for your own machine.

**Preview as an app:** With the local server running, open <http://localhost:8000/app-preview.html> for a phone-sized, interactive view. To install on a phone, host the packaged site over HTTPS and open **`/demo.html`** directly (or choose **Open the demo full screen** from the preview). On iPhone, use Safari → Share → Add to Home Screen, leave **Open as Web App** enabled if shown, then tap **Add**. On Android, use Chrome → menu → **Install app** or **Add to Home screen**. Launch **Bubble** from the home screen. This is a standalone web app, not an App Store build; no developer registration is needed. It needs a connection to load, and its mock data stays local to the browser or installed app.

## A five-minute walkthrough

| Stop | What to try |
|---|---|
| Landers St · neighborhood | Open **Join the Friday stoop** on Home. RSVP, vote on dinner, and switch weeks to see how each gathering has its own guest list. Check the bubble details for members and past plans. |
| SF Fam · friends in SF | Ask Nina about the missed Sausalito ferry, or compare notes in Maria’s movie thread. Open Maria’s profile and tap the Venn diagram to see her shared bubbles with Utkarsh. |
| Undergrad bubs · college friends | Vote for a reunion weekend in **Roommates, reunited**, then read the debate about Dad’s Codenames clue. |
| Run club · running buddies | Congratulate Alyssa on her first nonstop 5K, check the hand-drawn route, and join the Saturday run. |
| GTA online · gaming friends | Read about the kart race that ended on the podium a little early. Open **Friday in the lobby** and vote on the crew’s next race. |
| Cooking club · recipe exchange | Use **Inside the recipe thread** on Home. Read Nina’s scallion pancake recipe and her fix for dough that springs back. Reply, then post a **Made** activity of your own. |

Each bubble’s chronological feed has two actions: **Create post** and **Create plan**. The post composer starts with no activity selected. Write a body or use **+ Photos or videos** for a plain post. Tap an activity chip to select it, or tap it again to clear it. You can add multiple attachments to either kind of post and remove them before sharing.

**Try an activity post:** Choose **Create post → I read** and type `Ki` in **Post title**, or choose **I ate** and type `Ma`. Choose a match with a click or the arrow keys and Enter, or use your own title. The dropdown uses the selected activity, an offline catalog, and this bubble’s history; it does not search Google live or use your device location.

Pick **Marufuku Ramen** and write `The tonkotsu ramen was amazing, but the karaage chicken was a miss.` The verdict dropdown suggests **Mixed · Marufuku Ramen**, with individual dish verdicts as alternatives. Keep or change the suggestion, then check **Add recommendation to this post** to publish it. Leaving the box unchecked keeps the post out of recommendation history. **Edit recommendation** in your post’s thread updates that history after posting.

**Create plan** opens the separate planning form: choose dates or a date poll, a repeat schedule, meeting time, an in-person or online location, and optional voting choices. Once created, members can RSVP, vote, or link pictures to the gathering.

**Utkarsh’s profile** includes an editable portrait, bio and interests, mock account details, and bubbles ranked by interaction. Other profiles disclose the names of shared bubbles only. Real-life relationship labels are self-described, not inferred. Utkarsh administers Landers St and can add/remove demo members, transfer admin when leaving, or end the bubble with confirmation.

**Mobile navigation:** The floating glass bar has four destinations: **Home** for recent conversations and plans, **Bubbles** for your circles, **DMs** for private chats, and **Profile** for your account, profile editing, and bubbles ranked by activity. Each tab opens a full page; a member profile, post thread, plan or editor still opens as a sheet.

**Direct messages:** Select **Messages** on desktop or **DMs** on mobile, then choose a chat. The desktop sidebar stays visible; on mobile, tap **DMs** or **All messages** to return to the inbox. **New message** and **Message** on a member’s profile let you start a conversation. People who share several bubbles have just one conversation; existing chats remain available after leaving a bubble. Messages are stored in this browser, not posted to a feed or delivered to another visitor. Resetting the demo restores the sample inbox.

## What this demo shares, and what it doesn’t

Everyone who opens the **mock walkthrough** starts as Utkarsh with the same seeded week (**June 10, 2026**, plans in Pacific time). Demo edits, replies, votes, memberships, and uploaded media persist in that browser using IndexedDB. They are **not** sent to other visitors. Local-only posts and plans will not resolve for someone else. Use **Home → Reset my demo** to restore the seed data for another presentation. This does not reset or sign out a real account.

“Private” describes the product experience, not access control on the hosted mock data. All bundled fixtures are public to anyone with the site URL. Use only demo content; this is not a service for storing real private conversations. External map and linked-picture URLs open only when selected.

## Design and development

Edit `demo.js` for fixtures and templates, `bubble.js` for interactions and navigation, and `bubble.css` for styling. `store.js` handles browser persistence. Art and media are bundled under `assets/`.

The real portal is in `account.html` and `account.js`. `npm ci && npm run test:accounts` loads the migration into PGlite and walks a configured package through a local browser/provider contract. `npm run test:db` runs the pgTAP suite (`supabase/tests/database`) and a two-session race test against local Supabase, so it needs Docker and `supabase start`. These checks do **not** send email or certify a hosted Supabase configuration. Before inviting others, repeat the two-user walkthrough above with two mailboxes in separate browser profiles on the deployed HTTPS site.

`node tools/smoke.cjs` exercises the walkthrough over local HTTP at a non-root path. After packaging, use `BUBBLE_SITE_DIR="$PWD/dist/site" node tools/smoke.cjs` to exercise the exact deployable folder. `node tools/export.cjs` regenerates the preview and editable SVG artboards in `frames/` for import into Figma. These development tools use Node.js and an isolated Google Chrome profile; set `CHROME_BIN` if Chrome isn’t installed in the usual macOS location.

## iOS app (in progress)

The native app lives in `apps/mobile` (Expo, React Native, TypeScript) and is part of an npm workspace, so run `npm ci` at the repository root. From the root: `npm run ios` opens the iOS Simulator (needs Xcode), and `npm run mobile -- test`, `lint` or `typecheck` run its checks. It is independent of the static web demo and account portal above.

`packages/shared` (`@bubble/shared`) holds what the apps share: generated database types, Zod schemas, error codes, request-ID helpers and a typed wrapper around the RPCs. Its tests run the real migration in PGlite (`npm run shared -- test`). After changing the schema, regenerate the types with `supabase start` and `npm run shared -- gen:types`.

### Signing in locally

The app signs people in with an emailed link and keeps the session in the iOS keychain. `apps/mobile/.env.development` points it at the local Supabase stack (`http://127.0.0.1:54321`) with the local publishable key, so the Simulator works out of the box. For a physical device, put your Mac’s LAN address in `apps/mobile/.env.development.local` (git-ignored); use the hosted project URL and key for real builds.

1. `supabase start` (Mailpit must be running; don’t exclude it), then `npm run ios`.
2. Enter any email in the app. Open Mailpit at http://127.0.0.1:54324 and open the link in the message.
3. The link opens `bubble://auth/callback`; the Simulator asks to open Bubble. Open it on the same device or install that requested the link, because the one-time code only works there.

Invitation links look like `bubble://invite/<64-hex token>`. Opened signed out, the token is kept in the keychain and shown as an invitation after sign-in. New accounts are asked for a display name first (the only required profile field); after that the invitation can be accepted or declined. A link that can’t be used with the signed-in account (different email, expired, already used) shows a notice with a Dismiss button. The iOS keychain survives uninstalling the app, so a stale session can reappear after a reinstall; use Sign out to clear it.

Feed: opening a bubble shows its feed, newest first, loaded in pages as you scroll (pull down to refresh). **Share an update** posts an Update, a Major life update or an Activity. Open a post to react (👍 ❤️ 😂 😮 😢 🎉), reply (replies nest one level), edit your own post (shown as “Edited”; if someone else changed it meanwhile you get a conflict notice and the latest version), or delete it. Authors can delete their own posts and replies; admins can delete anyone’s in their bubble. Posts live in the `bubble_private` schema behind RPCs (`list_feed`, `create_post`, `set_reaction`, …) and are only readable by current members, so removed members lose access immediately.

Activities and recommendations: an Activity is “I ate / watched / read / went / made …” plus a title and an optional comment. It defaults to **Just sharing**; only an explicit verdict (Highly recommend, Mixed, Would skip) puts it in the bubble’s recommendation history. The author can add, change or clear the verdict from the post (`set_verdict`), which updates the same entry; deleting the post removes it. **Info → See recommendation history** lists a bubble’s recommendations newest first, filterable by activity type, and opens the original thread. Recommendations never carry over to other bubbles.

Photos and videos: a post can carry up to 4 photos or videos (JPEG, PNG, WebP, GIF, MP4), picked with **Photo or video** in the composer; text is then optional. Each file uploads as soon as it is picked; **Post** waits for uploads, and a failed file can be retried or removed. Photos are shrunk to 2048 px and re-encoded as JPEG (GIFs are left alone); videos are exported as H.264 MP4. Files are limited to 20 MB and videos to 30 seconds. Files live in a private storage bucket (`bubble-media`) that only current members can read, through 60-second signed URLs. Uploads are reserved with `begin_upload`, then the `finish-upload` Edge Function checks the real bytes (file signature, MP4 brand, video length) and deletes anything it refuses. Run `supabase functions serve` for uploads to work locally. The `cleanup-media` function removes files left behind by abandoned uploads and deleted posts; it needs the service-role key, and its hosted schedule is set up when the hosted project is created. Videos open in a viewer and never play on their own.

Events: **Events** in a bubble’s feed lists get-togethers (Upcoming, Needs a date, Past), and **Plan a get-together** creates one: title, in person (place) or online (https link), length, a note and up to 10 candidate dates. One date makes a confirmed event; more than one makes a date poll that members vote on (several dates allowed) and an admin or the organizer settles with **Pick this date**. Confirmed events can repeat daily, weekly, fortnightly or monthly (2–52 gatherings), and an optional choice poll (2–10 options, one vote each) lets members decide things like the restaurant. Members answer Yes / Maybe / No (tap the same answer again to withdraw), and any member can add up to 4 pictures at a time (20 per event) using the same upload pipeline as posts. The organizer or an admin can edit details (a version check rejects stale edits), and cancel one gathering or this and all later ones. Times are stored with the event’s time zone, so everyone sees the same day and clock time as the organizer chose. Voting closes once an event is over. Reminders arrive with notifications.

Home: the landing screen opens with **Needs you**, the things waiting on you, most urgent first: invitations to answer, polls to vote in, events to answer Yes / Maybe / No, referrals to review and an empty bubble to invite people to. It shows five and says how many more are waiting. **Pinned** keeps up to 6 bubbles one tap away; pin or unpin from **Your bubbles**, and use **Reorder pinned bubbles** to move them. **Recent conversations** lists the bubble threads with the latest posts or replies, and **Coming up** the next confirmed events, in your own time zone. Sections with nothing in them are hidden. **Messages** (with an unread badge) opens your direct messages, and DM threads also appear in **Recent conversations**. The Daily Bio arrives in a later step.

Direct messages: **Messages** on Home lists your private conversations, newest first, with unread badges; **New message** picks anyone who shares a bubble with you. Messages carry text and up to 4 photos or videos through the same upload pipeline as posts (`begin_dm_upload`, then `finish-upload`), stored as `direct/<mediaId>` in the private bucket. **Reply privately** on someone else's post or reply opens a DM with a quoted source and a banner naming the recipient; the quote is checked for the viewer each time and shows as unavailable if the source was deleted or you lost access. You can only message someone while you share at least one bubble and neither of you has blocked the other; after that history and files stay readable but sending is disabled. **Block** / **Unblock** is in the conversation's ••• menu; blocks are generic, so the blocked person is never told who blocked them. Opening a conversation marks it read (`mark_read`), and sending advances your own read position. Admins cannot read other people's DMs. Backend: `dm_threads`, `messages`, `dm_read_state` and `blocks` in `bubble_private`, behind the `list_dms`, `get_dm`, `send_dm`, `mark_read`, `set_block` and `list_contacts` RPCs; sends are idempotent per request id and numbered without gaps under concurrency. Conversations and the inbox update live (see Notifications below); reporting and account deletion are covered under Safety below.

Notifications and live updates: Home has a **Notifications** row with an unread badge. The inbox lists replies to your posts, event reminders (about 24 hours before, in the event's own time zone), invitations and direct messages; a conversation with several new messages is a single entry. Tap one to open it and mark it read, or use **Mark all as read**. Notifications never contain message text. Screens update without pulling down: each signed-in user has one private Realtime broadcast channel (`user:<id>`, authorized by an RLS policy on `realtime.messages`), and the database sends only a signal (`scope`, `bubbleId`, `threadId`), never content. The app refetches under the member's own access, so removed members stop receiving signals and see nothing new. The app also resyncs on reconnect and when it returns to the foreground, and pull-to-refresh still works. Everything funnels through `bubble_private.notify()`, which also applies muting. Backend: `notifications`, `device_tokens` and `push_jobs` in `bubble_private`, behind `list_notifications`, `notification_count`, `mark_notifications_read`, `register_device` and `unregister_device`. Push is opt-in: **Turn on alerts** on the inbox asks for permission only when tapped, registers an Expo push token, and signing out unregisters it. Push text is generic ("You have a new message."), and tapping it opens the matching list. The `send-push` Edge Function drains `push_jobs` to Expo (call it with the service-role key on a schedule, like `cleanup-media`; no hosted scheduler is configured), and `enqueue_event_reminders` runs under pg_cron. Delivering real push needs an EAS project id and APNs credentials, and the `expo-notifications` plugin needs a dev-client rebuild; until then the alerts card is hidden and everything else works.

Safety: mute, reports and account deletion. **Mute this bubble** (Bubble info → Alerts) stops push alerts for that bubble only; its notifications still collect in your inbox and count toward the unread badge, and invitations and direct messages are never muted (`set_mute`, `list_mutes`; the check runs in `notify()` and again when push jobs are claimed). **Report** appears on other people's posts, replies and received messages (press and hold a message). You choose a reason (spam, harassment, inappropriate, other) and may add up to 500 characters; reporting the same thing again changes nothing, and each person can file 20 reports a day. Reports about posts and replies go to that bubble's admins, who see them under **Reported content** in Bubble info and choose **Remove** (deletes the content and closes every report about it) or **Keep**; admins and the person reported never see who reported. Reports about private messages never reach bubble admins: they go to an operator-only queue (`operator_reports`, `close_operator_report`, service role only, no UI yet), and the app says so after you send one. Each report keeps a short snapshot of the content so it can still be reviewed after the author deletes it; closing a private-message report deletes its snapshot, while resolved post and reply reports keep theirs as a record. Admins learn of a new report through a live `members` signal, not a notification. **Account** on Home has **Delete my account**: it starts a 7 day grace period you can cancel (`request_account_deletion`, `cancel_account_deletion`, `get_account_deletion`). When the period ends the `delete-accounts` Edge Function (service-role key; run it on a schedule alongside `send-push` and `cleanup-media`; no hosted scheduler is configured) calls `prepare_account_deletion`, which hands each bubble the person alone administers to its longest-standing member, or closes it if they are its only member, and detaches their files so `cleanup-media` removes them, and then deletes the auth user, which removes their profile, posts, replies and messages. Backend: `mutes`, `reports` and `deletion_requests` in `bubble_private`.

Bubbles: the landing screen lists your bubbles and has **Create a bubble**. The **Info** button in a bubble’s feed shows its members and, for admins, invitations and referrals to review; members can refer people instead. Admins can promote (up to three admins), demote and remove members, and close the bubble. A bubble’s last admin picks a successor when leaving, or closes it if alone. Invitation emails are not sent yet, so after creating an invitation use **Share invitation link** (`bubble://invite/<token>`); the token is shown only once. Membership changes appear live.

Metro reloads need watch mode: run `npx expo start --dev-client` rather than `CI=1`, which freezes the bundle.
