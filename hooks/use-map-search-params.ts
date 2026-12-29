"use client";

import { useQueryStates } from "nuqs";
import { useTransition } from "react";

import {
  searchParamsParsers,
  searchParamsUrlKeys,
} from "@/lib/trees/map-search-params";

type UseMapSearchParamsOptions = {
  shallow?: boolean;
};

export function useMapSearchParams(options: UseMapSearchParamsOptions = {}) {
  const { shallow = false } = options;
  const [isLoading, startTransition] = useTransition();

  const [searchParams, updateSearchParams] = useQueryStates(
    searchParamsParsers,
    {
      shallow,
      urlKeys: searchParamsUrlKeys,
      startTransition,
    },
  );

  return { searchParams, updateSearchParams, isLoading };
}
