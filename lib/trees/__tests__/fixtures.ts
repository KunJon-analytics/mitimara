import { expect, vi } from "vitest";

import type {
  PrismaClient } from "@/generated/prisma/client";
import type {
  InMemoryDisputePanelAssignment,
  InMemoryDisputePanelVote,
  InMemoryJuryAssignment,
  InMemoryLocalBounty,
  InMemoryMedia,
  InMemoryMilestoneVerification,
  InMemoryParticipantReward,
  InMemoryTree,
  InMemoryTreeMilestone,
  InMemoryTreeReport,
  InMemoryTreeUser,
  InMemoryTreeVerification,
} from "@/lib/trees/testing";
import { indexTreeLocation } from "@/lib/geo/h3";
import type {
  ReportableTree,
  ReportResolutionSnapshot,
  Reporter,
  TreeAdminCaller,
  TreeCaller,
  TreeEvent,
} from "@/lib/trees/types";

export const NOW = new Date("2026-12-21T12:00:00.000Z");
export const CODE = "123e4567-e89b-12d3-a456-426614174abc";
export const TREE_CODE = CODE;
export const SUFFIX = "174abc";

export const PLANTER: TreeCaller = { id: "planter-1", username: "planter" };
export const VERIFIER: TreeCaller = {
  id: "verifier-1",
  username: "verifier",
};
export const OUTSIDER: TreeCaller = {
  id: "outsider-1",
  username: "outsider",
};
export const ADMIN: TreeAdminCaller = {
  id: "admin-1",
  username: "admin",
  isAdmin: true,
};

export const PLANTER_ID = "planter-1";
export const VERIFIER_ID = "verifier-1";
export const VERIFIER_2_ID = "verifier-2";
export const OUTSIDER_ID = "outsider-1";

export function daysFromNow(days: number): Date {
  return new Date(NOW.getTime() + days * 24 * 60 * 60 * 1000);
}

export function makeUser(
  overrides: Partial<InMemoryTreeUser> = {},
): InMemoryTreeUser {
  return {
    id: PLANTER.id,
    username: PLANTER.username,
    points: 10,
    policingPoints: 5,
    ...overrides,
  };
}

export function makeTree(overrides: Partial<InMemoryTree> = {}): InMemoryTree {
  const latitude = overrides.latitude ?? 1.5;
  const longitude = overrides.longitude ?? 2.5;
  const h3 = indexTreeLocation(latitude, longitude);
  return {
    id: "tree-1",
    planterId: PLANTER.id,
    code: CODE,
    latitude,
    longitude,
    countryCode: null,
    h3Res6: h3.h3Res6,
    h3Res7: h3.h3Res7,
    h3Res8: h3.h3Res8,
    h3Res9: h3.h3Res9,
    h3Res10: h3.h3Res10,
    isPublicExactPin: false,
    status: "PLANTED",
    additionalInfo: null,
    isAuthentic: false,
    rewardClaimed: false,
    dateVerified: null,
    localBountyId: null,
    createdAt: NOW,
    updatedAt: NOW,
    archivedAt: null,
    ...overrides,
  };
}

export function makeMedia(
  overrides: Partial<InMemoryMedia> = {},
): InMemoryMedia {
  return {
    id: "media-1",
    url: "https://cdn.example.com/evidence.jpg",
    type: "IMAGE",
    handle: "handle-1",
    treeId: "tree-1",
    treeVerificationId: null,
    ...overrides,
  };
}

export function makeVerification(
  overrides: Partial<InMemoryTreeVerification> = {},
): InMemoryTreeVerification {
  return {
    id: "verification-1",
    treeId: "tree-1",
    verifierId: VERIFIER.id,
    treeIsAuthentic: true,
    additionalInfo: null,
    rewardClaimed: false,
    createdAt: NOW,
    updatedAt: NOW,
    ...overrides,
  };
}

