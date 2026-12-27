# MitiMara

A decentralized tree-planting and verification platform on Pi Network where participants plant trees, verify plantings, report fraudulent trees, and earn ecosystem and Pi rewards.

## Language

**Pi Identity**:
The verified Pi Network identity (unique Pi ID and username) attested by Pi Platform for a caller's credential.
_Avoid_: AuthResult user, UserDTO, client-supplied user

**User**:
A persisted MitiMara participant linked one-to-one with a **Pi Identity** who can plant trees, verify trees, create or join local bounties, and hold ecosystem or policing points.
_Avoid_: Account, pioneer, member, currentUser

**Session**:
The client-visible authentication state for a signed-in **User**, including whether that **User** holds the **Admin** role.
_Avoid_: Login state, token state

**Admin**:
A **User** authorized to resolve tree reports and adjust participant points.
_Avoid_: Moderator, staff, operator

**Verification Quorum**:
The strict majority of verifier assessments required to resolve a tree's authenticity (more than half of the maximum verifications), keeping ties unresolved until additional assessments break the tie.
_Avoid_: Cutoff half, verification threshold, simple tie

**Tree Milestone**:
One of three verification stages for a **Tree** (`PLANTING`, `SURVIVAL_90D`, `SURVIVAL_365D`), each with its own evidence, verification round, and reward tranche.
_Avoid_: Checkpoint, phase, milestone task

**Trust Score / Trust Tier**:
A non-cashable `0–100` reliability score and derived tier (`RESTRICTED`, `SEEDLING`, `PLANTER`, `STEWARD`, `GUARDIAN`) earned from accurate planting, verification, and policing; governs daily limits, stake multipliers, and jury eligibility.
_Avoid_: Reputation points, level, rank

**Steward / Steward Jury**:
A `STEWARD`- or `GUARDIAN`-tier **User** eligible to blindly verify rural or escalated **Tree Milestones** (`3`-of-`5` quorum) and arbitrate **Tree Reports** (`3`-of-`3` unanimous first-level panel).
_Avoid_: Moderator, reviewer, arbitrator

**Honeypot Audit**:
An anonymized, known-outcome calibration case injected transparently (`10%`) into the **Steward Jury** queue to detect rubber-stamping and reward careful inspection.
_Avoid_: Trap, test case, audit task

**Tree**:
A geolocated planting recorded by a **User** that progresses from planted through evidence listing, verification, reward settlement, and maturation (or archival).
_Avoid_: Planting, sapling, submission

**Tree Evidence**:
A photo or YouTube video attached by a **Tree**'s planter before verification begins to demonstrate the planting and its unique code.
_Avoid_: Media item, attachment, upload

**Tree Verification**:
An authenticity assessment submitted by a non-planter **User** against a listed or verifying **Tree** using its code, contributing toward **Verification Quorum**.
_Avoid_: Review, vote, check

**Tree Report**:
A dispute filed against a matured **Tree**—either by a non-participating **User** challenging an authentic verdict or by the planter contesting a fake verdict—awaiting **Admin** resolution.
_Avoid_: Flag, appeal, ticket

**Ecosystem Points**:
The primary participation balance a **User** spends to plant trees, verify trees, request tree recommendations, or launch a **Local Bounty**, and earns back from verified contributions or Pi subscriptions.
_Avoid_: Credits, coins, score

**Policing Points**:
A separate reputation balance a **User** spends to file a **Tree Report**, refunded on a successful planter contest and earned through successful outsider reports or **Admin** adjustments.
_Avoid_: Moderation points, report tokens

**Local Bounty**:
A geographically bounded, time-limited Pi reward pool created by a **User** whose unclaimed Pi is distributed proportionally to participants' weighted planting and verification shares after the event ends.
_Avoid_: Hunt, contest pool, campaign

**Pi Payment**:
A Pi Network blockchain transfer tracked in MitiMara, either inbound from a **User** to the platform (for donations, subscriptions, or **Local Bounty** deposits) or outbound from the platform to a **User** (for a **Bounty Claim** or **Points Exchange**).
_Avoid_: tx, pitransaction, transfer

**Payment Settlement**:
The verified, idempotent transition of a **Pi Payment** from initialization to completion or cancellation together with its domain fulfillment (crediting **Ecosystem Points**, activating a **Local Bounty**, or disbursing an outbound payout).
_Avoid_: payment sync, payment handler

**Bounty Claim**:
A **User**'s claim against an ended **Local Bounty**'s unclaimed Pi pool, calculated from their share of verified planting and verification work.
_Avoid_: hunt payout, reward withdrawal

**Points Exchange**:
A **User**'s conversion of **Ecosystem Points** above the starter reserve into an outbound Pi payout funded from the rewards **Revenue Pot**.
_Avoid_: cashout, points redemption

**Revenue Pot**:
A named Pi accounting bucket that receives a configured share of inbound Pi inflows and funds outbound **Points Exchange** payouts.
_Avoid_: fund, treasury bucket

**Reward Epoch**:
A fixed `28`-day accounting cycle that budgets up to `25%` of each active **Revenue Pot** across **Work**, **Policing**, and **Referral** pools.
_Avoid_: settlement round, cycle, period

**Epoch Share**:
A non-transferable credit earned within a single **Reward Epoch** for verified open-world contributions, upheld policing, or activated referrals; settled into a claimable Pi payout at epoch close.
_Avoid_: points, share token, epoch reward

**Mara Assistant**:
MitiMara's grounded support assistant that answers authenticated **User** questions using retrieved site documentation, declining to invent answers unsupported by retrieved context.
_Avoid_: chatbot, Bamboo, RAG route

**Tree Recommendation**:
An asynchronous, location-based tree species and planting guide requested by a **User** for **Ecosystem Points**, enriched with regional climate classification and a reference species image.
_Avoid_: rec agent, AI suggestion, recommended tree job
