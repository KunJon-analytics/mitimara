import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  createFunction: vi.fn((config: unknown, handler: unknown) => ({
    config,
    handler,
  })),
  createMediaStepPort: vi.fn(() => ({ run: vi.fn() })),
  deleteMediaFile: vi.fn(),
}));

vi.mock("@/inngest/client", () => ({
  inngest: {
    createFunction: mocks.createFunction,
  },
}));

vi.mock("@/lib/media", () => ({
  createInngestMediaStepPort: mocks.createMediaStepPort,
  mediaWorkers: {
    deleteFile: mocks.deleteMediaFile,
  },
}));

vi.mock("@/lib/payments", () => ({
  createInngestStepPort: vi.fn(() => ({ run: vi.fn(), emit: vi.fn() })),
  PAYOUT_CONCURRENCY: { limit: 1 },
  paymentWorkers: {
    payout: vi.fn(),
  },
}));

vi.mock("@/lib/payments/rules", () => ({
  isA2UPaymentType: vi.fn(() => true),
}));

vi.mock("@/lib/geo/stats", () => ({
  reconcileAllH3CellStats: vi.fn(),
  recomputeH3CellStats: vi.fn(),
  resolveCellsForBounty: vi.fn(() => []),
  resolveCellsForTree: vi.fn(() => []),
}));

vi.mock("@/lib/prisma", () => ({
  default: {},
  prisma: {},
}));

import { refreshH3CellStats } from "@/inngest/functions/geo/refresh-h3-stats";
import { deleteMediaFile } from "@/inngest/functions/media/delete-file";
import { appToUserPayment } from "@/inngest/functions/payments/app-to-user";

const projectRoot = process.cwd();

type CapturedFunction = {
  config: {
    id?: string;
    triggers?: unknown;
    debounce?: { key?: string; period?: string; timeout?: string };
    concurrency?: unknown;
    retries?: unknown;
  };
  handler: (args: {
    event: { name: string; data: unknown };
    step: unknown;
  }) => Promise<unknown>;
};

function capturedFunction(value: unknown): CapturedFunction {
  return value as CapturedFunction;
}

function readSource(relativePath: string): string {
  return readFileSync(join(projectRoot, relativePath), "utf8");
}

function listProductionTsFiles(dir: string): string[] {
  const files: string[] = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (entry.name === "__tests__" || entry.name.endsWith(".test.ts")) {
      continue;
    }
    const fullPath = join(dir, entry.name);
    if (entry.isDirectory()) {
      files.push(...listProductionTsFiles(fullPath));
    } else if (entry.name.endsWith(".ts")) {
      files.push(fullPath);
    }
  }
  return files;
}

