import type { PrismaClient } from "@/generated/prisma/client";
import type { PiTransactionType } from "@/generated/prisma/enums";

import {
  AMOUNT_TOLERANCE,
  floorToStroops,
  withinStroopTolerance,
} from "./rules";
import {
  PaymentPortError,
  type BountyClaimSnapshot,
  type CompleteU2AResult,
  type DepositBountyRecord,
  type ExchangeReserveSnapshot,
  type ExchangeSettleSnapshot,
  type GeocoderPort,
  type HorizonOperation,
  type HorizonPort,
  type HorizonTransaction,
  type LocalBountyDepositState,
  type PaymentEvent,
  type PaymentEventPort,
  type PaymentStores,
  type PiPaymentSnapshot,
  type PiPaymentStorePort,
  type PiPayoutPort,
  type PiPlatformPort,
  type PayoutRequest,
  type StepPort,
  type StoredPayment,
  type BountyClaimStorePort,
  type LocalBountyStorePort,
  type PointsExchangeStorePort,
} from "./types";

const DEFAULT_TIMEOUT_MS = 10_000;
const TIMEOUT_SENTINEL = Symbol("payments-fetch-timeout");

export type FetchLike = (
  input: string,
  init?: RequestInit,
) => Promise<Response>;

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

async function fetchWithTimeout(
  fetchImpl: FetchLike,
  url: string,
  init: RequestInit,
  timeoutMs: number,
): Promise<Response> {
  const controller = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<typeof TIMEOUT_SENTINEL>((resolve) => {
    timer = setTimeout(() => {
      controller.abort();
      resolve(TIMEOUT_SENTINEL);
    }, timeoutMs);
  });

  try {
    const raced = await Promise.race([
      fetchImpl(url, { ...init, signal: controller.signal }),
      timeout,
    ]);
    if (raced === TIMEOUT_SENTINEL) {
      throw new Error(`Request to ${url} timed out after ${timeoutMs}ms`);
    }
    return raced;
  } finally {
    if (timer !== undefined) {
      clearTimeout(timer);
    }
  }
}

function httpFailureReason(
  status: number,
): "not_found" | "conflict" | "unavailable" {
  if (status === 404) return "not_found";
  if (status === 409) return "conflict";
  return "unavailable";
}

function statusFromError(error: unknown): number | undefined {
  if (!isRecord(error)) return undefined;
  const response = error.response;
  if (isRecord(response) && typeof response.status === "number") {
    return response.status;
  }
  if (typeof error.status === "number") {
    return error.status;
  }
  return undefined;
}

function mapPiBackendError(error: unknown): PaymentPortError {
  if (error instanceof PaymentPortError) {
    return error;
  }
  const status = statusFromError(error);
  if (status === 404) {
    return new PaymentPortError("pi_payouts", "not_found", errorMessage(error));
  }
  if (status === 409) {
    return new PaymentPortError("pi_payouts", "conflict", errorMessage(error));
  }
  return new PaymentPortError(
    "pi_payouts",
    "unavailable",
    errorMessage(error),
  );
}

function malformedPiPayment(
  port: "pi_platform" | "pi_payouts",
): PaymentPortError {
  return new PaymentPortError(port, "unavailable", "Malformed Pi payment response");
}

function mapPiPaymentSnapshot(
  raw: unknown,
  port: "pi_platform" | "pi_payouts",
): PiPaymentSnapshot {
  if (!isRecord(raw)) {
    throw malformedPiPayment(port);
  }

  const identifier = raw.identifier;
  const userUid = raw.user_uid;
  const amount = raw.amount;
  const direction = raw.direction;
  const metadata = raw.metadata;
  const toAddress = raw.to_address;
  const status = raw.status;
  const transaction = raw.transaction;

  if (typeof identifier !== "string" || identifier.length === 0) {
    throw malformedPiPayment(port);
  }
  if (typeof userUid !== "string") {
    throw malformedPiPayment(port);
  }
  if (typeof amount !== "number" || !Number.isFinite(amount)) {
    throw malformedPiPayment(port);
  }
  if (direction !== "user_to_app" && direction !== "app_to_user") {
    throw malformedPiPayment(port);
  }
  if (
    !isRecord(metadata) ||
    typeof metadata.type !== "string" ||
    typeof metadata.purpose !== "string"
  ) {
    throw malformedPiPayment(port);
  }
  if (typeof toAddress !== "string") {
    throw malformedPiPayment(port);
  }
  if (!isRecord(status)) {
    throw malformedPiPayment(port);
  }

  const developerApproved = status.developer_approved;
  const transactionVerified = status.transaction_verified;
  const developerCompleted = status.developer_completed;
  const cancelled = status.cancelled;
  const userCancelled = status.user_cancelled;
  if (
    typeof developerApproved !== "boolean" ||
    typeof transactionVerified !== "boolean" ||
    typeof developerCompleted !== "boolean" ||
    typeof cancelled !== "boolean" ||
    typeof userCancelled !== "boolean"
  ) {
    throw malformedPiPayment(port);
  }

  let transactionSnapshot: PiPaymentSnapshot["transaction"] = null;
  if (transaction !== null && transaction !== undefined) {
    if (!isRecord(transaction)) {
      throw malformedPiPayment(port);
    }
    const txid = transaction.txid;
    const verified = transaction.verified;
    const link = transaction._link;
    if (
      typeof txid !== "string" ||
      typeof verified !== "boolean" ||
      typeof link !== "string"
    ) {
      throw malformedPiPayment(port);
    }
    transactionSnapshot = { txid, verified, txUrl: link };
  }

  return {
    paymentId: identifier,
    uid: userUid,
    amount,
    direction,
    type: metadata.type,
    purposeId: metadata.purpose,
    toAddress,
    status: {
      developerApproved,
      transactionVerified,
      developerCompleted,
      cancelled,
      userCancelled,
    },
    transaction: transactionSnapshot,
  };
}

