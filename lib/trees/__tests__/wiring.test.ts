import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

const projectRoot = process.cwd();

function readSource(relativePath: string): string {
  return readFileSync(join(projectRoot, relativePath), "utf8");
}

type ActionCase = Readonly<{
  file: string;
  name: string;
  requireAdmin?: boolean;
}>;

const actionCases: readonly ActionCase[] = [
  { file: "actions/tree/create-tree.ts", name: "createTree" },
  { file: "actions/tree/edit-tree-info.ts", name: "editTreeInfo" },
  { file: "actions/tree/add-evidence.ts", name: "addTreeEvidence" },
  { file: "actions/tree/delete-evidence.ts", name: "deleteTreeEvidence" },
  { file: "actions/tree/submit-verification.ts", name: "submitVerification" },
  { file: "actions/tree/create-tree-report.ts", name: "createTreeReport" },
  {
    file: "actions/admin/resolve-report.ts",
    name: "resolveReport",
    requireAdmin: true,
  },
  {
    file: "actions/rewards/claim-operational-refill.ts",
    name: "claimOperationalRefill",
  },
];

type WorkerCase = Readonly<{
  file: string;
  exportName: string;
  delegate: string;
}>;

const workerCases: readonly WorkerCase[] = [
  {
    file: "inngest/functions/trees/tree-planted.ts",
    exportName: "treePlantedEvent",
    delegate: "treeWorkers.notifyTreePlanted(",
  },
  {
    file: "inngest/functions/trees/info-updated.ts",
    exportName: "treeInfoUpdatedEvent",
    delegate: "treeWorkers.notifyTreeInfoUpdated(",
  },
  {
    file: "inngest/functions/trees/new-evidence.ts",
    exportName: "newEvidenceEvent",
    delegate: "treeWorkers.notifyEvidenceAdded(",
  },
  {
    file: "inngest/functions/trees/new-verification.ts",
    exportName: "treeVerificationAddedEvent",
    delegate: "treeWorkers.notifyVerificationAdded(",
  },
  {
    file: "inngest/functions/trees/verification-completed.ts",
    exportName: "treeVerificationCompleted",
    delegate: "treeWorkers.completeVerification(",
  },
  {
    file: "inngest/functions/trees/new-report.ts",
    exportName: "treeReportedEvent",
    delegate: "treeWorkers.notifyTreeReported(",
  },
  {
    file: "inngest/functions/trees/report-resolved.ts",
    exportName: "reportResolvedEvent",
    delegate: "treeWorkers.notifyReportResolved(",
  },
  {
    file: "inngest/functions/trees/archive-outdated-trees.ts",
    exportName: "archiveOutdatedTrees",
    delegate: "treeWorkers.archiveOutdated(",
  },
  {
    file: "inngest/functions/trees/escalate-timed-out-disputes.ts",
    exportName: "escalateTimedOutDisputes",
    delegate: "treeWorkers.escalateTimedOutDisputes(",
  },
];