describe("Inngest free-plan efficiency configuration", () => {
  beforeEach(() => {
    mocks.deleteMediaFile.mockReset();
  });

  it("registers all expected functions in app/api/inngest/route.ts with a single media delete worker", () => {
    const route = readSource("app/api/inngest/route.ts");
    const functionsBlock = route.slice(route.indexOf("functions: ["));

    const expectedFunctions = [
      "telegramMessage",
      "userNotification",
      "userCreatedEvent",
      "newEvidenceEvent",
      "treePlantedEvent",
      "treeInfoUpdatedEvent",
      "treeVerificationAddedEvent",
      "deleteMediaFile",
      "completePayment",
      "updatePots",
      "reconcileUncreditedPots",
      "treeVerificationCompleted",
      "finishBountyDeposit",
      "appToUserPayment",
      "testnetReward",
      "exchangeCreated",
      "archiveOutdatedTrees",
      "screenMilestoneEvent",
      "retryAiScreening",
      "escalateUnverifiedMilestones",
      "openSurvivalWindows",
      "escalateTimedOutDisputes",
      "expireStaleJuryAssignments",
      "expireAiRejected",
      "treeReportedEvent",
      "reportResolvedEvent",
      "treeRecommendationRequested",
      "expireStaleTreeRecommendations",
      "closeRewardEpoch",
      "expireUnclaimedPayouts",
      "notifyExpiringPayouts",
      "reconcileStrandedClaims",
      "reconcileStuckAdoptionBonuses",
      "sweepEmptyBountyTranches",
      "detectCollusionRingsCron",
      "refreshH3CellStats",
      "reconcileH3CellStats",
      "reconcileStaleU2APayments",
    ];

    for (const name of expectedFunctions) {
      expect(functionsBlock, name).toContain(name);
    }
    expect(functionsBlock.match(/\bdeleteMediaFile\b/g)).toHaveLength(1);
    expect(route).not.toContain("deleteUploadThingFile");
    expect(route).not.toContain("deleteCloudinaryFile");
    expect(route).not.toContain("uploadthing/delete-file");
    expect(route).not.toContain("cloudinary/delete-file");
  });

  it("moves all cron schedules onto staggered low-frequency cadences without */5 or the 02:00 collision", () => {
    const expectedCrons: ReadonlyArray<
      Readonly<{ file: string; cron: string }>
    > = [
      {
        file: "inngest/functions/trees/retry-ai-screening.ts",
        cron: "5 * * * *",
      },
      {
        file: "inngest/functions/trees/expire-stale-jury-assignments.ts",
        cron: "0 */6 * * *",
      },
      {
        file: "inngest/functions/trees/escalate-timed-out-disputes.ts",
        cron: "15 */6 * * *",
      },
      {
        file: "inngest/functions/trees/expire-ai-rejected.ts",
        cron: "30 */6 * * *",
      },
      {
        file: "inngest/functions/tree-recommendations/expire-stale.ts",
        cron: "45 */6 * * *",
      },
      {
        file: "inngest/functions/epochs/reconcile-stranded-claims.ts",
        cron: "20 */6 * * *",
      },
      {
        file: "inngest/functions/payments/reconcile-stuck-adoption-bonuses.ts",
        cron: "40 */6 * * *",
      },
      {
        file: "inngest/functions/pots/reconcile-uncredited-pots.ts",
        cron: "50 */12 * * *",
      },
      {
        file: "inngest/functions/payments/reconcile-stale-u2a.ts",
        cron: "10 */12 * * *",
      },
      {
        file: "inngest/functions/policing/detect-collusion-rings.ts",
        cron: "30 2 * * *",
      },
      {
        file: "inngest/functions/trees/escalate-unverified-milestones.ts",
        cron: "0 2 * * *",
      },
    ];

    for (const entry of expectedCrons) {
      const source = readSource(entry.file);
      expect(source, entry.file).toContain(`cron: "${entry.cron}"`);
    }

    const productionFiles = listProductionTsFiles(
      join(projectRoot, "inngest/functions"),
    );
    const zeroTwoCronFiles: string[] = [];
    for (const file of productionFiles) {
      const source = readFileSync(file, "utf8");
      expect(source, file).not.toMatch(/cron:\s*["']\*\/5\s+\*\s+\*\s+\*\s+\*/);
      if (source.includes('cron: "0 2 * * *"')) {
        zeroTwoCronFiles.push(file);
      }
    }
    expect(zeroTwoCronFiles).toHaveLength(1);
    expect(zeroTwoCronFiles[0]).toContain("escalate-unverified-milestones.ts");
    expect(
      readSource("inngest/functions/policing/detect-collusion-rings.ts"),
    ).not.toContain('cron: "0 2 * * *"');
  });

  it("debounces H3 cell stats refresh by entity key for 30s with a 2m cap and bounded concurrency", () => {
    const fn = capturedFunction(refreshH3CellStats);

    expect(fn.config.id).toBe("geo/h3-cell-stats.refresh");
    expect(fn.config.debounce?.period).toBe("30s");
    expect(fn.config.debounce?.timeout).toBe("2m");
    expect(fn.config.debounce?.key).toContain("event.data.treeId");
    expect(fn.config.debounce?.key).toContain("event.data.localBountyId");
    expect(fn.config.debounce?.key).toContain("event.data.cells");
    expect(fn.config.debounce?.key).toContain("event.data.cells[0].h3Index");
    expect(fn.config.debounce?.key).toContain('"tree:"');
    expect(fn.config.debounce?.key).toContain('"bounty:"');
    expect(fn.config.debounce?.key).toContain('"cells:"');
    expect(fn.config.debounce?.key).toContain('"global"');
    expect(fn.config.debounce?.key).not.toContain("bountyId");
    expect(fn.config.debounce?.key).not.toContain("h3Index ==");
    expect(fn.config.debounce?.key).not.toContain('"hex:"');
    expect(fn.config.concurrency).toEqual({ limit: 2 });
  });

  it("consolidates media delete events onto one multi-trigger function with preserved payload routing", async () => {
    const fn = capturedFunction(deleteMediaFile);

    expect(fn.config.id).toBe("delete-media-file");
    expect(fn.config.triggers).toEqual([
      { event: "media/file.delete" },
      { event: "uploadthing/file.delete" },
      { event: "cloudinary/file.delete" },
    ]);

    await fn.handler({
      event: {
        name: "media/file.delete",
        data: {
          provider: "uploadthing",
          handle: "media-handle",
          resourceType: "video",
        },
      },
      step: {},
    });
    expect(mocks.deleteMediaFile).toHaveBeenLastCalledWith(
      { provider: "uploadthing", handle: "media-handle", resourceType: "video" },
      expect.any(Object),
    );

    await fn.handler({
      event: {
        name: "uploadthing/file.delete",
        data: { fileHandle: "ut-handle" },
      },
      step: {},
    });
    expect(mocks.deleteMediaFile).toHaveBeenLastCalledWith(
      { provider: "uploadthing", handle: "ut-handle", resourceType: "image" },
      expect.any(Object),
    );

    await fn.handler({
      event: {
        name: "cloudinary/file.delete",
        data: { fileHandle: "cl-handle" },
      },
      step: {},
    });
    expect(mocks.deleteMediaFile).toHaveBeenLastCalledWith(
      { provider: "cloudinary", handle: "cl-handle", resourceType: "image" },
      expect.any(Object),
    );
  });

  it("keeps the Pi payout durability configuration intact", () => {
    const fn = capturedFunction(appToUserPayment);

    expect(fn.config.id).toBe("app-to-user-payment");
    expect(fn.config.concurrency).toEqual({ limit: 1 });
    expect(fn.config.retries).toBe(2);
    expect(fn.config.triggers).toEqual([{ event: "payments/app-to-user" }]);
    expect(
      readSource("inngest/functions/payments/app-to-user.ts"),
    ).toContain("concurrency: PAYOUT_CONCURRENCY");
    expect(readSource("lib/payments/workers/index.ts")).toContain(
      "export const PAYOUT_CONCURRENCY = { limit: 1 } as const;",
    );
  });
});
