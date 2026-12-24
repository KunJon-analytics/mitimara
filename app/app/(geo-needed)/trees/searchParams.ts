import * as $Enums from "@/generated/prisma/enums";
import { DEFAULT_TREES_RADIUS_KM } from "@/lib/queries/rules";
import {
  createSearchParamsCache,
  parseAsInteger,
  parseAsFloat,
  parseAsStringEnum,
  parseAsStringLiteral,
  type UrlKeys,
} from "nuqs/server";

const sortBy = ["distance", "newest", "oldest"] as const;
export type SortBy = (typeof sortBy)[number];

export const defaultRadius = DEFAULT_TREES_RADIUS_KM;

export const searchParamsParsers = {
  // Use human-readable variable names throughout your codebase
  latitude: parseAsFloat,
  longitude: parseAsFloat,
  status: parseAsStringEnum<$Enums.TreeStatus>(
    Object.values($Enums.TreeStatus)
  ),
  // Then pass it to the parser
  sortBy: parseAsStringLiteral(sortBy).withDefault("newest"),
  radius: parseAsInteger.withDefault(defaultRadius),
};

export const searchParamsUrlKeys: UrlKeys<typeof searchParamsParsers> = {
  // Remap them to read from shorter keys in the URL
  latitude: "lat",
  longitude: "lng",
  sortBy: "sort",
};

export const searchParamsCache = createSearchParamsCache(searchParamsParsers, {
  urlKeys: searchParamsUrlKeys,
});
