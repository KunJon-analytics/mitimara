import { calculateDistance } from "@/lib/utils";

export const RECOMMENDATION_SITE_MISMATCH_KM = 10;
const MAX_SPECIES_LENGTH = 120;
const MAX_LATITUDE_ABS = 90;
const MAX_LONGITUDE_ABS = 180;

export type RecommendedCoordinates = {
  latitude: number;
  longitude: number;
};

type SearchParamValue = string | string[] | undefined;

type PlantTreeSearchParams = {
  species?: string | string[];
  lat?: string | string[];
  lng?: string | string[];
};

type PlantTreeRecommendationParams = {
  initialSpecies?: string;
  recommendedCoordinates?: RecommendedCoordinates;
};

function coordinatesInBounds(
  latitude: number,
  longitude: number,
): boolean {
  return (
    Number.isFinite(latitude) &&
    Number.isFinite(longitude) &&
    latitude >= -MAX_LATITUDE_ABS &&
    latitude <= MAX_LATITUDE_ABS &&
    longitude >= -MAX_LONGITUDE_ABS &&
    longitude <= MAX_LONGITUDE_ABS
  );
}

function firstParam(value: SearchParamValue): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}

function parseCoordinateParam(
  value: SearchParamValue,
  maxAbs: number,
): number | null {
  const raw = firstParam(value);
  if (typeof raw !== "string") {
    return null;
  }

  const trimmed = raw.trim();
  if (trimmed.length === 0) {
    return null;
  }

  const parsed = Number(trimmed);
  if (!Number.isFinite(parsed) || parsed < -maxAbs || parsed > maxAbs) {
    return null;
  }

  return parsed;
}

export function buildPlantTreeRecommendationHref({
  species,
  latitude,
  longitude,
}: {
  species?: string | null;
  latitude?: number | null;
  longitude?: number | null;
}): string {
  const params = new URLSearchParams();

  const trimmedSpecies = typeof species === "string" ? species.trim() : "";
  if (trimmedSpecies.length > 0) {
    params.set("species", trimmedSpecies.slice(0, MAX_SPECIES_LENGTH));
  }

  if (
    typeof latitude === "number" &&
    typeof longitude === "number" &&
    coordinatesInBounds(latitude, longitude)
  ) {
    params.set("lat", latitude.toFixed(6));
    params.set("lng", longitude.toFixed(6));
  }

  const query = params.toString();
  return query.length > 0 ? `/app/plant-tree?${query}` : "/app/plant-tree";
}

export function parsePlantTreeRecommendationParams(
  searchParams: PlantTreeSearchParams,
): PlantTreeRecommendationParams {
  const result: PlantTreeRecommendationParams = {};

  const rawSpecies = firstParam(searchParams.species);
  const initialSpecies = rawSpecies?.trim().slice(0, MAX_SPECIES_LENGTH);
  if (initialSpecies) {
    result.initialSpecies = initialSpecies;
  }

  const latitude = parseCoordinateParam(
    searchParams.lat,
    MAX_LATITUDE_ABS,
  );
  const longitude = parseCoordinateParam(
    searchParams.lng,
    MAX_LONGITUDE_ABS,
  );
  if (latitude !== null && longitude !== null) {
    result.recommendedCoordinates = { latitude, longitude };
  }

  return result;
}

export function evaluateRecommendedSiteMismatch({
  recommended,
  current,
  thresholdKm = RECOMMENDATION_SITE_MISMATCH_KM,
}: {
  recommended: RecommendedCoordinates;
  current: RecommendedCoordinates;
  thresholdKm?: number;
}): { distanceKm: number; isMismatch: boolean } {
  const distanceKm = calculateDistance(
    recommended.latitude,
    recommended.longitude,
    current.latitude,
    current.longitude,
  );

  return {
    distanceKm,
    isMismatch: distanceKm > thresholdKm,
  };
}
