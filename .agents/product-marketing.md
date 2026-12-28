# Product Marketing Context

**Document version:** v3
**Last updated:** 2026-12-27

## Product Overview
**One-liner:** Plant real trees, verify them locally with 2-of-3 peer checks, and earn Pi from 28-day Reward Epochs and Survival Escrow Local Bounties.
**What it does:** MitiMara (from Swahili *miti*, trees, and *mara*, time/era) is a decentralized tree-planting and peer-verification platform live on Pi Mainnet across 29 countries. Users geotag real planted Trees inside Pi Browser, upload photo or YouTube Tree Evidence with a unique code, and move each Tree through three milestones (`PLANTING`, `SURVIVAL_90D`, `SURVIVAL_365D`). Nearby Users within 2 km discover pending Trees and inspect them within 150 m with a fresh photo toward a 2-of-3 local Verification Quorum; after 7 days without local quorum, a blind 3-of-5 Steward Jury decides, with 10% honeypot audits checking accuracy. Verified open-world milestones earn non-transferable Epoch Shares that settle at the close of each 28-day Reward Epoch, funded by open Revenue Pots split 70/5/5/20 and capped at 25% of each active pool per Epoch. Pre-funded Local Bounties of 10 Pi or more use Survival Escrow with 30%/35%/35% planting and survival tranches. Operational Ecosystem Points pay stakes and utility costs and are not exchanged directly for Pi.
**Product category:** Peer-verified reforestation app / Pi Network real-world utility (ReFi / DePIN-style climate action).
**Product type:** Mobile-first web app accessed via Pi Browser (with public web transparency pages for live stats, Revenue Pots, blog guides, and public `/trees` explorer, plus Pi Sign-In OAuth for ordinary browsers).
**Business model:**
- **Active Pi inflows:** Pi Donations (`purpose: "donate"`) and 1 Pi Subscriptions. A subscription routes 70/5/5/20 into the Revenue Pots and grants +100 operational points, 30 days of Supporter status, and 3 free AI Tree Recommendations with zero Epoch Shares.
- **Revenue Pots:** Inbound Pi splits 70/5/5/20 across the Planter / Verifier Rewards Pot, Community Policing Rewards Pot, Referral Rewards Pot, and Platform Development Pot.
- **Reward Epochs:** Each 28-day Epoch budgets up to 25% of each active pool (`WORK`, `POLICING`, `REFERRAL`) while pools below 0.40 Pi accumulate. Per-share caps are 0.005 / 0.02 / 0.01 Pi; WORK caps any single User at 10% of the pool budget when 10 or more Users hold shares. Payable claims start at 0.01 Pi, dust rolls over into the next Epoch, and unclaimed payouts expire after 90 days back to their originating Pot.
- **Local Bounties:** Geographically bounded, time-limited Pi reward pools created by Users (10% platform tax, 5 operational Ecosystem Points creator minimum). Bounties of 10 Pi or more use Survival Escrow mode: net escrow splits 30% / 35% / 35% across planting, 90-day survival, and 1-year survival tranches unlocking at the bounty end date, +120 days, and +410 days, with empty survival tranches swept back to the Planter / Verifier Rewards Pot. Bounties under 10 Pi may use Quick Planting.
- **Legacy Points Exchange:** Ended and kept as a read-only history archive in `/app/exchange/ecosystem`.
- **Planned / future streams (per `content/blog/mitimara-economic-model.mdx`):** Pi Ads, carbon credit sales, and event sponsorships (not active yet — never promise as live).

