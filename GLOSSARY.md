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
A `STEWARD`- or `GUARDIAN`-tier **User** eligible to blindly verify rural or escalated **Tree Milestones** (`3`-of-`5` quorum) and sit on the `3`-member first-level **Dispute Panel** for **Tree Reports** (unanimous votes auto-resolve; splits, `72`-hour timeouts, or bounties of `5 Pi` or more escalate to **Admin**).
_Avoid_: Moderator, reviewer, arbitrator

**Honeypot Audit**:
An anonymized, known-outcome calibration case injected transparently (`10%`, doubled to `20%` for Stewards flagged in a collusion ring) into the **Steward Jury** queue to detect rubber-stamping and reward careful inspection.
_Avoid_: Trap, test case, audit task

**Tree**:
A geolocated planting recorded by a **User** that progresses from planted through evidence listing, verification, reward settlement, and maturation (or archival). Public maps show an approximate privacy zone unless the planter opts in as a public exact pin.
_Avoid_: Planting, sapling, submission

**Tree Evidence**:
A photo or YouTube video attached by a **Tree**'s planter before verification begins to demonstrate the planting and its unique code.
_Avoid_: Media item, attachment, upload

**Tree Verification**:
An on-site authenticity assessment submitted by a non-planter **User** from within `50 m` of the **Tree** (`100 m` adaptive when device GPS accuracy is worse than `25 m`) using a fresh, distinct live photo, contributing toward **Verification Quorum**.
_Avoid_: Review, vote, check

**Tree Report**:
A dispute filed against a **Tree** milestone—either by a non-participating **User** challenging an authentic verdict or by the planter contesting a fake verdict—reviewed by a `3`-member **Dispute Panel** and escalated to **Admin** on split votes, a `72`-hour timeout, or bounties of `5 Pi` or more.
_Avoid_: Flag, appeal, ticket

**Ecosystem Points**:
Non-exchangeable operational credits a **User** spends to plant trees, verify locally, serve on juries, request tree recommendations, or launch a **Local Bounty**, and earns back as stake refunds plus refills from authentic milestones, a low-balance rescue refill, or Pi Supporter subscriptions; never converted to Pi.
_Avoid_: Credits, coins, score

**Policing Points**:
A separate reputation balance a **User** spends to file a **Tree Report**, refunded on a successful planter contest and earned through upheld reports (`+2`) or **Admin** adjustments.
_Avoid_: Moderation points, report tokens

**Local Bounty**:
A geographically bounded, time-limited Pi reward pool—bounded by a circular radius or a hexagonal/polygon territory—funded by a creator with Trust Score `40` or higher (not bypassable with Supporter points), settling through `SURVIVAL_ESCROW` staged tranches (`30% / 35% / 35%` of net escrow after a `10%` deposit tax) or `QUICK_PLANTING` for bounties under `10 Pi` (at most `1` active or recent Quick Planting bounty per `30` days). By default, empty survival tranches roll into a tax-exempt replant child bounty in the same area for up to `2` cycles; creators may opt into sweeping empty tranches to the global pot instead.
_Avoid_: Hunt, contest pool, campaign

**Pi Payment**:
A Pi Network blockchain transfer tracked in MitiMara, either inbound from a **User** to the platform (for donations, subscriptions, or **Local Bounty** deposits) or outbound from the platform to a **User** (for Reward Epoch claims, **Bounty Claim** payouts, or Survival Escrow tranches).
_Avoid_: tx, pitransaction, transfer

**Payment Settlement**:
The verified, idempotent transition of a **Pi Payment** from initialization to completion or cancellation together with its domain fulfillment (crediting operational **Ecosystem Points**, activating a **Local Bounty**, or disbursing an outbound payout).
_Avoid_: payment sync, payment handler

**Bounty Claim**:
A **User**'s claim against a **Local Bounty**'s remaining Pi pool, calculated from their share of verified planting and verification work.
_Avoid_: hunt payout, reward withdrawal

**Points Exchange**:
Retired. The legacy conversion of **Ecosystem Points** into Pi payouts ended at sunset (`410`); `/app/exchange/ecosystem` remains a read-only historical archive.
_Avoid_: cashout, points redemption

**Revenue Pot**:
A named Pi accounting bucket that receives a configured share (`70 / 5 / 5 / 20`) of inbound Pi inflows and funds **Reward Epoch** budgets and sweep inflows.
_Avoid_: fund, treasury bucket

**Reward Epoch**:
A fixed `28`-day accounting cycle that budgets up to `25%` of each active **Revenue Pot** (minimum `0.40 Pi` active balance) across **Work**, **Policing**, and **Referral** pools. Each Epoch freezes the economy caps, thresholds, and share weights in effect when it opens; later rule changes are announced in a `7`-day changelog and apply from the next Epoch.
_Avoid_: settlement round, cycle, period

**Epoch Share**:
A non-transferable credit earned within a single **Reward Epoch** for verified open-world contributions, upheld policing, or activated referrals; settled into a claimable Pi payout at epoch close. Claims below the `0.01 Pi` minimum roll forward as `ROLLOVER` shares into the next Epoch instead of minting a payout.
_Avoid_: points, share token, epoch reward

**Grove**:
A persistent, sponsor-owned grouping of one or more **Local Bounty** campaigns and their **Tree**s under a single shareable public page, embed widget, and privacy-safe audit pack, preserving its history across bounty completion and replant rollovers.
_Avoid_: Campaign group, project, collection

**Tree Adoption**:
A Pi payment from a **User** (other than the **Tree**'s planter) that co-sponsors an existing **Tree**, routing `10%` to open **Revenue Pot**s and `90%` to a planter survival bonus unlocked through the **Tree**'s remaining **Tree Milestone**s.
_Avoid_: Tree sponsorship, tree gift, tree purchase

**Hex Adoption**:
A Pi payment from a **User** that sponsors guardianship of a Res-8 neighborhood hex, routing `100%` to open **Revenue Pot**s and displaying an active guardian badge for the adopted hex.
_Avoid_: Hex purchase, zone ownership, tile claim

**Rewarded Ad Credit**:
A non-dilutive operational credit (`2` **Ecosystem Points** or `1` free **Tree Recommendation**) granted after a server-verified Pi.Ads rewarded ad, capped at `3` per UTC day and never earning **Epoch Share**s or **Policing Points**.
_Avoid_: Ad payout, ad reward Pi, watch reward

**Mara Assistant**:
MitiMara's grounded support assistant that answers authenticated **User** questions using retrieved site documentation, declining to invent answers unsupported by retrieved context.
_Avoid_: chatbot, Bamboo, RAG route

**Tree Recommendation**:
An asynchronous, location-based tree species and planting guide requested by a **User** for **Ecosystem Points**, enriched with regional climate classification and a reference species image.
_Avoid_: rec agent, AI suggestion, recommended tree job