export type CreatePiPlatformAdapterOptions = {
  apiKey: string;
  baseUrl: string;
  fetchImpl?: FetchLike;
  timeoutMs?: number;
};

export function createPiPlatformAdapter(
  opts: CreatePiPlatformAdapterOptions,
): PiPlatformPort {
  const fetchImpl = opts.fetchImpl ?? fetch;
  const timeoutMs = opts.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  const baseUrl = opts.baseUrl.replace(/\/+$/, "");
  const authorization = `Key ${opts.apiKey}`;

  async function request(path: string, init: RequestInit): Promise<Response> {
    let response: Response;
    try {
      response = await fetchWithTimeout(
        fetchImpl,
        `${baseUrl}${path}`,
        {
          ...init,
          headers: {
            Authorization: authorization,
            ...(init.headers as Record<string, string> | undefined),
          },
        },
        timeoutMs,
      );
    } catch (error) {
      throw new PaymentPortError(
        "pi_platform",
        "unavailable",
        errorMessage(error),
      );
    }

    if (!response.ok) {
      throw new PaymentPortError(
        "pi_platform",
        httpFailureReason(response.status),
        `Pi Platform API request failed with status ${response.status}`,
      );
    }
    return response;
  }

  return {
    async getPayment(paymentId: string): Promise<PiPaymentSnapshot> {
      const response = await request(
        `/payments/${encodeURIComponent(paymentId)}`,
        { method: "GET", redirect: "error" },
      );
      let payload: unknown;
      try {
        payload = await response.json();
      } catch {
        throw malformedPiPayment("pi_platform");
      }
      return mapPiPaymentSnapshot(payload, "pi_platform");
    },

    async approve(paymentId: string): Promise<void> {
      await request(`/payments/${encodeURIComponent(paymentId)}/approve`, {
        method: "POST",
        redirect: "error",
      });
    },

    async complete(paymentId: string, txid: string): Promise<void> {
      await request(`/payments/${encodeURIComponent(paymentId)}/complete`, {
        method: "POST",
        redirect: "error",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ txid }),
      });
    },

    async cancel(paymentId: string): Promise<void> {
      await request(`/payments/${encodeURIComponent(paymentId)}/cancel`, {
        method: "POST",
        redirect: "error",
      });
    },
  };
}

export type CreateHorizonAdapterOptions = {
  fetchImpl?: FetchLike;
  timeoutMs?: number;
};

