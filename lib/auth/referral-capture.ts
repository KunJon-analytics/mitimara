export const REFERRAL_CODE_MAX_LENGTH = 64;

export function normalizeReferralCode(
  raw: string | null | undefined,
): string | undefined {
  if (typeof raw !== "string") return undefined;
  const trimmed = raw.trim();
  if (!trimmed) return undefined;
  return trimmed.slice(0, REFERRAL_CODE_MAX_LENGTH);
}

export function resolveReferralToPersist(input: {
  isLoggedIn: boolean;
  rawUrlReferral: string | null | undefined;
}): string | undefined {
  if (input.isLoggedIn) return undefined;
  return normalizeReferralCode(input.rawUrlReferral);
}

export function resolveEffectiveReferral(input: {
  explicitReferral?: string | null;
  urlReferral?: string | null;
  storedReferral?: string | null;
}): string | undefined {
  return (
    normalizeReferralCode(input.explicitReferral) ??
    normalizeReferralCode(input.urlReferral) ??
    normalizeReferralCode(input.storedReferral)
  );
}
