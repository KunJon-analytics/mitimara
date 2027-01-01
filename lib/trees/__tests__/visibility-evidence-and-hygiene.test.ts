import fs from "node:fs";
import path from "node:path";

import { describe, expect, it } from "vitest";

import {
  bucketMyTrees,
  getMyTreeBadge,
  isMarkedFakeTree,
} from "@/lib/app/my-trees-helpers";
import {
  deriveActiveQuorumDisplay,
  isPubliclyIndexableTree,
  isPubliclyVisibleTree,
} from "@/lib/queries/trees";
import { getTreeMarkerStatus } from "@/lib/trees/map-utils";
import { createTestTreeHarness } from "@/lib/trees/testing";
import { validateYouTubeUrl } from "@/lib/validations/tree";

import { NOW, makeMilestone, makeTree, makeUser } from "./fixtures";

const HOUR_MS = 60 * 60 * 1000;

function readSource(relativePath: string): string {
  return fs.readFileSync(path.join(process.cwd(), relativePath), "utf8");
}

describe("public tree visibility helpers", () => {
  it("hides PLANTED drafts while allowing non-draft public detail views", () => {
    expect(isPubliclyVisibleTree({ status: "PLANTED" })).toBe(false);

    for (const status of [
      "LISTED",
      "VERIFYING",
      "ESTABLISHED",
      "MATURED",
      "FLAGGED",
    ] as const) {
      expect(isPubliclyVisibleTree({ status })).toBe(true);
    }
  });

  it("indexes only public positive statuses and authentic established/matured trees", () => {
    expect(
      isPubliclyIndexableTree({ status: "LISTED", isAuthentic: false }),
    ).toBe(true);
    expect(
      isPubliclyIndexableTree({ status: "VERIFYING", isAuthentic: false }),
    ).toBe(true);
    expect(
      isPubliclyIndexableTree({ status: "ESTABLISHED", isAuthentic: true }),
    ).toBe(true);
    expect(
      isPubliclyIndexableTree({ status: "ESTABLISHED", isAuthentic: false }),
    ).toBe(false);
    expect(
      isPubliclyIndexableTree({ status: "MATURED", isAuthentic: true }),
    ).toBe(true);
    expect(
      isPubliclyIndexableTree({ status: "MATURED", isAuthentic: false }),
    ).toBe(false);
    expect(
      isPubliclyIndexableTree({ status: "FLAGGED", isAuthentic: true }),
    ).toBe(false);
    expect(
      isPubliclyIndexableTree({ status: "PLANTED", isAuthentic: false }),
    ).toBe(false);
  });
});

describe("getTreeMarkerStatus public states", () => {
  const baseTree = {
    id: "tree-1",
    latitude: 1.5,
    longitude: 2.5,
    h3Res9: "89589c984c7ffff",
    zoneCode: "H3-89589C984",
    isPublicExactPin: false,
    status: "ESTABLISHED" as const,
    isAuthentic: true,
    createdAt: NOW,
    planter: { username: "planter" },
  };

  it("maps ESTABLISHED authentic/fake trees to verified/rejected", () => {
    expect(getTreeMarkerStatus(baseTree)).toBe("verified");
    expect(
      getTreeMarkerStatus({ ...baseTree, isAuthentic: false }),
    ).toBe("rejected");
  });

  it("maps FLAGGED trees to rejected so nearby verification is not offered", () => {
    expect(
      getTreeMarkerStatus({
        ...baseTree,
        status: "FLAGGED",
      }),
    ).toBe("rejected");
  });
});