export function createHorizonAdapter(
  opts: CreateHorizonAdapterOptions = {},
): HorizonPort {
  const fetchImpl = opts.fetchImpl ?? fetch;
  const timeoutMs = opts.timeoutMs ?? DEFAULT_TIMEOUT_MS;

  async function requestJson(url: string): Promise<unknown> {
    let response: Response;
    try {
      response = await fetchWithTimeout(
        fetchImpl,
        url,
        { method: "GET", redirect: "error" },
        timeoutMs,
      );
    } catch (error) {
      throw new PaymentPortError(
        "horizon",
        "unavailable",
        errorMessage(error),
      );
    }

    if (!response.ok) {
      if (response.status === 404) {
        throw new PaymentPortError(
          "horizon",
          "not_found",
          "Horizon transaction not found",
        );
      }
      throw new PaymentPortError(
        "horizon",
        "unavailable",
        `Horizon request failed with status ${response.status}`,
      );
    }

    try {
      return await response.json();
    } catch {
      throw new PaymentPortError(
        "horizon",
        "unavailable",
        "Malformed Horizon response",
      );
    }
  }

  return {
    async getTransaction(txUrl: string): Promise<HorizonTransaction> {
      const [txPayload, operationsPayload] = await Promise.all([
        requestJson(txUrl),
        requestJson(`${txUrl}/operations?limit=200`),
      ]);

      if (!isRecord(txPayload)) {
        throw new PaymentPortError(
          "horizon",
          "unavailable",
          "Malformed Horizon transaction",
        );
      }

      const hash = txPayload.hash;
      const successful = txPayload.successful;
      const memoType = txPayload.memo_type;
      const rawMemo = txPayload.memo;
      if (
        typeof hash !== "string" ||
        typeof successful !== "boolean" ||
        typeof memoType !== "string" ||
        (rawMemo !== null &&
          rawMemo !== undefined &&
          typeof rawMemo !== "string")
      ) {
        throw new PaymentPortError(
          "horizon",
          "unavailable",
          "Malformed Horizon transaction",
        );
      }
      const memo = typeof rawMemo === "string" ? rawMemo : "";

      if (!isRecord(operationsPayload)) {
        throw new PaymentPortError(
          "horizon",
          "unavailable",
          "Malformed Horizon operations",
        );
      }
      const embedded = operationsPayload._embedded;
      const records = isRecord(embedded) ? embedded.records : undefined;
      if (!Array.isArray(records)) {
        throw new PaymentPortError(
          "horizon",
          "unavailable",
          "Malformed Horizon operations",
        );
      }

      const operations: HorizonOperation[] = records.map((record) => {
        if (!isRecord(record)) {
          throw new PaymentPortError(
            "horizon",
            "unavailable",
            "Malformed Horizon operation",
          );
        }
        const type = record.type;
        if (typeof type !== "string") {
          throw new PaymentPortError(
            "horizon",
            "unavailable",
            "Malformed Horizon operation",
          );
        }
        const assetType = record.asset_type;
        const to = record.to;
        const amount = record.amount;
        return {
          type,
          assetType: typeof assetType === "string" ? assetType : "",
          to: typeof to === "string" ? to : "",
          amount:
            typeof amount === "string"
              ? amount
              : typeof amount === "number"
                ? String(amount)
                : "",
        };
      });

      return {
        hash,
        successful,
        memoType,
        memo,
        operations,
      };
    },
  };
}

export type PiBackendPaymentInput = {
  amount: number;
  memo: string;
  metadata: { purpose: string; type: string };
  uid: string;
};

export type PiBackendLike = {
  getIncompleteServerPayments(): Promise<unknown>;
  getPayment(paymentId: string): Promise<unknown>;
  createPayment(paymentData: PiBackendPaymentInput): Promise<unknown>;
  submitPayment(paymentId: string): Promise<unknown>;
  completePayment(paymentId: string, txid: string): Promise<unknown>;
  cancelPayment(paymentId: string): Promise<unknown>;
};

export type CreatePiPayoutAdapterOptions = {
  apiKey: string;
  walletSecret: string;
  createClient?: () => PiBackendLike;
};

function requireNonEmptyString(
  value: unknown,
  message: string,
): string {
  if (typeof value !== "string" || value.length === 0) {
    throw new PaymentPortError("pi_payouts", "unavailable", message);
  }
  return value;
}

