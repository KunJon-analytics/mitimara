import type { NotificationType } from "@/generated/prisma/enums";

export const NOTIFICATION_REMINDER_DAY_MS = 24 * 60 * 60 * 1000;

export type NotificationReminderBucket = "14d" | "3d";

export type NotificationTriggerMetadata = Record<
  string,
  string | number | boolean | null
>;

export type NotificationTriggerPayload = Readonly<{
  userId: string;
  type: NotificationType;
  dedupeKey: string;
  title: string;
  body: string;
  subroute: string;
  metadata?: NotificationTriggerMetadata;
}>;

export type UserNotifyEventData = Readonly<{
  notifications: NotificationTriggerPayload[];
}>;

export type SurvivalNoticeStage = "SURVIVAL_90D" | "SURVIVAL_365D";

export type BountySweepNoticeStage =
  | "PLANTING"
  | "SURVIVAL_90D"
  | "SURVIVAL_365D"
  | "QUICK_PLANTING";

export type ReferralActivationSource =
  | "REFERRAL_ACTIVATE"
  | "REFERRAL_90D";

function toTimestamp(value: Date | string | number | null | undefined): number | null {
  if (value === null || value === undefined) {
    return null;
  }
  const timestamp =
    value instanceof Date
      ? value.getTime()
      : typeof value === "number"
        ? value
        : new Date(value).getTime();
  return Number.isFinite(timestamp) ? timestamp : null;
}

function formatTriggerDate(value: Date | string): string {
  const timestamp = toTimestamp(value);
  if (timestamp === null) {
    return "the deadline";
  }
  return new Date(timestamp).toISOString().slice(0, 10);
}

function computeReminderDaysRemaining(
  expiresAt: Date | string | number,
  now: Date | string | number,
): number {
  const expiresTimestamp = toTimestamp(expiresAt);
  const nowTimestamp = toTimestamp(now);
  if (expiresTimestamp === null || nowTimestamp === null) {
    return 1;
  }
  return Math.max(
    1,
    Math.ceil((expiresTimestamp - nowTimestamp) / NOTIFICATION_REMINDER_DAY_MS),
  );
}

function survivalStageLabel(stage: SurvivalNoticeStage): string {
  return stage === "SURVIVAL_90D" ? "90-day" : "1-year";
}

function bountyStageLabel(stage: BountySweepNoticeStage): string {
  switch (stage) {
    case "SURVIVAL_90D":
      return "90-day";
    case "SURVIVAL_365D":
      return "1-year";
    case "PLANTING":
      return "planting";
    case "QUICK_PLANTING":
      return "Quick Planting";
    default:
      return "survival";
  }
}

export function evaluateReminderBucket(
  expiresAt: Date | string | number | null | undefined,
  now: Date | string | number = new Date(),
): NotificationReminderBucket | null {
  const expiresTimestamp = toTimestamp(expiresAt);
  const nowTimestamp = toTimestamp(now);
  if (expiresTimestamp === null || nowTimestamp === null) {
    return null;
  }
  const remainingMs = expiresTimestamp - nowTimestamp;
  if (remainingMs <= 0) {
    return null;
  }
  if (remainingMs <= 3 * NOTIFICATION_REMINDER_DAY_MS) {
    return "3d";
  }
  if (remainingMs <= 14 * NOTIFICATION_REMINDER_DAY_MS) {
    return "14d";
  }
  return null;
}

function hashEventKey(value: string): string {
  let hash = 0x811c9dc5;
  for (let index = 0; index < value.length; index += 1) {
    hash ^= value.charCodeAt(index);
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0).toString(16).padStart(8, "0");
}

export function buildUserNotifyEventId(
  scope: string,
  notifications: readonly Pick<
    NotificationTriggerPayload,
    "dedupeKey" | "type" | "userId"
  >[],
): string {
  const fingerprint = notifications
    .map((item) => item.dedupeKey || `${item.userId}:${item.type}`)
    .join("|");
  return `notifications/user.notify:${scope}:${hashEventKey(fingerprint)}`;
}