## Target Audience
**Primary ecosystem:** Pi Network Mainnet participants (mobile-first, global across 29 active countries) plus climate-minded Pi donors and community organizers.
**Decision-makers / actors:** Individual Pi Pioneers (self-serve via Pi Browser), local environmental/community organizers funding Local Bounties, and Pi donors evaluating real-world utility apps.
**Primary use case:** Turning real, verifiable local tree plantings and nearby physical inspections into trusted environmental impact, operational points, and capped Pi payouts from publicly auditable Revenue Pots and pre-funded Local Bounty escrow.
**Jobs to be done:**
- Prove a real tree I planted exists and survives so I can earn operational points and Epoch Shares settled in Pi.
- Find nearby planted Trees within 2 km, inspect within 150 m, and earn verification shares or Steward Jury shares.
- Fund measurable reforestation (donations or a city-specific Local Bounty) where every balance, split, tranche, and tree record is publicly auditable.
**Use cases:**
- Planting a tree in a neighborhood, farm, or community plot, locking GPS coordinates, and posting Tree Evidence.
- Walking within 2 km and inspecting a pending Tree from within 150 m with a fresh photo for a local Verification Quorum.
- Funding a city, campus, or event Local Bounty in Survival Escrow mode with staged survival payouts.
- Challenging suspicious Trees or contesting a false verdict through Community Policing and the 3-member Dispute Panel.
- Requesting a regional AI Tree Recommendation (2 operational points, or free with an active Supporter subscription).

## Personas
| Persona | Cares about | Challenge | Value we promise |
|---------|-------------|-----------|------------------|
| **Pi Pioneer (Planter / Verifier)** | Real Pi utility, fair rewards, clear rules before staking points, mobile speed in Pi Browser | Skeptical of Pi apps that pay nothing, bury rules, or reward spam/cheating | Locked rules: 10-point starter reserve; 5 points to plant, 3 to local verify, 2 to jury verify; authentic milestones refund stake plus small refills and mint 30/35/35 Epoch Shares; 28-day Epochs release up to 25% of active pots under 0.005 / 0.02 / 0.01 Pi per-share caps and a 10% WORK cap at 10+ earners |
| **Pi Donor / Local Bounty Sponsor** | Auditable impact, knowing where Pi goes, local visibility | "Trust us we planted trees" claims with no site-level proof or open accounting | Public Revenue Pot balances and 70/5/5/20 splits, Survival Escrow Local Bounties with 30%/35%/35% tranches unlocking at end date, +120 days, and +410 days, and verifiable GPS + Tree Evidence |
| **Skeptical First-Time Visitor** (Pi Ecosystem Directory, X/Telegram, search) | Fast proof this is live on Pi Mainnet and worth opening Pi Browser | Landing on a closed dashboard wall or vague sustainability slogans | Live Mainnet telemetry on `/`, transparent Revenue Pots on `/revenue-pots`, public `/trees` map and `/trees/[treeId]` proof pages, and Pi Sign-In OAuth in ordinary browsers |

## Problems & Pain Points
**Core problem:** People want to take or fund real climate action and earn genuine utility on Pi Network, but have no easy way to trust whether a claimed tree was actually planted, survived, or is backed by real Pi.
**Why alternatives fall short:**
- Traditional tree-planting charities show aggregate counters ("1M trees planted") with no individual GPS pin, photo/video evidence, or peer verification.
- Many Web3/Pi apps promise vague future tokens, hide payout pools behind opaque wallets, or reward low-effort taps instead of physical-world proof.
- One-shot photo apps are easy to game with duplicate/internet images unless local peers physically inspect the site and economic stakes penalize fraud.
**What it costs them:** Wasted Pi donations, forfeited attention/time on dead or low-trust apps, and skepticism that spreads across Pi Network communities.
**Emotional tension:** Distrust ("is this real or another hype app?"), fear of losing staked points unfairly, and hesitation to switch into Pi Browser before seeing proof.

## Competitive Landscape
**Direct:** Other Pi Network eco/sustainability apps and peer-verified ReFi platforms — typically fall short on open pot-by-pot accounting, 150 m physical verification, or community policing disputes.
**Secondary:** Traditional reforestation donation platforms (charity portals, carbon-offset marketplaces) — rely on institutional trust and delayed annual reports rather than per-Tree GPS, fresh-photo peer verification, survival milestones, and live pot balances.
**Indirect:** Idle/unverified "tap-to-earn" Pi utility apps and social-media planting drives — generate noise without physical accountability, staked incentives, or real payout backing.