export function createPiPayoutAdapter(
  opts: CreatePiPayoutAdapterOptions,
): PiPayoutPort {
  let client: PiBackendLike | undefined;

  function getClient(): PiBackendLike {
    if (!client) {
      if (!opts.createClient) {
        throw new PaymentPortError(
          "pi_payouts",
          "unavailable",
          "Pi payout client factory is not configured",
        );
      }
      client = opts.createClient();
    }
    return client;
  }

  async function callClient<T>(
    fn: (pi: PiBackendLike) => Promise<T>,
  ): Promise<T> {
    try {
      const resolved = getClient();
      return await fn(resolved);
    } catch (error) {
      if (error instanceof PaymentPortError) {
        throw error;
      }
      throw mapPiBackendError(error);
    }
  }

  return {
    async listIncomplete(): Promise<readonly PiPaymentSnapshot[]> {
      return callClient(async (pi) => {
        const raw = await pi.getIncompleteServerPayments();
        let records: unknown[];
        if (Array.isArray(raw)) {
          records = raw;
        } else if (
          isRecord(raw) &&
          Array.isArray(raw.incomplete_server_payments)
        ) {
          records = raw.incomplete_server_payments;
        } else {
          throw malformedPiPayment("pi_payouts");
        }
        return records.map((record) =>
          mapPiPaymentSnapshot(record, "pi_payouts"),
        );
      });
    },

    async getPayment(paymentId: string): Promise<PiPaymentSnapshot> {
      return callClient(async (pi) => {
        const raw = await pi.getPayment(paymentId);
        return mapPiPaymentSnapshot(raw, "pi_payouts");
      });
    },

    async createPayment(request: PayoutRequest): Promise<string> {
      return callClient(async (pi) => {
        const raw = await pi.createPayment({
          amount: request.amount,
          memo: request.memo,
          metadata: {
            purpose: request.purpose,
            type: request.type,
          },
          uid: request.uid,
        });
        return requireNonEmptyString(
          raw,
          "Malformed createPayment response",
        );
      });
    },

    async submitPayment(paymentId: string): Promise<string> {
      return callClient(async (pi) => {
        const raw = await pi.submitPayment(paymentId);
        return requireNonEmptyString(raw, "Malformed submitPayment response");
      });
    },

    async completePayment(
      paymentId: string,
      txid: string,
    ): Promise<{ txid: string | null }> {
      return callClient(async (pi) => {
        const raw = await pi.completePayment(paymentId, txid);
        if (raw === null || raw === undefined) {
          return { txid: null };
        }
        if (!isRecord(raw)) {
          throw malformedPiPayment("pi_payouts");
        }
        const transaction = raw.transaction;
        if (transaction === null || transaction === undefined) {
          return { txid: null };
        }
        if (!isRecord(transaction)) {
          throw malformedPiPayment("pi_payouts");
        }
        const confirmedTxid = transaction.txid;
        if (confirmedTxid === null || confirmedTxid === undefined) {
          return { txid: null };
        }
        if (typeof confirmedTxid !== "string") {
          throw malformedPiPayment("pi_payouts");
        }
        return { txid: confirmedTxid.length > 0 ? confirmedTxid : null };
      });
    },

    async cancelPayment(paymentId: string): Promise<void> {
      await callClient(async (pi) => {
        await pi.cancelPayment(paymentId);
      });
    },
  };
}

export type CreateLocationIqGeocoderOptions = {
  token: string;
  fetchImpl?: FetchLike;
  timeoutMs?: number;
};

export function createLocationIqGeocoder(
  opts: CreateLocationIqGeocoderOptions,
): GeocoderPort {
  const fetchImpl = opts.fetchImpl ?? fetch;
  const timeoutMs = opts.timeoutMs ?? DEFAULT_TIMEOUT_MS;

  return {
    async reverse(coords: {
      latitude: number;
      longitude: number;
    }): Promise<string | null> {
      const url = new URL("https://eu1.locationiq.com/v1/reverse");
      url.searchParams.set("key", opts.token);
      url.searchParams.set("lat", String(coords.latitude));
      url.searchParams.set("lon", String(coords.longitude));
      url.searchParams.set("format", "json");

      try {
        const response = await fetchWithTimeout(
          fetchImpl,
          url.toString(),
          { method: "GET", redirect: "error" },
          timeoutMs,
        );
        if (!response.ok) {
          return null;
        }
        const payload: unknown = await response.json();
        if (!isRecord(payload)) {
          return null;
        }
        return typeof payload.display_name === "string"
          ? payload.display_name
          : null;
      } catch {
        return null;
      }
    },
  };
}

function isP2034Error(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    (error as { readonly code?: unknown }).code === "P2034"
  );
}

export async function withSerializableRetry<T>(
  fn: () => Promise<T>,
  maxRetries = 3,
): Promise<T> {
  const retries =
    Number.isFinite(maxRetries) && maxRetries > 0
      ? Math.floor(maxRetries)
      : 0;
  let attempt = 0;

  for (;;) {
    try {
      return await fn();
    } catch (error) {
      if (isP2034Error(error) && attempt < retries) {
        attempt += 1;
        continue;
      }
      throw error;
    }
  }
}

export type PrismaPaymentStoreOptions = Readonly<{
  treeRewardPotName: string;
  starterPoints: number;
  localBountyTax: number;
  minCreatorPoints: number;
  subscriptionPoints: number;
}>;

const PAYMENT_SELECT = {
  paymentId: true,
  amount: true,
  type: true,
  purposeId: true,
  status: true,
  txId: true,
  isRefunded: true,
} as const;

type PaymentRow = {
  paymentId: string;
  amount: number;
  type: string;
  purposeId: string;
  status: StoredPayment["status"];
  txId: string | null;
  isRefunded: boolean;
};

function toStoredPayment(row: PaymentRow): StoredPayment {
  return {
    paymentId: row.paymentId,
    amount: row.amount,
    type: row.type,
    purposeId: row.purposeId,
    status: row.status,
    txId: row.txId,
    isRefunded: row.isRefunded,
  };
}

function isUniqueConstraintError(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    (error as { readonly code?: unknown }).code === "P2002"
  );
}

