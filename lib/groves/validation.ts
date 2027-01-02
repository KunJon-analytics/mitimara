import { getResolution, isValidCell } from "h3-js";

import { groveConfig } from "@/config/rules";
import {
  bountyBoundaryGeoJsonSchema,
  type BountyBoundaryGeoJson,
} from "@/lib/geo/boundary";

import type {
  CreateGroveInput,
  GroveValidationFailure,
  GroveValidationResult,
  UpdateGroveInput,
  ValidatedCreateGroveInput,
  ValidatedUpdateGroveInput,
} from "./types";

const SLUG_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const MAX_ORG_NAME_LENGTH = 120;
const MAX_DESCRIPTION_LENGTH = 2000;

function failure(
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

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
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
    return failure(
      "invalid_slug",
      "Grove URL slug is required.",
      "slug",
    );
  }
  if (
    slug.length < groveConfig.slugMinLength ||
    slug.length > groveConfig.slugMaxLength
  ) {
    return failure(
      "invalid_slug",
      `Grove URL slug must be between ${groveConfig.slugMinLength} and ${groveConfig.slugMaxLength} characters.`,
      "slug",
    );
  }
  if (!SLUG_PATTERN.test(slug)) {
    return failure(
      "invalid_slug",
      "Grove URL slug can only use lowercase letters, numbers, and single hyphens.",
      "slug",
    );
  }
  if (
    (groveConfig.reservedSlugs as readonly string[]).includes(slug)
  ) {
    return failure(
      "slug_reserved",
      "That Grove URL slug is reserved. Choose another.",
      "slug",
    );
  }
  return { ok: true, slug };
}

export function canCreateGrove(input: {
  readonly trustScore: number;
  readonly role?: string | null;
}): boolean {
  if (input.role === "ADMIN") {
    return true;
  }
  return (
    typeof input.trustScore === "number" &&
    Number.isFinite(input.trustScore) &&
    input.trustScore >= groveConfig.minCreatorTrustScore
  );
}

function validateOptionalText(
  value: unknown,
  options: {
    readonly field: "orgName" | "description";
    readonly code: "invalid_org_name" | "invalid_description";
    readonly maxLength: number;
    readonly label: string;
  },
): GroveValidationResult<{ value: string | null }> {
  if (value === undefined || value === null) {
    return { ok: true, value: null };
  }
  if (typeof value !== "string") {
    return failure(options.code, `${options.label} must be text.`, options.field);
  }
  const trimmed = value.trim();
  if (trimmed.length > options.maxLength) {
    return failure(
      options.code,
      `${options.label} must be at most ${options.maxLength} characters.`,
      options.field,
    );
  }
  return { ok: true, value: trimmed.length > 0 ? trimmed : null };
}

function validateName(
  value: unknown,
): GroveValidationResult<{ value: string }> {
  if (typeof value !== "string" || value.trim().length === 0) {
    return failure("invalid_name", "Grove name is required.", "name");
  }
  const trimmed = value.trim();
  if (trimmed.length > 120) {
    return failure(
      "invalid_name",
      "Grove name must be at most 120 characters.",
      "name",
    );
  }
  return { ok: true, value: trimmed };
}

function validateCoordinates(
  latitude: unknown,
  longitude: unknown,
): GroveValidationResult<{ latitude: number; longitude: number }> {
  if (
    typeof latitude !== "number" ||
    !Number.isFinite(latitude) ||
    latitude < -90 ||
    latitude > 90
  ) {
    return failure(
      "invalid_coordinates",
      "Center latitude must be a finite number between -90 and 90.",
      "centerLatitude",
    );
  }
  if (
    typeof longitude !== "number" ||
    !Number.isFinite(longitude) ||
    longitude < -180 ||
    longitude > 180
  ) {
    return failure(
      "invalid_coordinates",
      "Center longitude must be a finite number between -180 and 180.",
      "centerLongitude",
    );
  }
  return { ok: true, latitude, longitude };
}

