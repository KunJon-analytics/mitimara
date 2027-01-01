import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  requireCaller: vi.fn(),
  harness: null as unknown,
}));

vi.mock("@/lib/auth", () => ({
  requireCaller: mocks.requireCaller,
}));

vi.mock("@/lib/trees", async () => {
  const { createTestTreeHarness } = await import("@/lib/trees/testing");
  const harness = createTestTreeHarness({
    now: new Date("2026-12-21T12:00:00.000Z"),
    seed: {
      users: [
        {
          id: "planter-1",
          username: "planter",
          points: 50,
          policingPoints: 5,
        },
        {
          id: "verifier-1",
          username: "verifier",
          points: 12,
          policingPoints: 5,
          trustScore: 40,
          accurateVerifications: 2,
          totalVerifications: 3,
        },
      ],
    },
  });
  mocks.harness = harness;
  return { treeLifecycle: harness.lifecycle };
});

import { skipNearbyTree } from "@/actions/tree/skip-nearby-tree";
import { queryNearbyTree } from "@/lib/queries/trees";

type Harness = ReturnType<
  typeof import("@/lib/trees/testing").createTestTreeHarness
>;

const getHarness = () => mocks.harness as Harness;

const PLANTER = { id: "planter-1", username: "planter", isAdmin: false };
const VERIFIER = { id: "verifier-1", username: "verifier", isAdmin: false };
const TREE_LATITUDE = 6.524379;
const TREE_LONGITUDE = 3.379206;

function resetHarness() {
  const harness = getHarness();
  harness.stores.users.clear();
  harness.stores.users.set(PLANTER.id, {
    id: PLANTER.id,
    username: PLANTER.username,
    points: 50,
    policingPoints: 5,
  });
  harness.stores.users.set(VERIFIER.id, {
    id: VERIFIER.id,
    username: VERIFIER.username,
    points: 12,
    policingPoints: 5,
    trustScore: 40,
    accurateVerifications: 2,
    totalVerifications: 3,
  });
  harness.stores.trees.clear();
  harness.stores.milestones.clear();
  harness.stores.verifierSkips.clear();
  harness.events.sent.length = 0;
  harness.revalidatedPaths.length = 0;
}

async function seedTree(): Promise<string> {
  const harness = getHarness();
  const created = await harness.lifecycle.createTree(
    { id: PLANTER.id, username: PLANTER.username },
    { latitude: TREE_LATITUDE, longitude: TREE_LONGITUDE },
  );
  if (!created.ok) {
    throw new Error(created.message);
  }
  return created.treeId;
}

function createSkipAwareDb(treeId: string) {
  const harness = getHarness();
  return {
    tree: {
      findUnique: vi.fn(),
      findFirst: vi.fn(),
      findMany: vi.fn(async (args: unknown) => {
        const where = (
          args as {
            where?: {
              AND?: Array<{
                verifierSkips?: { none?: { verifierId?: string } };
              }>;
            };
          }
        ).where;
        const verifierId = where?.AND?.find((clause) => clause.verifierSkips)
          ?.verifierSkips?.none?.verifierId;
        if (!verifierId) {
          return [];
        }
        const skipped = [...harness.stores.verifierSkips.values()].some(
          (skip) => skip.treeId === treeId && skip.verifierId === verifierId,
        );
        if (skipped) {
          return [];
        }
        return [
          {
            id: treeId,
            latitude: TREE_LATITUDE,
            longitude: TREE_LONGITUDE,
            additionalInfo: null,
            localBounty: null,
            mediaEvidence: [],
            milestones: [{ id: "milestone-1", stage: "PLANTING" }],
          },
        ];
      }),
    },
  };
}

