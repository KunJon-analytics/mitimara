import { classifyTreeForH3Stats } from "@/lib/geo/stats";
import { resolvePublicGroveCenter, tryGetPublicLocation } from "@/lib/geo/h3";
import { isPubliclyVisibleTree } from "@/lib/queries/trees/shared";

import type {
  GroveAuditPack,
  GroveAuditPackBounty,
  GroveAuditPackFeature,
  GroveAuditPackGrove,
  GroveAuditPackNetwork,
  GroveAuditPackTree,
  GroveCoordinatePrecision,
  GroveMetrics,
  GrovePhotoManifestEntry,
} from "./types";

export const GROVE_AUDIT_PACK_SCHEMA_VERSION = "1.0" as const;

export const GROVE_AUDIT_PACK_DISCLAIMER =
  "MitiMara verified reforestation ledger. Does not represent certified carbon credits or legal land ownership.";

export const GROVE_AUDIT_PACK_TESTNET_NOTICE =
  "TESTNET PREVIEW: Generated from MitiMara Testnet staging data. Not verified Pi Mainnet reforestation impact.";

export const GROVE_AUDIT_PACK_MAINNET_NOTICE =
  "Verified MitiMara Pi Mainnet reforestation ledger export (not certified carbon credits or legal land ownership).";

export const GROVE_AUDIT_PACK_NETWORK_HEADER = "X-MitiMara-Network";

export function getGroveAuditPackNetwork(
  isTestnet: boolean,
): GroveAuditPackNetwork {
  return isTestnet ? "testnet" : "mainnet";
}

export function getGroveAuditPackNetworkNotice(isTestnet: boolean): string {
  return isTestnet
    ? GROVE_AUDIT_PACK_TESTNET_NOTICE
    : GROVE_AUDIT_PACK_MAINNET_NOTICE;
}

export function getGroveAuditPackFilename(
  slug: string,
  isTestnet: boolean,
): string {
  const safeSlug = slug.replace(/[^a-z0-9-]/gi, "") || "grove";
  return isTestnet
    ? `${safeSlug}-testnet-audit-pack.geojson`
    : `${safeSlug}-audit-pack.geojson`;
}

function toIsoString(value: Date | string | null | undefined): string | null {
  if (value instanceof Date) {
    return Number.isFinite(value.getTime()) ? value.toISOString() : null;
  }
  if (typeof value === "string") {
    const parsed = new Date(value);
    return Number.isFinite(parsed.getTime()) ? parsed.toISOString() : null;
  }
  return null;
}

function toIsoRequired(value: Date | string | null | undefined, fallback: Date): string {
  return toIsoString(value) ?? fallback.toISOString();
}

export function isRolloverBounty(
  bounty: Pick<GroveAuditPackBounty, "rolledFromBountyId" | "rolloverCycle">,
): boolean {
  return (
    Boolean(bounty.rolledFromBountyId) ||
    (typeof bounty.rolloverCycle === "number" && bounty.rolloverCycle > 0)
  );
}

export function computeGroveMetrics(input: {
  readonly h3Coverage: readonly string[];
  readonly trees: readonly GroveAuditPackTree[];
  readonly bounties: readonly GroveAuditPackBounty[];
}): GroveMetrics {
  let verifiedPlantings = 0;
  let survived90Days = 0;
  let survived365Days = 0;
  const participants = new Set<string>();

  for (const tree of input.trees) {
    if (typeof tree.planterId === "string" && tree.planterId.length > 0) {
      participants.add(tree.planterId);
    }
    const classification = classifyTreeForH3Stats({
      status: tree.status,
      isAuthentic: tree.isAuthentic,
      milestones: (tree.milestones ?? []).map((milestone) => ({
        stage: milestone.stage,
        status: milestone.status,
      })),
    });
    if (classification.isVerifiedPlanting) verifiedPlantings += 1;
    if (classification.isSurvived90Days) survived90Days += 1;
    if (classification.isSurvived365Days) survived365Days += 1;
  }

  return {
    submittedTrees: input.trees.length,
    verifiedPlantings,
    survived90Days,
    survived365Days,
    activeParticipants: participants.size,
    linkedBountiesCount: input.bounties.length,
    rolloverBountiesCount: input.bounties.filter(isRolloverBounty).length,
    h3CellCount: new Set(input.h3Coverage).size,
  };
}

function resolveVerifiedAt(
  tree: GroveAuditPackTree,
): string | null {
  const direct = toIsoString(tree.verifiedAt);
  if (direct) return direct;
  let latest: string | null = null;
  for (const milestone of tree.milestones ?? []) {
    if (milestone.status !== "VERIFIED_AUTHENTIC") continue;
    const verified = toIsoString(milestone.verifiedAt);
    if (verified && (!latest || verified > latest)) {
      latest = verified;
    }
  }
  return latest;
}