## Differentiation
**Key differentiators:**
- **Physical local Verification Quorum:** Nearby Users within 2 km inspect a Tree from within 150 m with a fresh photo. Local quorum uses a strict majority (`2` of `3`), escalating after 7 days to a blind Steward Jury (`3` of `5`), with 10% honeypot audits and a 3-verifications-per-planter/30-day cap.
- **Three-stage survival milestones:** `PLANTING`, `SURVIVAL_90D`, and `SURVIVAL_365D` each carry their own evidence window, verification round, and reward weight (30/35/35).
- **Three-ledger economy:** Operational Ecosystem Points (never directly exchanged for Pi), non-transferable Reward Epoch shares, and separate Policing Points prevent unbacked point inflation and buy-to-dilute subscriptions.
- **Capped 28-day Reward Epochs:** Up to 25% of each active Revenue Pot per Epoch with a 0.40 Pi minimum active pot, 0.01 Pi minimum claim with dust rollover, 90-day claim expiry, 0.005 / 0.02 / 0.01 Pi per-share caps, and a 10% WORK concentration cap once 10 or more earners hold shares.
- **Survival Escrow Local Bounties:** Pre-funded 30% / 35% / 35% tranches unlock at the bounty end date, +120 days, and +410 days; empty survival tranches sweep cleanly to the Planter / Verifier Rewards Pot.
- **Open public Revenue Pots:** Inbound Pi splits 70/5/5/20 and live balances are published on `/revenue-pots`.
- **Live on Pi Mainnet across 29 countries** (`config/site.ts`), with real database-backed telemetry on `/`.
**How we do it differently:** Stake-backed local physical quorum, survival milestones, and capped public-pot Epochs replace trusting self-reported uploads or closed spreadsheets.
**Why that's better:** Planters and verifiers know the exact math and payout ceilings before staking, donors see live pot balances, Survival Escrow tranches, and tree-level proof, and bad actors lose stakes and Trust Score.

## Objections
| Objection | Response |
|-----------|----------|
| "Is MitiMara actually live, or still Testnet / vaporware?" | Live on Pi Mainnet across 29 active countries. Live telemetry (Trees planted, verifications, active Users, open pot balance) and 70/5/5/20 Revenue Pot splits are published openly. |
| "Why do I have to stake Ecosystem Points to plant or verify?" | New Users receive a 10-point starter reserve. Small stakes (5 points to plant, 3 to local verify, 2 to jury verify) deter spam and fake uploads. Authentic milestones refund the stake plus small operational refills (+5 planting, +1 verification, soft-capped at 500) and earn Epoch Shares. |
| "Where does the Pi for rewards actually come from?" | Verified open-world work settles through 28-day Reward Epochs that release up to 25% of each active pool from public Revenue Pots split 70/5/5/20. Pools below 0.40 Pi accumulate; payouts are capped at 0.005 Pi/share (WORK), 0.02 (POLICING), and 0.01 (REFERRAL), with a 10% WORK cap for any single User when 10+ earners share the pool. Claims start at 0.01 Pi, dust rolls over, and unclaimed payouts expire after 90 days. Local Bounty payouts come from pre-funded escrow. |
| "What if a verifier lies about my Tree?" | Local quorum requires 2 matching assessments of 3 within 150 m using fresh photos. After 7 days without quorum, a blind Steward Jury requires 3 of 5, and 10% honeypot audits check accuracy. A Tree Report costs 1 Policing Point and opens a 3-member Dispute Panel; split votes, 72-hour timeouts, or bounties of 5 Pi or more escalate to Admin review. |
| "Why do I need Pi Browser?" | Ordinary browsers can browse public Trees, Revenue Pots, and sign in via **Pi Sign-In** OAuth (`accounts.pinet.com`, `username` + `wallet_address` scopes). On-chain Pi Payments (donations, subscriptions, Local Bounty funding, Epoch payouts, and tranche claims) still run inside Pi Browser for native wallet settlement. |

