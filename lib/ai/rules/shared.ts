import { z } from "zod";
import { verificationV2Config } from "@/config/rules";
import type { MilestoneStage } from "@/generated/prisma/enums";

import type {
  AiModelRole,
  AiProviderId,
  AiVisionScreenOutput,
  ResolvedAiConfig,
  VisionScreenRoute,
} from "../types";

export const DEFAULT_CHAT_MODEL = "nvidia/nemotron-3.5-super-vl:free";
export const DEFAULT_RECOMMENDATION_MODEL = "z-ai/glm-5.3:free";
export const DEFAULT_VISION_MODEL = "google/gemini-2.5-flash";
export const DEFAULT_VISION_FALLBACK_MODEL_OPENROUTER =
  "google/gemma-4-26b-a4b-it:free";
export const DEFAULT_VISION_FALLBACK_MODEL_NANOGPT = "qwen/qwen3.8-flash";
export const DEFAULT_PINECONE_NAMESPACE = "mitimura-testnet";
export const DEFAULT_AI_PROVIDER: AiProviderId = "openrouter";
export const DEFAULT_NANOGPT_BASE_URL = "https://api.nano-gpt.com/api/v1";
export const CLOUDINARY_VISION_TRANSFORM = "c_limit,w_1024,h_1024,q_auto:good";

export const AI_PROVIDER_DEFAULT_MODELS: Readonly<
  Record<AiProviderId, Readonly<Record<AiModelRole, string>>>
> = Object.freeze({
  openrouter: Object.freeze({
    chat: DEFAULT_CHAT_MODEL,
    recommendation: DEFAULT_RECOMMENDATION_MODEL,
    vision: DEFAULT_VISION_MODEL,
    visionFallback: DEFAULT_VISION_FALLBACK_MODEL_OPENROUTER,
  }),
  nanogpt: Object.freeze({
    chat: "deepseek/deepseek-v4.1-flash-1214",
    recommendation: "openai/gpt-6-luna",
    vision: "google/gemini-3.5-flash-lite",
    visionFallback: DEFAULT_VISION_FALLBACK_MODEL_NANOGPT,
  }),
});

export type ResolveAiConfigInput = Readonly<{
  AI_PROVIDER?: string;
  AI_CHAT_MODEL?: string;
  AI_RECOMMENDATION_MODEL?: string;
  AI_VISION_MODEL?: string;
  AI_VISION_FALLBACK_MODEL?: string;
  OPENROUTER_CHAT_MODEL?: string;
  OPENROUTER_RECOMMENDATION_MODEL?: string;
  OPENROUTER_VISION_MODEL?: string;
  OPENROUTER_VISION_FALLBACK_MODEL?: string;
  NANOGPT_BASE_URL?: string;
}>;

function trimmedNonEmpty(value: string | undefined): string | undefined {
  if (typeof value !== "string") return undefined;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : undefined;
}

export function httpsUrlOrNull(raw: string): string | null {
  if (typeof raw !== "string") return null;
  const value = raw.trim();
  if (value.length === 0) return null;
  let parsed: URL;
  try {
    parsed = new URL(value);
  } catch {
    return null;
  }
  if (parsed.protocol !== "https:") return null;
  if (parsed.username !== "" || parsed.password !== "") return null;
  if (parsed.hostname.length === 0) return null;
  return value;
}

export function resolveAiConfig(
  input: ResolveAiConfigInput = {},
): ResolvedAiConfig {
  const rawProvider = trimmedNonEmpty(input.AI_PROVIDER)?.toLowerCase();
  const provider: AiProviderId =
    rawProvider === "nanogpt" ? "nanogpt" : DEFAULT_AI_PROVIDER;

  const roleOverrides: Record<
    AiModelRole,
    Readonly<{ ai?: string; openrouter?: string }>
  > = {
    chat: {
      ai: input.AI_CHAT_MODEL,
      openrouter: input.OPENROUTER_CHAT_MODEL,
    },
    recommendation: {
      ai: input.AI_RECOMMENDATION_MODEL,
      openrouter: input.OPENROUTER_RECOMMENDATION_MODEL,
    },
    vision: {
      ai: input.AI_VISION_MODEL,
      openrouter: input.OPENROUTER_VISION_MODEL,
    },
    visionFallback: {
      ai: input.AI_VISION_FALLBACK_MODEL,
      openrouter: input.OPENROUTER_VISION_FALLBACK_MODEL,
    },
  };

  const resolveRoleModel = (role: AiModelRole): string => {
    const overrides = roleOverrides[role];
    const aiOverride = trimmedNonEmpty(overrides.ai);
    if (aiOverride !== undefined) return aiOverride;
    if (provider === "openrouter") {
      const openRouterOverride = trimmedNonEmpty(overrides.openrouter);
      if (openRouterOverride !== undefined) return openRouterOverride;
    }
    return AI_PROVIDER_DEFAULT_MODELS[provider][role];
  };

  const models: Record<AiModelRole, string> = {
    chat: resolveRoleModel("chat"),
    recommendation: resolveRoleModel("recommendation"),
    vision: resolveRoleModel("vision"),
    visionFallback: resolveRoleModel("visionFallback"),
  };

  const rawBaseUrl = trimmedNonEmpty(input.NANOGPT_BASE_URL);
  const validBaseUrl = rawBaseUrl ? httpsUrlOrNull(rawBaseUrl) : null;
  const strippedBaseUrl = validBaseUrl?.replace(/\/+$/, "") ?? "";
  const nanoGptBaseUrl =
    strippedBaseUrl.length > 0 ? strippedBaseUrl : DEFAULT_NANOGPT_BASE_URL;

  return Object.freeze({
    provider,
    models: Object.freeze(models),
    nanoGptBaseUrl,
  });
}