describe("skipNearbyTree action", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    resetHarness();
  });

  it("persists a skip, hides the tree from repeat lookup, and leaves Trust Score and points untouched", async () => {
    mocks.requireCaller.mockResolvedValue({ ok: true, caller: VERIFIER });
    const treeId = await seedTree();
    const db = createSkipAwareDb(treeId);

    expect((await queryNearbyTree(db, VERIFIER.id, TREE_LATITUDE, TREE_LONGITUDE))?.id).toBe(
      treeId,
    );

    const before = { ...getHarness().stores.users.get(VERIFIER.id)! };
    const result = await skipNearbyTree({
      accessToken: "token-1",
      treeId,
      reason: "BARRIER",
    });

    expect(result).toMatchObject({ success: true });

    const skips = [...getHarness().stores.verifierSkips.values()];
    expect(skips).toHaveLength(1);
    expect(skips[0]).toMatchObject({
      treeId,
      verifierId: VERIFIER.id,
      reason: "BARRIER",
    });

    expect(
      await queryNearbyTree(db, VERIFIER.id, TREE_LATITUDE, TREE_LONGITUDE),
    ).toBeNull();

    const after = getHarness().stores.users.get(VERIFIER.id)!;
    expect(after.trustScore).toBe(before.trustScore);
    expect(after.points).toBe(before.points);
    expect(after.totalVerifications).toBe(before.totalVerifications);
    expect(after.accurateVerifications).toBe(before.accurateVerifications);
    expect(after.trustTier).toBe(before.trustTier);
  });

  it("is idempotent on repeat skips and defaults the reason to UNREACHABLE", async () => {
    mocks.requireCaller.mockResolvedValue({ ok: true, caller: VERIFIER });
    const treeId = await seedTree();

    const first = await skipNearbyTree({ accessToken: "token-1", treeId });
    expect(first).toMatchObject({ success: true });
    const afterFirst = [...getHarness().stores.verifierSkips.values()];
    expect(afterFirst).toHaveLength(1);
    expect(afterFirst[0]).toMatchObject({
      treeId,
      verifierId: VERIFIER.id,
      reason: "UNREACHABLE",
    });

    const second = await skipNearbyTree({
      accessToken: "token-1",
      treeId,
      reason: "PRIVATE_PROPERTY",
    });
    expect(second).toMatchObject({ success: true });

    const afterSecond = [...getHarness().stores.verifierSkips.values()];
    expect(afterSecond).toHaveLength(1);
    expect(afterSecond[0]).toMatchObject({
      treeId,
      verifierId: VERIFIER.id,
      reason: "PRIVATE_PROPERTY",
    });
  });

  it("preserves the existing reason when a repeat skip omits reason", async () => {
    const harness = getHarness();
    const treeId = await seedTree();

    const first = await harness.lifecycle.skipNearbyTree(VERIFIER, {
      treeId,
      reason: "BARRIER",
    });
    expect(first).toMatchObject({ ok: true });

    const second = await harness.lifecycle.skipNearbyTree(VERIFIER, {
      treeId,
    });
    expect(second).toMatchObject({ ok: true });

    const skips = [...harness.stores.verifierSkips.values()];
    expect(skips).toHaveLength(1);
    expect(skips[0]).toMatchObject({ reason: "BARRIER" });
  });

  it("returns 404 for missing and archived trees without persisting a skip", async () => {
    mocks.requireCaller.mockResolvedValue({ ok: true, caller: VERIFIER });
    const treeId = await seedTree();
    const tree = getHarness().stores.trees.get(treeId)!;
    getHarness().stores.trees.set(treeId, {
      ...tree,
      archivedAt: new Date("2026-12-20T00:00:00.000Z"),
    });

    const archived = await skipNearbyTree({
      accessToken: "token-1",
      treeId,
    });
    expect(archived).toMatchObject({ success: false, status: 404 });

    const missing = await skipNearbyTree({
      accessToken: "token-1",
      treeId: "missing-tree",
    });
    expect(missing).toMatchObject({ success: false, status: 404 });
    expect(getHarness().stores.verifierSkips.size).toBe(0);
  });

  it("rejects unauthenticated callers and invalid params", async () => {
    const treeId = await seedTree();
    mocks.requireCaller.mockResolvedValue({
      ok: false,
      result: { success: false, error: "You must be signed in", status: 401 },
    });

    const unauthenticated = await skipNearbyTree({
      accessToken: "bad-token",
      treeId,
    });
    expect(unauthenticated).toEqual({
      success: false,
      error: "You must be signed in",
      status: 401,
    });
    expect(getHarness().stores.verifierSkips.size).toBe(0);

    const invalid = await skipNearbyTree({
      accessToken: "",
      treeId,
    });
    expect(invalid).toMatchObject({ success: false });
    expect(mocks.requireCaller).toHaveBeenCalledTimes(1);
    expect(getHarness().stores.verifierSkips.size).toBe(0);
  });
});
