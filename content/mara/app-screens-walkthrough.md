---
title: "MitiMara App Screens Walkthrough"
summary: "A plain-English, step-by-step tour of every screen inside the MitiMara app: dashboard, planting, tree pages, verifying, local drives, rewards, recommendations, referrals, and the closed points archive."
audience: "app"
---

# MitiMara App Screens Walkthrough

This guide walks through each screen inside /app in the order most people meet them. MitiMara is live on Pi Mainnet. Exact rules live in /docs, and this tour links to them so you can check any number yourself.

## Your dashboard: /app

1. Sign in and open /app. This is home base.
2. Your profile stats show where you stand: your operational points balance, your trees, and your Trust Level. New users start with 10 free starter points and a Trust Score of 40, which sits in the SEEDLING tier.
3. Your Trust Level matters every day. It sets how much stake you pay to plant or verify, how many trees you may plant per day, and whether you qualify for jury duties. Exact tier bands: /docs/verification-and-survival.
4. Quick links jump you straight to the jobs: plant a tree, check a nearby tree, open your trees, run or join a local drive, and see rewards.
5. If a quick link asks for location, turn location on first. Planting and checking happen at a real place, not from a couch.

## Plant a tree: /app/plant-tree

1. Open /app/plant-tree and let the app lock your GPS position. Stand at the tree, outdoors, and wait for the location to settle before you continue.
2. Planting stakes 5 base points, adjusted by your Trust Level. Most new users pay 5 points because the SEEDLING multiplier is 1.0x. A RESTRICTED user pays 2.0x, a STEWARD pays 0.6x, and a GUARDIAN pays 0.4x. The stake is refunded when your planting is confirmed authentic.
3. Add your tree details, then take a live photo with the in-app camera. Gallery uploads are not accepted for this flow. The camera uses capture="environment", and each photo must be 8 MB or smaller. Keep the photo under the 8 MB limit by taking it in normal light rather than ultra-high resolution.
4. Show the whole tree and its unique tree code in the photo. A tree can carry up to 2 evidence items.
5. Submit. An automatic photo check runs first, then neighbors or trusted reviewers check your photo. When the planting is confirmed, your stake is refunded and a +5 point top-up is added, subject to the 500-point balance soft-cap described at /app/rewards.

Exact planting rules: /docs/verification-and-survival. Points rules: /docs/points-and-rewards.

## One tree's page: /app/tree/[treeId]

1. Open any of your trees from /app/my-trees or from the dashboard. Every tree has three milestones on one timeline.
2. Planting is Day 0. This proves the tree went into the ground.
3. The 90-day survival window runs from Day 75 to Day 120. Come back in that window, stand at the tree, and add fresh live evidence that it is still alive.
4. The 1-year survival window runs from Day 335 to Day 410. Same idea, one year on: fresh evidence, same tree, same place.
5. If the automatic photo check rejects a photo, use the re-upload path on this page within 48 hours, or contest it as described in the troubleshooting guide. Re-uploading a fresh photo is the normal fix; it is not a punishment.
6. If someone believes a tree is fake, they can file a report from the tree page. Reports cost the reporter 1 Policing Point and go to a review panel. See /docs/policing-and-disputes.

## Check trees: /app/verify-tree

Open /app/verify-tree. It has three tabs.

### Nearby tab

1. This tab lists unverified trees within 2 km of where you are standing.
2. Walk to the tree until you are within 50 m (up to 100 m when GPS accuracy is worse than 25 m) of it. The server checks your GPS position; the app does not trust the phone alone.
3. Take a fresh live photo of the tree and its code, from a different view than the planter's photo. Verifying stakes 3 base points, adjusted by your Trust Level, refunded when the milestone is confirmed. A completed local check also adds a +1 point top-up, subject to the 500-point soft-cap.
4. Submit your honest vote without seeing other checkers' votes. Two matching checks out of three resolve a milestone as authentic.

You do not need to own land to use this tab. Checking nearby trees is one of the main ways to earn.

### Steward Jury tab

1. Some trees have nobody nearby. After 7 days with no local decision, they move here automatically. Rural trees are not stuck.
2. Only STEWARD and GUARDIAN tier users see jury work. Reviews are blind: you do not see who planted the tree.
3. A jury case needs 3 matching votes out of 5 jurors to resolve.
4. Each assignment lasts 20 minutes. If you do not finish in time, the case returns to the queue for another juror. Serving stakes 2 base points, adjusted by your Trust Level.
5. About 10% of jury cases are quiet quality checks. Careful reviewing is the whole job.

### Dispute Panel tab