describe("deriveActiveQuorumDisplay", () => {
  it("uses the active milestone quorum: local 2-of-3, jury 3-of-5, and legacy fallback counts", () => {
    expect(
      deriveActiveQuorumDisplay(
        {
          milestones: [{ status: "OPEN_LOCAL", verificationCount: 1 }],
        },
        [],
      ),
    ).toEqual({ currentCount: 1, quorumCount: 2, maxCount: 3 });

    expect(
      deriveActiveQuorumDisplay(
        {
          milestones: [{ status: "OPEN_JURY", verificationCount: 2 }],
        },
        [],
      ),
    ).toEqual({ currentCount: 2, quorumCount: 3, maxCount: 5 });

    expect(
      deriveActiveQuorumDisplay(
        {
          milestones: [{ status: "AWAITING_EVIDENCE", verificationCount: 0 }],
        },
        [],
      ),
    ).toEqual({ currentCount: 0, quorumCount: 2, maxCount: 3 });

    expect(
      deriveActiveQuorumDisplay(
        {
          milestones: [
            { status: "VERIFIED_AUTHENTIC", verificationCount: 2 },
            { status: "OPEN_JURY", verificationCount: 1 },
          ],
        },
        [],
      ),
    ).toEqual({ currentCount: 1, quorumCount: 3, maxCount: 5 });

    expect(
      deriveActiveQuorumDisplay({ milestones: [] }, [{}, {}] as never),
    ).toEqual({ currentCount: 2, quorumCount: 2, maxCount: 3 });
  });

  it("treats AI_PENDING_RETRY as an active milestone rather than falling back to legacy counts", () => {
    expect(
      deriveActiveQuorumDisplay(
        {
          milestones: [
            { stage: "PLANTING", status: "AI_PENDING_RETRY", verificationCount: 0 },
          ],
        },
        [{}, {}] as never,
      ),
    ).toEqual({ currentCount: 0, quorumCount: 2, maxCount: 3 });
  });

  it("uses 3-of-5 for jury-escalated active and settled/expired milestones while keeping 2-of-3 for legacy trees", () => {
    const escalatedAt = new Date("2026-12-01T00:00:00.000Z");

    expect(
      deriveActiveQuorumDisplay(
        {
          milestones: [
            {
              stage: "SURVIVAL_90D",
              status: "VERIFIED_FAKE",
              escalatedJuryAt: escalatedAt,
              verificationCount: 4,
            },
          ],
        },
        [{}, {}],
      ),
    ).toEqual({ currentCount: 4, quorumCount: 3, maxCount: 5 });

    expect(
      deriveActiveQuorumDisplay(
        {
          milestones: [
            {
              stage: "SURVIVAL_365D",
              status: "EXPIRED_UNRESOLVED",
              escalatedJuryAt: "2026-12-01T00:00:00.000Z",
              verificationCount: 2,
            },
          ],
        },
        [],
      ),
    ).toEqual({ currentCount: 2, quorumCount: 3, maxCount: 5 });

    expect(
      deriveActiveQuorumDisplay(
        {
          milestones: [
            {
              stage: "PLANTING",
              status: "OPEN_LOCAL",
              escalatedJuryAt: escalatedAt,
              verificationCount: 1,
            },
          ],
        },
        [],
      ),
    ).toEqual({ currentCount: 1, quorumCount: 3, maxCount: 5 });

    expect(
      deriveActiveQuorumDisplay(
        {
          milestones: [
            {
              stage: "PLANTING",
              status: "OPEN_JURY",
              escalatedJuryAt: null,
              verificationCount: 2,
            },
          ],
        },
        [],
      ),
    ).toEqual({ currentCount: 2, quorumCount: 3, maxCount: 5 });

    expect(
      deriveActiveQuorumDisplay(
        {
          milestones: [
            {
              stage: "PLANTING",
              status: "VERIFIED_AUTHENTIC",
              verificationCount: 3,
            },
            {
              stage: "SURVIVAL_90D",
              status: "VERIFIED_AUTHENTIC",
              verificationCount: 3,
            },
            {
              stage: "SURVIVAL_365D",
              status: "VERIFIED_AUTHENTIC",
              escalatedJuryAt: escalatedAt,
              verificationCount: 4,
            },
          ],
        },
        [{}, {}, {}],
      ),
    ).toEqual({ currentCount: 4, quorumCount: 3, maxCount: 5 });

    expect(
      deriveActiveQuorumDisplay(
        {
          milestones: [
            {
              stage: "PLANTING",
              status: "VERIFIED_AUTHENTIC",
              legacyGrandfathered: true,
              verificationCount: 3,
            },
          ],
        },
        [{}, {}],
      ),
    ).toEqual({ currentCount: 2, quorumCount: 2, maxCount: 3 });
  });
});

