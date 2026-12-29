import type { ExifTimestampPrecision } from "../../types";
import {
  EXIF_DATE_KEYS,
  EXIF_LATITUDE_KEYS,
  EXIF_LONGITUDE_KEYS,
  collectExifScopes,
  findField,
  isPresent,
  type ExifScope,
} from "./shared";

export type ParsedExifTimestamp = Readonly<{
  date: Date;
  precision: Exclude<ExifTimestampPrecision, "none">;
}>;

const EXIF_DATE_OFFSET_KEYS: Readonly<
  Record<(typeof EXIF_DATE_KEYS)[number], string | null>
> = {
  DateTimeOriginal: "OffsetTimeOriginal",
  DateTimeDigitized: "OffsetTimeDigitized",
  DateTime: "OffsetTime",
  CreateDate: null,
};

const EXIF_OFFSET_FALLBACK_KEYS = [
  "OffsetTimeOriginal",
  "OffsetTimeDigitized",
  "OffsetTime",
] as const;
const EXIF_LATITUDE_REF_KEYS = ["GPSLatitudeRef"] as const;
const EXIF_LONGITUDE_REF_KEYS = ["GPSLongitudeRef"] as const;

const EXIF_DATE_PATTERN =
  /^(\d{4})[:/-](\d{2})[:/-](\d{2})[ T](\d{2}):(\d{2}):(\d{2})(?:\.(\d+))?(Z|[+-]\d{2}:?\d{2})?$/i;
const GPS_DATE_TIME_PATTERN =
  /^(\d{4})[:/-](\d{2})[:/-](\d{2})[ T](\d{2}):(\d{2}):(\d{2})(?:\.(\d+))?\s*Z?$/i;
const GPS_DATE_STAMP_PATTERN = /^(\d{4})[:/-](\d{2})[:/-](\d{2})$/;
const GPS_TIME_PATTERN =
  /^(\d{1,2}):(\d{1,2}):(\d{1,2})(?:\.(\d+))?\s*Z?$/i;
const EXPLICIT_TIMEZONE_PATTERN =
  /(?:[zZ]|[+-]\d{2}:?\d{2}|\b(?:GMT|UTC)\b)/;

function parseRationalToken(token: string): number | null {
  const trimmed = token.trim();
  if (trimmed.length === 0) {
    return null;
  }
  if (trimmed.includes("/")) {
    const parts = trimmed.split("/");
    if (parts.length !== 2) {
      return null;
    }
    const numerator = Number(parts[0]);
    const denominator = Number(parts[1]);
    if (
      !Number.isFinite(numerator) ||
      !Number.isFinite(denominator) ||
      denominator === 0
    ) {
      return null;
    }
    return numerator / denominator;
  }
  const parsed = Number(trimmed);
  return Number.isFinite(parsed) ? parsed : null;
}

type CoordinateMagnitude = Readonly<{
  magnitude: number;
  negative: boolean;
}>;

function parseDmsParts(
  parts: readonly number[],
  negative: boolean,
): CoordinateMagnitude | null {
  if (parts.length === 0 || parts.length > 3) {
    return null;
  }
  const [degrees = 0, minutes = 0, seconds = 0] = parts;
  if (
    !Number.isFinite(degrees) ||
    !Number.isFinite(minutes) ||
    !Number.isFinite(seconds)
  ) {
    return null;
  }
  if (Math.abs(minutes) >= 60 || Math.abs(seconds) >= 60) {
    return null;
  }
  return {
    magnitude:
      Math.abs(degrees) + Math.abs(minutes) / 60 + Math.abs(seconds) / 3600,
    negative: negative || degrees < 0,
  };
}

function parseCoordinateMagnitude(
  value: unknown,
): CoordinateMagnitude | null {
  if (Array.isArray(value)) {
    const parts = value.map((item) => {
      if (typeof item === "number") {
        return Number.isFinite(item) ? item : null;
      }
      if (typeof item === "string") {
        return parseRationalToken(item);
      }
      return null;
    });
    if (parts.some((part) => part === null)) {
      return null;
    }
    return parseDmsParts(parts as number[], false);
  }

  if (typeof value === "number") {
    if (!Number.isFinite(value)) {
      return null;
    }
    return { magnitude: Math.abs(value), negative: value < 0 };
  }

  if (typeof value === "string") {
    const trimmed = value.trim();
    if (trimmed.length === 0) {
      return null;
    }
    if (/[,\s]/.test(trimmed)) {
      const tokens = trimmed.split(/[,\s]+/).filter(Boolean);
      if (tokens.length > 1) {
        const parts = tokens.map(parseRationalToken);
        if (parts.some((part) => part === null)) {
          return null;
        }
        return parseDmsParts(parts as number[], false);
      }
    }
    const scalar = parseRationalToken(trimmed);
    if (scalar === null) {
      return null;
    }
    return { magnitude: Math.abs(scalar), negative: scalar < 0 };
  }

  return null;
}

