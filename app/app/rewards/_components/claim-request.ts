export class ClaimRequestError extends Error {
  readonly status: number;

  constructor(message: string, status: number) {
    super(message);
    this.name = "ClaimRequestError";
    this.status = status;
  }
}

export async function postClaimRequest(
  url: string,
  accessToken: string,
): Promise<Record<string, unknown>> {
  const response = await fetch(url, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${accessToken}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({}),
    cache: "no-store",
  });

  let payload: unknown = null;
  try {
    payload = await response.json();
  } catch {
    payload = null;
  }

  const record =
    typeof payload === "object" && payload !== null
      ? (payload as Record<string, unknown>)
      : null;

  if (!response.ok || !record || record.success !== true) {
    const message =
      record && typeof record.error === "string" && record.error.length > 0
        ? record.error
        : "Unable to claim this reward.";
    throw new ClaimRequestError(message, response.status);
  }

  return record;
}
