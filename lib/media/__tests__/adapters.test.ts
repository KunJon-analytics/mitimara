import { readFileSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it, vi } from "vitest";

import {
  createCloudinaryFileDeleter,
  createCloudinaryUploadSigner,
  createInngestMediaStepPort,
  createPrismaMediaReferences,
  createUploadThingFileDeleter,
} from "@/lib/media/adapters";

describe("createCloudinaryUploadSigner", () => {
  it("passes a mutable copy of params and the api secret to api_sign_request", () => {
    const apiSignRequest = vi.fn(
      (params: Record<string, unknown>, apiSecret: string) =>
        `${apiSecret}:${String(params.timestamp)}`,
    );
    const signer = createCloudinaryUploadSigner(
      { api_sign_request: apiSignRequest },
      "cloud-secret",
    );
    const params = Object.freeze({
      timestamp: "1800000000",
      source: "uw",
      upload_preset: "mitimara",
    });

    return Promise.resolve(signer.sign(params)).then((signature) => {
      expect(signature).toBe("cloud-secret:1800000000");
      expect(apiSignRequest).toHaveBeenCalledTimes(1);
      const [receivedParams, receivedSecret] = apiSignRequest.mock
        .calls[0] as [Record<string, unknown>, string];
      expect(receivedParams).toEqual(params);
      expect(receivedParams).not.toBe(params);
      expect(Object.getPrototypeOf(receivedParams)).toBe(Object.prototype);
      expect(receivedSecret).toBe("cloud-secret");
    });
  });
});

describe("createCloudinaryFileDeleter", () => {
  it("calls destroy with the handle and snake_case resource_type", async () => {
    const destroy = vi.fn(
      async (
        publicId: string,
        options?: Readonly<{ resource_type?: "image" | "video" }>,
      ) => {
        void publicId;
        void options;
        return { result: "ok" as const };
      },
    );
    const deleter = createCloudinaryFileDeleter({ destroy });

    const result = await deleter.destroy("tree-evidence/photo", {
      resourceType: "image",
    });

    expect(result).toEqual({ result: "ok" });
    expect(destroy).toHaveBeenCalledTimes(1);
    expect(destroy).toHaveBeenCalledWith("tree-evidence/photo", {
      resource_type: "image",
    });
  });

  it("forwards video resource types", async () => {
    const destroy = vi.fn(async () => ({ result: "not found" }));
    const deleter = createCloudinaryFileDeleter({ destroy });

    await expect(
      deleter.destroy("tree-evidence/clip", { resourceType: "video" }),
    ).resolves.toEqual({ result: "not found" });
    expect(destroy).toHaveBeenCalledWith("tree-evidence/clip", {
      resource_type: "video",
    });
  });
});

describe("createUploadThingFileDeleter", () => {
  it("calls deleteFiles with the handle and normalizes the result", async () => {
    const deleteFiles = vi.fn(async (keys: string | string[]) => {
      void keys;
      return { success: true, deletedCount: 1 };
    });
    const deleter = createUploadThingFileDeleter({ deleteFiles });

    const result = await deleter.deleteFile("abc123");

    expect(result).toEqual({ success: true, deletedCount: 1 });
    expect(deleteFiles).toHaveBeenCalledTimes(1);
    expect(deleteFiles).toHaveBeenCalledWith("abc123");
  });

  it("exposes a rejection result verbatim when deleteFiles reports failure", async () => {
    const deleteFiles = vi.fn(async () => ({ success: false }));
    const deleter = createUploadThingFileDeleter({ deleteFiles });

    await expect(deleter.deleteFile("abc123")).resolves.toEqual({
      success: false,
    });
  });
});

describe("createPrismaMediaReferences", () => {
  it("counts Media rows by handle", async () => {
    const count = vi.fn(
      async (args: Readonly<{ where: Readonly<{ handle: string }> }>) => {
        void args;
        return 2;
      },
    );
    const references = createPrismaMediaReferences({
      media: { count },
    });

    await expect(references.countByHandle("tree-evidence/photo")).resolves.toBe(
      2,
    );
    expect(count).toHaveBeenCalledTimes(1);
    expect(count).toHaveBeenCalledWith({
      where: { handle: "tree-evidence/photo" },
    });
  });
});

