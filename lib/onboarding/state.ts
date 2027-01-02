import * as z from "zod";

export const onboardingRoleSchema = z.enum(["PLANTER", "VERIFIER", "SPONSOR"]);

export type OnboardingRole = z.infer<typeof onboardingRoleSchema>;

export const userOnboardingStateSchema = z.object({
  role: onboardingRoleSchema.optional(),
  exploredAt: z.string().optional(),
  sharedProofAt: z.string().optional(),
  roleRouterDismissedAt: z.string().nullable().optional(),
});

export type UserOnboardingState = z.infer<typeof userOnboardingStateSchema>;

export function parseOnboardingState(raw: unknown): UserOnboardingState {
  if (raw === null || raw === undefined) {
    return {};
  }

  let candidate: unknown = raw;
  if (typeof raw === "string") {
    try {
      candidate = JSON.parse(raw) as unknown;
    } catch {
      return {};
    }
  }

  if (
    candidate === null ||
    typeof candidate !== "object" ||
    Array.isArray(candidate)
  ) {
    return {};
  }

  const parsed = userOnboardingStateSchema.safeParse(candidate);
  if (!parsed.success) {
    return {};
  }

  const result: UserOnboardingState = {};
  if (parsed.data.role !== undefined) {
    result.role = parsed.data.role;
  }
  if (parsed.data.exploredAt !== undefined) {
    result.exploredAt = parsed.data.exploredAt;
  }
  if (parsed.data.sharedProofAt !== undefined) {
    result.sharedProofAt = parsed.data.sharedProofAt;
  }
  if (parsed.data.roleRouterDismissedAt !== undefined) {
    result.roleRouterDismissedAt = parsed.data.roleRouterDismissedAt;
  }
  return result;
}

export type OnboardingActivityInput = {
  plantedTreesCount: number;
  treeVerificationsCount: number;
  milestoneVerificationsCount: number;
  activeTreeAdoptionsCount?: number;
  activeHexAdoptionsCount?: number;
  sponsoredGrovesCount?: number;
};

export type OnboardingGateInput = OnboardingActivityInput & {
  onboardingState: UserOnboardingState;
  starterChecklistDismissedAt?: string | Date | null;
};

export type StarterChecklistInput = OnboardingGateInput & {
  treeRecommendationsCount: number;
  createdBountiesCount: number;
  claimedPayoutsCount: number;
  isActiveSupporter: boolean;
};

export type StarterChecklistStepId =
  | "starter_points"
  | "explore_or_mara"
  | "first_action"
  | "proof_or_claim";

export type StarterChecklistStep = {
  id: StarterChecklistStepId;
  label: string;
  completed: boolean;
  href: string | null;
  ctaLabel: string;
  hint?: string;
};

export type StarterChecklist = {
  steps: StarterChecklistStep[];
  completedCount: number;
  totalCount: 4;
  percent: number;
  allCompleted: boolean;
};

function toSafeCount(value: number | undefined): number {
  return typeof value === "number" && Number.isFinite(value) && value > 0
    ? value
    : 0;
}

export function isReturningActiveUser(
  input: OnboardingActivityInput,
): boolean {
  const planted = toSafeCount(input.plantedTreesCount);
  const legacyVerifications = toSafeCount(input.treeVerificationsCount);
  const milestoneVerifications = toSafeCount(
    input.milestoneVerificationsCount,
  );
  const activeAdoptions =
    toSafeCount(input.activeTreeAdoptionsCount) +
    toSafeCount(input.activeHexAdoptionsCount);
  const sponsoredGroves = toSafeCount(input.sponsoredGrovesCount);
  return (
    planted > 0 ||
    legacyVerifications + milestoneVerifications > 0 ||
    activeAdoptions > 0 ||
    sponsoredGroves > 0
  );
}

export function shouldShowRoleRouter(input: OnboardingGateInput): boolean {
  return (
    !isReturningActiveUser(input) &&
    !input.starterChecklistDismissedAt &&
    !input.onboardingState.role &&
    !input.onboardingState.roleRouterDismissedAt
  );
}

