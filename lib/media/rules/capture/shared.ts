import { isPlainRecord } from "@/lib/shared/guards";

export type ExifScope = Readonly<Record<string, unknown>>;

export const EXIF_DATE_KEYS = [
  "DateTimeOriginal",
  "DateTimeDigitized",
  "DateTime",
  "CreateDate",
] as const;

export const EXIF_LATITUDE_KEYS = [
  "GPSLatitude",
  "latitude",
  "lat",
] as const;

export const EXIF_LONGITUDE_KEYS = [
  "GPSLongitude",
  "longitude",
  "lng",
  "lon",
] as const;

export function collectExifScopes(metadata: ExifScope): ExifScope[] {
  const scopes: ExifScope[] = [];

  const pushIfRecord = (value: unknown): void => {
    if (isPlainRecord(value)) {
      scopes.push(value);
    }
  };

  for (const [key, value] of Object.entries(metadata)) {
    const lower = key.toLowerCase();
    if (lower === "exif" || lower === "image_metadata" || lower === "gps") {
      pushIfRecord(value);
    }
  }

  for (const scope of [...scopes]) {
    for (const [key, value] of Object.entries(scope)) {
      const lower = key.toLowerCase();
      if (lower === "exif" || lower === "gps") {
        pushIfRecord(value);
      }
    }
  }

  scopes.push(metadata);
  return scopes;
}

function getField(scope: ExifScope, key: string): unknown {
  const target = key.toLowerCase();
  for (const [candidate, value] of Object.entries(scope)) {
    if (candidate.toLowerCase() === target) {
      return value;
    }
  }
  return undefined;
}

export function findField(
  scopes: readonly ExifScope[],
  keys: readonly string[],
): unknown {
  for (const key of keys) {
    for (const scope of scopes) {
      const value = getField(scope, key);
      if (value !== undefined) {
        return value;
      }
    }
  }
  return undefined;
}

export function isPresent(value: unknown): boolean {
  if (value === undefined || value === null) {
    return false;
  }
  if (typeof value === "string") {
    return value.trim().length > 0;
  }
  if (Array.isArray(value)) {
    return value.length > 0;
  }
  return true;
}