export function makeReport(
  overrides: Partial<InMemoryTreeReport> = {},
): InMemoryTreeReport {
  return {
    id: "report-1",
    treeId: "tree-1",
    reporterId: OUTSIDER.id,
    report: "This tree looks fake",
    status: "PENDING",
    resolver: null,
    createdAt: NOW,
    updatedAt: NOW,
    ...overrides,
  };
}

export function makeReward(
  overrides: Partial<InMemoryParticipantReward> = {},
): InMemoryParticipantReward {
  return {
    id: "reward-1",
    localBountyId: "bounty-1",
    userId: PLANTER.id,
    treesPlanted: 0,
    treesVerified: 0,
    isClaimed: false,
    createdAt: NOW,
    updatedAt: NOW,
    ...overrides,
  };
}

export function makeBounty(
  overrides: Partial<InMemoryLocalBounty> = {},
): InMemoryLocalBounty {
  return {
    id: "bounty-1",
    title: "Bounty",
    mode: "QUICK_PLANTING",
    centerLatitude: 1.5,
    centerLongitude: 2.5,
    radius: 5,
    startDate: daysFromNow(-1),
    endDate: daysFromNow(1),
    paymentId: "payment-1",
    ...overrides,
  };
}

export function makeMilestone(
  overrides: Partial<InMemoryTreeMilestone> = {},
): InMemoryTreeMilestone {
  return {
    id: "milestone-1",
    treeId: "tree-1",
    stage: "PLANTING",
    status: "AWAITING_EVIDENCE",
    windowOpensAt: null,
    windowClosesAt: null,
    openedLocalAt: null,
    escalatedJuryAt: null,
    verifiedAt: null,
    aiVerdict: null,
    aiConfidence: null,
    aiSummary: null,
    contestReason: null,
    rejectedAt: null,
    aiRawSignals: null,
    aiReuploadUsed: false,
    legacyGrandfathered: false,
    stakeDebited: null,
    createdAt: NOW,
    updatedAt: NOW,
    ...overrides,
  };
}

export function makeMilestoneVerification(
  overrides: Partial<InMemoryMilestoneVerification> = {},
): InMemoryMilestoneVerification {
  return {
    id: "mver-1",
    milestoneId: "milestone-1",
    verifierId: VERIFIER.id,
    channel: "LOCAL_PHYSICAL",
    treeIsAuthentic: true,
    verifierLatitude: 1.5,
    verifierLongitude: 2.5,
    distanceMeters: 10,
    stakeDebited: 3,
    additionalInfo: null,
    rewardSettled: false,
    createdAt: NOW,
    updatedAt: NOW,
    ...overrides,
  };
}

export function makeJuryAssignment(
  overrides: Partial<InMemoryJuryAssignment> = {},
): InMemoryJuryAssignment {
  return {
    id: "jury-1",
    stewardId: "steward-1",
    milestoneId: "milestone-1",
    honeypotMilestoneId: null,
    isHoneypot: false,
    status: "ASSIGNED",
    assignedAt: NOW,
    expiresAt: new Date(NOW.getTime() + 20 * 60 * 1000),
    submittedAt: null,
    passedHoneypot: null,
    createdAt: NOW,
    updatedAt: NOW,
    ...overrides,
  };
}

export function makeDisputePanelVote(
  overrides: Partial<InMemoryDisputePanelVote> = {},
): InMemoryDisputePanelVote {
  return {
    id: "panel-vote-1",
    reportId: "report-1",
    panelistId: "steward-1",
    vote: "AGREED",
    notes: "Reviewed",
    createdAt: NOW,
    ...overrides,
  };
}

export function makeDisputePanelAssignment(
  overrides: Partial<InMemoryDisputePanelAssignment> = {},
): InMemoryDisputePanelAssignment {
  return {
    id: "panel-assignment-1",
    reportId: "report-1",
    panelistId: "steward-1",
    status: "ASSIGNED",
    assignedAt: NOW,
    expiresAt: new Date(NOW.getTime() + 20 * 60 * 1000),
    submittedAt: null,
    createdAt: NOW,
    updatedAt: NOW,
    ...overrides,
  };
}

