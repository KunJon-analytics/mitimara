import { describe, expect, it } from "vitest";

import {
  buildAdoptedTreeSurvivalNotification,
  buildAdoptionBonusAvailableNotification,
  buildBountyExpiringNotice,
  buildBountyFundedNotice,
  buildBountyRolloverNotice,
  buildDisputeResolvedNotice,
  buildHexAdoptionConfirmedNotification,
  buildEpochClaimableNotice,
  buildEpochExpiryNotice,
  buildReferralActivatedNotice,
  buildSurvivalReminderNotice,
  buildSurvivalWindowOpenNotice,
  buildUserNotifyEventId,
  buildVerificationVerdictNotice,
  evaluateReminderBucket,
} from "@/lib/notifications/triggers";
import { validateNotificationSubroute } from "@/lib/notifications/validation";

const DAY_MS = 24 * 60 * 60 * 1000;
const NOW = new Date("2027-01-01T12:00:00.000Z");
const inDays = (days: number) => new Date(NOW.getTime() + days * DAY_MS);

function expectValidPayload(payload: {
  title: string;
  body: string;
  subroute: string;
  dedupeKey: string;
}) {
  expect(payload.title.length).toBeGreaterThan(0);
  expect(payload.title.length).toBeLessThanOrEqual(160);
  expect(payload.body.length).toBeGreaterThan(0);
  expect(payload.dedupeKey.length).toBeGreaterThan(0);
  expect(() => validateNotificationSubroute(payload.subroute)).not.toThrow();
}

describe("evaluateReminderBucket", () => {
  it("returns null outside the 14-day window", () => {
    expect(evaluateReminderBucket(inDays(15), NOW)).toBeNull();
    expect(evaluateReminderBucket(inDays(30), NOW)).toBeNull();
  });

  it("classifies 14d and 3d boundaries inclusive of the threshold", () => {
    expect(evaluateReminderBucket(inDays(14), NOW)).toBe("14d");
    expect(evaluateReminderBucket(inDays(4), NOW)).toBe("14d");
    expect(evaluateReminderBucket(inDays(3), NOW)).toBe("3d");
    expect(evaluateReminderBucket(inDays(0.5), NOW)).toBe("3d");
  });

  it("returns null once expired or invalid", () => {
    expect(evaluateReminderBucket(NOW, NOW)).toBeNull();
    expect(evaluateReminderBucket(inDays(-1), NOW)).toBeNull();
    expect(evaluateReminderBucket(null, NOW)).toBeNull();
    expect(evaluateReminderBucket(new Date("not-a-date"), NOW)).toBeNull();
  });
});

describe("Phase 5 adoption notification builders", () => {
  it("builds unique adoption survival and bonus notifications", () => {
    const survival = buildAdoptedTreeSurvivalNotification({
      userId: "adopter-1",
      adoptionId: "adoption-1",
      treeId: "tree-1",
      treeName: "Oak",
      stage: "SURVIVAL_90D",
    });
    expect(survival).toMatchObject({
      type: "ADOPTED_TREE_SURVIVAL",
      dedupeKey: "adoption-survival:adoption-1:SURVIVAL_90D",
      subroute: "/trees/tree-1",
    });
    expectValidPayload(survival);

    const bonus = buildAdoptionBonusAvailableNotification({
      userId: "planter-1",
      treeId: "tree-1",
      treeName: "Oak",
      stage: "SURVIVAL_365D",
      totalBonusPi: 1.8,
    });
    expect(bonus).toMatchObject({
      type: "ADOPTION_BONUS_AVAILABLE",
      dedupeKey: "adoption-bonus:tree-1:SURVIVAL_365D",
      subroute: "/app/rewards",
    });
    expect(bonus.body).toContain("1.80 Pi");
    expectValidPayload(bonus);

    const hex = buildHexAdoptionConfirmedNotification({
      userId: "adopter-1",
      adoptionId: "hex-adoption-1",
      h3Res8: "882a100d29fffff",
      amountPi: 10,
    });
    expect(hex).toMatchObject({
      type: "HEX_ADOPTION_CONFIRMED",
      dedupeKey: "hex-adoption:hex-adoption-1",
      subroute: "/trees",
    });
    expectValidPayload(hex);
  });
});

