import {
  createSearchParamsCache,
  parseAsFloat,
  parseAsInteger,
  parseAsString,
  parseAsStringLiteral,
  type UrlKeys,
} from "nuqs/server";

import { DEFAULT_TREES_RADIUS_KM } from "@/lib/queries/rules";

const sortBy = ["distance", "newest", "oldest"] as const;
export type SortBy = (typeof sortBy)[number];

const publicTreeStatuses = ["VERIFYING", "MATURED"] as const;
export type PublicTreeStatusFilter = (typeof publicTreeStatuses)[number];

export const defaultRadius = DEFAULT_TREES_RADIUS_KM;

export const searchParamsParsers = {
  latitude: parseAsFloat,
  longitude: parseAsFloat,
  status: parseAsStringLiteral(publicTreeStatuses),
  sortBy: parseAsStringLiteral(sortBy).withDefault("newest"),
  radius: parseAsInteger.withDefault(defaultRadius),
  query: parseAsString.withDefault(""),
};

export const searchParamsUrlKeys: UrlKeys<typeof searchParamsParsers> = {
  latitude: "lat",
  longitude: "lng",
  sortBy: "sort",
  query: "q",
};

export const searchParamsCache = createSearchParamsCache(searchParamsParsers, {
  urlKeys: searchParamsUrlKeys,
});
