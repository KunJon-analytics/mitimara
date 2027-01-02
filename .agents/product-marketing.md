# Product Marketing Context

**Document version:** v7
**Last updated:** 2027-01-02

## Product Overview
**One-liner:** Pi's KYC'd-Pioneer, H3-indexed proof and environmental-action network — plant and check trees on the Living Grid, adopt a tree or neighborhood hex, or fund local tree growth with Pi.
**What it does:** MitiMara (from Swahili *miti*, trees, and *mara*, time/era) is Pi's KYC'd-Pioneer, H3-indexed proof and environmental-action network, anchored live in the Living Grid and survival-escrowed tree network, with live country counts rendered from the map database. Everyday planters, farmers, and smallholders log real trees on their phone and check in as those trees grow; neighbors, field teams, school clubs, estate and church groups, and mobile locals confirm nearby trees with a fresh photo; and Pi donors, diaspora sponsors, or local organizers fund open Pi pools, adopt a tree or hex, or create Persistent Sponsor Groves where every tree and payout balance stays public. Release 1 (three-stage verification), Release 2 (28-day reward cycles and survival-staged local bounties), and Release 3 (Adopt-a-Tree, Adopt-a-Hex, Persistent Sponsor Groves, privacy-safe Res-9 GeoJSON audit packs, and embeddable Verified Impact Widgets) are live on Pi Mainnet. Guardrail: **Pi KYC proves personhood, not honesty or proximity** — every physical claim still requires locked GPS coordinates, live photo/video evidence, 50 m standard / 100 m adaptive nearby checks, 2-of-3 local quorum (7-day fallback to a blind 3-of-5 Steward Jury), 10% honeypots, collusion checks, and Trust Score stakes. Planned roadmap (not live yet): weekly care tasks (dry-season watering and damage checks), hex leagues, followed-hex alerts, sponsor analytics, non-extractive achievement badges, and multi-mission expansion beyond trees (waste, water, and cleanup missions) once neighborhood hex density is proven. Technical rules, formulas, and payout ceilings live separately in `/docs/*` so the public front door and blog stay easy for anyone to read.
**Product category:** Community-verified tree planting app on Pi Network / real-world environmental utility, live on the Living Grid.
**Product type:** Mobile-first web app accessed via Pi Browser (with public web transparency pages for live trees, open Pi pools, guides, `/docs`, public Mara AI assistant, and Pi Sign-In OAuth for ordinary browsers).
**Business model:**
- **Active Pi inflows:** One-time Pi Donations (`purpose: "donate"`) and one-time 1 Pi Supporter payments. Inbound Pi splits 70/5/5/20 across the Planter / Verifier Rewards Pot, Community Policing Rewards Pot, Referral Rewards Pot, and Platform Development Pot. A one-time 1 Pi Supporter payment grants +100 operational points, 30 days of Supporter status (no auto-renewal), and 3 free AI Tree Recommendations with zero Epoch Shares.
- **Reward Epochs (28-day payouts):** Active open-world work settles at the close of each 28-day Reward Epoch, budgeting up to 25% of each active pool (`WORK`, `POLICING`, `REFERRAL`; pools below 0.40 Pi accumulate). Exact per-share caps (0.005 / 0.02 / 0.01 Pi), concentration caps (10% WORK cap at 10+ earners), claim minimums (0.01 Pi with dust rollover), and 90-day claim expiry live in `/docs/points-and-rewards`.
- **Local Bounties (sponsor a local tree drive):** Geographically bounded, time-limited Pi reward pools created by Users (10% deposit fee, 5 operational points to create). Bounties of 10 Pi or more use Survival Escrow mode splitting net escrow 30% / 35% / 35% across planting, 90-day, and 1-year survival tranches (unlocking at end date, +120 days, and +410 days; empty survival tranches roll into tax-exempt Auto-Replant child bounties by default for up to 2 cycles in the same area, or sweep to the Planter / Verifier Rewards Pot when the creator opts in). Bounties under 10 Pi may use Quick Planting.
- **Adopt-a-Tree (`ADOPT_TREE`, live in Release 3):** 1–5 Pi sponsorship of an existing authentic Tree by a User other than its planter (no self-adoption). 10% routes to open Revenue Pots; 90% funds a planter survival bonus across remaining unverified `SURVIVAL_90D` and `SURVIVAL_365D` checks (50/50 when both remain, 100% to `SURVIVAL_365D` if `SURVIVAL_90D` is already verified, 100% to open Revenue Pots if `MATURED`). Multiple co-adopters are allowed; the earliest active adopter earns the First Guardian badge. Failed or archived Trees sweep locked bonus amounts to the Planter / Verifier Rewards Pot. Stewardship sponsorship only — never legal land or tree ownership.
- **Adopt-a-Hex (`ADOPT_HEX`, live in Release 3):** 5–20 Pi guardianship of a Res-8 neighborhood hex; 100% routes to open Revenue Pots; multi-adopter support with active guardians displaying the Hex Pi Guardian badge. No zone rights or legal land ownership.
- **Persistent Sponsor Groves (live in Release 3):** Trust Score >= 40 or Admin, 0 Pi registration fee, planting target 1–100000, up to 500 Res-8 H3 cells. Groups multiple linked Local Bounty campaigns and preserves history across Auto-Replant Rollovers, with a privacy-safe Res-9 GeoJSON audit pack and an embeddable Verified Impact Widget. Verified reforestation ledger only — never certified carbon credits.
- **Feature-flagged rewarded credits (pending Pi Core Team approval):** `Pi.Ads` Rewarded Credits are implemented behind `PI_ADS_ENABLED` / `NEXT_PUBLIC_PI_ADS_ENABLED` (default off), server-verified through `GET /v2/ads_network/status/{adId}` requiring `mediator_ack_status === "granted"`. They grant +2 operational Ecosystem Points (up to the 500-point soft cap) or +1 free AI Tree Recommendation, max 3 per UTC day, 0 Epoch Shares, 0 Policing Points. Pending Pi Core Team approval in Portal -> Dev Ad Network — never claim Pi.Ads monetization is active before approval.
- **Legacy Points Exchange:** Ended and kept as a read-only history archive in `/app/exchange/ecosystem`.
- **Planned roadmap (not live yet — never claim as active):** weekly care tasks (dry-season watering and damage checks), hex leagues, followed-hex alerts, sponsor analytics, non-extractive achievement badges, and multi-mission expansion beyond trees to waste, water, and cleanup missions once neighborhood hex density is proven.
- **Planned / future streams (not active yet — never promise as live):** event sponsorships and third-party certified carbon credit integration (future/unclaimed). Carbon credit sales are never offered, and no legal land or tree ownership is ever conveyed.

