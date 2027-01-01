import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  requireCaller: vi.fn(),
  revalidatePath: vi.fn(),
  harness: null as unknown,
}));

vi.mock("@/lib/auth", () => ({
  requireCaller: mocks.requireCaller,
}));

vi.mock("next/cache", () => ({
  revalidatePath: mocks.revalidatePath,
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
          id: "admin-1",
          username: "admin",
          points: 50,
          policingPoints: 5,
        },
        {
          id: "other-1",
          username: "other",
          points: 50,
          policingPoints: 5,
        },
      ],
    },
  });
  mocks.harness = harness;
  return { treeLifecycle: harness.lifecycle };
});

import { createTree } from "@/actions/tree/create-tree";
import { updateTreeLocationPrivacy } from "@/actions/tree/update-tree-location-privacy";
import { indexTreeLocation } from "@/lib/geo/h3";

type Harness = ReturnType<
  typeof import("@/lib/trees/testing").createTestTreeHarness
>;

const getHarness = () => mocks.harness as Harness;

const PLANTER = { id: "planter-1", username: "planter", isAdmin: false };
const ADMIN = { id: "admin-1", username: "admin", isAdmin: true };
const OTHER = { id: "other-1", username: "other", isAdmin: false };

function resetHarness() {
  const harness = getHarness();
  harness.stores.users.clear();
  harness.stores.users.set(PLANTER.id, {
    id: PLANTER.id,
    username: PLANTER.username,
    points: 50,
    policingPoints: 5,
  });
  harness.stores.users.set(ADMIN.id, {
    id: ADMIN.id,
    username: ADMIN.username,
    points: 50,
    policingPoints: 5,
  });
  harness.stores.users.set(OTHER.id, {
    id: OTHER.id,
    username: OTHER.username,
    points: 50,
    policingPoints: 5,
  });
  harness.stores.trees.clear();
  harness.stores.milestones.clear();
  harness.stores.media.clear();
  harness.events.sent.length = 0;
  harness.events.attempted.length = 0;
  harness.revalidatedPaths.length = 0;
}

async function seedTree(
  status: "ESTABLISHED" | "MATURED",
  overrides: { isPublicExactPin?: boolean; archivedAt?: Date | null } = {},
) {
  const harness = getHarness();
  const created = await harness.lifecycle.createTree(
    { id: PLANTER.id, username: PLANTER.username },
    { latitude: 6.6, longitude: 3.4 },
  );
  if (!created.ok) {
    throw new Error(created.message);
  }
  const tree = harness.stores.trees.get(created.treeId);
  if (!tree) {
    throw new Error("Seeded tree missing");
  }
  harness.stores.trees.set(created.treeId, {
    ...tree,
    status,
    isAuthentic: true,
    isPublicExactPin: overrides.isPublicExactPin ?? false,
    archivedAt: overrides.archivedAt ?? null,
  });
  return created.treeId;
}

