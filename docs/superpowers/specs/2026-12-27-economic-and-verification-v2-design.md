# MitiMara v2 Core — Economic Model & Verification Mechanism Design Spec

**Date:** 2026-12-27
**Status:** Approved (Multi-File Prisma Schema Required)
**Target Branch Strategy:** Phased off `develop` (Testnet first → Mainnet `main` only after verification)
**Scope:** Release 1 (Verification & dMRV Engine) + Release 2 (Non-Dilutive Epoch Economy & Full Pot Payouts)
**Follow-on Scope (Separate Spec):** Release 3 (Adopt/Gift-a-Tree, Sponsor Groves, Pi Ad Network Integration)
**Glossary:** [GLOSSARY.md](../../../GLOSSARY.md)

---

## 1. Intent & Problem Statement

MitiMara is live on Pi Mainnet with working Pi payment settlement, open Revenue Pots, Local Bounties, and peer tree verification. However, auditing the live implementation reveals structural flaws in both verification and economics that block MitiMara from becoming a flagship, industry-standard Pi Network app:

### Verified Verification Gaps
1. **Unenforced physical presence:** `queryNearbyTree` filters within `2 km`, but `submitVerification` (`lib/trees/adapters/lifecycle-evidence.ts`) never checks verifier GPS coordinates on the server, never requires a fresh verifier photo, and displays the planter's 6-character Tree Code inside the verification UI (`verify-tree-form.tsx`). Verifiers can approve trees remotely without visiting the site.
2. **Rubber-stamp & collusion equilibrium:** Verifiers earn `+6` Ecosystem Points simply for matching a 2-of-3 majority (`lib/trees/rules/settlement.ts`), with no blind-vote enforcement on `queryNearbyTree` (`verifications` verdicts selected), no pairwise collusion caps, and no honeypot audits. Blindly clicking "Authentic" is the profit-maximizing play.
3. **Rural cold-start deadlock:** Requiring 2 nearby Pi Users within 2 km stalls honest planters in rural/peri-urban reforestation regions; after `MONTHS_BEFORE_TREES_ARCHIVE (3)` months, the tree archives and the planter forfeits their `5`-point stake.
4. **Day-1 plant-and-forget:** 100% of rewards pay out upon initial Day-1 verification with no capture-integrity checks (live camera, EXIF/pHash duplicate detection, AI vision pre-screen) and no longitudinal survival proof—making the output unsuitable for serious sponsors or future dMRV/carbon buyers.
5. **Human-Admin dispute bottleneck:** Every `TreeReport` requires manual Admin resolution (`resolveReport`).

### Verified Economic Gaps
1. **Unbacked point inflation:** Each verified tree mints `+31` to `+34` net Ecosystem Points (`+25` planter, `+3` per matching verifier) regardless of external Pi inflow.
2. **Circular inflows & trapped denominator:** `decideExchangeReserve` (`lib/payments/rules/payouts.ts`) divides pot balance by `SUM(User.points)` across *all* Users—including dormant accounts' unclaimable `10`-point starter reserve—permanently trapping pot liquidity as inactive signups grow. Meanwhile, Subscriptions (`1 Pi = 100 pts`) put `0.70 Pi` into the Rewards Pot while enabling the buyer to stake 20 trees and mint `500+` net points.
3. **Half-wired secondary pots & Sybilable referrals:** `Community Policing Rewards Pot (5%)` and `Referral Rewards Pot (5%)` accumulate Pi (`lib/pots/constants.ts`), but neither has an active payout flow. Referrals increment `noOfReferrals` on signup (`inngest/functions/auth/user.ts`) before any verified tree exists.
4. **Double-dipping on Local Bounties:** Bounty trees currently mint global Ecosystem Points in addition to claiming bounty Pi, diluting open-world contributors.

---

## 2. Approaches Considered & Selected

1. **Approach A — Phased Modular v2 on Existing Stack with Dual-Track Economy *(Selected by Founder)*:**
   Build on MitiMara's existing stack (Next.js 16, Prisma 7 / Neon, Inngest v4, Cloudinary, OpenRouter via Vercel AI SDK v7, Pi SDK) with zero new paid vendors. Separate **Track 1 Direct Escrow** (1:1 pre-funded Local Bounties & future Sponsor Groves) from **Track 2 Capped 28-Day Community Epochs** (open-world planting/verification, Policing, and verified-tree Referrals). Ship in 3 independent releases: **R1 Verification & dMRV** → **R2 Epoch Economy & Full Pot Payouts** → **R3 Pi Demand & Pioneer Habit Loop** (separate spec).
   - *Why chosen:* Fixes critical exploits first, keeps Prisma migrations small and auditable on `develop` testnet, preserves MitiMara's open-world Revenue Pot mission, and unlocks 1:1 escrow credibility for sponsors.
2. **Approach B — Big-Bang "MitiMara 2.0" Cutover *(Rejected)*:**
   Build R1 + R2 + R3 as one monolithic schema cutover and launch event. Rejected due to high delivery/migration risk on a live Mainnet app and delayed closure of live exploits.
3. **Approach C — Pure Direct-Escrow Marketplace *(Rejected)*:**
   Retire global Ecosystem Points / Revenue Pot payouts entirely so only pre-funded bounties/sponsorships earn Pi. Rejected because it weakens open-world planting outside sponsored regions before sponsor density scales.

---

## 3. Goals, Non-Goals, Anti-Goals, & Constraints

### Goals
- Enforce genuine physical verification locally (`<= 150 m` server GPS + mandatory fresh distinct photo + blind voting) while eliminating rural deadlock via a 7-day automatic fallback to a blind, reputation-gated **Steward Jury**.
- Deliver industry-standard 3-stage longitudinal survival proof (`PLANTING` Day 0 → `SURVIVAL_90D` → `SURVIVAL_365D`) with automated capture integrity (`pHash` duplicate rejection, EXIF checks, privacy-safe OpenRouter AI Vision pre-screen).
- Eliminate unbacked point inflation, trapped dormant starter points, buy-to-dilute subscriptions, and Local Bounty double-dipping via a **Dual-Track Economy** (Direct Escrow + Capped 28-Day Reward Epochs).
- Activate working, anti-Sybil payouts for **Community Policing** and **Referrals** using the existing idempotent Pi App-to-User payout engine (`lib/payments/workers/payout.ts`).
- Migrate existing Mainnet Users cleanly without losing verified tree history or earned value.

