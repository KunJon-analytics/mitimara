import { createOpenAICompatible } from "@ai-sdk/openai-compatible";
import { createOpenRouter } from "@openrouter/ai-sdk-provider";
import type { LanguageModel } from "ai";

type LanguageModelV4 = Extract<LanguageModel, { specificationVersion: "v4" }>;
type LanguageModelV4CallOptions = Parameters<LanguageModelV4["doGenerate"]>[0];
type LanguageModelV4GenerateResult = Awaited<
  ReturnType<LanguageModelV4["doGenerate"]>
>;
type LanguageModelV4StreamResult = Awaited<
  ReturnType<LanguageModelV4["doStream"]>
>;
type LanguageModelV4Usage = LanguageModelV4GenerateResult["usage"];
type LanguageModelV4StreamPart =
  LanguageModelV4StreamResult["stream"] extends ReadableStream<infer Part>
    ? Part
    : never;

import type { ExifStatus, MilestoneStage } from "@/generated/prisma/enums";
import { createUnsplashSpeciesImageFinder } from "@/lib/ai/adapters/external";
import { createMaraAssistant } from "@/lib/ai/mara";
import {
  DEFAULT_NANOGPT_BASE_URL,
  httpsUrlOrNull,
  resolveAiConfig,
} from "@/lib/ai/rules";
import type {
  AiProviderId,
  AiStepPort,
  TreeRecommendationFields,
  TreeRecommendationStore,
  VectorMatch,
} from "@/lib/ai/types";
import { createTreeVisionScreener } from "@/lib/ai/vision-screener";
import { createTreeRecommendationWorkers } from "@/lib/ai/workers";

type TaskName = "recommender" | "vision" | "chat";

type CliOptions = Readonly<{
  help: boolean;
  json: boolean;
  provider?: AiProviderId;
  only: readonly TaskName[];
  recModel?: string;
  visionModel?: string;
  chatModel?: string;
  baseUrl?: string;
  apiKeyEnv?: string;
  latitude: number;
  longitude: number;
  climateZone: string;
  imageUrls: readonly string[];
  priorImageUrls: readonly string[];
  stage: MilestoneStage;
  expectedTreeCode: string;
  exifStatus: ExifStatus;
  chatPrompt: string;
}>;

type UsageSummary = Readonly<{
  inputTokens: number | null;
  noCacheInputTokens: number | null;
  cacheReadTokens: number | null;
  cacheWriteTokens: number | null;
  outputTokens: number | null;
  textOutputTokens: number | null;
  reasoningTokens: number | null;
  totalTokens: number | null;
}>;

type WireSummary = Readonly<{
  endpoint: string | null;
  httpStatus: number | null;
  requestModel: string | null;
  responseFormatType: string | null;
  reasoningEffort: string | null;
  imageUrlsSent: readonly string[];
  imageDownloadAttempts: number;
}>;

type CostEstimate = Readonly<{
  promptUsdPer1M: number;
  completionUsdPer1M: number;
  estimatedUsd: number | null;
  estimatedPer1kUsd: number | null;
}>;

type ObservedRun = {
  durationMs: number | null;
  ttftMs: number | null;
  usage: UsageSummary | null;
  finishReason: string | null;
  warnings: string[];
  wire: WireSummary;
};

type TaskResult = Readonly<{
  task: TaskName;
  ok: boolean;
  provider: string;
  model: string;
  durationMs: number | null;
  ttftMs: number | null;
  usage: UsageSummary | null;
  cost: CostEstimate | null;
  finishReason: string | null;
  warnings: readonly string[];
  wire: WireSummary;
  output: unknown;
  error?: string;
}>;

type ModelPricing = Readonly<{
  promptUsdPer1M: number;
  completionUsdPer1M: number;
}>;

const DEFAULT_FALLBACK_VISION_IMAGE =
  "https://upload.wikimedia.org/wikipedia/commons/thumb/4/4e/190122-N-JI086-033_%285048389%29.jpg/1280px-190122-N-JI086-033_%285048389%29.jpg";

const VALID_TASKS = new Set<TaskName>(["recommender", "vision", "chat"]);
const VALID_STAGES = new Set<MilestoneStage>([
  "PLANTING",
  "SURVIVAL_90D",
  "SURVIVAL_365D",
]);
const VALID_EXIF_STATUSES = new Set<ExifStatus>([
  "UNKNOWN",
  "VERIFIED",
  "STRIPPED",
  "INVALID",
]);

