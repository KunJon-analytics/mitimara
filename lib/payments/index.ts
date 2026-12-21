import { revalidatePath } from "next/cache";
import type { NextRequest } from "next/server";
import PiNetwork from "pi-backend";

import {
  localBountyLogicConfig,
  STARTER_POINTS,
  subscriptionConfig,
} from "@/config/rules";
import { siteConfig } from "@/config/site";
import { env } from "@/env.mjs";
import { inngest } from "@/inngest/client";
import { withCaller } from "@/lib/auth";
import type { Caller } from "@/lib/auth/core";
import type { HttpAuth } from "@/lib/auth/http";
import { prisma } from "@/lib/prisma";
import { treeRewardPot } from "@/lib/pots/constants";

import {
  createHorizonAdapter,
  createInngestPaymentEvents,
  createInngestStepPort,
  createLocationIqGeocoder,
  createPiPayoutAdapter,
  createPiPlatformAdapter,
  createPrismaPaymentStores,
} from "./adapters";
import { createPaymentSettlement } from "./core";
import {
  createPaymentHttp,
  parseCompletePaymentBody,
  parseIncompletePaymentBody,
  parsePaymentIdBody,
} from "./http";
import { ALLOWED_HORIZON_ORIGINS, AMOUNT_TOLERANCE } from "./rules";
import type {
  PaymentCaller,
  PaymentSettlement,
  PaymentSettlementDeps,
  PaymentWorkers,
} from "./types";
import { PAYOUT_CONCURRENCY, createPaymentWorkers } from "./workers";

let cachedDeps: PaymentSettlementDeps | undefined;
let cachedSettlement: PaymentSettlement | undefined;
let cachedWorkers: PaymentWorkers | undefined;

function getPaymentDeps(): PaymentSettlementDeps {
  if (!cachedDeps) {
    const piApiKey = env.PI_API_KEY;
    const piSecretKey = env.PI_SECRET_KEY;
    const subscriptionPoints = subscriptionConfig.userPointsPerPi;
    const minCreatorPoints = localBountyLogicConfig.minCreatorPoints;
    const localBountyTax = localBountyLogicConfig.tax;
    const treeRewardPotName = treeRewardPot.name;

    cachedDeps = {
      piPlatform: createPiPlatformAdapter({
        apiKey: piApiKey,
        baseUrl: env.PI_PLATFORM_API_URL,
      }),
      piPayouts: createPiPayoutAdapter({
        apiKey: piApiKey,
        walletSecret: piSecretKey,
        createClient: () => new PiNetwork(piApiKey, piSecretKey),
      }),
      horizon: createHorizonAdapter(),
      geocoder: createLocationIqGeocoder({
        token: env.LOCATIONIQ_ACCESS_TOKEN,
      }),
      stores: createPrismaPaymentStores(prisma, {
        treeRewardPotName,
        starterPoints: STARTER_POINTS,
        localBountyTax,
        minCreatorPoints,
        subscriptionPoints,
      }),
      events: createInngestPaymentEvents((event) => inngest.send(event)),
      config: {
        expectedAppWallet: env.NEXT_PUBLIC_WALLET_ADDRESS,
        allowedHorizonOrigins: ALLOWED_HORIZON_ORIGINS,
        explorerLink: env.PI_EXPLORER_LINK,
        appUrl: env.NEXT_PUBLIC_APP_URL,
        siteName: siteConfig.name,
        treeRewardPotName,
        amountTolerance: AMOUNT_TOLERANCE,
        subscriptionPoints,
        minCreatorPoints,
        localBountyTax,
      },
      revalidateApp: () => {
        revalidatePath("/app");
      },
      onEventError: (error, eventName) => {
        console.error(`[payments] Failed to emit event ${eventName}`, error);
      },
    };
  }
  return cachedDeps;
}

export function getPaymentSettlement(): PaymentSettlement {
  if (!cachedSettlement) {
    cachedSettlement = createPaymentSettlement(getPaymentDeps());
  }
  return cachedSettlement;
}

export function getPaymentWorkers(): PaymentWorkers {
  if (!cachedWorkers) {
    cachedWorkers = createPaymentWorkers(getPaymentDeps());
  }
  return cachedWorkers;
}

export const paymentWorkers: PaymentWorkers = {
  settleExchange: (exchangeId, steps) =>
    getPaymentWorkers().settleExchange(exchangeId, steps),
  payout: (request, steps) => getPaymentWorkers().payout(request, steps),
  afterCompletion: (paymentId, steps) =>
    getPaymentWorkers().afterCompletion(paymentId, steps),
  finishDeposit: (input, steps) =>
    getPaymentWorkers().finishDeposit(input, steps),
};

export async function initiatePointsExchange(caller: PaymentCaller) {
  return getPaymentSettlement().initiateExchange(caller);
}

function getPaymentHttpAuth(): Pick<HttpAuth, "withCaller"> {
  const wrapped = (
    handler: (
      request: NextRequest,
      caller: Caller,
      context: unknown,
    ) => Promise<Response>,
  ) => withCaller(handler);
  return {
    withCaller: wrapped as HttpAuth["withCaller"],
  };
}

const paymentHttp = createPaymentHttp(
  getPaymentSettlement,
  getPaymentHttpAuth,
);

export const withPayment = paymentHttp.withPayment;
export const withAnonymousPayment = paymentHttp.withAnonymousPayment;

export {
  PAYOUT_CONCURRENCY,
  createInngestStepPort,
  parseCompletePaymentBody,
  parseIncompletePaymentBody,
  parsePaymentIdBody,
};
