import {
  localBountyLogicConfig,
  subscriptionConfig,
} from "@/config/rules";

import { createPaymentSettlement } from "../core";
import {
  ALLOWED_HORIZON_ORIGINS,
  AMOUNT_TOLERANCE,
} from "../rules";
import type {
  PaymentConfig,
  PaymentSettlementDeps,
} from "../types";
import {
  createFakeGeocoder,
  createFakeHorizon,
  createFakePiPayouts,
  createFakePiPlatform,
  DEFAULT_TREE_REWARD_POT_NAME,
  type FakeGeocoder,
  type FakeHorizon,
  type FakePiPayouts,
  type FakePiPlatform,
} from "./fakes";
import { createRecordingPaymentEvents, type RecordingPaymentEvents } from "./steps";
import { createInMemoryPaymentStores } from "./stores";
import type {
  InMemoryPaymentStores,
  InMemoryPaymentStoreSeed,
} from "./stores-state";

export const DEFAULT_TEST_PAYMENT_CONFIG: PaymentConfig = {
  expectedAppWallet: "GAPPWALLET",
  allowedHorizonOrigins: ALLOWED_HORIZON_ORIGINS,
  explorerLink: "https://explorer.testnet.minepi.com",
  appUrl: "https://app.example.test",
  siteName: "MitiMara",
  treeRewardPotName: DEFAULT_TREE_REWARD_POT_NAME,
  amountTolerance: AMOUNT_TOLERANCE,
  subscriptionPoints: subscriptionConfig.userPointsPerPi,
  minCreatorPoints: localBountyLogicConfig.minCreatorPoints,
  localBountyTax: localBountyLogicConfig.tax,
};

export type TestPaymentHarnessOverrides = {
  piPlatform?: FakePiPlatform;
  piPayouts?: FakePiPayouts;
  horizon?: FakeHorizon;
  geocoder?: FakeGeocoder;
  stores?: InMemoryPaymentStores;
  seed?: InMemoryPaymentStoreSeed;
  events?: RecordingPaymentEvents;
  config?: Partial<PaymentConfig>;
  now?: Date;
  revalidateApp?: () => void | Promise<void>;
  onEventError?: PaymentSettlementDeps["onEventError"];
};

export function createTestPaymentHarness(
  overrides: TestPaymentHarnessOverrides = {},
) {
  let currentNow = new Date(
    (overrides.now ?? new Date("2026-12-21T12:00:00.000Z")).getTime(),
  );
  const now = () => new Date(currentNow.getTime());
  const setNow = (date: Date) => {
    currentNow = new Date(date.getTime());
  };

  const config: PaymentConfig = {
    ...DEFAULT_TEST_PAYMENT_CONFIG,
    ...overrides.config,
  };
  const stores =
    overrides.stores ??
    createInMemoryPaymentStores(overrides.seed, {
      subscriptionPoints: config.subscriptionPoints,
      minCreatorPoints: config.minCreatorPoints,
      localBountyTax: config.localBountyTax,
      treeRewardPotName: config.treeRewardPotName,
      amountTolerance: config.amountTolerance,
      now,
    });
  const piPlatform = overrides.piPlatform ?? createFakePiPlatform();
  const piPayouts = overrides.piPayouts ?? createFakePiPayouts();
  const horizon = overrides.horizon ?? createFakeHorizon();
  const geocoder = overrides.geocoder ?? createFakeGeocoder();
  const events = overrides.events ?? createRecordingPaymentEvents();

  let revalidatedCount = 0;
  const customRevalidate = overrides.revalidateApp;
  const revalidateApp = async () => {
    revalidatedCount += 1;
    await customRevalidate?.();
  };

  const deps: PaymentSettlementDeps = {
    piPlatform,
    piPayouts,
    horizon,
    geocoder,
    stores: stores.ports,
    events,
    config,
    now,
    revalidateApp,
    onEventError: overrides.onEventError,
  };

  const settlement = createPaymentSettlement(deps);

  return {
    settlement,
    deps,
    stores,
    piPlatform,
    piPayouts,
    horizon,
    geocoder,
    events,
    config,
    now,
    setNow,
    get revalidatedCount() {
      return revalidatedCount;
    },
  };
}

export type TestPaymentHarness = ReturnType<typeof createTestPaymentHarness>;
