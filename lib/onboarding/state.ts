import * as z from "zod";

export const onboardingRoleSchema = z.enum(["PLANTER", "VERIFIER", "SPONSOR"]);

export type OnboardingRole = z.infer<typeof onboardingRoleSchema>;

export const userOnboardingStateSchema = z.object({
  role: onboardingRoleSchema.optional(),
  exploredAt: z.string().optional(),
  sharedProofAt: z.string().optional(),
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
  return result;
}

export type OnboardingActivityInput = {
  plantedTreesCount: number;
  treeVerificationsCount: number;
  milestoneVerificationsCount: number;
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

function toSafeCount(value: number): number {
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
  return planted > 0 || legacyVerifications + milestoneVerifications > 0;
}

export function shouldShowRoleRouter(input: OnboardingGateInput): boolean {
  return (
    !isReturningActiveUser(input) &&
    !input.starterChecklistDismissedAt &&
    !input.onboardingState.role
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
      return { href: "/donate", ctaLabel: "Fund tree growth" };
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

  const returning = isReturningActiveUser({
    plantedTreesCount,
    treeVerificationsCount,
    milestoneVerificationsCount,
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
        input.isActiveSupporter ||
        createdBountiesCount > 0,
      href: firstActionHref.href,
      ctaLabel: firstActionHref.ctaLabel,
    },
    {
      id: "proof_or_claim",
      label: "Claim or share your first verified milestone proof",
      completed: claimedPayoutsCount > 0 || sharedProof,
      href: plantedTreesCount > 0 ? "/app/my-trees" : "/app/rewards",
      ctaLabel:
        plantedTreesCount > 0 ? "View your trees" : "Claim or share proof",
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
