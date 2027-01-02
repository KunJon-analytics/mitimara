import {
  MILESTONE_STAGE_LABELS,
  type ProofMilestoneStage,
} from "@/lib/share/proof-card";

const MAX_TITLE_LENGTH = 84;
const MAX_LOCATION_LENGTH = 84;
const MAX_LABEL_LENGTH = 84;
const MAX_DEDICATION_LENGTH = 160;
const MAX_IMAGE_PARAM_LENGTH = 500;
const MAX_AMOUNT_PI = 1_000_000_000;
const COORDINATE_PAIR_PATTERN =
  /-?\d{1,3}\.\d{2,}(?:\s*[,/]\s*-?\d{1,3}\.\d{2,})?/g;
const COORDINATE_SINGLE_PATTERN = /-?\d{1,3}\.\d{2,}/g;

export type MilestoneProofOgModel = {
  kind: "milestone";
  stage: ProofMilestoneStage;
  stageLabel: string;
  title: string;
  location: string;
  verifiedAt: string;
  imageParam: string | null;
  privacyLabel: string;
};

export type PayoutProofOgModel = {
  kind: "payout";
  label: string;
  amountLabel: string | null;
  hideAmount: boolean;
  claimedAt: string;
};

export type AdoptionProofOgModel = {
  kind: "adoption";
  scope: "tree" | "hex";
  guardianLabel: "Tree Guardian" | "Hex Guardian";
  title: string;
  dedication: string;
  location: string;
  activatedAt: string;
  privacyLabel: string;
};

export type ProofOgModel =
  | MilestoneProofOgModel
  | PayoutProofOgModel
  | AdoptionProofOgModel;

function stripControlCharacters(value: string): string {
  let output = "";
  for (const character of value) {
    const code = character.codePointAt(0) ?? 0;
    output += code < 32 || code === 127 ? " " : character;
  }
  return output;
}

export function sanitizeOgText(
  value: string | null | undefined,
  maxLength: number,
): string {
  if (typeof value !== "string") return "";
  const cleaned = stripControlCharacters(value).replace(/\s+/g, " ").trim();
  if (cleaned.length <= maxLength) return cleaned;
  return `${cleaned.slice(0, Math.max(0, maxLength - 3)).trimEnd()}...`;
}

export function sanitizeOgDate(
  value: string | null | undefined,
): string {
  if (typeof value !== "string") return "";
  const trimmed = value.trim();
  const match = trimmed.match(/^(\d{4}-\d{2}-\d{2})(?:[T\s].*)?$/);
  if (!match?.[1]) return "";
  const parsed = new Date(`${match[1]}T00:00:00.000Z`);
  if (Number.isNaN(parsed.getTime())) return "";
  return parsed.toISOString().slice(0, 10) === match[1] ? match[1] : "";
}

function isProofMilestoneStage(
  value: string | null | undefined,
): value is ProofMilestoneStage {
  return (
    value === "PLANTING" ||
    value === "SURVIVAL_90D" ||
    value === "SURVIVAL_365D"
  );
}

export function sanitizeOgLocation(
  value: string | null | undefined,
  allowExactCoordinates: boolean,
): string {
  let text = sanitizeOgText(value, MAX_LOCATION_LENGTH * 2);
  if (!text) return "Privacy-shielded zone";

  if (!allowExactCoordinates) {
    text = text
      .replace(COORDINATE_PAIR_PATTERN, " ")
      .replace(COORDINATE_SINGLE_PATTERN, " ")
      .replace(/\s+/g, " ")
      .replace(/\s+,/g, ",")
      .replace(/(,\s*)+/g, ", ")
      .replace(/^[\s,;·:/-]+|[\s,;·:/-]+$/g, "")
      .trim();
  }

  if (!text) return "Privacy-shielded zone";
  return text.length <= MAX_LOCATION_LENGTH
    ? text
    : `${text.slice(0, MAX_LOCATION_LENGTH - 3).trimEnd()}...`;
}