## Target Audience
**Primary ecosystem (equal 3-pillar front door):**
1. **Plant Trees — Everyday Planters, Farmers & Smallholders:** Farmers, rural/town landholders, smallholders, and community growers on mobile inside Pi Browser (many English-as-second-language) who want to log trees on their phone, prove they stay healthy, and earn Pi rewards.
2. **Verify Nearby — Neighbors, Pi Pioneers & Mobile Locals:** Pi users who may not have land to plant, including field teams, school clubs, estate and church groups, and mobile locals who walk to nearby trees within 2 km, inspect them within 50 m (up to 100 m when GPS accuracy is worse than 25 m) with a fresh photo, and earn Pi rewards for keeping the record honest. Field teams, school clubs, estate and church groups, and mobile locals are also the core weekly-cadence audience for Living Grid weekly loops once those planned roadmap features ship.
3. **Fund Real Growth — Pi Donors, Diaspora Sponsors & Local Sponsors:** Pi holders, diaspora supporters, diaspora sponsors, clubs, and NGOs who want auditable reforestation where they can see every tree pin, photo, and open Pi pool balance, or adopt a tree, adopt a hex, or create a Persistent Sponsor Grove.

**Depth layer (not the front door):** Auditors, Pi Core / Ecosystem Directory reviewers, Stewards, and power users who read `/docs/*` or ask Mara AI technical questions.

**Jobs to be done:**
- Log a real tree I planted, keep it alive, and earn Pi rewards when neighbors confirm it.
- Find nearby trees on a map, walk over to take a fresh photo, and earn Pi rewards for honest checks.
- Fund or adopt real trees through a donation, Adopt-a-Tree, Adopt-a-Hex, Persistent Sponsor Grove, or local planting drive where every tree photo, location pin, and Pi pool balance is open to inspect.
- Once Living Grid weekly loops ship (planned roadmap, not live yet): keep a weekly care rhythm with a field team, school club, estate or church group, or as a mobile local.

