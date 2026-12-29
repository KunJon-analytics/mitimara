import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";

import { beforeEach, describe, expect, it, vi } from "vitest";

import type { PaymentDTO, PaymentDTOMemo } from "@/types/pi";

const mocks = vi.hoisted(() => ({
  post: vi.fn(),
  toastSuccess: vi.fn(),
  toastError: vi.fn(),
}));

vi.mock("@/lib/axios-client", () => ({
  default: {
    post: mocks.post,
  },
  axiosConfig: {
    headers: {
      "Content-Type": "application/json",
      "Access-Control-Allow-Origin": "*",
    },
  },
}));

vi.mock("sonner", () => ({
  toast: {
    success: mocks.toastSuccess,
    error: mocks.toastError,
  },
}));

const projectRoot = process.cwd();

type CallbackModule = typeof import("@/lib/pi/callbacks");

async function loadCallbacks(): Promise<CallbackModule> {
  return import("@/lib/pi/callbacks");
}

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

function collectSourceFiles(dir: string): string[] {
  const results: string[] = [];
  for (const entry of readdirSync(dir)) {
    if (entry === "node_modules" || entry === ".next") continue;
    const fullPath = join(dir, entry);
    const stats = statSync(fullPath);
    if (stats.isDirectory()) {
      results.push(...collectSourceFiles(fullPath));
    } else if (/\.(ts|tsx|js|jsx)$/.test(entry)) {
      results.push(fullPath);
    }
  }
  return results;
}

