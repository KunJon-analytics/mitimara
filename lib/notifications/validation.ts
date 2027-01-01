export const PI_NOTIFICATION_MAX_BATCH = 256;
export const PI_NOTIFICATION_MAX_PER_USER_24H = 48;
export const PI_NOTIFICATION_SUBROUTE_MAX_LENGTH = 255;

export class NotificationValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "NotificationValidationError";
  }
}

export type NotificationSubrouteValidationResult =
  | { readonly ok: true; readonly value: string }
  | { readonly ok: false; readonly error: string };

export function validateNotificationSubrouteResult(
  subroute: string,
): NotificationSubrouteValidationResult {
  if (typeof subroute !== "string") {
    return { ok: false, error: "Notification subroute must be a string" };
  }
  if (subroute.length === 0) {
    return { ok: false, error: "Notification subroute is required" };
  }
  if (subroute.length > PI_NOTIFICATION_SUBROUTE_MAX_LENGTH) {
    return {
      ok: false,
      error: `Notification subroute must be at most ${PI_NOTIFICATION_SUBROUTE_MAX_LENGTH} characters`,
    };
  }
  if (/[\r\n]/.test(subroute)) {
    return {
      ok: false,
      error: "Notification subroute must not contain line breaks",
    };
  }
  if (/[\u0000-\u001F\u007F]/.test(subroute)) {
    return {
      ok: false,
      error: "Notification subroute must not contain control characters",
    };
  }
  if (/\s/.test(subroute)) {
    return {
      ok: false,
      error: "Notification subroute must not contain whitespace",
    };
  }
  if (subroute.includes("\\")) {
    return {
      ok: false,
      error: "Notification subroute must not contain backslashes",
    };
  }
  if (!subroute.startsWith("/")) {
    return {
      ok: false,
      error: "Notification subroute must start with a single leading slash",
    };
  }
  if (subroute.startsWith("//")) {
    return {
      ok: false,
      error: "Notification subroute must not start with a protocol-relative //",
    };
  }
  return { ok: true, value: subroute };
}

export function validateNotificationSubroute(subroute: string): string {
  const result = validateNotificationSubrouteResult(subroute);
  if (!result.ok) {
    throw new NotificationValidationError(result.error);
  }
  return result.value;
}

export function isValidNotificationSubroute(subroute: string): boolean {
  return validateNotificationSubrouteResult(subroute).ok;
}

export function chunkPiNotifications<T>(
  items: readonly T[],
  size: number = PI_NOTIFICATION_MAX_BATCH,
): T[][] {
  if (!Number.isInteger(size) || size <= 0) {
    throw new RangeError("Chunk size must be a positive integer");
  }
  if (items.length === 0) {
    return [];
  }
  const chunks: T[][] = [];
  for (let index = 0; index < items.length; index += size) {
    chunks.push(items.slice(index, index + size));
  }
  return chunks;
}
