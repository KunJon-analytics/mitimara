"use client";

import { useSyncExternalStore } from "react";
import { useTheme } from "next-themes";

import {
  getMapOverlayColors,
  getMapStyleUrl,
  resolveMapTheme,
  type OpenFreeMapStyle,
} from "@/config/map";

const emptySubscribe = () => () => {};

export function useMapTheme(styleOverride?: OpenFreeMapStyle) {
  const { resolvedTheme } = useTheme();
  const isHydrated = useSyncExternalStore(
    emptySubscribe,
    () => true,
    () => false,
  );

  const effectiveTheme = isHydrated ? resolvedTheme : "light";
  const mapTheme = resolveMapTheme(effectiveTheme);
  const mapStyle = getMapStyleUrl(effectiveTheme, styleOverride);
  const overlayColors = getMapOverlayColors(effectiveTheme);

  return {
    isHydrated,
    mapTheme,
    mapStyle,
    overlayColors,
  };
}

export function getMapAnimationDuration(durationMs: number): number {
  if (
    typeof window !== "undefined" &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches
  ) {
    return 0;
  }

  return durationMs;
}
