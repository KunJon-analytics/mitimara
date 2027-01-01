import { getErrorMessage, trimTrailingSlashes } from "@/lib/shared/guards";

import {
  PI_NOTIFICATION_MAX_BATCH,
  PI_NOTIFICATION_MAX_PER_USER_24H,
  chunkPiNotifications,
  validateNotificationSubroute,
} from "./validation";

const DEFAULT_TIMEOUT_MS = 10_000;
const TIMEOUT_SENTINEL = Symbol("notifications-fetch-timeout");

export type FetchLike = (input: string, init?: RequestInit) => Promise<Response>;

export type PiNotificationInput = {
  readonly id?: string;
  readonly title: string;
  readonly body: string;
  readonly userUid: string;
  readonly subroute: string;
};

export type PiNotificationRateCounts =
  | ReadonlyMap<string, number>
  | Readonly<Record<string, number>>;

export type PiNotificationSendOptions = {
  readonly deliveredCounts24h?: PiNotificationRateCounts;
};

export type PiNotificationSendResult = {
  readonly sentNotificationIds: string[];
  readonly skippedRateLimited: string[];
  readonly failedCount: number;
  readonly requestsSent: number;
  readonly forbidden?: boolean;
};

export type PiNotificationCenterPort = {
  readonly enabled: boolean;
  send(
    notifications: readonly PiNotificationInput[],
    options?: PiNotificationSendOptions,
  ): Promise<PiNotificationSendResult>;
};

export type CreatePiNotificationCenterAdapterOptions = {
  readonly enabled: boolean;
  readonly apiKey: string;
  readonly baseUrl: string;
  readonly fetchImpl?: FetchLike;
  readonly timeoutMs?: number;
};

export function buildPiNotificationUrl(baseUrl: string): string {
  const normalized = trimTrailingSlashes(baseUrl.trim());
  if (!normalized) {
    throw new Error("Pi notification center base URL is required");
  }
  const versioned = normalized.endsWith("/v2") ? normalized : `${normalized}/v2`;
  return `${versioned}/in_app_notifications/notify`;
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

function readDeliveredCount(
  counts: PiNotificationRateCounts | undefined,
  userUid: string,
): number {
  if (!counts) return 0;
  const maybeMap = counts as { get?: (key: string) => number | undefined };
  const raw =
    typeof maybeMap.get === "function"
      ? maybeMap.get(userUid)
      : (counts as Readonly<Record<string, number>>)[userUid];
  return typeof raw === "number" && Number.isFinite(raw) && raw > 0 ? raw : 0;
}

function validateNotificationInput(
  notification: PiNotificationInput,
  index: number,
): void {
  if (
    !notification ||
    typeof notification.title !== "string" ||
    notification.title.trim().length === 0
  ) {
    throw new Error(`Notification at index ${index} requires a title`);
  }
  if (
    typeof notification.body !== "string" ||
    notification.body.trim().length === 0
  ) {
    throw new Error(`Notification at index ${index} requires a body`);
  }
  if (
    typeof notification.userUid !== "string" ||
    notification.userUid.trim().length === 0
  ) {
    throw new Error(`Notification at index ${index} requires a userUid`);
  }
  validateNotificationSubroute(notification.subroute);
}

function emptyResult(): PiNotificationSendResult {
  return {
    sentNotificationIds: [],
    skippedRateLimited: [],
    failedCount: 0,
    requestsSent: 0,
  };
}

export function createPiNotificationCenterAdapter(
  opts: CreatePiNotificationCenterAdapterOptions,
): PiNotificationCenterPort {
  const fetchImpl = opts.fetchImpl ?? fetch;
  const timeoutMs = opts.timeoutMs ?? DEFAULT_TIMEOUT_MS;

  if (!opts.enabled) {
    return {
      enabled: false,
      async send(): Promise<PiNotificationSendResult> {
        return emptyResult();
      },
    };
  }

  const url = buildPiNotificationUrl(opts.baseUrl);
  const authorization = `Key ${opts.apiKey}`;

  return {
    enabled: true,
    async send(
      notifications: readonly PiNotificationInput[],
      options?: PiNotificationSendOptions,
    ): Promise<PiNotificationSendResult> {
      notifications.forEach((notification, index) => {
        validateNotificationInput(notification, index);
      });

      const inFlightByUser = new Map<string, number>();
      const eligible: Array<{
        readonly notification: PiNotificationInput;
        readonly correlationId: string;
      }> = [];
      const skippedRateLimited: string[] = [];

      notifications.forEach((notification, index) => {
        const correlationId = notification.id ?? `${notification.userUid}:${index}`;
        const delivered = readDeliveredCount(
          options?.deliveredCounts24h,
          notification.userUid,
        );
        const inFlight = inFlightByUser.get(notification.userUid) ?? 0;
        if (
          delivered + inFlight >=
          PI_NOTIFICATION_MAX_PER_USER_24H
        ) {
          skippedRateLimited.push(correlationId);
          return;
        }
        inFlightByUser.set(notification.userUid, inFlight + 1);
        eligible.push({ notification, correlationId });
      });

      const sentNotificationIds: string[] = [];
      let failedCount = 0;
      let requestsSent = 0;
      let forbidden = false;

      for (const batch of chunkPiNotifications(
        eligible,
        PI_NOTIFICATION_MAX_BATCH,
      )) {
        requestsSent += 1;
        const payload = {
          notifications: batch.map(({ notification }) => ({
            title: notification.title,
            body: notification.body,
            user_uid: notification.userUid,
            subroute: notification.subroute,
          })),
        };

        let response: Response;
        try {
          response = await fetchWithTimeout(
            fetchImpl,
            url,
            {
              method: "POST",
              redirect: "error",
              headers: {
                Authorization: authorization,
                "Content-Type": "application/json",
              },
              body: JSON.stringify(payload),
            },
            timeoutMs,
          );
        } catch (error) {
          failedCount += batch.length;
          console.warn(
            `[notifications] Pi notification center request failed: ${getErrorMessage(error)}`,
          );
          continue;
        }

        if (response.status === 403) {
          forbidden = true;
          failedCount += batch.length;
          console.warn(
            "[notifications] Pi notification center returned 403 (missing in_app_notifications scope or unapproved app)",
          );
          break;
        }

        if (!response.ok) {
          failedCount += batch.length;
          console.warn(
            `[notifications] Pi notification center request failed with status ${response.status}`,
          );
          continue;
        }

        for (const item of batch) {
          sentNotificationIds.push(item.correlationId);
        }
      }

      const result: PiNotificationSendResult = {
        sentNotificationIds,
        skippedRateLimited,
        failedCount,
        requestsSent,
      };
      return forbidden ? { ...result, forbidden: true } : result;
    },
  };
}
