import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

const projectRoot = process.cwd();

function readSource(relativePath: string): string {
  return readFileSync(join(projectRoot, relativePath), "utf8");
}

function readSourceDir(relativeDir: string): string {
  return readdirSync(join(projectRoot, relativeDir))
    .filter((name) => name.endsWith(".ts"))
    .map((name) => readSource(`${relativeDir}/${name}`))
    .join("\n");
}

function importSources(source: string): string[] {
  const sources: string[] = [];
  const importRe = /(?:^|\n)[ \t]*(?:import|export)\s+(?:type\s+)?(?:[^;]*?\s+from\s+)?["']([^"']+)["']/g;
  let match: RegExpExecArray | null;
  while ((match = importRe.exec(source)) !== null) {
    sources.push(match[1]);
  }
  return sources;
}

describe("sign-cloudinary-params route wiring", () => {
  const source = readSource("app/api/sign-cloudinary-params/route.ts");

  it("authorizes before delegating to mediaStorage.signTreeEvidenceUpload", () => {
    expect(source).toMatch(/from\s+["']@\/lib\/media["']/);
    expect(source).toMatch(
      /treeLifecycle\.authorizeEvidenceUpload\s*\(\s*caller\s*,\s*treeId\s*\)/,
    );
    expect(source).toMatch(/mediaStorage\.signTreeEvidenceUpload\s*\(/);

    const gateIndex = source.indexOf("authorizeEvidenceUpload");
    const signIndex = source.indexOf("signTreeEvidenceUpload");
    expect(gateIndex).toBeGreaterThan(-1);
    expect(signIndex).toBeGreaterThan(gateIndex);
  });

  it("propagates gate and sign failure statuses", () => {
    expect(source).toMatch(/if\s*\(\s*!gate\.ok\s*\)/);
    expect(source).toMatch(/error:\s*gate\.message/);
    expect(source).toMatch(/status:\s*gate\.status/);
    expect(source).toMatch(/if\s*\(\s*!signed\.ok\s*\)/);
    expect(source).toMatch(/error:\s*signed\.message/);
    expect(source).toMatch(/status:\s*signed\.status/);
    expect(source).toMatch(/signature:\s*signed\.signature/);
  });

  it("has zero direct cloudinary SDK or env imports", () => {
    const imports = importSources(source);
    expect(
      imports.filter((item) => /^cloudinary(?:\/|$)|^@\/env\.mjs$/.test(item)),
    ).toEqual([]);
    expect(source).not.toMatch(/cloudinary\.config|api_sign_request/);
  });
});

type DeleteWorkerCase = Readonly<{
  file: string;
  exportName: string;
  id: string;
  trigger: string;
  delegatePattern: RegExp;
}>;

const deleteWorkerCases: readonly DeleteWorkerCase[] = [
  {
    file: "inngest/functions/media/delete-file.ts",
    exportName: "deleteMediaFile",
    id: "delete-media-file",
    trigger: "media/file.delete",
    delegatePattern:
      /mediaWorkers\.deleteFile\s*\(\s*event\.data(?:\s+as\s+MediaDeleteEventData)?\s*,/,
  },
  {
    file: "inngest/functions/cloudinary/delete-file.ts",
    exportName: "deleteCloudinaryFile",
    id: "delete-cloudinary-file",
    trigger: "cloudinary/file.delete",
    delegatePattern:
      /mediaWorkers\.deleteFile\s*\(\s*\{\s*provider:\s*["']cloudinary["']\s*,\s*handle:\s*event\.data\.fileHandle\s*,\s*resourceType:\s*["']image["']\s*,\s*\}\s*,/,
  },
  {
    file: "inngest/functions/uploadthing/delete-file.ts",
    exportName: "deleteUploadThingFile",
    id: "delete-uploadthing-file",
    trigger: "uploadthing/file.delete",
    delegatePattern:
      /mediaWorkers\.deleteFile\s*\(\s*\{\s*provider:\s*["']uploadthing["']\s*,\s*handle:\s*event\.data\.fileHandle\s*,\s*resourceType:\s*["']image["']\s*,\s*\}\s*,/,
  },
];

describe("media inngest delete workers wiring", () => {
  it.each(deleteWorkerCases)(
    "$file exports $exportName on $trigger and delegates to mediaWorkers.deleteFile",
    (worker) => {
      const source = readSource(worker.file);

      expect(source).toMatch(
        new RegExp(`export\\s+const\\s+${worker.exportName}\\b`),
      );
      expect(source).toMatch(
        new RegExp(`id:\\s*["']${worker.id}["']`),
      );
      expect(source).toMatch(
        new RegExp(
          `triggers:\\s*\\[\\s*\\{\\s*event:\\s*["']${worker.trigger.replace(/\//g, "\\/")}["']\\s*\\}\\s*\\]`,
        ),
      );
      expect(source).toMatch(/mediaWorkers\.deleteFile\s*\(/);
      expect(source).toMatch(
        /createInngestMediaStepPort\s*\(\s*step\s+as\s+unknown\s+as\s+Parameters<typeof\s+createInngestMediaStepPort>\[0\]\s*,?\s*\)/,
      );
      expect(source).toMatch(worker.delegatePattern);
      expect(source).toMatch(/from\s+["']@\/lib\/media["']/);

      const imports = importSources(source);
      expect(
        imports.filter((item) =>
          /^cloudinary(?:\/|$)|^uploadthing(?:\/|$)|^@\/env\.mjs$|^@\/lib\/prisma$/.test(
            item,
          ),
        ),
      ).toEqual([]);
      expect(source).not.toMatch(/@\/lib\/uploadthing\/server/);
      expect(source).not.toMatch(/cloudinary\.config|api_sign_request/);
      expect(source).not.toMatch(/\bprisma\./);
    },
  );

  it("registers all three media delete workers in app/api/inngest/route.ts", () => {
    const route = readSource("app/api/inngest/route.ts");

    expect(route).toMatch(
      /import\s*\{\s*deleteMediaFile\s*\}\s*from\s*["']@\/inngest\/functions\/media\/delete-file["']/,
    );
    expect(route).toMatch(
      /import\s*\{\s*deleteCloudinaryFile\s*\}\s*from\s*["']@\/inngest\/functions\/cloudinary\/delete-file["']/,
    );
    expect(route).toMatch(
      /import\s*\{\s*deleteUploadThingFile\s*\}\s*from\s*["']@\/inngest\/functions\/uploadthing\/delete-file["']/,
    );

    const functionsBlock = route.slice(route.indexOf("functions:"));
    expect(functionsBlock).toMatch(/\bdeleteMediaFile\b/);
    expect(functionsBlock).toMatch(/\bdeleteCloudinaryFile\b/);
    expect(functionsBlock).toMatch(/\bdeleteUploadThingFile\b/);
  });
});

describe("lib/trees provider decoupling", () => {
  it.each([
    ["lib/trees/core.ts", () => readSource("lib/trees/core.ts")],
    ["lib/trees/rules", () => readSourceDir("lib/trees/rules")],
    ["lib/trees/types", () => readSourceDir("lib/trees/types")],
  ])("%s contains zero legacy provider strings", (_label, loadSource) => {
    const source = loadSource();
    expect(source).not.toContain("ufs.sh/f");
    expect(source).not.toContain("cloudinary/file.delete");
    expect(source).not.toContain("uploadthing/file.delete");
  });
});

describe("native live camera upload wiring", () => {
  const buttonSource = readSource(
    "app/app/tree/[treeId]/_component/cloudinary-button.tsx",
  );
  const captureSource = readSource("components/app/camera-capture-button.tsx");

  it("uses shared preset and asset folder helpers from lib/media/rules", () => {
    expect(captureSource).toMatch(
      /import\s*\{[^}]*\bTREE_EVIDENCE_UPLOAD_PRESET\b[^}]*\}\s*from\s*["']@\/lib\/media\/rules["']/,
    );
    expect(captureSource).toMatch(
      /import\s*\{[^}]*\bbuildTreeEvidenceAssetFolder\b[^}]*\}\s*from\s*["']@\/lib\/media\/rules["']/,
    );
    expect(captureSource).toMatch(
      /import\s*\{[^}]*\bbuildTreeVerificationAssetFolder\b[^}]*\}\s*from\s*["']@\/lib\/media\/rules["']/,
    );
    expect(captureSource).toContain("upload_preset");
    expect(captureSource).toContain("asset_folder");
    expect(buttonSource).toContain("CameraCaptureButton");
    expect(buttonSource).toContain('purpose="evidence"');
  });

  it("preserves native capture, bearer signing, and live token contracts", () => {
    expect(captureSource).toContain('capture="environment"');
    expect(captureSource).toContain('accept="image/*"');
    expect(captureSource).toContain("8 * 1024 * 1024");
    expect(captureSource).toContain("/api/sign-cloudinary-params");
    expect(captureSource).toContain("Authorization: `Bearer ${accessToken}`");
    expect(captureSource).toContain("https://api.cloudinary.com/v1_1/");
    expect(buttonSource).toMatch(/accessToken=\{accessToken\}/);
    expect(buttonSource).toMatch(
      /addTreeEvidence\s*\(\s*\{[\s\S]*?accessToken,/,
    );
  });
});

describe("dead Filestack and unused uploadthing cleanup", () => {
  it.each([
    "lib/services/filestack-policy.ts",
    "task/migrate-files.ts",
    "lib/uploadthing/server.ts",
  ])("%s does not exist", (file) => {
    expect(existsSync(join(projectRoot, file))).toBe(false);
  });

  it("package.json removes filestack-js and the migrate-file script", () => {
    const pkg = readSource("package.json");
    expect(pkg).not.toMatch(/filestack-js/);
    expect(pkg).not.toMatch(/migrate-file/);
  });

  it.each(["env.mjs", ".env.example", "lib/utils.ts"])(
    "%s contains zero Filestack or unused UploadThing references",
    (file) => {
      const source = readSource(file);
      expect(source).not.toMatch(/FILESTACK/i);
      expect(source).not.toMatch(/filestack-js/i);
      expect(source).not.toMatch(/getImageUrlWithPolicy/);
      expect(source).not.toMatch(/UPLOADTHING_CALLBACK_URL/);
    },
  );
});

describe("rejected evidence cleanup optimization", () => {
  it("computes planEvidenceDeletion before fetching the auth snapshot in maybeEmitRejectedImageCleanup", () => {
    const source = readSource("lib/trees/core.ts");
    const start = source.indexOf("async function maybeEmitRejectedImageCleanup");
    const end = source.indexOf("async function addTreeEvidence", start);

    expect(start).toBeGreaterThan(-1);
    expect(end).toBeGreaterThan(start);

    const body = source.slice(start, end);
    const planIndex = body.indexOf("planEvidenceDeletion");
    const snapshotIndex = body.indexOf("getEvidenceAuthSnapshot");

    expect(planIndex).toBeGreaterThan(-1);
    expect(snapshotIndex).toBeGreaterThan(-1);
    expect(planIndex).toBeLessThan(snapshotIndex);
    expect(body).toContain('plan.action !== "delete"');
  });
});
