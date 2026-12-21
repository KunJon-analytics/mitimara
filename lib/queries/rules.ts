import { addDays } from "date-fns";

import { REWARD_COOLDOWN_DAYS } from "@/config/rules";
import { trimTrailingSlashes } from "@/lib/shared/guards";
import { calculateDistance } from "@/lib/utils";
import type {
  GeoBoundingBox,
  UserExchangeHistoryItem,
  UserRewardsSummary,
} from "./types";

export const DEFAULT_TREES_RADIUS_KM = 6000;

const EARTH_RADIUS_KM = 6371;
const BOX_SAFETY_PAD = 1.005;
const BOX_DEG_EPSILON = 1e-6;

export function isValidCoordinate(
  latitude: number | null | undefined,
  longitude: number | null | undefined,
): boolean {
  return (
    typeof latitude === "number" &&
    typeof longitude === "number" &&
    Number.isFinite(latitude) &&
    Number.isFinite(longitude) &&
    latitude >= -90 &&
    latitude <= 90 &&
    longitude >= -180 &&
    longitude <= 180
  );
}

export function computeGeoBoundingBox(
  latitude: number,
  longitude: number,
  radiusKm: number,
): GeoBoundingBox | null {
  if (!isValidCoordinate(latitude, longitude)) {
    return null;
  }

  if (!Number.isFinite(radiusKm) || radiusKm < 0) {
    return null;
  }

  const angularDistance = radiusKm / EARTH_RADIUS_KM;
  const latDeltaDeg =
    ((angularDistance * 180) / Math.PI) * BOX_SAFETY_PAD + BOX_DEG_EPSILON;

  const rawMinLat = latitude - latDeltaDeg;
  const rawMaxLat = latitude + latDeltaDeg;
  const minLat = Math.max(-90, rawMinLat);
  const maxLat = Math.min(90, rawMaxLat);

  const maxAbsLat = Math.max(Math.abs(minLat), Math.abs(maxLat));
  const cosMaxLat = Math.cos((maxAbsLat * Math.PI) / 180);
  const lngDeltaDeg = Math.max(latDeltaDeg / cosMaxLat, BOX_DEG_EPSILON);

  if (
    rawMinLat <= -90 ||
    rawMaxLat >= 90 ||
    cosMaxLat <= 1e-6 ||
    lngDeltaDeg >= 180 ||
    longitude - lngDeltaDeg < -180 ||
    longitude + lngDeltaDeg > 180
  ) {
    return { minLat, maxLat, minLng: null, maxLng: null };
  }

  return {
    minLat,
    maxLat,
    minLng: longitude - lngDeltaDeg,
    maxLng: longitude + lngDeltaDeg,
  };
}

export function buildGeoWhereFilter(box: GeoBoundingBox | null): {
  latitude?: { gte: number; lte: number };
  longitude?: { gte: number; lte: number };
} {
  if (!box) {
    return {};
  }

  const filter: {
    latitude?: { gte: number; lte: number };
    longitude?: { gte: number; lte: number };
  } = {
    latitude: { gte: box.minLat, lte: box.maxLat },
  };

  if (box.minLng !== null && box.maxLng !== null) {
    filter.longitude = { gte: box.minLng, lte: box.maxLng };
  }

  return filter;
}

export function filterAndSortTreesByDistance<
  T extends { latitude: number; longitude: number },
>(
  trees: readonly T[],
  params: {
    latitude?: number | null;
    longitude?: number | null;
    radius?: number;
    sortBy?: "distance" | "newest" | "oldest";
  },
): (T & { distance?: number })[] {
  const { latitude, longitude, sortBy } = params;
  const radius =
    params.radius === undefined ? DEFAULT_TREES_RADIUS_KM : params.radius;

  if (!isValidCoordinate(latitude, longitude)) {
    return [...trees];
  }

  const filtered = trees
    .map((tree) => ({
      ...tree,
      distance: calculateDistance(
        latitude as number,
        longitude as number,
        tree.latitude,
        tree.longitude,
      ),
    }))
    .filter((tree) => tree.distance <= radius);

  if (sortBy === "distance") {
    filtered.sort((a, b) => a.distance - b.distance);
  }

  return filtered;
}

// Preserves caller-supplied FIFO order (e.g., createdAt: "asc").
export function pickFirstTreeWithinDistance<
  T extends { latitude: number; longitude: number },
>(
  trees: readonly T[],
  latitude: number,
  longitude: number,
  maxDistanceKm: number,
): T | null {
  if (
    !isValidCoordinate(latitude, longitude) ||
    !Number.isFinite(maxDistanceKm) ||
    maxDistanceKm < 0
  ) {
    return null;
  }

  for (const tree of trees) {
    if (
      calculateDistance(latitude, longitude, tree.latitude, tree.longitude) <=
      maxDistanceKm
    ) {
      return tree;
    }
  }

  return null;
}

export function computePotProgressPercent(
  balance: number,
  totalBalance: number,
): number {
  if (
    !Number.isFinite(balance) ||
    !Number.isFinite(totalBalance) ||
    totalBalance <= 0 ||
    balance <= 0
  ) {
    return 0;
  }

  return Math.min(100, (balance / totalBalance) * 100);
}

export function summarizeUserRewards(input: {
  points: number;
  createdAt: Date;
  exchangeHistory: UserExchangeHistoryItem[];
  hasEligibleActivity: boolean;
}): UserRewardsSummary {
  const { points, createdAt, exchangeHistory, hasEligibleActivity } = input;
  const lastExchange =
    exchangeHistory.length > 0 ? exchangeHistory[0].updatedAt : createdAt;

  return {
    points,
    nextClaimDate: addDays(lastExchange, REWARD_COOLDOWN_DAYS),
    verifiedOrPlantedAuthTrees: hasEligibleActivity,
    hasPendingExchange: exchangeHistory.some(
      (exchange) => exchange.status === "INITIATED",
    ),
    exchangeHistory,
  };
}

export function formatPiExplorerTxLink(
  explorerBaseUrl: string,
  txId: string | null | undefined,
): string | null {
  const base = trimTrailingSlashes(explorerBaseUrl.trim());
  const id = txId?.trim();

  if (!base || !id) {
    return null;
  }

  return `${base}/tx/${id}`;
}