export function buildSurvivalWindowOpenNotice(input: {
  userId: string;
  milestoneId: string;
  treeId: string;
  stage: SurvivalNoticeStage;
  windowClosesAt: Date | string;
}): NotificationTriggerPayload {
  const label = survivalStageLabel(input.stage);
  const closes = formatTriggerDate(input.windowClosesAt);
  return {
    userId: input.userId,
    type: "SURVIVAL_WINDOW_OPEN",
    dedupeKey: `survival-open:${input.milestoneId}`,
    title: `Your ${label} tree check is open`,
    body: `Add a fresh photo of your tree before ${closes} to record that it is still growing.`,
    subroute: `/app/tree/${encodeURIComponent(input.treeId)}`,
    metadata: {
      milestoneId: input.milestoneId,
      treeId: input.treeId,
      stage: input.stage,
      windowClosesAt: closes,
    },
  };
}

export function buildSurvivalReminderNotice(input: {
  userId: string;
  milestoneId: string;
  treeId: string;
  stage: SurvivalNoticeStage;
  bucket: NotificationReminderBucket;
  windowClosesAt: Date | string;
  now?: Date | string | number;
}): NotificationTriggerPayload {
  const label = survivalStageLabel(input.stage);
  const closes = formatTriggerDate(input.windowClosesAt);
  const daysRemaining = computeReminderDaysRemaining(
    input.windowClosesAt,
    input.now ?? new Date(),
  );
  const dayLabel = daysRemaining === 1 ? "day" : "days";
  const title = `${daysRemaining} ${dayLabel} left for your ${label} tree check`;
  return {
    userId: input.userId,
    type: "SURVIVAL_WINDOW_REMINDER",
    dedupeKey: `survival-reminder:${input.milestoneId}:${input.bucket}`,
    title,
    body: `Add a fresh photo before the window closes on ${closes} so this tree check is not missed.`,
    subroute: `/app/tree/${encodeURIComponent(input.treeId)}`,
    metadata: {
      milestoneId: input.milestoneId,
      treeId: input.treeId,
      stage: input.stage,
      bucket: input.bucket,
      windowClosesAt: closes,
    },
  };
}

export function buildVerificationVerdictNotice(input: {
  userId: string;
  milestoneId: string;
  treeId: string;
  status: "VERIFIED_AUTHENTIC" | "VERIFIED_FAKE";
}): NotificationTriggerPayload {
  const authentic = input.status === "VERIFIED_AUTHENTIC";
  return {
    userId: input.userId,
    type: "VERIFICATION_VERDICT",
    dedupeKey: `milestone-verdict:${input.milestoneId}:${input.status}`,
    title: authentic ? "Your tree check passed" : "Your tree check was marked fake",
    body: authentic
      ? "Tree Verification confirmed this tree milestone as authentic."
      : "This tree milestone was marked fake after Tree Verification. Open the tree to review the details.",
    subroute: `/app/tree/${encodeURIComponent(input.treeId)}`,
    metadata: {
      milestoneId: input.milestoneId,
      treeId: input.treeId,
      status: input.status,
    },
  };
}

export function buildDisputeResolvedNotice(input: {
  userId: string;
  reportId: string;
  resolution: "AGREED" | "DECLINED";
  treeWasAuthentic?: boolean;
}): NotificationTriggerPayload {
  const agreed = input.resolution === "AGREED";
  return {
    userId: input.userId,
    type: "DISPUTE_RESOLVED",
    dedupeKey: `dispute-resolved:${input.reportId}:${input.userId}`,
    title: "Tree report resolved",
    body: agreed
      ? "The Dispute Panel agreed with the Tree Report and the tree record was updated."
      : "The Dispute Panel declined the Tree Report and the tree record stays as verified.",
    subroute: `/app/reports/${encodeURIComponent(input.reportId)}`,
    metadata: {
      reportId: input.reportId,
      resolution: input.resolution,
      ...(input.treeWasAuthentic !== undefined
        ? { treeWasAuthentic: input.treeWasAuthentic }
        : {}),
    },
  };
}

