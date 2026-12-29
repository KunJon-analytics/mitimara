import { simulateReadableStream } from "ai";
import { MockLanguageModelV4 } from "ai/test";

import { MAX_PENDING_TREE_RECOMMENDATIONS } from "../rules";
import type {
  TreeRecommendationDebitKind,
  TreeRecommendationFields,
  TreeRecommendationRow,
  TreeRecommendationStatus,
  TreeRecommendationStore,
} from "../types";

export const DEFAULT_TEST_RECOMMENDATION: TreeRecommendationFields = {
  commonName: "Mango",
  scientificName: "Mangifera indica",
  description: "A tropical fruit tree.",
  plantingSeason: "Rainy season",
  plantingDepth: "50 cm",
  spacing: "8 meters",
  wateringNeeds: "Regular watering while young",
  sunlightNeeds: "Full sun",
  soilRequirements: "Well-drained loam",
  growthRate: "Fast",
  matureHeight: "20 meters",
  matureWidth: "15 meters",
  recommendedClimate: "Tropical",
  nativeToRegion: true,
  indigenousUses: "Fruit and shade",
  carbonSequestration: "High",
  wildlifeValue: "Birds and insects",
  otherBenefits: "Food security",
  recommendationReason: "Thrives in the local climate.",
};

const MOCK_USAGE = {
  inputTokens: {
    total: 10,
    noCache: 10,
    cacheRead: undefined,
    cacheWrite: undefined,
  },
  outputTokens: {
    total: 20,
    text: 20,
    reasoning: undefined,
  },
};

const TEXT_PART_ID = "text-1";

export function createMockStreamingTextModel(
  text: string | readonly string[],
): MockLanguageModelV4 {
  const deltas = typeof text === "string" ? [text] : [...text];

  return new MockLanguageModelV4({
    doStream: async () => ({
      stream: simulateReadableStream({
        chunks: [
          { type: "text-start", id: TEXT_PART_ID },
          ...deltas.map((delta) => ({
            type: "text-delta" as const,
            id: TEXT_PART_ID,
            delta,
          })),
          { type: "text-end", id: TEXT_PART_ID },
          {
            type: "finish",
            finishReason: { unified: "stop", raw: undefined },
            logprobs: undefined,
            usage: MOCK_USAGE,
          },
        ],
      }),
    }),
  });
}

export function createMockStructuredOutputModel(
  output: unknown,
): MockLanguageModelV4 {
  const text =
    typeof output === "string" ? output : JSON.stringify(output);

  return new MockLanguageModelV4({
    doGenerate: async () => ({
      content: [{ type: "text", text }],
      finishReason: { unified: "stop", raw: undefined },
      usage: MOCK_USAGE,
      warnings: [],
    }),
  });
}

export function createMockFailingModel(
  error: unknown = new Error("Mock model failure"),
): MockLanguageModelV4 {
  return new MockLanguageModelV4({
    doGenerate: async () => {
      throw error;
    },
    doStream: async () => {
      throw error;
    },
  });
}

export type InMemoryTreeRecommendationRow = {
  id: string;
  requestId: string;
  userId: string;
  status: TreeRecommendationStatus;
  latitude: number;
  longitude: number;
  error: string | null;
  fields: TreeRecommendationFields | null;
  imageUrl: string | null;
  debitKind: TreeRecommendationDebitKind | null;
  pointsDebited: number | null;
  recommendedAt: Date;
};

export type InMemoryTreeStoreMethod =
  | "getByRequestId"
  | "createPendingWithDebit"
  | "complete"
  | "failAndRefund"
  | "listStalePendingRequestIds";

type FailNextFn = {
  (method: InMemoryTreeStoreMethod, error?: unknown): void;
  (error?: unknown): void;
};

export type InMemoryTreeRecommendationStore = TreeRecommendationStore & {
  readonly balances: Map<string, number>;
  readonly rows: Map<string, InMemoryTreeRecommendationRow>;
  readonly freeRecBalances: Map<string, number>;
  readonly supporterUntil: Map<string, Date | null>;
  debitCount: number;
  freeDebitCount: number;
  insufficientDebitCount: number;
  completeCount: number;
  failRefundCount: number;
  freeRefundCount: number;
  refundedTotal: number;
  failNext: FailNextFn;
  setBalance(userId: string, points: number): void;
  getBalance(userId: string): number;
  setSupporter(userId: string, until: Date | null): void;
  setFreeAiRecs(userId: string, remaining: number): void;
  getFreeAiRecs(userId: string): number;
  seedRow(
    input: Readonly<{
      requestId: string;
      status: TreeRecommendationStatus;
      latitude: number;
      longitude: number;
      userId?: string;
      error?: string | null;
      id?: string;
      fields?: TreeRecommendationFields | null;
      imageUrl?: string | null;
      debitKind?: TreeRecommendationDebitKind | null;
      pointsDebited?: number | null;
      recommendedAt?: Date;
    }>,
  ): InMemoryTreeRecommendationRow;
  seedPending(
    input: Readonly<{
      requestId: string;
      userId: string;
      latitude: number;
      longitude: number;
      debitKind?: TreeRecommendationDebitKind | null;
      pointsDebited?: number | null;
      recommendedAt?: Date;
    }>,
  ): InMemoryTreeRecommendationRow;
};