const STUB_MARA_MATCHES: readonly VectorMatch[] = [
  {
    score: 0.92,
    source: "/docs/verification-and-survival",
    title: "Verification and Survival Rules",
    section: "Local Physical Verification",
    layer: "technical",
    text: "Plant a tree using the live camera shutter, photograph the sapling with its unique 6-character tree code, and wait for 2-of-3 matching local physical verifications within 150 m.",
  },
  {
    score: 0.88,
    source: "/docs/points-and-rewards",
    title: "Points and Rewards",
    section: "28-Day Reward Epochs",
    layer: "plain",
    text: "Verified planters and nearby tree checkers earn shares in 28-day Pi reward epochs. Release 1 and Release 2 are live on Pi Mainnet.",
  },
];

function printUsage(): void {
  console.log(`Usage: pnpm exec tsx --env-file=.env scripts/ai-smoke.ts [options]

Options:
  --provider=nanogpt|openrouter       Override AI_PROVIDER (defaults to resolveAiConfig(env).provider)
  --only=recommender,vision[,chat]    Tasks to run: recommender, vision, chat, or all (default: recommender,vision)
  --rec-model=<model-id>              Override tree recommender model
  --vision-model=<model-id>           Override vision screener model
  --chat-model=<model-id>             Override Mara chat model
  --base-url=<https-url>              Custom OpenAI-compatible base URL (for testing other providers)
  --api-key-env=<ENV_VAR>             Env var holding the API key (default: NANOGPT_API_KEY / OPENROUTER_API_KEY)
  --lat=<number>                      Latitude for recommendation (default: -1.2921)
  --lng=<number>                      Longitude for recommendation (default: 36.8219)
  --climate=<string>                  Climate zone description (default: Tropical savanna (Nairobi, Kenya))
  --image=<https-url>                 Vision image URL (repeatable; defaults to Unsplash lookup or Wikimedia JPEG)
  --prior-image=<https-url>           Prior milestone HTTPS image URL for survival stages (repeatable)
  --stage=PLANTING|SURVIVAL_90D|SURVIVAL_365D   Milestone stage (default: PLANTING)
  --code=<6-char>                     Expected 6-character tree code for PLANTING (default: MTM42A)
  --exif=UNKNOWN|VERIFIED|STRIPPED|INVALID      EXIF status (default: VERIFIED)
  --chat-prompt=<text>                User message when running chat (default: "How do I plant a tree and earn Pi?")
  --json                              Output machine-readable JSON only
  --help                              Show this help text`);
}

function readFlagValue(arg: string, prefix: string): string | null {
  if (!arg.startsWith(prefix)) return null;
  const value = arg.slice(prefix.length).trim();
  if (value.length === 0) {
    throw new Error(`Invalid empty value for ${prefix.slice(0, -1)}`);
  }
  return value;
}

function parseNumberFlag(raw: string, flagName: string): number {
  const value = Number(raw);
  if (!Number.isFinite(value)) {
    throw new Error(`Invalid numeric value for ${flagName}: ${raw}`);
  }
  return value;
}

function parseTasks(raw: string): TaskName[] {
  const normalized = raw.trim().toLowerCase();
  if (normalized === "all") {
    return ["recommender", "vision", "chat"];
  }
  const tasks: TaskName[] = [];
  for (const part of normalized.split(",")) {
    const token = part.trim() as TaskName;
    if (!token) continue;
    if (!VALID_TASKS.has(token)) {
      throw new Error(
        `Invalid --only task "${token}". Expected recommender, vision, chat, or all.`,
      );
    }
    if (!tasks.includes(token)) {
      tasks.push(token);
    }
  }
  if (tasks.length === 0) {
    throw new Error("--only must include at least one task.");
  }
  return tasks;
}

