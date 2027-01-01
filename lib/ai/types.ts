import type { LanguageModel, UIMessage } from "ai";

import type {
  AiScreenVerdict,
  ExifStatus,
  MilestoneStage,
} from "@/generated/prisma/enums";

export type AiProviderId = "openrouter" | "nanogpt";

export type AiTaskRole = "chat" | "recommendation" | "vision";

export type AiModelRole = AiTaskRole | "visionFallback";

export type ResolvedAiConfig = Readonly<{
  provider: AiProviderId;
  models: Readonly<Record<AiModelRole, string>>;
  nanoGptBaseUrl: string;
}>;

export type AiPortName =
  | "retriever"
  | "embedder"
  | "writer"
  | "store"
  | "events"
  | "climate"
  | "images"
  | "site"
  | "model";

export type AiPortErrorReason = "rejected" | "unavailable";

export class AiPortError extends Error {
  readonly port: AiPortName;
  readonly reason: AiPortErrorReason;
  readonly retryable = true as const;

  constructor(
    port: AiPortName,
    reason: AiPortErrorReason,
    message?: string,
  ) {
    super(message ?? `${port}: ${reason}`);
    this.name = "AiPortError";
    this.port = port;
    this.reason = reason;
  }
}

export type AiStepPort = Readonly<{
  run<T>(id: string, fn: () => Promise<T>): Promise<T>;
}>;

export type KnowledgeLayer = "plain" | "technical" | "app";

export type KnowledgeDocument = Readonly<{
  source: string;
  title: string;
  layer: KnowledgeLayer;
  content: string;
}>;

export type KnowledgeSource = Readonly<{
  loadDocuments(): Promise<readonly KnowledgeDocument[]>;
}>;

export type VectorMatch = Readonly<{
  score: number;
  text: string;
  source?: string;
  title?: string;
  section?: string;
  layer?: KnowledgeLayer;
}>;

export type KnowledgeRecord = Readonly<{
  id: string;
  values: readonly number[];
  metadata: Readonly<{
    text: string;
    source: string;
    title?: string;
    section?: string;
    layer?: KnowledgeLayer;
  }>;
}>;

export type KnowledgeRetriever = Readonly<{
  retrieve(query: string): Promise<readonly VectorMatch[]>;
}>;

export type PassageEmbedder = Readonly<{
  embedPassages(
    texts: readonly string[],
  ): Promise<readonly (readonly number[])[]>;
}>;

export type KnowledgeWriter = Readonly<{
  deleteAll(): Promise<void>;
  upsert(records: readonly KnowledgeRecord[]): Promise<void>;
}>;

export type MaraPolicy = Readonly<{
  maxPayloadBytes: number;
  maxMessages: number;
  maxMessageChars: number;
  maxTotalChars: number;
  retrievalUserTurns: number;
  retrievalQueryMaxChars: number;
  retrievalTopK: number;
  retrievalScoreThreshold: number;
  maxContextChars: number;
  maxOutputTokens: number;
}>;

export type MaraAccessTier = "guest" | "authenticated";

export type MaraRespondOptions = Readonly<{
  tier?: MaraAccessTier;
}>;

export type MaraFailureCode =
  | "payload_too_large"
  | "invalid_json"
  | "invalid_body"
  | "invalid_messages"
  | "too_many_messages"
  | "message_too_long"
  | "total_too_long"
  | "invalid_role"
  | "invalid_final_turn"
  | "empty_final_turn";

export type MaraParseResult =
  | Readonly<{
      ok: true;
      messages: Array<Omit<UIMessage, "id">>;
    }>
  | Readonly<{
      ok: false;
      code: MaraFailureCode;
      message: string;
    }>;

export type MaraAssistant = Readonly<{
  respond(request: Request, options?: MaraRespondOptions): Promise<Response>;
}>;

export type MaraDeps = Readonly<{
  model: LanguageModel;
  retriever: KnowledgeRetriever;
  policy?: Partial<MaraPolicy>;
}>;

