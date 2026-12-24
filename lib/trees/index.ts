import { revalidatePath } from "next/cache";

import { siteConfig } from "@/config/site";
import { env } from "@/env.mjs";
import { inngest } from "@/inngest/client";
import { mediaStorage } from "@/lib/media";
import { prisma } from "@/lib/prisma";

import {
  createInngestTreeEvents,
  createInngestTreeStepPort,
  createPrismaTreeStores,
} from "./adapters";
import { createTreeLifecycle, createTreePolicing } from "./core";
import type {
  TreeDeps,
  TreeLifecycle,
  TreePolicing,
  TreeWorkers,
} from "./types";
import { createTreeWorkers } from "./workers";

let cachedDeps: TreeDeps | undefined;
let cachedLifecycle: TreeLifecycle | undefined;
let cachedPolicing: TreePolicing | undefined;
let cachedWorkers: TreeWorkers | undefined;

function getTreeDeps(): TreeDeps {
  if (!cachedDeps) {
    cachedDeps = {
      stores: createPrismaTreeStores(prisma),
      events: createInngestTreeEvents((event) => inngest.send(event)),
      config: {
        appUrl: env.NEXT_PUBLIC_PINET_URL,
        siteName: siteConfig.name,
      },
      media: mediaStorage,
      revalidateApp: () => {
        revalidatePath("/app");
      },
      onEventError: (error, eventName) => {
        console.error(`[trees] Failed to emit event ${eventName}`, error);
      },
    };
  }
  return cachedDeps;
}

export function getTreeLifecycle(): TreeLifecycle {
  if (!cachedLifecycle) {
    cachedLifecycle = createTreeLifecycle(getTreeDeps());
  }
  return cachedLifecycle;
}

export function getTreePolicing(): TreePolicing {
  if (!cachedPolicing) {
    cachedPolicing = createTreePolicing(getTreeDeps());
  }
  return cachedPolicing;
}

export function getTreeWorkers(): TreeWorkers {
  if (!cachedWorkers) {
    cachedWorkers = createTreeWorkers(getTreeDeps());
  }
  return cachedWorkers;
}

export const treeLifecycle: TreeLifecycle = {
  createTree: (caller, input) =>
    getTreeLifecycle().createTree(caller, input),
  editTreeInfo: (caller, input) =>
    getTreeLifecycle().editTreeInfo(caller, input),
  authorizeEvidenceUpload: (caller, treeId) =>
    getTreeLifecycle().authorizeEvidenceUpload(caller, treeId),
  addTreeEvidence: (caller, input) =>
    getTreeLifecycle().addTreeEvidence(caller, input),
  deleteTreeEvidence: (caller, input) =>
    getTreeLifecycle().deleteTreeEvidence(caller, input),
  submitVerification: (caller, input) =>
    getTreeLifecycle().submitVerification(caller, input),
};

export const treePolicing: TreePolicing = {
  createTreeReport: (caller, input) =>
    getTreePolicing().createTreeReport(caller, input),
  resolveReport: (admin, input) =>
    getTreePolicing().resolveReport(admin, input),
};

export const treeWorkers: TreeWorkers = {
  completeVerification: (treeId, steps) =>
    getTreeWorkers().completeVerification(treeId, steps),
  archiveOutdated: (steps) => getTreeWorkers().archiveOutdated(steps),
  notifyTreePlanted: (treeId, steps) =>
    getTreeWorkers().notifyTreePlanted(treeId, steps),
  notifyTreeInfoUpdated: (treeId, steps) =>
    getTreeWorkers().notifyTreeInfoUpdated(treeId, steps),
  notifyEvidenceAdded: (evidenceId, steps) =>
    getTreeWorkers().notifyEvidenceAdded(evidenceId, steps),
  notifyVerificationAdded: (verificationId, steps) =>
    getTreeWorkers().notifyVerificationAdded(verificationId, steps),
  notifyTreeReported: (payload, steps) =>
    getTreeWorkers().notifyTreeReported(payload, steps),
  notifyReportResolved: (payload, steps) =>
    getTreeWorkers().notifyReportResolved(payload, steps),
};

export { createInngestTreeStepPort };