export function eventsNamed(events: readonly TreeEvent[], name: string): TreeEvent[] {
  return events.filter((event) => event.name === name);
}

export const PLANTER_REPORTER: Reporter = {
  id: "planter-1",
  policingPoints: 5,
};
export const VERIFIER_REPORTER: Reporter = {
  id: "verifier-1",
  policingPoints: 5,
};
export const OUTSIDER_REPORTER: Reporter = {
  id: "outsider-1",
  policingPoints: 5,
};

export function makeReportableTree(
  overrides: Partial<ReportableTree> = {},
): ReportableTree {
  return {
    isAuthentic: true,
    planter: { id: "planter-1" },
    verifications: [{ verifierId: "verifier-1" }],
    report: null,
    ...overrides,
  };
}

export const RESOLUTION_NOW = new Date("2026-12-21T12:00:00.000Z");
export const RESOLUTION_NOTES =
  "Reviewed the evidence and community reports.";

export function makeReportResolutionSnapshot(
  treeOverrides: Partial<ReportResolutionSnapshot["tree"]> = {},
  verifications: ReportResolutionSnapshot["verifications"] = [],
): ReportResolutionSnapshot {
  return {
    report: {
      id: "report-1",
      status: "PENDING",
      reporterId: "reporter-1",
      reporterPolicingPoints: 1,
    },
    tree: {
      id: "tree-1",
      isAuthentic: true,
      archivedAt: null,
      planterId: "planter-1",
      planterPoints: 10,
      localBountyId: "bounty-1",
      rewardClaimed: true,
      planterBountyReward: { isClaimed: false, treesPlanted: 1 },
      ...treeOverrides,
    },
    verifications,
  };
}

export const REPORT_RESOLUTION_VERIFICATIONS: ReportResolutionSnapshot["verifications"] =
  [
    {
      id: "verification-true",
      verifierId: "verifier-true",
      treeIsAuthentic: true,
      rewardClaimed: true,
      verifierPoints: 12,
      bountyReward: { isClaimed: false, treesVerified: 1 },
    },
    {
      id: "verification-false",
      verifierId: "verifier-false",
      treeIsAuthentic: false,
      rewardClaimed: false,
      verifierPoints: 2,
      bountyReward: { isClaimed: false, treesVerified: 1 },
    },
    {
      id: "verification-false-missing",
      verifierId: "verifier-false-missing",
      treeIsAuthentic: false,
      rewardClaimed: false,
      verifierPoints: 5,
      bountyReward: null,
    },
    {
      id: "verification-false-claimed",
      verifierId: "verifier-false-claimed",
      treeIsAuthentic: false,
      rewardClaimed: false,
      verifierPoints: 5,
      bountyReward: { isClaimed: true, treesVerified: 2 },
    },
  ];

export function byUser(
  adjustments: readonly { userId: string }[],
): Record<string, { userId: string }> {
  return Object.fromEntries(adjustments.map((item) => [item.userId, item]));
}

export type RecordedCall = { path: string; args: unknown };
export type Handler = (args: unknown) => unknown;

export type PrismaMock = {
  prisma: PrismaClient;
  calls: RecordedCall[];
  transactionOptions: unknown[];
  on(path: string, handler: Handler): void;
  callsFor(path: string): RecordedCall[];
};

