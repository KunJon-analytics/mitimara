import { revalidatePath } from "next/cache";

import { siteConfig } from "@/config/site";
import { env } from "@/env.mjs";
import { inngest } from "@/inngest/client";
import { treeVisionScreener } from "@/lib/ai";
import { mediaStorage } from "@/lib/media";
import { createLocationIqGeocoder } from "@/lib/payments/adapters";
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
    const locationIqToken = env.LOCATIONIQ_ACCESS_TOKEN;
    cachedDeps = {
      stores: createPrismaTreeStores(prisma),
      events: createInngestTreeEvents((event) => inngest.send(event)),
      config: {
        appUrl: env.NEXT_PUBLIC_PINET_URL,
        siteName: siteConfig.name,
      },
      media: mediaStorage,
      visionScreener: treeVisionScreener,
      geocoder: locationIqToken
        ? createLocationIqGeocoder({
            token: locationIqToken,
            timeoutMs: 2000,
          })
        : undefined,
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
  updateLocationPrivacy: (caller, input) =>
    getTreeLifecycle().updateLocationPrivacy(caller, input),
  editTreeInfo: (caller, input) =>
    getTreeLifecycle().editTreeInfo(caller, input),
  skipNearbyTree: (caller, input) =>
    getTreeLifecycle().skipNearbyTree(caller, input),
  authorizeEvidenceUpload: (caller, treeId) =>
    getTreeLifecycle().authorizeEvidenceUpload(caller, treeId),
  authorizeVerificationUpload: (caller, treeId) =>
    getTreeLifecycle().authorizeVerificationUpload(caller, treeId),
  addTreeEvidence: (caller, input) =>
    getTreeLifecycle().addTreeEvidence(caller, input),
  deleteTreeEvidence: (caller, input) =>
    getTreeLifecycle().deleteTreeEvidence(caller, input),
  submitVerification: (caller, input) =>
    getTreeLifecycle().submitVerification(caller, input),
  submitMilestoneEvidence: (caller, input) =>
    getTreeLifecycle().submitMilestoneEvidence(caller, input),
  contestAiRejection: (caller, input) =>
    getTreeLifecycle().contestAiRejection(caller, input),
  submitLocalVerification: (caller, input) =>
    getTreeLifecycle().submitLocalVerification(caller, input),
  claimNextJuryAssignment: (caller) =>
    getTreeLifecycle().claimNextJuryAssignment(caller),
  submitJuryVote: (caller, input) =>
    getTreeLifecycle().submitJuryVote(caller, input),
  releaseJuryAssignment: (caller, input) =>
    getTreeLifecycle().releaseJuryAssignment(caller, input),
  claimOperationalRefill: (caller) =>
    getTreeLifecycle().claimOperationalRefill(caller),
};

export const treePolicing: TreePolicing = {
  createTreeReport: (caller, input) =>
    getTreePolicing().createTreeReport(caller, input),
  resolveReport: (admin, input) =>
    getTreePolicing().resolveReport(admin, input),
  claimNextDisputePanelAssignment: (caller) =>
    getTreePolicing().claimNextDisputePanelAssignment(caller),
  submitDisputePanelVote: (caller, input) =>
    getTreePolicing().submitDisputePanelVote(caller, input),
  releaseDisputePanelAssignment: (caller, input) =>
    getTreePolicing().releaseDisputePanelAssignment(caller, input),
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
  resolveReportTreeId: (reportId, steps) =>
    getTreeWorkers().resolveReportTreeId(reportId, steps),
  screenMilestone: (milestoneId, steps, mediaId, attempt) =>
    getTreeWorkers().screenMilestone(milestoneId, steps, mediaId, attempt),
  retryAiScreening: (steps) =>
    getTreeWorkers().retryAiScreening(steps),
  escalateUnverifiedMilestones: (steps) =>
    getTreeWorkers().escalateUnverifiedMilestones(steps),
  openSurvivalWindows: (steps) =>
    getTreeWorkers().openSurvivalWindows(steps),
  expireStaleJuryAssignments: (steps) =>
    getTreeWorkers().expireStaleJuryAssignments(steps),
  expireAiRejectedMilestones: (steps) =>
    getTreeWorkers().expireAiRejectedMilestones(steps),
  escalateTimedOutDisputes: (steps) =>
    getTreeWorkers().escalateTimedOutDisputes(steps),
  detectCollusionRings: (steps) =>
    getTreeWorkers().detectCollusionRings(steps),
};

export { createInngestTreeStepPort };
