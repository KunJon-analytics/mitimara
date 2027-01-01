import { isPiBrowserEnvironment } from "@/lib/auth/pi-sign-in";
import { formatH3ZoneCode } from "@/lib/geo/h3";

export const MILESTONE_STAGE_LABELS = {
  PLANTING: "Day-0 Planting Verified",
  SURVIVAL_90D: "90-Day Survival Verified",
  SURVIVAL_365D: "1-Year Survival Verified",
} as const;

export type ProofMilestoneStage = keyof typeof MILESTONE_STAGE_LABELS;

export type ProofPayoutKind = "epoch" | "bounty";

export type BuildMilestoneProofCardInput = {
  origin: string;
  treeId: string;
  shortId?: string;
  speciesName?: string | null;
  stage: ProofMilestoneStage;
  verifiedAt?: Date | string | null;
  isPublicExactPin: boolean;
  latitude?: number | null;
  longitude?: number | null;
  h3Res9?: string | null;
  countryCode?: string | null;
  imageUrl?: string | null;
  referrerUsername?: string | null;
};

export type MilestoneProofCard = {
  title: string;
  text: string;
  shareUrl: string;
  ogImageUrl: string;
  locationLabel: string;
};

export type BuildPayoutProofCardInput = {
  origin: string;
  kind: ProofPayoutKind;
  label: string;
  amountPi?: number | null;
  hideAmount?: boolean;
  claimedAt?: Date | string | null;
  txUrl?: string | null;
  referrerUsername?: string | null;
};

export type PayoutProofCard = {
  title: string;
  text: string;
  shareUrl: string;
  ogImageUrl: string;
};

export type ShareMethod = "pi" | "web_share" | "clipboard";

export type ShareViaInput = {
  title: string;
  text: string;
  url: string;
};

export type ShareViaResult = {
  method: ShareMethod;
  cancelled?: boolean;
};

const CLOUDINARY_PREFIX = "https://res.cloudinary.com/";
const H3_ZONE_PATTERN = /^[0-9a-fA-F]{9,}$/;

function normalizeOrigin(origin: string): string {
  return origin.trim().replace(/\/+$/, "");
}

function normalizeUsername(value: string | null | undefined): string {
  if (typeof value !== "string") return "";
  return value.trim().replace(/^@+/, "").trim();
}

function normalizeText(value: string | null | undefined): string {
  if (typeof value !== "string") return "";
  return value.replace(/\s+/g, " ").trim();
}

function buildReferralQuery(referrerUsername?: string | null): string {
  const username = normalizeUsername(referrerUsername);
  return username ? `?ref=${encodeURIComponent(username)}` : "";
}

function formatIsoDate(value: Date | string | null | undefined): string | null {
  if (value === null || value === undefined) return null;
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return null;
  return date.toISOString().slice(0, 10);
}

function normalizeCountryCode(countryCode?: string | null): string {
  if (typeof countryCode !== "string") return "";
  return countryCode.trim().toUpperCase().slice(0, 8);
}

function hasValidPublicCoordinates(
  latitude: number,
  longitude: number,
): boolean {
  return (
    Number.isFinite(latitude) &&
    Number.isFinite(longitude) &&
    latitude >= -90 &&
    latitude <= 90 &&
    longitude >= -180 &&
    longitude <= 180
  );
}

function formatZoneCode(h3Res9?: string | null): string | null {
  if (typeof h3Res9 !== "string") return null;
  const trimmed = h3Res9.trim();
  if (!H3_ZONE_PATTERN.test(trimmed)) return null;
  return formatH3ZoneCode(trimmed);
}

function buildLocationLabel(input: {
  isPublicExactPin: boolean;
  latitude?: number | null;
  longitude?: number | null;
  h3Res9?: string | null;
  countryCode?: string | null;
}): { locationLabel: string; isPublicPin: boolean } {
  const country = normalizeCountryCode(input.countryCode);
  const prefix = country ? `${country} · ` : "";
  const latitude = input.latitude;
  const longitude = input.longitude;

  if (
    input.isPublicExactPin === true &&
    typeof latitude === "number" &&
    typeof longitude === "number" &&
    hasValidPublicCoordinates(latitude, longitude)
  ) {
    return {
      locationLabel: `${prefix}Public pin ${latitude.toFixed(4)}, ${longitude.toFixed(4)}`,
      isPublicPin: true,
    };
  }

  const zoneCode = formatZoneCode(input.h3Res9);
  return {
    locationLabel: zoneCode
      ? `${prefix}Approximate zone ${zoneCode}`
      : "Privacy-shielded zone",
    isPublicPin: false,
  };
}

function safeCloudinaryImageUrl(raw?: string | null): string | null {
  if (typeof raw !== "string") return null;
  const trimmed = raw.trim();
  if (!trimmed.startsWith(CLOUDINARY_PREFIX)) return null;
  if (/\s/.test(trimmed) || trimmed.includes("\0") || trimmed.includes("\\")) {
    return null;
  }
  return trimmed;
}

function formatPiDisplay(amountPi: number): string {
  return `${Number(amountPi.toFixed(4))} π`;
}

function normalizeHttpsUrl(raw?: string | null): string | null {
  if (typeof raw !== "string") return null;
  const trimmed = raw.trim();
  if (!/^https:\/\//i.test(trimmed) || /\s/.test(trimmed)) return null;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === "https:" ? parsed.toString() : null;
  } catch {
    return null;
  }
}