1. This tab is for STEWARD and GUARDIAN tier users only.
2. When a tree is reported as fake, a 3-member panel reviews it.
3. If all three panelists agree, the case resolves right away. Split votes, a 72-hour timeout with no decision, and trees inside bounties of 5 Pi or more go to Admin review instead.

Exact verification rules: /docs/verification-and-survival. Dispute rules: /docs/policing-and-disputes.

## Your trees: /app/my-trees

1. Open /app/my-trees to see every tree you planted.
2. Each tree shows its milestone status: what is confirmed, what is waiting, and what needs your next photo.
3. Watch the two survival windows: Days 75 to 120, and Days 335 to 410. Outside those windows, survival evidence cannot be submitted yet, so plan a visit inside the window.
4. Tap a tree to open its full page at /app/tree/[treeId] and add evidence or check a rejection there.

## Local drives: /app/local-bounty and /app/local-bounty/create

1. Open /app/local-bounty to browse local planting drives near you and join one by planting inside its area and time window.
2. To start your own drive, open /app/local-bounty/create. Creating a drive costs 5 flat operational points. Flat means your Trust Level does not change this fee. You also fund the drive in Pi from Pi Browser.
3. Every deposit pays a 10% platform fee into the public revenue pots. The split is 70% to the Planter / Verifier Rewards Pot, 5% to the Community Policing Rewards Pot, 5% to the Referral Rewards Pot, and 20% to the Platform Development Pot. The other 90% goes into the drive's escrow.
4. Small drives under 10 Pi can pay out quickly when a tree is verified. That is the quick payout path.
5. Bigger drives of 10 Pi or more use staged escrow on the 90% net escrow: 30% of net escrow releases at the end of the drive period, 35% of net escrow releases 120 days after the end date for 90-day survival, and 35% of net escrow releases 410 days after the end date for 1-year survival.
6. Trees planted inside a local drive are paid from the drive escrow and do not also mint Track 2 `WORK` Epoch Shares.

Exact money rules: /docs/local-bounties-and-escrow.

## Rewards: /app/rewards

1. Open /app/rewards to see your points, your reward shares, and what you can claim.
2. Pi rewards run in 28-day reward cycles, called epochs. Each cycle can release up to 25% of each open pool.
3. A pool only becomes an active reward pool when it holds at least 0.40 Pi.
4. Claims under 0.01 Pi do not pay out yet. They roll over into the next cycle instead of disappearing.
5. A claimable payout expires after 90 days if you do not claim it, so check this screen every cycle. Pi claims finish inside Pi Browser.
6. Low on points? If your balance is below 5, you have 0 pending trees waiting for confirmation, and you are not RESTRICTED, you can claim a +5 rescue refill here. It works once every 30 days.
7. Top-ups pause at a 500-point balance and resume below 500. That is a pause, not a permanent lifetime cap. Spending points brings your balance down and top-ups start again.
8. The one-time 1 Pi Supporter payment lives here too. For 1 Pi you get +100 operational points, 30 days of Supporter status, and 3 free AI tree tips. It does not renew automatically and mints 0 Epoch Shares: it buys convenience, not reward weight.

Exact reward rules: /docs/points-and-rewards.

## AI tree tips: /app/my-recommendations

1. Open /app/my-recommendations for AI Tree Recommendations: extra guidance on where and what to plant.
2. Each recommendation costs 2 flat operational points. Flat means trust level does not change the price, and the fee is not refunded when the recommendation completes.
3. If you are a Supporter with free recommendation credits left, the recommendation is free instead. The current subscription includes 3 free AI tree tips.
4. Points spent here are operating costs. They never convert to Pi.

## Inviting friends: /app/referrals and /app/invite

1. Open /app/invite to get your personal invite link and share it with friends. The person who opens it sees who invited them.
2. Open /app/referrals to see your referrals and the leaderboard.
3. Signing up alone earns 0 shares. Nobody earns referral rewards for a signup by itself.
4. When your friend's first tree is confirmed authentic, you earn 10 referral shares.
5. When that friend's tree later passes its verified 90-day survival check, you earn 5 more shares.
6. Referral shares settle into Pi through the same 28-day reward cycles as other shares. See /app/rewards.

## Old points archive: /app/exchange/ecosystem

1. This page is a closed, read-only archive of old points history.
2. Points never convert to Pi here, and the page accepts no new conversions.
3. Pi rewards today come only through the reward cycles at /app/rewards, funded by the public pools at /revenue-pots.

Exact rules: /docs/points-and-rewards. Live pools: /revenue-pots.
