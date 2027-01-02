import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

const projectRoot = process.cwd();

function readSource(relativePath: string): string {
  return readFileSync(join(projectRoot, relativePath), "utf8");
}

describe("payment route and worker wiring", () => {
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

    expect(source).toMatch(/from\s+["']@\/lib\/payments["']/);
    expect(source).toMatch(/\bwithPayment\s*(?:<[^()]*>)?\s*\(/);
    expect(source).toContain(`.${method}(`);
    expect(source).not.toMatch(/@\/lib\/prisma/);
  });

  it("preserves maxDuration = 60 on the reward claim route", () => {
    const source = readSource(
      "app/api/payments/reward/[rewardId]/claim/route.ts",
    );

    expect(source).toMatch(/export\s+const\s+maxDuration\s*=\s*60\s*;/);
  });

  it("wraps the incomplete route with withAnonymousPayment and delegates to recoverIncomplete", () => {
    const source = readSource("app/api/payments/incomplete/route.ts");

    expect(source).toMatch(/from\s+["']@\/lib\/payments["']/);
    expect(source).toMatch(/\bwithAnonymousPayment\s*\(/);
    expect(source).toContain(".recoverIncomplete(");
    expect(source).not.toMatch(/@\/lib\/prisma/);
  });

  it("wraps the epoch payout claim route with withCaller and delegates to the epoch service", () => {
    const source = readSource(
      "app/api/payments/epoch/[claimId]/claim/route.ts",
    );

    expect(source).toMatch(/from\s+["']@\/lib\/auth["']/);
    expect(source).toMatch(/from\s+["']@\/lib\/epochs["']/);
    expect(source).toMatch(/\bwithCaller\s*(?:<[^()]*>)?\s*\(/);
    expect(source).toContain("getEpochService()");
    expect(source).toContain(".claimEpochPayout(");
    expect(source).not.toMatch(/@\/lib\/prisma/);
  });

  it("registers the daily empty-tranche sweep cron delegating to the payment sweep adapter", () => {
    const source = readSource(
      "inngest/functions/bounties/sweep-empty-tranches.ts",
    );
    const routeSource = readSource("app/api/inngest/route.ts");

    expect(source).toContain("export const sweepEmptyBountyTranches");
    expect(source).toContain("bounties/survival-tranches.sweep");
    expect(source).toContain("sweepExpiredBountyTranches(");
    expect(source).toContain("treeRewardPot");
    expect(routeSource).toContain("sweepEmptyBountyTranches");
  });

  it("configures app-to-user payout concurrency, retries, and no step.run inside catch", () => {
    const source = readSource("inngest/functions/payments/app-to-user.ts");

    expect(source).toContain("export const appToUserPayment");
    expect(source).toContain("app-to-user-payment");
    expect(source).toContain("concurrency: PAYOUT_CONCURRENCY");
    expect(source).toMatch(/retries:\s*2\b/);
    expect(source).not.toMatch(/\.catch\(/);
    expect(source).toContain("paymentWorkers.payout(");
  });

  it("registers the stuck adoption bonus reconciliation cron and route entry", () => {
    const source = readSource(
      "inngest/functions/payments/reconcile-stuck-adoption-bonuses.ts",
    );
    const routeSource = readSource("app/api/inngest/route.ts");

    expect(source).toContain("export const reconcileStuckAdoptionBonuses");
    expect(source).toContain("payments/adoption-bonuses.reconcile");
    expect(source).toContain("runAdoptionBonusReconcile(prisma");
    expect(source).toContain("claimReconcileGraceMinutes");
    expect(routeSource).toContain("reconcileStuckAdoptionBonuses");
  });

  it("wires complete-payment with idempotency and paymentWorkers.afterCompletion", () => {
    const source = readSource("inngest/functions/payments/complete-payment.ts");

    expect(source).toContain("export const completePayment");
    expect(source).toContain('id: "complete-payment"');
    expect(source).toContain('idempotency: "event.data.paymentId"');
    expect(source).toContain("paymentWorkers.afterCompletion(");
  });

  it("wires finish-bounty-deposit with idempotency and never touches bountyClaimed", () => {
    const source = readSource(
      "inngest/functions/payments/finish-bounty-deposit.ts",
    );

    expect(source).toContain("export const finishBountyDeposit");
    expect(source).toContain('id: "finish-hunt-deposit"');
    expect(source).toContain('idempotency: "event.data.paymentId"');
    expect(source).not.toContain("bountyClaimed");
    expect(source).toContain("paymentWorkers.finishDeposit(");
  });

  it("wires exchange-created with idempotency and never touches STARTER_POINTS", () => {
    const source = readSource("inngest/functions/points/exchange-created.ts");

    expect(source).toContain("export const exchangeCreated");
    expect(source).toContain('id: "exchange-created"');
    expect(source).toContain('idempotency: "event.data.id"');
    expect(source).not.toContain("STARTER_POINTS");
    expect(source).toContain("paymentWorkers.settleExchange(");
  });

  it("removes the obsolete platform API client shim", () => {
    expect(
      existsSync(join(projectRoot, "lib/pi/platform-api-client.ts")),
    ).toBe(false);
  });
});