export function buildEpochClaimableNotice(input: {
  userId: string;
  claimId: string;
  amountPi: number;
  expiresAt: Date | string;
  pool?: string;
}): NotificationTriggerPayload {
  const amount = input.amountPi.toFixed(2);
  const expires = formatTriggerDate(input.expiresAt);
  return {
    userId: input.userId,
    type: "EPOCH_CLAIMABLE",
    dedupeKey: `epoch-claimable:${input.claimId}`,
    title: "Your reward payout is ready to claim",
    body: `You have ${amount} Pi ready to claim from your Reward Epoch. Claim it by ${expires} before it expires.`,
    subroute: "/app/rewards",
    metadata: {
      claimId: input.claimId,
      amountPi: input.amountPi,
      expiresAt: expires,
      ...(input.pool ? { pool: input.pool } : {}),
    },
  };
}

export function buildEpochExpiryNotice(input: {
  userId: string;
  claimId: string;
  amountPi: number;
  expiresAt: Date | string;
  bucket: NotificationReminderBucket;
  pool?: string;
  now?: Date | string | number;
}): NotificationTriggerPayload {
  const amount = input.amountPi.toFixed(2);
  const expires = formatTriggerDate(input.expiresAt);
  const daysRemaining = computeReminderDaysRemaining(
    input.expiresAt,
    input.now ?? new Date(),
  );
  const dayLabel = daysRemaining === 1 ? "day" : "days";
  return {
    userId: input.userId,
    type: "EPOCH_CLAIM_EXPIRY",
    dedupeKey: `epoch-expiry:${input.claimId}:${input.bucket}`,
    title: `${daysRemaining} ${dayLabel} left to claim your Pi payout`,
    body: `Your ${amount} Pi payout expires on ${expires}. Claim it from Rewards to keep it.`,
    subroute: "/app/rewards",
    metadata: {
      claimId: input.claimId,
      amountPi: input.amountPi,
      expiresAt: expires,
      bucket: input.bucket,
      ...(input.pool ? { pool: input.pool } : {}),
    },
  };
}

export function buildBountyFundedNotice(input: {
  userId: string;
  localBountyId: string;
  title: string;
  totalBounty: number;
  endDate?: Date | string;
}): NotificationTriggerPayload {
  const amount = input.totalBounty.toFixed(2);
  return {
    userId: input.userId,
    type: "BOUNTY_FUNDED",
    dedupeKey: `bounty-funded:${input.localBountyId}`,
    title: "Your Local Bounty is live",
    body: `"${input.title}" is now live with ${amount} Pi available for nearby tree planting and Tree Verification.`,
    subroute: `/app/local-bounty/${encodeURIComponent(input.localBountyId)}`,
    metadata: {
      localBountyId: input.localBountyId,
      totalBounty: input.totalBounty,
      ...(input.endDate !== undefined
        ? { endDate: formatTriggerDate(input.endDate) }
        : {}),
    },
  };
}

export function buildBountyExpiringNotice(input: {
  userId: string;
  localBountyId: string;
  title: string;
  endDate: Date | string;
  bucket?: "3d";
}): NotificationTriggerPayload {
  const bucket = input.bucket ?? "3d";
  const ends = formatTriggerDate(input.endDate);
  return {
    userId: input.userId,
    type: "BOUNTY_EXPIRING",
    dedupeKey: `bounty-expiring:${input.localBountyId}:${bucket}`,
    title: "Your Local Bounty ends in 3 days",
    body: `"${input.title}" closes on ${ends}. Plant or verify nearby trees before it ends.`,
    subroute: `/app/local-bounty/${encodeURIComponent(input.localBountyId)}`,
    metadata: {
      localBountyId: input.localBountyId,
      endDate: ends,
      bucket,
    },
  };
}