function resolveFirstActionHref(role: OnboardingRole | undefined): {
  href: string;
  ctaLabel: string;
} {
  switch (role) {
    case "VERIFIER":
      return { href: "/app/verify-tree", ctaLabel: "Check a nearby tree" };
    case "SPONSOR":
      return {
        href: "/app/trees?view=map&mode=adopt-hex",
        ctaLabel: "Adopt a tree or hex",
      };
    case "PLANTER":
    default:
      return { href: "/app/plant-tree", ctaLabel: "Plant a tree" };
  }
}

export function buildStarterChecklist(
  input: StarterChecklistInput,
): StarterChecklist {
  const plantedTreesCount = toSafeCount(input.plantedTreesCount);
  const treeVerificationsCount = toSafeCount(input.treeVerificationsCount);
  const milestoneVerificationsCount = toSafeCount(
    input.milestoneVerificationsCount,
  );
  const treeRecommendationsCount = toSafeCount(input.treeRecommendationsCount);
  const createdBountiesCount = toSafeCount(input.createdBountiesCount);
  const claimedPayoutsCount = toSafeCount(input.claimedPayoutsCount);
  const activeTreeAdoptionsCount = toSafeCount(
    input.activeTreeAdoptionsCount,
  );
  const activeHexAdoptionsCount = toSafeCount(input.activeHexAdoptionsCount);
  const sponsoredGrovesCount = toSafeCount(input.sponsoredGrovesCount);

  const returning = isReturningActiveUser({
    plantedTreesCount,
    treeVerificationsCount,
    milestoneVerificationsCount,
    activeTreeAdoptionsCount,
    activeHexAdoptionsCount,
    sponsoredGrovesCount,
  });

  const explored = Boolean(input.onboardingState.exploredAt);
  const sharedProof = Boolean(input.onboardingState.sharedProofAt);
  const firstActionHref = resolveFirstActionHref(
    input.onboardingState.role,
  );

  const steps: StarterChecklistStep[] = [
    {
      id: "starter_points",
      label: "10 Starter Ecosystem Points credited",
      completed: true,
      href: "/app/rewards",
      ctaLabel: "View points",
      hint: "Your 10 starter points are used for stakes and tree recommendations.",
    },
    {
      id: "explore_or_mara",
      label: "Inspect live trees or ask Mara a question",
      completed:
        explored || treeRecommendationsCount > 0 || returning,
      href: "/trees",
      ctaLabel: "Explore trees",
      hint: "Or ask Mara in the chat button on any page.",
    },
    {
      id: "first_action",
      label:
        "Complete your first plant, nearby check, or supporter action",
      completed:
        plantedTreesCount > 0 ||
        treeVerificationsCount + milestoneVerificationsCount > 0 ||
        activeTreeAdoptionsCount + activeHexAdoptionsCount > 0 ||
        sponsoredGrovesCount > 0 ||
        input.isActiveSupporter ||
        createdBountiesCount > 0,
      href: firstActionHref.href,
      ctaLabel: firstActionHref.ctaLabel,
    },
    {
      id: "proof_or_claim",
      label: "Share a tree or adoption proof card (or claim a payout)",
      completed: claimedPayoutsCount > 0 || sharedProof,
      href: plantedTreesCount > 0 ? "/app/my-trees" : "/app/rewards",
      ctaLabel:
        plantedTreesCount > 0 ? "View your trees" : "Claim or share proof",
      hint: "Sharing any live tree or adoption proof card completes this step in session 1 — no need to wait for an epoch payout.",
    },
  ];

  const completedCount = steps.filter((step) => step.completed).length;
  const totalCount = 4 as const;
  const allCompleted = completedCount === totalCount;

  return {
    steps,
    completedCount,
    totalCount,
    percent: Math.round((completedCount / totalCount) * 100),
    allCompleted,
  };
}

export function shouldShowStarterChecklist(
  input: StarterChecklistInput,
): boolean {
  if (input.starterChecklistDismissedAt) {
    return false;
  }
  return !buildStarterChecklist(input).allCompleted;
}
