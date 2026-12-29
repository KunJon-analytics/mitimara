export type PaymentFlowState =
  | { phase: "idle" }
  | { phase: "reauthenticating"; message: string }
  | { phase: "starting"; message: string }
  | { phase: "approving"; message: string }
  | { phase: "completing"; message: string }
  | { phase: "succeeded"; message: string }
  | { phase: "restored"; message: string }
  | { phase: "cancelled"; message: string }
  | { phase: "needs_reauth"; message: string; duringCompletion?: boolean }
  | { phase: "no_pi_sdk"; message: string }
  | { phase: "error"; message: string };

type ErrorRecord = {
  message?: unknown;
  status?: unknown;
  response?: {
    status?: unknown;
    data?: {
      error?: unknown;
      message?: unknown;
    };
  };
};

function asErrorRecord(error: unknown): ErrorRecord | null {
  if (typeof error === "object" && error !== null) {
    return error as ErrorRecord;
  }
  return null;
}

function collectErrorMessages(error: unknown): string[] {
  const messages: string[] = [];
  const record = asErrorRecord(error);

  if (record?.response?.data?.error !== undefined) {
    if (typeof record.response.data.error === "string") {
      messages.push(record.response.data.error);
    }
  }
  if (record?.response?.data?.message !== undefined) {
    if (typeof record.response.data.message === "string") {
      messages.push(record.response.data.message);
    }
  }
  if (record?.message !== undefined && typeof record.message === "string") {
    messages.push(record.message);
  }
  if (typeof error === "string") {
    messages.push(error);
  }

  return messages.filter((message) => message.trim().length > 0);
}

export function isPiPaymentsScopeError(error: unknown): boolean {
  const messages = collectErrorMessages(error);
  return messages.some(
    (message) =>
      message.includes('Cannot create a payment without "payments" scope') ||
      /payments["']?\s+scope/i.test(message) ||
      /must\s+authenticate|not\s+authenticated/i.test(message),
  );
}

export function isHttpUnauthorizedError(error: unknown): boolean {
  const record = asErrorRecord(error);
  return record?.response?.status === 401 || record?.status === 401;
}

export function isUserCancelledPiError(error: unknown): boolean {
  const messages = collectErrorMessages(error);
  return messages.some((message) =>
    /cancel(led|ed)?\s+by\s+user|user\s+cancel/i.test(message),
  );
}

function looksLikeRawJsTypeError(message: string): boolean {
  return (
    /cannot read propert(y|ies) of (undefined|null)/i.test(message) ||
    /window\.pi is undefined/i.test(message) ||
    /pi\.createpayment is not a function/i.test(message)
  );
}

export function formatPiSdkErrorMessage(
  error: unknown,
  fallback: string,
): string {
  const messages = collectErrorMessages(error);
  for (const message of messages) {
    const trimmed = message.trim();
    if (trimmed.length > 0 && !looksLikeRawJsTypeError(trimmed)) {
      return trimmed;
    }
  }
  return fallback;
}

export function classifyPaymentStartError(error: unknown): {
  kind: "no_pi_sdk" | "needs_reauth" | "cancelled" | "error";
  message: string;
} {
  if (isPiPaymentsScopeError(error)) {
    return {
      kind: "needs_reauth",
      message:
        "Your Pi payment session expired. Sign in with Pi again to continue without losing your details.",
    };
  }

  if (
    typeof error === "object" &&
    error instanceof Error &&
    (/pi\.createpayment is not a function|window\.pi|cannot read propert(y|ies) of (undefined|null)/i.test(
      error.message,
    ))
  ) {
    return {
      kind: "no_pi_sdk",
      message:
        "Pi Wallet isn't connected in this view yet. Retry connection or reload MitiMara inside Pi Browser.",
    };
  }

  if (isUserCancelledPiError(error)) {
    return {
      kind: "cancelled",
      message: "Payment was cancelled.",
    };
  }

  return {
    kind: "error",
    message: formatPiSdkErrorMessage(
      error,
      "Unable to start the Pi Payment. Try again from Pi Browser.",
    ),
  };
}