function parseCoordinate(
  value: unknown,
  reference: unknown,
  axis: "lat" | "lng",
): number | null {
  const parsed = parseCoordinateMagnitude(value);
  if (!parsed) {
    return null;
  }

  let negative = parsed.negative;
  if (typeof reference === "string") {
    const ref = reference.trim().toUpperCase();
    if (axis === "lat") {
      if (ref === "S") negative = true;
      if (ref === "N") negative = false;
    } else {
      if (ref === "W") negative = true;
      if (ref === "E") negative = false;
    }
  }

  const signed = negative ? -parsed.magnitude : parsed.magnitude;
  const limit = axis === "lat" ? 90 : 180;
  if (!Number.isFinite(signed) || signed < -limit || signed > limit) {
    return null;
  }
  return signed;
}

export function parseCloudinaryExifGps(
  metadata: Readonly<Record<string, unknown>>,
): { lat: number; lng: number } | null {
  const scopes = collectExifScopes(metadata);
  const rawLat = findField(scopes, EXIF_LATITUDE_KEYS);
  const rawLng = findField(scopes, EXIF_LONGITUDE_KEYS);
  if (!isPresent(rawLat) || !isPresent(rawLng)) {
    return null;
  }

  const latRef = findField(scopes, EXIF_LATITUDE_REF_KEYS);
  const lngRef = findField(scopes, EXIF_LONGITUDE_REF_KEYS);
  const lat = parseCoordinate(rawLat, latRef, "lat");
  const lng = parseCoordinate(rawLng, lngRef, "lng");
  if (lat === null || lng === null) {
    return null;
  }
  return { lat, lng };
}

type WallClockParts = Readonly<{
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
  second: number;
  millisecond: number;
}>;

function fractionToMilliseconds(fraction: string | undefined): number {
  if (!fraction || fraction.length === 0) {
    return 0;
  }
  return Math.floor(Number(`0.${fraction}`) * 1000);
}

function parseOffsetMinutes(value: unknown): number | null {
  if (typeof value !== "string") {
    return null;
  }
  const trimmed = value.trim();
  if (trimmed.length === 0) {
    return null;
  }
  if (/^z$/i.test(trimmed) || /^(?:gmt|utc)$/i.test(trimmed)) {
    return 0;
  }
  const match = /^([+-])(\d{2}):?(\d{2})$/.exec(trimmed);
  if (!match) {
    return null;
  }
  const sign = match[1] === "-" ? -1 : 1;
  const hours = Number(match[2]);
  const minutes = Number(match[3]);
  if (
    !Number.isInteger(hours) ||
    !Number.isInteger(minutes) ||
    minutes < 0 ||
    minutes > 59
  ) {
    return null;
  }
  const totalMinutes = sign * (hours * 60 + minutes);
  if (totalMinutes < -12 * 60 || totalMinutes > 14 * 60) {
    return null;
  }
  return totalMinutes;
}

function parseWallClockParts(match: RegExpExecArray): WallClockParts | null {
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const hour = Number(match[4]);
  const minute = Number(match[5]);
  const second = Number(match[6]);
  const millisecond = fractionToMilliseconds(match[7]);
  if (
    month < 1 ||
    month > 12 ||
    day < 1 ||
    day > 31 ||
    hour < 0 ||
    hour > 23 ||
    minute < 0 ||
    minute > 59 ||
    second < 0 ||
    second > 59
  ) {
    return null;
  }
  const utc = Date.UTC(
    year,
    month - 1,
    day,
    hour,
    minute,
    second,
    millisecond,
  );
  const date = new Date(utc);
  if (
    !Number.isFinite(date.getTime()) ||
    date.getUTCFullYear() !== year ||
    date.getUTCMonth() !== month - 1 ||
    date.getUTCDate() !== day
  ) {
    return null;
  }
  return { year, month, day, hour, minute, second, millisecond };
}

