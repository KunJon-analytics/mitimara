import type { LanguageModel } from "ai";

import { TREE_RECOMMENDATION_COST, verificationV2Config } from "@/config/rules";

import {
  createClimateZoneResolver,
  createInngestAiStepPort,
  createInngestTreeRecommendationEvents,
  createPineconeKnowledgeWriter,
  createPineconePassageEmbedder,
  createPineconeRetriever,
  createPrismaTreeRecommendationStore,
  createSiteFetcher,
  createUnsplashSpeciesImageFinder,
} from "./adapters";
import { loadRepoKnowledgeDocuments } from "./knowledge";
import { createMaraAssistant } from "./mara";
import { createTreeRecommender } from "./recommender";
import { createKnowledgeIndexer } from "./reindex";
import { DEFAULT_PINECONE_NAMESPACE, resolveAiConfig } from "./rules";
import type {
  AiModelRole,
  KnowledgeIndexer,
  MaraAssistant,
  TreeRecommendationWorkers,
  TreeRecommender,
  TreeVisionScreener,
} from "./types";
import { createTreeVisionScreener } from "./vision-screener";
import {
  createTreeRecommendationRecovery,
  createTreeRecommendationWorkers,
} from "./workers";

type Env = (typeof import("@/env.mjs"))["env"];

let cachedEnv: Env | undefined;

async function getEnv(): Promise<Env> {
  if (!cachedEnv) {
    const { env } = await import("@/env.mjs");
    cachedEnv = env;
  }
  return cachedEnv;
}

let openRouterPromise:
  | Promise<import("@openrouter/ai-sdk-provider").OpenRouterProvider>
  | undefined;

async function getOpenRouter() {
  if (!openRouterPromise) {
    openRouterPromise = (async () => {
      const [{ createOpenRouter }, env] = await Promise.all([
        import("@openrouter/ai-sdk-provider"),
        getEnv(),
      ]);
      const apiKey = env.OPENROUTER_API_KEY?.trim();
      if (!apiKey) {
        throw new Error(
          "OPENROUTER_API_KEY is required when AI_PROVIDER=openrouter",
        );
      }
      return createOpenRouter({ apiKey });
    })().catch((error: unknown) => {
      openRouterPromise = undefined;
      throw error;
    });
  }
  return openRouterPromise;
}

type NanoGptProvider =
  import("@ai-sdk/openai-compatible").OpenAICompatibleProvider;

let nanoGptPromise: Promise<NanoGptProvider> | undefined;
let nanoGptChatPromise: Promise<NanoGptProvider> | undefined;

async function createNanoGptProvider(
  disableReasoning: boolean,
): Promise<NanoGptProvider> {
  const [{ createOpenAICompatible }, env] = await Promise.all([
    import("@ai-sdk/openai-compatible"),
    getEnv(),
  ]);
  const apiKey = env.NANOGPT_API_KEY?.trim();
  if (!apiKey) {
    throw new Error("NANOGPT_API_KEY is required when AI_PROVIDER=nanogpt");
  }
  const { nanoGptBaseUrl } = resolveAiConfig(env);
  return createOpenAICompatible({
    name: "nanogpt",
    baseURL: nanoGptBaseUrl,
    apiKey,
    supportsStructuredOutputs: true,
    ...(disableReasoning
      ? {
          transformRequestBody: (args) => ({
            ...args,
            reasoning_effort: "none",
          }),
        }
      : {}),
  });
}

async function getNanoGpt(options?: { disableReasoning?: boolean }) {
  if (options?.disableReasoning === true) {
    if (!nanoGptChatPromise) {
      nanoGptChatPromise = createNanoGptProvider(true).catch(
        (error: unknown) => {
          nanoGptChatPromise = undefined;
          throw error;
        },
      );
    }
    return nanoGptChatPromise;
  }

  if (!nanoGptPromise) {
    nanoGptPromise = createNanoGptProvider(false).catch((error: unknown) => {
      nanoGptPromise = undefined;
      throw error;
    });
  }
  return nanoGptPromise;
}

