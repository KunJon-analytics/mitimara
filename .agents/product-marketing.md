# Product Marketing Context

**Document version:** v2
**Last updated:** 2026-12-26

## Product Overview
**One-liner:** Plant real trees, verify 2 of 3 nearby within 2 km, and earn Pi rewards backed by open Revenue Pots.
**What it does:** MitiMara (from Swahili *miti*, trees, and *mara*, time/era) is a decentralized tree-planting and peer-verification platform live on Pi Mainnet across 29 countries. Users geotag real planted Trees inside Pi Browser, upload photo or YouTube Tree Evidence with a unique code, and rely on nearby Users within 2 km to hit a 2-of-3 Verification Quorum. Verified work earns Ecosystem Points convertible to Pi via open, public Revenue Pots, while Policing Points and Local Bounties protect authenticity and focus plantings on specific cities or events.
**Product category:** Peer-verified reforestation app / Pi Network real-world utility (ReFi / DePIN-style climate action).
**Product type:** Mobile-first web app accessed via Pi Browser (with public web transparency pages for live stats, Revenue Pots, blog guides, and public `/trees` explorer, plus Pi Sign-In OAuth for ordinary browsers).
**Business model:**
- **Active Pi inflows:** Pi Donations (`purpose: "donate"`) and Pi Subscriptions (`1 Pi = 100 Ecosystem Points`, mapped to ~9 trees planted per Pi in `config/rules.ts`).
- **Revenue Pots:** Configured fractions of every inbound Pi payment flow into public Revenue Pots that fund outbound Points Exchange payouts and operations.
- **Local Bounties:** Geographically bounded, time-limited Pi reward pools created by Users (`10%` platform tax, `5` Ecosystem Points creator minimum).
- **Planned / future streams (per `content/blog/mitimara-economic-model.mdx`):** Pi Ads, carbon credit sales, and event sponsorships (not active yet — never promise as live).

## Target Audience
**Primary ecosystem:** Pi Network Mainnet participants (mobile-first, global across 29 active countries) plus climate-minded Pi donors and community organizers.
**Decision-makers / actors:** Individual Pi Pioneers (self-serve via Pi Browser), local environmental/community organizers funding Local Bounties, and Pi donors evaluating real-world utility apps.
**Primary use case:** Turning real, verifiable local tree plantings and nearby inspections into trusted environmental impact and Pi rewards without trusting a centralized charity intermediary.
**Jobs to be done:**
- Prove a real tree I planted actually exists so I can earn Ecosystem Points and convert eligible points into Pi.
- Find nearby planted Trees within 2 km to verify honestly in a few minutes and earn Verifier rewards.
- Fund measurable reforestation (donations or a city-specific Local Bounty) where every balance, split, and tree record is publicly auditable.
**Use cases:**
- Planting a tree in a neighborhood, farm, or community plot, locking GPS coordinates, and posting Tree Evidence.
- Walking/commuting past a pending Tree within 2 km and submitting a Tree Verification using its unique code.
- Running a city or campus Local Bounty contest with a fixed Pi reward pool and time window.
- Challenging suspicious matured Trees (or contesting a false fake-tree verdict) via Community Policing / Tree Reports.
- Requesting a regional AI Tree Recommendation (`2` Ecosystem Points) before choosing what species to plant.

## Personas
| Persona | Cares about | Challenge | Value we promise |
|---------|-------------|-----------|------------------|
| **Pi Pioneer (Planter / Verifier)** | Real Pi utility, fair rewards, clear rules before staking points, mobile speed in Pi Browser | Skeptical of Pi apps that pay nothing, bury rules, or reward spam/cheating | Locked rules (`5` pts plant → `+30` pts verified; `3` pts verify → `+6` pts matching), 2-of-3 quorum within 2 km, `110+` pts Points Exchange on a `28`-day cycle funded by public pots |
| **Pi Donor / Local Bounty Sponsor** | Auditable impact, knowing where Pi goes, local visibility | "Trust us we planted trees" claims with no site-level proof or open accounting | Public Revenue Pot balances and split percentages, city/radius-scoped Local Bounties, verifiable site-level GPS coordinates and Tree Evidence |
| **Skeptical First-Time Visitor** (Pi Ecosystem Directory, X/Telegram, search) | Fast proof this is live on Pi Mainnet and worth opening Pi Browser | Landing on a closed dashboard wall or vague sustainability slogans | Live Mainnet telemetry on `/`, transparent Revenue Pots on `/revenue-pots`, public `/trees` map and `/trees/[treeId]` proof pages, and Pi Sign-In OAuth in ordinary browsers |

