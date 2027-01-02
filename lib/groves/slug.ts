import { groveConfig } from "@/config/rules";

import type { GroveValidationFailure, GroveValidationResult } from "./types";

const SLUG_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

export type CanCreateGroveInput = Readonly<{
  trustScore: number;
  role?: string | null;
}>;

function slugFailure(
  code: GroveValidationFailure["code"],
  message: string,
  field?: string,
): GroveValidationFailure {
  return {
    ok: false,
    code,
    message,
    ...(field ? { field } : {}),
  };
}

export function normalizeGroveSlug(raw: string): string {
  if (typeof raw !== "string") {
    return "";
  }
  return raw
    .normalize("NFKD")
    .toLowerCase()
    .trim()
    .replace(/['\u2019]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .replace(/-{2,}/g, "-")
    .slice(0, groveConfig.slugMaxLength)
    .replace(/-+$/g, "");
}

export function validateGroveSlug(
  slug: string,
): GroveValidationResult<{ slug: string }> {
  if (typeof slug !== "string" || slug.length === 0) {
    return slugFailure(
      "invalid_slug",
      "Grove URL slug is required.",
      "slug",
    );
  }
  if (
    slug.length < groveConfig.slugMinLength ||
    slug.length > groveConfig.slugMaxLength
  ) {
    return slugFailure(
      "invalid_slug",
      `Grove URL slug must be between ${groveConfig.slugMinLength} and ${groveConfig.slugMaxLength} characters.`,
      "slug",
    );
  }
  if (!SLUG_PATTERN.test(slug)) {
    return slugFailure(
      "invalid_slug",
      "Grove URL slug can only use lowercase letters, numbers, and single hyphens.",
      "slug",
    );
  }
  if ((groveConfig.reservedSlugs as readonly string[]).includes(slug)) {
    return slugFailure(
      "slug_reserved",
      "That Grove URL slug is reserved. Choose another.",
      "slug",
    );
  }
  return { ok: true, slug };
}

export function canCreateGrove(input: CanCreateGroveInput): boolean {
  if (input.role === "ADMIN") {
    return true;
  }
  return (
    typeof input.trustScore === "number" &&
    Number.isFinite(input.trustScore) &&
    input.trustScore >= groveConfig.minCreatorTrustScore
  );
}