async function getLanguageModel(role: AiModelRole): Promise<LanguageModel> {
  const env = await getEnv();
  const config = resolveAiConfig(env);
  const modelId = config.models[role];

  if (config.provider === "nanogpt") {
    if (role === "chat") {
      const nanoGpt = await getNanoGpt({ disableReasoning: true });
      return nanoGpt.chatModel(modelId);
    }
    const nanoGpt = await getNanoGpt();
    return nanoGpt.chatModel(modelId);
  }

  const openRouter = await getOpenRouter();
  if (role === "chat") {
    return openRouter.chat(modelId, {
      reasoning: { enabled: false, effort: "none" },
    });
  }
  return openRouter.chat(modelId);
}

let pineconePromise:
  | Promise<import("@pinecone-database/pinecone").Pinecone>
  | undefined;

async function getPinecone() {
  if (!pineconePromise) {
    pineconePromise = (async () => {
      const [{ Pinecone }, env] = await Promise.all([
        import("@pinecone-database/pinecone"),
        getEnv(),
      ]);
      return new Pinecone({ apiKey: env.PINECONE_API_KEY });
    })().catch((error: unknown) => {
      pineconePromise = undefined;
      throw error;
    });
  }
  return pineconePromise;
}

let pineconeNamespacePromise: Promise<string> | undefined;

async function getPineconeNamespace(): Promise<string> {
  if (!pineconeNamespacePromise) {
    pineconeNamespacePromise = getEnv()
      .then(
        (env) =>
          env.PINECONE_NAMESPACE?.trim() || DEFAULT_PINECONE_NAMESPACE,
      )
      .catch((error: unknown) => {
        pineconeNamespacePromise = undefined;
        throw error;
      });
  }
  return pineconeNamespacePromise;
}

let maraAssistantPromise: Promise<MaraAssistant> | undefined;

async function getMaraAssistant(): Promise<MaraAssistant> {
  if (!maraAssistantPromise) {
    maraAssistantPromise = (async () => {
      const [model, pinecone, namespace, env] = await Promise.all([
        getLanguageModel("chat"),
        getPinecone(),
        getPineconeNamespace(),
        getEnv(),
      ]);
      return createMaraAssistant({
        model,
        retriever: createPineconeRetriever({
          inference: pinecone.inference,
          index: pinecone.index(env.PINECONE_INDEX),
          namespace,
        }),
      });
    })().catch((error: unknown) => {
      maraAssistantPromise = undefined;
      throw error;
    });
  }
  return maraAssistantPromise;
}

let treeRecommenderPromise: Promise<TreeRecommender> | undefined;

async function getTreeRecommender(): Promise<TreeRecommender> {
  if (!treeRecommenderPromise) {
    treeRecommenderPromise = (async () => {
      const [{ prisma }, { inngest }] = await Promise.all([
        import("@/lib/prisma"),
        import("@/inngest/client"),
      ]);
      return createTreeRecommender({
        store: createPrismaTreeRecommendationStore(prisma),
        events: createInngestTreeRecommendationEvents((event) =>
          inngest.send({
            id: event.id,
            name: event.name,
            data: {
              requestId: event.data.requestId,
              latitude: event.data.latitude,
              longitude: event.data.longitude,
              debitKind: event.data.debitKind,
            },
          }),
        ),
        cost: TREE_RECOMMENDATION_COST,
      });
    })().catch((error: unknown) => {
      treeRecommenderPromise = undefined;
      throw error;
    });
  }
  return treeRecommenderPromise;
}

let treeRecommendationWorkersPromise:
  | Promise<TreeRecommendationWorkers>
  | undefined;

async function getTreeRecommendationWorkers(): Promise<TreeRecommendationWorkers> {
  if (!treeRecommendationWorkersPromise) {
    treeRecommendationWorkersPromise = (async () => {
      const [model, { prisma }, env] = await Promise.all([
        getLanguageModel("recommendation"),
        import("@/lib/prisma"),
        getEnv(),
      ]);
      return createTreeRecommendationWorkers({
        store: createPrismaTreeRecommendationStore(prisma),
        model,
        climate: createClimateZoneResolver(),
        images: createUnsplashSpeciesImageFinder({
          accessKey: env.UNSPLASH_ACCESS_KEY,
        }),
        cost: TREE_RECOMMENDATION_COST,
      });
    })().catch((error: unknown) => {
      treeRecommendationWorkersPromise = undefined;
      throw error;
    });
  }
  return treeRecommendationWorkersPromise;
}