function parseArgs(argv: readonly string[]): CliOptions {
  let help = false;
  let json = false;
  let provider: AiProviderId | undefined;
  let only: TaskName[] = ["recommender", "vision"];
  let recModel: string | undefined;
  let visionModel: string | undefined;
  let chatModel: string | undefined;
  let baseUrl: string | undefined;
  let apiKeyEnv: string | undefined;
  let latitude = -1.2921;
  let longitude = 36.8219;
  let climateZone = "Tropical savanna (Nairobi, Kenya)";
  const imageUrls: string[] = [];
  const priorImageUrls: string[] = [];
  let stage: MilestoneStage = "PLANTING";
  let expectedTreeCode = "MTM42A";
  let exifStatus: ExifStatus = "VERIFIED";
  let chatPrompt = "How do I plant a tree and earn Pi?";

  for (const arg of argv) {
    if (arg === "--help" || arg === "-h") {
      help = true;
      continue;
    }
    if (arg === "--json") {
      json = true;
      continue;
    }

    const providerVal = readFlagValue(arg, "--provider=");
    if (providerVal !== null) {
      const lower = providerVal.toLowerCase();
      if (lower !== "nanogpt" && lower !== "openrouter") {
        throw new Error(
          `Invalid --provider "${providerVal}". Expected nanogpt or openrouter.`,
        );
      }
      provider = lower;
      continue;
    }

    const onlyVal = readFlagValue(arg, "--only=");
    if (onlyVal !== null) {
      only = parseTasks(onlyVal);
      continue;
    }

    const recVal = readFlagValue(arg, "--rec-model=");
    if (recVal !== null) {
      recModel = recVal;
      continue;
    }

    const visionVal = readFlagValue(arg, "--vision-model=");
    if (visionVal !== null) {
      visionModel = visionVal;
      continue;
    }

    const chatVal = readFlagValue(arg, "--chat-model=");
    if (chatVal !== null) {
      chatModel = chatVal;
      continue;
    }

    const baseUrlVal = readFlagValue(arg, "--base-url=");
    if (baseUrlVal !== null) {
      const sanitized = httpsUrlOrNull(baseUrlVal);
      if (sanitized === null) {
        throw new Error(
          `Invalid --base-url "${baseUrlVal}": expected a valid HTTPS URL without credentials.`,
        );
      }
      baseUrl = sanitized.replace(/\/+$/, "");
      continue;
    }

    const apiKeyEnvVal = readFlagValue(arg, "--api-key-env=");
    if (apiKeyEnvVal !== null) {
      apiKeyEnv = apiKeyEnvVal;
      continue;
    }

    const latVal = readFlagValue(arg, "--lat=");
    if (latVal !== null) {
      latitude = parseNumberFlag(latVal, "--lat");
      continue;
    }

    const lngVal = readFlagValue(arg, "--lng=");
    if (lngVal !== null) {
      longitude = parseNumberFlag(lngVal, "--lng");
      continue;
    }

    const climateVal = readFlagValue(arg, "--climate=");
    if (climateVal !== null) {
      climateZone = climateVal;
      continue;
    }

    const imageVal = readFlagValue(arg, "--image=");
    if (imageVal !== null) {
      imageUrls.push(imageVal);
      continue;
    }

    const priorImageVal = readFlagValue(arg, "--prior-image=");
    if (priorImageVal !== null) {
      priorImageUrls.push(priorImageVal);
      continue;
    }

    const stageVal = readFlagValue(arg, "--stage=");
    if (stageVal !== null) {
      const upper = stageVal.toUpperCase() as MilestoneStage;
      if (!VALID_STAGES.has(upper)) {
        throw new Error(
          `Invalid --stage "${stageVal}". Expected PLANTING, SURVIVAL_90D, or SURVIVAL_365D.`,
        );
      }
      stage = upper;
      continue;
    }

    const codeVal = readFlagValue(arg, "--code=");
    if (codeVal !== null) {
      expectedTreeCode = codeVal;
      continue;
    }

    const exifVal = readFlagValue(arg, "--exif=");
    if (exifVal !== null) {
      const upper = exifVal.toUpperCase() as ExifStatus;
      if (!VALID_EXIF_STATUSES.has(upper)) {
        throw new Error(
          `Invalid --exif "${exifVal}". Expected UNKNOWN, VERIFIED, STRIPPED, or INVALID.`,
        );
      }
      exifStatus = upper;
      continue;
    }

    const chatPromptVal = readFlagValue(arg, "--chat-prompt=");
    if (chatPromptVal !== null) {
      chatPrompt = chatPromptVal;
      continue;
    }

    throw new Error(`Unknown option: ${arg}`);
  }

  return {
    help,
    json,
    provider,
    only,
    recModel,
    visionModel,
    chatModel,
    baseUrl,
    apiKeyEnv,
    latitude,
    longitude,
    climateZone,
    imageUrls,
    priorImageUrls,
    stage,
    expectedTreeCode,
    exifStatus,
    chatPrompt,
  };
}

function asRecord(value: unknown): Record<string, unknown> | null {
  return value !== null && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

function toFiniteNumber(value: unknown): number | null {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value === "string" && value.trim().length > 0) {
    const parsed = Number(value);
    if (Number.isFinite(parsed)) return parsed;
  }
  return null;
}

function summarizeUsage(usage: LanguageModelV4Usage | undefined): UsageSummary | null {
  if (!usage) return null;
  const inputTokens = usage.inputTokens?.total ?? null;
  const outputTokens = usage.outputTokens?.total ?? null;
  const totalTokens =
    inputTokens !== null && outputTokens !== null
      ? inputTokens + outputTokens
      : null;

  return {
    inputTokens,
    noCacheInputTokens: usage.inputTokens?.noCache ?? null,
    cacheReadTokens: usage.inputTokens?.cacheRead ?? null,
    cacheWriteTokens: usage.inputTokens?.cacheWrite ?? null,
    outputTokens,
    textOutputTokens: usage.outputTokens?.text ?? null,
    reasoningTokens: usage.outputTokens?.reasoning ?? null,
    totalTokens,
  };
}

