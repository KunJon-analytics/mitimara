import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  classifyPaymentStartError,
  formatPiSdkErrorMessage,
  isHttpUnauthorizedError,
  isPiPaymentsScopeError,
  isUserCancelledPiError,
} from "@/lib/pi/payment-client";
import {
  ensurePiSdkReady,
  getPiSdkStatus,
  initializePiSdkSafely,
  markPiSdkError,
  resetPiSdkStoreForTests,
  retryLoadPiSdk,
} from "@/lib/pi/sdk-store";

function stubPi(pi: unknown) {
  const windowObject: { Pi?: unknown } = { Pi: pi };
  vi.stubGlobal("window", windowObject);
  return windowObject;
}

function makePi(init = vi.fn()) {
  return {
    init,
    authenticate: vi.fn(),
    createPayment: vi.fn(),
  };
}

describe("payment-client error helpers", () => {
  it("recognizes Pi payments scope and auth errors", () => {
    expect(
      isPiPaymentsScopeError(
        new Error('Cannot create a payment without "payments" scope'),
      ),
    ).toBe(true);
    expect(
      isPiPaymentsScopeError({
        response: { data: { error: "Missing payments scope" } },
      }),
    ).toBe(true);
    expect(
      isPiPaymentsScopeError(new Error("User must authenticate first")),
    ).toBe(true);
    expect(isPiPaymentsScopeError(new Error("Network failed"))).toBe(false);
    expect(isPiPaymentsScopeError(null)).toBe(false);
  });

  it("detects HTTP 401 errors from response.status or status", () => {
    expect(isHttpUnauthorizedError({ response: { status: 401 } })).toBe(true);
    expect(isHttpUnauthorizedError({ status: 401 })).toBe(true);
    expect(isHttpUnauthorizedError({ response: { status: 403 } })).toBe(false);
    expect(isHttpUnauthorizedError(new Error("unauthorized"))).toBe(false);
    expect(isHttpUnauthorizedError(null)).toBe(false);
  });

  it("detects user-cancelled Pi errors", () => {
    expect(isUserCancelledPiError(new Error("Payment cancelled by user"))).toBe(
      true,
    );
    expect(isUserCancelledPiError(new Error("Canceled by user"))).toBe(true);
    expect(isUserCancelledPiError(new Error("User cancelled the flow"))).toBe(
      true,
    );
    expect(isUserCancelledPiError(new Error("Payment failed"))).toBe(false);
  });

  it("formats Pi SDK error messages in priority order with a safe fallback", () => {
    expect(
      formatPiSdkErrorMessage(
        {
          response: {
            data: { error: "Server error", message: "Server message" },
          },
          message: "raw",
        },
        "fallback",
      ),
    ).toBe("Server error");
    expect(
      formatPiSdkErrorMessage(
        { response: { data: { message: "Server message" } } },
        "fallback",
      ),
    ).toBe("Server message");
    expect(formatPiSdkErrorMessage(new Error("Direct message"), "fallback")).toBe(
      "Direct message",
    );
    expect(formatPiSdkErrorMessage(new Error("   "), "fallback")).toBe(
      "fallback",
    );
    expect(
      formatPiSdkErrorMessage(
        new TypeError(
          "Cannot read properties of undefined (reading 'createPayment')",
        ),
        "fallback",
      ),
    ).toBe("fallback");
    expect(
      formatPiSdkErrorMessage(new Error("window.Pi is undefined"), "fallback"),
    ).toBe("fallback");
    expect(
      formatPiSdkErrorMessage(
        new Error("Pi.createPayment is not a function"),
        "fallback",
      ),
    ).toBe("fallback");
  });

  it("classifies payment start errors", () => {
    expect(
      classifyPaymentStartError(
        new Error('Cannot create a payment without "payments" scope'),
      ),
    ).toEqual({
      kind: "needs_reauth",
      message:
        "Your Pi payment session expired. Sign in with Pi again to continue without losing your details.",
    });

    expect(
      classifyPaymentStartError(new Error("window.Pi is undefined")),
    ).toEqual({
      kind: "no_pi_sdk",
      message:
        "Pi Wallet isn't connected in this view yet. Retry connection or reload MitiMara inside Pi Browser.",
    });

    expect(
      classifyPaymentStartError(
        new TypeError("Cannot read properties of null (reading 'x')"),
      ),
    ).toEqual({
      kind: "no_pi_sdk",
      message:
        "Pi Wallet isn't connected in this view yet. Retry connection or reload MitiMara inside Pi Browser.",
    });

    expect(classifyPaymentStartError(new Error("Payment cancelled by user"))).toEqual({
      kind: "cancelled",
      message: "Payment was cancelled.",
    });

    expect(classifyPaymentStartError(new Error("Something exploded"))).toEqual({
      kind: "error",
      message: "Something exploded",
    });

    expect(classifyPaymentStartError(new Error("   "))).toEqual({
      kind: "error",
      message: "Unable to start the Pi Payment. Try again from Pi Browser.",
    });
  });
});

