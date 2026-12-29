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
  method: RegExp;
  successPattern: RegExp;
  requireAdmin?: boolean;
}>;

const actionCases: readonly ActionCase[] = [
  {
    file: "actions/tree/create-tree.ts",
    name: "createTree",
    method: /treeLifecycle\.createTree\s*\(/,
    successPattern: /success:\s*true,\s*treeId:\s*result\.treeId/,
  },
  {
    file: "actions/tree/edit-tree-info.ts",
    name: "editTreeInfo",
    method: /treeLifecycle\.editTreeInfo\s*\(/,
    successPattern: /success:\s*true,\s*updatedTreeId:\s*result\.treeId/,
  },
  {
    file: "actions/tree/add-evidence.ts",
    name: "addTreeEvidence",
    method: /treeLifecycle\.addTreeEvidence\s*\(/,
    successPattern:
      /success:\s*true,\s*treeId:\s*result\.treeId,\s*evidenceId:\s*result\.evidenceId/,
  },
  {
    file: "actions/tree/delete-evidence.ts",
    name: "deleteTreeEvidence",
    method: /treeLifecycle\.deleteTreeEvidence\s*\(/,
    successPattern: /success:\s*true,\s*evidenceId:\s*result\.evidenceId/,
  },
  {
    file: "actions/tree/submit-verification.ts",
    name: "submitVerification",
    method: /treeLifecycle\.submitVerification\s*\(/,
    successPattern: /success:\s*true,\s*verificationId:\s*result\.verificationId/,
  },
  {
    file: "actions/tree/create-tree-report.ts",
    name: "createTreeReport",
    method: /treePolicing\.createTreeReport\s*\(/,
    successPattern: /return\s*\{\s*success:\s*true\s*\}/,
  },
  {
    file: "actions/admin/resolve-report.ts",
    name: "resolveReport",
    method: /treePolicing\.resolveReport\s*\(/,
    successPattern: /return\s*\{\s*success:\s*true\s*\}/,
    requireAdmin: true,
  },
  {
    file: "actions/rewards/claim-operational-refill.ts",
    name: "claimOperationalRefill",
    method: /treeLifecycle\.claimOperationalRefill\s*\(/,
    successPattern: /success:\s*true,\s*points:\s*result\.points/,
  },
];

type WorkerCase = Readonly<{
  file: string;
  exportName: string;
  delegate: RegExp;
}>;

const workerCases: readonly WorkerCase[] = [
  {
    file: "inngest/functions/trees/tree-planted.ts",
    exportName: "treePlantedEvent",
    delegate: /treeWorkers\.notifyTreePlanted\s*\(/,
  },
  {
    file: "inngest/functions/trees/info-updated.ts",
    exportName: "treeInfoUpdatedEvent",
    delegate: /treeWorkers\.notifyTreeInfoUpdated\s*\(/,
  },
  {
    file: "inngest/functions/trees/new-evidence.ts",
    exportName: "newEvidenceEvent",
    delegate: /treeWorkers\.notifyEvidenceAdded\s*\(/,
  },
  {
    file: "inngest/functions/trees/new-verification.ts",
    exportName: "treeVerificationAddedEvent",
    delegate: /treeWorkers\.notifyVerificationAdded\s*\(/,
  },
  {
    file: "inngest/functions/trees/verification-completed.ts",
    exportName: "treeVerificationCompleted",
    delegate: /treeWorkers\.completeVerification\s*\(/,
  },
  {
    file: "inngest/functions/trees/new-report.ts",
    exportName: "treeReportedEvent",
    delegate: /treeWorkers\.notifyTreeReported\s*\(/,
  },
  {
    file: "inngest/functions/trees/report-resolved.ts",
    exportName: "reportResolvedEvent",
    delegate: /treeWorkers\.notifyReportResolved\s*\(/,
  },
  {
    file: "inngest/functions/trees/archive-outdated-trees.ts",
    exportName: "archiveOutdatedTrees",
    delegate: /treeWorkers\.archiveOutdated\s*\(/,
  },
  {
    file: "inngest/functions/trees/escalate-timed-out-disputes.ts",
    exportName: "escalateTimedOutDisputes",
    delegate: /treeWorkers\.escalateTimedOutDisputes\s*\(/,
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
      expect(source).not.toMatch(
        new RegExp(`export\\s+const\\s+${action.name}\\b`),
      );
      expect(source).toMatch(/from\s+["']@\/lib\/trees["']/);

      if (action.requireAdmin) {
        expect(source).toMatch(
          /requireCaller\s*\(\s*accessToken\s*,\s*\{\s*requireAdmin:\s*true\s*\}\s*\)/,
        );
      } else {
        expect(source).toMatch(/requireCaller\s*\(\s*accessToken\s*\)/);
      }

      expect(source).toMatch(action.method);
      expect(source).toMatch(action.successPattern);
      expect(source).toMatch(/success:\s*false,\s*error:\s*result\.message/);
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
    expect(source).toMatch(
      /treeLifecycle\.authorizeEvidenceUpload\s*\(\s*caller\s*,\s*treeId\s*\)/,
    );
    expect(source).toMatch(/mediaStorage\.signTreeEvidenceUpload\s*\(/);

    const gateIndex = source.indexOf("authorizeEvidenceUpload");
    const signIndex = source.indexOf("signTreeEvidenceUpload");
    expect(gateIndex).toBeGreaterThan(-1);
    expect(signIndex).toBeGreaterThan(gateIndex);

    expect(source).not.toMatch(/["']cloudinary["']/);
    expect(source).not.toMatch(/@\/env\.mjs/);
    expect(source).not.toMatch(/@\/lib\/prisma/);
    expect(source).not.toMatch(/\bprisma\./);
    expect(source).not.toMatch(/verificationNotStartedStatus/);
  });

  it("preserves 400 validation responses and propagates gate/sign status codes", () => {
    const source = readSource("app/api/sign-cloudinary-params/route.ts");

    expect(source).toMatch(/Tree id is required/);
    expect(source).toMatch(/Invalid JSON body/);
    expect(source).toMatch(/Invalid request body/);
    expect(source).toMatch(/paramsToSign is required/);
    expect(source.match(/status:\s*400/g)?.length ?? 0).toBeGreaterThanOrEqual(
      4,
    );

    expect(source).toMatch(/if\s*\(\s*!gate\.ok\s*\)/);
    expect(source).toMatch(/error:\s*gate\.message/);
    expect(source).toMatch(/status:\s*gate\.status/);
    expect(source).toMatch(/if\s*\(\s*!signed\.ok\s*\)/);
    expect(source).toMatch(/error:\s*signed\.message/);
    expect(source).toMatch(/status:\s*signed\.status/);
    expect(source).not.toMatch(/status:\s*403/);
  });
});

describe("tree inngest workers wiring", () => {
  it.each(workerCases)(
    "$file exports $exportName and delegates to treeWorkers",
    (worker) => {
      const source = readSource(worker.file);

      expect(source).toMatch(
        new RegExp(`export\\s+const\\s+${worker.exportName}\\b`),
      );
      expect(source).toMatch(/from\s+["']@\/lib\/trees["']/);
      expect(source).toMatch(/createInngestTreeStepPort\s*\(\s*step\b/);
      expect(source).toMatch(worker.delegate);
      expect(source).not.toMatch(/@\/lib\/prisma/);
      expect(source).not.toMatch(/\bprisma\./);
      expect(source).not.toMatch(/update-verfier-points/);
    },
  );

  it("keeps exact idempotency, cron, and legacy payload contracts on tree workers", () => {
    const verificationCompleted = readSource(
      "inngest/functions/trees/verification-completed.ts",
    );
    expect(verificationCompleted).toMatch(
      /idempotency:\s*["']event\.data\.treeId["']/,
    );

    const treeReported = readSource("inngest/functions/trees/new-report.ts");
    expect(treeReported).not.toMatch(/idempotency\s*:/);

    const reportResolved = readSource(
      "inngest/functions/trees/report-resolved.ts",
    );
    expect(reportResolved).toMatch(
      /idempotency:\s*["']event\.data\.reportId["']/,
    );

    const archiveOutdated = readSource(
      "inngest/functions/trees/archive-outdated-trees.ts",
    );
    expect(archiveOutdated).toMatch(/cron:\s*["']5 1 \* \* \*["']/);
  });
});

describe("tree read guards and copy cleanup", () => {
  it("filters archived trees in queryNearbyTree", () => {
    const source = readSource("lib/queries/trees.ts");
    const start = source.indexOf("export async function queryNearbyTree");
    const end = source.indexOf("export async function queryTreeById", start);

    expect(start).toBeGreaterThan(-1);
    expect(end).toBeGreaterThan(start);
    expect(source.slice(start, end)).toContain("archivedAt: null");
  });

  it("delegates the tree code route to getTreeCode without prisma", () => {
    const source = readSource("app/api/trees/[treeId]/code/route.ts");

    expect(source).toMatch(/from\s+["']@\/lib\/queries["']/);
    expect(source).toMatch(/getTreeCode\s*\(\s*treeId,\s*caller\.id\s*\)/);
    expect(source).not.toMatch(/@\/lib\/prisma/);
    expect(source).not.toMatch(/\bprisma\./);
  });

  it("uses type-only imports from lib/queries/types in validations", () => {
    const source = readSource("lib/validations/tree.ts");

    expect(source).toMatch(
      /import\s+type\s*\{[^}]*\}\s*from\s*["']@\/lib\/queries\/types["']/,
    );
    expect(source).not.toMatch(/import\s*\{[^}]*findNearbyTree/);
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
    expect(source).toMatch(/lose points/);
  });
});