## Problems & Pain Points
**Core problem:** People want to take or fund real climate action and earn genuine utility on Pi Network, but have no easy way to trust whether a claimed tree was actually planted — or whether a Pi app's rewards are real and transparently backed.
**Why alternatives fall short:**
- Traditional tree-planting charities show aggregate counters ("1M trees planted") with no individual GPS pin, photo/video evidence, or peer verification.
- Many Web3/Pi apps promise vague future tokens, hide payout pools behind opaque wallets, or reward low-effort taps instead of physical-world proof.
- One-shot photo apps are easy to game with duplicate/internet images unless local peers physically inspect the site and economic stakes penalize fraud.
**What it costs them:** Wasted Pi donations, forfeited attention/time on dead or low-trust apps, and skepticism that spreads across Pi Network communities.
**Emotional tension:** Distrust ("is this real or another hype app?"), fear of losing staked points unfairly, and hesitation to switch into Pi Browser before seeing proof.

## Competitive Landscape
**Direct:** Other Pi Network eco/sustainability apps & peer-verified ReFi platforms — typically fall short on open pot-by-pot accounting, 2-of-3 local physical quorum, or separate community policing disputes.
**Secondary:** Traditional reforestation donation platforms (charity portals, carbon-offset marketplaces) — rely on institutional trust and delayed annual reports rather than open per-Tree GPS + peer verification and live pot balances.
**Indirect:** Idle/unverified "tap-to-earn" Pi utility apps and social-media planting drives — generate noise without physical accountability, staked incentives, or real payout backing.

## Differentiation
**Key differentiators:**
- **Physical 2-of-3 Verification Quorum within 2 km:** Strict majority (`Math.floor(3 / 2) + 1 = 2`) prevents ties and requires real nearby Users to inspect using the Tree's unique code (`config/rules.ts`).
- **Permanently locked GPS coordinates:** Coordinates lock at submission so a Tree cannot be moved after planting to dodge inspection.
- **Dual-point anti-fraud economy:** Ecosystem Points reward planting/verifying; separate Policing Points (`1` pt stake, `+2` reward on successful report/contest) incentivize ongoing post-maturation auditing.
- **Open public Revenue Pots:** Inbound Pi splits and live balances are published on `/revenue-pots` so participants can verify payout backing before claiming or donating.
- **Local Bounties:** Any User can sponsor a geographically bounded, time-limited Pi reward pool to concentrate planting in a specific city or neighborhood.
- **Live on Pi Mainnet across 29 countries** (`config/site.ts`), with real database-backed telemetry on `/`.
**How we do it differently:** Stake-backed local quorum + locked coordinates + transparent Pi accounting instead of trusting self-reported uploads or closed spreadsheets.
**Why that's better:** Planters and verifiers know the exact math before staking, donors see live pot balances and site-level proof, and bad actors lose staked points.
**Why customers choose us:** Clear, inspectable rules; real physical proof; and direct Pi Mainnet utility built natively around Pi Browser authentication and payments.

