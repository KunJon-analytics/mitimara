import { toast } from "sonner";

import { postJson } from "@/lib/http/post-json";
import {
  OnIncompletePaymentFound,
  PaymentDTO,
  PaymentDTOMemo,
  PiCallbacks,
} from "@/types/pi";
import {
  formatPiSdkErrorMessage,
  isHttpUnauthorizedError,
} from "./payment-client";

export const onIncompletePaymentFound: OnIncompletePaymentFound = async (
  payment
) => {
  try {
    const res = await postJson<{ outcome?: string }>(
      "/api/payments/incomplete",
      {
        paymentId: payment.identifier,
      },
      { timeout: 10000, credentials: "include" }
    );
    if (res.data?.outcome === "completed") {
      toast.success("Your previous Pi payment was completed.");
    }
  } catch (error) {
    console.error("onIncompletePaymentFound", error);
    toast.error(
      "A previous Pi payment needs attention. Reopen MitiMara in Pi Browser to retry.",
    );
  }
};

export type PiPaymentCallbackHooks = Readonly<{
  onCompleted?: () => void;
  onCancelled?: () => void;
  onApprovalError?: (error: unknown) => void;
  successMessage?: string;
  onApprovalStarted?: (paymentId: string) => void;
  onApproved?: (paymentId: string) => void;
  onCompletionStarted?: (paymentId: string, txid: string) => void;
  onCompletionError?: (error: unknown, message: string) => void;
  onError?: (
    error: Error,
    message: string,
    payment?: PaymentDTO<PaymentDTOMemo>,
  ) => void;
  onAuthError?: (stage: "approve" | "complete", error: unknown) => void;
}>;

type CallbackErrorResponse = {
  data?: {
    error?: unknown;
    message?: unknown;
  };
  response?: {
    data?: {
      error?: unknown;
      message?: unknown;
    };
  };
};

export function extractCallbackErrorMessage(
  error: unknown,
  fallback: string
): string {
  const record = error as CallbackErrorResponse | null | undefined;
  const data = record?.data ?? record?.response?.data;
  if (typeof data?.error === "string" && data.error.trim().length > 0) {
    return data.error.trim();
  }
  if (typeof data?.message === "string" && data.message.trim().length > 0) {
    return data.message.trim();
  }
  if (error instanceof Error && error.message.trim().length > 0) {
    return error.message.trim();
  }
  return fallback;
}

function invokeHookSafely(label: string, fn?: () => void): void {
  if (!fn) {
    return;
  }
  try {
    fn();
  } catch (hookError) {
    console.error(`${label} hook failed`, hookError);
  }
}

export function createPiPaymentCallbacks(
  accessToken: string,
  hooks?: PiPaymentCallbackHooks
): PiCallbacks<PaymentDTOMemo> {
  const authConfig = {
    headers: {
      Authorization: `Bearer ${accessToken}`,
    },
    timeout: 10000,
    credentials: "include" as const,
  };

  const onReadyForServerApproval = async (paymentId: string) => {
    invokeHookSafely("onApprovalStarted", () =>
      hooks?.onApprovalStarted?.(paymentId),
    );
    try {
      await postJson(
        "/api/payments/approve",
        { paymentId },
        authConfig
      );
      invokeHookSafely("onApproved", () => hooks?.onApproved?.(paymentId));
    } catch (error) {
      console.error("onReadyForServerApproval", error);
      if (isHttpUnauthorizedError(error)) {
        toast.error(
          "Your Pi payment session expired. Sign in with Pi again to continue.",
        );
        invokeHookSafely("onAuthError", () =>
          hooks?.onAuthError?.("approve", error),
        );
      } else {
        toast.error(
          extractCallbackErrorMessage(error, "Failed to approve payment")
        );
      }
      invokeHookSafely("onApprovalError", () =>
        hooks?.onApprovalError?.(error),
      );
      throw error;
    }
  };

  const onReadyForServerCompletion = async (
    paymentId: string,
    txid: string
  ) => {
    invokeHookSafely("onCompletionStarted", () =>
      hooks?.onCompletionStarted?.(paymentId, txid),
    );
    try {
      await postJson(
        "/api/payments/complete",
        { paymentId, txid },
        authConfig
      );
      toast.success(hooks?.successMessage ?? "Payment successfully completed");
      invokeHookSafely("onCompleted", () => hooks?.onCompleted?.());
    } catch (error) {
      console.error("onReadyForServerCompletion", error);
      if (isHttpUnauthorizedError(error)) {
        toast.error(
          "Your payment was submitted, but your session expired before confirmation. Sign in with Pi again to finish — do not pay twice.",
        );
        invokeHookSafely("onAuthError", () =>
          hooks?.onAuthError?.("complete", error),
        );
      } else {
        const message = extractCallbackErrorMessage(
          error,
          "Failed to complete payment",
        );
        toast.error(message);
        invokeHookSafely("onCompletionError", () =>
          hooks?.onCompletionError?.(error, message),
        );
      }
    }
  };

  const onCancel = (paymentId: string) => {
    invokeHookSafely("onCancelled", () => hooks?.onCancelled?.());
    toast.error("Payment was cancelled");
    return (async () => {
      try {
        await postJson("/api/payments/cancel", { paymentId }, authConfig);
      } catch (error) {
        console.error("onCancel", error);
      }
    })();
  };

  const onError = (error: Error, payment?: PaymentDTO<PaymentDTOMemo>) => {
    console.error("onError", error);
    const message = formatPiSdkErrorMessage(
      error,
      "Pi Wallet reported an error. Please try again.",
    );
    toast.error(message);
    invokeHookSafely("onError", () => hooks?.onError?.(error, message, payment));
  };

  return {
    onCancel,
    onError,
    onReadyForServerApproval,
    onReadyForServerCompletion,
  };
}