describe("Pi client payment callbacks", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.post.mockResolvedValue({ data: { ok: true } });
  });

  it("approves with POST /payments/approve, { paymentId }, and Bearer header", async () => {
    const callbacks = await loadCallbacks();
    const piCallbacks = callbacks.createPiPaymentCallbacks("token-abc");

    const result = piCallbacks.onReadyForServerApproval("pay-1");

    expect(result).toBeInstanceOf(Promise);
    await result;

    expect(mocks.post).toHaveBeenCalledTimes(1);
    expect(mocks.post).toHaveBeenCalledWith(
      "/payments/approve",
      { paymentId: "pay-1" },
      {
        headers: {
          "Content-Type": "application/json",
          "Access-Control-Allow-Origin": "*",
          Authorization: "Bearer token-abc",
        },
      }
    );
  });

  it("completes with Bearer header and awaits /payments/complete before success toast", async () => {
    const callbacks = await loadCallbacks();
    const piCallbacks = callbacks.createPiPaymentCallbacks("token-xyz");
    const pending = deferred<{ data: { ok: boolean } }>();
    mocks.post.mockReturnValueOnce(pending.promise);

    const completion = piCallbacks.onReadyForServerCompletion(
      "pay-2",
      "tx-2"
    ) as unknown as Promise<void>;

    expect(mocks.post).toHaveBeenCalledWith(
      "/payments/complete",
      { paymentId: "pay-2", txid: "tx-2" },
      {
        headers: {
          "Content-Type": "application/json",
          "Access-Control-Allow-Origin": "*",
          Authorization: "Bearer token-xyz",
        },
      }
    );
    expect(mocks.toastSuccess).not.toHaveBeenCalled();

    pending.resolve({ data: { ok: true } });
    await completion;

    expect(mocks.toastSuccess).toHaveBeenCalledTimes(1);
    expect(mocks.toastSuccess).toHaveBeenCalledWith(
      "Payment successfully completed"
    );
  });

  it("toasts an error and never success when /payments/complete rejects", async () => {
    const callbacks = await loadCallbacks();
    const piCallbacks = callbacks.createPiPaymentCallbacks("token-err");
    mocks.post.mockRejectedValueOnce(new Error("complete failed"));

    await expect(
      piCallbacks.onReadyForServerCompletion("pay-3", "tx-3")
    ).resolves.toBeUndefined();

    expect(mocks.toastSuccess).not.toHaveBeenCalled();
    expect(mocks.toastError).toHaveBeenCalledTimes(1);
  });

  it("rethrows /payments/approve rejection, toasts its message, and invokes onApprovalError", async () => {
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    const callbacks = await loadCallbacks();
    const onApprovalError = vi.fn();
    const piCallbacks = callbacks.createPiPaymentCallbacks("token-err", {
      onApprovalError,
    });
    const error = new Error("approve failed");
    mocks.post.mockRejectedValueOnce(error);

    await expect(
      piCallbacks.onReadyForServerApproval("pay-4")
    ).rejects.toThrow("approve failed");

    expect(mocks.toastError).toHaveBeenCalledTimes(1);
    expect(mocks.toastError).toHaveBeenCalledWith("approve failed");
    expect(onApprovalError).toHaveBeenCalledTimes(1);
    expect(onApprovalError).toHaveBeenCalledWith(error);
    expect(errorSpy).toHaveBeenCalledWith("onReadyForServerApproval", error);
    errorSpy.mockRestore();
  });

  it("prefers response.data.error and response.data.message when approval fails", async () => {
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    const callbacks = await loadCallbacks();
    const piCallbacks = callbacks.createPiPaymentCallbacks("token-err");

    const errorResponse = {
      response: {
        data: {
          error:
            "Local bounty end date has already passed. Update the bounty dates before depositing.",
          message: "fallback message",
        },
      },
    };
    mocks.post.mockRejectedValueOnce(errorResponse);

    await expect(
      piCallbacks.onReadyForServerApproval("pay-response-error"),
    ).rejects.toBe(errorResponse);
    expect(mocks.toastError).toHaveBeenLastCalledWith(
      "Local bounty end date has already passed. Update the bounty dates before depositing.",
    );

    const messageResponse = {
      response: {
        data: { message: "Payment already approved on another device" },
      },
    };
    mocks.post.mockRejectedValueOnce(messageResponse);

    await expect(
      piCallbacks.onReadyForServerApproval("pay-response-message"),
    ).rejects.toBe(messageResponse);
    expect(mocks.toastError).toHaveBeenLastCalledWith(
      "Payment already approved on another device",
    );
    errorSpy.mockRestore();
  });

  it("isolates onApprovalError hook errors while still rethrowing the approval error", async () => {
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    const callbacks = await loadCallbacks();
    const onApprovalError = vi.fn(() => {
      throw new Error("UI callback failed");
    });
    const piCallbacks = callbacks.createPiPaymentCallbacks("token-err", {
      onApprovalError,
    });
    const error = {
      response: { data: { error: "Local bounty already has a deposit" } },
    };
    mocks.post.mockRejectedValueOnce(error);

    await expect(
      piCallbacks.onReadyForServerApproval("pay-hook-fail"),
    ).rejects.toBe(error);

    expect(onApprovalError).toHaveBeenCalledWith(error);
    expect(mocks.toastError).toHaveBeenCalledWith(
      "Local bounty already has a deposit",
    );
    expect(errorSpy).toHaveBeenCalledWith(
      "onApprovalError hook failed",
      expect.any(Error),
    );
    errorSpy.mockRestore();
  });

  it("extracts response.data.error and message when completion fails while resolving undefined", async () => {
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    const callbacks = await loadCallbacks();
    const piCallbacks = callbacks.createPiPaymentCallbacks("token-err");

    mocks.post.mockRejectedValueOnce({
      response: { data: { error: "Completion rejected by server" } },
    });
    await expect(
      piCallbacks.onReadyForServerCompletion("pay-c-error", "tx-c-error"),
    ).resolves.toBeUndefined();
    expect(mocks.toastError).toHaveBeenLastCalledWith(
      "Completion rejected by server",
    );

    mocks.post.mockRejectedValueOnce({
      response: { data: { message: "Completion message fallback" } },
    });
    await expect(
      piCallbacks.onReadyForServerCompletion("pay-c-message", "tx-c-message"),
    ).resolves.toBeUndefined();
    expect(mocks.toastError).toHaveBeenLastCalledWith(
      "Completion message fallback",
    );
    expect(mocks.toastSuccess).not.toHaveBeenCalled();
    errorSpy.mockRestore();
  });

  it("falls back to the generic approval message for blank errors", async () => {
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    const callbacks = await loadCallbacks();
    const piCallbacks = callbacks.createPiPaymentCallbacks("token-err");
    mocks.post.mockRejectedValueOnce(new Error("   "));

    await expect(
      piCallbacks.onReadyForServerApproval("pay-blank"),
    ).rejects.toThrow();

    expect(mocks.toastError).toHaveBeenCalledWith("Failed to approve payment");
    errorSpy.mockRestore();
  });

  it("cancels with Bearer header, toasts cancellation, and returns the promise", async () => {
    const callbacks = await loadCallbacks();
    const piCallbacks = callbacks.createPiPaymentCallbacks("token-cancel");

    const result = piCallbacks.onCancel("pay-5");

    expect(result).toBeInstanceOf(Promise);
    await result;

    expect(mocks.post).toHaveBeenCalledWith(
      "/payments/cancel",
      { paymentId: "pay-5" },
      {
        headers: {
          "Content-Type": "application/json",
          "Access-Control-Allow-Origin": "*",
          Authorization: "Bearer token-cancel",
        },
      }
    );
    expect(mocks.toastError).toHaveBeenCalledWith("Payment was cancelled");
  });

  it("posts bearer-free { paymentId } only for incomplete payments", async () => {
    const callbacks = await loadCallbacks();
    const payment: PaymentDTO<PaymentDTOMemo> = {
      identifier: "pay-6",
      user_uid: "uid-1",
      amount: 1,
      memo: "memo",
      metadata: { type: "DONATE", purpose: "p" } as PaymentDTOMemo,
      from_address: "from",
      to_address: "to",
      direction: "user_to_app",
      created_at: "2026-01-01T00:00:00Z",
      network: "Pi Testnet",
      status: {
        developer_approved: false,
        transaction_verified: false,
        developer_completed: false,
        cancelled: false,
        user_cancelled: false,
      },
      transaction: {
        txid: "tx-6",
        verified: true,
        _link: "https://horizon.example/secret",
      },
    };

    await callbacks.onIncompletePaymentFound(payment);

    expect(mocks.post).toHaveBeenCalledTimes(1);
    expect(mocks.post).toHaveBeenCalledWith("/payments/incomplete", {
      paymentId: "pay-6",
    });
    const [, body, config] = mocks.post.mock.calls[0];
    expect(body).not.toHaveProperty("payment");
    expect(body).not.toHaveProperty("transaction");
    expect(JSON.stringify(body)).not.toContain("horizon.example");
    const headers = (config as { headers?: Record<string, string> } | undefined)
      ?.headers;
    expect(headers?.Authorization).toBeUndefined();
  });

  it("logs and resolves when the incomplete-payment recovery POST rejects", async () => {
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    const callbacks = await loadCallbacks();
    const error = new Error("incomplete recovery failed");
    mocks.post.mockRejectedValueOnce(error);
    const payment = {
      identifier: "pay-incomplete-fail",
    } as unknown as PaymentDTO<PaymentDTOMemo>;

    await expect(
      callbacks.onIncompletePaymentFound(payment),
    ).resolves.toBeUndefined();

    expect(mocks.post).toHaveBeenCalledWith("/payments/incomplete", {
      paymentId: "pay-incomplete-fail",
    });
    expect(errorSpy).toHaveBeenCalledWith("onIncompletePaymentFound", error);
    expect(mocks.toastError).toHaveBeenCalledWith(
      "A previous Pi payment needs attention. Reopen MitiMara in Pi Browser to retry.",
    );
    errorSpy.mockRestore();
  });

  it("invokes onCompleted only after /payments/complete succeeds", async () => {
    const callbacks = await loadCallbacks();
    const onCompleted = vi.fn();
    const onCancelled = vi.fn();
    const piCallbacks = callbacks.createPiPaymentCallbacks("token-hooks", {
      onCompleted,
      onCancelled,
    });

    await piCallbacks.onReadyForServerCompletion("pay-ok", "tx-ok");
    expect(onCompleted).toHaveBeenCalledTimes(1);
    expect(onCancelled).not.toHaveBeenCalled();

    mocks.post.mockRejectedValueOnce(new Error("complete failed"));
    await expect(
      piCallbacks.onReadyForServerCompletion("pay-fail", "tx-fail")
    ).resolves.toBeUndefined();
    expect(onCompleted).toHaveBeenCalledTimes(1);
  });

  it("invokes onCancelled when the User cancels a Pi payment", async () => {
    const callbacks = await loadCallbacks();
    const onCompleted = vi.fn();
    const onCancelled = vi.fn();
    const piCallbacks = callbacks.createPiPaymentCallbacks("token-hooks", {
      onCompleted,
      onCancelled,
    });

    const result = piCallbacks.onCancel("pay-cancel-hook");
    await result;

    expect(onCancelled).toHaveBeenCalledTimes(1);
    expect(onCompleted).not.toHaveBeenCalled();
  });

  it("toasts a custom successMessage when provided", async () => {
    const callbacks = await loadCallbacks();
    const piCallbacks = callbacks.createPiPaymentCallbacks("token-custom", {
      successMessage: "Local Bounty deposit confirmed.",
    });

    await piCallbacks.onReadyForServerCompletion("pay-custom", "tx-custom");

    expect(mocks.toastSuccess).toHaveBeenCalledTimes(1);
    expect(mocks.toastSuccess).toHaveBeenCalledWith(
      "Local Bounty deposit confirmed.",
    );
    expect(mocks.toastError).not.toHaveBeenCalled();
  });

  it("isolates onCompleted hook errors so a settled payment is not misreported", async () => {
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    const callbacks = await loadCallbacks();
    const onCompleted = vi.fn(() => {
      throw new Error("UI callback failed");
    });
    const piCallbacks = callbacks.createPiPaymentCallbacks("token-hook", {
      onCompleted,
      successMessage: "Payment confirmed",
    });

    await expect(
      piCallbacks.onReadyForServerCompletion("pay-hook", "tx-hook"),
    ).resolves.toBeUndefined();

    expect(onCompleted).toHaveBeenCalledTimes(1);
    expect(mocks.toastSuccess).toHaveBeenCalledTimes(1);
    expect(mocks.toastSuccess).toHaveBeenCalledWith("Payment confirmed");
    expect(mocks.toastError).not.toHaveBeenCalled();
    expect(errorSpy).toHaveBeenCalledWith(
      "onCompleted hook failed",
      expect.any(Error),
    );
    errorSpy.mockRestore();
  });

  it("isolates onCancelled hook errors while still cancelling the payment", async () => {
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    const callbacks = await loadCallbacks();
    const onCancelled = vi.fn(() => {
      throw new Error("cancel UI callback failed");
    });
    const piCallbacks = callbacks.createPiPaymentCallbacks("token-hook", {
      onCancelled,
    });

    await piCallbacks.onCancel("pay-cancel-hook-error");

    expect(onCancelled).toHaveBeenCalledTimes(1);
    expect(mocks.post).toHaveBeenCalledWith(
      "/payments/cancel",
      { paymentId: "pay-cancel-hook-error" },
      expect.objectContaining({
        headers: expect.objectContaining({
          Authorization: "Bearer token-hook",
        }),
      }),
    );
    expect(mocks.toastError).toHaveBeenCalledWith("Payment was cancelled");
    expect(errorSpy).toHaveBeenCalledWith(
      "onCancelled hook failed",
      expect.any(Error),
    );
    errorSpy.mockRestore();
  });

  it("calls onApprovalStarted and onApproved around successful approval", async () => {
    const callbacks = await loadCallbacks();
    const onApprovalStarted = vi.fn();
    const onApproved = vi.fn();
    const piCallbacks = callbacks.createPiPaymentCallbacks("token-hooks", {
      onApprovalStarted,
      onApproved,
    });

    await piCallbacks.onReadyForServerApproval("pay-approved");

    expect(onApprovalStarted).toHaveBeenCalledWith("pay-approved");
    expect(onApproved).toHaveBeenCalledWith("pay-approved");
    expect(onApprovalStarted.mock.invocationCallOrder[0]).toBeLessThan(
      onApproved.mock.invocationCallOrder[0],
    );
    expect(mocks.toastError).not.toHaveBeenCalled();
  });

  it("calls onCompletionStarted before completion and onCompleted after success", async () => {
    const callbacks = await loadCallbacks();
    const onCompletionStarted = vi.fn();
    const onCompleted = vi.fn();
    const piCallbacks = callbacks.createPiPaymentCallbacks("token-hooks", {
      onCompletionStarted,
      onCompleted,
    });

    await piCallbacks.onReadyForServerCompletion("pay-complete", "tx-complete");

    expect(onCompletionStarted).toHaveBeenCalledWith(
      "pay-complete",
      "tx-complete",
    );
    expect(onCompleted).toHaveBeenCalledTimes(1);
  });

  it("invokes onCompletionError for non-auth completion failures", async () => {
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    const callbacks = await loadCallbacks();
    const onCompletionError = vi.fn();
    const piCallbacks = callbacks.createPiPaymentCallbacks("token-err", {
      onCompletionError,
    });
    const error = {
      response: { data: { error: "Completion rejected" } },
    };
    mocks.post.mockRejectedValueOnce(error);

    await expect(
      piCallbacks.onReadyForServerCompletion("pay-complete-err", "tx-err"),
    ).resolves.toBeUndefined();

    expect(onCompletionError).toHaveBeenCalledWith(error, "Completion rejected");
    expect(mocks.toastError).toHaveBeenCalledWith("Completion rejected");
    errorSpy.mockRestore();
  });

  it("routes approval HTTP 401 to onAuthError with the session-expired toast", async () => {
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    const callbacks = await loadCallbacks();
    const onAuthError = vi.fn();
    const onApprovalError = vi.fn();
    const piCallbacks = callbacks.createPiPaymentCallbacks("token-auth", {
      onAuthError,
      onApprovalError,
    });
    const authError = {
      response: { status: 401, data: { error: "Unauthorized" } },
    };
    mocks.post.mockRejectedValueOnce(authError);

    await expect(
      piCallbacks.onReadyForServerApproval("pay-auth"),
    ).rejects.toBe(authError);

    expect(onAuthError).toHaveBeenCalledWith("approve", authError);
    expect(onApprovalError).toHaveBeenCalledWith(authError);
    expect(mocks.toastError).toHaveBeenCalledTimes(1);
    expect(mocks.toastError).toHaveBeenCalledWith(
      "Your Pi payment session expired. Sign in with Pi again to continue.",
    );
    errorSpy.mockRestore();
  });

  it("routes completion HTTP 401 to onAuthError with the non-double-pay warning", async () => {
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    const callbacks = await loadCallbacks();
    const onAuthError = vi.fn();
    const onCompletionError = vi.fn();
    const onCompleted = vi.fn();
    const piCallbacks = callbacks.createPiPaymentCallbacks("token-auth", {
      onAuthError,
      onCompletionError,
      onCompleted,
    });
    const authError = {
      response: { status: 401, data: { error: "Unauthorized" } },
    };
    mocks.post.mockRejectedValueOnce(authError);

    await expect(
      piCallbacks.onReadyForServerCompletion("pay-finish", "tx-finish"),
    ).resolves.toBeUndefined();

    expect(onAuthError).toHaveBeenCalledWith("complete", authError);
    expect(onCompletionError).not.toHaveBeenCalled();
    expect(onCompleted).not.toHaveBeenCalled();
    expect(mocks.toastSuccess).not.toHaveBeenCalled();
    expect(mocks.toastError).toHaveBeenCalledTimes(1);
    expect(mocks.toastError).toHaveBeenCalledWith(
      "Your payment was submitted, but your session expired before confirmation. Sign in with Pi again to finish — do not pay twice.",
    );
    errorSpy.mockRestore();
  });

  it("swallows cancel request failures without unhandled rejections", async () => {
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    const callbacks = await loadCallbacks();
    const piCallbacks = callbacks.createPiPaymentCallbacks("token-cancel");
    const error = new Error("cancel request failed");
    mocks.post.mockRejectedValueOnce(error);

    await expect(piCallbacks.onCancel("pay-cancel-fail")).resolves.toBeUndefined();

    expect(errorSpy).toHaveBeenCalledWith("onCancel", error);
    expect(mocks.toastError).toHaveBeenCalledWith("Payment was cancelled");
    errorSpy.mockRestore();
  });

  it("formats onError messages and forwards them to the onError hook", async () => {
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    const callbacks = await loadCallbacks();
    const onError = vi.fn();
    const piCallbacks = callbacks.createPiPaymentCallbacks("token-hooks", {
      onError,
    });
    const error = new Error("Wallet rejected the payment");

    piCallbacks.onError(error);

    expect(mocks.toastError).toHaveBeenCalledWith(
      "Wallet rejected the payment",
    );
    expect(onError).toHaveBeenCalledWith(
      error,
      "Wallet rejected the payment",
      undefined,
    );

    const rawError = new TypeError(
      "Cannot read properties of undefined (reading 'createPayment')",
    );
    mocks.toastError.mockClear();
    piCallbacks.onError(rawError);
    expect(mocks.toastError).toHaveBeenCalledWith(
      "Pi Wallet reported an error. Please try again.",
    );
    expect(onError).toHaveBeenLastCalledWith(
      rawError,
      "Pi Wallet reported an error. Please try again.",
      undefined,
    );
    errorSpy.mockRestore();
  });

  it("toasts success when an incomplete payment is found already completed", async () => {
    const callbacks = await loadCallbacks();
    mocks.post.mockResolvedValueOnce({ data: { outcome: "completed" } });
    const payment = {
      identifier: "pay-completed-incomplete",
    } as unknown as PaymentDTO<PaymentDTOMemo>;

    await callbacks.onIncompletePaymentFound(payment);

    expect(mocks.post).toHaveBeenCalledWith("/payments/incomplete", {
      paymentId: "pay-completed-incomplete",
    });
    expect(mocks.toastSuccess).toHaveBeenCalledWith(
      "Your previous Pi payment was completed.",
    );
  });

  it("has zero remaining legacy singleton callback references under app, components, hooks, and lib", () => {
    const token = ["piPayment", "Callbacks"].join("");
    const roots = ["app", "components", "hooks", "lib"];
    const offenders: string[] = [];

    for (const root of roots) {
      for (const file of collectSourceFiles(join(projectRoot, root))) {
        if (readFileSync(file, "utf8").includes(token)) {
          offenders.push(file.replace(projectRoot, ""));
        }
      }
    }

    expect(offenders).toEqual([]);
  });
});