### Non-Goals (Out of Scope for This Spec)
- Adopt/Gift-a-Tree consumer storefront, Sponsor Groves UX, and Pi Ad Network rewarded ads (deferred to Release 3 spec).
- External satellite NDVI API ingestion or third-party carbon registry issuance (post-Release 3; our `TreeMilestone` + geotagged EXIF + species fields make trees dMRV-ready without premature integrations).
- Native video hosting (YouTube links remain optional supplemental evidence; live camera photos are the required primary proof).

### Anti-Goals
- Never break mobile ergonomics inside Pi Browser (Android WebView / iOS WKWebView) or hard-reject honest users solely because their mobile browser strips EXIF metadata.
- Never send Pi UIDs, usernames, emails, or user PII to third-party AI models.
- Never allow a paid Subscription or single quiet-epoch participant to arbitrage or bank-run a Revenue Pot.

### Hard Constraints
- Package manager: `pnpm` only; zero new paid vendors or external databases.
- Reuse existing domain architecture: pure env-free rules (`lib/*/rules/`), ports & adapters (`lib/*/adapters/`), `Serializable` transactions with `withSerializableRetry` (`lib/shared/prisma-errors.ts`), and deterministic Inngest step/event IDs.
- Keep `config/rules.ts`, `config/site.ts`, and `inngest/client.ts` env-free.
- All Prisma migrations require explicit founder approval before execution and must be tested on `develop` (testnet) first.

---

## 4. Glossary Additions (`GLOSSARY.md`)

Add the following canonical terms to `GLOSSARY.md` during implementation:
- **Tree Milestone:** One of three verification stages for a **Tree** (`PLANTING`, `SURVIVAL_90D`, `SURVIVAL_365D`), each with its own evidence, verification round, and reward tranche.
- **Trust Score / Trust Tier:** A non-cashable `0–100` reliability score and derived tier (`RESTRICTED`, `SEEDLING`, `PLANTER`, `STEWARD`, `GUARDIAN`) earned from accurate planting, verification, and policing; governs daily limits, stake multipliers, and jury eligibility.
- **Steward / Steward Jury:** A `STEWARD`- or `GUARDIAN`-tier **User** eligible to blindly verify rural/escalated **Tree Milestones** (`3`-of-`5` quorum) and arbitrate **Tree Reports** (`3`-of-`3` unanimous first-level panel).
- **Honeypot Audit:** An anonymized, known-outcome calibration case injected transparently (`10%`) into the **Steward Jury** queue to detect rubber-stamping and reward careful inspection.
- **Reward Epoch:** A fixed `28`-day accounting cycle that budgets up to `25%` of each active **Revenue Pot** across **Work**, **Policing**, and **Referral** pools.
- **Epoch Share:** A non-transferable credit earned within a single **Reward Epoch** for verified open-world contributions, upheld policing, or activated referrals; settled into a claimable Pi payout at epoch close.

---

## 5. Release 1 — Verification & dMRV Engine

### 5.1 Three-Stage Milestone Lifecycle (`TreeMilestone`)

Each **Tree** progresses through three sequential milestones (reward weights sum to `100%`):

| Stage (`MilestoneStage`) | Unlock Window | Weight | Planter Requirements | Verification Quorum |
| --- | --- | --- | --- | --- |
| `PLANTING` | Day 0 (on creation) | `30%` | Locked GPS + `1–2` live camera photos showing newly planted sapling in soil & visible 6-char Tree Code (+ optional YouTube video) | Local `2-of-3` (`<= 150 m` + fresh photo) → after `7d`, Steward Jury `3-of-5` |
| `SURVIVAL_90D` | `plantedVerifiedAt + 75d` to `+120d` (45-day window) | `35%` | Server-checked planter GPS `<= 150 m` from locked Tree coordinates + `1–2` fresh live photos of the growing sapling showing landmark continuity | Local `2-of-3` (`<= 150 m` + fresh photo) → after `7d`, Steward Jury `3-of-5` |
| `SURVIVAL_365D` | `plantedVerifiedAt + 335d` to `+410d` (75-day window; requires `SURVIVAL_90D` `AUTHENTIC`) | `35%` | Server-checked planter GPS `<= 150 m` from locked Tree coordinates + `1–2` fresh live photos showing 1-year growth & landmark continuity | Local `2-of-3` (`<= 150 m` + fresh photo) → after `7d`, Steward Jury `3-of-5` |

#### Milestone Status Machine (`MilestoneStatus`)
```text
AWAITING_EVIDENCE
  ──(planter uploads photo)──▶ AI_SCREENING
  ──(AI PASS / NEEDS_REVIEW / provider error)──▶ OPEN_LOCAL
  ──(AI REJECT, confidence >= 0.85)──▶ AI_REJECTED
       └──(1 free re-upload within 48h)──▶ AI_SCREENING
       └──(contest with 1 Policing Point)──▶ OPEN_JURY
       └──(48h elapsed with no action)──▶ VERIFIED_FAKE (stake forfeited)
OPEN_LOCAL
  ──(local 2-of-3 quorum reached)──▶ VERIFIED_AUTHENTIC | VERIFIED_FAKE
  ──(7 days elapsed without quorum)──▶ OPEN_JURY (preserves any existing 1 local vote)
OPEN_JURY
  ──(3-of-5 quorum reached)──▶ VERIFIED_AUTHENTIC | VERIFIED_FAKE
  ──(90 days elapsed without quorum)──▶ EXPIRED_UNRESOLVED (planter stake refunded)
SURVIVAL_90D / SURVIVAL_365D (AWAITING_EVIDENCE)
  ──(window closes past Day 120 / Day 410 without evidence)──▶ EXPIRED_DEAD
       (natural mortality: prior earned rewards kept, remaining tranches stay unminted)
```