## Objections
| Objection | Response |
|-----------|----------|
| "Is MitiMara actually live, or still Testnet / vaporware?" | Live on Pi Mainnet across 29 active countries. Live telemetry (Trees planted, verifications, active Users, open pot balance) and Revenue Pot splits are published openly. |
| "Why do I have to stake Ecosystem Points to plant or verify?" | New Users receive a `10`-point starter reserve. Small stakes (`5` pts to plant, `3` pts to verify) deter spam and fake uploads; honest verified work pays back `+30` pts (planter) and `+6` pts (matching verifier). |
| "Where does the Pi for rewards actually come from?" | Points Exchanges (`110+` pts minimum, `28`-day cycle, keeping the `10`-point starter reserve) draw strictly from open public Revenue Pots funded by a disclosed share of Pi donations and subscriptions — never invented emissions. |
| "What if a verifier lies about my Tree?" | Quorum requires `2` matching assessments of `3` (ties stay unresolved). If a matured Tree still gets a wrong verdict, you can contest it with a Tree Report (`1` Policing Point) for Admin review. |
| "Why do I need Pi Browser?" | Ordinary browsers can browse public Trees, Revenue Pots, and sign in via **Pi Sign-In** OAuth (`accounts.pinet.com`, `username` + `wallet_address` scopes). On-chain Pi Payments (donations, subscriptions, Local Bounties, and Points Exchange payouts) still run inside Pi Browser for native wallet settlement. |

**Anti-persona:**
- Users seeking passive, zero-effort "tap to earn" Pi rewards without planting or physically inspecting real trees.
- Fraudulent uploaders recycling stock photos or fake GPS pins.
- Enterprise ESG buyers expecting third-party-certified carbon credits today (carbon credit integration is roadmap, not live).

## Switching Dynamics
**Push:** Frustration with vague charity counters with zero proof, opaque Pi apps with no live payouts, and "Coming Soon" promises.
**Pull:** Concrete stake/reward math (`5 → +30`, `3 → +6`), visible public Revenue Pots, live verified Trees across 29 countries, and local community pride (Local Bounties).
**Habit:** Staying inside passive Pi mining/chat loops or donating to familiar centralized charities out of inertia.
**Anxiety:** Opening Pi Browser on mobile, enabling GPS permissions, misunderstanding point staking/loss, or worrying a payout pot might be empty.

## Customer Language
*Note: Verbatim User/Pioneer quotes are not yet collected in this repo. Phrases below are drawn from MitiMara's own copy and FAQs — replace/supplement with real Telegram/X Pioneer quotes when gathered.*
**How they describe the problem:**
- `[Pending real Pioneer verbatim quotes from Telegram/X]`
**How they describe us:**
- `[Pending real Pioneer verbatim quotes from Telegram/X]`
**Words to use:**
- Real trees, geotagged, 2-of-3 Verification Quorum, within 2 km, live on Pi Mainnet, open Revenue Pots, unique code, Ecosystem Points, Policing Points, Local Bounty, Points Exchange, Tree Evidence, Pi Browser.
**Words to avoid:**
- Stale "Testnet" copy, dead "Coming Soon" labels, fabricated testimonials/metrics, hype adjectives ("revolutionary", "world-class", "empower", "seamless"), Unicode emojis as UI icons.
- Per `GLOSSARY.md`: avoid *account, pioneer (as DB entity label — fine sparingly in Pi marketing context), member, planting, sapling, submission, review, vote, check, flag, appeal, ticket, credits, coins, score, cashout, hunt, contest pool, campaign, fund, treasury bucket, chatbot, Bamboo*.
**Glossary:** (aligned with [GLOSSARY.md](../GLOSSARY.md))
| Term | Meaning |
|------|---------|
| **Pi Identity** | Verified Pi Network identity (Pi ID + username) attested by Pi Platform. |
| **User** | Persisted MitiMara participant linked to a Pi Identity. |
| **Tree** | Geolocated planting progressing from planted → evidence → verification → matured/archived. |
| **Tree Evidence** | Photo or YouTube video (up to 2 items) showing the Tree and its unique code before verification starts. |
| **Tree Verification** | Authenticity assessment by a non-planter User within 2 km using the Tree's code. |
| **Verification Quorum** | Strict majority (`2` of `3`) required to settle authenticity; ties stay unresolved. |
| **Tree Report** | Dispute against a matured Tree (challenger or planter contest) awaiting Admin resolution. |
| **Ecosystem Points** | Primary balance spent to plant (`5`), verify (`3`), request recommendations (`2`), or create Local Bounties (`5+`), earned from verified work or `1 Pi = 100 pts` subscriptions. |
| **Policing Points** | Separate reputation balance spent to file a Tree Report (`1`), earning `+2` reward on valid reports/contests. |
| **Local Bounty** | Geographically bounded, time-limited Pi reward pool distributed proportionally to participants. |
| **Points Exchange** | Converting Ecosystem Points above the `10`-pt starter reserve (`110+` pts min, `28`-day cooldown) into Pi from open Revenue Pots. |
| **Revenue Pot** | Named public Pi accounting bucket receiving a configured share of inbound Pi inflows. |
| **Mara Assistant** | Grounded support assistant answering authenticated User questions from site docs. |
| **Tree Recommendation** | Async location-based species and planting guide (`2` Ecosystem Points). |

