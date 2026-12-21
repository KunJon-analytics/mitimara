import type { Geo } from "@vercel/functions";

export const defaultLocation: Geo = {
  city: "New York",
  country: "US",
  flag: "🇺🇸",
  countryRegion: "NY",
  region: "iad1",
  latitude: "40.7128",
  longitude: "-74.0060",
  postalCode: "10001",
};

export const defaultUserLocation = {
  latitude: parseFloat(defaultLocation.latitude as string),
  longitude: parseFloat(defaultLocation.longitude as string),
};

const strictDecimalPattern = /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)$/;

function parseBoundedCoordinate(
  raw: string | null | undefined,
  min: number,
  max: number,
): number | null {
  if (typeof raw !== "string") {
    return null;
  }

  const trimmed = raw.trim();
  if (trimmed.length === 0 || !strictDecimalPattern.test(trimmed)) {
    return null;
  }

  const value = Number(trimmed);
  if (!Number.isFinite(value) || value < min || value > max) {
    return null;
  }

  return value;
}

export function parseLatitude(
  raw: string | null | undefined,
): number | null {
  return parseBoundedCoordinate(raw, -90, 90);
}

export function parseLongitude(
  raw: string | null | undefined,
): number | null {
  return parseBoundedCoordinate(raw, -180, 180);
}

export function parseCoordinates(
  rawLatitude: string | null | undefined,
  rawLongitude: string | null | undefined,
): { latitude: number; longitude: number } | null {
  const latitude = parseLatitude(rawLatitude);
  const longitude = parseLongitude(rawLongitude);

  if (latitude === null || longitude === null) {
    return null;
  }

  return { latitude, longitude };
}