describe("tree location privacy actions", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    resetHarness();
  });

  it("createTree defaults isPublicExactPin to false and populates h3Res6..h3Res10", async () => {
    mocks.requireCaller.mockResolvedValue({ ok: true, caller: PLANTER });
    const latitude = 6.524379;
    const longitude = 3.379206;

    const result = await createTree({
      accessToken: "token-1",
      latitude,
      longitude,
    });

    expect(result).toEqual({ success: true, treeId: expect.any(String) });
    if (!result.success || !result.treeId) {
      throw new Error("createTree did not return a treeId");
    }

    const created = getHarness().stores.trees.get(result.treeId);
    const expectedH3 = indexTreeLocation(latitude, longitude);
    expect(created).toMatchObject({
      isPublicExactPin: false,
      h3Res6: expectedH3.h3Res6,
      h3Res7: expectedH3.h3Res7,
      h3Res8: expectedH3.h3Res8,
      h3Res9: expectedH3.h3Res9,
      h3Res10: expectedH3.h3Res10,
    });
  });

  it("createTree persists isPublicExactPin true when the planter opts in", async () => {
    mocks.requireCaller.mockResolvedValue({ ok: true, caller: PLANTER });

    const result = await createTree({
      accessToken: "token-1",
      latitude: 6.524379,
      longitude: 3.379206,
      isPublicExactPin: true,
    });

    expect(result).toEqual({ success: true, treeId: expect.any(String) });
    if (!result.success || !result.treeId) {
      throw new Error("createTree did not return a treeId");
    }

    const created = getHarness().stores.trees.get(result.treeId);
    expect(created?.isPublicExactPin).toBe(true);
  });

  it("updateTreeLocationPrivacy lets the planter toggle ESTABLISHED and MATURED trees and revalidates public/app routes", async () => {
    mocks.requireCaller.mockResolvedValue({ ok: true, caller: PLANTER });

    const establishedId = await seedTree("ESTABLISHED");
    const establishedResult = await updateTreeLocationPrivacy({
      accessToken: "token-1",
      treeId: establishedId,
      isPublicExactPin: true,
    });
    expect(establishedResult).toMatchObject({
      success: true,
      isPublicExactPin: true,
    });
    expect(getHarness().stores.trees.get(establishedId)?.isPublicExactPin).toBe(
      true,
    );
    expect(mocks.revalidatePath).toHaveBeenCalledWith("/");
    expect(mocks.revalidatePath).toHaveBeenCalledWith("/trees");
    expect(mocks.revalidatePath).toHaveBeenCalledWith(
      `/trees/${establishedId}`,
    );
    expect(mocks.revalidatePath).toHaveBeenCalledWith(
      `/app/tree/${establishedId}`,
    );

    resetHarness();
    const maturedId = await seedTree("MATURED", { isPublicExactPin: true });
    const maturedResult = await updateTreeLocationPrivacy({
      accessToken: "token-1",
      treeId: maturedId,
      isPublicExactPin: false,
    });
    expect(maturedResult).toMatchObject({
      success: true,
      isPublicExactPin: false,
    });
    expect(getHarness().stores.trees.get(maturedId)?.isPublicExactPin).toBe(
      false,
    );
  });

  it("updateTreeLocationPrivacy lets an Admin toggle another planter's tree", async () => {
    const treeId = await seedTree("ESTABLISHED");
    mocks.requireCaller.mockResolvedValue({ ok: true, caller: ADMIN });

    const result = await updateTreeLocationPrivacy({
      accessToken: "admin-token",
      treeId,
      isPublicExactPin: true,
    });

    expect(result).toMatchObject({
      success: true,
      isPublicExactPin: true,
    });
    expect(getHarness().stores.trees.get(treeId)?.isPublicExactPin).toBe(true);
  });

  it("updateTreeLocationPrivacy rejects other authenticated users with 403 and leaves the tree unchanged", async () => {
    const treeId = await seedTree("ESTABLISHED");
    mocks.requireCaller.mockResolvedValue({ ok: true, caller: OTHER });

    const result = await updateTreeLocationPrivacy({
      accessToken: "other-token",
      treeId,
      isPublicExactPin: true,
    });

    expect(result).toMatchObject({ success: false, status: 403 });
    expect(getHarness().stores.trees.get(treeId)?.isPublicExactPin).toBe(false);
    expect(mocks.revalidatePath).not.toHaveBeenCalled();
  });

  it("updateTreeLocationPrivacy rejects archived and missing trees with 404", async () => {
    mocks.requireCaller.mockResolvedValue({ ok: true, caller: PLANTER });

    const archivedId = await seedTree("ESTABLISHED", {
      archivedAt: new Date("2026-12-20T00:00:00.000Z"),
    });
    const archivedResult = await updateTreeLocationPrivacy({
      accessToken: "token-1",
      treeId: archivedId,
      isPublicExactPin: true,
    });
    expect(archivedResult).toMatchObject({ success: false, status: 404 });
    expect(
      getHarness().stores.trees.get(archivedId)?.isPublicExactPin,
    ).toBe(false);

    const missingResult = await updateTreeLocationPrivacy({
      accessToken: "token-1",
      treeId: "missing-tree",
      isPublicExactPin: true,
    });
    expect(missingResult).toMatchObject({ success: false, status: 404 });
    expect(mocks.revalidatePath).not.toHaveBeenCalled();
  });
});
