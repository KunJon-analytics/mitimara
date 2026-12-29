import { toast } from "sonner";

import {
  OnIncompletePaymentFound,
  PaymentDTO,
  PaymentDTOMemo,
  PiCallbacks,
} from "@/types/pi";
import axiosClient, { axiosConfig } from "../axios-client";

export const onIncompletePaymentFound: OnIncompletePaymentFound = async (
  payment
) => {
  try {
    await axiosClient.post("/payments/incomplete", {
      paymentId: payment.identifier,
    });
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
}>;

type CallbackErrorResponse = {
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
  const data = (error as CallbackErrorResponse | null | undefined)?.response
    ?.data;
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

export function createPiPaymentCallbacks(
  accessToken: string,
  hooks?: PiPaymentCallbackHooks
): PiCallbacks<PaymentDTOMemo> {
  const authConfig = {
    headers: {
      ...axiosConfig.headers,
      Authorization: `Bearer ${accessToken}`,
    },
  };

  const onReadyForServerApproval = async (paymentId: string) => {
    try {
      await axiosClient.post(
        "/payments/approve",
        { paymentId },
        authConfig
      );
    } catch (error) {
      console.error("onReadyForServerApproval", error);
      toast.error(
        extractCallbackErrorMessage(error, "Failed to approve payment")
      );
      try {
        hooks?.onApprovalError?.(error);
      } catch (hookError) {
        console.error("onApprovalError hook failed", hookError);
      }
      throw error;
    }
  };

  const onReadyForServerCompletion = async (
    paymentId: string,
    txid: string
  ) => {
    try {
      await axiosClient.post(
        "/payments/complete",
        { paymentId, txid },
        authConfig
      );
      toast.success(hooks?.successMessage ?? "Payment successfully completed");
      try {
        hooks?.onCompleted?.();
      } catch (hookError) {
        console.error("onCompleted hook failed", hookError);
      }
    } catch (error) {
      console.error("onReadyForServerCompletion", error);
      toast.error(
        extractCallbackErrorMessage(error, "Failed to complete payment")
      );
    }
  };

  const onCancel = (paymentId: string) => {
    try {
      hooks?.onCancelled?.();
    } catch (hookError) {
      console.error("onCancelled hook failed", hookError);
    }
    toast.error("Payment was cancelled");
    return axiosClient.post("/payments/cancel", { paymentId }, authConfig);
  };

  const onError = (error: Error, payment?: PaymentDTO<PaymentDTOMemo>) => {
    console.error("onError", error);
    toast.error(error.message);
    if (payment) {
      console.log(payment);
      // handle the error accordingly send notification to admin
    }
  };

  return {
    onCancel,
    onError,
    onReadyForServerApproval,
    onReadyForServerCompletion,
  };
}
