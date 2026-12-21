import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join, relative, sep } from "node:path";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

const projectRoot = fileURLToPath(new URL("../../../", import.meta.url));

function listFiles(directory: string, suffix: string): string[] {
  let entries;
  try {
    entries = readdirSync(directory, { withFileTypes: true });
  } catch {
    return [];
  }

  const files: string[] = [];
  for (const entry of entries) {
    const fullPath = join(directory, entry.name);
    if (entry.isDirectory()) {
      files.push(...listFiles(fullPath, suffix));
    } else if (entry.isFile() && entry.name.endsWith(suffix)) {
      files.push(fullPath);
    }
  }
  return files;
}

function toRelativePath(filePath: string): string {
  return relative(projectRoot, filePath).split(sep).join("/");
}

function readSource(filePath: string): string {
  return readFileSync(filePath, "utf8");
}

const actionFiles = listFiles(join(projectRoot, "actions"), ".ts");
const apiRouteFiles = listFiles(join(projectRoot, "app", "api"), "route.ts");
const actionAndApiFiles = [...actionFiles, ...apiRouteFiles];

const clientSourceFiles = [
  ...listFiles(join(projectRoot, "app"), ".ts"),
  ...listFiles(join(projectRoot, "app"), ".tsx"),
  ...listFiles(join(projectRoot, "components"), ".ts"),
  ...listFiles(join(projectRoot, "components"), ".tsx"),
  ...listFiles(join(projectRoot, "hooks"), ".ts"),
  ...listFiles(join(projectRoot, "hooks"), ".tsx"),
];

describe("caller-auth action and API regression", () => {
  it("discovers action and API route files before asserting on them", () => {
    const adminActionFiles = listFiles(
      join(projectRoot, "actions", "admin"),
      ".ts",
    );

    expect(actionFiles.length).toBeGreaterThan(0);
    expect(adminActionFiles.length).toBeGreaterThan(0);
    expect(apiRouteFiles.length).toBeGreaterThan(0);
  });

  it("has no isValidAccessToken imports or calls under actions/ or app/api/", () => {
    const offenders = actionAndApiFiles.filter((filePath) =>
      /\bisValidAccessToken\b/.test(readSource(filePath)),
    );

    expect(offenders.map(toRelativePath)).toEqual([]);
  });

  it("has no Prisma lookups by accessToken under actions/ or app/api/", () => {
    const accessTokenLookup =
      /\b(?:planter|creator|user|where)\s*:\s*\{[^}]*\baccessToken\b/;
    const offenders = actionAndApiFiles.filter((filePath) =>
      accessTokenLookup.test(readSource(filePath)),
    );

    expect(offenders.map(toRelativePath)).toEqual([]);
  });

  it("removes isValidAccessToken from platform-api-client while preserving the default export", () => {
    const source = readSource(
      join(projectRoot, "lib", "pi", "platform-api-client.ts"),
    );

    expect(source).not.toMatch(/\bisValidAccessToken\b/);
    expect(source).toMatch(/export\s+default\s+platformAPIClient\b/);
  });

  it("does not import the client-side is-admin helper under actions/admin/", () => {
    const adminActionFiles = listFiles(
      join(projectRoot, "actions", "admin"),
      ".ts",
    );
    const offenders = adminActionFiles.filter((filePath) =>
      readSource(filePath).includes("@/lib/validations/admin/is-admin"),
    );

    expect(offenders.map(toRelativePath)).toEqual([]);
  });

  it("wires both admin actions through requireCaller with requireAdmin true", () => {
    const adminActionPaths = [
      "actions/admin/resolve-report.ts",
      "actions/admin/reward-user.ts",
    ] as const;
    const requireAdminCall =
      /requireCaller\(\s*accessToken\s*,\s*\{\s*requireAdmin:\s*true\s*\}\s*\)/;
    const offenders = adminActionPaths.filter((relativePath) => {
      const source = readSource(join(projectRoot, relativePath));
      return (
        !requireAdminCall.test(source) ||
        !source.includes('from "@/lib/auth"')
      );
    });

    expect(offenders).toEqual([]);
  });

  it("guards direct point debits with an atomic conditional user.update where clause", () => {
    const source = readSource(
      join(projectRoot, "actions/local-bounty/create-bounty.ts"),
    );
    const atomicDebitUpdate =
      /prisma\.user\.update\(\{\s*where:\s*\{(?=[^}]*\bid:\s*caller\.id)(?=[^}]*\bpoints:\s*\{\s*gte:)[^}]*\}/;

    expect(source).toMatch(atomicDebitUpdate);
  });

  it("delegates tree recommendation requests to treeRecommender.request", () => {
    const source = readSource(
      join(projectRoot, "actions/tree/recommend-tree.ts"),
    );

    expect(source).toMatch(
      /import\s*\{[^}]*\btreeRecommender\b[^}]*\}\s*from\s*["']@\/lib\/ai["']/,
    );
    expect(source).toMatch(/treeRecommender\.request\s*\(/);
    expect(source).not.toMatch(/prisma\.user\.update/);
  });

  it("guards transactional point debits in lib/ai/adapters.ts with a conditional tx.user.update where clause", () => {
    const source = readSource(join(projectRoot, "lib", "ai", "adapters.ts"));
    const atomicDebitUpdate =
      /tx\.user\.update\(\{\s*where:\s*\{(?=[^}]*\bid:\s*input\.userId)(?=[^}]*\bpoints:\s*\{\s*gte:)[^}]*\}/;

    expect(source).toMatch(atomicDebitUpdate);
  });
});

