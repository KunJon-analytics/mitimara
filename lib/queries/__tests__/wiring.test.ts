import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join, relative, resolve } from "node:path";

import { describe, expect, it } from "vitest";

const ROOT = process.cwd();

const DELETED_LEGACY_FILES = [
  "lib/services/bounty-hunt.ts",
  "lib/services/exchange.ts",
  "lib/services/profile.ts",
  "lib/services/referrer.ts",
  "lib/services/stats.ts",
  "lib/tree/services.ts",
  "app/app/(geo-needed)/trees/services.ts",
  "app/app/admin/users/[id]/service.ts",
  "app/app/reports/[id]/service.ts",
  "app/app/tree/[treeId]/report/service.ts",
];

const SCAN_EXTENSIONS = new Set([".ts", ".tsx", ".js", ".jsx", ".mjs"]);

function walkFiles(dir: string): string[] {
  if (!existsSync(dir)) return [];

  const results: string[] = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const fullPath = join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name === "__tests__" || entry.name === "node_modules") {
        continue;
      }
      results.push(...walkFiles(fullPath));
    } else if (entry.isFile()) {
      const extension = entry.name.slice(entry.name.lastIndexOf("."));
      if (SCAN_EXTENSIONS.has(extension)) {
        results.push(fullPath);
      }
    }
  }

  return results;
}

function toPosixRelative(file: string): string {
  return relative(ROOT, file).replace(/\\/g, "/");
}

describe("read-query consolidation wiring", () => {
  it.each(DELETED_LEGACY_FILES)(
    "deleted legacy file %s does not exist",
    (file) => {
      expect(existsSync(join(ROOT, file))).toBe(false);
    },
  );

  it("has zero files under app/ importing @/lib/prisma or referencing prisma.", () => {
    const violations: Array<{
      file: string;
      importsPrisma: boolean;
      usesPrisma: boolean;
    }> = [];

    for (const file of walkFiles(resolve(ROOT, "app"))) {
      const source = readFileSync(file, "utf8");
      const importsPrisma = /@\/lib\/prisma/.test(source);
      const usesPrisma = /\bprisma\./.test(source);
      if (importsPrisma || usesPrisma) {
        violations.push({
          file: toPosixRelative(file),
          importsPrisma,
          usesPrisma,
        });
      }
    }

    expect(violations).toEqual([]);
  });

  it("only lib/queries/index.ts under lib/queries/ imports @/lib/prisma or @/env.mjs", () => {
    const violations: string[] = [];

    for (const file of walkFiles(resolve(ROOT, "lib", "queries"))) {
      const relativePath = toPosixRelative(file);
      if (relativePath === "lib/queries/index.ts") continue;

      const source = readFileSync(file, "utf8");
      if (/@\/lib\/prisma|@\/env\.mjs/.test(source)) {
        violations.push(relativePath);
      }
    }

    expect(violations).toEqual([]);
  });
});
