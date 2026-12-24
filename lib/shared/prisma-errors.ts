export const MAX_SERIALIZABLE_RETRIES = 3;

export function isPrismaErrorCode(error: unknown, code: string): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    (error as { readonly code?: unknown }).code === code
  );
}

export function isP2034Error(error: unknown): boolean {
  return isPrismaErrorCode(error, "P2034");
}

export function isP2002Error(error: unknown): boolean {
  return isPrismaErrorCode(error, "P2002");
}

export function isP2025Error(error: unknown): boolean {
  return isPrismaErrorCode(error, "P2025");
}

export async function withSerializableRetry<T>(
  fn: () => Promise<T>,
  maxRetries = MAX_SERIALIZABLE_RETRIES,
): Promise<T> {
  const retries =
    Number.isFinite(maxRetries) && maxRetries > 0
      ? Math.floor(maxRetries)
      : 0;
  let attempt = 0;

  for (;;) {
    try {
      return await fn();
    } catch (error) {
      if (isP2034Error(error) && attempt < retries) {
        attempt += 1;
        continue;
      }
      throw error;
    }
  }
}

export function createPrismaCodeError<Code extends string>(
  code: Code,
  message = "Transaction failed due to a write conflict or a deadlock",
): Error & { code: Code } {
  const error = new Error(message) as Error & { code: Code };
  error.code = code;
  return error;
}
