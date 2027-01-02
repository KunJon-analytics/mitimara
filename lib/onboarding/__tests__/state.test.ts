import { describe, expect, it } from "vitest";

import {
  buildStarterChecklist,
  isReturningActiveUser,
  parseOnboardingState,
  shouldShowRoleRouter,
  shouldShowStarterChecklist,
  type StarterChecklistInput,
} from "@/lib/onboarding/state";
import { profileSchema } from "@/lib/validations/profile";

function baseInput(
  overrides: Partial<StarterChecklistInput> = {},
): StarterChecklistInput {
  return {
    plantedTreesCount: 0,
    treeVerificationsCount: 0,
    milestoneVerificationsCount: 0,
    treeRecommendationsCount: 0,
    createdBountiesCount: 0,
    claimedPayoutsCount: 0,
    isActiveSupporter: false,
    onboardingState: {},
    starterChecklistDismissedAt: null,
    ...overrides,
  };
}

describe("parseOnboardingState", () => {
  it("returns an empty object for null, undefined, and invalid JSON", () => {
    expect(parseOnboardingState(null)).toEqual({});
    expect(parseOnboardingState(undefined)).toEqual({});
    expect(parseOnboardingState("not-json")).toEqual({});
    expect(parseOnboardingState("{broken")).toEqual({});
    expect(parseOnboardingState([])).toEqual({});
    expect(parseOnboardingState({ role: "UNKNOWN" })).toEqual({});
  });

  it("normalizes valid JSON strings and objects", () => {
    expect(
      parseOnboardingState(
        JSON.stringify({
          role: "VERIFIER",
          exploredAt: "2027-01-01T00:00:00.000Z",
        }),
      ),
    ).toEqual({
      role: "VERIFIER",
      exploredAt: "2027-01-01T00:00:00.000Z",
    });

    expect(
      parseOnboardingState({ role: "SPONSOR", sharedProofAt: "2027-01-02" }),
    ).toEqual({
      role: "SPONSOR",
      sharedProofAt: "2027-01-02",
    });
  });

  it("preserves roleRouterDismissedAt timestamps and cleared null", () => {
    expect(
      parseOnboardingState({
        roleRouterDismissedAt: "2027-01-02T00:00:00.000Z",
      }),
    ).toEqual({
      roleRouterDismissedAt: "2027-01-02T00:00:00.000Z",
    });

    expect(
      parseOnboardingState({
        role: "SPONSOR",
        roleRouterDismissedAt: null,
      }),
    ).toEqual({
      role: "SPONSOR",
      roleRouterDismissedAt: null,
    });
  });
});

describe("profileSchema adoption & grove counters", () => {
  it("defaults all three counters to 0 for older /api/me/profile payloads", () => {
    const parsed = profileSchema.parse({
      points: 10,
      policingPoints: 0,
      noOfReferrals: 0,
      trustScore: 40,
      trustTier: "SEEDLING",
      accurateVerifications: 0,
      totalVerifications: 0,
      stewardSuspendedUntil: null,
      _count: { plantedTrees: 0, treeVerifications: 0 },
      bountyRewards: [],
      treeRecommendations: [],
    });

    expect(parsed).not.toBeNull();
    expect(parsed).toMatchObject({
      activeTreeAdoptionsCount: 0,
      activeHexAdoptionsCount: 0,
      sponsoredGrovesCount: 0,
    });
  });
});

describe("isReturningActiveUser", () => {
  it("is false for a brand-new user with zero activity", () => {
    expect(
      isReturningActiveUser({
        plantedTreesCount: 0,
        treeVerificationsCount: 0,
        milestoneVerificationsCount: 0,
      }),
    ).toBe(false);
  });

  it("is true when the user has planted a tree or recorded any verification", () => {
    expect(
      isReturningActiveUser({
        plantedTreesCount: 1,
        treeVerificationsCount: 0,
        milestoneVerificationsCount: 0,
      }),
    ).toBe(true);
    expect(
      isReturningActiveUser({
        plantedTreesCount: 0,
        treeVerificationsCount: 1,
        milestoneVerificationsCount: 0,
      }),
    ).toBe(true);
    expect(
      isReturningActiveUser({
        plantedTreesCount: 0,
        treeVerificationsCount: 0,
        milestoneVerificationsCount: 1,
      }),
    ).toBe(true);
  });

  it("is true for active tree/hex adopters and grove sponsors with zero planted trees", () => {
    const base = {
      plantedTreesCount: 0,
      treeVerificationsCount: 0,
      milestoneVerificationsCount: 0,
    };

    expect(
      isReturningActiveUser({ ...base, activeTreeAdoptionsCount: 1 }),
    ).toBe(true);
    expect(
      isReturningActiveUser({ ...base, activeHexAdoptionsCount: 1 }),
    ).toBe(true);
    expect(
      isReturningActiveUser({ ...base, sponsoredGrovesCount: 1 }),
    ).toBe(true);
    expect(
      isReturningActiveUser({
        ...base,
        activeTreeAdoptionsCount: 0,
        activeHexAdoptionsCount: 0,
        sponsoredGrovesCount: 0,
      }),
    ).toBe(false);
  });
});