let treeRecommendationRecoveryPromise:
  | Promise<Pick<TreeRecommendationWorkers, "fail" | "expireStalePending">>
  | undefined;

async function getTreeRecommendationRecovery(): Promise<
  Pick<TreeRecommendationWorkers, "fail" | "expireStalePending">
> {
  if (!treeRecommendationRecoveryPromise) {
    treeRecommendationRecoveryPromise = (async () => {
      const { prisma } = await import("@/lib/prisma");
      return createTreeRecommendationRecovery({
        store: createPrismaTreeRecommendationStore(prisma),
        cost: TREE_RECOMMENDATION_COST,
      });
    })().catch((error: unknown) => {
      treeRecommendationRecoveryPromise = undefined;
      throw error;
    });
  }
  return treeRecommendationRecoveryPromise;
}

let treeVisionScreenerPromise: Promise<TreeVisionScreener> | undefined;

async function getTreeVisionScreener(): Promise<TreeVisionScreener> {
  if (!treeVisionScreenerPromise) {
    treeVisionScreenerPromise = (async () => {
      const [model, fallbackModel] = await Promise.all([
        getLanguageModel("vision"),
        getLanguageModel("visionFallback"),
      ]);
      return createTreeVisionScreener({
        model,
        fallbackModel,
        timeoutMs: verificationV2Config.aiScreenTimeoutMs,
      });
    })().catch((error: unknown) => {
      treeVisionScreenerPromise = undefined;
      throw error;
    });
  }
  return treeVisionScreenerPromise;
}

let knowledgeIndexerPromise: Promise<KnowledgeIndexer> | undefined;

async function getKnowledgeIndexer(): Promise<KnowledgeIndexer> {
  if (!knowledgeIndexerPromise) {
    knowledgeIndexerPromise = (async () => {
      const [pinecone, namespace, env] = await Promise.all([
        getPinecone(),
        getPineconeNamespace(),
        getEnv(),
      ]);
      return createKnowledgeIndexer({
        fetcher: createSiteFetcher(),
        source: {
          loadDocuments: () => loadRepoKnowledgeDocuments(),
        },
        embedder: createPineconePassageEmbedder(pinecone.inference),
        writer: createPineconeKnowledgeWriter(
          pinecone.index(env.PINECONE_INDEX),
          namespace,
        ),
      });
    })().catch((error: unknown) => {
      knowledgeIndexerPromise = undefined;
      throw error;
    });
  }
  return knowledgeIndexerPromise;
}

export const maraAssistant: MaraAssistant = {
  async respond(request: Request, options): Promise<Response> {
    const assistant = await getMaraAssistant();
    return assistant.respond(request, options);
  },
};

export const treeRecommender: TreeRecommender = {
  async request(input) {
    const recommender = await getTreeRecommender();
    return recommender.request(input);
  },
};

export const treeRecommendationWorkers: TreeRecommendationWorkers = {
  async process(requestId, steps) {
    const workers = await getTreeRecommendationWorkers();
    return workers.process(requestId, steps);
  },
  async fail(requestId, steps, refundKind) {
    const recovery = await getTreeRecommendationRecovery();
    return recovery.fail(requestId, steps, refundKind);
  },
  async expireStalePending(steps, options) {
    const recovery = await getTreeRecommendationRecovery();
    return recovery.expireStalePending(steps, options);
  },
};

export const treeVisionScreener: TreeVisionScreener = {
  async screenMilestone(input) {
    const screener = await getTreeVisionScreener();
    return screener.screenMilestone(input);
  },
  async checkVerifierContinuity(input) {
    const screener = await getTreeVisionScreener();
    return screener.checkVerifierContinuity(input);
  },
};

export const knowledgeIndexer: KnowledgeIndexer = {
  async reindex(input) {
    const indexer = await getKnowledgeIndexer();
    return indexer.reindex(input);
  },
};

export { createInngestAiStepPort };
