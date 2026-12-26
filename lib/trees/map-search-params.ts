import {
  createSearchParamsCache,
  parseAsFloat,
  parseAsInteger,
  parseAsStringEnum,
  parseAsStringLiteral,
  type UrlKeys,
} from "nuqs/server";

import * as $Enums from "@/generated/prisma/enums";
import { DEFAULT_TREES_RADIUS_KM } from "@/lib/queries/rules";

const sortBy = ["distance", "newest", "oldest"] as const;
export type SortBy = (typeof sortBy)[number];

export const defaultRadius = DEFAULT_TREES_RADIUS_KM;

export const searchParamsParsers = {
  latitude: parseAsFloat,
  longitude: parseAsFloat,
  status: parseAsStringEnum<$Enums.TreeStatus>(
    Object.values($Enums.TreeStatus),
  ),
  sortBy: parseAsStringLiteral(sortBy).withDefault("newest"),
  radius: parseAsInteger.withDefault(defaultRadius),
};

export const searchParamsUrlKeys: UrlKeys<typeof searchParamsParsers> = {
  latitude: "lat",
  longitude: "lng",
  sortBy: "sort",
};

export const searchParamsCache = createSearchParamsCache(searchParamsParsers, {
  urlKeys: searchParamsUrlKeys,
});
