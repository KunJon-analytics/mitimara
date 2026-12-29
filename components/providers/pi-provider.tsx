"use client";

import { useCallback, useEffect, useSyncExternalStore } from "react";
import Script from "next/script";

import {
  getPiSdkStatus,
  getServerPiSdkStatus,
  initializePiSdkSafely,
  markPiSdkError,
  retryLoadPiSdk,
  subscribePiSdk,
} from "@/lib/pi/sdk-store";

export function PiProvider() {
  useEffect(() => {
    if (typeof window !== "undefined" && window.Pi) {
      initializePiSdkSafely(process.env.NODE_ENV !== "production");
    }
  }, []);

  return (
    <Script
      src="https://sdk.minepi.com/pi-sdk.js"
      strategy="afterInteractive"
      onReady={() => {
        initializePiSdkSafely(process.env.NODE_ENV !== "production");
      }}
      onError={() => {
        markPiSdkError();
      }}
    />
  );
}

export function usePiSdk() {
  const status = useSyncExternalStore(
    subscribePiSdk,
    getPiSdkStatus,
    getServerPiSdkStatus,
  );

  const retryLoad = useCallback(() => {
    return retryLoadPiSdk(process.env.NODE_ENV !== "production");
  }, []);

  return {
    status,
    isReady: status === "ready",
    retryLoad,
  };
}
