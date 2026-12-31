
import { describe, expect, it, vi } from "vitest";

import { buildTreeEventId } from "@/lib/trees/rules";
import { createTestTreeHarness } from "@/lib/trees/testing";
import type { TreeEvent } from "@/lib/trees/types";

import {
  NOW,
  OUTSIDER,
  PLANTER,
  daysFromNow,
  eventsNamed,
  makeBounty,
  makeTree,
  makeUser,
} from "./fixtures";

describe("TreeLifecycle.createTree", () => {
  it("debits 5 points atomically, returns the exact new treeId, emits the planted event, and revalidates /app", async () => {
    const harness = createTestTreeHarness({
      now: NOW,
      seed: {
        users: [makeUser({ points: 12 })],
        trees: [
          makeTree({ id: "tree-older-1" }),
          makeTree({ id: "tree-older-2" }),
        ],
      },
    });

    const result = await harness.lifecycle.createTree(PLANTER, {
      latitude: 4.5,
      longitude: 5.5,
    });

    expect(result.ok).toBe(true);
    if (!result.ok) return;

    expect(result.treeId).not.toBe("tree-older-1");
    expect(result.treeId).not.toBe("tree-older-2");

    const snapshot = harness.stores.snapshot();
    const created = snapshot.trees.find(
      (tree) => tree.id === result.treeId,
    );
    expect(created).toMatchObject({
      id: result.treeId,
      planterId: PLANTER.id,
      latitude: 4.5,
      longitude: 5.5,
      status: "PLANTED",
      archivedAt: null,
    });
    expect(snapshot.users.find((user) => user.id === PLANTER.id)?.points).toBe(
      7,
    );

    expect(harness.events.sent).toEqual([
      {
        id: buildTreeEventId.treePlanted(result.treeId),
        name: "tree/tree.planted",
        data: { treeId: result.treeId },
      },
    ]);
    expect(harness.revalidatedPaths).toEqual(["/app"]);
  });

  it("persists the countryCode resolved by the geocoder", async () => {
    const reverseCountryCode = vi.fn(async () => "KE");
    const harness = createTestTreeHarness({
      now: NOW,
      seed: { users: [makeUser({ points: 10 })] },
      geocoder: { reverse: async () => null, reverseCountryCode },
    });

    const result = await harness.lifecycle.createTree(PLANTER, {
      latitude: -1.2921,
      longitude: 36.8219,
    });

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const created = harness.stores.trees.get(result.treeId);
    expect(created?.countryCode).toBe("KE");
    expect(reverseCountryCode).toHaveBeenCalledWith({
      latitude: -1.2921,
      longitude: 36.8219,
    });
  });

  it("still creates the tree with countryCode null when reverseCountryCode rejects", async () => {
    const harness = createTestTreeHarness({
      now: NOW,
      seed: { users: [makeUser({ points: 10 })] },
      geocoder: {
        reverse: async () => null,
        reverseCountryCode: async () => {
          throw new Error("locationiq timeout");
        },
      },
    });

    const result = await harness.lifecycle.createTree(PLANTER, {
      latitude: 1,
      longitude: 2,
    });

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const created = harness.stores.trees.get(result.treeId);
    expect(created?.countryCode).toBeNull();
    expect(harness.stores.users.get(PLANTER.id)?.points).toBe(5);
  });

  it("emits a deduplicated tree/tree.planted event ID through the recording event port", async () => {
    const harness = createTestTreeHarness({
      now: NOW,
      seed: { users: [makeUser({ points: 10 })] },
    });

    const result = await harness.lifecycle.createTree(PLANTER, {
      latitude: 1,
      longitude: 2,
    });
    expect(result.ok).toBe(true);
    if (!result.ok) return;

    const event: TreeEvent = {
      id: buildTreeEventId.treePlanted(result.treeId),
      name: "tree/tree.planted",
      data: { treeId: result.treeId },
    };
    await harness.events.send(event);
    await harness.events.send(event);

    expect(harness.events.sent).toHaveLength(1);
    expect(harness.events.attempted).toHaveLength(3);
  });

  it("accepts an active, funded local bounty within radius and links the tree", async () => {
    const harness = createTestTreeHarness({
      now: NOW,
      seed: {
        users: [makeUser({ points: 10 })],
        localBounties: [makeBounty()],
      },
    });

    const result = await harness.lifecycle.createTree(PLANTER, {
      latitude: 1.51,
      longitude: 2.51,
      localBountyId: "bounty-1",
    });

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const created = harness.stores.trees.get(result.treeId);
    expect(created?.localBountyId).toBe("bounty-1");
    expect(harness.stores.users.get(PLANTER.id)?.points).toBe(5);
  });

  it.each([
    ["unfunded bounty", { paymentId: null }],
    ["not-yet-started bounty", { startDate: daysFromNow(1) }],
    ["expired bounty", { endDate: daysFromNow(-1) }],
    ["bounty far outside radius", { radius: 1 }],
  ] as const)(
    "rejects an ineligible local bounty: %s",
    async (_label, bountyOverrides) => {
      const harness = createTestTreeHarness({
        now: NOW,
        seed: {
          users: [makeUser({ points: 10 })],
          localBounties: [makeBounty(bountyOverrides)],
        },
      });

      const result = await harness.lifecycle.createTree(PLANTER, {
        latitude: 40,
        longitude: 50,
        localBountyId: "bounty-1",
      });

      expect(result).toMatchObject({
        ok: false,
        failure: "bounty_not_eligible",
        status: 400,
      });
      expect(harness.stores.users.get(PLANTER.id)?.points).toBe(10);
      expect(harness.stores.trees.size).toBe(0);
      expect(harness.events.sent).toEqual([]);
      expect(harness.revalidatedPaths).toEqual([]);
    },
  );

  it("rejects insufficient points without emitting or revalidating", async () => {
    const harness = createTestTreeHarness({
      now: NOW,
      seed: { users: [makeUser({ points: 4 })] },
    });

    const result = await harness.lifecycle.createTree(PLANTER, {
      latitude: 1,
      longitude: 2,
    });

    expect(result).toMatchObject({
      ok: false,
      failure: "insufficient_points",
      status: 400,
    });
    expect(harness.stores.users.get(PLANTER.id)?.points).toBe(4);
    expect(harness.stores.trees.size).toBe(0);
    expect(harness.events.sent).toEqual([]);
    expect(harness.events.attempted).toEqual([]);
    expect(harness.revalidatedPaths).toEqual([]);
  });
});