export function createPrismaPaymentStores(
  prisma: PrismaClient,
  options: PrismaPaymentStoreOptions,
): PaymentStores {
  const {
    treeRewardPotName,
    starterPoints,
    localBountyTax,
    minCreatorPoints,
    subscriptionPoints,
  } = options;

  const payments: PiPaymentStorePort = {
    async findById(paymentId: string): Promise<StoredPayment | null> {
      const row = await prisma.payment.findUnique({
        where: { paymentId },
        select: PAYMENT_SELECT,
      });
      return row ? toStoredPayment(row) : null;
    },

    async findActiveByPurpose(
      type: string,
      purposeId: string,
    ): Promise<StoredPayment | null> {
      const rows = await prisma.payment.findMany({
        where: {
          type: type as PiTransactionType,
          purposeId,
          status: { not: "CANCELLED" },
        },
        select: PAYMENT_SELECT,
        orderBy: { createdAt: "asc" },
      });
      const completed = rows.find((row) => row.status === "COMPLETED");
      const match = completed ?? rows[0];
      return match ? toStoredPayment(match) : null;
    },

    async reserveU2A(input): Promise<
      "reserved" | "already_reserved" | "conflict"
    > {
      const classify = (existing: PaymentRow): "already_reserved" | "conflict" => {
        if (
          existing.status === "INITIALIZED" &&
          existing.type === input.type &&
          existing.purposeId === input.purposeId &&
          withinStroopTolerance(
            existing.amount,
            input.amount,
            AMOUNT_TOLERANCE,
          )
        ) {
          return "already_reserved";
        }
        return "conflict";
      };

      const existing = await prisma.payment.findUnique({
        where: { paymentId: input.paymentId },
        select: PAYMENT_SELECT,
      });
      if (existing) {
        return classify(existing);
      }

      try {
        await prisma.payment.create({
          data: {
            paymentId: input.paymentId,
            amount: input.amount,
            type: input.type as PiTransactionType,
            purposeId: input.purposeId,
            status: "INITIALIZED",
          },
          select: { paymentId: true },
        });
        return "reserved";
      } catch (error) {
        if (isUniqueConstraintError(error)) {
          const raced = await prisma.payment.findUnique({
            where: { paymentId: input.paymentId },
            select: PAYMENT_SELECT,
          });
          return raced ? classify(raced) : "conflict";
        }
        throw error;
      }
    },

    async completeU2A(input): Promise<CompleteU2AResult> {
      return prisma.$transaction(async (tx) => {
        const transitioned = await tx.payment.updateMany({
          where: { paymentId: input.paymentId, status: "INITIALIZED" },
          data: { status: "COMPLETED", txId: input.txid },
        });

        if (transitioned.count === 0) {
          const existing = await tx.payment.findUnique({
            where: { paymentId: input.paymentId },
            select: { status: true },
          });
          if (!existing) {
            throw new PaymentPortError(
              "store",
              "not_found",
              "Payment not found",
            );
          }
          if (existing.status === "COMPLETED" || existing.status === "CANCELLED") {
            return { transitioned: false as const, status: existing.status };
          }
          throw new PaymentPortError(
            "store",
            "conflict",
            "Payment could not be completed",
          );
        }

        const payment = await tx.payment.findUnique({
          where: { paymentId: input.paymentId },
          select: { type: true, purposeId: true, amount: true },
        });
        if (!payment) {
          throw new PaymentPortError("store", "not_found", "Payment not found");
        }

        if (payment.type === "SUBSCRIBE") {
          const userUpdated = await tx.user.updateMany({
            where: { id: payment.purposeId },
            data: { points: { increment: subscriptionPoints } },
          });
          if (userUpdated.count !== 1) {
            throw new PaymentPortError(
              "store",
              "conflict",
              "Subscribed user not found",
            );
          }
        } else if (payment.type === "LOCAL_BOUNTY") {
          const bounty = await tx.localBounty.findUnique({
            where: { id: payment.purposeId },
            select: { totalBounty: true, creatorId: true },
          });
          if (!bounty) {
            throw new PaymentPortError(
              "store",
              "conflict",
              "Local bounty not found",
            );
          }

          const tax = floorToStroops(bounty.totalBounty * localBountyTax);
          const bountyUpdated = await tx.localBounty.updateMany({
            where: { id: payment.purposeId, paymentId: null },
            data: {
              paymentId: input.paymentId,
              bountyClaimed: { increment: tax },
            },
          });
          if (bountyUpdated.count !== 1) {
            throw new PaymentPortError(
              "store",
              "conflict",
              "Local bounty already has a deposit",
            );
          }

          const creatorUpdated = await tx.user.updateMany({
            where: { id: bounty.creatorId },
            data: { points: { increment: minCreatorPoints * 3 } },
          });
          if (creatorUpdated.count !== 1) {
            throw new PaymentPortError(
              "store",
              "conflict",
              "Local bounty creator not found",
            );
          }
        }

        return {
          transitioned: true as const,
          type: payment.type,
          purposeId: payment.purposeId,
          amount: payment.amount,
        };
      });
    },

    async cancelU2A(
      paymentId: string,
    ): Promise<"cancelled" | "already_cancelled" | "completed" | "not_found"> {
      const updated = await prisma.payment.updateMany({
        where: { paymentId, status: "INITIALIZED" },
        data: { status: "CANCELLED" },
      });
      if (updated.count === 1) {
        return "cancelled";
      }

      const existing = await prisma.payment.findUnique({
        where: { paymentId },
        select: { status: true },
      });
      if (!existing) {
        return "not_found";
      }
      if (existing.status === "COMPLETED") {
        return "completed";
      }
      return "already_cancelled";
    },

    async insertA2U(input): Promise<void> {
      try {
        await prisma.payment.create({
          data: {
            paymentId: input.paymentId,
            amount: input.amount,
            type: input.type as PiTransactionType,
            purposeId: input.purposeId,
            status: "INITIALIZED",
          },
          select: { paymentId: true },
        });
      } catch (error) {
        if (isUniqueConstraintError(error)) {
          throw new PaymentPortError(
            "store",
            "conflict",
            "Payment already exists",
          );
        }
        throw error;
      }
    },

    async syncFromPi(payment, status, txid): Promise<void> {
      const select = { status: true, txId: true } as const;
      const existing = await prisma.payment.findUnique({
        where: { paymentId: payment.paymentId },
        select,
      });

      if (existing) {
        // Never downgrade a completed row; leave it entirely untouched.
        if (existing.status === "COMPLETED") {
          return;
        }
        await prisma.payment.updateMany({
          where: {
            paymentId: payment.paymentId,
            status: { not: "COMPLETED" },
          },
          data: {
            amount: payment.amount,
            type: payment.type as PiTransactionType,
            purposeId: payment.purposeId,
            status,
            txId: txid ?? existing.txId ?? payment.transaction?.txid ?? null,
          },
        });
        return;
      }

      try {
        await prisma.payment.create({
          data: {
            paymentId: payment.paymentId,
            amount: payment.amount,
            type: payment.type as PiTransactionType,
            purposeId: payment.purposeId,
            status,
            txId: txid ?? payment.transaction?.txid ?? null,
          },
          select: { paymentId: true },
        });
      } catch (error) {
        if (!isUniqueConstraintError(error)) {
          throw error;
        }
        // A concurrent writer inserted the row between findUnique and create.
        const raced = await prisma.payment.findUnique({
          where: { paymentId: payment.paymentId },
          select,
        });
        if (!raced || raced.status === "COMPLETED") {
          return;
        }
        await prisma.payment.updateMany({
          where: {
            paymentId: payment.paymentId,
            status: { not: "COMPLETED" },
          },
          data: {
            amount: payment.amount,
            type: payment.type as PiTransactionType,
            purposeId: payment.purposeId,
            status,
            txId: txid ?? raced.txId ?? payment.transaction?.txid ?? null,
          },
        });
      }
    },

    async markSubmitted(paymentId: string, txid: string): Promise<void> {
      const existing = await prisma.payment.findUnique({
        where: { paymentId },
        select: { status: true },
      });
      if (!existing) {
        throw new PaymentPortError("store", "not_found", "Payment not found");
      }
      if (existing.status === "INITIALIZED") {
        await prisma.payment.updateMany({
          where: { paymentId, status: "INITIALIZED" },
          data: { txId: txid },
        });
      }
    },

    async markCompleted(paymentId: string, txid: string): Promise<void> {
      const updated = await prisma.payment.updateMany({
        where: { paymentId },
        data: { status: "COMPLETED", txId: txid },
      });
      if (updated.count === 0) {
        throw new PaymentPortError("store", "not_found", "Payment not found");
      }
    },

    async getCompleted(paymentId: string): Promise<StoredPayment | null> {
      const row = await prisma.payment.findUnique({
        where: { paymentId },
        select: PAYMENT_SELECT,
      });
      if (!row || row.status !== "COMPLETED") {
        return null;
      }
      return toStoredPayment(row);
    },
  };

  const bounties: LocalBountyStorePort = {
    async getDepositState(
      localBountyId: string,
    ): Promise<LocalBountyDepositState | null> {
      const bounty = await prisma.localBounty.findUnique({
        where: { id: localBountyId },
        select: {
          id: true,
          totalBounty: true,
          paymentId: true,
          creatorId: true,
        },
      });
      return bounty ?? null;
    },

    async getForDeposit(
      localBountyId: string,
      paymentId: string,
    ): Promise<DepositBountyRecord | null> {
      const bounty = await prisma.localBounty.findUnique({
        where: { id: localBountyId },
        select: {
          id: true,
          title: true,
          totalBounty: true,
          centerLatitude: true,
          centerLongitude: true,
          radius: true,
          location: true,
          paymentId: true,
        },
      });
      if (!bounty || bounty.paymentId === null || bounty.paymentId !== paymentId) {
        return null;
      }
      return bounty;
    },

    async setLocation(localBountyId: string, location: string): Promise<void> {
      const updated = await prisma.localBounty.updateMany({
        where: { id: localBountyId },
        data: { location },
      });
      if (updated.count === 0) {
        throw new PaymentPortError(
          "store",
          "not_found",
          "Local bounty not found",
        );
      }
    },
  };

  const claims: BountyClaimStorePort = {
    async claim(rewardId, callerId, now, decide) {
      void now;
      return withSerializableRetry(() =>
        prisma.$transaction(
          async (tx) => {
            const reward = await tx.participantReward.findUnique({
              where: { id: rewardId },
              select: {
                id: true,
                userId: true,
                isClaimed: true,
                treesPlanted: true,
                treesVerified: true,
                user: { select: { uid: true } },
                localBounty: {
                  select: {
                    id: true,
                    totalBounty: true,
                    bountyClaimed: true,
                    paymentId: true,
                    endDate: true,
                    participantRewards: {
                      where: { isClaimed: false },
                      select: { treesPlanted: true, treesVerified: true },
                      orderBy: { id: "asc" },
                    },
                  },
                },
              },
            });

            const snapshot: BountyClaimSnapshot = reward
              ? {
                  reward: {
                    id: reward.id,
                    userId: reward.userId,
                    uid: reward.user?.uid ?? "",
                    isClaimed: reward.isClaimed,
                    treesPlanted: reward.treesPlanted,
                    treesVerified: reward.treesVerified,
                    bounty: {
                      id: reward.localBounty.id,
                      totalBounty: reward.localBounty.totalBounty,
                      bountyClaimed: reward.localBounty.bountyClaimed,
                      paymentId: reward.localBounty.paymentId,
                      endDate: reward.localBounty.endDate,
                      unclaimed: reward.localBounty.participantRewards.map(
                        (item) => ({
                          treesPlanted: item.treesPlanted,
                          treesVerified: item.treesVerified,
                        }),
                      ),
                    },
                  },
                }
              : { reward: null };

            const decision = decide(snapshot);
            if (decision.action === "claim") {
              if (!snapshot.reward) {
                throw new PaymentPortError(
                  "store",
                  "not_found",
                  "Reward not found",
                );
              }
              const updated = await tx.participantReward.updateMany({
                where: { id: rewardId, userId: callerId, isClaimed: false },
                data: { isClaimed: true },
              });
              if (updated.count !== 1) {
                throw new PaymentPortError(
                  "store",
                  "conflict",
                  "Reward claim conflict",
                );
              }
              await tx.localBounty.update({
                where: { id: snapshot.reward.bounty.id },
                data: { bountyClaimed: { increment: decision.amount } },
              });
            }
            return decision;
          },
          { isolationLevel: "Serializable" },
        ),
      );
    },
  };

  const exchanges: PointsExchangeStorePort = {
    async reserve(callerId, now, decide) {
      void now;
      return withSerializableRetry(() =>
        prisma.$transaction(
          async (tx) => {
            const user = await tx.user.findUnique({
              where: { id: callerId },
              select: { points: true, createdAt: true },
            });
            const pot = await tx.pot.findUnique({
              where: { name: treeRewardPotName },
              select: { balance: true },
            });
            const totals = await tx.user.aggregate({
              _sum: { points: true },
            });
            const potBalance = pot?.balance ?? 0;
            const totalUserPoints = totals._sum?.points ?? 0;

            if (!user) {
              return decide({
                user: null,
                pendingExchangeCount: 0,
                potBalance,
                totalUserPoints,
              });
            }

            const latestExchange = await tx.pointsForPiExchange.findFirst({
              where: { userId: callerId },
              orderBy: { createdAt: "desc" },
              select: { updatedAt: true },
            });
            const pendingExchangeCount = await tx.pointsForPiExchange.count({
              where: { userId: callerId, status: "INITIATED" },
            });
            const baseLastExchange =
              latestExchange?.updatedAt ?? user.createdAt;
            const eligiblePlanted = await tx.tree.count({
              where: {
                planterId: callerId,
                isAuthentic: true,
                updatedAt: { gt: baseLastExchange },
              },
            });
            const eligibleVerifications = await tx.treeVerification.count({
              where: {
                verifierId: callerId,
                tree: { isAuthentic: true },
                updatedAt: { gt: baseLastExchange },
              },
            });

            const snapshot: ExchangeReserveSnapshot = {
              user: {
                points: user.points,
                createdAt: user.createdAt,
                lastExchangeAt: latestExchange?.updatedAt ?? null,
                eligibleAuthTrees: eligiblePlanted + eligibleVerifications,
              },
              pendingExchangeCount,
              potBalance,
              totalUserPoints,
            };

            const decision = decide(snapshot);
            if (decision.action === "reject") {
              return decision;
            }

            const created = await tx.pointsForPiExchange.create({
              data: {
                amount: decision.amount,
                pointsTraded: decision.pointsTraded,
                lastExchange: decision.lastExchange,
                type: decision.type,
                status: "INITIATED",
                userId: callerId,
              },
              select: { id: true },
            });
            return { ...decision, exchangeId: created.id };
          },
          { isolationLevel: "Serializable" },
        ),
      );
    },

    async settle(exchangeId, decide) {
      return withSerializableRetry(() =>
        prisma.$transaction(
          async (tx) => {
            const exchange = await tx.pointsForPiExchange.findUnique({
              where: { id: exchangeId },
              select: {
                id: true,
                status: true,
                amount: true,
                pointsTraded: true,
                userId: true,
                user: {
                  select: { points: true, uid: true, username: true },
                },
              },
            });
            const pot = await tx.pot.findUnique({
              where: { name: treeRewardPotName },
              select: { balance: true },
            });
            const potBalance = pot?.balance ?? 0;

            const snapshot: ExchangeSettleSnapshot = exchange
              ? {
                  exchange: {
                    id: exchange.id,
                    status: exchange.status,
                    amount: exchange.amount,
                    pointsTraded: exchange.pointsTraded,
                    userId: exchange.userId,
                    userPoints: exchange.user.points,
                    potBalance,
                    uid: exchange.user.uid,
                    username: exchange.user.username,
                  },
                }
              : { exchange: null };

            const decision = decide(snapshot);
            if (decision.action === "ignore") {
              return decision;
            }

            if (decision.action === "deny") {
              const updated = await tx.pointsForPiExchange.updateMany({
                where: { id: decision.id, status: "INITIATED" },
                data: { status: "DENIED" },
              });
              if (updated.count !== 1) {
                throw new PaymentPortError(
                  "store",
                  "conflict",
                  "Exchange changed during settlement",
                );
              }
              return decision;
            }

            const userUpdated = await tx.user.updateMany({
              where: {
                id: decision.userId,
                points: { gte: decision.pointsTraded + starterPoints },
              },
              data: { points: { decrement: decision.pointsTraded } },
            });
            if (userUpdated.count !== 1) {
              throw new PaymentPortError(
                "store",
                "conflict",
                "Insufficient points or user missing",
              );
            }

            const potUpdated = await tx.pot.updateMany({
              where: {
                name: treeRewardPotName,
                balance: { gte: decision.amount },
              },
              data: { balance: { decrement: decision.amount } },
            });
            if (potUpdated.count !== 1) {
              throw new PaymentPortError(
                "store",
                "conflict",
                "Insufficient pot balance",
              );
            }

            const exchangeUpdated = await tx.pointsForPiExchange.updateMany({
              where: { id: decision.id, status: "INITIATED" },
              data: { status: "PAYMENT_CREATED" },
            });
            if (exchangeUpdated.count !== 1) {
              throw new PaymentPortError(
                "store",
                "conflict",
                "Exchange changed during settlement",
              );
            }

            return decision;
          },
          { isolationLevel: "Serializable" },
        ),
      );
    },
  };

  return { payments, bounties, claims, exchanges };
}

export function createInngestPaymentEvents(
  send: (payload: PaymentEvent) => Promise<unknown>,
): PaymentEventPort {
  return {
    async send(event: PaymentEvent): Promise<void> {
      await send(event);
    },
  };
}

export type InngestStepLike = {
  run<T>(id: string, fn: () => Promise<T>): Promise<T>;
  sendEvent(id: string, payload: PaymentEvent): Promise<unknown>;
};

export type InngestRuntimeStepLike = {
  run(id: string, fn: () => Promise<unknown>): Promise<unknown>;
  sendEvent(id: string, payload: PaymentEvent): Promise<unknown>;
};

export function createInngestStepPort(
  step: InngestStepLike | InngestRuntimeStepLike,
): StepPort {
  const runtime = step as InngestRuntimeStepLike;
  return {
    async run<T>(id: string, fn: () => Promise<T>): Promise<T> {
      return (await runtime.run(id, fn)) as T;
    },
    async emit(stepId: string, event: PaymentEvent): Promise<void> {
      const payload = {
        id: event.id,
        name: event.name,
        data: event.data,
      } as PaymentEvent;
      await runtime.sendEvent(stepId, payload);
    },
  };
}
