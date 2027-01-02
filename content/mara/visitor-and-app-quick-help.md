---
title: "MitiMara Quick Help Guide"
summary: "Plain-English starter help for visitors and app users: plant a tree, check a neighbor's tree, fund a local drive, fix not-enough-points, and solve camera, GPS, and browser problems."
audience: "app"
---

# MitiMara Quick Help Guide

## What is MitiMara?

MitiMara is a Pi Mainnet app where people plant trees, neighbors check nearby trees with a fresh photo, and Pi donors fund real growth, all visible on a public map. Plant, Verify Nearby, Fund Real Growth: the app is live on Pi Mainnet across communities worldwide, and every planted tree, photo, and payout can be inspected by anyone.

## How do I plant my first tree?

1. Open MitiMara inside the Pi Browser and go to /app/plant-tree.
2. You start with 10 free starter points. Planting stakes 5 base points, adjusted by your trust level (most new users pay 5).
3. Plant your tree, then take a clear live photo through the in-app camera showing the whole tree and its unique code. Keep the photo under 8 MB.
4. Neighbors nearby (or trusted reviewers if nobody lives nearby) check the photo. When your planting is confirmed, your stake is refunded and you earn Pi reward shares through the reward epochs.

Full planting rules in plain English: /blog. Exact technical rules: /docs/verification-and-survival.

## How do I check a neighbor's tree if I don't own land?

You do not need land to help. Checking a nearby tree by walking to it is one of the main ways to earn.

1. Open /app/verify-tree inside Pi Browser.
2. Find trees within 2 km of where you are standing.
3. Walk to the tree until you are within 50 m (up to 100 m when GPS accuracy is worse than 25 m) of it, then turn on location so the app can confirm where you are.
4. Take a fresh live photo of the tree and its code and submit your honest check. Verifying stakes 3 base points, adjusted by your trust level and refunded when the tree is confirmed.

See the live map at /trees to understand what planters submit.

## What if nobody lives near a rural tree?

Not every tree has a neighbor close by, and rural trees are not stuck. After 7 days with no nearby checker able to confirm it, the planting goes to trusted community reviewers called the Steward Jury. They review the photos blind (without knowing who planted it), and a group of them must agree before the tree is confirmed. You do not need to do anything; the tree moves there automatically, and you can follow its status on its tree page and at /trees.

## How do I fund trees or sponsor a local planting drive?

- Donate Pi to the open reward pools at /donate. Donations fund verified planting across the network. Live pool balances are at /revenue-pots.
- To sponsor planting in your own neighborhood for a set time, create a local drive at /app/local-bounty. Browsing drives is at /app/local-bounty. Creating one costs 5 points plus your Pi funding amount.
- The one-time 1 Pi Supporter payment on /app/rewards adds 100 operational points, 30 days of Supporter status, and 3 free AI tree recommendations. It does not renew automatically, grants 0 Epoch Shares, and does not buy reward shares.
- Exact money rules: /docs/local-bounties-and-escrow and /docs/points-and-rewards.

Note: Pi payments (donations, subscriptions, bounty funding, and reward claims) complete inside the Pi Browser.

## Why does it say "not enough points"?

Points are the app's operating credits, separate from Pi rewards. Every new planter starts with 10 free starter points. Planting stakes 5 base points and checking a neighbor's tree stakes 3 base points, both adjusted by trust level for most users at 1.0x, so a brand-new account can plant once (5 left) and check once (2 left) before it runs low. By contrast, the 5-point local drive fee and the 2-point AI tree recommendation are flat fees. When a planting is confirmed, the stake is refunded and you earn a +5 top-up; a completed check earns a +1 top-up. Top-ups pause at a 500-point balance and resume below 500.

If you are below 5 points, have no pending trees waiting for confirmation, and are not restricted for bad reviews, claim the +5 rescue refill on /app/rewards. It works once every 30 days. Wait for a pending tree to be confirmed first; its refund usually solves the problem by itself.

Old points history, now read-only: /app/exchange/ecosystem. Points no longer convert to Pi; Pi rewards now come through the reward epochs at /revenue-pots.

## Camera, GPS, and browser problems

- **"Location off" or photo rejected for place:** allow location permission for MitiMara in your browser or Pi Browser settings, then retry. Checkers must be within 50 m (up to 100 m when GPS accuracy is worse than 25 m), confirmed by the server. Phone GPS alone jumping around is the most common cause.
- **Photo will not upload:** use the live camera button (capture="environment"), not your gallery. Retake the photo in good light showing the tree and its code, and keep it under 8 MB. A photo rejected by the automatic pre-screen can be retaken free within 48 hours.
- **Gallery photo buttons:** uploads from your photo gallery are not accepted for planting or checking. Open the in-app camera shutter instead.
- **Pi payment buttons do nothing outside Pi Browser:** Pi payments only complete inside the Pi Browser. Outside Pi Browser you can still sign in with Pi Sign-In, browse /trees, /revenue-pots, /blog and /docs, and chat here. Then open the same page in Pi Browser to pay or claim rewards.
- **Page looks broken after switching browsers:** sign out, clear the site data for this domain, and sign in again inside Pi Browser.

## Where to look next

- Live trees map: /trees
- Open reward pools: /revenue-pots
- Donate Pi: /donate
- Plain-English guides: /blog
- Exact technical rules: /docs
- Plant a tree: /app/plant-tree
- Check a nearby tree: /app/verify-tree
- Points and rescue refill: /app/rewards
- Local drives: /app/local-bounty
- Old points archive: /app/exchange/ecosystem
