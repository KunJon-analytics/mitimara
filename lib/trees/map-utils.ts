import { treeLogicConfig } from "@/config/rules";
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
    planted: "#d97706",
    verifying: "#d97706",
    verified: "#15803d",
    rejected: "#b42318",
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

export type PopupInfo = {
  tree: TreeData & { distance?: number };
  latitude: number;
  longitude: number;
};
