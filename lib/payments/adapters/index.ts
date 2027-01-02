import type { PrismaClient } from "@/generated/prisma/client";

import type { PaymentStores } from "../types";
import { createInngestPaymentEvents, createInngestStepPort } from "./inngest";
import type { InngestRuntimeStepLike, InngestStepLike } from "./inngest";
import {
  createHorizonAdapter,
  createLocationIqGeocoder,
  createPiPlatformAdapter,
} from "./pi-http";
import type {
  CreateHorizonAdapterOptions,
  CreateLocationIqGeocoderOptions,
  CreatePiPlatformAdapterOptions,
  FetchLike,
} from "./pi-http";
import { createPiPayoutAdapter } from "./pi-payout";
import type {
  CreatePiPayoutAdapterOptions,
  PiBackendLike,
  PiBackendPaymentInput,
} from "./pi-payout";
import {
  createPrismaPaymentPorts,
  reconcileStuckAdoptionBonuses,
  type PrismaPaymentStoreOptions,
  type ReconcileStuckAdoptionBonusesOptions,
  type ReconcileStuckAdoptionBonusesResult,
} from "./prisma-payments";
import { createPrismaPayoutPorts } from "./prisma-payouts";
import {
  reconcileUncreditedPots,
  type ReconcileUncreditedPotsOptions,
  type ReconcileUncreditedPotsResult,
} from "./prisma-pot-reconcile";
import {
  sweepExpiredBountyTranches,
  type BountySweepNotificationEvent,
  type SweepEmptyBountyTranchesOptions,
  type SweepEmptyBountyTranchesResult,
} from "./prisma-tranche-sweep";

export { withSerializableRetry } from "@/lib/shared/prisma-errors";

export type {
  BountySweepNotificationEvent,
  CreateHorizonAdapterOptions,
  CreateLocationIqGeocoderOptions,
  CreatePiPayoutAdapterOptions,
  CreatePiPlatformAdapterOptions,
  FetchLike,
  InngestRuntimeStepLike,
  InngestStepLike,
  PiBackendLike,
  PiBackendPaymentInput,
  PrismaPaymentStoreOptions,
  ReconcileStuckAdoptionBonusesOptions,
  ReconcileStuckAdoptionBonusesResult,
  ReconcileUncreditedPotsOptions,
  ReconcileUncreditedPotsResult,
  SweepEmptyBountyTranchesOptions,
  SweepEmptyBountyTranchesResult,
};

export {
  createHorizonAdapter,
  createInngestPaymentEvents,
  createInngestStepPort,
  createLocationIqGeocoder,
  createPiPayoutAdapter,
  createPiPlatformAdapter,
  reconcileStuckAdoptionBonuses,
  reconcileUncreditedPots,
  sweepExpiredBountyTranches,
};

export function createPrismaPaymentStores(
  prisma: PrismaClient,
  options: PrismaPaymentStoreOptions,
): PaymentStores {
  const { payments, bounties, adoptions } = createPrismaPaymentPorts(
    prisma,
    options,
  );
  const { claims, exchanges } = createPrismaPayoutPorts(prisma, options);
  return { payments, bounties, claims, exchanges, adoptions };
}
