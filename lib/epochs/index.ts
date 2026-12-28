import { inngest } from "@/inngest/client";
import { prisma } from "@/lib/prisma";

import {
  createInngestEpochEvents,
  createInngestEpochStepPort,
  createPrismaEpochStore,
} from "./adapters";
import { createEpochService } from "./core";
import type {
  EpochEvent,
  EpochEventPort,
  EpochService,
  EpochStore,
  EpochWorkers,
} from "./types";
import { createEpochWorkers } from "./workers";

type EpochDeps = {
  stores: EpochStore;
  events: EpochEventPort;
  onEventError: (error: unknown, eventName: EpochEvent["name"]) => void;
};

let cachedDeps: EpochDeps | undefined;
let cachedService: EpochService | undefined;
let cachedWorkers: EpochWorkers | undefined;

function getEpochDeps(): EpochDeps {
  if (!cachedDeps) {
    cachedDeps = {
      stores: createPrismaEpochStore(prisma),
      events: createInngestEpochEvents((event) => inngest.send(event)),
      onEventError: (error, eventName) => {
        console.error(`[epochs] Failed to emit event ${eventName}`, error);
      },
    };
  }
  return cachedDeps;
}

export function getEpochService(): EpochService {
  if (!cachedService) {
    cachedService = createEpochService(getEpochDeps());
  }
  return cachedService;
}

export function getEpochWorkers(): EpochWorkers {
  if (!cachedWorkers) {
    cachedWorkers = createEpochWorkers({
      stores: getEpochDeps().stores,
    });
  }
  return cachedWorkers;
}

export const epochService: EpochService = {
  claimEpochPayout: (caller, claimId) =>
    getEpochService().claimEpochPayout(caller, claimId),
  getActiveEpochSummary: (userId) =>
    getEpochService().getActiveEpochSummary(userId),
};

export const epochWorkers: EpochWorkers = {
  closeDueEpoch: (steps) => getEpochWorkers().closeDueEpoch(steps),
  expireUnclaimedPayouts: (steps) =>
    getEpochWorkers().expireUnclaimedPayouts(steps),
  reconcileStrandedClaims: (steps) =>
    getEpochWorkers().reconcileStrandedClaims(steps),
};

export { createInngestEpochStepPort };