## Personas
| Persona | Cares about | Challenge | Value we promise |
|---------|-------------|-----------|------------------|
| **Farmer / Everyday Planter** | Simple phone steps, fair treatment, knowing how to get started with starter points | Intimidated by technical crypto/math jargon or losing points unfairly | Plain steps: plant, snap a live photo with the tree code, get confirmed by neighbors, earn Pi on each 28-day cycle |
| **Neighbor Verifier (Pi Pioneer)** | Earning Pi honestly without needing land, fast mobile flow | Unclear rules on distance, photos, or what happens if nobody else lives nearby | Find trees within 2 km, check from within 50 m (up to 100 m when GPS accuracy is worse than 25 m) with a fresh photo, earn Pi rewards when confirmed (trusted community reviewers handle rural cases after 7 days) |
| **Pi Donor / Local Sponsor / Diaspora Sponsor** | Knowing Pi actually funds living trees, not vague promises | Charity counters with zero site-level proof or hidden wallets | Public tree map with locked GPS and photos, open 70/5/5/20 Pi pools, Adopt-a-Tree (1–5 Pi), Adopt-a-Hex (5–20 Pi), Persistent Sponsor Groves, and local planting drives released in stages as trees survive |
| **Field Team / Club Organizer (Roadmap)** | A repeat weekly care rhythm for school clubs, estate and church groups, or mobile locals | No weekly care loop exists yet | Planned Living Grid weekly care check-ins, hex leagues, and followed-hex alerts once hex density is proven (not live today) |
| **Auditor / Reviewer (Depth Layer)** | Exact formulas, anti-fraud mechanics, payout caps, dispute rules | Marketing summaries hide technical limits | Linked `/docs/*` reference specs matching `config/rules.ts` verbatim, plus Mara AI technical mode |

## Problems & Pain Points
**Core problem:** People want to grow, check, or fund real trees and see honest value on Pi Network, without deciphering whitepaper jargon or trusting unverified counters.
**Why alternatives fall short:**
- Traditional charities show aggregate counters ("1M trees planted") with no individual map pin, photo proof, or survival follow-up.
- Many Web3/Pi apps hide payout pools, promise speculative tokens, or reward taps instead of real physical work.
- One-shot photo apps are easy to cheat without nearby physical checks and small refundable stakes.
**Emotional tension:** Confusion from technical terminology, skepticism ("is this real on Pi Mainnet?"), and fear of making a mistake with points or Pi Browser.

## Competitive Landscape
**Direct:** Other Pi Network eco/sustainability apps and peer-verified ReFi platforms — typically fall short on plain-English UX, open pot-by-pot accounting, 50 m standard (100 m adaptive) physical verification, or community disputes.
**Secondary:** Traditional reforestation donation platforms — rely on institutional trust and delayed annual reports rather than per-Tree GPS, fresh-photo neighbor checks, survival check-ins, and live pool balances.
**Indirect:** Idle/unverified "tap-to-earn" Pi apps and social-media planting drives — no physical accountability or open Pi pool backing.

## Differentiation
- **Pi's KYC'd-Pioneer, H3-indexed proof network anchored live in the Living Grid:** Pi KYC gives a human-verified base for Sybil resistance, and MitiMara turns it into H3-indexed physical proof and environmental action on a live Living Grid. Guardrail: **Pi KYC proves personhood, not honesty or proximity** — every physical claim still needs locked GPS, fresh photo evidence, nearby checks, and stakes.
- **Survival-escrowed tree network:** Trees are checked at planting, 90 days, and 1 year so long-term survival matters; Survival Escrow tranches and Adopt-a-Tree survival bonuses release only as trees survive.
- **Three ways in on one public ledger:** Plant real trees, verify nearby trees, or fund and adopt — Adopt-a-Tree (1–5 Pi), Adopt-a-Hex (5–20 Pi), and Persistent Sponsor Groves sit alongside donations and local drives on one public, verifiable ledger.
- **Physical nearby confirmation + rural fallback:** Nearby neighbors inspect from within 50 m (up to 100 m when GPS accuracy is worse than 25 m) with a fresh photo (2 of 3 matching). When no one lives close by after 7 days, trusted community reviewers (Steward Jury, 3 of 5) decide blindly.
- **Open books & capped payouts:** Inbound Pi splits 70/5/5/20 across open pools published live on `/revenue-pots`; 28-day payout cycles stay predictable and capped.
- **Two-layer clarity:** Simple plain English on the site, blog, and Mara's default answers; full math and anti-fraud rules in `/docs/*`.
- **Honest live-vs-roadmap boundary:** Trees are the only live mission today. Weekly care tasks, hex leagues, followed-hex alerts, sponsor analytics, and waste/water/cleanup missions are planned roadmap items (not live) and are never marketed as shipped.

