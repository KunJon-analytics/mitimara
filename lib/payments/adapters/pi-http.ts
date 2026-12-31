import { getErrorMessage, trimTrailingSlashes } from "@/lib/shared/guards";

import {
  PaymentPortError,
  type GeocoderPort,
  type HorizonOperation,
  type HorizonPort,
  type HorizonTransaction,
  type PiPaymentSnapshot,
  type PiPlatformPort,
} from "../types";

const DEFAULT_TIMEOUT_MS = 10_000;
const TIMEOUT_SENTINEL = Symbol("payments-fetch-timeout");

export type FetchLike = (
  input: string,
  init?: RequestInit,
) => Promise<Response>;

export function isRecord(value: unknown): value is Record<string, unknown> {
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

export function mapPiBackendError(error: unknown): PaymentPortError {
  if (error instanceof PaymentPortError) {
    return error;
  }
  const status = statusFromError(error);
  if (status === 404) {
    return new PaymentPortError("pi_payouts", "not_found", getErrorMessage(error));
  }
  if (status === 409) {
    return new PaymentPortError("pi_payouts", "conflict", getErrorMessage(error));
  }
  return new PaymentPortError(
    "pi_payouts",
    "unavailable",
    getErrorMessage(error),
  );
}

export function malformedPiPayment(
  port: "pi_platform" | "pi_payouts",
): PaymentPortError {
  return new PaymentPortError(port, "unavailable", "Malformed Pi payment response");
}

export function mapPiPaymentSnapshot(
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
  const baseUrl = trimTrailingSlashes(opts.baseUrl);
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
        getErrorMessage(error),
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
        getErrorMessage(error),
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

export type CreateLocationIqGeocoderOptions = {
  token: string;
  fetchImpl?: FetchLike;
  timeoutMs?: number;
};

export function normalizeIsoCountryCode(raw: unknown): string | null {
  if (typeof raw !== "string") {
    return null;
  }
  return /^[a-z]{2}$/i.test(raw) ? raw.toUpperCase() : null;
}

function buildLocationIqReverseUrl(
  token: string,
  coords: { latitude: number; longitude: number },
): string {
  const url = new URL("https://eu1.locationiq.com/v1/reverse");
  url.searchParams.set("key", token);
  url.searchParams.set("lat", String(coords.latitude));
  url.searchParams.set("lon", String(coords.longitude));
  url.searchParams.set("format", "json");
  url.searchParams.set("addressdetails", "1");
  return url.toString();
}

export function createLocationIqGeocoder(
  opts: CreateLocationIqGeocoderOptions,
): GeocoderPort {
  const fetchImpl = opts.fetchImpl ?? fetch;
  const timeoutMs = opts.timeoutMs ?? DEFAULT_TIMEOUT_MS;

  async function requestReverse(
    coords: { latitude: number; longitude: number },
  ): Promise<Record<string, unknown> | null> {
    try {
      const response = await fetchWithTimeout(
        fetchImpl,
        buildLocationIqReverseUrl(opts.token, coords),
        { method: "GET", redirect: "error" },
        timeoutMs,
      );
      if (!response.ok) {
        return null;
      }
      const payload: unknown = await response.json();
      return isRecord(payload) ? payload : null;
    } catch {
      return null;
    }
  }

  return {
    async reverse(coords: {
      latitude: number;
      longitude: number;
    }): Promise<string | null> {
      const payload = await requestReverse(coords);
      if (!payload) {
        return null;
      }
      return typeof payload.display_name === "string"
        ? payload.display_name
        : null;
    },
    async reverseCountryCode(coords: {
      latitude: number;
      longitude: number;
    }): Promise<string | null> {
      const payload = await requestReverse(coords);
      if (!payload) {
        return null;
      }
      const address = payload.address;
      if (!isRecord(address)) {
        return null;
      }
      return normalizeIsoCountryCode(address.country_code);
    },
  };
}