function wallClockToUtcMs(parts: WallClockParts): number {
  return Date.UTC(
    parts.year,
    parts.month - 1,
    parts.day,
    parts.hour,
    parts.minute,
    parts.second,
    parts.millisecond,
  );
}

function parseAbsoluteDateValue(value: unknown): ParsedExifTimestamp | null {
  if (value instanceof Date) {
    return Number.isFinite(value.getTime())
      ? { date: new Date(value.getTime()), precision: "offset_verified" }
      : null;
  }
  if (typeof value === "number") {
    if (!Number.isFinite(value)) {
      return null;
    }
    const ms = Math.abs(value) >= 1e12 ? value : value * 1000;
    const date = new Date(ms);
    return Number.isFinite(date.getTime())
      ? { date, precision: "offset_verified" }
      : null;
  }
  return null;
}

function parseDateTagValue(
  value: unknown,
  resolveOffsetMinutes: () => number | null,
): ParsedExifTimestamp | null {
  const absolute = parseAbsoluteDateValue(value);
  if (absolute) {
    return absolute;
  }
  if (typeof value !== "string") {
    return null;
  }
  const trimmed = value.trim();
  if (trimmed.length === 0) {
    return null;
  }

  const match = EXIF_DATE_PATTERN.exec(trimmed);
  if (match) {
    const parts = parseWallClockParts(match);
    if (!parts) {
      return null;
    }
    const wallMs = wallClockToUtcMs(parts);
    const inlineOffsetToken = match[8];
    let offsetMinutes =
      inlineOffsetToken !== undefined
        ? parseOffsetMinutes(inlineOffsetToken)
        : null;
    if (offsetMinutes === null) {
      offsetMinutes = resolveOffsetMinutes();
    }
    if (offsetMinutes !== null) {
      return {
        date: new Date(wallMs - offsetMinutes * 60_000),
        precision: "offset_verified",
      };
    }
    return { date: new Date(wallMs), precision: "naive_local" };
  }

  if (EXPLICIT_TIMEZONE_PATTERN.test(trimmed)) {
    const parsed = new Date(trimmed);
    if (Number.isFinite(parsed.getTime())) {
      return { date: parsed, precision: "offset_verified" };
    }
  }
  return null;
}

function parseGpsDateTimeValue(value: unknown): Date | null {
  if (typeof value !== "string") {
    return parseAbsoluteDateValue(value)?.date ?? null;
  }
  const trimmed = value.trim();
  const match = GPS_DATE_TIME_PATTERN.exec(trimmed);
  if (!match) {
    return null;
  }
  const parts = parseWallClockParts(match);
  if (!parts) {
    return null;
  }
  return new Date(wallClockToUtcMs(parts));
}

function validateGpsTimeParts(
  hour: number,
  minute: number,
  second: number,
  millisecond: number,
): Readonly<{
  hour: number;
  minute: number;
  second: number;
  millisecond: number;
}> | null {
  if (
    !Number.isInteger(hour) ||
    hour < 0 ||
    hour > 23 ||
    !Number.isInteger(minute) ||
    minute < 0 ||
    minute > 59 ||
    !Number.isFinite(second) ||
    second < 0 ||
    second > 59 ||
    !Number.isFinite(millisecond) ||
    millisecond < 0 ||
    millisecond > 999
  ) {
    return null;
  }
  return { hour, minute, second, millisecond };
}

function parseGpsTimeValue(
  value: unknown,
):
  | Readonly<{
      hour: number;
      minute: number;
      second: number;
      millisecond: number;
    }>
  | null {
  let rawTokens: readonly unknown[];
  if (Array.isArray(value)) {
    if (value.length !== 3) {
      return null;
    }
    rawTokens = value;
  } else if (typeof value === "string") {
    const trimmed = value.trim();
    if (trimmed.length === 0) {
      return null;
    }
    const colonMatch = GPS_TIME_PATTERN.exec(trimmed);
    if (colonMatch) {
      return validateGpsTimeParts(
        Number(colonMatch[1]),
        Number(colonMatch[2]),
        Number(colonMatch[3]),
        fractionToMilliseconds(colonMatch[4]),
      );
    }
    const tokens = trimmed.split(/[,\s]+/).filter(Boolean);
    if (tokens.length !== 3) {
      return null;
    }
    rawTokens = tokens;
  } else {
    return null;
  }

  const parts = rawTokens.map((item) => {
    if (typeof item === "number") {
      return Number.isFinite(item) ? item : null;
    }
    if (typeof item === "string") {
      return parseRationalToken(item);
    }
    return null;
  });
  if (parts.some((part) => part === null)) {
    return null;
  }
  const [hour, minute, second] = parts as number[];
  if (hour === undefined || minute === undefined || second === undefined) {
    return null;
  }
  const wholeSeconds = Math.floor(second);
  const millisecond = Math.round((second - wholeSeconds) * 1000);
  return validateGpsTimeParts(hour, minute, wholeSeconds, millisecond);
}