**Anti-persona:**
- Users seeking passive, zero-effort "tap to earn" Pi rewards without planting or physically inspecting real trees.
- Fraudulent uploaders recycling stock photos or fake GPS pins.
- Enterprise ESG buyers expecting third-party-certified carbon credits today (carbon credit integration is roadmap, not live).

## Switching Dynamics
**Push:** Frustration with vague charity counters with zero proof, opaque Pi apps with no live payouts, and "Coming Soon" promises.
**Pull:** Concrete stake and reward math (10-point starter reserve, 5/3/2 stakes, 30/35/35 Epoch Shares), capped 28-day Reward Epochs, Survival Escrow Local Bounties, visible public Revenue Pots, and live verified Trees across 29 countries.
**Habit:** Staying inside passive Pi mining/chat loops or donating to familiar centralized charities out of inertia.
**Anxiety:** Opening Pi Browser on mobile, enabling GPS permissions, understanding stake refunds, or worrying a payout pot might be empty.
**Maintenance:** Plant or verify nearby to earn Epoch Shares during the active 28-day Epoch; submit 90-day and 1-year survival evidence to unlock later milestone shares.

## Customer Language
*Note: Verbatim User/Pioneer quotes are not yet collected in this repo. Phrases below are drawn from MitiMara's own copy and FAQs — replace/supplement with real Telegram/X Pioneer quotes when gathered.*
**How they describe the problem:**
- `[Pending real Pioneer verbatim quotes from Telegram/X]`
**How they describe us:**
- `[Pending real Pioneer verbatim quotes from Telegram/X]`
**Words to use:**
- Real trees, geotagged, Tree Milestone, 2-of-3 local Verification Quorum, 150 m physical check, within 2 km, Steward Jury, live on Pi Mainnet, open Revenue Pots, 70/5/5/20 split, Reward Epoch, Epoch Share, Survival Escrow, Local Bounty, operational Ecosystem Points, Policing Points, Trust Tier, Tree Evidence, Pi Browser.
**Words to avoid:**
- Stale "Testnet" copy, dead "Coming Soon" labels, fabricated testimonials/metrics, hype adjectives ("revolutionary", "world-class", "empower", "seamless"), Unicode emojis as UI icons, claims that Ecosystem Points convert directly to Pi or that Legacy Points Exchange is still open.
- Per `GLOSSARY.md`: avoid *account, pioneer (as DB entity label — fine sparingly in Pi marketing context), member, planting, sapling, submission, review, vote, check, flag, appeal, ticket, credits, coins, score, cashout, hunt, contest pool, campaign, fund, treasury bucket, chatbot, Bamboo*.
**Glossary:** (aligned with [GLOSSARY.md](../GLOSSARY.md))
| Term | Meaning |
|------|---------|
| **Pi Identity** | Verified Pi Network identity (Pi ID + username) attested by Pi Platform. |
| **User** | Persisted MitiMara participant linked to a Pi Identity. |
| **Tree** | Geolocated planting with three Milestones: `PLANTING`, `SURVIVAL_90D`, `SURVIVAL_365D`. |
| **Tree Milestone** | One of the three verification stages, each with its own evidence window, verification round, and reward weight (30/35/35). |
| **Tree Evidence** | Live photo (up to 2) or YouTube video showing the Tree and its unique code before verification starts. |
| **Tree Verification** | Nearby User inspection within 2 km discovery and 150 m physical presence using a fresh photo; local quorum is 2 of 3, Steward Jury fallback is 3 of 5. |
| **Verification Quorum** | Strict majority (`2` of `3`) locally; blind Steward Jury (`3` of `5`) after 7 days. |
| **Tree Report** | Dispute against a verified Tree (1 Policing Point) handled by a 3-member Dispute Panel or Admin escalation for split votes, 72h timeout, or high-value bounties (`>= 5 Pi`). |
| **Trust Score / Trust Tier** | Non-cashable 0–100 reliability score and tier (`RESTRICTED`, `SEEDLING`, `PLANTER`, `STEWARD`, `GUARDIAN`) governing limits, stakes, jury, and dispute eligibility. |
| **Ecosystem Points** | Operational credits: 10-point starter reserve; stakes (5 plant, 3 local verify, 2 jury) and costs (2 AI recommendation, 5 Local Bounty creation), refunded with small refills on authentic milestones, plus a +5 rescue refill below 5 points once per 30 days. Never exchangeable directly for Pi. |
| **Policing Points** | Separate reputation balance spent to file a Tree Report (1), earning +2 on upheld reports and 10 POLICING Epoch Shares. |
| **Reward Epoch** | Fixed 28-day cycle budgeting up to 25% of each active Revenue Pot across WORK, POLICING, and REFERRAL pools. |
| **Epoch Share** | Non-transferable credit earned within an Epoch (30/35/35 planting, 90-day, 1-year; 8 local verify; 3 jury/honeypot; 10 policing report; 3 dispute panel; 10/5 referral activation) that settles into a claimable Pi payout at Epoch close. |
| **Local Bounty** | Geographically bounded, time-limited Pi reward pool. Survival Escrow mode for `>= 10 Pi` splits net escrow 30/35/35 with end date, +120d, and +410d unlocks and empty-tranche sweep. |
| **Revenue Pot** | Named public Pi accounting bucket receiving a configured share of inbound Pi inflows (70/5/5/20). |
| **Mara Assistant** | Grounded support assistant answering authenticated User questions from site docs. |
| **Tree Recommendation** | Async location-based species and planting guide (2 operational points, or free with an active Supporter subscription). |
| **Points Exchange** | Legacy conversion flow, now ended and kept as a read-only archive at `/app/exchange/ecosystem`. |

