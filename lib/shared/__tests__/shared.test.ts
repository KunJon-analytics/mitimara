import { describe, expect, it, vi } from "vitest";

import {
  getErrorMessage,
  isPlainRecord,
  trimTrailingSlashes,
} from "@/lib/shared/guards";
import {
  createPrismaCodeError,
  isP2002Error,
  isP2025Error,
  isP2034Error,
  isPrismaErrorCode,
  MAX_SERIALIZABLE_RETRIES,
  withSerializableRetry,
} from "@/lib/shared/prisma-errors";

describe("lib/shared/prisma-errors", () => {
  it("exports the maximum serializable retry count", () => {
    expect(MAX_SERIALIZABLE_RETRIES).toBe(3);
  });

  describe("isPrismaErrorCode", () => {
    it("matches Error instances and plain objects carrying the requested code", () => {
      expect(isPrismaErrorCode({ code: "P2034" }, "P2034")).toBe(true);
      expect(
        isPrismaErrorCode(
          Object.assign(new Error("conflict"), { code: "P2002" }),
          "P2002",
        ),
      ).toBe(true);
      expect(isPrismaErrorCode({ code: "P2025" }, "P2025")).toBe(true);
    });

    it("returns false for a different code", () => {
      expect(isPrismaErrorCode({ code: "P2002" }, "P2034")).toBe(false);
      expect(isPrismaErrorCode({ code: "P2034" }, "P2025")).toBe(false);
    });

    it("rejects null, undefined, primitives, missing codes, and non-string codes", () => {
      expect(isPrismaErrorCode(null, "P2034")).toBe(false);
      expect(isPrismaErrorCode(undefined, "P2034")).toBe(false);
      expect(isPrismaErrorCode("P2034", "P2034")).toBe(false);
      expect(isPrismaErrorCode(2034, "P2034")).toBe(false);
      expect(isPrismaErrorCode(true, "P2034")).toBe(false);
      expect(isPrismaErrorCode({}, "P2034")).toBe(false);
      expect(isPrismaErrorCode({ code: 2034 }, "P2034")).toBe(false);
      expect(isPrismaErrorCode({ code: null }, "P2034")).toBe(false);
    });
  });

  describe("P-code shorthand guards", () => {
    it("detects P2034 write conflicts", () => {
      expect(isP2034Error({ code: "P2034" })).toBe(true);
      expect(isP2034Error(createPrismaCodeError("P2034"))).toBe(true);
      expect(isP2034Error({ code: "P2002" })).toBe(false);
      expect(isP2034Error(null)).toBe(false);
    });

    it("detects P2002 unique constraint violations", () => {
      expect(isP2002Error({ code: "P2002" })).toBe(true);
      expect(isP2002Error(createPrismaCodeError("P2002"))).toBe(true);
      expect(isP2002Error({ code: "P2034" })).toBe(false);
      expect(isP2002Error(undefined)).toBe(false);
    });

    it("detects P2025 record-not-found errors", () => {
      expect(isP2025Error({ code: "P2025" })).toBe(true);
      expect(isP2025Error(createPrismaCodeError("P2025"))).toBe(true);
      expect(isP2025Error({ code: "P2002" })).toBe(false);
      expect(isP2025Error("P2025")).toBe(false);
    });
  });

  describe("createPrismaCodeError", () => {
    it("creates an Error with the code and the default conflict message", () => {
      const error = createPrismaCodeError("P2034");

      expect(error).toBeInstanceOf(Error);
      expect(error.code).toBe("P2034");
      expect(error.message).toBe(
        "Transaction failed due to a write conflict or a deadlock",
      );
      expect(isP2034Error(error)).toBe(true);
    });

    it("supports custom messages and arbitrary Prisma codes", () => {
      const error = createPrismaCodeError(
        "P2002",
        "Unique constraint failed on the fields: (`url`)",
      );

      expect(error).toBeInstanceOf(Error);
      expect(error.code).toBe("P2002");
      expect(error.message).toBe(
        "Unique constraint failed on the fields: (`url`)",
      );
      expect(isP2002Error(error)).toBe(true);
    });
  });

  describe("withSerializableRetry", () => {
    it("returns immediately when the operation succeeds", async () => {
      const fn = vi.fn(async () => "ok");

      await expect(withSerializableRetry(fn)).resolves.toBe("ok");
      expect(fn).toHaveBeenCalledTimes(1);
    });

    it("retries P2034 up to 3 times and succeeds on the fourth attempt", async () => {
      let attempts = 0;
      const fn = vi.fn(async () => {
        attempts += 1;
        if (attempts <= MAX_SERIALIZABLE_RETRIES) {
          throw createPrismaCodeError("P2034");
        }
        return "ok";
      });

      await expect(withSerializableRetry(fn)).resolves.toBe("ok");
      expect(fn).toHaveBeenCalledTimes(4);
    });

    it("rethrows the P2034 error after retry exhaustion", async () => {
      const error = createPrismaCodeError("P2034", "still conflicting");
      const fn = vi.fn(async () => {
        throw error;
      });

      await expect(withSerializableRetry(fn)).rejects.toBe(error);
      expect(fn).toHaveBeenCalledTimes(MAX_SERIALIZABLE_RETRIES + 1);
    });

    it("rethrows non-P2034 errors immediately without retrying", async () => {
      const error = new Error("not a conflict");
      const fn = vi.fn(async () => {
        throw error;
      });

      await expect(withSerializableRetry(fn)).rejects.toBe(error);
      expect(fn).toHaveBeenCalledTimes(1);
    });

    it("honors retries = 1", async () => {
      const error = createPrismaCodeError("P2034");
      const fn = vi.fn(async () => {
        throw error;
      });

      await expect(withSerializableRetry(fn, 1)).rejects.toBe(error);
      expect(fn).toHaveBeenCalledTimes(2);
    });

    it("honors retries = 2 and succeeds on the third attempt", async () => {
      let attempts = 0;
      const fn = vi.fn(async () => {
        attempts += 1;
        if (attempts <= 2) {
          throw createPrismaCodeError("P2034");
        }
        return "ok";
      });

      await expect(withSerializableRetry(fn, 2)).resolves.toBe("ok");
      expect(fn).toHaveBeenCalledTimes(3);
    });

    it("runs once with retries = 0", async () => {
      const error = createPrismaCodeError("P2034");
      const fn = vi.fn(async () => {
        throw error;
      });

      await expect(withSerializableRetry(fn, 0)).rejects.toBe(error);
      expect(fn).toHaveBeenCalledTimes(1);
    });

    it("normalizes negative, non-finite, and fractional maxRetries", async () => {
      const error = createPrismaCodeError("P2034");

      const negativeFn = vi.fn(async () => {
        throw error;
      });
      await expect(withSerializableRetry(negativeFn, -2)).rejects.toBe(error);
      expect(negativeFn).toHaveBeenCalledTimes(1);

      const nanFn = vi.fn(async () => {
        throw error;
      });
      await expect(withSerializableRetry(nanFn, Number.NaN)).rejects.toBe(
        error,
      );
      expect(nanFn).toHaveBeenCalledTimes(1);

      const infinityFn = vi.fn(async () => {
        throw error;
      });
      await expect(
        withSerializableRetry(infinityFn, Number.POSITIVE_INFINITY),
      ).rejects.toBe(error);
      expect(infinityFn).toHaveBeenCalledTimes(1);

      const fractionalFn = vi.fn(async () => {
        throw error;
      });
      await expect(withSerializableRetry(fractionalFn, 1.9)).rejects.toBe(
        error,
      );
      expect(fractionalFn).toHaveBeenCalledTimes(2);
    });
  });
});