describe("client-auth hygiene regression", () => {
  it("discovers client source files before asserting on them", () => {
    expect(
      listFiles(join(projectRoot, "app"), ".tsx").length,
    ).toBeGreaterThan(0);
    expect(
      listFiles(join(projectRoot, "components"), ".tsx").length,
    ).toBeGreaterThan(0);
    expect(listFiles(join(projectRoot, "hooks"), ".ts").length).toBeGreaterThan(
      0,
    );
  });

  it("has no query-string tokens or legacy /api/profile/ fetches under app/, components/, or hooks/", () => {
    const legacyClientPattern =
      /\?token=|\?accessToken=|\?userid=|\/api\/profile\//;
    const offenders = clientSourceFiles.filter((filePath) =>
      legacyClientPattern.test(readSource(filePath)),
    );

    expect(offenders.map(toRelativePath)).toEqual([]);
  });

  it("removes the hardcoded client admin allowlist helper", () => {
    const offenders = clientSourceFiles.filter((filePath) =>
      readSource(filePath).includes("lib/validations/admin/is-admin"),
    );

    expect(offenders.map(toRelativePath)).toEqual([]);
    expect(
      existsSync(
        join(projectRoot, "lib", "validations", "admin", "is-admin.ts"),
      ),
    ).toBe(false);
  });

  it("signs Cloudinary uploads with a bearer Authorization header instead of signatureEndpoint", () => {
    const source = readSource(
      join(
        projectRoot,
        "app",
        "app",
        "tree",
        "[treeId]",
        "_component",
        "cloudinary-button.tsx",
      ),
    );

    expect(source).not.toMatch(/signatureEndpoint\s*=/);
    expect(source).toContain("uploadSignature");
    const uploadSignatureSource = source.slice(
      source.indexOf("uploadSignature"),
    );
    expect(uploadSignatureSource).toContain("Authorization");
    expect(uploadSignatureSource).toMatch(/Bearer\s+\$\{/);
  });

  it("reads the live access token via ref in both Cloudinary uploadSignature and addTreeEvidence callbacks", () => {
    const source = readSource(
      join(
        projectRoot,
        "app",
        "app",
        "tree",
        "[treeId]",
        "_component",
        "cloudinary-button.tsx",
      ),
    );

    const uploadSignatureStart = source.indexOf("uploadSignature");
    const uploadSignatureBlock = source.slice(
      uploadSignatureStart,
      source.indexOf("onSuccess", uploadSignatureStart),
    );
    const addTreeEvidenceStart = source.indexOf("addTreeEvidence(");
    const addTreeEvidenceBlock = source.slice(
      addTreeEvidenceStart,
      source.indexOf(")", addTreeEvidenceStart),
    );

    expect(uploadSignatureBlock).toContain("accessTokenRef.current");
    expect(addTreeEvidenceBlock).toContain(
      "accessToken: accessTokenRef.current",
    );
    expect(addTreeEvidenceBlock).not.toMatch(/\baccessToken\s*,/);
  });
});