## Objections
| Objection | Response |
|-----------|----------|
| "Is MitiMara actually live on Pi Mainnet?" | Yes — Release 1, Release 2, and Release 3 are live on Pi Mainnet, with live tree pins, live country counts, and open Pi pool balances visible without logging in. Planned roadmap items such as weekly care tasks, hex leagues, and waste/water/cleanup missions are not live yet. |
| "I'm a farmer/planter, not a tech person. Is this hard to use?" | Open MitiMara in Pi Browser, take a clear photo of your tree, and lock its location. New users start with 10 free operational points, and Mara AI answers questions in plain English on any page. |
| "Do I need land to participate?" | No. Adopt a living tree for 1 Pi, guard a neighborhood grid cell (hex) for 5–20 Pi, back a Persistent Sponsor Grove, check nearby trees within 2 km, or fund open Pi pools and local drives. |
| "Are weekly care tasks, hex leagues, followed-hex alerts, or waste/water/cleanup missions live?" | No — those are planned roadmap items and are not live today. Live today are tree planting, nearby verification, 28-day Reward Epochs, Survival Escrow Local Bounties, Adopt-a-Tree, Adopt-a-Hex, and Persistent Sponsor Groves. |
| "Where does the Pi for rewards come from?" | Donations and one-time 1 Pi Supporter payments split 70/5/5/20 into open Pi pools. Every 28 days, up to 25% of each active pool pays verified work. Local drives pay directly from pre-funded escrow. |
| "Do I need Pi Browser?" | You can browse live trees, open pools, guides, docs, and ask Mara in any browser - and sign in with Pi Sign-In OAuth. On-chain Pi payments (donations, one-time Supporter payments, local drives, payouts) run inside Pi Browser. |

**Anti-persona:**
- Users seeking passive, zero-effort "tap to earn" Pi rewards without planting, checking, or funding real trees.
- Fraudulent uploaders recycling stock photos or fake GPS pins.
- Enterprise ESG buyers expecting third-party-certified carbon credits or legal land/tree ownership today (not offered; verified reforestation ledger only).
- Anyone claiming Pi.Ads monetization is active before Pi Core Team Dev Ad Network approval.

## Switching Dynamics
**Push:** Frustration with vague charity counters, opaque Pi apps, and overly technical Web3 copy.
**Pull:** Five-second clarity (plant, verify nearby, or fund), real live trees mapped across countries worldwide, open Pi pools, and public Mara help.
**Habit:** Staying inside passive Pi loops or donating to familiar centralized charities.
**Anxiety:** Opening Pi Browser on mobile, enabling GPS/camera, understanding starter points vs. Pi rewards.

## Customer Language
*Note: Verbatim User/Pioneer quotes are not yet collected in this repo — gather from Telegram/X when available.*
**Words to use on Layer 1 (front door, blogs, default Mara):**
- Plant a tree, check a nearby tree, fund tree growth, live on Pi Mainnet, real photos, locked map pin, 28-day payout cycle, open Pi pools, starter points, trusted community reviewers, local tree drive, full rules in Docs, Pi Browser, ask Mara.
**Jargon to keep off Layer 1 (move to `/docs/*` and technical Mara mode):**
- `dMRV`, `pHash`, `EXIF soft-safe`, `sunset at 410`, `honeypot`, `Three-Ledger Economy`, `0.005 / 0.02 / 0.01`, `10% whale cap`, `SURVIVAL_90D`, `SURVIVAL_365D`, `VERIFIED_FAKE`, `ROLLOVER`, `OAuth scopes`.
**Never use (and why):**
- Stale "Testnet" copy (Release 1 & 2 are live on Pi Mainnet).
- Claims that operational points convert directly to Pi, or that donations mint 100 points per Pi (only one-time 1 Pi Supporter payments grant +100 operational points).
- Dead "Coming Soon" buttons, fabricated testimonials/metrics, hype adjectives (`revolutionary`, `seamless`, `robust`, `empower`, `unlock`), Unicode emojis as UI icons, eyebrows/kickers above headings.
- Per `GLOSSARY.md`: avoid *account, member, sapling, submission, ticket, coins, cashout, hunt, contest pool, campaign, treasury bucket, chatbot, Bamboo*. (When speaking to farmers/visitors on Layer 1, plain explanations like "nearby check" or "local tree drive" may sit alongside canonical terms in `/docs/*`.)