export type TreeRecommendationFields = {
  commonName: string;
  scientificName: string;
  description: string;
  plantingSeason: string;
  plantingDepth: string;
  spacing: string;
  wateringNeeds: string;
  sunlightNeeds: string;
  soilRequirements: string;
  growthRate: string;
  matureHeight: string;
  matureWidth: string;
  recommendedClimate: string;
  nativeToRegion: boolean;
  indigenousUses: string;
  carbonSequestration: string;
  wildlifeValue: string;
  otherBenefits: string;
  recommendationReason: string;
};

export type TreeRecommendationStatus = "PENDING" | "COMPLETED" | "FAILED";

export type TreeRecommendationRow = Readonly<{
  requestId: string;
  status: TreeRecommendationStatus;
  latitude: number;
  longitude: number;
  error: string | null;
}>;

export type TreeRecommendationRequestInput = Readonly<{
  userId: string;
  latitude: number;
  longitude: number;
  requestId?: string;
}>;

export type TreeRecommendationRequestResult =
  | Readonly<{
      success: true;
      message: string;
      requestId: string;
    }>
  | Readonly<{
      success: false;
      error: string;
    }>;

export type TreeRecommendationFailResult =
  | Readonly<{ outcome: "failed"; refunded: number }>
  | Readonly<{ outcome: "not_pending" }>;

export type TreeRecommendationCompleteResult =
  | Readonly<{ outcome: "completed"; id: string }>
  | Readonly<{ outcome: "not_pending" }>;

export type TreeRecommendationExpireStaleOptions = Readonly<{
  now?: Date;
  staleAfterMinutes?: number;
  limit?: number;
}>;

export type TreeRecommendationExpireStaleResult = Readonly<{
  scanned: number;
  expired: number;
  skipped: number;
  failed: number;
  refundedPoints: number;
}>;

export type TreeRecommendationDebitKind = "free_rec" | "points";

export type TreeRecommendationCreateResult =
  | Readonly<{
      outcome: "created";
      requestId: string;
      debitKind: TreeRecommendationDebitKind;
    }>
  | Readonly<{ outcome: "insufficient_points" }>
  | Readonly<{
      outcome: "existing";
      requestId: string;
      status: "PENDING" | "COMPLETED";
      debitKind: TreeRecommendationDebitKind | null;
    }>
  | Readonly<{ outcome: "existing_failed"; requestId: string }>
  | Readonly<{ outcome: "conflict" }>
  | Readonly<{ outcome: "too_many_pending" }>;

export type TreeRecommendationStore = Readonly<{
  getByRequestId(requestId: string): Promise<TreeRecommendationRow | null>;
  createPendingWithDebit(
    input: Readonly<{
      userId: string;
      requestId: string;
      latitude: number;
      longitude: number;
      cost: number;
      maxPending?: number;
    }>,
  ): Promise<TreeRecommendationCreateResult>;
  complete(
    input: Readonly<{
      requestId: string;
      fields: TreeRecommendationFields;
      imageUrl: string | null;
    }>,
  ): Promise<TreeRecommendationCompleteResult>;
  failAndRefund(
    input: Readonly<{
      requestId: string;
      error: string;
      refund: number;
      refundKind?: TreeRecommendationDebitKind;
    }>,
  ): Promise<TreeRecommendationFailResult>;
  listStalePendingRequestIds(
    olderThan: Date,
    limit?: number,
  ): Promise<readonly string[]>;
}>;

export type TreeRecommendationEvent = Readonly<{
  id: string;
  name: "tree.recommendation.requested";
  data: Readonly<{
    requestId: string;
    latitude: number;
    longitude: number;
    debitKind?: TreeRecommendationDebitKind;
  }>;
}>;

export type TreeRecommendationEvents = Readonly<{
  send(event: TreeRecommendationEvent): Promise<void>;
}>;

export type ClimateResolver = Readonly<{
  resolve(latitude: number, longitude: number): Promise<string | null>;
}>;

export type SpeciesImageFinder = Readonly<{
  find(commonName: string): Promise<string | null>;
}>;

export type SiteFetcher = Readonly<{
  fetchText(url: string): Promise<string>;
}>;

export type TreeRecommender = Readonly<{
  request(
    input: TreeRecommendationRequestInput,
  ): Promise<TreeRecommendationRequestResult>;
}>;