## Brand Values
*Confirmed by founder, aligned to Release 2.*

**1. Proof stays pinned to the ground.**
Every Tree claim requires locked GPS coordinates, live photo or video Tree Evidence, and local physical verification within 150 m; rural and stalled cases escalate to a blind Steward Jury.
*Costs us:* Slower onboarding and fewer raw tree counts than self-reported apps because unverified claims stay stalled and out-of-area Users cannot rubber-stamp remotely.

**2. You see the exact math before you stake.**
All stakes, refills, reward weights, Epoch caps, pot splits, quorum rules, and tranche schedules are published openly on the public site.
*Costs us:* Less flexibility to change payouts silently or hype speculative APY/earnings promises.

**3. Open books, not trust-me wallets.**
Revenue Pot balances (70/5/5/20), Epoch budgets, Survival Escrow tranches, and live mainnet telemetry stay readable to anyone before signing in.
*Costs us:* When pot balances dip, visitors see the real lower balance immediately instead of a curated marketing counter.

**4. Incentives deter fraud automatically.**
Planters and verifiers stake operational points, honeypot audits and Trust Score penalize rubber-stamping, and Tree Reports let outsiders challenge suspicious verified Trees.
*Costs us:* Extra friction for honest newcomers (understanding stakes, milestone windows, and the 10-point starter reserve) plus Admin overhead on escalated Tree Reports.

**Where each one is enforced:**
1. `config/rules.ts` (`treeLogicConfig`, `verificationV2Config`: 2 km discovery, 150 m physical check, 2-of-3 local quorum, 7-day jury fallback, 3-of-5 jury, 10% honeypot, 3 pairwise per 30d, 3-member dispute panel, 72h timeout) and FAQ/how-it-works copy.
2. `config/rules.ts` (`epochEconomyConfig`, `epochShareWeights`, `survivalEscrowConfig`, `localBountyLogicConfig`, `operationalPointsConfig`, `subscriptionConfig`, `trustTierConfig`) rendered directly into `how-it-works.tsx`, `faqs.tsx`, `/revenue-pots`, and `/app/rewards`.
3. `app/(marketing)/revenue-pots/page.tsx`, `components/marketing/home/stats.tsx`, `components/marketing/home/home-accountability.tsx` pulling live data.
4. `config/rules.ts`, `lib/trees/rules/`, `lib/payments/rules/`, `lib/epochs/rules/`, and Community Policing flows. `DESIGN.md` bans fake claims, dead "Coming Soon" buttons, and unverified testimonials.