function extractImageUrlsFromBody(messages: unknown): string[] {
  if (!Array.isArray(messages)) return [];
  const urls: string[] = [];
  for (const message of messages) {
    const record = asRecord(message);
    if (!record || !Array.isArray(record.content)) continue;
    for (const part of record.content) {
      const partRecord = asRecord(part);
      if (!partRecord || partRecord.type !== "image_url") continue;
      const imageUrlRecord = asRecord(partRecord.image_url);
      if (typeof imageUrlRecord?.url === "string") {
        urls.push(imageUrlRecord.url);
      }
    }
  }
  return urls;
}

function createEmptyWireState() {
  return {
    endpoint: null as string | null,
    httpStatus: null as number | null,
    requestModel: null as string | null,
    responseFormatType: null as string | null,
    reasoningEffort: null as string | null,
    imageUrlsSent: [] as string[],
    imageDownloadAttempts: 0,
  };
}

function createObservedFetch(
  wireState: ReturnType<typeof createEmptyWireState>,
): typeof fetch {
  return async (input, init) => {
    const url =
      typeof input === "string"
        ? input
        : input instanceof URL
          ? input.toString()
          : input.url;
    const method = (init?.method ?? (input instanceof Request ? input.method : "GET")).toUpperCase();

    if (method === "GET") {
      wireState.imageDownloadAttempts += 1;
    } else {
      wireState.endpoint = url;
      if (typeof init?.body === "string") {
        try {
          const parsed = asRecord(JSON.parse(init.body));
          if (parsed) {
            wireState.requestModel =
              typeof parsed.model === "string" ? parsed.model : null;
            const responseFormat = asRecord(parsed.response_format);
            wireState.responseFormatType =
              typeof responseFormat?.type === "string"
                ? responseFormat.type
                : null;
            if (typeof parsed.reasoning_effort === "string") {
              wireState.reasoningEffort = parsed.reasoning_effort;
            } else {
              const reasoning = asRecord(parsed.reasoning);
              if (typeof reasoning?.effort === "string") {
                wireState.reasoningEffort = reasoning.effort;
              }
            }
            wireState.imageUrlsSent = extractImageUrlsFromBody(parsed.messages);
          }
        } catch {
          // Ignore non-JSON bodies; keep metadata empty.
        }
      }
    }

    const response = await fetch(input, init);
    if (method !== "GET") {
      wireState.httpStatus = response.status;
    }
    return response;
  };
}

function observeLanguageModel(
  inner: LanguageModelV4,
  wireState: ReturnType<typeof createEmptyWireState>,
): { model: LanguageModelV4; getMetrics: () => ObservedRun } {
  const observed: ObservedRun = {
    durationMs: null,
    ttftMs: null,
    usage: null,
    finishReason: null,
    warnings: [],
    wire: wireState,
  };

  const wrapped: LanguageModelV4 = {
    specificationVersion: "v4",
    provider: inner.provider,
    modelId: inner.modelId,
    supportedUrls: inner.supportedUrls,
    async doGenerate(
      options: LanguageModelV4CallOptions,
    ): Promise<LanguageModelV4GenerateResult> {
      const started = performance.now();
      try {
        const result = await inner.doGenerate(options);
        observed.durationMs = Math.round(performance.now() - started);
        observed.usage = summarizeUsage(result.usage);
        observed.finishReason =
          result.finishReason.raw ?? result.finishReason.unified;
        observed.warnings = result.warnings.map((warning) =>
          JSON.stringify(warning),
        );
        observed.wire = { ...wireState };
        return result;
      } catch (error) {
        observed.durationMs = Math.round(performance.now() - started);
        observed.wire = { ...wireState };
        throw error;
      }
    },
    async doStream(
      options: LanguageModelV4CallOptions,
    ): Promise<LanguageModelV4StreamResult> {
      const started = performance.now();
      const result = await inner.doStream(options);
      const reader = result.stream.getReader();

      const stream = new ReadableStream<LanguageModelV4StreamPart>({
        async pull(controller) {
          try {
            const { done, value } = await reader.read();
            if (done) {
              if (observed.durationMs === null) {
                observed.durationMs = Math.round(performance.now() - started);
              }
              observed.wire = { ...wireState };
              controller.close();
              return;
            }
            if (value.type === "stream-start") {
              observed.warnings = value.warnings.map((warning) =>
                JSON.stringify(warning),
              );
            } else if (
              value.type === "text-delta" &&
              observed.ttftMs === null
            ) {
              observed.ttftMs = Math.round(performance.now() - started);
            } else if (value.type === "finish") {
              observed.durationMs = Math.round(performance.now() - started);
              observed.usage = summarizeUsage(value.usage);
              observed.finishReason =
                value.finishReason.raw ?? value.finishReason.unified;
              observed.wire = { ...wireState };
            }
            controller.enqueue(value);
          } catch (error) {
            observed.durationMs = Math.round(performance.now() - started);
            observed.wire = { ...wireState };
            controller.error(error);
          }
        },
        async cancel(reason) {
          await reader.cancel(reason);
        },
      });

      return { ...result, stream };
    },
  };

  return {
    model: wrapped,
    getMetrics: () => ({ ...observed, wire: { ...wireState } }),
  };
}