describe("Pi SDK store", () => {
  let errorSpy: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    resetPiSdkStoreForTests();
    errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
  });

  afterEach(() => {
    errorSpy.mockRestore();
    vi.unstubAllGlobals();
    resetPiSdkStoreForTests();
  });

  it("returns false and marks unavailable when window.Pi is missing", () => {
    vi.stubGlobal("window", {});
    expect(initializePiSdkSafely(false)).toBe(false);
    expect(getPiSdkStatus()).toBe("unavailable");
  });

  it("initializes the SDK once and reports ready when methods exist", () => {
    const init = vi.fn();
    stubPi(makePi(init));

    expect(initializePiSdkSafely(false)).toBe(true);
    expect(initializePiSdkSafely(true)).toBe(true);
    expect(init).toHaveBeenCalledTimes(1);
    expect(init).toHaveBeenCalledWith({ version: "2.0", sandbox: false });
    expect(getPiSdkStatus()).toBe("ready");
  });

  it("catches init errors without crashing and marks unavailable", () => {
    const init = vi.fn(() => {
      throw new Error("sdk init exploded");
    });
    stubPi(makePi(init));

    expect(() => initializePiSdkSafely(true)).not.toThrow();
    expect(initializePiSdkSafely(true)).toBe(false);
    expect(init).toHaveBeenCalledTimes(1);
    expect(getPiSdkStatus()).toBe("unavailable");
    expect(errorSpy).toHaveBeenCalledWith(
      "Pi SDK init failed",
      expect.any(Error),
    );
  });

  it("marks errors as unavailable unless payment methods are present", () => {
    const windowObject: { Pi?: unknown } = {};
    vi.stubGlobal("window", windowObject);
    markPiSdkError();
    expect(getPiSdkStatus()).toBe("unavailable");

    windowObject.Pi = makePi();
    markPiSdkError();
    expect(getPiSdkStatus()).toBe("ready");
  });

  it("resolves ready immediately when payment methods are available", async () => {
    const init = vi.fn();
    stubPi(makePi(init));

    await expect(
      ensurePiSdkReady({ sandbox: false, timeoutMs: 100, pollMs: 10 }),
    ).resolves.toBe(true);
    expect(init).toHaveBeenCalledTimes(1);
    expect(getPiSdkStatus()).toBe("ready");
  });

  it("polls until the Pi SDK becomes available", async () => {
    const windowObject: { Pi?: unknown } = {};
    vi.stubGlobal("window", windowObject);
    const init = vi.fn();

    const readyPromise = ensurePiSdkReady({
      sandbox: false,
      timeoutMs: 500,
      pollMs: 10,
    });
    setTimeout(() => {
      windowObject.Pi = makePi(init);
    }, 30);

    await expect(readyPromise).resolves.toBe(true);
    expect(init).toHaveBeenCalledTimes(1);
    expect(getPiSdkStatus()).toBe("ready");
  });

  it("returns false from ensurePiSdkReady when Pi init throws", async () => {
    const init = vi.fn(() => {
      throw new Error("sdk init exploded");
    });
    stubPi(makePi(init));

    await expect(
      ensurePiSdkReady({ sandbox: false, timeoutMs: 50, pollMs: 10 }),
    ).resolves.toBe(false);
    expect(init).toHaveBeenCalledTimes(1);
    expect(getPiSdkStatus()).toBe("unavailable");
  });

  it("retries window.Pi.init in retryLoadPiSdk after a transient failure", async () => {
    let attempts = 0;
    const init = vi.fn(() => {
      attempts += 1;
      if (attempts === 1) {
        throw new Error("transient init failure");
      }
    });
    stubPi(makePi(init));

    expect(initializePiSdkSafely(false)).toBe(false);
    expect(getPiSdkStatus()).toBe("unavailable");

    await expect(retryLoadPiSdk(false)).resolves.toBe(true);
    expect(init).toHaveBeenCalledTimes(2);
    expect(getPiSdkStatus()).toBe("ready");
  });

  it("deduplicates concurrent retryLoadPiSdk script injections", async () => {
    type FakeScript = {
      src?: string;
      async?: boolean;
      onload?: (() => void) | null;
      onerror?: (() => void) | null;
      setAttribute: ReturnType<typeof vi.fn>;
      parentNode?: unknown;
    };
    const windowObject: { Pi?: unknown } = {};
    const appendedScripts: FakeScript[] = [];
    const head = {
      appendChild: vi.fn((node: FakeScript) => {
        node.parentNode = { removeChild: vi.fn() };
        appendedScripts.push(node);
        return node;
      }),
      removeChild: vi.fn((node: FakeScript) => node),
    };
    const createElement = vi.fn(() => {
      const script: FakeScript = { setAttribute: vi.fn() };
      return script;
    });
    vi.stubGlobal("window", windowObject);
    vi.stubGlobal("document", { createElement, head });

    const first = retryLoadPiSdk(false, 1000);
    const second = retryLoadPiSdk(false, 1000);

    expect(createElement).toHaveBeenCalledTimes(1);
    expect(appendedScripts).toHaveLength(1);

    windowObject.Pi = makePi();
    appendedScripts[0].onload?.();

    await expect(Promise.all([first, second])).resolves.toEqual([true, true]);
    expect(createElement).toHaveBeenCalledTimes(1);
  });

  it("injects the Pi SDK script on demand when no SDK tag is present", async () => {
    type FakeScript = {
      src?: string;
      async?: boolean;
      onload?: (() => void) | null;
      onerror?: (() => void) | null;
      setAttribute: ReturnType<typeof vi.fn>;
      parentNode?: unknown;
    };
    const windowObject: { Pi?: unknown } = {};
    const appendedScripts: FakeScript[] = [];
    const head = {
      appendChild: vi.fn((node: FakeScript) => {
        node.parentNode = { removeChild: vi.fn() };
        appendedScripts.push(node);
        return node;
      }),
    };
    const createElement = vi.fn(() => {
      const script: FakeScript = { setAttribute: vi.fn() };
      return script;
    });
    const querySelector = vi.fn(() => null);

    vi.stubGlobal("window", windowObject);
    vi.stubGlobal("document", { createElement, head, querySelector });

    const readyPromise = ensurePiSdkReady({
      sandbox: false,
      timeoutMs: 1000,
      pollMs: 10,
    });

    expect(querySelector).toHaveBeenCalledWith('script[src*="sdk.minepi.com"]');
    expect(createElement).toHaveBeenCalledTimes(1);
    expect(appendedScripts).toHaveLength(1);
    expect(appendedScripts[0].src).toBe("https://sdk.minepi.com/pi-sdk.js");

    windowObject.Pi = makePi();
    appendedScripts[0].onload?.();

    await expect(readyPromise).resolves.toBe(true);
    expect(getPiSdkStatus()).toBe("ready");
  });

  it("does not inject a duplicate Pi SDK script when the tag is already present", async () => {
    const windowObject: { Pi?: unknown } = {};
    const createElement = vi.fn();
    const appendChild = vi.fn();
    const querySelector = vi.fn(() => ({}));

    vi.stubGlobal("window", windowObject);
    vi.stubGlobal("document", {
      createElement,
      head: { appendChild },
      querySelector,
    });

    await expect(
      ensurePiSdkReady({ sandbox: false, timeoutMs: 35, pollMs: 10 }),
    ).resolves.toBe(false);
    expect(querySelector).toHaveBeenCalledWith('script[src*="sdk.minepi.com"]');
    expect(createElement).not.toHaveBeenCalled();
    expect(appendChild).not.toHaveBeenCalled();
  });

  it("returns false when polling times out", async () => {
    vi.stubGlobal("window", {});

    await expect(
      ensurePiSdkReady({ sandbox: false, timeoutMs: 35, pollMs: 10 }),
    ).resolves.toBe(false);
  });
});