## Brand Voice
Aligned with [DESIGN.md](../DESIGN.md) ("The Backlit Depot Destination Blind"): industrial clarity, field-ledger precision, high contrast, zero fluff.

| Attribute | Means | Doesn't mean | Example line |
|-----------|-------|--------------|--------------|
| **Direct & Concrete** | Short imperatives and exact outcomes in the first line | Vague mission statements or motivational filler | "Plant Real Trees. Verify 2 of 3. Earn Pi." (`components/marketing/home/hero.tsx`) |
| **Rule-Explicit & Numeric** | Quote real numbers directly from `config/rules.ts` (150 m, 2-of-3, 28-day Epochs, 25% pot cap, 0.005 Pi/share) | Hiding terms in footnotes or promising "huge rewards" | "Users within 2 km discover a Tree and inspect it within 150 m with a fresh photo." (`how-it-works.tsx`) |
| **Auditable & Honest** | Show stalled states, real trade-offs, and fallback notices plainly | Glossing over empty/unavailable pots or fake urgency | "Live Revenue Pot balances are temporarily unavailable. View the full pot breakdown on the Revenue Pots page." (`home-accountability.tsx`) |
| **Utilitarian & Emoji-Free** | Crisp `lucide-react` icons, sentence-level clarity, zero decorative eyebrows | Emoji-heavy Web3 hype, buzzwords, or exclamation storms | "No. Coordinates lock at submission so nearby verifiers always inspect the exact planting site." (`faqs.tsx`) |

**Tone by context:**
- Support: Calm, grounded, step-by-step (matching `Mara Assistant` and field guides).
- Launch: Factual milestone statements — what is live on Pi Mainnet now, how to try it, and what comes next.
- Errors: Plain cause + exact next action (e.g., location unavailable → enable permissions and retry).
- Sales / Donations: Transparent accounting first ("Inbound Pi donations and subscriptions split 70/5/5/20 across public Revenue Pots"), never guilt-tripping.
- Social (`@MitimaraPi`, Telegram): Short field updates, real Tree counts/links, Local Bounty spotlights, zero hype spam.
**Terms we own:** *2-of-3 Verification Quorum*, *Reward Epoch*, *Epoch Share*, *Survival Escrow*, *Steward Jury*, *Revenue Pots*, *Dual Points*, *Stalled Mid-Step*, *Local Bounty*, *Tree Evidence*.
**Never use (and why):** Stale "Testnet" copy (MitiMara is live on Pi Mainnet); "Coming Soon" dead buttons (`DESIGN.md` rule); "cashout"/"coins"/"credits" (`GLOSSARY.md` precision); fabricated stats/testimonials (breaks auditability); Unicode emojis as UI icons (`DESIGN.md`); kickers/eyebrows above headings (`DESIGN.md`); claims that Ecosystem Points convert directly to Pi.

