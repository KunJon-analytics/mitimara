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

export type ProofAdoptionScope = "tree" | "hex";

export type BuildAdoptionProofCardInput = {
  origin: string;
  scope?: ProofAdoptionScope;
  treeId?: string | null;
  h3Res8?: string | null;
  label?: string | null;
  guardianName?: string | null;
  dedication?: string | null;
  isFirstGuardian?: boolean;
  activatedAt?: Date | string | null;
  isPublicExactPin: boolean;
  latitude?: number | null;
  longitude?: number | null;
  zoneCode?: string | null;
  countryCode?: string | null;
  referrerUsername?: string | null;
};

export type AdoptionProofCard = {
  title: string;
  text: string;
  shareUrl: string;
  ogImageUrl: string;
  locationLabel: string;
  guardianLabel: string;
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
const FORMATTED_ZONE_PATTERN = /^H3-[0-9A-Z]+$/i;

const ADOPTION_STEWARDSHIP_SENTENCE =
  "Stewardship sponsorship backs survival check-ins and public tree care and does not confer legal land or tree ownership.";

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

function normalizeZoneCode(
  zoneCode?: string | null,
  h3Res8?: string | null,
): string | null {
  const raw = typeof zoneCode === "string" ? zoneCode.trim() : "";
  if (raw) {
    if (H3_ZONE_PATTERN.test(raw)) return formatH3ZoneCode(raw);
    if (FORMATTED_ZONE_PATTERN.test(raw)) return raw.toUpperCase();
    return raw.slice(0, 32);
  }
  const cell = typeof h3Res8 === "string" ? h3Res8.trim() : "";
  if (cell && H3_ZONE_PATTERN.test(cell)) return formatH3ZoneCode(cell);
  return null;
}

function buildAdoptionLocationLabel(
  input: Pick<
    BuildAdoptionProofCardInput,
    | "isPublicExactPin"
    | "latitude"
    | "longitude"
    | "zoneCode"
    | "h3Res8"
    | "countryCode"
  >,
): string {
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
    return `${prefix}Public pin ${latitude.toFixed(4)}, ${longitude.toFixed(4)}`;
  }
  const zone = normalizeZoneCode(input.zoneCode, input.h3Res8);
  return zone
    ? `${prefix}Approximate zone ${zone}`
    : `${prefix}Privacy-shielded zone`;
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

export function buildAdoptionProofCard(
  input: BuildAdoptionProofCardInput,
): AdoptionProofCard {
  const origin = normalizeOrigin(input.origin);
  const scope: ProofAdoptionScope =
    input.scope ?? (input.h3Res8 && !input.treeId ? "hex" : "tree");
  const guardianLabel = scope === "hex" ? "Hex Guardian" : "Tree Guardian";
  const rawLabel = normalizeText(input.label);
  const fallbackLabel =
    scope === "tree"
      ? input.treeId
        ? `Tree #${input.treeId.slice(-6)}`
        : "MitiMara Tree"
      : "Neighborhood Hex";
  const targetLabel = rawLabel || fallbackLabel;
  const guardianName = normalizeText(input.guardianName);
  const dedication = normalizeText(input.dedication);
  const activatedDate = formatIsoDate(input.activatedAt);
  const locationLabel = buildAdoptionLocationLabel(input);
  const isExact = locationLabel.includes("Public pin");
  const baseTitle = `${guardianLabel} · ${targetLabel}`;
  const title =
    input.isFirstGuardian === true
      ? `${baseTitle} · First Guardian`
      : baseTitle;

  const textParts = [`${guardianLabel} on MitiMara.`];
  textParts.push(
    guardianName
      ? `${guardianName} backs ${targetLabel}.`
      : `Backs ${targetLabel}.`,
  );
  if (dedication) {
    textParts.push(`Dedication: "${dedication}".`);
  }
  textParts.push(`${locationLabel}.`);
  if (activatedDate) {
    textParts.push(`Adopted ${activatedDate}.`);
  }
  textParts.push(ADOPTION_STEWARDSHIP_SENTENCE);
  const text = textParts.join(" ");

  const shareUrl =
    scope === "tree" && input.treeId
      ? `${origin}/trees/${encodeURIComponent(input.treeId)}${buildReferralQuery(input.referrerUsername)}`
      : `${origin}/trees${buildReferralQuery(input.referrerUsername)}`;
  const query = buildQuery([
    ["kind", "adoption"],
    ["scope", scope],
    ["title", targetLabel],
    dedication ? ["dedication", dedication] : null,
    ["location", locationLabel],
    activatedDate ? ["activatedAt", activatedDate] : null,
    isExact ? ["exact", "1"] : null,
  ]);

  return {
    title,
    text,
    shareUrl,
    ogImageUrl: `${origin}/api/og/proof?${query}`,
    locationLabel,
    guardianLabel,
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