function buildQuery(
  pairs: ReadonlyArray<readonly [string, string] | null>,
): string {
  return pairs
    .filter((pair): pair is readonly [string, string] => pair !== null)
    .map(([key, value]) => `${key}=${encodeURIComponent(value)}`)
    .join("&");
}

export function buildMilestoneProofCard(
  input: BuildMilestoneProofCardInput,
): MilestoneProofCard {
  const origin = normalizeOrigin(input.origin);
  const shortId = input.shortId?.trim() || input.treeId.slice(-6);
  const speciesName = normalizeText(input.speciesName);
  const treeLabel = speciesName
    ? `${speciesName} · Tree #${shortId}`
    : `Tree #${shortId}`;
  const stageLabel = MILESTONE_STAGE_LABELS[input.stage];
  const verifiedDate = formatIsoDate(input.verifiedAt);
  const { locationLabel, isPublicPin } = buildLocationLabel(input);
  const title = `${stageLabel} · ${treeLabel}`;
  const dateSentence = verifiedDate ? ` Verified ${verifiedDate}.` : "";
  const text = `${stageLabel} on MitiMara. ${treeLabel}. ${locationLabel}.${dateSentence}`;
  const shareUrl = `${origin}/trees/${encodeURIComponent(input.treeId)}${buildReferralQuery(input.referrerUsername)}`;
  const imageUrl = safeCloudinaryImageUrl(input.imageUrl);
  const query = buildQuery([
    ["kind", "milestone"],
    ["stage", input.stage],
    ["title", treeLabel],
    ["location", locationLabel],
    verifiedDate ? ["verifiedAt", verifiedDate] : null,
    isPublicPin ? ["exact", "1"] : null,
    imageUrl ? ["image", imageUrl] : null,
  ]);

  return {
    title,
    text,
    shareUrl,
    ogImageUrl: `${origin}/api/og/proof?${query}`,
    locationLabel,
  };
}

export function buildPayoutProofCard(
  input: BuildPayoutProofCardInput,
): PayoutProofCard {
  const origin = normalizeOrigin(input.origin);
  const label = normalizeText(input.label) || "Reward payout";
  const claimedDate = formatIsoDate(input.claimedAt);
  const canShowAmount =
    input.hideAmount !== true &&
    typeof input.amountPi === "number" &&
    Number.isFinite(input.amountPi);
  const amountLabel = canShowAmount
    ? formatPiDisplay(input.amountPi as number)
    : null;
  const baseTitle = "Verified Pi Mainnet Payout";
  const title = amountLabel
    ? `${baseTitle} · ${amountLabel} · ${label}`
    : `${baseTitle} · ${label}`;
  const claimedSentence = claimedDate ? ` Claimed ${claimedDate}.` : "";
  const txUrl = normalizeHttpsUrl(input.txUrl);
  const txSentence = txUrl ? ` Transaction: ${txUrl}` : "";
  const text = amountLabel
    ? `${baseTitle}. ${label}. ${amountLabel} settled on Pi Mainnet.${claimedSentence}${txSentence}`
    : `${baseTitle}. ${label}. Exact Pi amount kept private.${claimedSentence}${txSentence}`;
  const shareUrl = `${origin}/revenue-pots${buildReferralQuery(input.referrerUsername)}`;
  const amountParam = canShowAmount
    ? String(Number((input.amountPi as number).toFixed(4)))
    : null;
  const query = buildQuery([
    ["kind", "payout"],
    ["label", label],
    claimedDate ? ["claimedAt", claimedDate] : null,
    amountParam !== null
      ? ["amount", amountParam]
      : ["hideAmount", "1"],
  ]);

  return {
    title,
    text,
    shareUrl,
    ogImageUrl: `${origin}/api/og/proof?${query}`,
  };
}

function isAbortError(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "name" in error &&
    (error as { name?: unknown }).name === "AbortError"
  );
}

export async function shareViaPiOrFallback(
  input: ShareViaInput,
): Promise<ShareViaResult> {
  const combined = input.text.trim()
    ? `${input.text}\n${input.url}`
    : input.url;

  if (
    typeof window !== "undefined" &&
    typeof window.Pi?.openShareDialog === "function"
  ) {
    const inPiBrowser = isPiBrowserEnvironment({
      userAgent:
        typeof navigator !== "undefined" ? navigator.userAgent : undefined,
      referrer:
        typeof document !== "undefined" ? document.referrer : undefined,
    });

    if (inPiBrowser) {
      try {
        await window.Pi.openShareDialog(input.title, combined);
        return { method: "pi" };
      } catch {
        // Fall through to native share / clipboard fallback.
      }
    }
  }

  if (
    typeof navigator !== "undefined" &&
    typeof navigator.share === "function"
  ) {
    try {
      await navigator.share({
        title: input.title,
        text: input.text,
        url: input.url,
      });
      return { method: "web_share" };
    } catch (error) {
      if (isAbortError(error)) {
        return { method: "web_share", cancelled: true };
      }
    }
  }

  if (
    typeof navigator !== "undefined" &&
    typeof navigator.clipboard?.writeText === "function"
  ) {
    await navigator.clipboard.writeText(combined);
    return { method: "clipboard" };
  }

  throw new Error("Sharing or clipboard access is unavailable in this browser.");
}