function validatePlantingTarget(
  value: unknown,
): GroveValidationResult<{ value: number }> {
  if (
    typeof value !== "number" ||
    !Number.isInteger(value) ||
    value < groveConfig.minPlantingTarget ||
    value > groveConfig.maxPlantingTarget
  ) {
    return failure(
      "invalid_planting_target",
      `Planting target must be a whole number between ${groveConfig.minPlantingTarget} and ${groveConfig.maxPlantingTarget}.`,
      "plantingTarget",
    );
  }
  return { ok: true, value };
}

function validateH3Coverage(
  value: unknown,
): GroveValidationResult<{ h3Coverage: string[] }> {
  if (!Array.isArray(value) || value.length === 0) {
    return failure(
      "invalid_h3_coverage",
      "Select at least one H3 resolution-8 hex for the Grove territory.",
      "h3Coverage",
    );
  }
  const unique = new Set<string>();
  for (const cell of value) {
    if (
      typeof cell !== "string" ||
      !isValidCell(cell) ||
      getResolution(cell) !== 8
    ) {
      return failure(
        "invalid_h3_coverage",
        "Each Grove territory cell must be a valid H3 resolution-8 hex.",
        "h3Coverage",
      );
    }
    unique.add(cell);
  }
  if (unique.size > groveConfig.maxH3Cells) {
    return failure(
      "invalid_h3_coverage",
      `Grove territory can include at most ${groveConfig.maxH3Cells} hexes.`,
      "h3Coverage",
    );
  }
  return { ok: true, h3Coverage: Array.from(unique).sort() };
}

function validateOptionalBoundary(
  value: unknown,
): GroveValidationResult<{ boundaryGeoJson: BountyBoundaryGeoJson | null }> {
  if (value === undefined || value === null) {
    return { ok: true, boundaryGeoJson: null };
  }
  const parsed = bountyBoundaryGeoJsonSchema.safeParse(value);
  if (!parsed.success) {
    return failure(
      "invalid_boundary",
      parsed.error.issues[0]?.message || "Invalid Grove boundary geometry.",
      "boundaryGeoJson",
    );
  }
  return { ok: true, boundaryGeoJson: parsed.data };
}

export function validateCreateGroveInput(
  input: CreateGroveInput,
): GroveValidationResult<{ grove: ValidatedCreateGroveInput }> {
  if (!isPlainObject(input)) {
    return failure("invalid_name", "Grove details are required.", "name");
  }
  const slugResult = validateGroveSlug(normalizeGroveSlug(input.slug));
  if (!slugResult.ok) {
    return slugResult;
  }
  const nameResult = validateName(input.name);
  if (!nameResult.ok) {
    return nameResult;
  }
  const orgNameResult = validateOptionalText(input.orgName, {
    field: "orgName",
    code: "invalid_org_name",
    maxLength: MAX_ORG_NAME_LENGTH,
    label: "Organization name",
  });
  if (!orgNameResult.ok) {
    return orgNameResult;
  }
  const descriptionResult = validateOptionalText(input.description, {
    field: "description",
    code: "invalid_description",
    maxLength: MAX_DESCRIPTION_LENGTH,
    label: "Description",
  });
  if (!descriptionResult.ok) {
    return descriptionResult;
  }
  const coverageResult = validateH3Coverage(input.h3Coverage);
  if (!coverageResult.ok) {
    return coverageResult;
  }
  const boundaryResult = validateOptionalBoundary(input.boundaryGeoJson);
  if (!boundaryResult.ok) {
    return boundaryResult;
  }
  const coordinateResult = validateCoordinates(
    input.centerLatitude,
    input.centerLongitude,
  );
  if (!coordinateResult.ok) {
    return coordinateResult;
  }
  const targetResult = validatePlantingTarget(input.plantingTarget);
  if (!targetResult.ok) {
    return targetResult;
  }

  return {
    ok: true,
    grove: {
      slug: slugResult.slug,
      name: nameResult.value,
      orgName: orgNameResult.value,
      description: descriptionResult.value,
      h3Coverage: coverageResult.h3Coverage,
      boundaryGeoJson: boundaryResult.boundaryGeoJson,
      centerLatitude: coordinateResult.latitude,
      centerLongitude: coordinateResult.longitude,
      plantingTarget: targetResult.value,
      isPublicExactPin: input.isPublicExactPin === true,
      isPublic: input.isPublic !== false,
    },
  };
}