describe("My Trees failed/missed badges and buckets", () => {
  it("labels VERIFIED_FAKE as destructive Failed and EXPIRED_DEAD as warning Missed", () => {
    const base = {
      status: "ESTABLISHED" as const,
      isAuthentic: true,
    };

    expect(
      getMyTreeBadge({
        ...base,
        failedMilestoneStage: "SURVIVAL_90D",
        failedMilestoneStatus: "VERIFIED_FAKE",
      }),
    ).toEqual({ label: "90-Day Failed", tone: "destructive" });
    expect(
      getMyTreeBadge({
        ...base,
        failedMilestoneStage: "SURVIVAL_365D",
        failedMilestoneStatus: "VERIFIED_FAKE",
      }),
    ).toEqual({ label: "1-Year Failed", tone: "destructive" });
    expect(
      getMyTreeBadge({
        ...base,
        failedMilestoneStage: "SURVIVAL_90D",
        failedMilestoneStatus: "EXPIRED_DEAD",
      }),
    ).toEqual({ label: "90-Day Missed", tone: "warning" });
    expect(
      getMyTreeBadge({
        ...base,
        failedMilestoneStage: "SURVIVAL_365D",
        failedMilestoneStatus: "EXPIRED_DEAD",
      }),
    ).toEqual({ label: "1-Year Missed", tone: "warning" });
  });

  it("keeps EXPIRED_DEAD missed check-ins out of Marked Fake and routes VERIFIED_FAKE trees there", () => {
    const missedTree = {
      id: "missed",
      status: "MATURED" as const,
      isAuthentic: true,
      failedMilestoneStage: "SURVIVAL_365D" as const,
      failedMilestoneStatus: "EXPIRED_DEAD" as const,
    };
    const establishedMissed = {
      id: "established-missed",
      status: "ESTABLISHED" as const,
      isAuthentic: true,
      failedMilestoneStage: "SURVIVAL_90D" as const,
      failedMilestoneStatus: "EXPIRED_DEAD" as const,
    };
    const fakeMilestoneTree = {
      id: "fake-milestone",
      status: "ESTABLISHED" as const,
      isAuthentic: true,
      failedMilestoneStage: "SURVIVAL_90D" as const,
      failedMilestoneStatus: "VERIFIED_FAKE" as const,
    };
    const maturedFake = {
      id: "matured-fake",
      status: "MATURED" as const,
      isAuthentic: false,
    };
    const maturedUnsettled = {
      id: "matured-unsettled",
      status: "MATURED" as const,
      isAuthentic: undefined,
    };

    const { needsActionTrees, markedFakeTrees } = bucketMyTrees([
      missedTree,
      establishedMissed,
      fakeMilestoneTree,
      maturedFake,
      maturedUnsettled,
    ]);

    expect(markedFakeTrees.map((tree) => tree.id)).toEqual([
      "fake-milestone",
      "matured-fake",
      "matured-unsettled",
    ]);
    expect(needsActionTrees.map((tree) => tree.id)).toEqual([
      "missed",
      "established-missed",
    ]);
    expect(isMarkedFakeTree(missedTree)).toBe(false);
    expect(isMarkedFakeTree(fakeMilestoneTree)).toBe(true);
  });

  it("wires My Trees badges and buckets through the shared helper", () => {
    const source = readSource(
      "app/app/my-trees/_components/my-trees.tsx",
    );
    expect(source).toContain("getMyTreeBadge");
    expect(source).toContain("bucketMyTrees");
  });
});

describe("getEvidenceAuthSnapshot AI_REJECTED grace and window rules", () => {
  async function snapshotFor(milestoneOverrides: Parameters<typeof makeMilestone>[0], treeOverrides: Parameters<typeof makeTree>[0] = {}) {
    const harness = createTestTreeHarness({
      now: NOW,
      seed: {
        users: [makeUser()],
        trees: [makeTree({ status: "LISTED", ...treeOverrides })],
        milestones: [makeMilestone(milestoneOverrides)],
      },
    });
    return harness.stores.ports.lifecycle.getEvidenceAuthSnapshot(
      "tree-1",
      NOW,
    );
  }

  it("anchors the 48h grace on rejectedAt when present, ignoring stale updatedAt", async () => {
    const snapshot = await snapshotFor({
      status: "AI_REJECTED",
      aiReuploadUsed: false,
      rejectedAt: new Date(NOW.getTime() - HOUR_MS),
      updatedAt: new Date(NOW.getTime() - 50 * HOUR_MS),
    });
    expect(snapshot?.hasUploadableMilestone).toBe(true);
  });

  it("falls back to updatedAt when rejectedAt is null", async () => {
    expect(
      (
        await snapshotFor({
          status: "AI_REJECTED",
          aiReuploadUsed: false,
          rejectedAt: null,
          updatedAt: new Date(NOW.getTime() - 47 * HOUR_MS),
        })
      )?.hasUploadableMilestone,
    ).toBe(true);
    expect(
      (
        await snapshotFor({
          status: "AI_REJECTED",
          aiReuploadUsed: false,
          rejectedAt: null,
          updatedAt: new Date(NOW.getTime() - 49 * HOUR_MS),
        })
      )?.hasUploadableMilestone,
    ).toBe(false);
  });

  it("rejects expired grace, used re-upload, closed window, and FLAGGED trees", async () => {
    expect(
      (
        await snapshotFor({
          status: "AI_REJECTED",
          aiReuploadUsed: false,
          rejectedAt: new Date(NOW.getTime() - 49 * HOUR_MS),
          updatedAt: NOW,
        })
      )?.hasUploadableMilestone,
    ).toBe(false);

    expect(
      (
        await snapshotFor({
          status: "AI_REJECTED",
          aiReuploadUsed: true,
          rejectedAt: new Date(NOW.getTime() - HOUR_MS),
          updatedAt: NOW,
        })
      )?.hasUploadableMilestone,
    ).toBe(false);

    expect(
      (
        await snapshotFor({
          status: "AI_REJECTED",
          aiReuploadUsed: false,
          rejectedAt: new Date(NOW.getTime() - HOUR_MS),
          updatedAt: NOW,
          windowClosesAt: new Date(NOW.getTime() - 1),
        })
      )?.hasUploadableMilestone,
    ).toBe(false);

    expect(
      (
        await snapshotFor(
          {
            status: "AWAITING_EVIDENCE",
          },
          { status: "FLAGGED" },
        )
      )?.hasUploadableMilestone,
    ).toBe(false);
  });
});

