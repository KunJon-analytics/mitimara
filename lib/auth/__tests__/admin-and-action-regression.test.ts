import { readdirSync, readFileSync } from "node:fs";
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

describe("caller-auth action and API regression", () => {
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
});
