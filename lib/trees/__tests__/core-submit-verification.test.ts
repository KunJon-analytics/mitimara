
import { describe, expect, it } from "vitest";

import { buildTreeEventId } from "@/lib/trees/rules";
import { createTestTreeHarness } from "@/lib/trees/testing";

import {
  CODE,
  NOW,
  PLANTER,
  SUFFIX,
  VERIFIER,
  makeMedia,
  makeTree,
  makeUser,
  makeVerification,
} from "./fixtures";

describe("TreeLifecycle.submitVerification", () => {
  it("debits 3 points atomically, records the verification, transitions to VERIFYING, and emits verification.added", async () => {
    const harness = createTestTreeHarness({
      now: NOW,
      seed: {
        users: [
          makeUser(),
          makeUser({ id: VERIFIER.id, username: VERIFIER.username, points: 10 }),
        ],
        trees: [makeTree({ status: "LISTED", code: CODE })],
      },
    });

    const result = await harness.lifecycle.submitVerification(VERIFIER, {
      treeId: "tree-1",
      code: SUFFIX,
      isAuthentic: true,
      additionalInfo: "Looks good",
    });

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.treeStatus).toBe("VERIFYING");

    const snapshot = harness.stores.snapshot();
    expect(
      snapshot.users.find((user) => user.id === VERIFIER.id)?.points,
    ).toBe(7);
    expect(
      snapshot.verifications.find(
        (verification) => verification.id === result.verificationId,
      ),
    ).toMatchObject({
      treeId: "tree-1",
      verifierId: VERIFIER.id,
      treeIsAuthentic: true,
      additionalInfo: "Looks good",
      rewardClaimed: false,
    });
    expect(snapshot.trees.find((tree) => tree.id === "tree-1")?.status).toBe(
      "VERIFYING",
    );

    expect(harness.events.sent).toEqual([
      {
        id: buildTreeEventId.verificationAdded(result.verificationId),
        name: "tree/verification.added",
        data: { verificationId: result.verificationId },
      },
    ]);
    expect(harness.revalidatedPaths).toEqual(["/app"]);
  });

  it("rejects 1-5 character suffixes with wrong_tree_code without debiting or emitting", async () => {
    for (const badCode of ["a", "ab", "abc", "4abc", "74abc", "6174abc"]) {
      const harness = createTestTreeHarness({
        now: NOW,
        seed: {
          users: [
            makeUser(),
            makeUser({
              id: VERIFIER.id,
              username: VERIFIER.username,
              points: 10,
            }),
          ],
          trees: [makeTree({ status: "LISTED", code: CODE })],
        },
      });

      const result = await harness.lifecycle.submitVerification(VERIFIER, {
        treeId: "tree-1",
        code: badCode,
        isAuthentic: true,
      });

      expect(result, badCode).toMatchObject({
        ok: false,
        failure: "wrong_tree_code",
        status: 400,
      });
      expect(harness.stores.users.get(VERIFIER.id)?.points).toBe(10);
      expect(harness.stores.verifications.size).toBe(0);
      expect(harness.events.sent).toEqual([]);
    }
  });

  it("accepts the trimmed case-insensitive full UUID and six-character suffix", async () => {
    for (const validCode of [CODE.toUpperCase(), `  ${SUFFIX.toUpperCase()}  `]) {
      const harness = createTestTreeHarness({
        now: NOW,
        seed: {
          users: [
            makeUser(),
            makeUser({
              id: VERIFIER.id,
              username: VERIFIER.username,
              points: 10,
            }),
          ],
          trees: [makeTree({ status: "LISTED", code: CODE })],
        },
      });
      const result = await harness.lifecycle.submitVerification(VERIFIER, {
        treeId: "tree-1",
        code: validCode,
        isAuthentic: false,
      });
      expect(result.ok, validCode).toBe(true);
    }
  });

  it("rejects self-verification, duplicate verifier, archived trees, and closed trees", async () => {
    const selfHarness = createTestTreeHarness({
      now: NOW,
      seed: {
        users: [makeUser({ points: 10 })],
        trees: [makeTree({ status: "LISTED", code: CODE })],
      },
    });
    expect(
      await selfHarness.lifecycle.submitVerification(PLANTER, {
        treeId: "tree-1",
        code: SUFFIX,
        isAuthentic: true,
      }),
    ).toMatchObject({ ok: false, failure: "self_verification", status: 403 });
    expect(selfHarness.stores.users.get(PLANTER.id)?.points).toBe(10);
    expect(selfHarness.events.sent).toEqual([]);

    const duplicateHarness = createTestTreeHarness({
      now: NOW,
      seed: {
        users: [
          makeUser(),
          makeUser({
            id: VERIFIER.id,
            username: VERIFIER.username,
            points: 10,
          }),
        ],
        trees: [makeTree({ status: "VERIFYING", code: CODE })],
        verifications: [
          makeVerification({
            treeId: "tree-1",
            verifierId: VERIFIER.id,
          }),
        ],
      },
    });
    expect(
      await duplicateHarness.lifecycle.submitVerification(VERIFIER, {
        treeId: "tree-1",
        code: SUFFIX,
        isAuthentic: true,
      }),
    ).toMatchObject({ ok: false, failure: "already_verified", status: 409 });
    expect(duplicateHarness.stores.users.get(VERIFIER.id)?.points).toBe(10);

    const archivedHarness = createTestTreeHarness({
      now: NOW,
      seed: {
        users: [
          makeUser(),
          makeUser({
            id: VERIFIER.id,
            username: VERIFIER.username,
            points: 10,
          }),
        ],
        trees: [
          makeTree({ status: "LISTED", code: CODE, archivedAt: NOW }),
        ],
      },
    });
    expect(
      await archivedHarness.lifecycle.submitVerification(VERIFIER, {
        treeId: "tree-1",
        code: SUFFIX,
        isAuthentic: true,
      }),
    ).toMatchObject({ ok: false, failure: "not_found", status: 404 });
    expect(archivedHarness.stores.users.get(VERIFIER.id)?.points).toBe(10);

    for (const status of ["VERIFIED", "MATURED"] as const) {
      const closedHarness = createTestTreeHarness({
        now: NOW,
        seed: {
          users: [
            makeUser(),
            makeUser({
              id: VERIFIER.id,
              username: VERIFIER.username,
              points: 10,
            }),
          ],
          trees: [makeTree({ status, code: CODE })],
        },
      });
      expect(
        await closedHarness.lifecycle.submitVerification(VERIFIER, {
          treeId: "tree-1",
          code: SUFFIX,
          isAuthentic: true,
        }),
      ).toMatchObject({
        ok: false,
        failure: "verification_closed",
        status: 409,
      });
      expect(closedHarness.events.sent).toEqual([]);
    }
  });

  it("rejects insufficient verifier points without debiting or emitting", async () => {
    const harness = createTestTreeHarness({
      now: NOW,
      seed: {
        users: [
          makeUser(),
          makeUser({
            id: VERIFIER.id,
            username: VERIFIER.username,
            points: 2,
          }),
        ],
        trees: [makeTree({ status: "LISTED", code: CODE })],
      },
    });

    expect(
      await harness.lifecycle.submitVerification(VERIFIER, {
        treeId: "tree-1",
        code: SUFFIX,
        isAuthentic: true,
      }),
    ).toMatchObject({ ok: false, failure: "insufficient_points", status: 400 });
    expect(harness.stores.users.get(VERIFIER.id)?.points).toBe(2);
    expect(harness.stores.verifications.size).toBe(0);
    expect(harness.events.sent).toEqual([]);
  });

  it("retries injected P2034 conflicts and applies the debit once", async () => {
    const harness = createTestTreeHarness({
      now: NOW,
      seed: {
        users: [
          makeUser(),
          makeUser({
            id: VERIFIER.id,
            username: VERIFIER.username,
            points: 10,
          }),
        ],
        trees: [makeTree({ status: "LISTED", code: CODE })],
      },
    });

    harness.stores.failNextWithP2034();

    const result = await harness.lifecycle.submitVerification(VERIFIER, {
      treeId: "tree-1",
      code: SUFFIX,
      isAuthentic: true,
    });

    expect(result.ok).toBe(true);
    expect(harness.stores.stats).toEqual({
      p2034Injected: 1,
      p2034Retries: 1,
    });
    expect(harness.stores.users.get(VERIFIER.id)?.points).toBe(7);
    expect(harness.stores.verifications.size).toBe(1);
    expect(harness.events.sent).toHaveLength(1);
  });

  it("rolls back the debit and tree status when the optional verification Media.url is duplicated", async () => {
    const harness = createTestTreeHarness({
      now: NOW,
      seed: {
        users: [
          makeUser(),
          makeUser({
            id: VERIFIER.id,
            username: VERIFIER.username,
            points: 10,
          }),
        ],
        trees: [makeTree({ status: "LISTED", code: CODE })],
        media: [
          makeMedia({
            id: "existing-media",
            url: "https://cdn.example.com/dup.jpg",
            treeId: "tree-1",
          }),
        ],
      },
    });

    const result = await harness.lifecycle.submitVerification(VERIFIER, {
      treeId: "tree-1",
      code: SUFFIX,
      isAuthentic: true,
      type: "IMAGE",
      url: "https://cdn.example.com/dup.jpg",
    });

    expect(result).toMatchObject({
      ok: false,
      failure: "duplicate_evidence",
      status: 409,
    });
    expect(harness.stores.users.get(VERIFIER.id)?.points).toBe(10);
    expect(harness.stores.trees.get("tree-1")?.status).toBe("LISTED");
    expect(harness.stores.verifications.size).toBe(0);
    expect(harness.stores.media.size).toBe(1);
    expect(harness.events.sent).toEqual([]);
    expect(harness.revalidatedPaths).toEqual([]);
  });

  it("creates optional verification media and emits both added and completed events on quorum completion", async () => {
    const harness = createTestTreeHarness({
      now: NOW,
      seed: {
        users: [
          makeUser(),
          makeUser({
            id: VERIFIER.id,
            username: VERIFIER.username,
            points: 10,
          }),
        ],
        trees: [makeTree({ status: "VERIFYING", code: CODE })],
        verifications: [
          makeVerification({
            id: "verification-existing",
            treeId: "tree-1",
            verifierId: "verifier-0",
            treeIsAuthentic: true,
          }),
        ],
      },
    });

    const result = await harness.lifecycle.submitVerification(VERIFIER, {
      treeId: "tree-1",
      code: SUFFIX,
      isAuthentic: true,
      type: "IMAGE",
      url: "https://cdn.example.com/verification.jpg",
    });

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.treeStatus).toBe("VERIFIED");

    const tree = harness.stores.trees.get("tree-1");
    expect(tree).toMatchObject({
      status: "VERIFIED",
      isAuthentic: true,
      dateVerified: NOW,
    });
    expect(harness.stores.users.get(VERIFIER.id)?.points).toBe(7);

    const createdMedia = [...harness.stores.media.values()].find(
      (media) => media.url === "https://cdn.example.com/verification.jpg",
    );
    expect(createdMedia).toMatchObject({
      type: "IMAGE",
      treeVerificationId: result.verificationId,
      treeId: null,
    });

    expect(harness.events.sent.map((event) => event.name)).toEqual([
      "tree/verification.added",
      "tree/verification.completed",
    ]);
    expect(harness.events.sent[0]).toMatchObject({
      id: buildTreeEventId.verificationAdded(result.verificationId),
      data: { verificationId: result.verificationId },
    });
    expect(harness.events.sent[1]).toMatchObject({
      id: buildTreeEventId.verificationCompleted("tree-1"),
      data: { treeId: "tree-1" },
    });
  });
});
