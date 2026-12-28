import { TREE_RECOMMENDATION_COST } from "@/config/rules";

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
import {
  DEFAULT_CHAT_MODEL,
  DEFAULT_PINECONE_NAMESPACE,
  DEFAULT_RECOMMENDATION_MODEL,
  DEFAULT_VISION_MODEL,
} from "./rules";
import type {
  KnowledgeIndexer,
  MaraAssistant,
  TreeRecommendationWorkers,
  TreeRecommender,
  TreeVisionScreener,
} from "./types";
import { createTreeVisionScreener } from "./vision-screener";
import { createTreeRecommendationWorkers } from "./workers";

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
      return createOpenRouter({ apiKey: env.OPENROUTER_API_KEY });
    })().catch((error: unknown) => {
      openRouterPromise = undefined;
      throw error;
    });
  }
  return openRouterPromise;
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
      const [openRouter, pinecone, namespace, env] = await Promise.all([
        getOpenRouter(),
        getPinecone(),
        getPineconeNamespace(),
        getEnv(),
      ]);
      const model = openRouter.chat(
        env.OPENROUTER_CHAT_MODEL?.trim() || DEFAULT_CHAT_MODEL,
        { reasoning: { enabled: false, effort: "none" } },
      );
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
      const [openRouter, { prisma }, env] = await Promise.all([
        getOpenRouter(),
        import("@/lib/prisma"),
        getEnv(),
      ]);
      const model = openRouter.chat(
        env.OPENROUTER_RECOMMENDATION_MODEL?.trim() ||
          DEFAULT_RECOMMENDATION_MODEL,
      );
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

let treeVisionScreenerPromise: Promise<TreeVisionScreener> | undefined;

async function getTreeVisionScreener(): Promise<TreeVisionScreener> {
  if (!treeVisionScreenerPromise) {
    treeVisionScreenerPromise = (async () => {
      const [openRouter, env] = await Promise.all([getOpenRouter(), getEnv()]);
      const model = openRouter.chat(
        env.OPENROUTER_VISION_MODEL?.trim() || DEFAULT_VISION_MODEL,
      );
      return createTreeVisionScreener({ model });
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
    const workers = await getTreeRecommendationWorkers();
    return workers.fail(requestId, steps, refundKind);
  },
};

export const treeVisionScreener: TreeVisionScreener = {
  async screenMilestone(input) {
    const screener = await getTreeVisionScreener();
    return screener.screenMilestone(input);
  },
};

export const knowledgeIndexer: KnowledgeIndexer = {
  async reindex(input) {
    const indexer = await getKnowledgeIndexer();
    return indexer.reindex(input);
  },
};

export { createInngestAiStepPort };
