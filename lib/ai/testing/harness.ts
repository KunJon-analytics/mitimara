import type { MockLanguageModelV4 } from "ai/test";

import { createMaraAssistant } from "../mara";
import { createTreeRecommender } from "../recommender";
import { createKnowledgeIndexer } from "../reindex";
import { createTreeRecommendationWorkers } from "../workers";
import type {
  KnowledgeIndexer,
  MaraAssistant,
  MaraPolicy,
  TreeRecommendationWorkers,
  TreeRecommender,
} from "../types";
import {
  createRecordingTreeRecommendationEvents,
  createScriptedClimateResolver,
  createScriptedKnowledgeRetriever,
  createScriptedKnowledgeSource,
  createScriptedKnowledgeWriter,
  createScriptedPassageEmbedder,
  createScriptedSiteFetcher,
  createScriptedSpeciesImageFinder,
  createSimulatedAiStepPort,
  type RecordingTreeRecommendationEvents,
  type ScriptedClimateResolver,
  type ScriptedKnowledgeRetriever,
  type ScriptedKnowledgeSource,
  type ScriptedKnowledgeWriter,
  type ScriptedPassageEmbedder,
  type ScriptedSiteFetcher,
  type ScriptedSpeciesImageFinder,
} from "./fakes";
import {
  createInMemoryTreeRecommendationStore,
  createMockFailingModel,
  createMockStreamingTextModel,
  createMockStructuredOutputModel,
  DEFAULT_TEST_RECOMMENDATION,
  type InMemoryTreeRecommendationStore,
} from "./models-and-store";

export type TestAiHarnessOverrides = Readonly<{
  cost?: number;
  policy?: Partial<MaraPolicy>;
  newRequestId?: () => string;
  maraModel?: MockLanguageModelV4;
  recommendationModel?: MockLanguageModelV4;
  retriever?: ScriptedKnowledgeRetriever;
  store?: InMemoryTreeRecommendationStore;
  events?: RecordingTreeRecommendationEvents;
  climate?: ScriptedClimateResolver;
  images?: ScriptedSpeciesImageFinder;
  fetcher?: ScriptedSiteFetcher;
  source?: ScriptedKnowledgeSource;
  embedder?: ScriptedPassageEmbedder;
  writer?: ScriptedKnowledgeWriter;
  reindex?: Readonly<{
    chunkSize?: number;
    chunkOverlap?: number;
    batchSize?: number;
  }>;
  timeline?: string[];
}>;

export function createTestAiHarness(overrides: TestAiHarnessOverrides = {}) {
  const timeline = overrides.timeline ?? [];
  let requestSequence = 0;

  const maraModel =
    overrides.maraModel ??
    createMockStreamingTextModel("Hello from Mara.");
  const recommendationModel =
    overrides.recommendationModel ??
    createMockStructuredOutputModel(DEFAULT_TEST_RECOMMENDATION);
  const retriever =
    overrides.retriever ??
    createScriptedKnowledgeRetriever({ timeline });
  const store =
    overrides.store ??
    createInMemoryTreeRecommendationStore({ timeline });
  const events =
    overrides.events ??
    createRecordingTreeRecommendationEvents({ timeline });
  const climate =
    overrides.climate ??
    createScriptedClimateResolver({ timeline });
  const images =
    overrides.images ??
    createScriptedSpeciesImageFinder({ timeline });
  const fetcher =
    overrides.fetcher ??
    createScriptedSiteFetcher({ timeline });
  const source =
    overrides.source ??
    createScriptedKnowledgeSource({ timeline });
  const embedder =
    overrides.embedder ??
    createScriptedPassageEmbedder({ timeline });
  const writer =
    overrides.writer ??
    createScriptedKnowledgeWriter({ timeline });

  const cost = overrides.cost ?? 2;
  const newRequestId =
    overrides.newRequestId ??
    (() => {
      requestSequence += 1;
      return `req-${requestSequence}`;
    });

  const mara: MaraAssistant = createMaraAssistant({
    model: maraModel,
    retriever,
    policy: overrides.policy,
  });
  const recommender: TreeRecommender = createTreeRecommender({
    store,
    events,
    cost,
    newRequestId,
  });
  const workers: TreeRecommendationWorkers =
    createTreeRecommendationWorkers({
      store,
      model: recommendationModel,
      climate,
      images,
      cost,
    });
  const indexer: KnowledgeIndexer = createKnowledgeIndexer({
    fetcher,
    source,
    embedder,
    writer,
    chunkSize: overrides.reindex?.chunkSize,
    chunkOverlap: overrides.reindex?.chunkOverlap,
    batchSize: overrides.reindex?.batchSize,
  });

  return {
    timeline,
    cost,
    maraModel,
    recommendationModel,
    mara,
    recommender,
    workers,
    indexer,
    retriever,
    store,
    events,
    climate,
    images,
    fetcher,
    source,
    embedder,
    writer,
    stepPort: createSimulatedAiStepPort(),
    createStepPort: createSimulatedAiStepPort,
    streamingModel: createMockStreamingTextModel,
    structuredModel: createMockStructuredOutputModel,
    failingModel: createMockFailingModel,
  };
}

export type TestAiHarness = ReturnType<typeof createTestAiHarness>;