## Brand Values
*Confirmed by founder.*
*Guardrail:* **Pi KYC proves personhood, not honesty or proximity.** KYC'd-Pioneer identity resists Sybil farming, but every physical claim still requires locked GPS coordinates, fresh photo evidence, nearby checks, and stakes.

**1. Proof stays pinned to the ground.**
**Pi KYC proves personhood, not honesty or proximity.** Every tree claim requires locked GPS coordinates, live photo or video evidence, and nearby physical confirmation within 50 m (up to 100 m when GPS accuracy is worse than 25 m); rural and stalled cases escalate to a blind Steward Jury.
*Costs us:* Slower onboarding and fewer raw tree counts than self-reported apps because unverified claims stay stalled and out-of-area users cannot rubber-stamp remotely.

**2. You see the exact math before you stake.**
All stakes, refills, reward weights, payout caps, pool splits, quorum rules, and tranche schedules are published openly in `/docs/*`.
*Costs us:* Less flexibility to change payouts silently or hype speculative earnings promises.

**3. Open books, not trust-me wallets.**
Revenue Pot balances (70/5/5/20), payout budgets, Survival Escrow tranches, and live Mainnet telemetry stay readable to anyone before signing in.
*Costs us:* When pool balances dip, visitors see the real lower balance immediately instead of a curated marketing counter.

**4. Incentives deter fraud automatically.**
Planters and verifiers stake small refundable points, honeypot checks and Trust Score penalize rubber-stamping, and Tree Reports let outsiders challenge suspicious trees.
*Costs us:* Extra steps for newcomers (starter points, check-in windows) plus Admin oversight on escalated disputes.

**Where each one is enforced:**
1. `config/rules.ts` (`treeLogicConfig`, `verificationV2Config`) and `/docs/verification-and-survival`.
2. `config/rules.ts` (`epochEconomyConfig`, `epochShareWeights`, `survivalEscrowConfig`, `localBountyLogicConfig`, `operationalPointsConfig`, `subscriptionConfig`, `trustTierConfig`) documented in `/docs/*` and compiled into Mara's live Rules Fact Sheet.
3. `app/(marketing)/revenue-pots/page.tsx`, `components/marketing/home/stats.tsx`, `components/marketing/home/home-accountability.tsx`, and `/trees`.
4. `config/rules.ts`, `lib/trees/rules/`, `lib/payments/rules/`, `lib/epochs/rules/`, and Community Policing flows; `DESIGN.md` bans fake claims, dead buttons, and unverified testimonials.

## Brand Voice
Aligned with [DESIGN.md](../DESIGN.md) ("Botanical Monograph"): high-contrast clarity, field-ready warmth, zero fluff.

| Attribute | Means | Doesn't mean | Example line |
|-----------|-------|--------------|--------------|
| **Plain & Welcoming** | Everyday words a farmer, neighbor, or donor grasps in 5 seconds | Whitepaper jargon on the homepage or condescending baby talk | "Plant trees where you live, check a neighbor's tree, or fund local growth with Pi." |
| **Direct & Concrete** | Short sentences, exact outcomes, clear next step | Vague mission statements or motivational filler | "Take a live photo from within 50 m so everyone knows the tree is really there." |
| **Progressive Depth** | Friendly summary upfront, exact formulas one click away in `/docs` | Hiding limits or dumping 12 numbers into one hero sentence | "Want the exact rules and payout math? Read the full Docs." |
| **Auditable & Honest** | Plainly state live status, empty pools, and real trade-offs | Hype claims, fake testimonials, or stale Testnet notices | "Operational points help keep spam out; they do not trade directly for Pi." |

**Tone by context:**
- Public Front Door & Blogs: Warm, simple, action-oriented, focused on one reader goal at a time.
- `/docs/*`: Exact, calm, rule-explicit, citing `config/rules.ts` verbatim.
- Mara AI: Friendly plain English by default; switches to technical specs with `/docs/...` links when asked.
- Errors: Plain cause + exact next action.
- Social (`@MitimaraPi`, Telegram): Short field updates, real tree links, local drive spotlights.

