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

**Ecosystem Points**:
The primary participation balance a **User** spends to plant trees, verify trees, request tree recommendations, or launch a **Local Bounty**, and earns back from verified contributions or Pi subscriptions.
_Avoid_: Credits, coins, score

**Policing Points**:
A separate reputation balance a **User** spends to report an authentic tree as fake or contest a fake verdict, earned through honest verification and successful reports.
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