function buildModelForTask(options: {
  provider: AiProviderId;
  baseUrl: string;
  apiKey: string;
  modelId: string;
  task: TaskName;
  useOpenAiCompatible: boolean;
  fetchImpl: typeof fetch;
}): LanguageModelV4 {
  if (options.useOpenAiCompatible) {
    const provider = createOpenAICompatible({
      name: options.provider === "nanogpt" ? "nanogpt" : "openai-compatible",
      baseURL: options.baseUrl,
      apiKey: options.apiKey,
      supportsStructuredOutputs: true,
      fetch: options.fetchImpl,
      ...(options.task === "chat"
        ? {
            transformRequestBody: (args) => ({
              ...args,
              reasoning_effort: "none",
            }),
          }
        : {}),
    });
    return provider.chatModel(options.modelId);
  }

  const openRouter = createOpenRouter({
    apiKey: options.apiKey,
    fetch: options.fetchImpl,
  });
  return options.task === "chat"
    ? openRouter.chat(options.modelId, {
        reasoning: { enabled: false, effort: "none" },
      })
    : openRouter.chat(options.modelId);
}

async function fetchModelPricingMap(
  provider: AiProviderId,
): Promise<ReadonlyMap<string, ModelPricing>> {
  const pricing = new Map<string, ModelPricing>();
  const url =
    provider === "nanogpt"
      ? "https://api.nano-gpt.com/api/v1/models?detailed=true"
      : "https://openrouter.ai/api/v1/models";

  try {
    const response = await fetch(url, {
      method: "GET",
      signal: AbortSignal.timeout(8_000),
    });
    if (!response.ok) return pricing;
    const payload = asRecord(await response.json());
    if (!payload || !Array.isArray(payload.data)) return pricing;

    for (const item of payload.data) {
      const record = asRecord(item);
      const id = typeof record?.id === "string" ? record.id : null;
      const rawPricing = asRecord(record?.pricing);
      if (!id || !rawPricing) continue;

      const rawPrompt = toFiniteNumber(rawPricing.prompt);
      const rawCompletion = toFiniteNumber(rawPricing.completion);
      if (rawPrompt === null || rawCompletion === null) continue;

      // NanoGPT reports USD per 1M tokens; OpenRouter reports USD per 1 token.
      const multiplier = provider === "nanogpt" ? 1 : 1_000_000;
      pricing.set(id, {
        promptUsdPer1M: rawPrompt * multiplier,
        completionUsdPer1M: rawCompletion * multiplier,
      });
    }
  } catch {
    // Pricing lookup is best-effort only.
  }

  return pricing;
}

function estimateCost(
  pricing: ModelPricing | undefined,
  usage: UsageSummary | null,
): CostEstimate | null {
  if (!pricing) return null;
  if (
    !usage ||
    usage.inputTokens === null ||
    usage.outputTokens === null
  ) {
    return {
      promptUsdPer1M: pricing.promptUsdPer1M,
      completionUsdPer1M: pricing.completionUsdPer1M,
      estimatedUsd: null,
      estimatedPer1kUsd: null,
    };
  }

  const estimatedUsd =
    (usage.inputTokens * pricing.promptUsdPer1M +
      usage.outputTokens * pricing.completionUsdPer1M) /
    1_000_000;
  return {
    promptUsdPer1M: pricing.promptUsdPer1M,
    completionUsdPer1M: pricing.completionUsdPer1M,
    estimatedUsd,
    estimatedPer1kUsd: estimatedUsd * 1_000,
  };
}

