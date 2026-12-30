import { treeLogicConfig } from "@/config/rules";
import { getTreeStageMeta } from "@/lib/app/status-mappers";
import type { TreeData } from "@/lib/queries/types";

export const treeMarkerStatus = [
  "planted", // alias for all
  "verifying",
  "verified",
  "rejected",
] as const;

export type TreeMarkerStatus = (typeof treeMarkerStatus)[number];

export const TREE_MARKER_COLORS: Readonly<Record<TreeMarkerStatus, string>> =
  Object.freeze({
    planted: "#E19509",
    verifying: "#E19509",
    verified: "#1B6B49",
    rejected: "#B63525",
  });

export const getTreeMarkerStatus = (tree: TreeData): TreeMarkerStatus => {
  switch (tree.status) {
    case "MATURED":
    case "ESTABLISHED":
      return tree.isAuthentic ? "verified" : "rejected";
    case "VERIFIED":
    case "PLANTERS_PAID":
    case "VERIFIERS_PAID":
      return "verified";
    case "PLANTED":
      return "planted";
    case "LISTED":
    case "VERIFYING":
      return "verifying";
    case "FLAGGED":
      return "rejected";
    default:
      return "planted";
  }
};

export const getTreeMarkerColor = (status: TreeMarkerStatus) => {
  return TREE_MARKER_COLORS[status] ?? TREE_MARKER_COLORS.verifying;
};

export const getStatusBadgeVariant = (status: TreeMarkerStatus) => {
  switch (status) {
    case "verified":
      return "success" as const;
    case "rejected":
      return "destructive" as const;
    case "verifying":
      return "secondary" as const;
    default:
      return "outline" as const;
  }
};

type CanVerifyTreeInput =
  | (TreeData & { distance?: number })
  | { status: TreeMarkerStatus; distance?: number };

export const canVerifyTree = (input: CanVerifyTreeInput) => {
  const markerStatus = "id" in input ? getTreeMarkerStatus(input) : input.status;
  const distance = input.distance;

  return (
    markerStatus === "verifying" &&
    typeof distance === "number" &&
    Number.isFinite(distance) &&
    distance <= treeLogicConfig.maxVerifierDistance
  );
};

export type PublicTreeBadgeKind =
  | "pending"
  | "verified"
  | "rejected"
  | "neutral";

export function getPublicTreeBadge(
  tree: Pick<TreeData, "status" | "isAuthentic" | "verificationBadge">,
): { label: string; kind: PublicTreeBadgeKind; pending: boolean } {
  const stage = getTreeStageMeta(tree.status, tree.isAuthentic);

  if (stage.tone === "warning" || stage.tone === "info") {
    return { label: "Needs a Check", kind: "pending", pending: true };
  }
  if (stage.tone === "destructive") {
    return { label: "Reported Fake", kind: "rejected", pending: false };
  }
  if (stage.tone === "success") {
    const badge = tree.verificationBadge?.trim();
    return {
      label: badge && badge !== "Planted" ? badge : "Confirmed Real",
      kind: "verified",
      pending: false,
    };
  }
  return { label: stage.shortLabel, kind: "neutral", pending: false };
}

export type PopupInfo = {
  tree: TreeData & { distance?: number };
  latitude: number;
  longitude: number;
};

export function matchesTreeSearchQuery(
  tree: TreeData,
  rawQuery: string | null | undefined,
): boolean {
  const query = rawQuery?.trim().toLowerCase();
  if (!query) {
    return true;
  }

  const candidates = [
    tree.id,
    `#${tree.id.slice(-6)}`,
    tree.planter.username,
    `@${tree.planter.username}`,
    tree.speciesName,
    tree.localBounty?.title,
  ];

  return candidates.some(
    (candidate) =>
      typeof candidate === "string" &&
      candidate.toLowerCase().includes(query),
  );
}

export type TreeGeoJsonFeatureProperties = {
  id: string;
  markerStatus: TreeMarkerStatus;
  color: string;
};

export type TreeGeoJsonPointFeature = {
  type: "Feature";
  id: string;
  geometry: {
    type: "Point";
    coordinates: [number, number];
  };
  properties: TreeGeoJsonFeatureProperties;
};

export type TreeGeoJsonFeatureCollection = {
  type: "FeatureCollection";
  features: TreeGeoJsonPointFeature[];
};

export function treesToGeoJson(
  trees: readonly (TreeData & { distance?: number })[],
): TreeGeoJsonFeatureCollection {
  return {
    type: "FeatureCollection",
    features: trees.flatMap((tree) => {
      if (
        !Number.isFinite(tree.latitude) ||
        !Number.isFinite(tree.longitude)
      ) {
        return [];
      }

      const markerStatus = getTreeMarkerStatus(tree);

      return [
        {
          type: "Feature" as const,
          id: tree.id,
          geometry: {
            type: "Point" as const,
            coordinates: [tree.longitude, tree.latitude],
          },
          properties: {
            id: tree.id,
            markerStatus,
            color: getTreeMarkerColor(markerStatus),
          },
        },
      ];
    }),
  };
}