describe("tree server actions wiring", () => {
  it.each(actionCases)(
    "$file keeps static $name wired through requireCaller and lib/trees",
    (action) => {
      const source = readSource(action.file);
      const trimmed = source.replace(/^\uFEFF/, "").trimStart();

      expect(trimmed.startsWith('"use server"')).toBe(true);
      expect(source).toMatch(
        new RegExp(`export\\s+async\\s+function\\s+${action.name}\\s*\\(`),
      );
      expect(source).toMatch(/from\s+["']@\/lib\/trees["']/);

      if (action.requireAdmin) {
        expect(source).toMatch(/requireCaller\s*\(/);
        expect(source).toMatch(/requireAdmin\s*:\s*true/);
      } else {
        expect(source).toMatch(/requireCaller\s*\(/);
      }

      expect(source).not.toMatch(/@\/lib\/prisma/);
      expect(source).not.toMatch(/@\/inngest\/client/);
      expect(source).not.toMatch(/\bprisma\./);
      expect(source).not.toMatch(/\binngest\./);
    },
  );
});

describe("sign-cloudinary-params route wiring", () => {
  it("delegates the evidence gate to treeLifecycle.authorizeEvidenceUpload before signing through mediaStorage", () => {
    const source = readSource("app/api/sign-cloudinary-params/route.ts");

    expect(source).toMatch(/from\s+["']@\/lib\/trees["']/);
    expect(source).toMatch(/from\s+["']@\/lib\/media["']/);
    expect(source).toContain("treeLifecycle.authorizeEvidenceUpload");
    expect(source).toContain("mediaStorage.signTreeEvidenceUpload");

    const gateIndex = source.indexOf("authorizeEvidenceUpload");
    const signIndex = source.indexOf("signTreeEvidenceUpload");
    expect(gateIndex).toBeGreaterThan(-1);
    expect(signIndex).toBeGreaterThan(gateIndex);

    expect(source).not.toMatch(/["']cloudinary["']/);
    expect(source).not.toMatch(/@\/env\.mjs/);
    expect(source).not.toMatch(/@\/lib\/prisma/);
    expect(source).not.toMatch(/\bprisma\./);
  });
});

describe("tree inngest workers wiring", () => {
  it.each(workerCases)(
    "$file exports $exportName and delegates to treeWorkers",
    (worker) => {
      const source = readSource(worker.file);

      expect(source).toContain(`export const ${worker.exportName}`);
      expect(source).toMatch(/from\s+["']@\/lib\/trees["']/);
      expect(source).toContain(worker.delegate);
      expect(source).not.toMatch(/@\/lib\/prisma/);
      expect(source).not.toMatch(/\bprisma\./);
    },
  );

  it("keeps exact idempotency and cron contracts on tree workers", () => {
    const verificationCompleted = readSource(
      "inngest/functions/trees/verification-completed.ts",
    );
    expect(verificationCompleted).toContain(
      'idempotency: "event.data.treeId"',
    );

    const treeReported = readSource("inngest/functions/trees/new-report.ts");
    expect(treeReported).not.toContain("idempotency:");

    const reportResolved = readSource(
      "inngest/functions/trees/report-resolved.ts",
    );
    expect(reportResolved).toContain('idempotency: "event.data.reportId"');

    const archiveOutdated = readSource(
      "inngest/functions/trees/archive-outdated-trees.ts",
    );
    expect(archiveOutdated).toContain('cron: "5 1 * * *"');
  });
});

describe("tree read guards and cleanup", () => {
  it("filters archived trees in queryNearbyTree", () => {
    const source = readSource("lib/queries/trees/map.ts");
    const start = source.indexOf("export async function queryNearbyTree");
    const end = source.indexOf(
      "export async function queryRecentVerifiedTrees",
      start,
    );

    expect(start).toBeGreaterThan(-1);
    expect(end).toBeGreaterThan(start);
    expect(source.slice(start, end)).toContain("archivedAt: null");
  });

  it("delegates the tree code route to getTreeCode without prisma", () => {
    const source = readSource("app/api/trees/[treeId]/code/route.ts");

    expect(source).toMatch(/from\s+["']@\/lib\/queries["']/);
    expect(source).toContain("getTreeCode(");
    expect(source).not.toMatch(/@\/lib\/prisma/);
    expect(source).not.toMatch(/\bprisma\./);
  });

  it("removes the obsolete verifier points helper", () => {
    expect(
      existsSync(join(projectRoot, "inngest/utils/update-verfier-points.ts")),
    ).toBe(false);
  });

  it("removes the stale '+ penalty' copy from the resolution form container", () => {
    const source = readSource(
      "app/app/reports/[id]/_components/resolution-form-container.tsx",
    );

    expect(source).not.toMatch(/\+ penalty/);
    expect(source).toContain("lose points");
  });
});
