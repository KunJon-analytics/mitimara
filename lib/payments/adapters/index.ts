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
  type PrismaPaymentStoreOptions,
} from "./prisma-payments";
import { createPrismaPayoutPorts } from "./prisma-payouts";

export { withSerializableRetry } from "@/lib/shared/prisma-errors";

export type {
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
};

export {
  createHorizonAdapter,
  createInngestPaymentEvents,
  createInngestStepPort,
  createLocationIqGeocoder,
  createPiPayoutAdapter,
  createPiPlatformAdapter,
};

export function createPrismaPaymentStores(
  prisma: PrismaClient,
  options: PrismaPaymentStoreOptions,
): PaymentStores {
  const { payments, bounties } = createPrismaPaymentPorts(prisma, options);
  const { claims, exchanges } = createPrismaPayoutPorts(prisma, options);
  return { payments, bounties, claims, exchanges };
}