export function buildBountyRolloverNotice(input: {
  userId: string;
  parentBountyId: string;
  childBountyId?: string | null;
  stage: BountySweepNoticeStage;
  amountPi?: number;
}): NotificationTriggerPayload {
  const childBountyId = input.childBountyId ?? null;
  const label = bountyStageLabel(input.stage);
  const amount =
    typeof input.amountPi === "number"
      ? ` (${input.amountPi.toFixed(2)} Pi)`
      : "";
  return {
    userId: input.userId,
    type: "BOUNTY_ROLLED_OVER",
    dedupeKey: `bounty-sweep:${input.parentBountyId}:${input.stage}`,
    title: childBountyId
      ? "Unused Local Bounty funds rolled into a replant bounty"
      : "Unused Local Bounty funds swept to the rewards pot",
    body: childBountyId
      ? `The unused ${label} tranche from your Local Bounty was moved into a new replant Local Bounty${amount}.`
      : `The unused ${label} tranche from your Local Bounty was swept to the Planter / Verifier Rewards Pot${amount}.`,
    subroute: `/app/local-bounty/${encodeURIComponent(childBountyId ?? input.parentBountyId)}`,
    metadata: {
      parentBountyId: input.parentBountyId,
      childBountyId,
      stage: input.stage,
      ...(typeof input.amountPi === "number"
        ? { amountPi: input.amountPi }
        : {}),
    },
  };
}

export function buildAdoptedTreeSurvivalNotification(input: {
  userId: string;
  adoptionId: string;
  treeId: string;
  treeName: string;
  stage: SurvivalNoticeStage;
}): NotificationTriggerPayload {
  const label = survivalStageLabel(input.stage);
  return {
    userId: input.userId,
    type: "ADOPTED_TREE_SURVIVAL",
    dedupeKey: `adoption-survival:${input.adoptionId}:${input.stage}`,
    title: `Your adopted tree passed its ${label} check`,
    body: `"${input.treeName}" reached its ${label} survival milestone. Your adoption escrow bonus is on track.`,
    subroute: `/trees/${encodeURIComponent(input.treeId)}`,
    metadata: {
      adoptionId: input.adoptionId,
      treeId: input.treeId,
      treeName: input.treeName,
      stage: input.stage,
    },
  };
}

export function buildAdoptionBonusAvailableNotification(input: {
  userId: string;
  treeId: string;
  treeName: string;
  stage: SurvivalNoticeStage;
  totalBonusPi: number;
}): NotificationTriggerPayload {
  const label = survivalStageLabel(input.stage);
  const amount = input.totalBonusPi.toFixed(2);
  return {
    userId: input.userId,
    type: "ADOPTION_BONUS_AVAILABLE",
    dedupeKey: `adoption-bonus:${input.treeId}:${input.stage}`,
    title: "Your adoption survival bonus is ready to claim",
    body: `Adopters of "${input.treeName}" passed the ${label} check. ${amount} Pi is ready to claim from Rewards.`,
    subroute: "/app/rewards",
    metadata: {
      treeId: input.treeId,
      treeName: input.treeName,
      stage: input.stage,
      totalBonusPi: input.totalBonusPi,
    },
  };
}

export function buildHexAdoptionConfirmedNotification(input: {
  userId: string;
  adoptionId: string;
  h3Res8: string;
  amountPi: number;
}): NotificationTriggerPayload {
  const amount = input.amountPi.toFixed(2);
  return {
    userId: input.userId,
    type: "HEX_ADOPTION_CONFIRMED",
    dedupeKey: `hex-adoption:${input.adoptionId}`,
    title: "Your Hex adoption is active",
    body: `Your ${amount} Pi adoption of cell ${input.h3Res8} is now active.`,
    subroute: "/trees",
    metadata: {
      adoptionId: input.adoptionId,
      h3Res8: input.h3Res8,
      amountPi: input.amountPi,
    },
  };
}

export function buildReferralActivatedNotice(input: {
  userId: string;
  referredUserId: string;
  sourceType: ReferralActivationSource;
  shares?: number;
}): NotificationTriggerPayload {
  const activated = input.sourceType === "REFERRAL_ACTIVATE";
  return {
    userId: input.userId,
    type: "REFERRAL_ACTIVATED",
    dedupeKey: `referral-activated:${input.referredUserId}:${input.sourceType}`,
    title: activated
      ? "A referral earned you a share"
      : "Your referral passed their 90-day check",
    body: activated
      ? "A friend you invited had their first tree confirmed. You earned a referral share in this Reward Epoch."
      : "A friend you invited passed their tree's 90-day check. You earned another referral share in this Reward Epoch.",
    subroute: "/app/referrals",
    metadata: {
      referredUserId: input.referredUserId,
      sourceType: input.sourceType,
      ...(typeof input.shares === "number" ? { shares: input.shares } : {}),
    },
  };
}
