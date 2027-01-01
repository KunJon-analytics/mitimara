import { describe, expect, it } from "vitest";

import { createPrismaTreeStores } from "@/lib/trees/adapters";
import { getTreeVerificationUploadAuthorization } from "@/lib/trees/rules";
import { createTestTreeHarness } from "@/lib/trees/testing";

import {
  CODE,
  NOW,
  argsAt,
  createPrismaMock,
  daysFromNow,
  makeBounty,
  makeJuryAssignment,
  makeMedia,
  makeMilestone,
  makeTree,
  makeUser,
} from "./fixtures";

const CREATOR_ID = "creator-1";
const CREATOR = { id: CREATOR_ID, username: "creator" };

const PLANTING_ERROR = {
  ok: false as const,
  failure: "bounty_not_eligible" as const,
  status: 403 as const,
  message: "Local bounty creators cannot plant trees in their own bounty",
};

const VERIFICATION_ERROR = {
  ok: false as const,
  failure: "forbidden" as const,
  status: 403 as const,
  message: "Local bounty creators cannot verify trees in their own bounty",
};

const JURY_CO_BOUNTY_FILTER = [
  { localBountyId: null },
  { localBounty: { is: { creatorId: { not: CREATOR_ID } } } },
];

function makeStewardUser() {
  return makeUser({
    id: CREATOR_ID,
    username: CREATOR.username,
    points: 20,
    policingPoints: 0,
    trustScore: 95,
    trustTier: "STEWARD",
    accurateVerifications: 10,
    totalVerifications: 10,
    createdAt: daysFromNow(-60),
  });
}

function makeImageMedia(id: string, milestoneId: string) {
  return makeMedia({
    id,
    url: `https://cdn.example.com/${id}.jpg`,
    handle: `${id}-handle`,
    treeId: "tree-1",
    milestoneId,
    phash: "000000000000007f",
    exifStatus: "STRIPPED",
  });
}

function makeLocalVerifySeed() {
  return {
    users: [
      makeUser({ id: "planter-1", username: "planter", points: 10 }),
      makeUser({
        id: CREATOR_ID,
        username: CREATOR.username,
        points: 20,
        trustTier: "SEEDLING" as const,
      }),
    ],
    localBounties: [
      makeBounty({
        id: "bounty-1",
        creatorId: CREATOR_ID,
        centerLatitude: 0,
        centerLongitude: 0,
      }),
    ],
    trees: [
      makeTree({
        id: "tree-1",
        planterId: "planter-1",
        latitude: 0,
        longitude: 0,
        status: "LISTED",
        localBountyId: "bounty-1",
      }),
    ],
    milestones: [
      makeMilestone({
        id: "milestone-1",
        treeId: "tree-1",
        status: "OPEN_LOCAL",
        openedLocalAt: NOW,
      }),
    ],
  };
}