describe("createInngestMediaStepPort", () => {
  it("delegates run(id, fn) to the Inngest step", async () => {
    const recorded = vi.fn();
    const step = {
      async run<T>(id: string, fn: () => Promise<T>): Promise<T> {
        recorded(id, fn);
        return fn();
      },
    };
    const port = createInngestMediaStepPort(step);

    const result = await port.run("media.delete-file:cloudinary", async () => ({
      outcome: "deleted" as const,
    }));

    expect(result).toEqual({ outcome: "deleted" });
    expect(recorded).toHaveBeenCalledTimes(1);
    const [id, fn] = recorded.mock.calls[0] as [string, () => Promise<unknown>];
    expect(id).toBe("media.delete-file:cloudinary");
    expect(typeof fn).toBe("function");
  });
});

describe("zero-env isolation for lib/media seam", () => {
  const ROOT = process.cwd();
  const ZERO_ENV_FILES = [
    "lib/media/types.ts",
    "lib/media/rules.ts",
    "lib/media/core.ts",
    "lib/media/workers.ts",
    "lib/media/adapters.ts",
    "lib/media/testing.ts",
  ];
  const FORBIDDEN_RUNTIME_IMPORT_PATTERNS: RegExp[] = [
    /^@\/env\.mjs$/,
    /^cloudinary(?:\/|$)/,
    /^uploadthing(?:\/|$)/,
    /^@\/lib\/prisma$/,
    /^@\/inngest\/client$/,
    /^next(?:\/|$)/,
    /^\.\/index$/,
  ];

  function isClauseTypeOnly(clause: string): boolean {
    const match = clause.match(/^\{\s*([\s\S]*)\s*\}$/);
    if (!match) return false;
    const specifiers = match[1]
      .split(",")
      .map((specifier) => specifier.trim())
      .filter(Boolean);
    return (
      specifiers.length > 0 &&
      specifiers.every((specifier) => /^type\s+/.test(specifier))
    );
  }

  function collectRuntimeImports(source: string): string[] {
    const imports: string[] = [];

    const staticImportRe =
      /(?:^|\n)[ \t]*(?:import|export)\s+(type\s+)?(?:([^;]*?)\s+from\s+)?["']([^"']+)["']/g;
    let match: RegExpExecArray | null;
    while ((match = staticImportRe.exec(source)) !== null) {
      const [, typeKeyword, clause, moduleSource] = match;
      if (typeKeyword) continue;
      if (clause && isClauseTypeOnly(clause)) continue;
      imports.push(moduleSource);
    }

    const dynamicImportRe = /\bimport\s*\(\s*["'`]([^"'`]+)["'`]\s*\)/g;
    while ((match = dynamicImportRe.exec(source)) !== null) {
      imports.push(match[1]);
    }

    return imports;
  }

  it.each(ZERO_ENV_FILES)(
    "%s has zero forbidden runtime imports",
    (file) => {
      const source = readFileSync(join(ROOT, file), "utf8");
      const runtimeImports = collectRuntimeImports(source);
      const forbidden = runtimeImports.filter((moduleSource) =>
        FORBIDDEN_RUNTIME_IMPORT_PATTERNS.some((pattern) =>
          pattern.test(moduleSource),
        ),
      );
      expect(forbidden).toEqual([]);
    },
  );

  it("dynamically imports all six env-free media modules without .env", async () => {
    const modules = await Promise.all([
      import("@/lib/media/types"),
      import("@/lib/media/rules"),
      import("@/lib/media/core"),
      import("@/lib/media/workers"),
      import("@/lib/media/adapters"),
      import("@/lib/media/testing"),
    ]);

    expect(modules).toHaveLength(6);
    expect(
      typeof (modules[4] as { createCloudinaryUploadSigner?: unknown })
        .createCloudinaryUploadSigner,
    ).toBe("function");
    expect(
      typeof (modules[4] as { createInngestMediaStepPort?: unknown })
        .createInngestMediaStepPort,
    ).toBe("function");
  });

  it("keeps the composition root lazy with no module-level SDK initialization", () => {
    const source = readFileSync(join(ROOT, "lib/media/index.ts"), "utf8");
    const getDepsIndex = source.indexOf("function getMediaDeps");
    expect(getDepsIndex).toBeGreaterThan(-1);

    for (const needle of ["cloudinary.config(", "new UTApi("]) {
      const firstIndex = source.indexOf(needle);
      expect(firstIndex, needle).toBeGreaterThan(-1);
      expect(source.indexOf(needle, firstIndex + 1), needle).toBe(-1);
      expect(firstIndex, needle).toBeGreaterThan(getDepsIndex);
    }
  });
});