async function resolveVisionImages(
  cliImages: readonly string[],
): Promise<{ urls: readonly string[]; source: string }> {
  if (cliImages.length > 0) {
    return { urls: cliImages, source: "cli" };
  }

  const unsplashKey = process.env.UNSPLASH_ACCESS_KEY?.trim();
  if (unsplashKey) {
    const finder = createUnsplashSpeciesImageFinder({ accessKey: unsplashKey });
    const found = await finder.find("young sapling planted in soil");
    if (found && httpsUrlOrNull(found)) {
      return { urls: [found], source: "unsplash" };
    }
  }

  return { urls: [DEFAULT_FALLBACK_VISION_IMAGE], source: "wikimedia-fallback" };
}

function createPassthroughStepPort(): AiStepPort {
  return {
    async run<T>(_id: string, fn: () => Promise<T>): Promise<T> {
      return fn();
    },
  };
}

async function runRecommenderTask(
  options: CliOptions,
  context: {
    provider: AiProviderId;
    baseUrl: string;
    apiKey: string;
    modelId: string;
    useOpenAiCompatible: boolean;
    pricing: ReadonlyMap<string, ModelPricing>;
  },
): Promise<TaskResult> {
  const wireState = createEmptyWireState();
  const innerModel = buildModelForTask({
    ...context,
    task: "recommender",
    fetchImpl: createObservedFetch(wireState),
  });
  const observed = observeLanguageModel(innerModel, wireState);

  let completedFields: TreeRecommendationFields | null = null;
  const store: TreeRecommendationStore = {
    async getByRequestId(requestId) {
      return {
        requestId,
        status: "PENDING",
        latitude: options.latitude,
        longitude: options.longitude,
        error: null,
      };
    },
    async createPendingWithDebit() {
      return { outcome: "created", requestId: "smoke-rec", debitKind: "free_rec" };
    },
    async complete(input) {
      completedFields = input.fields;
      return { outcome: "completed", id: "smoke-rec-id" };
    },
    async failAndRefund() {
      return { outcome: "not_pending" };
    },
    async listStalePendingRequestIds() {
      return [];
    },
  };

  const workers = createTreeRecommendationWorkers({
    store,
    model: observed.model,
    climate: { resolve: async () => options.climateZone },
    images: { find: async () => null },
    cost: 0,
  });

  try {
    const outcome = await workers.process(
      "smoke-rec-1",
      createPassthroughStepPort(),
    );
    const metrics = observed.getMetrics();
    const ok = outcome.outcome === "completed" && completedFields !== null;
    return {
      task: "recommender",
      ok,
      provider: context.provider,
      model: context.modelId,
      durationMs: metrics.durationMs,
      ttftMs: metrics.ttftMs,
      usage: metrics.usage,
      cost: estimateCost(context.pricing.get(context.modelId), metrics.usage),
      finishReason: metrics.finishReason,
      warnings: metrics.warnings,
      wire: metrics.wire,
      output: completedFields ?? outcome,
      ...(ok ? {} : { error: "Recommendation did not complete." }),
    };
  } catch (error) {
    const metrics = observed.getMetrics();
    return {
      task: "recommender",
      ok: false,
      provider: context.provider,
      model: context.modelId,
      durationMs: metrics.durationMs,
      ttftMs: metrics.ttftMs,
      usage: metrics.usage,
      cost: estimateCost(context.pricing.get(context.modelId), metrics.usage),
      finishReason: metrics.finishReason,
      warnings: metrics.warnings,
      wire: metrics.wire,
      output: null,
      error: error instanceof Error ? error.message : String(error),
    };
  }
}

async function runVisionTask(
  options: CliOptions,
  context: {
    provider: AiProviderId;
    baseUrl: string;
    apiKey: string;
    modelId: string;
    useOpenAiCompatible: boolean;
    pricing: ReadonlyMap<string, ModelPricing>;
  },
): Promise<TaskResult> {
  const imageSelection = await resolveVisionImages(options.imageUrls);
  const wireState = createEmptyWireState();
  const innerModel = buildModelForTask({
    ...context,
    task: "vision",
    fetchImpl: createObservedFetch(wireState),
  });
  const observed = observeLanguageModel(innerModel, wireState);
  const screener = createTreeVisionScreener({ model: observed.model });

  try {
    const result = await screener.screenMilestone({
      imageUrls: imageSelection.urls,
      priorImageUrls: options.priorImageUrls,
      stage: options.stage,
      expectedTreeCode:
        options.stage === "PLANTING" ? options.expectedTreeCode : undefined,
      exifStatus: options.exifStatus,
      coarseClimateZone: options.climateZone,
    });
    const metrics = observed.getMetrics();
    const ok = result.verdict !== "ERROR";
    return {
      task: "vision",
      ok,
      provider: context.provider,
      model: context.modelId,
      durationMs: metrics.durationMs,
      ttftMs: metrics.ttftMs,
      usage: metrics.usage,
      cost: estimateCost(context.pricing.get(context.modelId), metrics.usage),
      finishReason: metrics.finishReason,
      warnings: metrics.warnings,
      wire: metrics.wire,
      output: {
        imageSource: imageSelection.source,
        inputImages: imageSelection.urls,
        result,
      },
      ...(ok ? {} : { error: result.summary }),
    };
  } catch (error) {
    const metrics = observed.getMetrics();
    return {
      task: "vision",
      ok: false,
      provider: context.provider,
      model: context.modelId,
      durationMs: metrics.durationMs,
      ttftMs: metrics.ttftMs,
      usage: metrics.usage,
      cost: estimateCost(context.pricing.get(context.modelId), metrics.usage),
      finishReason: metrics.finishReason,
      warnings: metrics.warnings,
      wire: metrics.wire,
      output: { imageSource: imageSelection.source, inputImages: imageSelection.urls },
      error: error instanceof Error ? error.message : String(error),
    };
  }
}

