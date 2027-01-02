import type { NextRequest } from "next/server";
import { latLngToCell } from "h3-js";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  caller: {
    id: "adopter-1",
    uid: "uid-adopter",
    username: "adopter",
    points: 10,
    policingPoints: 0,
    isAdmin: false,
  },
  treeFindUnique: vi.fn(),
  treeAdoptionCreate: vi.fn(),
  hexAdoptionCreate: vi.fn(),
}));

vi.mock("../../../../lib/prisma", () => {
  const prisma = {
    tree: { findUnique: mocks.treeFindUnique },
    treeAdoption: { create: mocks.treeAdoptionCreate },
    hexAdoption: { create: mocks.hexAdoptionCreate },
  };
  return { default: prisma, prisma };
});

vi.mock("@/lib/auth", () => ({
  withCaller:
    (
      handler: (
        request: NextRequest,
        caller: typeof mocks.caller,
        context: unknown,
      ) => Promise<Response>,
    ) =>
    async (request: NextRequest, context?: unknown) => {
      const auth = request.headers.get("authorization");
      if (!auth || !/^Bearer\s+\S+$/i.test(auth.trim())) {
        return Response.json(
          { error: "Authentication required" },
          { status: 401 },
        );
      }
      return handler(request, mocks.caller, context);
    },
}));

import { POST as postHex } from "../hex/route";
import { POST as postTree } from "../tree/route";

const VALID_RES8 = latLngToCell(0, 0, 8);
const INVALID_RES7 = latLngToCell(0, 0, 7);

function makeTree(overrides: Record<string, unknown> = {}) {
  return {
    id: "tree-1",
    planterId: "planter-1",
    status: "ESTABLISHED",
    isAuthentic: true,
    archivedAt: null,
    milestones: [{ stage: "PLANTING", status: "VERIFIED_AUTHENTIC" }],
    ...overrides,
  };
}

function treeRequest(body: unknown, withAuth = true) {
  const headers: Record<string, string> = {
    "content-type": "application/json",
  };
  if (withAuth) headers.authorization = "Bearer token-1";
  return new Request("https://app.example/api/adoptions/tree", {
    method: "POST",
    headers,
    body: JSON.stringify(body),
  }) as unknown as NextRequest;
}

function hexRequest(body: unknown, withAuth = true) {
  const headers: Record<string, string> = {
    "content-type": "application/json",
  };
  if (withAuth) headers.authorization = "Bearer token-1";
  return new Request("https://app.example/api/adoptions/hex", {
    method: "POST",
    headers,
    body: JSON.stringify(body),
  }) as unknown as NextRequest;
}

describe("POST /api/adoptions/tree", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("creates a valid pending tree adoption draft", async () => {
    mocks.treeFindUnique.mockResolvedValueOnce(makeTree());
    mocks.treeAdoptionCreate.mockResolvedValueOnce({ id: "adoption-1" });

    const response = await postTree(
      treeRequest({ treeId: "tree-1", amountPi: 2, dedication: "For Mom" }),
      {},
    );

    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body).toMatchObject({
      adoptionId: "adoption-1",
      amountPi: 2,
      metadata: { type: "ADOPT_TREE", purpose: "adoption-1" },
    });
    expect(body.potSharePi).toBeCloseTo(0.2, 7);
    expect(body.escrowSharePi).toBeCloseTo(1.8, 7);
    expect(mocks.treeAdoptionCreate).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          adopterUserId: "adopter-1",
          treeId: "tree-1",
          amountPi: 2,
          status: "PENDING",
        }),
      }),
    );
  });

  it("rejects self-adoption with 403 without persisting an adoption", async () => {
    mocks.treeFindUnique.mockResolvedValueOnce(
      makeTree({ planterId: mocks.caller.id }),
    );

    const response = await postTree(
      treeRequest({ treeId: "tree-1", amountPi: 2 }),
      {},
    );

    expect(response.status).toBe(403);
    await expect(response.json()).resolves.toMatchObject({
      code: "self_adoption",
      error: "You cannot adopt a tree you planted",
    });
    expect(mocks.treeAdoptionCreate).not.toHaveBeenCalled();
  });

  it("rejects unauthenticated requests with 401 before loading the tree", async () => {
    const response = await postTree(
      treeRequest({ treeId: "tree-1", amountPi: 2 }, false),
      {},
    );

    expect(response.status).toBe(401);
    expect(mocks.treeFindUnique).not.toHaveBeenCalled();
    expect(mocks.treeAdoptionCreate).not.toHaveBeenCalled();
  });
});

describe("POST /api/adoptions/hex", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("creates a valid Res-8 hex adoption draft", async () => {
    mocks.hexAdoptionCreate.mockResolvedValueOnce({ id: "hex-adoption-1" });

    const response = await postHex(
      hexRequest({ h3Res8: VALID_RES8, amountPi: 10 }),
      {},
    );

    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual({
      adoptionId: "hex-adoption-1",
      amountPi: 10,
      metadata: { type: "ADOPT_HEX", purpose: "hex-adoption-1" },
    });
    expect(mocks.hexAdoptionCreate).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          adopterUserId: "adopter-1",
          h3Res8: VALID_RES8,
          amountPi: 10,
          status: "PENDING",
          badgeActive: false,
        }),
      }),
    );
  });

  it("rejects a non-Res-8 H3 cell with 400 without persisting an adoption", async () => {
    const response = await postHex(
      hexRequest({ h3Res8: INVALID_RES7, amountPi: 10 }),
      {},
    );

    expect(response.status).toBe(400);
    await expect(response.json()).resolves.toMatchObject({
      code: "invalid_h3_cell",
    });
    expect(mocks.hexAdoptionCreate).not.toHaveBeenCalled();
  });
});