describe("Task 4 hygiene and wiring regressions", () => {
  it("returns both treeId and evidenceId from addTreeEvidence", () => {
    const source = readSource("actions/tree/add-evidence.ts");
    expect(source).toContain(
      "return { success: true, treeId: result.treeId, evidenceId: result.evidenceId };",
    );
  });

  it("validateYouTubeUrl rejects empty and non-string input cleanly", () => {
    expect(validateYouTubeUrl("")).toBe(false);
    expect(validateYouTubeUrl("   ")).toBe(false);
    expect(() =>
      validateYouTubeUrl(undefined as unknown as string),
    ).not.toThrow();
    expect(validateYouTubeUrl(undefined as unknown as string)).toBe(false);
    expect(
      validateYouTubeUrl("https://www.youtube.com/watch?v=dQw4w9WgXcQ"),
    ).toBe("dQw4w9WgXcQ");
  });

  it("stamps capturedAt before waiting for geolocation", () => {
    const source = readSource("components/app/camera-capture-button.tsx");
    const stampIndex = source.indexOf(
      "const capturedAt = new Date().toISOString();",
    );
    const shutterIndex = source.indexOf("await getShutterPosition()");
    expect(stampIndex).toBeGreaterThan(-1);
    expect(shutterIndex).toBeGreaterThan(-1);
    expect(stampIndex).toBeLessThan(shutterIndex);
  });

  it("removes dead tree stage and verification constants while keeping verificationNotStartedStatus", () => {
    const source = readSource("lib/tree/constants.ts");
    expect(source).not.toContain("mitimaraTreeStages");
    expect(source).not.toContain("treeVerifications");
    expect(source).toContain("verificationNotStartedStatus");
  });

  it("documents PLANTERS_PAID and VERIFIERS_PAID as legacy statuses", () => {
    const source = readSource("lib/app/status-mappers.ts");
    const planterStart = source.indexOf('case "PLANTERS_PAID":');
    const verifierStart = source.indexOf('case "VERIFIERS_PAID":');
    const establishedStart = source.indexOf('case "ESTABLISHED":');
    expect(planterStart).toBeGreaterThan(-1);
    expect(verifierStart).toBeGreaterThan(planterStart);
    expect(establishedStart).toBeGreaterThan(verifierStart);
    expect(
      source.slice(planterStart, verifierStart).toLowerCase(),
    ).toContain("legacy");
    expect(
      source.slice(verifierStart, establishedStart).toLowerCase(),
    ).toContain("legacy");
  });

  it("wires evidence modal delete/upload parity and points to Tree Checks", () => {
    const source = readSource(
      "app/app/tree/[treeId]/_component/evidence-modal.tsx",
    );
    expect(source).toContain("verificationCount");
    expect(source).toContain("rejectedAt ?? planting.updatedAt");
    expect(source).toContain("Tree Checks");
    expect(source).toContain("showPhotoTab");
  });

  it("wires public detail visibility, indexability, and active quorum", () => {
    const source = readSource(
      "app/(marketing)/trees/[treeId]/page.tsx",
    );
    expect(source).toContain("isPubliclyVisibleTree");
    expect(source).toContain("isPubliclyIndexableTree");
    expect(source).toContain("deriveActiveQuorumDisplay");
  });
});