function isPublicAuditTree(tree: GroveAuditPackTree): boolean {
  if (tree.archivedAt === undefined || tree.archivedAt === null) {
    return isPubliclyVisibleTree({
      status: tree.status,
      archivedAt: null,
    });
  }
  const archivedAt =
    tree.archivedAt instanceof Date
      ? tree.archivedAt
      : new Date(tree.archivedAt);
  return isPubliclyVisibleTree({ status: tree.status, archivedAt });
}

export function buildGroveAuditPack(input: {
  readonly grove: GroveAuditPackGrove;
  readonly trees: readonly GroveAuditPackTree[];
  readonly bounties: readonly GroveAuditPackBounty[];
  readonly generatedAt?: Date;
  readonly isTestnet?: boolean;
}): GroveAuditPack {
  const { grove, bounties } = input;
  const generatedAt = input.generatedAt ?? new Date();
  const isTestnet = input.isTestnet === true;
  const h3Coverage = Array.from(new Set(grove.h3Coverage));
  // Defense-in-depth: never let a draft/archived Tree leak into public
  // features, photos, or metrics even if a caller bypasses Grove queries.
  const trees = input.trees.filter(isPublicAuditTree);
  const metrics = computeGroveMetrics({ h3Coverage, trees, bounties });
  const center = resolvePublicGroveCenter({
    centerLatitude: grove.centerLatitude,
    centerLongitude: grove.centerLongitude,
    h3Coverage,
    isPublicExactPin: grove.isPublicExactPin,
  });
  const centerPrecision =
    center?.precision ??
    (grove.isPublicExactPin === true
      ? "exact_public_pin"
      : "h3_res8_approximate");

  const features: GroveAuditPackFeature[] = [];
  const photoManifest: GrovePhotoManifestEntry[] = [];

  for (const tree of trees) {
    // Route EVERY Tree through tryGetPublicLocation. Grove.isPublicExactPin is
    // intentionally never consulted: it can never override a private Tree pin.
    const location = tryGetPublicLocation({
      latitude: tree.latitude,
      longitude: tree.longitude,
      h3Res9: tree.h3Res9,
      isPublicExactPin: tree.isPublicExactPin === true,
    });
    if (!location) {
      continue;
    }

    const coordinatePrecision: GroveCoordinatePrecision = location.isPublicExactPin
      ? "exact"
      : "h3_res9_approximate";
    const createdAt = toIsoRequired(tree.createdAt, generatedAt);
    const verifiedAt = resolveVerifiedAt(tree);

    features.push({
      type: "Feature",
      geometry: location.isPublicExactPin
        ? {
            type: "Point",
            coordinates: [location.longitude, location.latitude],
          }
        : {
            type: "Polygon",
            coordinates: [[...location.hexBoundary]],
          },
      properties: {
        treeId: tree.id,
        speciesName: tree.speciesName ?? null,
        status: tree.status,
        isAuthentic: tree.isAuthentic === true,
        coordinatePrecision,
        zoneCode: location.zoneCode,
        h3Res9: location.h3Res9,
        latitude: location.latitude,
        longitude: location.longitude,
        createdAt,
        verifiedAt,
      },
    });

    const seenUrls = new Set<string>();
    for (const milestone of tree.milestones ?? []) {
      if (milestone.status !== "VERIFIED_AUTHENTIC") continue;
      const milestoneVerifiedAt = toIsoString(milestone.verifiedAt);
      for (const media of milestone.media ?? []) {
        if (typeof media.url !== "string" || media.url.trim().length === 0) {
          continue;
        }
        const dedupeKey = `${milestone.stage}:${media.url}`;
        if (seenUrls.has(dedupeKey)) continue;
        seenUrls.add(dedupeKey);
        photoManifest.push({
          treeId: tree.id,
          stage: milestone.stage,
          url: media.url,
          verifiedAt: milestoneVerifiedAt,
          coordinatePrecision,
          zoneCode: location.zoneCode,
        });
      }
    }
  }

  return {
    schemaVersion: GROVE_AUDIT_PACK_SCHEMA_VERSION,
    generatedAt: generatedAt.toISOString(),
    disclaimer: GROVE_AUDIT_PACK_DISCLAIMER,
    network: getGroveAuditPackNetwork(isTestnet),
    isTestnet,
    networkNotice: getGroveAuditPackNetworkNotice(isTestnet),
    grove: {
      id: grove.id,
      slug: grove.slug,
      name: grove.name,
      orgName: grove.orgName ?? null,
      description: grove.description ?? null,
      h3Coverage,
      h3CellCount: h3Coverage.length,
      boundaryGeoJson: grove.boundaryGeoJson ?? null,
      centerLatitude: center?.latitude ?? null,
      centerLongitude: center?.longitude ?? null,
      centerPrecision,
      plantingTarget: grove.plantingTarget,
      isPublicExactPin: grove.isPublicExactPin === true,
      isPublic: grove.isPublic !== false,
      createdAt: toIsoRequired(grove.createdAt, generatedAt),
      updatedAt: toIsoRequired(grove.updatedAt, generatedAt),
    },
    metrics,
    geojson: {
      type: "FeatureCollection",
      features,
    },
    photoManifest,
  };
}
