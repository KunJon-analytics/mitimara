# MitiMara Production Database Stats & Health Audit

**Sampled:** 2027-01-02 10:44 UTC (strictly read-only Neon MCP queries; zero writes, zero PII)  
**Production project:** `MitiMara Mainnet` (`fragrant-glade-79277784`)  
**Branch:** `main` (`br-dry-sun-a96mu9m8`, default/primary, ready, logical size `37,330,944 B` ≈ `35.6 MiB`)  
**Database:** `mitimara-mainnet`

*Cross-check (non-mainnet, excluded from tables below):* project `MitiMara` (`dry-frog-97407763`, DB `neondb`) holds 373 users / 267 trees / 155 payments, latest signup 2026-11-10.

Schema notes from `prisma/schema/*.prisma`: `Payment.type` is used (no `purpose` column), `VERIFIED_FAKE` is a *Milestone* status rather than a *Tree* status, and `TreeRecommendation` timestamps use `recommendedAt`.

---

## 1. DB Health & Performance

| Metric | Value |
| --- | --- |
| Largest tables (`pg_total_relation_size`) | `User` 2.17 MB (5,201 live / 272 dead), `Tree` 1.29 MB (1,132 live / 73 dead), `LocalBounty` 213 KB (53 live / 51 dead), `Payment` 180 KB (362 exact / 25 dead), `Media` 131 KB (104 live) |
| Connections (`pg_stat_activity`) | 12 total: 5 idle client, 1 active client, 6 system workers |
| DB activity | 177,064 commits, 10 rollbacks, 0 deadlocks, ~96.8% buffer hit (`blks_hit` 50.2M vs `blks_read` 1.63M) |
| Autovacuum | Only `Tree` (2027-01-01) and `H3CellStats` analyzed recently; `User` last autoanalyze 2026-12-22 (never autovacuumed); `Payment` and `LocalBounty` never vacuumed/analyzed |
| Slow queries | **Unavailable** — `pg_stat_statements` extension is not installed on `mitimara-mainnet` (installing requires separate write approval) |

**Sequential-scan hotspots** (`pg_stat_user_tables`):
- `User`: 13,308 seq vs 24,680 idx
- `Tree`: 11,663 seq vs 4,043 idx
- `TreeVerification`: 11,195 seq (8 rows)
- `Pot`: 8,590 seq (4 rows)
- `TreeRecommendation`: 3,361 seq vs 1 idx (10 rows)
- `LocalBounty`: 2,451 seq vs 0 idx (53 rows)
- `Media`: 1,420 seq vs 0 idx (104 rows)

Zero-scan indexes observed (since last stats reset — unknown timestamp, so treat as unused so far rather than confirmed dead): `User_username_idx` (176 KB), `Tree_code_key`, `Tree_h3Res7_archivedAt_status_idx`, `Media_url_key`.

---

## 2. Traction & Activation Funnel

| Users (5,201 total) | Count | Trees (1,132 total) | Count |
| --- | ---: | --- | ---: |
| Signups last 7d / 30d / 90d | 7 / 47 / 138 | Planted last 7d / 30d / 90d | 0 / 7 / 21 |
| Trust tiers: `SEEDLING` / `PLANTER` (others 0) | 5,199 / 2 | Status: `PLANTED` / `LISTED` / `MATURED` | 1,040 / 88 / 4 |
| Users with ≥1 tree planted | 751 (14.4%) | Authentic / reward-claimed | 4 / 0 |
| Users with ≥1 milestone verification | **0** | Archived | **1,106 (97.7%)** |
| Users with ≥1 legacy verification | 3 users (8 rows) | Linked to bounties / groves | 0 / 0 |
| Points: `=10` default / `>10` / `<10` | 4,423 / 11 / 767 | Distinct planters | 751 |

- **Monthly signups (last 6 months + Jan 1–2):** Jul 48 · Aug 59 · Sep 32 · Oct 36 · Nov 59 · Dec 44 · Jan (1–2) 4
- **Monthly trees planted (Jul–Dec):** Jul 18 · Aug 5 · Sep 16 · Oct 5 · Nov 9 · Dec 8
- **Milestones (26 total, all `PLANTING`):** 21 `AWAITING_EVIDENCE`, 4 `VERIFIED_AUTHENTIC`, 1 `OPEN_JURY`; 0 locally verified, 0 `VERIFIED_FAKE`, 0 surviving 90d/365d; AI verdict `null` on all 26 (`aiAttempts` sum 0). The 26 non-archived trees match the 26 trees in the new milestone system.
- **Active countries (6 distinct, live non-archived trees only):** CN 9, IN 7, NG 4, MA 3, KR 2, HK 1. All 1,106 archived trees have `countryCode = null`.

---

## 3. Verifications, Policing, Payments & Reward Epochs

