import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

import { beforeEach, describe, expect, it, vi } from "vitest";

const projectRoot = process.cwd();

function readSource(relativePath: string): string {
  return readFileSync(join(projectRoot, relativePath), "utf8");
}

function expectSourceToMatch(source: string, pattern: RegExp): void {
  expect(source).toMatch(pattern);
}

const mocks = vi.hoisted(() => ({
  requireCaller: vi.fn(),
  initiatePointsExchange: vi.fn(),
}));

vi.mock("@/lib/auth", () => ({
  requireCaller: mocks.requireCaller,
}));

vi.mock("@/lib/payments", () => ({
  initiatePointsExchange: mocks.initiatePointsExchange,
}));

const CALLER = { id: "user-1", uid: "pi-uid-1" } as const;

async function loadExchangePoints() {
  const actionModule = await import("@/actions/rewards/exchange-points");
  return actionModule.exchangePoints;
}

describe("payment route, action, and worker wiring", () => {
  it("removes the obsolete shallow payment helpers", () => {
    const removedFiles = [
      "app/api/payments/approve/utils.ts",
      "app/api/payments/complete/utils.ts",
      "app/api/payments/complete/complete-critical-tasks.ts",
    ];

    for (const file of removedFiles) {
      expect(existsSync(join(projectRoot, file))).toBe(false);
    }
  });

  it.each([
    ["app/api/payments/approve/route.ts", "approveU2A"],
    ["app/api/payments/complete/route.ts", "completeU2A"],
    ["app/api/payments/cancel/route.ts", "cancelU2A"],
    ["app/api/payments/reward/[rewardId]/claim/route.ts", "claimReward"],
    [
      "app/api/payments/bounty-tranche/[trancheRewardId]/claim/route.ts",
      "claimBountyTranche",
    ],
  ])("%s is wrapped with withPayment and delegates to %s", (file, method) => {
    const source = readSource(file);

    expectSourceToMatch(source, /from\s+["']@\/lib\/payments["']/);
    expectSourceToMatch(source, /\bwithPayment\s*(?:<[^()]*>)?\s*\(/);
    expectSourceToMatch(source, new RegExp(`\\.${method}\\s*\\(`));
    expect(source).not.toMatch(/@\/lib\/prisma/);
  });

  it("preserves maxDuration = 60 on the reward claim route", () => {
    const source = readSource(
      "app/api/payments/reward/[rewardId]/claim/route.ts",
    );

    expectSourceToMatch(source, /export\s+const\s+maxDuration\s*=\s*60\s*;/);
  });

  it("wraps the incomplete route with withAnonymousPayment and delegates to recoverIncomplete", () => {
    const source = readSource("app/api/payments/incomplete/route.ts");

    expectSourceToMatch(source, /from\s+["']@\/lib\/payments["']/);
    expectSourceToMatch(source, /\bwithAnonymousPayment\s*\(/);
    expectSourceToMatch(source, /\.recoverIncomplete\s*\(/);
    expect(source).not.toMatch(/@\/lib\/prisma/);
  });

  it("keeps exchange-points as a static 'use server' action wired through lib/payments", () => {
    const source = readSource("actions/rewards/exchange-points.ts");
    const trimmed = source.replace(/^\uFEFF/, "").trimStart();

    expect(trimmed.startsWith('"use server"')).toBe(true);
    expectSourceToMatch(
      source,
      /export\s+async\s+function\s+exchangePoints\s*\(\s*accessToken\s*:\s*string\s*\)/,
    );
    expect(source).not.toMatch(/export\s+const\s+exchangePoints\b/);
    expectSourceToMatch(source, /requireCaller\s*\(\s*accessToken\s*\)/);
    expectSourceToMatch(source, /initiatePointsExchange\s*\(/);
  });

  describe("exchangePoints action result mapping", () => {
    beforeEach(() => {
      vi.resetAllMocks();
    });

    it("returns the auth failure when requireCaller rejects", async () => {
      mocks.requireCaller.mockResolvedValue({
        ok: false,
        result: { success: false, error: "Unauthorized!" },
      });
      const exchangePoints = await loadExchangePoints();

      await expect(exchangePoints("tok-1")).resolves.toEqual({
        success: false,
        error: "Unauthorized!",
      });
      expect(mocks.requireCaller).toHaveBeenCalledWith("tok-1");
      expect(mocks.initiatePointsExchange).not.toHaveBeenCalled();
    });

    it("maps a successful settlement result to success + exchangeId", async () => {
      mocks.requireCaller.mockResolvedValue({ ok: true, caller: CALLER });
      mocks.initiatePointsExchange.mockResolvedValue({
        ok: true,
        exchangeId: "ex-1",
      });
      const exchangePoints = await loadExchangePoints();

      await expect(exchangePoints("tok-1")).resolves.toEqual({
        success: true,
        exchangeId: "ex-1",
      });
      expect(mocks.initiatePointsExchange).toHaveBeenCalledWith(CALLER);
    });

    it("maps a failed settlement result to success false + error message", async () => {
      mocks.requireCaller.mockResolvedValue({ ok: true, caller: CALLER });
      mocks.initiatePointsExchange.mockResolvedValue({
        ok: false,
        failure: "exchange_sunset",
        status: 410,
        message:
          "Legacy Points Exchange has ended. Visit /app/rewards to claim 28-day Reward Epoch payouts.",
      });
      const exchangePoints = await loadExchangePoints();

      await expect(exchangePoints("tok-1")).resolves.toEqual({
        success: false,
        error:
          "Legacy Points Exchange has ended. Visit /app/rewards to claim 28-day Reward Epoch payouts.",
      });
    });
  });

  it("wraps the epoch payout claim route with withCaller and delegates to the epoch service", () => {
    const source = readSource(
      "app/api/payments/epoch/[claimId]/claim/route.ts",
    );

    expectSourceToMatch(source, /from\s+["']@\/lib\/auth["']/);
    expectSourceToMatch(source, /from\s+["']@\/lib\/epochs["']/);
    expectSourceToMatch(source, /\bwithCaller\s*(?:<[^()]*>)?\s*\(/);
    expectSourceToMatch(source, /getEpochService\s*\(\s*\)/);
    expectSourceToMatch(source, /\.claimEpochPayout\s*\(/);
    expect(source).not.toMatch(/@\/lib\/prisma/);
  });

  it("registers the daily empty-tranche sweep cron delegating to the payment sweep adapter", () => {
    const source = readSource(
      "inngest/functions/bounties/sweep-empty-tranches.ts",
    );
    const routeSource = readSource("app/api/inngest/route.ts");

    expectSourceToMatch(source, /export\s+const\s+sweepEmptyBountyTranches\b/);
    expectSourceToMatch(source, /id:\s*["']bounties\/survival-tranches\.sweep["']/);
    expectSourceToMatch(source, /cron:\s*["'][^"']+["']/);
    expectSourceToMatch(source, /sweepExpiredBountyTranches\s*\(/);
    expectSourceToMatch(source, /treeRewardPot/);
    expect(routeSource).toMatch(
      /import\s*\{[^}]*\bsweepEmptyBountyTranches\b[^}]*\}\s*from\s*["']@\/inngest\/functions\/bounties\/sweep-empty-tranches["']/,
    );
    expectSourceToMatch(routeSource, /\bsweepEmptyBountyTranches\s*,/);
  });

  it("keeps the legacy points exchange action mapping the sunset notice", () => {
    const source = readSource("actions/rewards/exchange-points.ts");
    expectSourceToMatch(source, /initiatePointsExchange\s*\(\s*auth\.caller\s*\)/);
    expectSourceToMatch(source, /success:\s*false,\s*error:\s*result\.message/);
  });

  it("configures app-to-user payout concurrency, retries, and no step.run inside catch", () => {
    const source = readSource("inngest/functions/payments/app-to-user.ts");

    expectSourceToMatch(source, /export\s+const\s+appToUserPayment\b/);
    expectSourceToMatch(source, /id:\s*["']app-to-user-payment["']/);
    expectSourceToMatch(source, /concurrency:\s*PAYOUT_CONCURRENCY/);
    expectSourceToMatch(source, /retries:\s*2\b/);
    expect(source).not.toMatch(/\.catch\([\s\S]*?step\.run\s*\(/);
    expect(source).not.toMatch(/\.catch\(/);
    expectSourceToMatch(source, /paymentWorkers\.payout\s*\(/);
  });

  it("wires complete-payment with idempotency and paymentWorkers.afterCompletion", () => {
    const source = readSource("inngest/functions/payments/complete-payment.ts");

    expectSourceToMatch(source, /export\s+const\s+completePayment\b/);
    expectSourceToMatch(source, /id:\s*["']complete-payment["']/);
    expectSourceToMatch(
      source,
      /idempotency:\s*["']event\.data\.paymentId["']/,
    );
    expectSourceToMatch(source, /paymentWorkers\.afterCompletion\s*\(/);
  });

  it("wires finish-bounty-deposit with idempotency and never touches bountyClaimed", () => {
    const source = readSource(
      "inngest/functions/payments/finish-bounty-deposit.ts",
    );

    expectSourceToMatch(source, /export\s+const\s+finishBountyDeposit\b/);
    expectSourceToMatch(source, /id:\s*["']finish-hunt-deposit["']/);
    expectSourceToMatch(
      source,
      /idempotency:\s*["']event\.data\.paymentId["']/,
    );
    expect(source).not.toMatch(/bountyClaimed/);
    expectSourceToMatch(source, /paymentWorkers\.finishDeposit\s*\(/);
  });

  it("wires exchange-created with idempotency and never touches STARTER_POINTS", () => {
    const source = readSource("inngest/functions/points/exchange-created.ts");

    expectSourceToMatch(source, /export\s+const\s+exchangeCreated\b/);
    expectSourceToMatch(source, /id:\s*["']exchange-created["']/);
    expectSourceToMatch(source, /idempotency:\s*["']event\.data\.id["']/);
    expect(source).not.toMatch(/STARTER_POINTS/);
    expectSourceToMatch(source, /paymentWorkers\.settleExchange\s*\(/);
  });

  it("removes the obsolete platform API client shim", () => {
    expect(
      existsSync(join(projectRoot, "lib/pi/platform-api-client.ts")),
    ).toBe(false);
  });
});