describe("local bounty creator self-dealing ban — in-memory harness", () => {
  it("createTree rejects a creator planting in their own bounty", async () => {
    const harness = createTestTreeHarness({
      now: NOW,
      seed: {
        users: [
          makeUser({
            id: CREATOR_ID,
            username: CREATOR.username,
            points: 10,
          }),
        ],
        localBounties: [
          makeBounty({
            id: "bounty-1",
            creatorId: CREATOR_ID,
            centerLatitude: 1.5,
            centerLongitude: 2.5,
            radius: 5,
          }),
        ],
      },
    });

    const result = await harness.lifecycle.createTree(CREATOR, {
      latitude: 1.5,
      longitude: 2.5,
      localBountyId: "bounty-1",
    });

    expect(result).toEqual(PLANTING_ERROR);
    expect(harness.stores.users.get(CREATOR_ID)?.points).toBe(10);
    expect(harness.stores.snapshot().trees).toHaveLength(0);
  });

  it("authorizeVerificationUpload rejects a bounty creator from verifying their own bounty tree", async () => {
    const harness = createTestTreeHarness({
      now: NOW,
      seed: {
        users: [
          makeUser({ id: "planter-1", username: "planter", points: 10 }),
          makeUser({
            id: CREATOR_ID,
            username: CREATOR.username,
            points: 10,
            trustTier: "STEWARD",
          }),
        ],
        localBounties: [
          makeBounty({ id: "bounty-1", creatorId: CREATOR_ID }),
        ],
        trees: [
          makeTree({
            id: "tree-1",
            planterId: "planter-1",
            status: "LISTED",
            localBountyId: "bounty-1",
          }),
        ],
        milestones: [
          makeMilestone({
            id: "milestone-1",
            treeId: "tree-1",
            status: "OPEN_LOCAL",
            openedLocalAt: NOW,
          }),
        ],
      },
    });

    await expect(
      harness.lifecycle.authorizeVerificationUpload(CREATOR, "tree-1"),
    ).resolves.toEqual(VERIFICATION_ERROR);
  });

  it("submitLocalVerification rejects a bounty creator before media inspection and inside the store transaction", async () => {
    const harness = createTestTreeHarness({
      now: NOW,
      seed: makeLocalVerifySeed(),
    });

    const result = await harness.lifecycle.submitLocalVerification(CREATOR, {
      milestoneId: "milestone-1",
      latitude: 0,
      longitude: 0,
      isAuthentic: true,
      mediaUrl: "",
      mediaHandle: "",
      capturedLat: 0,
      capturedLng: 0,
      capturedAt: NOW.toISOString(),
    });
    expect(result).toEqual(VERIFICATION_ERROR);
    expect(harness.stores.users.get(CREATOR_ID)?.points).toBe(20);

    const direct = await harness.stores.ports.lifecycle.submitLocalVerification(
      {
        callerId: CREATOR_ID,
        milestoneId: "milestone-1",
        latitude: 0,
        longitude: 0,
        isAuthentic: true,
        mediaUrl:
          "https://res.cloudinary.com/demo/image/upload/v1/tree-verifications/fresh.jpg",
        mediaHandle: "handle-1",
        capturedLat: 0,
        capturedLng: 0,
        capturedAt: NOW,
        phash: null,
        exifStatus: "STRIPPED",
        exifTakenAt: null,
        exifLat: null,
        exifLng: null,
        distanceMeters: 0,
      },
      NOW,
    );
    expect(direct).toEqual(VERIFICATION_ERROR);
    expect(harness.stores.users.get(CREATOR_ID)?.points).toBe(20);
    expect(harness.stores.snapshot().milestoneVerifications).toHaveLength(0);
  });

  it("legacy submitVerification rejects a bounty creator from verifying their own bounty tree", async () => {
    const direct = createTestTreeHarness({
      now: NOW,
      seed: {
        users: [
          makeUser({ id: "planter-1", username: "planter", points: 10 }),
          makeUser({
            id: CREATOR_ID,
            username: CREATOR.username,
            points: 20,
          }),
        ],
        localBounties: [
          makeBounty({ id: "bounty-1", creatorId: CREATOR_ID }),
        ],
        trees: [
          makeTree({
            id: "tree-1",
            planterId: "planter-1",
            status: "LISTED",
            localBountyId: "bounty-1",
          }),
        ],
      },
    });

    const result = await direct.lifecycle.submitVerification(CREATOR, {
      treeId: "tree-1",
      code: CODE,
      isAuthentic: true,
    });

    expect(result).toEqual(VERIFICATION_ERROR);
    expect(direct.stores.users.get(CREATOR_ID)?.points).toBe(20);
    expect(direct.stores.snapshot().verifications).toHaveLength(0);
  });

  it("claimNextJuryAssignment excludes creator-owned bounty trees for both honeypot and OPEN_JURY candidates", async () => {
    const seed = {
      users: [
        makeUser({ id: "planter-1", username: "planter", points: 10 }),
        makeStewardUser(),
      ],
      localBounties: [makeBounty({ id: "bounty-1", creatorId: CREATOR_ID })],
      trees: [
        makeTree({
          id: "tree-1",
          planterId: "planter-1",
          status: "ESTABLISHED",
          isAuthentic: true,
          localBountyId: "bounty-1",
        }),
      ],
      milestones: [
        makeMilestone({
          id: "milestone-open",
          treeId: "tree-1",
          status: "OPEN_JURY",
          escalatedJuryAt: NOW,
        }),
        makeMilestone({
          id: "milestone-resolved",
          treeId: "tree-1",
          status: "VERIFIED_AUTHENTIC",
          verifiedAt: daysFromNow(-1),
        }),
      ],
      media: [
        makeImageMedia("media-open", "milestone-open"),
        makeImageMedia("media-resolved", "milestone-resolved"),
      ],
    };

    for (const random of [0.99, 0.05]) {
      const harness = createTestTreeHarness({
        now: NOW,
        seed,
        random: () => random,
      });
      const result = await harness.lifecycle.claimNextJuryAssignment(CREATOR);
      expect(result, `random ${random}`).toEqual({
        ok: false,
        failure: "not_found",
        status: 404,
        message: "No jury assignments available",
      });
      expect(harness.stores.snapshot().juryAssignments).toHaveLength(0);
    }
  });

  it("submitJuryVote rejects a bounty creator from voting on their own bounty tree", async () => {
    const harness = createTestTreeHarness({
      now: NOW,
      seed: {
        users: [
          makeUser({ id: "planter-1", username: "planter", points: 10 }),
          makeStewardUser(),
        ],
        localBounties: [
          makeBounty({ id: "bounty-1", creatorId: CREATOR_ID }),
        ],
        trees: [
          makeTree({
            id: "tree-1",
            planterId: "planter-1",
            status: "LISTED",
            localBountyId: "bounty-1",
          }),
        ],
        milestones: [
          makeMilestone({
            id: "milestone-1",
            treeId: "tree-1",
            status: "OPEN_JURY",
            escalatedJuryAt: NOW,
          }),
        ],
        media: [makeImageMedia("media-1", "milestone-1")],
        juryAssignments: [
          makeJuryAssignment({
            id: "jury-1",
            stewardId: CREATOR_ID,
            milestoneId: "milestone-1",
          }),
        ],
      },
    });

    const result = await harness.lifecycle.submitJuryVote(CREATOR, {
      assignmentId: "jury-1",
      isAuthentic: true,
    });

    expect(result).toEqual(VERIFICATION_ERROR);
    expect(harness.stores.users.get(CREATOR_ID)?.points).toBe(20);
    expect(harness.stores.snapshot().milestoneVerifications).toHaveLength(0);
  });

  it("submitJuryVote rejects a bounty creator on a pre-existing honeypot assignment without debiting, updating trust, or awarding HONEYPOT_PASS shares", async () => {
    const harness = createTestTreeHarness({
      now: NOW,
      seed: {
        users: [
          makeUser({ id: "planter-1", username: "planter", points: 10 }),
          makeStewardUser(),
        ],
        localBounties: [
          makeBounty({ id: "bounty-1", creatorId: CREATOR_ID }),
        ],
        trees: [
          makeTree({
            id: "tree-1",
            planterId: "planter-1",
            status: "ESTABLISHED",
            isAuthentic: true,
            localBountyId: "bounty-1",
          }),
        ],
        milestones: [
          makeMilestone({
            id: "milestone-honeypot",
            treeId: "tree-1",
            status: "VERIFIED_AUTHENTIC",
            verifiedAt: daysFromNow(-1),
          }),
        ],
        media: [makeImageMedia("media-honeypot", "milestone-honeypot")],
        juryAssignments: [
          makeJuryAssignment({
            id: "jury-1",
            stewardId: CREATOR_ID,
            milestoneId: null,
            honeypotMilestoneId: "milestone-honeypot",
            isHoneypot: true,
          }),
        ],
        rewardEpochs: [
          {
            id: "epoch-1",
            epochNumber: 1,
            status: "OPEN",
            startsAt: daysFromNow(-1),
            endsAt: daysFromNow(27),
            workBudgetPi: 100,
            policingBudgetPi: 10,
            referralBudgetPi: 10,
            createdAt: NOW,
            updatedAt: NOW,
          },
        ],
      },
    });

    const result = await harness.lifecycle.submitJuryVote(CREATOR, {
      assignmentId: "jury-1",
      isAuthentic: true,
    });

    expect(result).toEqual(VERIFICATION_ERROR);
    const user = harness.stores.users.get(CREATOR_ID);
    expect(user?.points).toBe(20);
    expect(user?.trustScore).toBe(95);
    expect(user?.stewardSuspendedUntil ?? null).toBeNull();
    const snapshot = harness.stores.snapshot();
    expect(snapshot.juryAssignments).toMatchObject([
      { id: "jury-1", status: "ASSIGNED", passedHoneypot: null },
    ]);
    expect(snapshot.milestoneVerifications).toHaveLength(0);
    expect(
      snapshot.epochShares.filter(
        (share) => share.sourceType === "HONEYPOT_PASS",
      ),
    ).toHaveLength(0);
  });
});