async function consumeChatText(response: Response): Promise<string> {
  const raw = await response.text();
  let text = "";
  for (const line of raw.split(/\r?\n/)) {
    if (!line.startsWith("data:")) continue;
    const data = line.slice(5).trim();
    if (!data || data === "[DONE]") continue;
    try {
      const event = asRecord(JSON.parse(data));
      if (event?.type === "text-delta" && typeof event.delta === "string") {
        text += event.delta;
      }
    } catch {
      // Ignore malformed SSE lines.
    }
  }
  return text;
}

async function runChatTask(
  options: CliOptions,
  context: {
    provider: AiProviderId;
    baseUrl: string;
    apiKey: string;
    modelId: string;
    useOpenAiCompatible: boolean;
    pricing: ReadonlyMap<string, ModelPricing>;
  },
): Promise<TaskResult> {
  const wireState = createEmptyWireState();
  const innerModel = buildModelForTask({
    ...context,
    task: "chat",
    fetchImpl: createObservedFetch(wireState),
  });
  const observed = observeLanguageModel(innerModel, wireState);
  const mara = createMaraAssistant({
    model: observed.model,
    retriever: {
      retrieve: async () => STUB_MARA_MATCHES,
    },
  });

  try {
    const request = new Request("http://localhost/api/ai-chat", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        messages: [
          {
            role: "user",
            parts: [{ type: "text", text: options.chatPrompt }],
          },
        ],
      }),
    });
    const response = await mara.respond(request, { tier: "guest" });
    const text = await consumeChatText(response);
    const metrics = observed.getMetrics();
    const ok = response.ok && text.trim().length > 0;
    return {
      task: "chat",
      ok,
      provider: context.provider,
      model: context.modelId,
      durationMs: metrics.durationMs,
      ttftMs: metrics.ttftMs,
      usage: metrics.usage,
      cost: estimateCost(context.pricing.get(context.modelId), metrics.usage),
      finishReason: metrics.finishReason,
      warnings: metrics.warnings,
      wire: metrics.wire,
      output: { status: response.status, text },
      ...(ok ? {} : { error: `Chat returned status ${response.status} or empty text.` }),
    };
  } catch (error) {
    const metrics = observed.getMetrics();
    return {
      task: "chat",
      ok: false,
      provider: context.provider,
      model: context.modelId,
      durationMs: metrics.durationMs,
      ttftMs: metrics.ttftMs,
      usage: metrics.usage,
      cost: estimateCost(context.pricing.get(context.modelId), metrics.usage),
      finishReason: metrics.finishReason,
      warnings: metrics.warnings,
      wire: metrics.wire,
      output: null,
      error: error instanceof Error ? error.message : String(error),
    };
  }
}

function formatUsd(value: number | null): string {
  if (value === null) return "n/a";
  if (value < 0.01) return `$${value.toFixed(6)}`;
  return `$${value.toFixed(4)}`;
}

