---
title: "MitiMara Troubleshooting and Recovery Guide"
summary: "Exact recovery playbooks for MitiMara app problems: GPS and location checks, live camera and photo failures, AI photo rejection, rural trees with no nearby checkers, low points, Pi Browser payments, small epoch payouts, and tree reports and disputes."
audience: "app"
---

# MitiMara Troubleshooting and Recovery Guide

Each playbook below names the screen where you fix the problem and the exact technical reference behind the rule. MitiMara is live on Pi Mainnet, and every threshold here matches the live configuration.

## GPS or location denied or rejected

Where to fix it: /app/plant-tree or /app/verify-tree. Exact rules: /docs/verification-and-survival.

1. Allow location permission for MitiMara in your browser or Pi Browser settings, then reload the screen.
2. For checking a neighbor's tree, walk until you are within 50 m (up to 100 m when GPS accuracy is worse than 25 m) of the tree. The server confirms your position; a phone GPS reading alone is never trusted, and jumping GPS readings are the most common cause of rejection.
3. Go outdoors with a clear view of the sky, wait for the location lock to settle, and retry before taking the photo.
4. If your photo carries saved phone metadata (EXIF), the upload is rejected (HTTP 400) if the photo location is more than 250 m from the tree location, the photo timestamp is older than 24 hours, or the photo timestamp is more than 15 minutes in the future. Retake the photo on site with the live camera instead of reusing an older one.
5. Missing or stripped photo location data does not by itself reject a genuine photo. The live capture record and the human checkers carry the decision, so a fresh on-site photo is the right retry.

## Live camera or photo upload failures

Where to fix it: /app/plant-tree, /app/verify-tree, or your tree page at /app/tree/[treeId]. Exact rules: /docs/verification-and-survival.

1. Use the live in-app camera button, which uses capture="environment". Gallery uploads are blocked for planting and checking, so open the camera shutter inside the app instead of your photo gallery.
2. Keep each photo at 8 MB or smaller. In bright light most phones produce smaller files; if your photo is too large, retake it closer or lower the camera resolution, then retry.
3. Show the whole tree and its unique tree code, in good light, with the tree filling the frame. Blurry, distant, or code-free photos fail human checks even when they upload fine.
4. Take a genuinely new photo each time. A new photo that matches an existing photo within a pHash distance of `<= 6` is rejected as a duplicate, and a checker's photo must be distinct from the planter's photo with a pHash distance `> 10`. Move to a new angle and distance, and retake on site.
5. A tree holds up to 2 evidence items, so use the second slot for a clearer angle rather than uploading the same shot twice.

## AI photo check rejected your photo

Where to fix it: your tree page at /app/tree/[treeId]. Exact rules: /docs/verification-and-survival and /docs/policing-and-disputes.

1. The automatic check is careful with personal data and fails closed: if the service itself is unavailable, the check retries up to 3 times with backoff and then sends the milestone to the Steward Jury with an `AI_UNVERIFIED` flag instead of skipping checks. A rejection at confidence 0.85 or higher is a real decision about this photo, not an outage.
2. First choice: take 1 free re-upload within 48 hours. You get exactly one retry at no extra operational point cost. Retake the photo on site, showing the whole tree and its code, and submit it from the tree page before the 48 hours run out.
3. Second choice: contest the rejection by spending 1 Policing Point (non-refundable in the AI-rejection path). This sends the milestone straight to blind Steward Jury review (`OPEN_JURY`) for a second look. Add a short reason explaining why the photo is real.
4. If the jury agrees the photo is real, the milestone is confirmed as authentic. If the jury upholds the rejection, that milestone stays rejected and the Policing Point stays spent.
5. **Both options close at 48 hours.** Whether you use the 1 free re-upload or spend 1 Policing Point to contest, act before the 48-hour window ends. If 48 hours pass with no action, the milestone is automatically marked fake.

## Rural tree with no nearby checkers

Where to fix it: follow status at /app/tree/[treeId] or /app/my-trees. Exact rules: /docs/verification-and-survival.

1. Nothing is wrong with your tree. Trees are discoverable within 2 km, and many rural areas simply have no checker that close.
2. After 7 days with no local decision, the milestone moves automatically to the blind Steward Jury. You do not need to replant, re-upload, or ask anyone.
3. The jury needs 3 matching votes out of 5. Each jury assignment lasts 20 minutes, and unfinished assignments return to the queue for another eligible juror.
4. A milestone that the jury never resolves expires after 90 days unresolved. For a `PLANTING` milestone, the tree is archived. Because later survival windows only open after the previous milestone is confirmed authentic, an expired milestone cannot be skipped.
5. Keep watching /app/my-trees for the 90-day window on Days 75 to 120 and the 1-year window on Days 335 to 410.

## Low points and the 500-point balance soft-cap

Where to fix it: /app/rewards. Exact rules: /docs/points-and-rewards.

