"use client";

import { useCallback, useRef, useState } from "react";
import { toast } from "sonner";

import useCurrentSession from "@/components/providers/session-provider";
import { postJson } from "@/lib/http/post-json";
import { createPiPaymentCallbacks } from "@/lib/pi/callbacks";
import {
  classifyPaymentStartError,
  formatPiSdkErrorMessage,
  type PaymentFlowState,
} from "@/lib/pi/payment-client";
import { ensurePiSdkReady, retryLoadPiSdk } from "@/lib/pi/sdk-store";
import type { PaymentDTO, PaymentDTOMemo } from "@/types/pi";

export type StartPaymentCallbacks = {
  successMessage?: string;
  onCompleted?: () => void;
  onCancelled?: () => void;
  onApprovalError?: (error: unknown) => void;
  onCompletionError?: (error: unknown, message: string) => void;
  onError?: (
    error: Error,
    message: string,
    payment?: PaymentDTO<PaymentDTOMemo>,
  ) => void;
  onSessionRestored?: () => void;
};

type PaymentData = {
  amount: number;
  memo: string;
  metadata: PaymentDTOMemo;
};

type PaymentAttempt = {
  buildPayment: (sessionId: string) => PaymentData;
  callbacks?: StartPaymentCallbacks;
};

type AuthOverride = {
  accessToken: string;
  sessionId: string;
};