function parseAmount(raw: string | null): number | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!/^\d+(?:\.\d+)?$/.test(trimmed)) return null;
  const value = Number(trimmed);
  if (
    !Number.isFinite(value) ||
    value < 0 ||
    value > MAX_AMOUNT_PI
  ) {
    return null;
  }
  return value;
}

function formatAmountLabel(value: number): string {
  return `${Number(value.toFixed(4))} π`;
}

function sanitizeImageParam(raw: string | null): string | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  if (
    trimmed.length > MAX_IMAGE_PARAM_LENGTH ||
    trimmed.includes("\0") ||
    trimmed.includes("\\") ||
    /\s/.test(trimmed)
  ) {
    return null;
  }
  return trimmed;
}

export function parseProofOgParams(
  searchParams: URLSearchParams,
): ProofOgModel {
  const kind = searchParams.get("kind");

  if (kind === "payout") {
    const label =
      sanitizeOgText(searchParams.get("label"), MAX_LABEL_LENGTH) ||
      "Reward payout";
    const hideRequested =
      searchParams.get("hideAmount") === "1" ||
      searchParams.get("hideAmount") === "true";
    // When hideAmount=1, the amount parameter is never read at all.
    const amount = hideRequested ? null : parseAmount(searchParams.get("amount"));
    const amountLabel = amount !== null ? formatAmountLabel(amount) : null;
    const claimedAt = sanitizeOgDate(searchParams.get("claimedAt"));

    return {
      kind: "payout",
      label,
      amountLabel,
      hideAmount: hideRequested || amountLabel === null,
      claimedAt,
    };
  }

  if (kind === "adoption") {
    const scope: "tree" | "hex" =
      searchParams.get("scope") === "hex" ? "hex" : "tree";
    const guardianLabel = scope === "hex" ? "Hex Guardian" : "Tree Guardian";
    const title =
      sanitizeOgText(searchParams.get("title"), MAX_TITLE_LENGTH) ||
      (scope === "hex" ? "Neighborhood Hex" : "MitiMara Tree");
    const dedication = sanitizeOgText(
      searchParams.get("dedication"),
      MAX_DEDICATION_LENGTH,
    );
    const allowExactCoordinates = searchParams.get("exact") === "1";
    const location = sanitizeOgLocation(
      searchParams.get("location"),
      allowExactCoordinates,
    );
    const activatedAt = sanitizeOgDate(searchParams.get("activatedAt"));

    return {
      kind: "adoption",
      scope,
      guardianLabel,
      title,
      dedication,
      location,
      activatedAt,
      privacyLabel: allowExactCoordinates
        ? "Public exact pin"
        : "H3 Res-9 zone shield",
    };
  }

  // Coordinate query params (lat, lng, latitude, longitude) are intentionally
  // never read here, so raw coordinates can never reach the OG renderer.
  const stageParam = searchParams.get("stage");
  const stage: ProofMilestoneStage = isProofMilestoneStage(stageParam)
    ? stageParam
    : "PLANTING";
  const stageLabel = MILESTONE_STAGE_LABELS[stage];
  const title =
    sanitizeOgText(searchParams.get("title"), MAX_TITLE_LENGTH) ||
    "MitiMara tree proof";
  const allowExactCoordinates = searchParams.get("exact") === "1";
  const location = sanitizeOgLocation(
    searchParams.get("location"),
    allowExactCoordinates,
  );
  const verifiedAt = sanitizeOgDate(searchParams.get("verifiedAt"));
  const imageParam = sanitizeImageParam(searchParams.get("image"));

  return {
    kind: "milestone",
    stage,
    stageLabel,
    title,
    location,
    verifiedAt,
    imageParam,
    privacyLabel: allowExactCoordinates
      ? "Public exact pin"
      : "H3 Res-9 zone shield",
  };
}