describe("local bounty creator self-dealing ban — Prisma adapters", () => {
  it("createTree selects bounty.creatorId and rejects the creator before debiting points", async () => {
    const mock = createPrismaMock();
    mock.on("user.findUnique", () => ({
      points: 10,
      trustTier: "SEEDLING",
    }));
    mock.on("tree.count", () => 0);
    mock.on("localBounty.findUnique", () => ({
      paymentId: "payment-1",
      startDate: daysFromNow(-1),
      endDate: daysFromNow(1),
      centerLatitude: 1.5,
      centerLongitude: 2.5,
      radius: 5,
      creatorId: CREATOR_ID,
    }));

    const stores = createPrismaTreeStores(mock.prisma);
    const result = await stores.lifecycle.createTree(
      {
        callerId: CREATOR_ID,
        latitude: 1.5,
        longitude: 2.5,
        localBountyId: "bounty-1",
      },
      NOW,
    );

    expect(result).toEqual(PLANTING_ERROR);
    expect(argsAt(mock, "localBounty.findUnique").select).toMatchObject({
      creatorId: true,
    });
    expect(mock.callsFor("user.updateMany")).toHaveLength(0);
    expect(mock.callsFor("tree.create")).toHaveLength(0);
  });

  it("getVerificationUploadAuthSnapshot selects bounty.creatorId and upload authorization rejects the creator", async () => {
    const mock = createPrismaMock();
    mock.on("tree.findUnique", () => ({
      id: "tree-1",
      planterId: "planter-1",
      archivedAt: null,
      localBounty: { creatorId: CREATOR_ID },
      milestones: [],
    }));
    mock.on("user.findUnique", () => ({ trustTier: "SEEDLING" }));

    const stores = createPrismaTreeStores(mock.prisma);
    const snapshot = await stores.lifecycle.getVerificationUploadAuthSnapshot(
      "tree-1",
      CREATOR_ID,
    );

    expect(snapshot).toMatchObject({
      treeId: "tree-1",
      planterId: "planter-1",
      bountyCreatorId: CREATOR_ID,
    });
    expect(argsAt(mock, "tree.findUnique").select).toMatchObject({
      localBounty: { select: { creatorId: true } },
    });
    expect(
      getTreeVerificationUploadAuthorization(snapshot, CREATOR_ID),
    ).toEqual(VERIFICATION_ERROR);
  });

  it("getLocalVerificationContext exposes bountyCreatorId and submitLocalVerification rejects the creator inside the transaction", async () => {
    const contextMock = createPrismaMock();
    contextMock.on("treeMilestone.findUnique", () => ({
      id: "milestone-1",
      treeId: "tree-1",
      stage: "PLANTING",
      status: "OPEN_LOCAL",
      tree: {
        id: "tree-1",
        planterId: "planter-1",
        latitude: 0,
        longitude: 0,
        status: "LISTED",
        archivedAt: null,
        localBounty: { creatorId: CREATOR_ID },
        planter: { username: "planter", referrer: null },
      },
    }));
    contextMock.on("user.findUnique", () => ({
      username: CREATOR.username,
      referrer: null,
      trustTier: "SEEDLING",
    }));
    contextMock.on("milestoneVerification.findUnique", () => null);
    contextMock.on("milestoneVerification.count", () => 0);
    contextMock.on("media.findMany", () => []);
    contextMock.on("media.findFirst", () => null);

    const contextStores = createPrismaTreeStores(contextMock.prisma);
    const context = await contextStores.lifecycle.getLocalVerificationContext(
      "milestone-1",
      CREATOR_ID,
      NOW,
    );
    expect(context).toMatchObject({ bountyCreatorId: CREATOR_ID });
    expect(argsAt(contextMock, "treeMilestone.findUnique").select).toMatchObject(
      {
        tree: {
          select: {
            localBounty: { select: { creatorId: true } },
          },
        },
      },
    );

    const mock = createPrismaMock();
    mock.on("treeMilestone.findUnique", () => ({
      id: "milestone-1",
      treeId: "tree-1",
      stage: "PLANTING",
      status: "OPEN_LOCAL",
      stakeDebited: 3,
      tree: {
        id: "tree-1",
        planterId: "planter-1",
        status: "LISTED",
        isAuthentic: false,
        dateVerified: null,
        localBountyId: "bounty-1",
        localBounty: { mode: "QUICK_PLANTING", creatorId: CREATOR_ID },
        archivedAt: null,
        planter: {
          username: "planter",
          referrer: null,
          points: 10,
          trustTier: "SEEDLING",
          referralActivatedAt: null,
          referralSurvivalBonusAt: null,
        },
      },
    }));
    const stores = createPrismaTreeStores(mock.prisma);
    const result = await stores.lifecycle.submitLocalVerification(
      {
        callerId: CREATOR_ID,
        milestoneId: "milestone-1",
        latitude: 0,
        longitude: 0,
        isAuthentic: true,
        mediaUrl:
          "https://res.cloudinary.com/demo/image/upload/v1/tree-verifications/fresh.jpg",
        mediaHandle: "handle-1",
        capturedLat: 0,
        capturedLng: 0,
        capturedAt: NOW,
        phash: null,
        exifStatus: "STRIPPED",
        exifTakenAt: null,
        exifLat: null,
        exifLng: null,
        distanceMeters: 0,
      },
      NOW,
    );

    expect(result).toEqual(VERIFICATION_ERROR);
    expect(
      argsAt(mock, "treeMilestone.findUnique").select,
    ).toMatchObject({
      tree: {
        select: {
          localBounty: { select: { mode: true, creatorId: true } },
        },
      },
    });
    expect(mock.callsFor("user.findUnique")).toHaveLength(0);
    expect(mock.callsFor("milestoneVerification.create")).toHaveLength(0);
  });

  it("legacy submitVerification selects bounty.creatorId and rejects the creator before debiting", async () => {
    const mock = createPrismaMock();
    mock.on("user.findUnique", () => ({ id: CREATOR_ID, points: 20 }));
    mock.on("tree.findFirst", () => ({
      id: "tree-1",
      code: CODE,
      planterId: "planter-1",
      status: "LISTED",
      archivedAt: null,
      localBounty: { creatorId: CREATOR_ID },
    }));
    mock.on("treeMilestone.count", () => 0);

    const stores = createPrismaTreeStores(mock.prisma);
    const result = await stores.lifecycle.submitVerification(
      {
        callerId: CREATOR_ID,
        treeId: "tree-1",
        code: CODE,
        isAuthentic: true,
      },
      NOW,
    );

    expect(result).toEqual(VERIFICATION_ERROR);
    expect(argsAt(mock, "tree.findFirst").select).toMatchObject({
      localBounty: { select: { creatorId: true } },
    });
    expect(mock.callsFor("user.updateMany")).toHaveLength(0);
    expect(mock.callsFor("treeVerification.create")).toHaveLength(0);
  });

  it("claimNextJuryAssignment filters both honeypot and OPEN_JURY queries by bounty creator and eligibility", async () => {
    function setupJuryClaim(random: number, candidate?: unknown) {
      const mock = createPrismaMock();
      mock.on("user.findUnique", () => ({
        id: CREATOR_ID,
        username: CREATOR.username,
        referrer: null,
        trustTier: "STEWARD",
        stewardSuspendedUntil: null,
        points: 20,
      }));
      mock.on("juryAssignment.count", () => 0);
      mock.on("juryAssignment.findMany", () => []);
      mock.on("juryAssignment.create", () => ({ id: "assignment-1" }));
      mock.on("milestoneVerification.findMany", () => []);
      mock.on("treeMilestone.count", () => (candidate ? 1 : 0));
      mock.on("treeMilestone.findMany", (args) => {
        const status = (
          args as { where?: { status?: unknown } }
        ).where?.status;
        if (status === "OPEN_JURY") {
          return [];
        }
        return candidate ? [candidate] : [];
      });
      return { mock, random };
    }

    const open = setupJuryClaim(0.99);
    const openStores = createPrismaTreeStores(open.mock.prisma);
    const openResult = await openStores.lifecycle.claimNextJuryAssignment(
      { stewardId: CREATOR_ID, random: () => open.random },
      NOW,
    );
    expect(openResult).toEqual({
      ok: false,
      failure: "not_found",
      status: 404,
      message: "No jury assignments available",
    });
    const openCall = argsAt(open.mock, "treeMilestone.findMany");
    expect(
      (openCall.where as { tree: { OR: unknown } }).tree.OR,
    ).toEqual(JURY_CO_BOUNTY_FILTER);
    expect(
      (
        openCall.select as {
          tree: { select: { localBounty: unknown } };
        }
      ).tree.select.localBounty,
    ).toEqual({ select: { creatorId: true } });

    const selfBountyCandidate = {
      id: "milestone-resolved",
      treeId: "tree-1",
      stage: "PLANTING",
      aiSummary: null,
      tree: {
        id: "tree-1",
        planterId: "planter-1",
        latitude: 0,
        longitude: 0,
        localBounty: { creatorId: CREATOR_ID },
        planter: { username: "planter", referrer: null },
      },
      media: [{ url: "https://cdn.example.com/resolved.jpg", exifStatus: "STRIPPED" }],
    };
    const honeypot = setupJuryClaim(0.05, selfBountyCandidate);
    const honeypotStores = createPrismaTreeStores(honeypot.mock.prisma);
    const honeypotResult = await honeypotStores.lifecycle.claimNextJuryAssignment(
      { stewardId: CREATOR_ID, random: () => honeypot.random },
      NOW,
    );
    expect(honeypotResult).toEqual({
      ok: false,
      failure: "not_found",
      status: 404,
      message: "No jury assignments available",
    });
    const honeypotCalls = honeypot.mock.callsFor("treeMilestone.findMany");
    expect(honeypotCalls).toHaveLength(2);
    for (const call of honeypotCalls) {
      const args = call.args as {
        where: { tree: { OR: unknown } };
        select: { tree: { select: { localBounty: unknown } } };
      };
      expect(args.where.tree.OR).toEqual(JURY_CO_BOUNTY_FILTER);
      expect(args.select.tree.select.localBounty).toEqual({
        select: { creatorId: true },
      });
    }
    expect(honeypot.mock.callsFor("juryAssignment.create")).toHaveLength(0);
  });

  it("submitJuryVote selects bounty.creatorId and rejects the creator before debiting", async () => {
    const mock = createPrismaMock();
    mock.on("juryAssignment.findUnique", () => ({
      id: "jury-1",
      stewardId: CREATOR_ID,
      milestoneId: "milestone-1",
      honeypotMilestoneId: null,
      isHoneypot: false,
      status: "ASSIGNED",
      expiresAt: daysFromNow(1),
    }));
    mock.on("user.findUnique", () => ({
      id: CREATOR_ID,
      points: 20,
      trustScore: 95,
      trustTier: "STEWARD",
      accurateVerifications: 10,
      totalVerifications: 10,
      createdAt: daysFromNow(-60),
      stewardSuspendedUntil: null,
    }));
    mock.on("treeMilestone.findUnique", () => ({
      id: "milestone-1",
      treeId: "tree-1",
      stage: "PLANTING",
      status: "OPEN_JURY",
      stakeDebited: 5,
      tree: {
        id: "tree-1",
        planterId: "planter-1",
        status: "LISTED",
        isAuthentic: false,
        dateVerified: null,
        localBountyId: "bounty-1",
        localBounty: { mode: "QUICK_PLANTING", creatorId: CREATOR_ID },
        archivedAt: null,
        planter: {
          points: 10,
          trustTier: "SEEDLING",
          referrer: null,
          referralActivatedAt: null,
          referralSurvivalBonusAt: null,
        },
      },
    }));

    const stores = createPrismaTreeStores(mock.prisma);
    const result = await stores.lifecycle.submitJuryVote(
      {
        stewardId: CREATOR_ID,
        assignmentId: "jury-1",
        isAuthentic: true,
      },
      NOW,
    );

    expect(result).toEqual(VERIFICATION_ERROR);
    expect(argsAt(mock, "treeMilestone.findUnique").select).toMatchObject({
      tree: {
        select: {
          localBounty: { select: { mode: true, creatorId: true } },
        },
      },
    });
    expect(mock.callsFor("user.updateMany")).toHaveLength(0);
    expect(mock.callsFor("milestoneVerification.create")).toHaveLength(0);
  });

  it("submitJuryVote selects honeypot tree.bounty.creatorId and rejects the creator before scoring or awarding shares", async () => {
    const mock = createPrismaMock();
    mock.on("juryAssignment.findUnique", () => ({
      id: "jury-1",
      stewardId: CREATOR_ID,
      milestoneId: null,
      honeypotMilestoneId: "milestone-honeypot",
      isHoneypot: true,
      status: "ASSIGNED",
      expiresAt: daysFromNow(1),
    }));
    mock.on("user.findUnique", () => ({
      id: CREATOR_ID,
      points: 20,
      trustScore: 95,
      trustTier: "STEWARD",
      accurateVerifications: 10,
      totalVerifications: 10,
      createdAt: daysFromNow(-60),
      stewardSuspendedUntil: null,
    }));
    mock.on("treeMilestone.findUnique", () => ({
      id: "milestone-honeypot",
      status: "VERIFIED_AUTHENTIC",
      tree: {
        localBounty: { creatorId: CREATOR_ID },
      },
    }));

    const stores = createPrismaTreeStores(mock.prisma);
    const result = await stores.lifecycle.submitJuryVote(
      {
        stewardId: CREATOR_ID,
        assignmentId: "jury-1",
        isAuthentic: true,
      },
      NOW,
    );

    expect(result).toEqual(VERIFICATION_ERROR);
    expect(argsAt(mock, "treeMilestone.findUnique").select).toMatchObject({
      tree: {
        select: {
          localBounty: { select: { creatorId: true } },
        },
      },
    });
    expect(mock.callsFor("juryAssignment.count")).toHaveLength(0);
    expect(mock.callsFor("user.updateMany")).toHaveLength(0);
    expect(mock.callsFor("juryAssignment.updateMany")).toHaveLength(0);
    expect(mock.callsFor("epochShare.createMany")).toHaveLength(0);
    expect(mock.callsFor("milestoneVerification.create")).toHaveLength(0);
  });
});
