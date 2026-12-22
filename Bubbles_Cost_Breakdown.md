# Bubbles | Beta hosting and distribution costs

**USD · December 21, 2026 · iOS TestFlight and mobile web**  
**Companion documents** — [Product requirements](Bubbles_PRD.md) · [Technical design](Bubbles_Technical_Design.md)

## 1. Budget recommendation

**Set aside $350 for six months** for a private pilot with 100–500 registered testers. The working budget is **$294**, leaving **$56** for variable usage. Review the projection monthly. Heavy video traffic or a paid build plan can push it above $350.

| What to budget | Amount | What it covers |
|---|---:|---|
| Annual purchases at launch | $114 | Apple developer membership and a $15 domain assumption |
| Fixed monthly platform cost | $25 | One hosted Supabase Pro project with Micro compute |
| Monthly AI allowance | $5 | Daily Bio generation, alternatives and testing |
| First month including annual purchases | **$144** | $114 + $25 + $5 |
| Typical following month | **$30** | Before media overages or optional upgrades |
| Six months | **$294** | $114 + 6 × $30 |
| Six-month reserve | **$56** | Remaining from the $350 target |

The two clients share one backend. Apple distributes the iOS binary through TestFlight. Netlify serves the mobile web files. Both clients retrieve private media directly from Supabase so the web host does not also carry the media traffic.

**Scope** — Owner-built software. Excludes engineering time, AI coding subscriptions, hardware, Android, public launch, taxes, premium domains, dedicated video transcoding and independent backups of uploaded files. Prices are planning inputs and should be checked again at enrollment.

## 2. Service-by-service breakdown