export function usePiPayment(options?: {
  onAccountChanged?: () => void;
}) {
  const {
    session,
    isPiBrowser,
    accessToken,
    hasNativePaymentsAuth,
    invalidateNativePaymentsAuth,
    reauthenticateForPayments,
  } = useCurrentSession();
  const onAccountChanged = options?.onAccountChanged;

  const [flowState, setFlowState] = useState<PaymentFlowState>({
    phase: "idle",
  });
  const [isRetryingSdk, setIsRetryingSdk] = useState(false);
  const busyRef = useRef(false);
  const callbackSettledRef = useRef(false);
  const attemptIdRef = useRef(0);
  const lastAttemptRef = useRef<PaymentAttempt | null>(null);
  const lastPaymentIdRef = useRef<string | null>(null);

  const isBusy =
    flowState.phase === "reauthenticating" ||
    flowState.phase === "starting" ||
    flowState.phase === "approving" ||
    flowState.phase === "completing";
  const isSettling =
    flowState.phase === "approving" || flowState.phase === "completing";

  const performPayment = useCallback(
    async (
      buildPayment: (sessionId: string) => PaymentData,
      callbacks: StartPaymentCallbacks | undefined,
      attemptId: number,
      overrideAuth?: AuthOverride,
    ) => {
      const isCurrentAttempt = () => attemptId === attemptIdRef.current;
      const setCurrentFlowState = (state: PaymentFlowState) => {
        if (isCurrentAttempt()) {
          setFlowState(state);
        }
      };

      try {
        if (!isPiBrowser) {
          toast.info(
            "Open MitiMara in Pi Browser to complete Pi Payments.",
          );
          return;
        }

        const sandbox = process.env.NODE_ENV !== "production";
        const sdkReady = await ensurePiSdkReady({ sandbox });
        if (!isCurrentAttempt()) {
          return;
        }
        if (
          !sdkReady ||
          typeof window === "undefined" ||
          typeof window.Pi?.createPayment !== "function"
        ) {
          setCurrentFlowState({
            phase: "no_pi_sdk",
            message:
              "Pi Wallet isn't connected in this view yet. Retry connection or reload MitiMara inside Pi Browser.",
          });
          return;
        }

        let activeToken = overrideAuth?.accessToken ?? accessToken;
        let activeSessionId = overrideAuth?.sessionId ?? session.id;

        if (!overrideAuth && (!activeToken || !hasNativePaymentsAuth)) {
          setCurrentFlowState({
            phase: "reauthenticating",
            message: "Connecting your Pi Wallet session...",
          });
          const auth = await reauthenticateForPayments();
          if (!isCurrentAttempt()) {
            return;
          }
          if (!auth.ok) {
            if (auth.reason === "no_pi_sdk") {
              setCurrentFlowState({
                phase: "no_pi_sdk",
                message: auth.message,
              });
            } else if (auth.reason === "cancelled") {
              setCurrentFlowState({
                phase: "needs_reauth",
                message:
                  "Sign-in was cancelled. Sign in with Pi when you are ready to continue.",
              });
            } else {
              setCurrentFlowState({
                phase: "needs_reauth",
                message: auth.message,
              });
              toast.error(auth.message);
            }
            return;
          }
          if (auth.accountChanged) {
            setCurrentFlowState({
              phase: "error",
              message: `Signed in as @${auth.session.username}. Review the details and confirm again to continue.`,
            });
            onAccountChanged?.();
            toast.info(
              `Signed in as @${auth.session.username}. Review and confirm again.`,
            );
            return;
          }
          activeToken = auth.accessToken;
          activeSessionId = auth.session.id;
        }

        if (!activeToken) {
          setCurrentFlowState({
            phase: "needs_reauth",
            message:
              "Your Pi payment session expired. Sign in with Pi again to continue without losing your details.",
          });
          return;
        }

        const paymentData = buildPayment(activeSessionId);
        setCurrentFlowState({
          phase: "starting",
          message: "Opening Pi Wallet...",
        });

        await window.Pi.createPayment(
          paymentData,
          createPiPaymentCallbacks(activeToken, {
            successMessage: callbacks?.successMessage,
            onApprovalStarted: (paymentId) => {
              lastPaymentIdRef.current = paymentId;
              setCurrentFlowState({
                phase: "approving",
                message: "Approving payment with MitiMara...",
              });
            },
            onApproved: () => {
              setCurrentFlowState({
                phase: "approving",
                message: "Waiting for Pi Wallet confirmation...",
              });
            },
            onCompletionStarted: () => {
              setCurrentFlowState({
                phase: "completing",
                message: "Confirming transaction on Pi Network...",
              });
            },
            onCompleted: () => {
              if (isCurrentAttempt()) {
                lastPaymentIdRef.current = null;
                callbackSettledRef.current = true;
                setFlowState({
                  phase: "succeeded",
                  message:
                    callbacks?.successMessage ??
                    "Payment successfully completed",
                });
              }
              callbacks?.onCompleted?.();
            },
            onCancelled: () => {
              if (isCurrentAttempt()) {
                lastPaymentIdRef.current = null;
                callbackSettledRef.current = true;
                setFlowState({
                  phase: "cancelled",
                  message: "Payment was cancelled. You were not charged.",
                });
              }
              callbacks?.onCancelled?.();
            },
            onAuthError: (stage) => {
              invalidateNativePaymentsAuth();
              if (isCurrentAttempt()) {
                callbackSettledRef.current = true;
                setFlowState({
                  phase: "needs_reauth",
                  duringCompletion: stage === "complete",
                  message:
                    stage === "complete"
                      ? "Your payment was submitted, but your session expired before confirmation. Sign in with Pi again to finish — do not pay twice."
                      : "Your Pi payment session expired. Sign in with Pi again to continue without losing your details.",
                });
              }
            },
            onApprovalError: (error) => {
              if (isCurrentAttempt() && !callbackSettledRef.current) {
                callbackSettledRef.current = true;
                setFlowState({
                  phase: "error",
                  message: formatPiSdkErrorMessage(
                    error,
                    "Failed to approve payment.",
                  ),
                });
              }
              callbacks?.onApprovalError?.(error);
            },
            onCompletionError: (error, message) => {
              if (isCurrentAttempt() && !callbackSettledRef.current) {
                callbackSettledRef.current = true;
                setFlowState({ phase: "error", message });
              }
              callbacks?.onCompletionError?.(error, message);
            },
            onError: (error, message, payment) => {
              if (isCurrentAttempt() && !callbackSettledRef.current) {
                callbackSettledRef.current = true;
                setFlowState({ phase: "error", message });
              }
              callbacks?.onError?.(error, message, payment);
            },
          }),
        );
      } catch (error) {
        if (!isCurrentAttempt() || callbackSettledRef.current) {
          return;
        }
        const classified = classifyPaymentStartError(error);
        if (classified.kind === "needs_reauth") {
          invalidateNativePaymentsAuth();
          setFlowState({
            phase: "needs_reauth",
            message: classified.message,
          });
        } else if (classified.kind === "no_pi_sdk") {
          setFlowState({ phase: "no_pi_sdk", message: classified.message });
        } else if (classified.kind === "cancelled") {
          setFlowState({ phase: "cancelled", message: classified.message });
        } else {
          toast.error(classified.message);
          setFlowState({ phase: "error", message: classified.message });
        }
      }
    },
    [
      accessToken,
      hasNativePaymentsAuth,
      invalidateNativePaymentsAuth,
      isPiBrowser,
      onAccountChanged,
      reauthenticateForPayments,
      session.id,
    ],
  );

  const startPayment = useCallback(
    async (
      buildPayment: (sessionId: string) => PaymentData,
      callbacks?: StartPaymentCallbacks,
    ) => {
      if (busyRef.current || isBusy) {
        return;
      }
      busyRef.current = true;
      attemptIdRef.current += 1;
      const attemptId = attemptIdRef.current;
      lastAttemptRef.current = { buildPayment, callbacks };
      lastPaymentIdRef.current = null;
      callbackSettledRef.current = false;
      try {
        await performPayment(buildPayment, callbacks, attemptId);
      } finally {
        busyRef.current = false;
      }
    },
    [isBusy, performPayment],
  );

  const reauthenticateAndRetry = useCallback(async () => {
    if (busyRef.current) {
      return;
    }
    busyRef.current = true;
    try {
      if (flowState.phase === "needs_reauth" && flowState.duringCompletion) {
        setFlowState({
          phase: "reauthenticating",
          message: "Restoring your Pi session to check your payment...",
        });
        const auth = await reauthenticateForPayments();
        if (!auth.ok) {
          if (auth.reason === "no_pi_sdk") {
            setFlowState({ phase: "no_pi_sdk", message: auth.message });
          } else {
            setFlowState({
              phase: "needs_reauth",
              duringCompletion: true,
              message:
                auth.reason === "cancelled"
                  ? "Sign-in was cancelled. Sign in with Pi when you are ready to continue."
                  : auth.message,
            });
          }
          return;
        }
        if (auth.accountChanged) {
          setFlowState({
            phase: "error",
            message: `Signed in as @${auth.session.username}. Review the details and confirm again to continue.`,
          });
          onAccountChanged?.();
          toast.info(
            `Signed in as @${auth.session.username}. Review and confirm again.`,
          );
          return;
        }
        setFlowState({
          phase: "restored",
          message:
            "Session restored. If your previous payment was submitted, MitiMara is checking and completing it automatically — do not pay again.",
        });
        lastAttemptRef.current?.callbacks?.onSessionRestored?.();
        return;
      }

      const attempt = lastAttemptRef.current;
      attemptIdRef.current += 1;
      const attemptId = attemptIdRef.current;
      setFlowState({
        phase: "reauthenticating",
        message: "Restoring your Pi session...",
      });
      const auth = await reauthenticateForPayments();
      if (attemptId !== attemptIdRef.current) {
        return;
      }
      if (!auth.ok) {
        if (auth.reason === "no_pi_sdk") {
          setFlowState({ phase: "no_pi_sdk", message: auth.message });
        } else if (auth.reason === "cancelled") {
          setFlowState({
            phase: "needs_reauth",
            message:
              "Sign-in was cancelled. Sign in with Pi when you are ready to continue.",
          });
        } else {
          setFlowState({ phase: "needs_reauth", message: auth.message });
          toast.error(auth.message);
        }
        return;
      }
      if (auth.accountChanged) {
        setFlowState({
          phase: "error",
          message: `Signed in as @${auth.session.username}. Review the details and confirm again to continue.`,
        });
        onAccountChanged?.();
        toast.info(
          `Signed in as @${auth.session.username}. Review and confirm again.`,
        );
        return;
      }
      if (lastPaymentIdRef.current) {
        const priorPaymentId = lastPaymentIdRef.current;
        lastPaymentIdRef.current = null;
        let res: { data?: unknown } | undefined;
        try {
          res = await postJson(
            "/api/payments/incomplete",
            {
              paymentId: priorPaymentId,
            },
            { timeout: 10000, credentials: "include" }
          );
        } catch (error) {
          console.error("Failed to reconcile incomplete payment", error);
        }
        if (attemptId !== attemptIdRef.current) {
          return;
        }
        const outcome = (res?.data as { outcome?: string } | undefined)
          ?.outcome;
        if (outcome === "completed" || outcome === "already_completed") {
          const message =
            "Your previous payment was already completed — no second payment was started.";
          setFlowState({ phase: "restored", message });
          toast.success(message);
          attempt?.callbacks?.onSessionRestored?.();
          return;
        }
      }
      if (attemptId !== attemptIdRef.current) {
        return;
      }
      if (!attempt) {
        setFlowState({ phase: "idle" });
        return;
      }
      callbackSettledRef.current = false;
      await performPayment(attempt.buildPayment, attempt.callbacks, attemptId, {
        accessToken: auth.accessToken,
        sessionId: auth.session.id,
      });
    } finally {
      busyRef.current = false;
    }
  }, [
    flowState,
    onAccountChanged,
    performPayment,
    reauthenticateForPayments,
  ]);

  const retryPiSdk = useCallback(async () => {
    if (busyRef.current) {
      return;
    }
    busyRef.current = true;
    setIsRetryingSdk(true);
    try {
      const ok = await retryLoadPiSdk(process.env.NODE_ENV !== "production");
      if (ok) {
        setFlowState({ phase: "idle" });
        toast.success("Pi Wallet connected");
      } else {
        setFlowState({
          phase: "no_pi_sdk",
          message:
            "Pi Wallet still isn't available here. Reload this page inside Pi Browser and try again.",
        });
      }
    } finally {
      setIsRetryingSdk(false);
      busyRef.current = false;
    }
  }, []);

  const reset = useCallback(() => {
    attemptIdRef.current += 1;
    lastPaymentIdRef.current = null;
    callbackSettledRef.current = false;
    setFlowState({ phase: "idle" });
  }, []);

  return {
    flowState,
    isBusy,
    isSettling,
    isRetryingSdk,
    startPayment,
    reauthenticateAndRetry,
    retryPiSdk,
    reset,
  };
}
