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
  await axiosClient.post("/payments/incomplete", {
    paymentId: payment.identifier,
  });
};

export type PiPaymentCallbackHooks = Readonly<{
  onCompleted?: () => void;
  onCancelled?: () => void;
  successMessage?: string;
}>;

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
        error instanceof Error ? error.message : "Failed to approve payment"
      );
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
        error instanceof Error ? error.message : "Failed to complete payment"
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