export function optimizeCloudinaryVisionUrl(rawUrl: string): string {
  if (typeof rawUrl !== "string" || rawUrl.length === 0) return rawUrl;

  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    return rawUrl;
  }

  if (parsed.protocol !== "https:") return rawUrl;
  if (parsed.hostname !== "res.cloudinary.com") return rawUrl;
  if (parsed.search !== "" || parsed.hash !== "") return rawUrl;
  if (parsed.username !== "" || parsed.password !== "") return rawUrl;

  const pathname = parsed.pathname;
  if (!pathname.startsWith("/")) return rawUrl;
  const segments = pathname.slice(1).split("/");
  if (segments.length < 4) return rawUrl;
  if (segments.some((segment) => segment.length === 0)) return rawUrl;

  const [cloud, resourceType, deliveryType, nextSegment] = segments;
  if (
    cloud === undefined ||
    resourceType !== "image" ||
    deliveryType !== "upload" ||
    nextSegment === undefined
  ) {
    return rawUrl;
  }

  if (nextSegment.includes(",") || /^(?:[a-z]{1,3}_|t_)/.test(nextSegment)) {
    return rawUrl;
  }

  const transformedSegments = [
    cloud,
    resourceType,
    deliveryType,
    CLOUDINARY_VISION_TRANSFORM,
    ...segments.slice(3),
  ];
  parsed.pathname = `/${transformedSegments.join("/")}`;
  return parsed.toString();
}

export const aiVisionScreenSchema: z.ZodType<AiVisionScreenOutput> = z.object({
  verdict: z
    .enum(["PASS", "NEEDS_REVIEW", "REJECT"])
    .describe("Overall AI pre-screen verdict"),
  confidence: z
    .number()
    .min(0)
    .max(1)
    .describe("Confidence in the verdict, from 0 to 1"),
  hasSaplingInSoil: z
    .boolean()
    .describe("Whether a real sapling is visible in soil"),
  visibleCodeMatches: z
    .boolean()
    .nullable()
    .describe("Whether the visible tree code matches, or null if not shown"),
  matchesPriorLandmark: z
    .boolean()
    .nullable()
    .describe("Whether the landmark matches the prior image, or null"),
  suspectedScreenOrStock: z
    .boolean()
    .describe("Whether the image looks like a screenshot or stock photo"),
  summary: z
    .string()
    .max(240)
    .describe("Short explanation of the verdict, at most 240 characters"),
});

export const verifierContinuitySchema = z.object({
  sameTree: z
    .boolean()
    .describe(
      "Whether both photos depict the same tree/sapling and surrounding ground landmarks",
    ),
  summary: z
    .string()
    .max(240)
    .optional()
    .describe("Short explanation of the comparison, at most 240 characters"),
});

export type AiScreenRoutingOptions = Readonly<{
  threshold?: number;
  stage?: MilestoneStage;
}>;

export function decideAiScreenRouting(
  result: AiVisionScreenOutput | null,
  options?: number | AiScreenRoutingOptions,
): VisionScreenRoute {
  const resolved: AiScreenRoutingOptions =
    typeof options === "number" ? { threshold: options } : (options ?? {});
  const threshold =
    resolved.threshold ?? verificationV2Config.aiRejectConfidenceThreshold;

  if (result === null || typeof result !== "object") {
    return "AI_PENDING_RETRY";
  }

  if (
    result.matchesPriorLandmark === false &&
    (resolved.stage === undefined ||
      resolved.stage === "SURVIVAL_90D" ||
      resolved.stage === "SURVIVAL_365D")
  ) {
    return "OPEN_JURY";
  }

  if (
    result.verdict === "REJECT" &&
    typeof result.confidence === "number" &&
    Number.isFinite(result.confidence) &&
    result.confidence >= threshold
  ) {
    return "AI_REJECTED";
  }
  return "OPEN_LOCAL";
}