export type TreeRecommenderDeps = Readonly<{
  store: TreeRecommendationStore;
  events: TreeRecommendationEvents;
  cost: number;
  newRequestId?: () => string;
  maxPending?: number;
}>;

export type TreeRecommendationProcessResult =
  | Readonly<{
      outcome: "completed";
      id: string;
      imageUrl: string | null;
    }>
  | Readonly<{
      outcome: "skipped";
      reason: "not_found" | "terminal";
    }>;

export type TreeRecommendationWorkers = Readonly<{
  process(
    requestId: string,
    steps: AiStepPort,
  ): Promise<TreeRecommendationProcessResult>;
  fail(
    requestId: string,
    steps: AiStepPort,
    refundKind?: TreeRecommendationDebitKind,
  ): Promise<TreeRecommendationFailResult>;
  expireStalePending(
    steps: AiStepPort,
    options?: TreeRecommendationExpireStaleOptions,
  ): Promise<TreeRecommendationExpireStaleResult>;
}>;

export type TreeRecommendationWorkerDeps = Readonly<{
  store: TreeRecommendationStore;
  model: LanguageModel;
  climate: ClimateResolver;
  images: SpeciesImageFinder;
  cost: number;
  generationTimeoutMs?: number;
  maxOutputTokens?: number;
  maxRetries?: number;
  now?: () => Date;
}>;

export type ReindexReport = Readonly<{
  outcome: "no_chunks" | "dry_run" | "reindexed";
  mode?: "repo" | "sitemap";
  byLayer?: Readonly<Record<KnowledgeLayer, number>>;
  pages: number;
  chunks: number;
  embedded: number;
  upserted: number;
}>;

export type KnowledgeIndexer = Readonly<{
  reindex(
    input: Readonly<{
      siteUrl?: string;
      mode?: "repo" | "sitemap";
      dryRun?: boolean;
    }>,
  ): Promise<ReindexReport>;
}>;

export type KnowledgeIndexerDeps = Readonly<{
  fetcher?: SiteFetcher;
  source?: KnowledgeSource;
  embedder: PassageEmbedder;
  writer: KnowledgeWriter;
  chunkSize?: number;
  chunkOverlap?: number;
  batchSize?: number;
}>;

export type AiVisionScreenOutput = Readonly<{
  verdict: "PASS" | "NEEDS_REVIEW" | "REJECT";
  confidence: number;
  hasSaplingInSoil: boolean;
  visibleCodeMatches: boolean | null;
  matchesPriorLandmark: boolean | null;
  suspectedScreenOrStock: boolean;
  summary: string;
}>;

export type VisionScreenRoute =
  | "OPEN_LOCAL"
  | "AI_REJECTED"
  | "OPEN_JURY"
  | "AI_PENDING_RETRY";

export type VisionScreenInput = Readonly<{
  imageUrls: readonly string[];
  stage: MilestoneStage;
  priorImageUrls?: readonly string[];
  expectedTreeCode?: string;
  exifStatus: ExifStatus;
  coarseClimateZone: string;
}>;

export type VisionScreenResult = Readonly<{
  verdict: AiScreenVerdict;
  routeTo: VisionScreenRoute;
  summary: string;
  confidence?: number | null;
  hasSaplingInSoil?: boolean | null;
  visibleCodeMatches?: boolean | null;
  matchesPriorLandmark?: boolean | null;
  suspectedScreenOrStock?: boolean | null;
}>;

export type VerifierContinuityInput = Readonly<{
  planterImageUrls: readonly string[];
  verifierImageUrl: string;
}>;

export type VerifierContinuityResult =
  | Readonly<{
      ok: true;
      matched: boolean;
    }>
  | Readonly<{
      ok: false;
      matched: null;
    }>;

export type TreeVisionScreener = Readonly<{
  screenMilestone(input: VisionScreenInput): Promise<VisionScreenResult>;
  checkVerifierContinuity(
    input: VerifierContinuityInput,
  ): Promise<VerifierContinuityResult>;
}>;

export type TreeVisionScreenerDeps = Readonly<{
  model: LanguageModel;
  fallbackModel?: LanguageModel;
  timeoutMs?: number;
}>;