const TREE_STORE_METHODS = new Set<string>([
  "getByRequestId",
  "createPendingWithDebit",
  "complete",
  "failAndRefund",
  "listStalePendingRequestIds",
]);

function isTreeStoreMethod(value: unknown): value is InMemoryTreeStoreMethod {
  return typeof value === "string" && TREE_STORE_METHODS.has(value);
}

export function createInMemoryTreeRecommendationStore(
  options: Readonly<{
    timeline?: string[];
    now?: () => Date;
  }> = {},
): InMemoryTreeRecommendationStore {
  const timeline = options.timeline;
  const clock = options.now ?? (() => new Date());
  const balances = new Map<string, number>();
  const rows = new Map<string, InMemoryTreeRecommendationRow>();
  const freeRecBalances = new Map<string, number>();
  const supporterUntil = new Map<string, Date | null>();
  const failuresByMethod = new Map<InMemoryTreeStoreMethod, unknown[]>();
  const anyFailures: unknown[] = [];
  let rowSequence = 0;

  function pushFailure(method: InMemoryTreeStoreMethod, error: unknown) {
    const queue = failuresByMethod.get(method) ?? [];
    queue.push(error ?? new Error(`Tree recommendation store ${method} failed`));
    failuresByMethod.set(method, queue);
  }

  function maybeThrow(method: InMemoryTreeStoreMethod): void {
    const queue = failuresByMethod.get(method);
    if (queue && queue.length > 0) {
      throw queue.shift();
    }
    if (anyFailures.length > 0) {
      throw anyFailures.shift();
    }
  }

  function nextRowId(requestId: string): string {
    rowSequence += 1;
    return `tree-recommendation-${rowSequence}-${requestId}`;
  }

  const failNext: FailNextFn = ((
    methodOrError?: unknown,
    maybeError?: unknown,
  ) => {
    if (isTreeStoreMethod(methodOrError)) {
      pushFailure(methodOrError, maybeError);
      return;
    }
    anyFailures.push(
      methodOrError ?? maybeError ?? new Error("Tree recommendation store failed"),
    );
  }) as FailNextFn;

  const store: InMemoryTreeRecommendationStore = {
    balances,
    rows,
    freeRecBalances,
    supporterUntil,
    debitCount: 0,
    freeDebitCount: 0,
    insufficientDebitCount: 0,
    completeCount: 0,
    failRefundCount: 0,
    freeRefundCount: 0,
    refundedTotal: 0,
    failNext,
    setBalance(userId, points) {
      balances.set(userId, points);
    },
    getBalance(userId) {
      return balances.get(userId) ?? 0;
    },
    setSupporter(userId, until) {
      supporterUntil.set(userId, until ? new Date(until.getTime()) : null);
    },
    setFreeAiRecs(userId, remaining) {
      freeRecBalances.set(userId, remaining);
    },
    getFreeAiRecs(userId) {
      return freeRecBalances.get(userId) ?? 0;
    },
    seedRow(input) {
      const row: InMemoryTreeRecommendationRow = {
        id: input.id ?? nextRowId(input.requestId),
        requestId: input.requestId,
        userId: input.userId ?? "user-1",
        status: input.status,
        latitude: input.latitude,
        longitude: input.longitude,
        error: input.error ?? null,
        fields: input.fields ?? null,
        imageUrl: input.imageUrl ?? null,
        debitKind: input.debitKind ?? null,
        pointsDebited: input.pointsDebited ?? null,
        recommendedAt: input.recommendedAt ?? clock(),
      };
      rows.set(input.requestId, row);
      return row;
    },
    seedPending(input) {
      return store.seedRow({
        requestId: input.requestId,
        userId: input.userId,
        status: "PENDING",
        latitude: input.latitude,
        longitude: input.longitude,
        debitKind: input.debitKind,
        pointsDebited: input.pointsDebited,
        recommendedAt: input.recommendedAt,
      });
    },
    async getByRequestId(requestId) {
      timeline?.push("store:getByRequestId");
      maybeThrow("getByRequestId");
      const row = rows.get(requestId);
      if (!row) return null;
      const snapshot: TreeRecommendationRow = {
        requestId: row.requestId,
        status: row.status,
        latitude: row.latitude,
        longitude: row.longitude,
        error: row.error,
      };
      return snapshot;
    },
    async createPendingWithDebit(input) {
      timeline?.push("store:createPendingWithDebit");
      maybeThrow("createPendingWithDebit");

      const existing = rows.get(input.requestId);
      if (existing) {
        if (existing.userId !== input.userId) {
          return { outcome: "conflict" };
        }
        if (existing.status === "FAILED") {
          return { outcome: "existing_failed", requestId: input.requestId };
        }
        return {
          outcome: "existing",
          requestId: input.requestId,
          status: existing.status,
          debitKind: existing.debitKind,
        };
      }

      const maxPending =
        input.maxPending ?? MAX_PENDING_TREE_RECOMMENDATIONS;
      let pendingCount = 0;
      for (const row of rows.values()) {
        if (row.userId === input.userId && row.status === "PENDING") {
          pendingCount += 1;
        }
      }
      if (pendingCount >= maxPending) {
        return { outcome: "too_many_pending" };
      }

      const now = clock();
      const until = supporterUntil.get(input.userId) ?? null;
      const freeRemaining = freeRecBalances.get(input.userId) ?? 0;
      let debitKind: "free_rec" | "points" = "free_rec";
      if (
        until !== null &&
        until.getTime() > now.getTime() &&
        freeRemaining > 0
      ) {
        freeRecBalances.set(input.userId, freeRemaining - 1);
        store.freeDebitCount += 1;
      } else {
        debitKind = "points";
        const balance = balances.get(input.userId) ?? 0;
        if (balance < input.cost) {
          store.insufficientDebitCount += 1;
          return { outcome: "insufficient_points" };
        }
        balances.set(input.userId, balance - input.cost);
        store.debitCount += 1;
      }
      rows.set(input.requestId, {
        id: nextRowId(input.requestId),
        requestId: input.requestId,
        userId: input.userId,
        status: "PENDING",
        latitude: input.latitude,
        longitude: input.longitude,
        error: null,
        fields: null,
        imageUrl: null,
        debitKind,
        pointsDebited: debitKind === "free_rec" ? 0 : input.cost,
        recommendedAt: now,
      });
      return { outcome: "created", requestId: input.requestId, debitKind };
    },
    async complete(input) {
      timeline?.push("store:complete");
      maybeThrow("complete");
      const row = rows.get(input.requestId);
      if (!row || row.status !== "PENDING") {
        return { outcome: "not_pending" };
      }
      row.status = "COMPLETED";
      row.fields = input.fields;
      row.imageUrl = input.imageUrl;
      store.completeCount += 1;
      return { outcome: "completed", id: row.id };
    },
    async failAndRefund(input) {
      timeline?.push("store:failAndRefund");
      maybeThrow("failAndRefund");
      const row = rows.get(input.requestId);
      if (!row || row.status !== "PENDING") {
        return { outcome: "not_pending" };
      }
      row.status = "FAILED";
      row.error = input.error;
      const persistedKind = row.debitKind;
      const effectiveKind = persistedKind ?? input.refundKind ?? "points";
      if (effectiveKind === "free_rec") {
        freeRecBalances.set(
          row.userId,
          (freeRecBalances.get(row.userId) ?? 0) + 1,
        );
        store.failRefundCount += 1;
        store.freeRefundCount += 1;
        return { outcome: "failed", refunded: 0 };
      }
      const refundAmount =
        typeof row.pointsDebited === "number" &&
        Number.isFinite(row.pointsDebited) &&
        row.pointsDebited >= 0
          ? row.pointsDebited
          : input.refund;
      if (refundAmount > 0) {
        balances.set(
          row.userId,
          (balances.get(row.userId) ?? 0) + refundAmount,
        );
      }
      store.failRefundCount += 1;
      store.refundedTotal += refundAmount;
      return { outcome: "failed", refunded: refundAmount };
    },
    async listStalePendingRequestIds(olderThan, limit = 50) {
      timeline?.push("store:listStalePendingRequestIds");
      maybeThrow("listStalePendingRequestIds");
      const cutoff = olderThan.getTime();
      const staleRows = [...rows.values()]
        .filter(
          (row) =>
            row.status === "PENDING" &&
            row.recommendedAt.getTime() < cutoff &&
            row.requestId.trim().length > 0,
        )
        .sort(
          (a, b) => a.recommendedAt.getTime() - b.recommendedAt.getTime(),
        )
        .slice(0, Math.max(0, limit));
      return staleRows.map((row) => row.requestId);
    },
  };

  return store;
}
