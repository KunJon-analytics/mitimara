import { vi } from "vitest";

export function createFakeDb() {
  return {
    tree: {
      findMany: vi.fn(),
      findUnique: vi.fn(),
      findFirst: vi.fn(),
      count: vi.fn(),
    },
    treeVerification: {
      findFirst: vi.fn(),
      count: vi.fn(),
    },
    localBounty: {
      findUnique: vi.fn(),
      findFirst: vi.fn(),
      findMany: vi.fn(),
    },
    user: {
      findUnique: vi.fn(),
      findFirst: vi.fn(),
      findMany: vi.fn(),
      count: vi.fn(),
      groupBy: vi.fn(),
    },
    pot: {
      findMany: vi.fn(),
    },
    pointsForPiExchange: {
      findUnique: vi.fn(),
    },
    payment: {
      findFirst: vi.fn(),
      findMany: vi.fn(),
    },
    epochPayoutClaim: {
      aggregate: vi.fn(),
    },
    participantReward: {
      findUnique: vi.fn(),
    },
    treeRecommendation: {
      findUnique: vi.fn(),
    },
    treeReport: {
      findUnique: vi.fn(),
    },
  };
}

export function lastArgs(mock: ReturnType<typeof vi.fn>) {
  return mock.mock.calls[mock.mock.calls.length - 1][0];
}