## Brand Values
*Confirmed by founder in v2.*

**1. Proof stays pinned to the ground.**
Every Tree claim requires locked GPS coordinates, photo/video Tree Evidence, and 2-of-3 local inspections within 2 km before rewards release.
*Costs us:* Slower onboarding and fewer raw tree counts than self-reported apps because unverified claims stay stalled and out-of-area Users cannot rubber-stamp remotely.

**2. You see the exact math before you stake.**
All stakes, rewards, cooldowns, quorum rules, and Revenue Pot split ratios are published openly on the public site.
*Costs us:* Less flexibility to change payouts silently or hype speculative APY/earnings promises.

**3. Open books, not trust-me wallets.**
Revenue Pot balances and live mainnet telemetry stay readable to anyone before signing in.
*Costs us:* When pot balances dip, visitors see the real lower balance immediately instead of a curated marketing counter.

**4. Incentives deter fraud automatically.**
Both planters and verifiers put Ecosystem Points at risk, and Policing Points let outsiders challenge suspicious matured Trees.
*Costs us:* Extra friction for honest newcomers (understanding stakes and keeping a 10-point starter reserve) plus Admin overhead to resolve contested Tree Reports.

**Where each one is enforced:**
1. `config/rules.ts` (`maxVerifierDistance: 2`, `maxNoOfTreeVerifications: 3`, `getVerificationQuorum` → `CUTOFF_VERIFICATIONS = 2`, `maxNoOfTreeEvidences: 2`) and locked coordinates FAQ/flow (`components/marketing/home/faqs.tsx`).
2. `config/rules.ts` (`minPlanterPoints: 5`, `minVerifierPoints: 3`, `PLANTER_ECOSYSTEM_REWARD: 30`, `VERIFIER_ECOSYSTEM_REWARD: 6`, `MIN_EXCHANGE_POINTS: 110`, `REWARD_COOLDOWN_DAYS: 28`, `STARTER_POINTS: 10`, `MIN_POLICING_POINTS: 1`, `POLICING_REWARDS: 2`) rendered directly into `hero.tsx`, `how-it-works.tsx`, `home-accountability.tsx`, and `faqs.tsx`.
3. `app/(marketing)/revenue-pots/page.tsx`, `components/marketing/home/stats.tsx`, `components/marketing/home/home-accountability.tsx` pulling live `getSiteStats()`.
4. `config/rules.ts` + `lib/trees/rules/` + Community Policing (`app/app/tree/[treeId]/report/`), and `DESIGN.md` banning fake claims, dead "Coming Soon" buttons, and unverified testimonials.

## Brand Voice
Aligned with [DESIGN.md](../DESIGN.md) ("The Backlit Depot Destination Blind"): industrial clarity, field-ledger precision, high contrast, zero fluff.

| Attribute | Means | Doesn't mean | Example line |
|-----------|-------|--------------|--------------|
| **Direct & Concrete** | Short imperatives and exact outcomes in the first line | Vague mission statements or motivational filler | "Plant Real Trees. Verify 2 of 3. Earn Pi." (`components/marketing/home/hero.tsx`) |
| **Rule-Explicit & Numeric** | Quote real numbers directly from `config/rules.ts` (`2 km`, `2-of-3`, `110+ pts`, `28-day cycle`) | Hiding terms in footnotes or promising "huge rewards" | "Users within 2 km stake 3 Ecosystem Points to inspect the Tree and submit its code." (`how-it-works.tsx`) |
| **Auditable & Honest** | Show stalled states, real trade-offs, and fallback notices plainly | Glossing over empty/unavailable pots or fake urgency | "Live Revenue Pot balances are temporarily unavailable. View the full pot breakdown on the Revenue Pots page." (`home-accountability.tsx`) |
| **Utilitarian & Emoji-Free** | Crisp `lucide-react` icons, sentence-level clarity, zero decorative eyebrows | Emoji-heavy Web3 hype, buzzwords, or exclamation storms | "No. Coordinates lock at submission so nearby verifiers always inspect the exact planting site." (`faqs.tsx`) |