export function validateUpdateGroveInput(
  input: UpdateGroveInput,
): GroveValidationResult<{ update: ValidatedUpdateGroveInput }> {
  if (!isPlainObject(input)) {
    return failure("invalid_name", "Grove updates are required.", "name");
  }
  const update: {
    name?: string;
    orgName?: string | null;
    description?: string | null;
    h3Coverage?: string[];
    boundaryGeoJson?: BountyBoundaryGeoJson | null;
    centerLatitude?: number;
    centerLongitude?: number;
    plantingTarget?: number;
    isPublicExactPin?: boolean;
    isPublic?: boolean;
  } = {};

  if (input.name !== undefined) {
    const nameResult = validateName(input.name);
    if (!nameResult.ok) return nameResult;
    update.name = nameResult.value;
  }
  if (input.orgName !== undefined) {
    const orgResult = validateOptionalText(input.orgName, {
      field: "orgName",
      code: "invalid_org_name",
      maxLength: MAX_ORG_NAME_LENGTH,
      label: "Organization name",
    });
    if (!orgResult.ok) return orgResult;
    update.orgName = orgResult.value;
  }
  if (input.description !== undefined) {
    const descriptionResult = validateOptionalText(input.description, {
      field: "description",
      code: "invalid_description",
      maxLength: MAX_DESCRIPTION_LENGTH,
      label: "Description",
    });
    if (!descriptionResult.ok) return descriptionResult;
    update.description = descriptionResult.value;
  }
  if (input.h3Coverage !== undefined) {
    const coverageResult = validateH3Coverage(input.h3Coverage);
    if (!coverageResult.ok) return coverageResult;
    update.h3Coverage = coverageResult.h3Coverage;
  }
  if (input.boundaryGeoJson !== undefined) {
    const boundaryResult = validateOptionalBoundary(input.boundaryGeoJson);
    if (!boundaryResult.ok) return boundaryResult;
    update.boundaryGeoJson = boundaryResult.boundaryGeoJson;
  }
  if (input.centerLatitude !== undefined) {
    if (
      typeof input.centerLatitude !== "number" ||
      !Number.isFinite(input.centerLatitude) ||
      input.centerLatitude < -90 ||
      input.centerLatitude > 90
    ) {
      return failure(
        "invalid_coordinates",
        "Center latitude must be a finite number between -90 and 90.",
        "centerLatitude",
      );
    }
    update.centerLatitude = input.centerLatitude;
  }
  if (input.centerLongitude !== undefined) {
    if (
      typeof input.centerLongitude !== "number" ||
      !Number.isFinite(input.centerLongitude) ||
      input.centerLongitude < -180 ||
      input.centerLongitude > 180
    ) {
      return failure(
        "invalid_coordinates",
        "Center longitude must be a finite number between -180 and 180.",
        "centerLongitude",
      );
    }
    update.centerLongitude = input.centerLongitude;
  }
  if (input.plantingTarget !== undefined) {
    const targetResult = validatePlantingTarget(input.plantingTarget);
    if (!targetResult.ok) return targetResult;
    update.plantingTarget = targetResult.value;
  }
  if (input.isPublicExactPin !== undefined) {
    if (typeof input.isPublicExactPin !== "boolean") {
      return failure(
        "invalid_flag",
        "isPublicExactPin must be a boolean.",
        "isPublicExactPin",
      );
    }
    update.isPublicExactPin = input.isPublicExactPin;
  }
  if (input.isPublic !== undefined) {
    if (typeof input.isPublic !== "boolean") {
      return failure("invalid_flag", "isPublic must be a boolean.", "isPublic");
    }
    update.isPublic = input.isPublic;
  }

  return { ok: true, update };
}
