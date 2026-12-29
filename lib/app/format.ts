import { format } from "date-fns";

export type DateInput = Date | string | null | undefined;

function toValidDate(value: DateInput): Date | null {
  if (value === null || value === undefined) return null;
  const date = value instanceof Date ? value : new Date(value);
  return Number.isFinite(date.getTime()) ? date : null;
}

type FormatDateOptions = {
  pattern?: string;
  fallback?: string | null;
  locale?: boolean;
};

export function formatDate(
  value: DateInput,
  options: FormatDateOptions = {},
): string | null {
  const date = toValidDate(value);
  if (!date) return options.fallback ?? null;
  if (options.locale) {
    return date.toLocaleDateString();
  }
  return format(date, options.pattern ?? "MMM d, yyyy");
}

type FormatDateTimeOptions = {
  pattern?: string;
  fallback?: string | null;
  locale?: boolean;
};

export function formatDateTime(
  value: DateInput,
  options: FormatDateTimeOptions = {},
): string | null {
  const date = toValidDate(value);
  if (!date) return options.fallback ?? null;
  if (options.locale) {
    return date.toLocaleString([], {
      month: "short",
      day: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    });
  }
  return format(date, options.pattern ?? "PPP p");
}

export function formatPi(value: number): string {
  if (!Number.isFinite(value)) return "0";
  return String(Math.round(value * 1e7) / 1e7);
}