| Service | Selected plan | Budget | Included capacity or upgrade trigger |
|---|---|---:|---|
| [Apple Developer Program](https://developer.apple.com/programs/enroll/) | US annual membership | $99/year | [TestFlight](https://developer.apple.com/testflight/) supports up to 10,000 external testers. Plan for external beta review. |
| Domain | Standard registration estimate | $15/year | Allow $10–$25 for a non-premium name. Reuse an owned domain to avoid this incremental cost. |
| [Netlify](https://www.netlify.com/pricing/) | Free | $0/month | 300 credits/month across deploys, traffic and other metered use. Keep the site static and monitor remaining credits. |
| [Expo EAS](https://expo.dev/pricing) | Free | $0/month | 15 iOS builds/month and updates to 1,000 monthly active users. Starter begins at $19/month plus usage. |
| [Supabase](https://supabase.com/pricing) | Pro | $25/month | One Micro instance covered by the plan’s compute credit. Includes Auth, PostgreSQL, Storage, Realtime and functions within quotas. |
| [Expo Push Service](https://docs.expo.dev/push-notifications/faq/) | Standard | $0/month | iOS notifications. Use in-app notifications on mobile web. |
| [Resend](https://resend.com/docs/knowledge-base/account-quotas-and-limits) | Free | $0/month | 100 emails/day and 3,000/month. Sign-ins and invites share capacity. Requires a [verified sending domain](https://resend.com/docs/dashboard/domains/introduction). |
| [OpenAI API](https://developers.openai.com/api/docs/models/gpt-6-luna) | Metered | $5/month budget | Usage depends on active members, generation frequency and tokens. See section 4. |
| Diagnostics and analytics | Built-in provider logs and aggregate database events | $0 incremental | No paid monitoring or session replay assumed. |

**Avoid double counting.** The $25 line covers the shared backend within quotas. There is no second database charge for iOS, no separate API server and no separate monthly TestFlight fee in this design. Use local Supabase for development. An additional always-on hosted project adds compute charges.

## 3. Cumulative cash budget

Annual fees are charged once at enrollment. The table reserves the full AI allowance each month. Actual API charges may be lower.

| Expense | Month 1 | Through month 3 | Through month 6 | Through month 12 |
|---|---:|---:|---:|---:|
| Apple membership | $99 | $99 | $99 | $99 |
| Domain | $15 | $15 | $15 | $15 |
| Supabase Pro | $25 | $75 | $150 | $300 |
| Daily Bio allowance | $5 | $15 | $30 | $60 |
| Other services within quotas | $0 | $0 | $0 | $0 |
| **Total** | **$144** | **$204** | **$294** | **$474** |

**Reusable formula** — For the first year, budget `$114 + months × ($25 + AI allowance + optional monthly services) + metered overages`. Replace $114 with fees actually due. An existing paid Apple membership reduces the incremental first-year budget by $99 if no renewal falls within the period.

## 4. Daily Bio usage model

Assume one generation per opted-in user on each active day, a 30-day month, 500 input tokens and 100 billed output tokens per request. The initial model candidate is GPT-6 Luna. Its [standard short-context rates](https://developers.openai.com/api/docs/pricing) are $0.10 per million input tokens and $0.50 per million output tokens.

**Estimated cost per generation** = (500 × $0.10 + 100 × $0.50) / 1,000,000 = **$0.0001**.

| Daily bio users | Generations per month | One draft per active day | One draft plus three alternatives every day |
|---:|---:|---:|---:|
| 100 | 3,000 | $0.30 | $1.20 |
| 250 | 7,500 | $0.75 | $3.00 |
| 500 | 15,000 | $1.50 | $6.00 |

The $5 allowance is a target. At 500 daily users requesting all alternatives, the example reaches $6 before retries. Log billed input and output tokens, cap attempts, and generate only on the first daily visit. Longer prompts or extra reasoning tokens change the estimate. If using [prepaid billing](https://help.openai.com/en/articles/8264644-how-can-i-set-up-prepaid-billing), the initial minimum credit purchase is $5. Count that purchase against usage.

## 5. Media storage and delivery

[Supabase Pro pricing](https://supabase.com/pricing) includes 8 GB database disk for the project, 100 GB file storage, 250 GB uncached egress and a separate 250 GB cached egress allowance. Database backups are retained for seven days. [Database backups exclude uploaded files](https://supabase.com/docs/guides/platform/backups).

| Meter | Allowance | Rate above allowance when enabled |
|---|---:|---:|
| File storage | 100 GB | $0.0213 per GB-month |
| Uncached outbound data | 250 GB/month | $0.09 per additional GB |
| Cached outbound data | 250 GB/month | $0.03 per additional GB |

### Upload assumptions

Assume each posting member adds 20 photos at 0.5 MB each and four videos at 10 MB each per month. This adds 50 MB per month per uploader. The table uses decimal units and assumes no deletions, copies, GIFs or thumbnail overhead.

| Monthly uploaders | Data added per month | Retained after six months | Excess at month six |
|---:|---:|---:|---:|
| 100 | 5 GB | 30 GB | 0 GB |
| 250 | 12.5 GB | 75 GB | 0 GB |
| 500 | 25 GB | 150 GB | 50 GB |

At 500 consistent uploaders, the included storage fills after four months. Holding 50 GB over quota for an entire month adds about **$1.07**. Actual metered storage depends on how long the excess is retained.

### Playback sensitivity

500 uploaders add 20 GB of new video per month. If each video is viewed in full 20 times, the video alone generates 400 GB of outbound data. Actual caching depends on access method and usage. The examples below isolate the video meter and exclude older media, photos, APIs and other traffic.

| Monthly video delivery | Uncached | Cached | Additional monthly cost |
|---|---:|---:|---:|
| Light playback | 100 GB | 0 GB | $0 |
| Mixed delivery | 200 GB | 200 GB | $0 |
| Mostly uncached | 350 GB | 50 GB | $9.00 |
| All uncached | 400 GB | 0 GB | $13.50 |

Compute each allowance independently. The all-uncached case adds 150 × $0.09 = $13.50 per month. Six such months bring the $294 plan to **$375 before storage overages**. A separate paid Expo Starter plan for all six months adds at least $114, taking the base plan to **$408 before usage charges**.

## 6. Controls and upgrade decisions

1. **Development** — Use a local environment or the free Supabase tier. Its 1 GB file allowance and 5 GB uncached egress leave little room for shared video. Switch to Pro for the live media pilot.
2. **Launch** — Stagger invitations. At two transactional messages per person, 50 new testers consume the entire daily free email quota. Reserve capacity for existing users signing in.
3. **Each week** — Check database usage, object storage, both egress meters, Realtime fan-out, AI tokens, EAS builds and Netlify credits. Review a projected 80% quota crossing before inviting another cohort.
4. **Media** — Compress on-device, limit clips to 30 seconds and 20 MB, avoid autoplay and clean up abandoned uploads. Consider managed transcoding only after measuring incompatible uploads or playback failures.
5. **Spend controls** — Check the [Supabase Spend Cap](https://supabase.com/docs/guides/platform/spend-cap) before launch. With controls enabled, service can be restricted at quota. Some items are outside the cap. The overage examples assume excess usage is allowed.
6. **Reforecast** — The six-month reserve averages $9.33 per month. If the projected extra bill exceeds that amount consistently, revise the $350 budget or reduce media usage before expanding.

The $350 recommendation assumes one hosted project, the Expo and Netlify free plans, controlled email volume and no sustained high-egress workload.