## Proof Points
**Metrics (verified static config / live DB sources only):**
- **Active Countries:** `29` (`config/site.ts` — `ACTIVE_COUNTRIES`).
- **Live telemetry (pulled dynamically via `getSiteStats()` on `/` and `/revenue-pots`):** Trees Planted, Tree Verifications, Active Users, Open Pot Balance (`π`), per-pot `revenueFraction` splits, and the active `OPEN` Reward Epoch summary. *(Do not hardcode snapshots in static copy — read live or confirm snapshot date before citing.)*
**Customers / Partners:** `[Pending founder input — none verified in repo]`
**Testimonials:** `[Pending founder input — do not fabricate]`
**Current metrics:** `[Pending founder input — e.g., monthly active planters/verifiers, conversion from / to /app, donation volume]`
**Value themes:**
| Theme | Proof |
|-------|-------|
| Real physical verification | Locked GPS + up to 2 Tree Evidence items + 2-of-3 local quorum within 150 m using fresh photos, escalating after 7 days to a 3-of-5 blind Steward Jury with 10% honeypot audits and a 3/30-day pairwise cap (`config/rules.ts`). |
| Capped payout accounting | Public Revenue Pots split 70/5/5/20; 28-day Reward Epochs budget up to 25% of each active pool with a 0.40 Pi minimum active pot, 0.005 / 0.02 / 0.01 Pi per-share caps, 10% WORK concentration cap at 10+ earners, 0.01 Pi minimum claim with dust rollover, and 90-day claim expiry (`config/rules.ts`). |
| Pre-funded Local Bounty escrow | 10% deposit tax; Survival Escrow for `>= 10 Pi` splits net escrow 30%/35%/35% across planting, 90-day, and 1-year survival tranches unlocking at end date, +120 days, and +410 days, with empty-tranche sweep to the Planter / Verifier Rewards Pot (`config/rules.ts`). |
| Fair, transparent stakes | 10-point starter reserve; 5 plant, 3 local verify, 2 jury verify, 2 AI recommendation, 5 Local Bounty creation; authentic milestones refund stake plus +5 planting / +1 verify refill soft-capped at 500; +5 rescue refill below 5 points once per 30 days for non-RESTRICTED Users with no pending Trees. 1 Pi Supporter adds +100 operational points, 30 days status, and 3 free AI recommendations with zero Epoch Shares. |

## Goals
**Business goal:** Establish MitiMara as a high-trust flagship real-world utility site on Pi Network — compounding organic search, AI search, and Pi Ecosystem Directory traffic that feeds downstream planting, verification, donations, Local Bounties, and shares.
**Conversion action:**
- **Outside Pi Browser:** Explore public `/trees` and `/trees/[treeId]` proof pages → share proof or authenticate via **Pi Sign-In** OAuth (`username`, `wallet_address`), opening Pi Browser for on-chain Pi Payments.
- **Inside Pi Browser:** Sign in with Pi Identity → complete first Plant or Verify action, claim an Epoch payout or Survival Escrow tranche, or fund a Donation / Local Bounty.
**90-day target priority (confirmed):** **Organic search, AI search, and Pi Ecosystem Directory traffic** (expected to lift downstream activations, donations, and Local Bounties).

## Paid Ads
N/A — MitiMara does not currently document paid ad campaigns in this repo. Skip unless founder enables paid acquisition.

## Learnings
*Decisions and tested lessons. Newest first. Keep it to about 20 active entries.*
| Date | Learning | Evidence | Applies to | Status |
|------|----------|----------|------------|--------|
| | | | | |

## Changelog
*Newest first. One line per revision: what changed and why.*
- v3 (2026-12-27) — Aligned all published rules and numbers to Release 2: 28-day Reward Epochs (25% pot cap, 0.40 Pi min pot, 0.01 Pi min claim/dust rollover, 90d expiry, 0.005/0.02/0.01 caps, 10% WORK cap at 10+ earners), 30/35/35 and contribution share weights, Survival Escrow 30/35/35 tranches and empty-tranche sweep, non-dilutive 1 Pi Supporter perk, operational-only Ecosystem Points, 150 m physical verification with 7-day 3-of-5 Steward Jury fallback, and read-only Legacy Points Exchange archive.
- v2 (2026-12-26) — Confirmed Brand Value trade-offs, locked top 90-day goal to organic/AI search and Pi Ecosystem Directory traffic, and added Pi Sign-In external browser auth positioning.
- v1 (2026-12-26) — Initial auto-draft from codebase (`config/site.ts`, `config/rules.ts`, `GLOSSARY.md`, `DESIGN.md`, `content/`, and `components/marketing/home/`) for founder review.