## Proof Points
**Verified static config / live DB sources only (exact figures for `/docs/*` & Mara):**
- **Active Countries:** Live database count rendered dynamically on site (`getSiteStats().activeCountries`); no hardcoded constant in `config/site.ts`.
- **Live telemetry (`getSiteStats()`):** Trees Planted, Tree Verifications, Active Users, Open Pot Balance (`π`), per-pot `revenueFraction` splits, active `OPEN` Reward Epoch summary.
- **Verification & Survival (`config/rules.ts`):** Day 0 `PLANTING` (30%), Days 75–120 `SURVIVAL_90D` (35%), Days 335–410 `SURVIVAL_365D` (35%); live camera max 8 MB; pHash duplicate `<= 6`, verifier distinctness `> 10`; AI vision pre-screen fails closed (up to 3 retries, then Steward Jury; never opens local verification silently), `>= 0.85` rejection grants 1 free re-upload in 48h or 1 Policing Point contest; 2 km discovery, 50 m standard / 100 m adaptive physical check, 2-of-3 local quorum, 7-day fallback to 3-of-5 blind Steward Jury, 10% honeypot rate (2 fails in 30d → 30d suspension), max 3 pairwise verifications / 30d; Trust Score 0–100 (default 40), 5 tiers (`RESTRICTED`/`SEEDLING`/`PLANTER`/`STEWARD`/`GUARDIAN`), stake multipliers `2.0x/1.0x/1.0x/0.6x/0.4x`, daily caps `1/3/5/10/20`; 3-member Dispute Panel, 72h timeout, 5 Pi Admin threshold.
- **Economy (`config/rules.ts`):** Inbound Pi splits 70/5/5/20. 10 starter points; base stakes 5 plant / 3 local verify / 2 jury / 2 AI rec / 5 bounty create; refills +5 planting / +1 verify, soft-cap 500; +5 rescue refill / 30d below 5 pts. 28-day Reward Epochs release up to 25% of each active pool (0.40 Pi min pot), 0.01 Pi min claim with dust rollover, 90d expiry, per-share caps `0.005` (`WORK`) / `0.02` (`POLICING`) / `0.01` (`REFERRAL`) Pi, 10% WORK cap at 10+ earners. Share weights: `30/35/35` milestones, `10/12` local verify on `PLANTING`/survival, `1` jury, `3` honeypot, `10` upheld report (+2 Policing Points), `3` aligned panelist, `10/5` referral activation. Survival Escrow `>= 10 Pi`: 10% deposit fee, 30%/35%/35% tranches unlocking at end date / +120d / +410d, Auto-Replant Rollover default for empty survival tranches (up to 2 tax-exempt cycles, 1 Pi floor; opt-in `sweepEmptyTranchesToGlobal`); Quick Planting `< 10 Pi`. 1 Pi Supporter = +100 operational points, 30d badge, 3 free AI tree recs, 0 Epoch Shares. Legacy Points Exchange read-only archive at `/app/exchange/ecosystem`.
- **Release 3 (`config/rules.ts`):** Adopt-a-Tree 1–5 Pi (presets 1/2/5), 10% open Revenue Pots / 90% planter survival bonus (50/50 remaining `SURVIVAL_90D`+`SURVIVAL_365D`; 100% `SURVIVAL_365D` if 90d verified; 100% open pots if `MATURED`), multi-adopter with First Guardian badge, no self-adoption, failed/archived sweeps locked bonus to Planter / Verifier Rewards Pot; Adopt-a-Hex 5–20 Pi (presets 5/10/20), 100% open Revenue Pots, multi-adopter Hex Pi Guardian badge; dedication cap 160 chars. Persistent Sponsor Groves: Trust Score >= 40 or Admin, 0 Pi registration, planting target 1–100000, max 500 Res-8 H3 cells, slug 3–64, multiple linked Local Bounties preserved across Auto-Replant Rollovers, privacy-safe Res-9 GeoJSON audit pack, embeddable Verified Impact Widget; never legal land/tree ownership or certified carbon credits. Feature-flagged `Pi.Ads` Rewarded Credits (pending Pi Core Team approval in Portal -> Dev Ad Network): +2 operational Ecosystem Points up to 500 soft-cap or +1 free AI Tree Rec, max 3 per UTC day, 0 Epoch Shares, 0 Policing Points, server-verified `GET /v2/ads_network/status/{adId}` with `mediator_ack_status === "granted"`.
- **Positioning & roadmap boundary:** MitiMara is Pi's KYC'd-Pioneer, H3-indexed proof and environmental-action network, anchored live in the Living Grid and survival-escrowed tree network. Guardrail: **Pi KYC proves personhood, not honesty or proximity.** Live today: tree planting, nearby verification, 28-day Reward Epochs, Survival Escrow Local Bounties, Adopt-a-Tree, Adopt-a-Hex, and Persistent Sponsor Groves. Planned roadmap (not live): weekly care tasks (dry-season watering/damage checks), hex leagues, followed-hex alerts, sponsor analytics, non-extractive achievement badges, and multi-mission expansion beyond trees to waste, water, and cleanup missions once neighborhood hex density is proven.