| Area | Snapshot |
| --- | --- |
| Milestone verifications (local / jury) | **0 / 0** (legacy `TreeVerification`: 8 rows, all authentic, 0 reward-claimed) |
| Jury assignments / honeypots | 0 total, 0 pass, 0 fail |
| Tree reports / disputes / collusion flags | 0 reports / 0 votes / 0 assignments / 0 flags |
| Payments (362 total) | `COMPLETED` 17 (4.7%, **16.1 Pi**, all 17 pot-credited, **0 completed in last 30d**) · `INITIALIZED` 342 (94.5%, 737.1 Pi nominal; 341 older than 30d) · `CANCELLED` 3 |
| Completed payments by type | `DONATE` 5 (`4.1 Pi`) · `SUBSCRIBE` 12 (`12 Pi`) · `LOCAL_BOUNTY` 0 completed (1 `INITIALIZED` at `100 Pi`) |
| Open Revenue Pots (sum `16.1 Pi`) | Planter / Verifier Rewards `11.27 Pi` (0.70) · Platform Development `3.22 Pi` (0.20) · Referral `0.805 Pi` (0.05) · Community Policing `0.805 Pi` (0.05) — **`walletAddress` is `null` on all 4** |
| Points exchanges | 0 |
| Reward Epochs | 1 `OPEN` (#1, `2026-12-29 → 2027-01-26`), budgets: `2.8175 Pi` work + `0.20125 Pi` policing + `0.20125 Pi` referral = **`3.22 Pi`** |
| Epoch shares / claims | 3 `ACTIVE` `WORK` shares (80 total, all `GENESIS_MIGRATION`) · **0 payout claims** (no `CLAIMABLE`/`EXPIRED` Pi stranded yet) |

---

## 4. Release 3 & Growth Loops

| Surface | Result |
| --- | --- |
| Adopt-a-Tree | 0 adoptions, 0 Pi, 0 adopters, 0 adoption rewards |
| Adopt-a-Hex | 0 adoptions, 0 Pi, 0 hexes/guardians |
| Persistent Sponsor Groves | 0 groves, 0 linked bounties/trees |
| Local Bounties | 53 total, all `QUICK_PLANTING`, **all ended** (latest end `2026-07-24`), nominal `totalBounty` sum `5,201 Pi`, claimed `0 Pi`, `paymentId` set on 0, 0 participant/tranche rewards, 0 sweeps |
| Referrals | 10 users with a referrer, **0 activated**, 0 survival bonuses, `noOfReferrals` sum `0` |
| AI Tree Recommendations | 10 total: 5 `COMPLETED` / 5 `FAILED`, `debitKind = null` and 0 points debited on all, latest `2026-10-10` (0 in last 30d) |
| Ads / Notifications | `AdRewardLedger` 0 · `Notification` 0 |

---

## 5. Top 5 Actionable Findings

1. **Payment completion / abandonment crisis (P0):** 342 of 362 payments (94.5%) sit in `INITIALIZED` (341 older than 30 days) and **0 payments completed in the last 30 days** despite steady signups (~40–60/mo). Investigate the approve/complete/cancel callback flow and add expiry/reconciliation for stale `INITIALIZED` rows before pushing traffic. Note also that `Payment` has no user column, preventing per-user payment funnel queries.
2. **Payout wallet gap ahead of Epoch #1 close (P0):** All 4 open Revenue Pots (`16.1 Pi`) have `walletAddress = null`, matching Pi Developer Portal `outgoing_wallet_id: null`. Zero claims are stranded *today*, so there is runway until **Epoch #1 closes on 2027-01-26** (`3.22 Pi` budget) — resolve outgoing-wallet approval and pot wallet configuration before settlement.
3. **Activation cliff, not acquisition cliff (P0):** 5,201 Pioneers already signed up, yet 4,423 (85.0%) still hold the untouched default 10 points, only 751 (14.4%) ever planted, and only **26 live milestone trees exist across 6 countries** (1,106 archived, 97.7%; 4 `VERIFIED_AUTHENTIC`; 0 milestone verifications, 0 jury, 0 reports).
4. **Release 3 is shipped-but-zero on Mainnet (P1):** Adopt-a-Tree, Adopt-a-Hex, Sponsor Groves, and activated referrals are all at `0`, and all 53 Local Bounties ended unfunded (`paymentId = null`, 0 Pi claimed). Release 3 needs deliberate seeding/launch activation (e.g., a flagship hackathon Grove and funded starter adoptions/bounties).
5. **Tiny DB; inefficiency is poller seq-scans (P2):** At `35.6 MiB` and ~96.8% buffer hit, scale is not a bottleneck, but tiny/empty tables (`TreeVerification`, `Pot`, `TreeRecommendation`, `LocalBounty`) show thousands of sequential scans, and `LocalBounty` has 51 dead tuples vs 53 live while `User` has never been autovacuumed. Enabling `pg_stat_statements` requires separate approval (write/DDL change) to pinpoint the exact polling queries.