describe("TreeLifecycle.editTreeInfo", () => {
  it("enforces planter ownership, archivedAt: null, and editable statuses", async () => {
    const ownerHarness = createTestTreeHarness({
      now: NOW,
      seed: {
        users: [makeUser(), makeUser({ id: OUTSIDER.id, username: OUTSIDER.username })],
        trees: [makeTree()],
      },
    });

    expect(
      await ownerHarness.lifecycle.editTreeInfo(OUTSIDER, {
        treeId: "tree-1",
        additionalInfo: "Nope",
      }),
    ).toMatchObject({ ok: false, failure: "forbidden", status: 403 });
    expect(ownerHarness.events.sent).toEqual([]);

    const archivedHarness = createTestTreeHarness({
      now: NOW,
      seed: {
        users: [makeUser()],
        trees: [makeTree({ archivedAt: NOW })],
      },
    });
    expect(
      await archivedHarness.lifecycle.editTreeInfo(PLANTER, {
        treeId: "tree-1",
        additionalInfo: "Nope",
      }),
    ).toMatchObject({ ok: false, failure: "tree_not_editable", status: 409 });
    expect(archivedHarness.events.sent).toEqual([]);

    for (const status of [
      "VERIFYING",
      "VERIFIED",
      "PLANTERS_PAID",
      "VERIFIERS_PAID",
      "MATURED",
    ] as const) {
      const harness = createTestTreeHarness({
        now: NOW,
        seed: {
          users: [makeUser()],
          trees: [makeTree({ status })],
        },
      });
      expect(
        await harness.lifecycle.editTreeInfo(PLANTER, {
          treeId: "tree-1",
          additionalInfo: "Nope",
        }),
      ).toMatchObject({
        ok: false,
        failure: "tree_not_editable",
        status: 409,
      });
      expect(harness.events.sent).toEqual([]);
    }
  });

  it("allows PLANTED and LISTED trees and returns not_found for missing trees", async () => {
    for (const status of ["PLANTED", "LISTED"] as const) {
      const harness = createTestTreeHarness({
        now: NOW,
        seed: {
          users: [makeUser()],
          trees: [makeTree({ status })],
        },
      });
      const result = await harness.lifecycle.editTreeInfo(PLANTER, {
        treeId: "tree-1",
        additionalInfo: `Updated ${status}`,
      });
      expect(result).toEqual({ ok: true, treeId: "tree-1" });
      expect(harness.stores.trees.get("tree-1")?.additionalInfo).toBe(
        `Updated ${status}`,
      );
    }

    const missingHarness = createTestTreeHarness({
      now: NOW,
      seed: { users: [makeUser()] },
    });
    expect(
      await missingHarness.lifecycle.editTreeInfo(PLANTER, {
        treeId: "missing",
        additionalInfo: "x",
      }),
    ).toMatchObject({ ok: false, failure: "not_found", status: 404 });
  });

  it("emits two distinct tree/info.updated event IDs for sequential edits with distinct updatedAt", async () => {
    const harness = createTestTreeHarness({
      now: NOW,
      seed: {
        users: [makeUser()],
        trees: [makeTree({ status: "LISTED" })],
      },
    });

    const firstAt = new Date(NOW.getTime());
    const secondAt = new Date(NOW.getTime() + 60_000);

    harness.setNow(firstAt);
    const first = await harness.lifecycle.editTreeInfo(PLANTER, {
      treeId: "tree-1",
      additionalInfo: "First edit",
    });
    expect(first).toEqual({ ok: true, treeId: "tree-1" });

    harness.setNow(secondAt);
    const second = await harness.lifecycle.editTreeInfo(PLANTER, {
      treeId: "tree-1",
      additionalInfo: "Second edit",
    });
    expect(second).toEqual({ ok: true, treeId: "tree-1" });

    const infoEvents = eventsNamed(harness.events.sent, "tree/info.updated");
    expect(infoEvents).toHaveLength(2);
    expect(infoEvents[0]?.id).toBe(
      buildTreeEventId.infoUpdated("tree-1", firstAt),
    );
    expect(infoEvents[1]?.id).toBe(
      buildTreeEventId.infoUpdated("tree-1", secondAt),
    );
    expect(infoEvents[0]?.id).not.toBe(infoEvents[1]?.id);
    expect(harness.stores.trees.get("tree-1")?.additionalInfo).toBe(
      "Second edit",
    );
    expect(harness.revalidatedPaths).toEqual(["/app", "/app"]);
  });
});
