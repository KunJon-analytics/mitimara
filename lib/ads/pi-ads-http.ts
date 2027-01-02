import { getErrorMessage, trimTrailingSlashes } from "@/lib/shared/guards";

import type { PiAdsPlatformClient, PiAdsPlatformResult } from "./types";
import { parseRewardedAdStatusDto } from "./validation";

const DEFAULT_BASE_URL = "https://api.minepi.com";
const DEFAULT_TIMEOUT_MS = 10_000;
const TIMEOUT_SENTINEL = Symbol("ads-fetch-timeout");

export type PiAdsFetchLike = (
  input: string,
  init?: RequestInit,
) => Promise<Response>;

export type CreatePiAdsHttpClientOptions = {
  readonly apiKey: string;
  readonly baseUrl?: string;
  readonly fetchFn?: PiAdsFetchLike;
  readonly timeoutMs?: number;
};

export function buildPiAdsStatusUrl(baseUrl: string, adId: string): string {
  const normalized = trimTrailingSlashes(baseUrl.trim());
  if (!normalized) {
    throw new Error("Pi Ads API base URL is required");
  }
  const versioned = normalized.endsWith("/v2") ? normalized : `${normalized}/v2`;
  return `${versioned}/ads_network/status/${encodeURIComponent(adId)}`;
}

async function fetchWithTimeout(
  fetchImpl: PiAdsFetchLike,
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

export function createPiAdsHttpClient(
  options: CreatePiAdsHttpClientOptions,
): PiAdsPlatformClient {
  const apiKey = options.apiKey.trim();
  if (!apiKey) {
    throw new Error("Pi Ads API key is required");
  }
  const rawBaseUrl = options.baseUrl ?? DEFAULT_BASE_URL;
  const normalized = trimTrailingSlashes(rawBaseUrl.trim());
  if (!normalized) {
    throw new Error("Pi Ads API base URL is required");
  }
  const baseUrl = normalized.endsWith("/v2")
    ? normalized
    : `${normalized}/v2`;
  const authorization = `Key ${apiKey}`;
  const fetchImpl = options.fetchFn ?? fetch;
  const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;

  return {
    async getRewardedAdStatus(adId: string): Promise<PiAdsPlatformResult> {
      const url = buildPiAdsStatusUrl(baseUrl, adId);
      let response: Response;
      try {
        response = await fetchWithTimeout(
          fetchImpl,
          url,
          {
            method: "GET",
            redirect: "error",
            headers: { Authorization: authorization },
          },
          timeoutMs,
        );
      } catch (error) {
        return {
          ok: false,
          reason: "network",
          message: getErrorMessage(error, "Pi Ads request failed"),
        };
      }

      if (!response.ok) {
        return {
          ok: false,
          reason: "http",
          status: response.status,
          message: `Pi Ads API request failed with status ${response.status}`,
        };
      }

      let payload: unknown;
      try {
        payload = await response.json();
      } catch {
        return {
          ok: false,
          reason: "malformed",
          message: "Malformed Pi Ads status response",
        };
      }

      const dto = parseRewardedAdStatusDto(payload);
      if (!dto) {
        return {
          ok: false,
          reason: "malformed",
          message: "Malformed Pi Ads status response",
        };
      }

      return { ok: true, dto };
    },
  };
}