function formatHumanReport(results: readonly TaskResult[]): void {
  for (const result of results) {
    console.log(`\n=== ${result.task.toUpperCase()} (${result.ok ? "PASS" : "FAIL"}) ===`);
    console.log(`Provider / Model : ${result.provider} / ${result.model}`);
    console.log(
      `Latency          : ${result.durationMs !== null ? `${result.durationMs} ms` : "n/a"}${result.ttftMs !== null ? ` (TTFT ${result.ttftMs} ms)` : ""}`,
    );
    if (result.usage) {
      console.log(
        `Tokens           : in=${result.usage.inputTokens ?? "?"} (cached=${result.usage.cacheReadTokens ?? "?"}) | out=${result.usage.outputTokens ?? "?"} (text=${result.usage.textOutputTokens ?? "?"}, reasoning=${result.usage.reasoningTokens ?? "?"}) | total=${result.usage.totalTokens ?? "?"}`,
      );
    } else {
      console.log("Tokens           : n/a");
    }
    if (result.cost) {
      console.log(
        `Pricing ($/1M)   : in=$${result.cost.promptUsdPer1M.toFixed(4)} / out=$${result.cost.completionUsdPer1M.toFixed(4)} | 1 call=${formatUsd(result.cost.estimatedUsd)} | 1,000 calls=${formatUsd(result.cost.estimatedPer1kUsd)}`,
      );
    } else {
      console.log("Pricing ($/1M)   : n/a");
    }
    console.log(
      `Wire             : status=${result.wire.httpStatus ?? "?"} | response_format=${result.wire.responseFormatType ?? "none"} | reasoning_effort=${result.wire.reasoningEffort ?? "unset"} | image_downloads=${result.wire.imageDownloadAttempts}`,
    );
    if (result.wire.imageUrlsSent.length > 0) {
      console.log(`Images sent      : ${result.wire.imageUrlsSent.join(", ")}`);
    }
    console.log(`Finish reason    : ${result.finishReason ?? "n/a"}`);
    if (result.warnings.length > 0) {
      console.log(`Warnings         : ${result.warnings.join(" | ")}`);
    }
    if (result.error) {
      console.log(`Error            : ${result.error}`);
    }
    console.log("Output:");
    console.log(JSON.stringify(result.output, null, 2));
  }
}

async function main(): Promise<number> {
  const options = parseArgs(process.argv.slice(2));
  if (options.help) {
    printUsage();
    return 0;
  }

  const resolved = resolveAiConfig({
    AI_PROVIDER: options.provider ?? process.env.AI_PROVIDER,
    AI_CHAT_MODEL: options.chatModel ?? process.env.AI_CHAT_MODEL,
    AI_RECOMMENDATION_MODEL:
      options.recModel ?? process.env.AI_RECOMMENDATION_MODEL,
    AI_VISION_MODEL: options.visionModel ?? process.env.AI_VISION_MODEL,
    OPENROUTER_CHAT_MODEL: process.env.OPENROUTER_CHAT_MODEL,
    OPENROUTER_RECOMMENDATION_MODEL: process.env.OPENROUTER_RECOMMENDATION_MODEL,
    OPENROUTER_VISION_MODEL: process.env.OPENROUTER_VISION_MODEL,
    NANOGPT_BASE_URL: options.baseUrl ?? process.env.NANOGPT_BASE_URL,
  });

  const provider = resolved.provider;
  const useOpenAiCompatible =
    provider === "nanogpt" || options.baseUrl !== undefined;
  const baseUrl =
    options.baseUrl ??
    (provider === "nanogpt"
      ? resolved.nanoGptBaseUrl
      : DEFAULT_NANOGPT_BASE_URL);
  const apiKeyEnvName =
    options.apiKeyEnv ??
    (provider === "nanogpt" ? "NANOGPT_API_KEY" : "OPENROUTER_API_KEY");
  const apiKey = process.env[apiKeyEnvName]?.trim();

  if (!apiKey) {
    console.error(
      `Missing required API key environment variable: ${apiKeyEnvName}`,
    );
    return 1;
  }

  const pricing =
    options.baseUrl === undefined
      ? await fetchModelPricingMap(provider)
      : new Map<string, ModelPricing>();

  const results: TaskResult[] = [];
  for (const task of options.only) {
    if (task === "recommender") {
      results.push(
        await runRecommenderTask(options, {
          provider,
          baseUrl,
          apiKey,
          modelId: resolved.models.recommendation,
          useOpenAiCompatible,
          pricing,
        }),
      );
    } else if (task === "vision") {
      results.push(
        await runVisionTask(options, {
          provider,
          baseUrl,
          apiKey,
          modelId: resolved.models.vision,
          useOpenAiCompatible,
          pricing,
        }),
      );
    } else {
      results.push(
        await runChatTask(options, {
          provider,
          baseUrl,
          apiKey,
          modelId: resolved.models.chat,
          useOpenAiCompatible,
          pricing,
        }),
      );
    }
  }

  if (options.json) {
    console.log(JSON.stringify(results, null, 2));
  } else {
    formatHumanReport(results);
  }

  return results.every((result) => result.ok) ? 0 : 1;
}

main()
  .then((exitCode) => {
    process.exitCode = exitCode;
  })
  .catch((error: unknown) => {
    console.error(
      "AI smoke test failed:",
      error instanceof Error ? error.message : String(error),
    );
    process.exitCode = 1;
  });