export function createPrismaMock(): PrismaMock {
  const calls: RecordedCall[] = [];
  const handlers = new Map<string, Handler>();
  const transactionOptions: unknown[] = [];

  const modelOps: Record<string, readonly string[]> = {
    tree: [
      "findUnique",
      "findFirst",
      "findMany",
      "create",
      "update",
      "updateMany",
      "count",
    ],
    user: ["findUnique", "findFirst", "update", "updateMany"],
    media: [
      "findUnique",
      "findFirst",
      "findMany",
      "create",
      "updateMany",
      "delete",
      "deleteMany",
      "count",
    ],
    treeVerification: [
      "findUnique",
      "findFirst",
      "findMany",
      "create",
      "update",
      "updateMany",
    ],
    treeReport: [
      "findUnique",
      "findFirst",
      "findMany",
      "create",
      "update",
      "updateMany",
    ],
    treeMilestone: [
      "findUnique",
      "findFirst",
      "findMany",
      "create",
      "update",
      "updateMany",
      "count",
    ],
    milestoneVerification: [
      "findUnique",
      "findFirst",
      "findMany",
      "create",
      "update",
      "updateMany",
      "count",
    ],
    verifierTreeSkip: [
      "findUnique",
      "findFirst",
      "findMany",
      "create",
      "update",
      "upsert",
      "deleteMany",
    ],
    juryAssignment: [
      "findUnique",
      "findFirst",
      "findMany",
      "create",
      "update",
      "updateMany",
      "count",
    ],
    disputePanelVote: [
      "findUnique",
      "findFirst",
      "findMany",
      "create",
      "deleteMany",
    ],
    disputePanelAssignment: [
      "findUnique",
      "findFirst",
      "findMany",
      "create",
      "update",
      "updateMany",
      "count",
    ],
    participantReward: [
      "findUnique",
      "findMany",
      "create",
      "update",
      "updateMany",
    ],
    adminLogAction: ["findUnique", "findFirst", "create"],
    localBounty: ["findUnique"],
    rewardEpoch: ["findFirst", "findUnique"],
    epochShare: ["createMany", "updateMany", "findMany"],
    bountyTrancheReward: [
      "findUnique",
      "findMany",
      "create",
      "updateMany",
    ],
    collusionClusterFlag: [
      "findFirst",
      "findUnique",
      "findMany",
      "create",
      "update",
      "updateMany",
    ],
  };

  const tx: Record<string, Record<string, ReturnType<typeof vi.fn>>> = {};
  for (const [model, ops] of Object.entries(modelOps)) {
    tx[model] = {};
    for (const op of ops) {
      const path = `${model}.${op}`;
      tx[model][op] = vi.fn(async (args: unknown) => {
        calls.push({ path, args });
        const handler = handlers.get(path);
        if (!handler) {
          throw new Error(`Unhandled prisma call: ${path}`);
        }
        return handler(args);
      });
    }
  }

  const $queryRaw = vi.fn(async (strings: unknown, ...values: unknown[]) => {
    calls.push({ path: "$queryRaw", args: { strings, values } });
    const handler = handlers.get("$queryRaw");
    if (!handler) {
      throw new Error("Unhandled prisma call: $queryRaw");
    }
    return handler({ strings, values });
  });

  const prismaClient = {
    ...tx,
    $queryRaw,
    $transaction: vi.fn(
      async (
        fn: (client: unknown) => Promise<unknown>,
        options?: unknown,
      ) => {
        transactionOptions.push(options);
        return fn({ ...tx, $queryRaw });
      },
    ),
  };

  return {
    prisma: prismaClient as unknown as PrismaClient,
    calls,
    transactionOptions,
    on(path, handler) {
      handlers.set(path, handler);
    },
    callsFor(path) {
      return calls.filter((call) => call.path === path);
    },
  };
}

export function prismaError(code: string, message: string): Error {
  const error = new Error(message) as Error & { code: string };
  error.code = code;
  return error;
}

export function argsAt(
  mock: PrismaMock,
  path: string,
  index = 0,
): Record<string, unknown> {
  const call = mock.callsFor(path)[index];
  expect(call, `expected a call to ${path}`).toBeDefined();
  return call!.args as Record<string, unknown>;
}

export const P2002 = () =>
  prismaError("P2002", "Unique constraint failed on the fields: (`url`)");