#### `Tree.status` Mapping (Backward Compatible)
Keep existing `TreeStatus` enum values and add `ESTABLISHED` and `FLAGGED`:
- `PLANTED`: Created, `PLANTING` in `AWAITING_EVIDENCE` or `AI_REJECTED`.
- `LISTED`: `PLANTING` in `AI_SCREENING` / `OPEN_LOCAL` / `OPEN_JURY` with `0` human votes.
- `VERIFYING`: `PLANTING` has `>= 1` human vote awaiting quorum.
- `VERIFIED` *(legacy transient)*: Retained in enum for backward compatibility; drained prior to R1 cutover. Under v2, milestone quorum resolution and reward/trust settlement run atomically in one `Serializable` transaction without parking Trees in `VERIFIED`.
- `ESTABLISHED` *(new)*: `PLANTING` is `VERIFIED_AUTHENTIC` (`Tree.isAuthentic = true`, `dateVerified` set); eligible for `SURVIVAL_90D` and `SURVIVAL_365D`.
- `MATURED`: `SURVIVAL_365D` is `VERIFIED_AUTHENTIC` (`1-Year Proven` Tree), OR legacy grandfathered verified Tree (`Legacy Verified`, permanently excluded from `open-survival-windows`), OR `PLANTING` resolved `VERIFIED_FAKE` (`isAuthentic = false`).
- `FLAGGED` *(new)*: Any verified milestone currently has a `PENDING` `TreeReport` (restored to `ESTABLISHED` or `MATURED` upon resolution).
- **Public Map & Stats Compatibility:** Update `lib/queries/trees.ts` so the public "Verified" filter (`status === "MATURED"`) queries `status: { in: ["ESTABLISHED", "MATURED"] }, isAuthentic: true` and surfaces the appropriate verification badge (`Legacy Verified`, `Planted`, `90-Day Proven`, `1-Year Proven`).
- **In-Flight Trees at R1 Cutover `[Builder-Check Call]`:**
  - Drain any legacy `VERIFIED` Trees via existing `verification-completed` before R1 cutover.
  - `PLANTED` (no evidence yet): backfill `TreeMilestone (stage: PLANTING, status: AWAITING_EVIDENCE)`.
  - `LISTED` / `VERIFYING` (legacy evidence + `0–2` legacy `TreeVerification` votes): backfill `TreeMilestone (stage: PLANTING, status: OPEN_LOCAL, openedLocalAt: tree.updatedAt)` and copy existing `TreeVerification` rows into `MilestoneVerification (channel: LOCAL_PHYSICAL, stakeDebited: 3)` so prior votes carry over toward `2-of-3` quorum (and rows `> 7d` escalate cleanly to `OPEN_JURY`). Disable legacy `verification-completed` payouts for migrated milestones to prevent double-award; once `VERIFIED_AUTHENTIC`, anchor `SURVIVAL_90D` at `milestone.verifiedAt`.

### 5.2 Layer-1 Capture Integrity & AI Vision Pre-Screen

1. **Pi Browser–Safe Live Camera Capture:**
   - Planter evidence upload and local verifier photo upload use native camera capture (`<input type="file" accept="image/*" capture="environment">`) instead of Cloudinary's gallery file picker (`sources: ["local", "camera"]` removed for new v2 evidence).
   - Raise upload limit from `1 MB` to `8 MB` (`maxFileSize: 8_000_000`) so modern phone cameras don't fail raw upload; Cloudinary stores the original for EXIF/`pHash` extraction and serves auto-compressed delivery URLs (`f_auto,q_auto:good,w_1600,c_limit`).
   - Record client shutter GPS (`capturedLat`, `capturedLng`) and shutter timestamp (`capturedAt`, validated within `15 minutes` of server receipt).
