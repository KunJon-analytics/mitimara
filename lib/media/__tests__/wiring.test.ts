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
  const importRe =
    /(?:^|\n)[ \t]*(?:import|export)\s+(?:type\s+)?(?:[^;]*?\s+from\s+)?["']([^"']+)["']/g;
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
    expect(source).toContain("treeLifecycle.authorizeEvidenceUpload");

    const gateIndex = source.indexOf("authorizeEvidenceUpload");
    const signIndex = source.indexOf("signTreeEvidenceUpload");
    expect(gateIndex).toBeGreaterThan(-1);
    expect(signIndex).toBeGreaterThan(gateIndex);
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
}>;

const deleteWorkerCases: readonly DeleteWorkerCase[] = [
  {
    file: "inngest/functions/media/delete-file.ts",
    exportName: "deleteMediaFile",
    id: "delete-media-file",
    trigger: "media/file.delete",
  },
  {
    file: "inngest/functions/cloudinary/delete-file.ts",
    exportName: "deleteCloudinaryFile",
    id: "delete-cloudinary-file",
    trigger: "cloudinary/file.delete",
  },
  {
    file: "inngest/functions/uploadthing/delete-file.ts",
    exportName: "deleteUploadThingFile",
    id: "delete-uploadthing-file",
    trigger: "uploadthing/file.delete",
  },
];

describe("media inngest delete workers wiring", () => {
  it.each(deleteWorkerCases)(
    "$file exports $exportName on $trigger and delegates to mediaWorkers.deleteFile",
    (worker) => {
      const source = readSource(worker.file);

      expect(source).toContain(`export const ${worker.exportName}`);
      expect(source).toContain(`id: "${worker.id}"`);
      expect(source).toContain(`event: "${worker.trigger}"`);
      expect(source).toContain("mediaWorkers.deleteFile(");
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

    expect(route).toContain("deleteMediaFile");
    expect(route).toContain("deleteCloudinaryFile");
    expect(route).toContain("deleteUploadThingFile");

    const functionsBlock = route.slice(route.indexOf("functions:"));
    expect(functionsBlock).toContain("deleteMediaFile");
    expect(functionsBlock).toContain("deleteCloudinaryFile");
    expect(functionsBlock).toContain("deleteUploadThingFile");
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

  it("preserves native capture, bearer signing, and live token contracts", () => {
    expect(captureSource).toContain("upload_preset");
    expect(captureSource).toContain("asset_folder");
    expect(captureSource).toContain('capture="environment"');
    expect(captureSource).toContain('accept="image/*"');
    expect(captureSource).toContain("8 * 1024 * 1024");
    expect(captureSource).toContain("/api/sign-cloudinary-params");
    expect(captureSource).toContain("Authorization: `Bearer ${accessToken}`");
    expect(captureSource).toContain("https://api.cloudinary.com/v1_1/");
    expect(buttonSource).toContain("CameraCaptureButton");
    expect(buttonSource).toContain('purpose="evidence"');
    expect(buttonSource).toContain("accessToken={accessToken}");
    expect(buttonSource).toContain("addTreeEvidence(");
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