describe("starter checklist state", () => {
  it("always completes endowed Step 1 (10 Starter Ecosystem Points credited) on day 1", () => {
    const checklist = buildStarterChecklist(baseInput());

    expect(checklist.totalCount).toBe(4);
    expect(checklist.completedCount).toBe(1);
    expect(checklist.percent).toBe(25);
    expect(checklist.allCompleted).toBe(false);
    expect(checklist.steps).toHaveLength(4);
    expect(checklist.steps[0]).toMatchObject({
      id: "starter_points",
      label: "10 Starter Ecosystem Points credited",
      completed: true,
    });
    expect(checklist.steps[0].hint).toMatch(/stakes/i);
    expect(checklist.steps[0].hint).toMatch(/recommendations/i);
    expect(checklist.steps.map((step) => step.id)).toEqual([
      "starter_points",
      "explore_or_mara",
      "first_action",
      "proof_or_claim",
    ]);
  });

  it("shows the Role Router and Starter Checklist to a brand-new user", () => {
    const input = baseInput();

    expect(shouldShowRoleRouter(input)).toBe(true);
    expect(shouldShowStarterChecklist(input)).toBe(true);
    expect(
      buildStarterChecklist(input).steps[1],
    ).toMatchObject({
      id: "explore_or_mara",
      completed: false,
      href: "/trees",
    });
  });

  it("hides both Role Router and Starter Checklist after dismissal", () => {
    const dismissed = baseInput({
      starterChecklistDismissedAt: "2027-01-01T12:00:00.000Z",
    });

    expect(shouldShowRoleRouter(dismissed)).toBe(false);
    expect(shouldShowStarterChecklist(dismissed)).toBe(false);
  });

  it("hides the Role Router for returning active users", () => {
    expect(
      shouldShowRoleRouter(
        baseInput({ plantedTreesCount: 1 }),
      ),
    ).toBe(false);
    expect(
      shouldShowRoleRouter(
        baseInput({ treeVerificationsCount: 2 }),
      ),
    ).toBe(false);
    expect(
      shouldShowRoleRouter(
        baseInput({ milestoneVerificationsCount: 1 }),
      ),
    ).toBe(false);
  });

  it("hides the Role Router once a role has been selected", () => {
    expect(
      shouldShowRoleRouter(
        baseInput({ onboardingState: { role: "PLANTER" } }),
      ),
    ).toBe(false);
  });

  it("hides the Role Router after Skip for now while keeping the Starter Checklist visible", () => {
    const skipped = baseInput({
      onboardingState: {
        roleRouterDismissedAt: "2027-01-02T00:00:00.000Z",
      },
    });

    expect(shouldShowRoleRouter(skipped)).toBe(false);
    expect(shouldShowStarterChecklist(skipped)).toBe(true);

    const skippedThenDismissed = baseInput({
      onboardingState: skipped.onboardingState,
      starterChecklistDismissedAt: "2027-01-02T01:00:00.000Z",
    });
    expect(shouldShowStarterChecklist(skippedThenDismissed)).toBe(false);
  });

  it("hides the Role Router and completes Step 3 for active adopters and grove sponsors", () => {
    const overrides: Partial<StarterChecklistInput>[] = [
      { activeTreeAdoptionsCount: 1 },
      { activeHexAdoptionsCount: 1 },
      { sponsoredGrovesCount: 1 },
    ];

    for (const override of overrides) {
      const input = baseInput(override);
      expect(shouldShowRoleRouter(input)).toBe(false);
      expect(buildStarterChecklist(input).steps[2].completed).toBe(true);
    }
  });

  it("tailors Step 3 CTA to the selected role", () => {
    const planter = buildStarterChecklist(
      baseInput({ onboardingState: { role: "PLANTER" } }),
    );
    const verifier = buildStarterChecklist(
      baseInput({ onboardingState: { role: "VERIFIER" } }),
    );
    const sponsor = buildStarterChecklist(
      baseInput({ onboardingState: { role: "SPONSOR" } }),
    );
    const fallback = buildStarterChecklist(baseInput());

    expect(planter.steps[2].href).toBe("/app/plant-tree");
    expect(verifier.steps[2].href).toBe("/app/verify-tree");
    expect(sponsor.steps[2].href).toBe("/app/trees?view=map&mode=adopt-hex");
    expect(fallback.steps[2].href).toBe("/app/plant-tree");
  });

  it("completes Step 2 from explore action, recommendations, or returning activity", () => {
    expect(
      buildStarterChecklist(
        baseInput({
          onboardingState: {
            exploredAt: "2027-01-01T00:00:00.000Z",
          },
        }),
      ).steps[1].completed,
    ).toBe(true);

    expect(
      buildStarterChecklist(
        baseInput({ treeRecommendationsCount: 1 }),
      ).steps[1].completed,
    ).toBe(true);

    expect(
      buildStarterChecklist(
        baseInput({ plantedTreesCount: 1 }),
      ).steps[1].completed,
    ).toBe(true);
  });

  it("completes Step 3 from planting, verification, supporter status, or bounty creation", () => {
    expect(
      buildStarterChecklist(baseInput({ plantedTreesCount: 1 })).steps[2]
        .completed,
    ).toBe(true);
    expect(
      buildStarterChecklist(baseInput({ treeVerificationsCount: 1 })).steps[2]
        .completed,
    ).toBe(true);
    expect(
      buildStarterChecklist(baseInput({ milestoneVerificationsCount: 1 }))
        .steps[2].completed,
    ).toBe(true);
    expect(
      buildStarterChecklist(baseInput({ isActiveSupporter: true })).steps[2]
        .completed,
    ).toBe(true);
    expect(
      buildStarterChecklist(baseInput({ createdBountiesCount: 1 })).steps[2]
        .completed,
    ).toBe(true);
  });

  it("completes Step 4 from a claimed payout or shared proof and links to my-trees when planted", () => {
    const claimed = buildStarterChecklist(
      baseInput({ claimedPayoutsCount: 1 }),
    );
    expect(claimed.steps[3].completed).toBe(true);
    expect(claimed.steps[3].href).toBe("/app/rewards");

    const shared = buildStarterChecklist(
      baseInput({
        plantedTreesCount: 1,
        onboardingState: { sharedProofAt: "2027-01-02T00:00:00.000Z" },
      }),
    );
    expect(shared.steps[3].completed).toBe(true);
    expect(shared.steps[3].href).toBe("/app/my-trees");
  });

  it("explains that sharing a tree or adoption proof card completes Step 4 in session 1", () => {
    const checklist = buildStarterChecklist(baseInput());
    const step = checklist.steps[3];

    expect(step.id).toBe("proof_or_claim");
    expect(step.label).toMatch(/tree or adoption proof card/i);
    expect(step.hint).toMatch(/session 1/i);
  });

  it("marks allCompleted true only when all four steps are done", () => {
    const complete = baseInput({
      plantedTreesCount: 1,
      onboardingState: {
        role: "PLANTER",
        exploredAt: "2027-01-01T00:00:00.000Z",
        sharedProofAt: "2027-01-02T00:00:00.000Z",
      },
    });
    const checklist = buildStarterChecklist(complete);

    expect(checklist.completedCount).toBe(4);
    expect(checklist.percent).toBe(100);
    expect(checklist.allCompleted).toBe(true);
    expect(shouldShowStarterChecklist(complete)).toBe(false);
  });

  it("keeps the checklist visible for returning users until complete or dismissed", () => {
    const returningIncomplete = baseInput({ plantedTreesCount: 1 });
    expect(shouldShowStarterChecklist(returningIncomplete)).toBe(true);
    expect(
      shouldShowRoleRouter(returningIncomplete),
    ).toBe(false);

    expect(
      shouldShowStarterChecklist(
        baseInput({
          plantedTreesCount: 1,
          starterChecklistDismissedAt: "2027-01-01T00:00:00.000Z",
        }),
      ),
    ).toBe(false);
  });
});