2. **Server-Side Cloudinary Metadata & Perceptual Hash Gate (`lib/media/`):**
   - On evidence attachment, the server calls `cloudinary.api.resource(publicId, { image_metadata: true, phash: true })` (using existing `cloudinary` v2.12.0 + `CLOUDINARY_API_SECRET` — zero new packages).
   - **Perceptual Duplicate Check (`pHash`):** Persist Cloudinary's 16-hex-char 64-bit `phash` on `Media`. Reject (`409 duplicate_evidence`) if any non-archived `Media.phash` (across *all* trees and *earlier* milestones of the same tree, excluding deleted items) has Hamming distance `<= 6` (computed in Postgres via `bit_count(('x' || phash)::bit(64) # ('x' || $1)::bit(64)) <= 6`, with a pure TS popcount helper in `lib/media/rules/` for unit tests).
   - **Local Verifier Distinctness Check:** A local verifier's fresh photo must have Hamming distance `> 10` from the planter's milestone photo(s) (prevents re-uploading or screenshotting the planter's image).
   - **EXIF Verification (Soft-Safe for Stripped Mobile EXIF):**
     - If EXIF `DateTimeOriginal` exists and is `> 24 hours` before submission → hard reject (`400 stale_photo`).
     - If EXIF GPS exists and is `> 250 m` from the Tree's locked coordinates → hard reject (`400 exif_location_mismatch`).
     - If browser stripped EXIF → record `exifStatus = "STRIPPED"` and allow through (adds a visible signal for AI & Steward Jury; never blocks honest users on budget phones).
3. **Async AI Vision Pre-Screen (`inngest/functions/trees/screen-milestone.ts`):**
   - Uses existing `@openrouter/ai-sdk-provider` + Vercel AI SDK v7 `Output.object` (`OPENROUTER_VISION_MODEL`, optional env var defaulting to `google/gemini-2.5-flash`).
   - **Privacy Rule:** Payload contains **ONLY** Cloudinary image URL(s), `MilestoneStage`, previous verified milestone image URL (for `SURVIVAL_90D`/`SURVIVAL_365D`), expected 6-char Tree Code (`PLANTING` only), `exifStatus`, and coarse climate zone. **Zero Pi UIDs, usernames, or user IDs.**
   - Structured output: `{ verdict: "PASS" | "NEEDS_REVIEW" | "REJECT", confidence: number, hasSaplingInSoil: boolean, visibleCodeMatches: boolean | null, matchesPriorLandmark: boolean | null, suspectedScreenOrStock: boolean, summary: string }`.
   - **Routing:**
     - `REJECT` with `confidence >= 0.85` → `AI_REJECTED` (planter gets 1 free re-upload within 48h, or can contest to `OPEN_JURY` for `1` Policing Point; after 48h unresolved, cron marks `VERIFIED_FAKE`).
     - `PASS`, `NEEDS_REVIEW`, or any AI API timeout/5xx (**fail-open**) → `OPEN_LOCAL`.

### 5.3 Layer-2 Dual Human Verification & Anti-Collusion

#### Path A: Local Physical Verification (`OPEN_LOCAL`, Days 0–7)
- **Discovery:** Nearby verified/open milestones remain discoverable within `2 km` (`maxVerifierDiscoveryKm = 2`).
- **Blind UI:** Strip existing verification verdicts from all pending queries (`queryNearbyTree` must NEVER return `verifications[].treeIsAuthentic` or vote counts).
- **Physical Presence Proof (Closes Remote-Code Exploit):**
  - `submitLocalVerification` requires verifier live `latitude`/`longitude` and verifies **server-side** via Haversine distance that verifier is within **`150 m`** (`maxPhysicalVerifyMeters = 150`) of the Tree's locked coordinates.
  - Requires a **mandatory fresh live photo** (`IMAGE`, uploaded via camera capture) passing `pHash` checks.
  - Verifier no longer types `Tree.code` off the planter's screen (Tree Code remains purely for planter anti-stock-image proof + AI OCR).
- **Anti-Collusion Graph Guards (Enforced in `Serializable` TX):**
  - `planterId !== caller.id` and one vote per `(milestoneId, verifierId)`.
  - **Referral Exclusion:** Caller cannot verify a Tree if `planter.referrer === caller.username` OR `caller.referrer === planter.username`.
  - **Rolling Pairwise Cap:** Caller cannot verify more than **`3` milestones** for the same `planterId` within the last `30 days` (`MAX_PAIRWISE_VERIFICATIONS_30D = 3`).
- **Quorum:** Strict majority `2-of-3` (`checkVerificationComplete` with `maxVerifications = 3`).

#### Path B: Blind Remote Steward Jury (`OPEN_JURY`, Auto-Escalation after 7 Days)
- **Escalation Cron (`escalate-unverified-milestones`, daily):** Moves any `OPEN_LOCAL` milestone where `openedLocalAt <= now - 7 days` to `OPEN_JURY`. Any single local vote already submitted is preserved and counts as `1` vote toward the `3-of-5` quorum.
- **Eligibility:** Caller must have `trustTier in ["STEWARD", "GUARDIAN"]` and `(stewardSuspendedUntil === null || stewardSuspendedUntil <= now)`.
- **Opaque Blind Assignment (`claimNextJuryAssignment`):**
  - Stewards cannot browse or pick specific Tree IDs to verify. Calling `claimNextJuryAssignment` creates a `20`-minute `JuryAssignment` lease (`status: ASSIGNED`) for either:
    - With **`10%` probability** (`HONEYPOT_RATE = 0.10`, when calibration pool is non-empty): a **Honeypot Audit** drawn from confirmed `VERIFIED_AUTHENTIC` or `VERIFIED_FAKE` historical milestones (anonymized, stripping planter username & outcome).
    - Otherwise: the oldest eligible `OPEN_JURY` milestone excluding trees planted by caller, already voted by caller, linked via referrer/referee, or hitting the rolling 30-day pairwise cap (`<= 3`).
  - Both return the exact same client DTO keyed only by opaque `assignmentId` (never exposing whether it is a Honeypot).
- **Quorum:** Strict majority `3-of-5` (`maxVerifications = 5`).
- **Honeypot Scoring:**
  - Passing a Honeypot: refunds operational stake, awards `+3` Trust Score, and awards normal Steward Jury verification shares.
  - Failing a Honeypot: forfeits operational stake, applies `-15` Trust Score, increments rolling 30-day honeypot failure count; `>= 2` failures in `30 days` sets `stewardSuspendedUntil = now + 30 days`.

### 5.4 Trust Score, Trust Tiers, & Self-Scaling Dispute Panel

#### Trust Score (`0–100`, default `40`) & Tier Table
| Tier (`TrustTier`) | Score Range | Additional Qualification Gates | Stake Multiplier | Daily Planting Cap | Permissions |
| --- | --- | --- | --- | --- | --- |
| `RESTRICTED` | `0–24` | — | `2.0x` | `1` tree/day | Plant only (no Local Verify or Jury) |
| `SEEDLING` | `25–49` | Default (`40`) on signup | `1.0x` | `3` trees/day | Plant + Local Verify |
| `PLANTER` | `50–74` | — | `1.0x` | `5` trees/day | Plant + Local Verify |
| `STEWARD` | `75–89` | `>= 5` accurate verifications OR `>= 3` verified trees; verifier accuracy `>= 85%` (if `totalVerifications > 0`); account age `>= 14d`; not suspended | `0.6x` | `10` trees/day | Plant + Local Verify + Steward Jury + Dispute Panel |
| `GUARDIAN` | `90–100` | `>= 15` accurate verifications; verifier accuracy `>= 92%`; account age `>= 30d`; not suspended | `0.4x` | `20` trees/day | Same as Steward + priority Dispute Panel assignment |

- Effective operational stake = `Math.max(1, Math.round(baseStake * multiplier))`. Base stakes: `PLANTING = 5`, `SURVIVAL_90D = 0`, `SURVIVAL_365D = 0`, `LOCAL_VERIFY = 3`, `JURY_VERIFY = 2`.
- **Trust Score Deltas (clamped `0..100`):**
  - Milestone verified `AUTHENTIC`: planter `+4` (`PLANTING`), `+6` (`SURVIVAL_90D`), `+8` (`SURVIVAL_365D`).
  - Verification matches final verdict: `+2` (Honeypot pass: `+3`).
  - Verification misses final verdict: `-5` (Honeypot fail: `-15`).
  - Milestone resolved `VERIFIED_FAKE` (or upheld outsider report): planter `-25`; colluding `AUTHENTIC` verifiers `-12`.
  - `TreeReport` upheld: reporter `+6`; `TreeReport` declined: reporter `-6`.

#### Decentralized First-Level Dispute Panel (Replaces Admin Bottleneck)
- Any `TreeReport` filed against a verified milestone (`1` Policing Point stake, existing eligibility rules preserved and scoped to `milestoneId`) transitions the Tree to `FLAGGED` and opens a **3-member Dispute Panel** (`3` blindly assigned `STEWARD`/`GUARDIAN` Users uninvolved with the tree/planter/verifiers).
- **Report Cardinality & Eligibility `[Builder-Check Call]`:** Allow at most **one active (`PENDING`) report per Tree** at a time (enforced via Postgres partial unique index `WHERE status = 'PENDING'`) and at most **one report per `(milestoneId, reporterId)`** (so a Tree whose earlier report was `DECLINED` can be reported again on a later milestone or by another reporter). Update `queryTreeForReport` to accept `status in ["ESTABLISHED", "MATURED"]` (with at least one verified milestone) instead of only `MATURED`.
- **Auto-Resolution Rule:**
  - If all `3` panelists vote unanimously (`AGREED` or `DECLINED`) **AND** the tree is NOT linked to a high-value Local Bounty (`totalBounty >= 5 Pi`): the system executes the exact same atomic resolution plan as Admin `resolveReport` (reversing/awarding Trust Scores, canceling unsettled `EpochShare` rows in the current open epoch, adjusting unclaimed bounty counts, refunding or awarding Policing Points, and recording `resolver: "DISPUTE_PANEL"`).
  - If the panel splits (`2-1`), fails to finish within `72 hours`, OR the tree belongs to a Local Bounty with `totalBounty >= 5 Pi`: escalates to Admin queue (`resolveReport`), where an Admin has final binding authority.
  - Aligned Dispute Panelists earn `+3` Policing Epoch Shares (in R2; `+1` Policing Point credit in R1 if not yet on R2).

### 5.5 Release 1 → Release 2 Bridge Behavior
While Release 1 runs prior to Release 2 deployment:
- Existing `PointsForPiExchange` remains functional so live Mainnet is undisturbed.
- **Bridge Read & Bounty Compatibility `[Builder-Check Call]`:** Do NOT dual-write synthetic legacy `TreeVerification` rows. Instead, during R1 update `lib/payments/adapters/prisma-payouts.ts` (`reserve`) so `eligibleAuthTrees` counts authenticated Trees (`status in ["ESTABLISHED", "MATURED"], isAuthentic: true`) plus both legacy `TreeVerification` rows and R1 `MilestoneVerification` rows (where `milestone.status === "VERIFIED_AUTHENTIC"`), and have R1 milestone settlement increment legacy `ParticipantReward` (`treesPlanted` / `treesVerified`) for `QUICK_PLANTING` bounties directly.
- Milestone completions split the legacy Ecosystem Point reward across the 3 stages (`PLANTING: +10`, `SURVIVAL_90D: +10`, `SURVIVAL_365D: +10`, local verifier `+6`, jury verifier `+4`) while persisting `TreeMilestone`, `MilestoneVerification`, `JuryAssignment`, and `User.trustScore`/`trustTier`.
- Release 2 switches reward settlement cleanly to **Dual-Track Escrow + 28-Day Epochs** without modifying Release 1's verification tables.

---

## 6. Release 2 — Non-Dilutive Epoch Economy & Full Pot Payouts

### 6.1 Three-Ledger Separation (Eliminates Inflation & Arbitrage)

| Ledger | Backed By | How Earned | How Spent / Settled | Exchangeable for Pi? |
| --- | --- | --- | --- | --- |
| **Operational Ecosystem Points** (`User.points`) | Utility credits | `10` starter pts; stake refunds + small operational refill (`+5` authentic `PLANTING`, `+1` accurate verify, activity soft-cap `500`); `1 Pi` Subscription (`+100` pts); free `5`-pt rescue refill once/30d if `< 5` pts, `0` pending trees, and `trustTier !== RESTRICTED` | Anti-spam stakes (`5` plant, `3` local verify, `2` jury); AI Tree Recommendations (`2` pts); Local Bounty creation (`5` pts) | **No** (permanently ends infinite point dilution & dormant-starter denominator trap) |
| **Trust Score & Tier** (`User.trustScore`, `trustTier`) | Verified history | Honest planting, survival check-ins, accurate verifications, Honeypot passes, valid reports | Slashed on fraud, failed Honeypots, spam reports | **No** (governs caps, stake discounts, Jury & Dispute Panel access) |
| **Pi Claims** (`EpochShare` / `EpochPayoutClaim` + `ParticipantReward` escrow) | Real Pi in Revenue Pots & Local Bounty Escrow | Verified open-world milestones, verifications, upheld policing, activated referrals (Track 2) OR pre-funded Local Bounties (Track 1) | Claimed via existing idempotent Pi App-to-User payout engine (`lib/payments/workers/payout.ts`) | **Yes — 100% backed by real Pi** |

### 6.2 Track 1 — Direct Escrow Local Bounties (0% Dilution, No Double-Dipping)
- Inbound `LOCAL_BOUNTY` deposit: `10%` fee (`localBountyLogicConfig.tax`) splits across open Revenue Pots; `90%` (`netEscrowPi = floorToStroops(totalBounty * 0.90)`) is locked exclusively for participants of that bounty.
- **Existing `bountyClaimed` Accounting (No Retroactive Clawback):** In existing `completeU2A` (`lib/payments/adapters/prisma-payments.ts`), `LocalBounty.bountyClaimed` is already initialized to `tax = floorToStroops(totalBounty * 0.10)` upon deposit, so remaining distributable Pi (`totalBounty - bountyClaimed`) is already `netEscrowPi (90%)`. Never double-subtract the 10% tax. Existing/legacy `QUICK_PLANTING` bounties continue using `totalBounty - bountyClaimed` untouched; new `SURVIVAL_ESCROW` tranches sum to `netEscrowPi = totalBounty - tax` (`30% / 35% / 35%` of `netEscrowPi`), with `bountyClaimed` tracking `tax + sum(claimed tranches) <= totalBounty`.
- **No Double-Dipping:** Milestones belonging to a `LocalBounty` earn **Track 1 Direct Escrow Pi** (plus Trust Score + operational stake refund), and earn **`0` Track 2 Epoch Shares**.
- **Two Bounty Settlement Modes (`LocalBountyMode`):**
  1. `QUICK_PLANTING` *(default for legacy bounties & optional for short sprints `< 10 Pi`)*: `100%` of `netEscrowPi` distributed after `endDate` by verified `PLANTING` shares (`6` per planted tree, `2` per verification — backward compatible).
  2. `SURVIVAL_ESCROW` *(default for new bounties `>= 10 Pi`)*: Splits `netEscrowPi` into 3 escrow tranches (`BountyTranche`):
     - `PLANTING` (`30%`): claimable after `endDate`
     - `SURVIVAL_90D` (`35%`): claimable after `endDate + 120d`
     - `SURVIVAL_365D` (`35%`): claimable after `endDate + 410d`
     - **Rollover Rule:** Within each survival tranche, Pi distributes proportionally across all Trees in that bounty that verified that survival milestone. If **zero** Trees in the bounty pass a survival tranche, that tranche's unspent Pi sweeps cleanly into the open `Planter / Verifier Rewards Pot` (never locked forever).

### 6.3 Track 2 — Capped 28-Day Reward Epochs (`RewardEpoch`)

#### Active Pools & Existing Revenue Pot Mapping
Preserve the 4 existing public `Pot` records (`lib/pots/constants.ts`) and `70 / 5 / 5 / 20` inbound revenue fractions:
- `WORK` pool ← `Planter / Verifier Rewards Pot` (`70%` of Donations, Subscriptions, Local Bounty fees)
- `POLICING` pool ← `Community Policing Rewards Pot` (`5%` of inflows)
- `REFERRAL` pool ← `Referral Rewards Pot` (`5%` of inflows)
- `Platform Development Pot` (`20%` of inflows — unchanged)

#### Epoch Budget & Per-Share Ceiling Math (Pure, Deterministic, Stroop-Safe)
At the opening of each 28-day `RewardEpoch` (`startsAt`, `endsAt = startsAt + 28 days`):
1. For each pool `p ∈ {WORK, POLICING, REFERRAL}`:
   - `budgetPi[p] = pot[p].balance >= 0.40 ? floorToStroops(pot[p].balance * 0.25) : 0` (ensures minimum `0.10 Pi` active pool budget; smaller balances accumulate until next epoch).
2. At epoch close (`close-reward-epoch`, checked daily when `now >= epoch.endsAt`):
   - Load all `ACTIVE` (non-revoked) `EpochShare` rows for `(epochId, pool)`.
   - Compute `totalShares = SUM(shares)`. If `totalShares === 0` or `budgetPi[p] === 0`, pool closes with `0` payouts and `100%` of budget remains in `Pot`.
   - **Per-Share Rate with Anti-Windfall Ceiling:**
     ```text
     rawRate = budgetPi[p] / totalShares
     effectiveRate = min(rawRate, MAX_PI_PER_SHARE[p])
     ```
     Configured ceilings in `config/rules.ts` (tunable via config, published openly):
     - `WORK`: `0.005 Pi / share` (= max `0.50 Pi` per full 100-share 1-year proven tree)
     - `POLICING`: `0.02 Pi / share` (= max `0.20 Pi` per 10-share upheld report)
     - `REFERRAL`: `0.01 Pi / share` (= max `0.10 Pi` per 10-share activated referral)
   - **Per-User Concentration Cap (`WORK` pool only):** When `>= 10` distinct Users earned shares in `WORK`, cap any single User's share of `budgetPi[WORK]` at `10%`, redistributing excess shares proportionally to remaining Users (still bounded by `MAX_PI_PER_SHARE[WORK]`).
   - **Per-User Payout & Dust Rollover:**
     - `userPi = floorToStroops(effectiveUserShares * effectiveRate)`
     - If `userPi >= 0.01 Pi` (`MIN_EPOCH_CLAIM_PI = 0.01`): create `EpochPayoutClaim (status: CLAIMABLE, amount: userPi, expiresAt: now + 90 days)` and decrement `pot[p].balance` by total allocated claims inside ONE `Serializable` transaction.
     - If `0 < userPi < 0.01 Pi`: do NOT create a dust blockchain payout; insert a `ROLLOVER` `EpochShare` in `epochNumber + 1` carrying the user's exact share count forward so small contributors never lose earned work!
   - **Unspent Remainder:** Any difference between `budgetPi[p]` and `SUM(allocatedClaims)` stays untouched in `pot[p].balance`.
   - **Claim Expiry (`90 days`):** Daily cron `expire-unclaimed-epoch-payouts` transitions overdue `CLAIMABLE` rows to `EXPIRED` and credits their `amount` back to the originating `Pot` atomically.

#### Published Epoch Share Weights (`config/rules.ts`)
- **`WORK` Pool (Open-World Only — excludes Local Bounty trees):**
  - `PLANTING` verified `AUTHENTIC`: **`30` shares**
  - `SURVIVAL_90D` verified `AUTHENTIC`: **`35` shares**
  - `SURVIVAL_365D` verified `AUTHENTIC`: **`35` shares**
  - Local Physical Verification (aligned with final quorum): **`8` shares**
  - Steward Jury Verification (aligned with final quorum, or Honeypot pass): **`3` shares**
- **`POLICING` Pool:**
  - Upheld Outsider `TreeReport`: **`10` shares** (+ `+2` Policing Points)
  - Dispute Panel vote aligned with final resolution: **`3` shares**
- **`REFERRAL` Pool (Zero-Sybil Activation Rule):**
  - Signup with referral link: **`0` shares** (records `User.referrer` and `noOfReferrals` only).
  - Referred User completes **first** `AUTHENTIC` `PLANTING` milestone (one-time per unique Pi UID, guarded by `User.referralActivatedAt`): referrer earns **`10` shares**.
  - Referred User completes **first** `AUTHENTIC` `SURVIVAL_90D` milestone (guarded by `User.referralSurvivalBonusAt`): referrer earns **`5` shares**.

#### Payout Execution (Reuses Existing A2U Pipeline)
- Add `EPOCH_PAYOUT` to `PiTransactionType` enum and extend `isA2UPaymentType` (`lib/payments/rules/u2a.ts`).
- When a User clicks **Claim Epoch Payout** inside Pi Browser (`POST /api/payments/epoch/[claimId]/claim` or Server Action):
  - `Serializable` TX checks `claim.userId === caller.id`, `claim.status === "CLAIMABLE"`, `claim.expiresAt > now`, flips `CLAIMABLE → CLAIMED`, and emits deterministic `payments/app-to-user` (`type: "EPOCH_PAYOUT"`, `purpose: claim.id`, `amount: claim.amount`, `uid: caller.uid`).
  - Existing `app-to-user-payment` worker (`concurrency: { limit: 1 }`) handles incomplete-payment draining, Pi submission, Horizon/Pi completion, and `(type, purposeId)` deduplication automatically.

### 6.4 Non-Dilutive Subscriptions (`SUBSCRIBE`)
- Keeping `subscriptionConfig.fee = 1 Pi`, `SUBSCRIBE` still routes `70/5/5/20` into the 4 Revenue Pots.
- On completion (`completeU2A`), subscriber receives:
  - `+100` operational Ecosystem Points (non-exchangeable).
  - `User.supporterUntil = max(now, supporterUntil) + 30 days` (Supporter badge on profile & public tree proof pages + `3` free AI Tree Recommendations per 30-day period via `User.freeAiRecsRemaining`).
  - **Zero Epoch Shares.**

### 6.5 Existing Pi Mainnet Migration Plan (Zero Rug-Pull)
1. **14-Day Legacy Exchange Notice:** Announce Release 2 cutover date in-app and on Telegram so any User with `>= 110` legacy points can complete a final legacy Points Exchange if eligible.
2. **Idempotent Backfill Script (`scripts/migrate-v2-core.ts`, run once on `develop` testnet, verified, then approved for `main`):**
   - **Legacy Trees *(Founder Decision — Option 1)*:** For every existing `Tree` where `status === "MATURED" && isAuthentic === true && archivedAt === null`, insert a `TreeMilestone (stage: PLANTING, status: VERIFIED_AUTHENTIC, legacyGrandfathered: true, verifiedAt: tree.dateVerified ?? tree.updatedAt)`. These Trees stay permanently `"Legacy Verified"` and are explicitly excluded (`legacyGrandfathered: false` filter) from `open-survival-windows` and future survival tranches (preventing double-pay and mass-expired windows).
   - **Legacy Reputation:** Seed `User.trustScore` = `clamp(40 + verifiedPlanted * 4 + accurateVerifications * 2 - fakePlanted * 15, 20, 85)` and compute initial `trustTier`, `accurateVerifications`, and `totalVerifications` so proven Mainnet Pioneers immediately unlock `PLANTER` or `STEWARD`.
   - **Legacy Points & Genesis Epoch Credit:** Keep `User.points` as operational staking/utility points. For every User with `points > STARTER_POINTS (10)` AND `>= 1` verified authentic Tree or Verification, mint a one-time `GENESIS_MIGRATION` `EpochShare` in `RewardEpoch #1` (`WORK` pool) equal to `min(100, Math.floor((points - 10) / 3))` shares (backed by Epoch #1's `25%` pot budget).
   - **Legacy Referrals:** Backfill `referralActivatedAt` for existing referred Users who already have `>= 1` verified Tree so they aren't double-credited later (and optionally credit Epoch #1 `REFERRAL` shares for existing verified invitees).
   - **Legacy History:** Keep `PointsForPiExchange` table and `/app/exchange/ecosystem` read-only for full historical auditability; redirect new claims to `/app/rewards` (Epoch Payouts + Local Bounty Claims).

---

## 7. Prisma Schema Additions (Summary for Implementation Planning)

**Multi-File Prisma Schema Layout *(Founder Requirement)*:** Refactor single-file `prisma/schema.prisma` into a Prisma 7 multi-file directory `prisma/schema/` wired via `schema: "prisma/schema"` in `prisma.config.ts` (keeping `migrations.path: "prisma/migrations"` and updating `generator client` `output` to `"../../generated/prisma"`):
- `prisma/schema/schema.prisma` — `generator client` + `datasource db`
- `prisma/schema/user.prisma` — `User`, `TrustTier`, `AdminLogAction`, `TreeRecommendation`
- `prisma/schema/tree.prisma` — `Tree`, `TreeMilestone`, `TreeVerification`, `MilestoneVerification`, `JuryAssignment`, `Media`
- `prisma/schema/policing.prisma` — `TreeReport`, `DisputePanelVote`
- `prisma/schema/bounty.prisma` — `LocalBounty`, `ParticipantReward`, `BountyTrancheReward`
- `prisma/schema/payments.prisma` — `Pot`, `Payment`, `PointsForPiExchange`
- `prisma/schema/epochs.prisma` *(Release 2)* — `RewardEpoch`, `EpochShare`, `EpochPayoutClaim`

All schema changes are non-destructive (zero dropped columns or lost data; one constraint widening on `TreeReport.treeId` replacing its single-column `@unique` with a Postgres partial unique index for active reports):
- **`User` additions:** `trustScore Int @default(40)`, `trustTier TrustTier @default(SEEDLING)`, `accurateVerifications Int @default(0)`, `totalVerifications Int @default(0)`, `stewardSuspendedUntil DateTime?`, `supporterUntil DateTime?`, `freeAiRecsRemaining Int @default(0)`, `lastOperationalRefillAt DateTime?`, `referralActivatedAt DateTime?`, `referralSurvivalBonusAt DateTime?`.
- **`Tree` additions:** `speciesName String?`, `milestones TreeMilestone[]`; add `ESTABLISHED` and `FLAGGED` to `TreeStatus`.
- **`Media` additions:** `phash String?` (`@@index([phash])`), `exifStatus ExifStatus @default(UNKNOWN)`, `exifTakenAt DateTime?`, `exifLatitude Float?`, `exifLongitude Float?`, `capturedLatitude Float?`, `capturedLongitude Float?`, `capturedAt DateTime?`, `milestoneId String?`, `milestoneVerificationId String?`.
- **New Models (Release 1):**
  - `TreeMilestone` (`id`, `treeId`, `stage`, `status`, `windowOpensAt`, `windowClosesAt`, `openedLocalAt`, `escalatedJuryAt`, `verifiedAt`, `aiVerdict`, `aiConfidence`, `aiSummary`, `aiRawSignals Json?`, `aiReuploadUsed Boolean @default(false)`, `legacyGrandfathered Boolean @default(false)`, `@@unique([treeId, stage])`).
  - `MilestoneVerification` (`id`, `milestoneId`, `verifierId`, `channel` (`LOCAL_PHYSICAL` | `STEWARD_JURY`), `treeIsAuthentic Boolean`, `verifierLatitude Float?`, `verifierLongitude Float?`, `distanceMeters Float?`, `stakeDebited Int`, `additionalInfo String?`, `rewardSettled Boolean @default(false)`, `@@unique([milestoneId, verifierId])`).
  - `JuryAssignment` (`id`, `stewardId`, `milestoneId?`, `honeypotMilestoneId?`, `isHoneypot Boolean`, `status` (`ASSIGNED` | `SUBMITTED` | `EXPIRED`), `assignedAt`, `expiresAt`, `submittedAt?`, `passedHoneypot Boolean?`).
  - `DisputePanelVote` (`id`, `reportId`, `panelistId`, `vote` (`AGREED` | `DECLINED`), `notes String`, `createdAt`, `@@unique([reportId, panelistId])`).
  - Extend `TreeReport` with `milestoneId String?` and `escalatedToAdmin Boolean @default(false)`; relax `TreeReport.treeId` from `@unique` to a list relation (`Tree.reports TreeReport[]`) backed by partial unique index `WHERE status = 'PENDING'` plus `@@unique([milestoneId, reporterId])` `[Builder-Check Call]`.
- **New Models (Release 2):**
  - `RewardEpoch` (`id`, `epochNumber Int @unique`, `status` (`OPEN` | `SETTLING` | `SETTLED`), `startsAt`, `endsAt`, `workBudgetPi Float`, `policingBudgetPi Float`, `referralBudgetPi Float`, `settledAt DateTime?`).
  - `EpochShare` (`id`, `epochId`, `userId`, `pool` (`WORK` | `POLICING` | `REFERRAL`), `sourceType` (`MILESTONE_PLANTING` | `MILESTONE_90D` | `MILESTONE_365D` | `LOCAL_VERIFY` | `JURY_VERIFY` | `HONEYPOT_PASS` | `POLICING_REPORT` | `DISPUTE_PANEL` | `REFERRAL_ACTIVATE` | `REFERRAL_90D` | `ROLLOVER` | `GENESIS_MIGRATION`), `sourceId String`, `shares Float`, `status` (`ACTIVE` | `REVOKED`), `@@unique([pool, sourceType, sourceId, userId])`).
  - `EpochPayoutClaim` (`id`, `epochId`, `userId`, `pool`, `shares Float`, `amountPi Float`, `status` (`CLAIMABLE` | `CLAIMED` | `EXPIRED`), `expiresAt`, `claimedAt DateTime?`, `@@unique([epochId, userId, pool])`).
  - `LocalBounty` additions: `mode LocalBountyMode @default(QUICK_PLANTING)`. Keep legacy `ParticipantReward` (`@@unique([localBountyId, userId])`) untouched for `QUICK_PLANTING` bounties, and add a dedicated `BountyTrancheReward` table (`id`, `localBountyId`, `userId`, `stage`, `treesPlanted Int @default(0)`, `treesVerified Int @default(0)`, `isClaimed Boolean @default(false)`, `claimedAmount Float?`, `@@unique([localBountyId, userId, stage])`) exclusively for `SURVIVAL_ESCROW` bounties `[Builder-Check Call]`.
  - Add `EPOCH_PAYOUT` to `PiTransactionType`.

---

## 8. Module & Worker Boundaries (Left to Implementation Plan)

Preserve MitiMara's established deep-module seams (`lib/*/rules/`, `lib/*/core/`, `lib/*/adapters/`, `lib/*/workers/`, `lib/*/testing/`, lazy `lib/*/index.ts`):
- **`lib/media/`:** Add `inspectUploadedImage` adapter (Cloudinary `image_metadata` + `phash`), pure Hamming-distance & EXIF validation rules, `8 MB` camera-only upload preset signing.
- **`lib/ai/`:** Add `treeVisionScreener` (`lib/ai/vision-screener.ts`) using OpenRouter + `Output.object` with strict PII-free input contract and fail-open fallback.
- **`lib/trees/`:** Extend pure rules for milestones, server-side `150 m` GPS gate, anti-collusion pairwise/referral checks, Trust Score/Tier calculation, opaque Jury assignments + Honeypots, and 3-member Dispute Panel auto-resolution. Add Inngest workers: `screen-milestone`, `escalate-unverified-milestones`, `open-survival-windows`, `expire-stale-jury-assignments`.
- **`lib/epochs/` *(new domain module in R2)*:** Env-free pure rules for epoch budget calculation, per-share ceilings, 10% concentration cap, dust rollover, and claim settlement; Prisma/Inngest adapters; crons `close-reward-epoch` and `expire-unclaimed-epoch-payouts`.
- **`lib/payments/`:** Add `EPOCH_PAYOUT` A2U support, `SURVIVAL_ESCROW` tranche claiming in `decideBountyClaim`, and non-dilutive `SUBSCRIBE` fulfillment (`supporterUntil` + `freeAiRecsRemaining`).
- **UI & Public Copy Updates:**
  - `/app/plant-tree` & `/app/tree/[treeId]`: camera capture flow, milestone timeline (`Day 0 → 90D → 365D`), survival check-in button when window opens.
  - `/app/verify-tree`: blind local verification with `150 m` live GPS indicator + mandatory camera photo; new **Steward Jury** tab & **Dispute Panel** tab for `STEWARD`/`GUARDIAN` Users.
  - `/app/rewards` & `/revenue-pots`: live Epoch countdown, pool budgets, user shares, claimable Epoch Payouts, Trust Tier card, and updated rules copy (`config/rules.ts` single source of truth).
  - Update `PRODUCT.md`, `.agents/product-marketing.md`, `GLOSSARY.md`, and blog/FAQ rules copy when each release ships.

---

## 9. Verification & Risk Controls

- **Unit & Integration Tests (Vitest):** Pure rule tests for every formula (Hamming distance, `150 m` GPS boundary, pairwise/referral collusion exclusion, Honeypot suspension, Trust Tier transitions, Dispute Panel unanimous vs. split routing, Epoch budget/ceiling/10%-cap/dust-rollover math, `SURVIVAL_ESCROW` rollover) plus in-memory `Serializable` race/retry harness tests (`P2034` & crash replay via `StepPort.failAt`).
- **High-Stakes Merge Reviews (`docs/AI_SETUP_AND_WORKFLOW.md`):** Both R1 (tree lifecycle/schema/AI boundary) and R2 (Pi money settlement, Epoch payouts, Prisma migrations) require cross-family code review AND Antigravity high-stakes merge review before merging to `develop` or `main`.
- **Testnet Burn-In:** Run both releases on `develop` (Pi Testnet) with simulated full 3-stage milestone + Jury + Honeypot + Epoch Close + A2U claim cycles before proposing any Mainnet deployment.