**Tone by context:**
- Support: Calm, grounded, step-by-step (matching `Mara Assistant` and field guides).
- Launch: Factual milestone statements — what is live on Pi Mainnet now, how to try it, and what comes next.
- Errors: Plain cause + exact next action (e.g., location unavailable → enable permissions and retry).
- Sales / Donations: Transparent accounting first ("Inbound Pi donations and subscriptions split openly across public Revenue Pots"), never guilt-tripping.
- Social (`@MitimaraPi`, Telegram): Short field updates, real Tree counts/links, Local Bounty spotlights, zero hype spam.
**Terms we own:** *2-of-3 Verification Quorum*, *Revenue Pots*, *Dual Points*, *Stalled Mid-Step*, *Local Bounty*, *Tree Evidence*.
**Never use (and why):** Stale "Testnet" copy (MitiMara is live on Pi Mainnet); "Coming Soon" dead buttons (`DESIGN.md` rule); "cashout"/"coins"/"credits" (`GLOSSARY.md` precision); fabricated stats/testimonials (breaks auditability); Unicode emojis as UI icons (`DESIGN.md`); kickers/eyebrows above headings (`DESIGN.md`).

## Proof Points
**Metrics (verified static config / live DB sources only):**
- **Active Countries:** `29` (`config/site.ts` — `ACTIVE_COUNTRIES`).
- **Live telemetry (pulled dynamically via `getSiteStats()` on `/` and `/revenue-pots`):** Trees Planted, Tree Verifications, Active Users, Open Pot Balance (`π`), and per-pot `revenueFraction` splits. *(Do not hardcode snapshots in static copy — read live or confirm snapshot date before citing.)*
**Customers / Partners:** `[Pending founder input — none verified in repo]`
**Testimonials:** `[Pending founder input — do not fabricate]`
**Current metrics:** `[Pending founder input — e.g., monthly active planters/verifiers, conversion from / to /app, donation volume]`
**Value themes:**
| Theme | Proof |
|-------|-------|
| Real physical verification | Locked GPS + up to `2` Tree Evidence items + `2`-of-`3` quorum within `2 km` (`config/rules.ts`). |
| Open payout accounting | Live Revenue Pot balances and split fractions on `/revenue-pots`. |
| Fair, transparent stakes | `10` starter pts; `5 → +30` planter; `3 → +6` verifier; `110+` pts exchange minimum; `28`-day cooldown (`config/rules.ts`). |

## Goals
**Business goal:** Establish MitiMara as a high-trust flagship real-world utility site on Pi Network — compounding organic search, AI search, and Pi Ecosystem Directory traffic that feeds downstream planting, verification, donations, Local Bounties, and shares.
**Conversion action:**
- **Outside Pi Browser:** Explore public `/trees` and `/trees/[treeId]` proof pages → share proof or authenticate via **Pi Sign-In** OAuth (`username`, `wallet_address`), opening Pi Browser for on-chain Pi Payments.
- **Inside Pi Browser:** Sign in with Pi Identity → complete first Plant or Verify action (or fund a Donation / Local Bounty).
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
- v2 (2026-12-26) — Confirmed Brand Value trade-offs, locked top 90-day goal to organic/AI search and Pi Ecosystem Directory traffic, and added Pi Sign-In external browser auth positioning.
- v1 (2026-12-26) — Initial auto-draft from codebase (`config/site.ts`, `config/rules.ts`, `GLOSSARY.md`, `DESIGN.md`, `content/`, and `components/marketing/home/`) for founder review.