describe("lib/shared/guards", () => {
  describe("isPlainRecord", () => {
    it("accepts object literals and null-prototype objects", () => {
      expect(isPlainRecord({})).toBe(true);
      expect(isPlainRecord({ code: "P2034" })).toBe(true);
      expect(isPlainRecord(Object.create(null))).toBe(true);
    });

    it("rejects null, arrays, and primitives", () => {
      expect(isPlainRecord(null)).toBe(false);
      expect(isPlainRecord(undefined)).toBe(false);
      expect(isPlainRecord([])).toBe(false);
      expect(isPlainRecord([1, 2])).toBe(false);
      expect(isPlainRecord("object")).toBe(false);
      expect(isPlainRecord(1)).toBe(false);
      expect(isPlainRecord(true)).toBe(false);
      expect(isPlainRecord(Symbol("x"))).toBe(false);
    });

    it("rejects non-plain objects such as dates, maps, errors, and class instances", () => {
      class Example {
        value = 1;
      }

      expect(isPlainRecord(new Date())).toBe(false);
      expect(isPlainRecord(new Map())).toBe(false);
      expect(isPlainRecord(new Set())).toBe(false);
      expect(isPlainRecord(new Error("boom"))).toBe(false);
      expect(isPlainRecord(new Example())).toBe(false);
      expect(isPlainRecord(/regex/)).toBe(false);
    });
  });

  describe("trimTrailingSlashes", () => {
    it("removes all trailing slashes", () => {
      expect(trimTrailingSlashes("https://example.test/")).toBe(
        "https://example.test",
      );
      expect(trimTrailingSlashes("https://example.test///")).toBe(
        "https://example.test",
      );
    });

    it("leaves strings without trailing slashes unchanged", () => {
      expect(trimTrailingSlashes("https://example.test")).toBe(
        "https://example.test",
      );
      expect(trimTrailingSlashes("")).toBe("");
      expect(trimTrailingSlashes("//")).toBe("");
    });

    it("does not remove slashes inside the string", () => {
      expect(trimTrailingSlashes("https://example.test/path")).toBe(
        "https://example.test/path",
      );
      expect(trimTrailingSlashes("a/b/")).toBe("a/b");
    });
  });

  describe("getErrorMessage", () => {
    it("returns the message of an Error instance", () => {
      expect(getErrorMessage(new Error("boom"))).toBe("boom");
      expect(getErrorMessage(new TypeError("bad type"))).toBe("bad type");
    });

    it("returns string values verbatim", () => {
      expect(getErrorMessage("plain failure")).toBe("plain failure");
      expect(getErrorMessage("")).toBe("");
    });

    it("falls back to the default message for non-Error values", () => {
      expect(getErrorMessage(null)).toBe("Unknown error");
      expect(getErrorMessage(undefined)).toBe("Unknown error");
      expect(getErrorMessage({ message: "not an Error" })).toBe(
        "Unknown error",
      );
      expect(getErrorMessage(42)).toBe("Unknown error");
    });

    it("uses a caller-supplied fallback for non-Error values", () => {
      expect(getErrorMessage(null, "Request failed")).toBe("Request failed");
      expect(getErrorMessage({ reason: "nope" }, "Request failed")).toBe(
        "Request failed",
      );
    });
  });
});