## Goals
**Business goal:** Establish MitiMara as a flagship, accessible real-world utility app on Pi Network — compounding organic search, AI search, and Pi Ecosystem Directory traffic while making the first five seconds obvious to farmers, neighbors, and donors.
**Conversion actions:**
- **Outside Pi Browser:** Explore live `/trees`, `/revenue-pots`, guides, or ask public Mara → share proof or sign in via Pi Sign-In OAuth (`username`, `wallet_address`), opening Pi Browser for on-chain Pi Payments.
- **Inside Pi Browser:** Sign in → Plant a tree, Verify a nearby tree, Fund a donation/local drive, or Claim rewards.
**90-day target priority:** Organic search, AI search, and Pi Ecosystem Directory traffic feeding activations, donations, and local drives.

## Paid Ads
N/A.

## Learnings
| Date | Learning | Evidence | Applies to | Status |
|------|----------|----------|------------|--------|
| 2026-12-28 | Split front-door plain English from technical `/docs/*` specs so non-technical farmers and planters understand MitiMara while auditors and Mara keep exact `config/rules.ts` depth. | Founder positioning decision during Mainnet Wave 1 launch | Public site, blogs, `/docs`, Mara | active |

## Changelog
*Newest first. One line per revision: what changed and why.*
- v7 (2027-01-02) — Adopted the canonical thesis (Pi's KYC'd-Pioneer, H3-indexed proof and environmental-action network, anchored live in the Living Grid and survival-escrowed tree network), added the "Pi KYC proves personhood, not honesty or proximity" guardrail, expanded the audience to field teams, school clubs, estate and church groups, mobile locals, smallholders, and diaspora sponsors, and classified weekly care tasks, hex leagues, followed-hex alerts, sponsor analytics, and waste/water/cleanup missions as planned roadmap (not live).
- v6 (2027-01-02) — Corrected physical verification distance to 50 m standard / 100 m adaptive, aligned the AI vision pre-screen to fail closed with 3 retries then Steward Jury review, and replaced the hardcoded 29-country count with the live database country count rendered on site.
- v5 (2027-01-02) — Synced Release 3 truth: Adopt-a-Tree, Adopt-a-Hex, and Persistent Sponsor Groves with privacy-safe audit pack and embed widget are live; feature-flagged Pi.Ads rewarded operational credits remain pending Pi Core Team approval; added explicit no-legal-ownership and no-certified-carbon-credit boundaries.
- v4 (2026-12-28) — Repositioned front door to equal 3-pillar plain English (Plant Trees, Verify Nearby, Fund Real Growth) live on Pi Mainnet; separated deep specs into `/docs/*`; opened public Mara with Vercel BotID + Firewall WAF and repo-first indexing.
- v3 (2026-12-27) — Aligned all published rules and numbers to Release 2: 28-day Reward Epochs, Survival Escrow tranches, non-dilutive 1 Pi Supporter perk, operational-only Ecosystem Points, 50 m standard / 100 m adaptive physical verification with 7-day 3-of-5 Steward Jury fallback, and read-only Legacy Points Exchange archive.
- v2 (2026-12-26) — Confirmed Brand Value trade-offs, locked top 90-day goal to organic/AI search and Pi Ecosystem Directory traffic, and added Pi Sign-In external browser auth positioning.
- v1 (2026-12-26) — Initial auto-draft from codebase.