1. New users start with 10 free starter points. Planting stakes 5 base points and a local check stakes 3 base points, both adjusted by your Trust Level and refunded on authentic confirmation. A confirmed planting also adds a +5 top-up and a completed check adds +1, so one confirmed round usually refills you.
2. Wait for pending stake refunds first. If a tree is still waiting for confirmation, its refund normally solves the shortage by itself. Do not spend replacement points you do not have while a refund is in flight.
3. The 500-point balance soft-cap pauses top-ups at 500 and resumes them below 500. It is not a permanent lifetime cap: spend points on real activity, drop below 500, and top-ups flow again.
4. Rescue refill: if your balance is below 5 points, you have 0 pending Trees, and you are not RESTRICTED, claim the +5 rescue refill on /app/rewards. It works once every 30 days.
5. Still short? The one-time 1 Pi Supporter payment on /app/rewards adds +100 operational points, 30 days of Supporter status, and 3 free AI tree tips. It does not renew automatically and grants 0 Epoch Shares, so it never buys reward weight.
6. Remember the split: planting, local verifying, and jury serving are trust-tier-adjusted stakes, while the 2-point AI recommendation and the 5-point local drive fee are flat. Exact stakes: /docs/points-and-rewards.

## Pi Browser versus external browser

Where to fix it: open the same page inside Pi Browser. Exact rules: /docs/pi-signin-and-payments.

1. In any ordinary browser, Pi Sign-In lets you sign in, browse the trees map at /trees, read /revenue-pots, /blog, and /docs, and chat with Mara Assistant as a signed-in user.
2. All on-chain Pi payments require Pi Browser: donations, the one-time 1 Pi Supporter payment, Local Bounty deposits, Pi reward claims, and escrow tranche claims.
3. If a payment button does nothing outside Pi Browser, that is expected behavior, not a broken page. Open the identical page inside Pi Browser and finish there.
4. If a page looks broken after switching browsers, sign out, clear the site data for this domain, and sign in again inside Pi Browser.
5. There are live inbound Pi flows on Pi Mainnet: donations via /donate (donations grant no operational points), one-time 1 Pi Supporter payments, and Local Bounty deposits. Everything else is outbound payout or planned, not yet live.

## Missing or small epoch payout

Where to fix it: /app/rewards. Exact rules: /docs/points-and-rewards.

1. Inbound Pi splits 70% Planter / Verifier Rewards Pot, 5% Community Policing Rewards Pot, 5% Referral Rewards Pot, and 20% Platform Development Pot. Each 28-day reward cycle then independently budgets up to 25% of each active reward pool's balance.
2. A pool must hold at least 0.40 Pi to become an active reward pool. Below that, no shares in that pool settle this cycle, however many shares you earned.
3. The minimum claim is 0.01 Pi. A payout below 0.01 Pi mints no claim; instead your shares roll over into the next cycle. A small or missing payout is usually rollover, not loss.
4. Claimable Pi expires after 90 days and returns to its pool, so claim within the window on /app/rewards, inside Pi Browser.
5. One fairness guard can also make a payout smaller than expected: when the `WORK` pool (Planter / Verifier pool) has 10 or more earners, a single user can earn at most 10% of that pool in an epoch.

## Tree reports and disputes

Where to fix it: the report flow from a tree page, plus the Dispute Panel tab on /app/verify-tree. Exact rules: /docs/policing-and-disputes.

1. To report a fake tree, spend 1 Policing Point from the tree page. Policing Points are separate from operational points, and staking a point on every report stops spam reporting.
2. If the report is upheld, you earn +2 Policing Points back (stake plus reward), 10 POLICING Epoch Shares, and +6 Trust Score. If the report is declined, you lose the staked point and 6 Trust Score. Only report trees you genuinely believe are fake.
3. A report opens a 3-member Dispute Panel of STEWARD and GUARDIAN tier reviewers who were not involved in the tree. If all three agree, the case resolves immediately.
4. These cases go to Admin review instead: a split panel vote, a 72-hour timeout with no panel decision, or a disputed tree inside a bounty of 5 Pi or more.
5. Jury quality is protected separately: about 10% of Steward Jury cases are calibration checks with known outcomes. Two failed checks within 30 days suspend a juror from jury duty for 30 days, so review every case carefully.
6. If you are the planter and believe a verdict is wrong, contest it from your tree page rather than replanting. A successful planter contest refunds the Policing Point spent.

## Still stuck

- Planting and checking help: /app/plant-tree and /app/verify-tree, with /docs/verification-and-survival.
- Points, cycles, and payouts: /app/rewards, with /docs/points-and-rewards.
- Local drives and escrow: /app/local-bounty, with /docs/local-bounties-and-escrow.
- Reports and panels: /docs/policing-and-disputes.
- Payments and browsers: /docs/pi-signin-and-payments.