describe("notification trigger payload builders", () => {
  it("builds survival window open notices with stable dedupe key and subroute", () => {
    const payload = buildSurvivalWindowOpenNotice({
      userId: "user-1",
      milestoneId: "milestone-1",
      treeId: "tree-1",
      stage: "SURVIVAL_90D",
      windowClosesAt: inDays(45),
    });
    expect(payload).toMatchObject({
      userId: "user-1",
      type: "SURVIVAL_WINDOW_OPEN",
      dedupeKey: "survival-open:milestone-1",
      subroute: "/app/tree/tree-1",
    });
    expect(payload.title).toContain("90-day");
    expect(payload.body).toContain("2027-02-15");
    expectValidPayload(payload);
  });

  it("builds survival reminders keyed by milestone and bucket", () => {
    const payload = buildSurvivalReminderNotice({
      userId: "user-1",
      milestoneId: "milestone-1",
      treeId: "tree-1",
      stage: "SURVIVAL_365D",
      bucket: "3d",
      windowClosesAt: inDays(3),
      now: NOW,
    });
    expect(payload).toMatchObject({
      type: "SURVIVAL_WINDOW_REMINDER",
      dedupeKey: "survival-reminder:milestone-1:3d",
      subroute: "/app/tree/tree-1",
    });
    expect(payload.title).toContain("3 days");
    expectValidPayload(payload);
  });

  it("uses the actual remaining days inside the 14d survival reminder bucket", () => {
    const payload = buildSurvivalReminderNotice({
      userId: "user-1",
      milestoneId: "milestone-1",
      treeId: "tree-1",
      stage: "SURVIVAL_90D",
      bucket: "14d",
      windowClosesAt: inDays(5),
      now: NOW,
    });
    expect(payload.dedupeKey).toBe("survival-reminder:milestone-1:14d");
    expect(payload.title).toContain("5 days left");
    expect(payload.title).not.toContain("14 days");
    expectValidPayload(payload);
  });

  it("builds verification verdict notices for authentic and fake outcomes", () => {
    const authentic = buildVerificationVerdictNotice({
      userId: "planter-1",
      milestoneId: "milestone-1",
      treeId: "tree-1",
      status: "VERIFIED_AUTHENTIC",
    });
    const fake = buildVerificationVerdictNotice({
      userId: "planter-1",
      milestoneId: "milestone-1",
      treeId: "tree-1",
      status: "VERIFIED_FAKE",
    });
    expect(authentic.dedupeKey).toBe(
      "milestone-verdict:milestone-1:VERIFIED_AUTHENTIC",
    );
    expect(fake.dedupeKey).toBe(
      "milestone-verdict:milestone-1:VERIFIED_FAKE",
    );
    expect(authentic.subroute).toBe("/app/tree/tree-1");
    expect(fake.title).toContain("fake");
    expectValidPayload(authentic);
    expectValidPayload(fake);
  });

  it("builds dispute resolution notices scoped to report and recipient", () => {
    const payload = buildDisputeResolvedNotice({
      userId: "reporter-1",
      reportId: "report-1",
      resolution: "AGREED",
      treeWasAuthentic: false,
    });
    expect(payload).toMatchObject({
      type: "DISPUTE_RESOLVED",
      dedupeKey: "dispute-resolved:report-1:reporter-1",
      subroute: "/app/reports/report-1",
    });
    expectValidPayload(payload);
  });

  it("builds epoch claimable and expiry notices with Pi amounts", () => {
    const claimable = buildEpochClaimableNotice({
      userId: "user-1",
      claimId: "claim-1",
      amountPi: 1.5,
      expiresAt: inDays(90),
      pool: "WORK",
    });
    const expiry = buildEpochExpiryNotice({
      userId: "user-1",
      claimId: "claim-1",
      amountPi: 1.5,
      expiresAt: inDays(3),
      bucket: "3d",
      pool: "WORK",
      now: NOW,
    });
    expect(claimable).toMatchObject({
      type: "EPOCH_CLAIMABLE",
      dedupeKey: "epoch-claimable:claim-1",
      subroute: "/app/rewards",
    });
    expect(claimable.body).toContain("1.50 Pi");
    expect(expiry).toMatchObject({
      type: "EPOCH_CLAIM_EXPIRY",
      dedupeKey: "epoch-expiry:claim-1:3d",
      subroute: "/app/rewards",
    });
    expect(expiry.title).toContain("3 days");
    expectValidPayload(claimable);
    expectValidPayload(expiry);

    const fiveDayExpiry = buildEpochExpiryNotice({
      userId: "user-1",
      claimId: "claim-2",
      amountPi: 2,
      expiresAt: inDays(5),
      bucket: "14d",
      now: NOW,
    });
    expect(fiveDayExpiry.dedupeKey).toBe("epoch-expiry:claim-2:14d");
    expect(fiveDayExpiry.title).toContain("5 days left");
    expect(fiveDayExpiry.title).not.toContain("14 days");
    expectValidPayload(fiveDayExpiry);
  });

  it("builds Local Bounty funded, expiring, and rollover/sweep notices", () => {
    const funded = buildBountyFundedNotice({
      userId: "creator-1",
      localBountyId: "bounty-1",
      title: "Riverside Drive",
      totalBounty: 10,
      endDate: inDays(30),
    });
    const expiring = buildBountyExpiringNotice({
      userId: "creator-1",
      localBountyId: "bounty-1",
      title: "Riverside Drive",
      endDate: inDays(3),
    });
    const rolled = buildBountyRolloverNotice({
      userId: "creator-1",
      parentBountyId: "bounty-1",
      childBountyId: "bounty-child",
      stage: "SURVIVAL_90D",
      amountPi: 3.5,
    });
    const swept = buildBountyRolloverNotice({
      userId: "creator-1",
      parentBountyId: "bounty-1",
      childBountyId: null,
      stage: "PLANTING",
      amountPi: 2,
    });
    expect(funded).toMatchObject({
      type: "BOUNTY_FUNDED",
      dedupeKey: "bounty-funded:bounty-1",
      subroute: "/app/local-bounty/bounty-1",
    });
    expect(expiring).toMatchObject({
      type: "BOUNTY_EXPIRING",
      dedupeKey: "bounty-expiring:bounty-1:3d",
      subroute: "/app/local-bounty/bounty-1",
    });
    expect(rolled).toMatchObject({
      type: "BOUNTY_ROLLED_OVER",
      dedupeKey: "bounty-sweep:bounty-1:SURVIVAL_90D",
      subroute: "/app/local-bounty/bounty-child",
    });
    expect(swept).toMatchObject({
      type: "BOUNTY_ROLLED_OVER",
      dedupeKey: "bounty-sweep:bounty-1:PLANTING",
      subroute: "/app/local-bounty/bounty-1",
    });
    for (const payload of [funded, expiring, rolled, swept]) {
      expectValidPayload(payload);
    }
  });

  it("builds referral activation notices keyed by referred user and source", () => {
    const activate = buildReferralActivatedNotice({
      userId: "referrer-1",
      referredUserId: "referred-1",
      sourceType: "REFERRAL_ACTIVATE",
      shares: 10,
    });
    const ninety = buildReferralActivatedNotice({
      userId: "referrer-1",
      referredUserId: "referred-1",
      sourceType: "REFERRAL_90D",
      shares: 5,
    });
    expect(activate).toMatchObject({
      type: "REFERRAL_ACTIVATED",
      dedupeKey: "referral-activated:referred-1:REFERRAL_ACTIVATE",
      subroute: "/app/referrals",
    });
    expect(ninety).toMatchObject({
      type: "REFERRAL_ACTIVATED",
      dedupeKey: "referral-activated:referred-1:REFERRAL_90D",
      subroute: "/app/referrals",
    });
    expectValidPayload(activate);
    expectValidPayload(ninety);
  });

  it("derives deterministic batched event ids from payload dedupe keys", () => {
    const payloads = [
      buildEpochClaimableNotice({
        userId: "user-1",
        claimId: "claim-1",
        amountPi: 0.25,
        expiresAt: inDays(90),
      }),
    ];
    const first = buildUserNotifyEventId("epoch-claimable", payloads);
    const second = buildUserNotifyEventId("epoch-claimable", payloads);
    const different = buildUserNotifyEventId("epoch-claimable", [
      { ...payloads[0]!, dedupeKey: "epoch-claimable:claim-2" },
    ]);
    expect(first).toBe(second);
    expect(first).not.toBe(different);
    expect(first).toMatch(/^notifications\/user\.notify:epoch-claimable:/);
  });

  it("percent-encodes special characters in dynamic IDs for safe subroutes", () => {
    const survival = buildSurvivalWindowOpenNotice({
      userId: "user-1",
      milestoneId: "m-1",
      treeId: "tree\\evil/path?x=1",
      stage: "SURVIVAL_90D",
      windowClosesAt: inDays(45),
    });
    const dispute = buildDisputeResolvedNotice({
      userId: "user-1",
      reportId: "rep\\evil/path?x=1",
      resolution: "AGREED",
    });
    const bounty = buildBountyFundedNotice({
      userId: "user-1",
      localBountyId: "bounty\\evil/path?x=1",
      title: "Nairobi Green Belt",
      totalBounty: 15,
    });

    for (const payload of [survival, dispute, bounty]) {
      expect(payload.subroute).not.toContain("\\");
      expect(payload.subroute).not.toContain("?");
      expect(payload.subroute).toContain("%5C");
      expect(payload.subroute).toContain("%2F");
      expect(payload.subroute).toContain("%3F");
      expectValidPayload(payload);
    }
  });
});
