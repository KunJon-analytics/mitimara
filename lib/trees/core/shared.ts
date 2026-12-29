import type { TreeDeps, TreeEvent, TreeFailure } from "../types";

export function storeUnavailable(error: unknown): TreeFailure {
  const message =
    error instanceof Error && error.message.length > 0
      ? error.message
      : "Tree store unavailable";
  return {
    ok: false,
    failure: "provider_unavailable",
    status: 503,
    message,
    retryable: true,
  };
}

export function reportError(
  deps: TreeDeps,
  error: unknown,
  eventName: TreeEvent["name"],
): void {
  try {
    deps.onEventError?.(error, eventName);
  } catch {
    // Error reporting is best-effort.
  }
}

export async function emitSafely(
  deps: TreeDeps,
  event: TreeEvent,
): Promise<void> {
  try {
    await deps.events.send(event);
  } catch (error) {
    reportError(deps, error, event.name);
  }
}

export async function revalidateSafely(
  deps: TreeDeps,
  eventName: TreeEvent["name"],
): Promise<void> {
  try {
    await deps.revalidateApp?.();
  } catch (error) {
    // Revalidation is best-effort after a committed tree transition.
    reportError(deps, error, eventName);
  }
}
