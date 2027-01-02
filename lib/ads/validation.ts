import * as z from "zod";

import { adRewardConfig, operationalPointsConfig } from "@/config/rules";

import type {
  AdRewardType,
  RewardedAdMediatorAckStatus,
  RewardedAdStatusDTO,
  VerifyRewardedAdInput,
} from "./types";

export const AD_ID_PATTERN = /^[A-Za-z0-9_-]{1,128}$/;

export const REWARD_TYPES: readonly AdRewardType[] = Object.freeze([
  "OPERATIONAL_POINTS",
  "FREE_AI_REC",
]);

export const rewardedAdStatusDtoSchema = z.object({
  identifier: z.string().min(1),
  mediator_ack_status: z
    .enum(["granted", "revoked", "failed"])
    .nullable(),
  mediator_granted_at: z
    .string()
    .nullable()
    .optional()
    .transform((value) => value ?? null),
  mediator_revoked_at: z
    .string()
    .nullable()
    .optional()
    .transform((value) => value ?? null),
});

const verifyRewardedAdInputSchema = z.object({
  adId: z
    .string()
    .trim()
    .min(1)
    .max(128)
    .regex(AD_ID_PATTERN, "Invalid adId"),
  rewardType: z.enum(["OPERATIONAL_POINTS", "FREE_AI_REC"]),
});

export type VerifyRewardedAdParseResult =
  | { readonly ok: true; readonly value: VerifyRewardedAdInput }
  | { readonly ok: false };

export function validateAdId(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const trimmed = raw.trim();
  if (trimmed.length === 0) return null;
  return AD_ID_PATTERN.test(trimmed) ? trimmed : null;
}

export function isAdRewardType(raw: unknown): raw is AdRewardType {
  return raw === "OPERATIONAL_POINTS" || raw === "FREE_AI_REC";
}

export function parseVerifyRewardedAdInput(
  input: unknown,
): VerifyRewardedAdParseResult {
  const parsed = verifyRewardedAdInputSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false };
  }
  return {
    ok: true,
    value: {
      adId: parsed.data.adId,
      rewardType: parsed.data.rewardType,
    },
  };
}

export function parseRewardedAdStatusDto(
  raw: unknown,
): RewardedAdStatusDTO | null {
  const parsed = rewardedAdStatusDtoSchema.safeParse(raw);
  if (!parsed.success) return null;
  const ack = parsed.data.mediator_ack_status as RewardedAdMediatorAckStatus;
  return {
    identifier: parsed.data.identifier,
    mediator_ack_status: ack,
    mediator_granted_at: parsed.data.mediator_granted_at,
    mediator_revoked_at: parsed.data.mediator_revoked_at,
  };
}

const DAY_MS = 24 * 60 * 60 * 1000;

export function getUtcDayWindow(now: Date): { start: Date; end: Date } {
  if (Number.isNaN(now.getTime())) {
    throw new RangeError("Invalid date for UTC day window");
  }
  const startMs = Date.UTC(
    now.getUTCFullYear(),
    now.getUTCMonth(),
    now.getUTCDate(),
  );
  return {
    start: new Date(startMs),
    end: new Date(startMs + DAY_MS),
  };
}

export function computeRewardedPointsDelta(
  currentPoints: number,
  pointsPerAd: number = adRewardConfig.pointsPerRewardedAd,
  softCap: number = operationalPointsConfig.activitySoftCap,
): number {
  if (!Number.isFinite(currentPoints) || !Number.isFinite(pointsPerAd)) {
    return 0;
  }
  if (!Number.isFinite(softCap)) {
    return 0;
  }
  const safeCurrent = Math.max(0, currentPoints);
  const safePerAd = Math.max(0, pointsPerAd);
  return Math.max(0, Math.min(safePerAd, softCap - safeCurrent));
}