function parseGpsDateStampValue(
  value: unknown,
): Readonly<{ year: number; month: number; day: number }> | null {
  if (typeof value !== "string") {
    return null;
  }
  const match = GPS_DATE_STAMP_PATTERN.exec(value.trim());
  if (!match) {
    return null;
  }
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (month < 1 || month > 12 || day < 1 || day > 31) {
    return null;
  }
  const date = new Date(Date.UTC(year, month - 1, day));
  if (
    !Number.isFinite(date.getTime()) ||
    date.getUTCFullYear() !== year ||
    date.getUTCMonth() !== month - 1 ||
    date.getUTCDate() !== day
  ) {
    return null;
  }
  return { year, month, day };
}

function parseGpsDateTimeParts(
  dateStamp: unknown,
  timeStamp: unknown,
): Date | null {
  const dateParts = parseGpsDateStampValue(dateStamp);
  const timeParts = parseGpsTimeValue(timeStamp);
  if (!dateParts || !timeParts) {
    return null;
  }
  const date = new Date(
    Date.UTC(
      dateParts.year,
      dateParts.month - 1,
      dateParts.day,
      timeParts.hour,
      timeParts.minute,
      timeParts.second,
      timeParts.millisecond,
    ),
  );
  return Number.isFinite(date.getTime()) ? date : null;
}

function parseGpsUtcTimestamp(
  scopes: readonly ExifScope[],
): ParsedExifTimestamp | null {
  const rawGpsDateTime = findField(scopes, ["GPSDateTime"]);
  if (isPresent(rawGpsDateTime)) {
    const date = parseGpsDateTimeValue(rawGpsDateTime);
    if (date) {
      return { date, precision: "gps_utc" };
    }
  }
  const rawGpsDate = findField(scopes, ["GPSDateStamp"]);
  const rawGpsTime = findField(scopes, ["GPSTimeStamp"]);
  if (isPresent(rawGpsDate) && isPresent(rawGpsTime)) {
    const date = parseGpsDateTimeParts(rawGpsDate, rawGpsTime);
    if (date) {
      return { date, precision: "gps_utc" };
    }
  }
  return null;
}

export function parseCloudinaryExifTimestamp(
  metadata: Readonly<Record<string, unknown>>,
): ParsedExifTimestamp | null {
  const scopes = collectExifScopes(metadata);
  let naiveCandidate: ParsedExifTimestamp | null = null;

  for (const dateKey of EXIF_DATE_KEYS) {
    const raw = findField(scopes, [dateKey]);
    if (!isPresent(raw)) {
      continue;
    }

    const pairedOffsetKey = EXIF_DATE_OFFSET_KEYS[dateKey];
    const resolveOffsetMinutes = (): number | null => {
      if (pairedOffsetKey) {
        const paired = findField(scopes, [pairedOffsetKey]);
        const pairedMinutes = parseOffsetMinutes(paired);
        if (pairedMinutes !== null) {
          return pairedMinutes;
        }
      }
      for (const offsetKey of EXIF_OFFSET_FALLBACK_KEYS) {
        const fallback = findField(scopes, [offsetKey]);
        const fallbackMinutes = parseOffsetMinutes(fallback);
        if (fallbackMinutes !== null) {
          return fallbackMinutes;
        }
      }
      return null;
    };

    const parsed = parseDateTagValue(raw, resolveOffsetMinutes);
    if (!parsed) {
      continue;
    }
    if (parsed.precision === "offset_verified") {
      return parsed;
    }
    if (naiveCandidate === null) {
      naiveCandidate = parsed;
    }
  }

  const gpsTimestamp = parseGpsUtcTimestamp(scopes);
  if (gpsTimestamp) {
    return gpsTimestamp;
  }

  return naiveCandidate;
}

export function parseCloudinaryExifDate(
  metadata: Readonly<Record<string, unknown>>,
): Date | null {
  return parseCloudinaryExifTimestamp(metadata)?.date ?? null;
}
