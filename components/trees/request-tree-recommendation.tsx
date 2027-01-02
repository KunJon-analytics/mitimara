"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { useQueryClient } from "@tanstack/react-query";
import { Crosshair, Leaf, MapPin, Sparkles } from "lucide-react";
import { toast } from "sonner";

import { recommendTree } from "@/actions/tree/recommend-tree";
import { RewardedFreeAiRecBoost } from "@/components/ads/rewarded-ad-card";
import { LoadingAnimation } from "@/components/common/loading-animation";
import Subscribe from "@/components/payments/subscribe";
import { useOptionalLocation } from "@/components/providers/location-provider";
import useCurrentSession from "@/components/providers/session-provider";
import { Button, type ButtonProps } from "@/components/ui/button";
import {
  Credenza,
  CredenzaBody,
  CredenzaClose,
  CredenzaContent,
  CredenzaDescription,
  CredenzaFooter,
  CredenzaHeader,
  CredenzaTitle,
  CredenzaTrigger,
} from "@/components/ui/credenza";
import { Input } from "@/components/ui/input";
import {
  operationalPointsConfig,
  subscriptionConfig,
  TREE_RECOMMENDATION_COST,
} from "@/config/rules";
import useProfile from "@/hooks/queries/use-profile";
import { isActiveSupporter } from "@/lib/app/status-mappers";
import { cn } from "@/lib/utils";

type Coordinates = {
  latitude: number;
  longitude: number;
};

type RequestTreeRecommendationProps = {
  buttonLabel?: string;
  buttonVariant?: ButtonProps["variant"];
  buttonSize?: ButtonProps["size"];
  className?: string;
  initialCoordinates?: Coordinates | null;
  redirectToRecommendations?: boolean;
};

export function createClientRequestId(): string {
  if (
    typeof crypto !== "undefined" &&
    typeof crypto.randomUUID === "function"
  ) {
    return crypto.randomUUID();
  }

  if (
    typeof crypto !== "undefined" &&
    typeof crypto.getRandomValues === "function"
  ) {
    const bytes = new Uint8Array(16);
    crypto.getRandomValues(bytes);
    bytes[6] = (bytes[6] & 0x0f) | 0x40;
    bytes[8] = (bytes[8] & 0x3f) | 0x80;
    const hex = Array.from(bytes, (byte) =>
      byte.toString(16).padStart(2, "0"),
    ).join("");
    return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
  }

  return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (char) => {
    const random = (Math.random() * 16) | 0;
    const value = char === "x" ? random : (random & 0x3) | 0x8;
    return value.toString(16);
  });
}

function parseStrictNumber(raw: string): number {
  const trimmed = raw.trim();
  if (trimmed.length === 0) return Number.NaN;
  return Number(trimmed);
}

function isValidCoordinates(latitude: number, longitude: number): boolean {
  return (
    Number.isFinite(latitude) &&
    Number.isFinite(longitude) &&
    latitude >= -90 &&
    latitude <= 90 &&
    longitude >= -180 &&
    longitude <= 180
  );
}

export function RequestTreeRecommendation({
  buttonLabel = "Request Recommendation",
  buttonVariant = "default",
  buttonSize = "default",
  className,
  initialCoordinates = null,
  redirectToRecommendations = false,
}: RequestTreeRecommendationProps) {
  const { session, accessToken } = useCurrentSession();
  const { data, isLoading: isProfileLoading } = useProfile();
  const locationContext = useOptionalLocation();
  const router = useRouter();
  const queryClient = useQueryClient();

  const providerLatitude = locationContext?.state.latitude ?? null;
  const providerLongitude = locationContext?.state.longitude ?? null;
  const hasProviderCoordinates =
    providerLatitude !== null && providerLongitude !== null;

  const [open, setOpen] = useState(false);
  const [mode, setMode] = useState<"gps" | "coordinates">(
    initialCoordinates ? "coordinates" : "gps",
  );
  const [gpsCoordinates, setGpsCoordinates] = useState<Coordinates | null>(null);
  const [gpsStatus, setGpsStatus] = useState<
    "idle" | "locating" | "located" | "error"
  >("idle");
  const [gpsError, setGpsError] = useState<string | null>(null);
  const [manualLatitude, setManualLatitude] = useState<string>(
    initialCoordinates ? String(initialCoordinates.latitude) : "",
  );
  const [manualLongitude, setManualLongitude] = useState<string>(
    initialCoordinates ? String(initialCoordinates.longitude) : "",
  );
  const [isPending, startTransition] = useTransition();
  const requestIdRef = useRef<string | null>(null);

  function handleOpenChange(nextOpen: boolean) {
    setOpen(nextOpen);
    if (nextOpen) {
      requestIdRef.current = createClientRequestId();
      if (initialCoordinates) {
        setMode("coordinates");
        setManualLatitude(String(initialCoordinates.latitude));
        setManualLongitude(String(initialCoordinates.longitude));
      } else if (hasProviderCoordinates) {
        setMode("gps");
        setManualLatitude(String(providerLatitude));
        setManualLongitude(String(providerLongitude));
      }
      return;
    }
    setGpsStatus(gpsCoordinates ? "located" : "idle");
    setGpsError(null);
  }

  const supporterActive = isActiveSupporter(data?.supporterUntil);
  const freeRecs = supporterActive ? (data?.freeAiRecsRemaining ?? 0) : 0;
  const usesFreeRec = freeRecs > 0;
  const points = data?.points ?? 0;
  const canRequest = usesFreeRec || points >= TREE_RECOMMENDATION_COST;

  const gpsCoords: Coordinates | null = hasProviderCoordinates
    ? {
        latitude: providerLatitude as number,
        longitude: providerLongitude as number,
      }
    : gpsCoordinates;

  const parsedLatitude = parseStrictNumber(manualLatitude);
  const parsedLongitude = parseStrictNumber(manualLongitude);
  const manualCoordinatesValid = isValidCoordinates(
    parsedLatitude,
    parsedLongitude,
  );

  const selectedCoordinates: Coordinates | null =
    mode === "gps"
      ? gpsCoords && isValidCoordinates(gpsCoords.latitude, gpsCoords.longitude)
        ? gpsCoords
        : null
      : manualCoordinatesValid
        ? { latitude: parsedLatitude, longitude: parsedLongitude }
        : null;

  const selectedCoordinatesKey = selectedCoordinates
    ? `${selectedCoordinates.latitude},${selectedCoordinates.longitude}`
    : null;

  useEffect(() => {
    if (!open) {
      return;
    }
    requestIdRef.current = createClientRequestId();
  }, [open, mode, selectedCoordinatesKey]);

  function requestGpsLocation() {
    if (
      typeof navigator === "undefined" ||
      !navigator.geolocation ||
      typeof navigator.geolocation.getCurrentPosition !== "function"
    ) {
      setGpsStatus("error");
      setGpsError("Location is not supported in this browser.");
      return;
    }

    setGpsStatus("locating");
    setGpsError(null);
    navigator.geolocation.getCurrentPosition(
      (position) => {
        const next = {
          latitude: position.coords.latitude,
          longitude: position.coords.longitude,
        };
        setGpsCoordinates(next);
        setGpsStatus("located");
        setManualLatitude(String(next.latitude));
        setManualLongitude(String(next.longitude));
      },
      (error) => {
        setGpsStatus("error");
        setGpsError(
          error.message ||
            "Unable to read your location. Enter coordinates manually.",
        );
      },
      { enableHighAccuracy: false, timeout: 10_000, maximumAge: 300_000 },
    );
  }

  function requestRecommendation() {
    if (!selectedCoordinates) {
      toast.error(
        mode === "gps"
          ? "Location unavailable. Use My GPS or enter coordinates."
          : "Enter a valid latitude (-90 to 90) and longitude (-180 to 180).",
      );
      return;
    }
    if (!canRequest) {
      toast.error(
        `You need ${TREE_RECOMMENDATION_COST} Ecosystem Points or an active Supporter free AI recommendation.`,
      );
      return;
    }

    const target = selectedCoordinates;
    const requestId =
      requestIdRef.current ?? (requestIdRef.current = createClientRequestId());

    startTransition(async () => {
      try {
        const response = await recommendTree({
          latitude: target.latitude,
          longitude: target.longitude,
          accessToken,
          requestId,
        });

        // Rotate only after a definitive server response. A thrown network
        // timeout keeps the same key so a manual retry cannot double-charge.
        requestIdRef.current = createClientRequestId();

        if (response.success) {
          toast.success("Tree Recommendation requested", {
            description: redirectToRecommendations
              ? "Generating your guide now. Watch the Tree Recommendations page for updates."
              : "Generating your guide now. This page checks for updates automatically.",
          });
          queryClient.invalidateQueries({
            queryKey: ["profile", session.id],
          });
          queryClient.invalidateQueries({
            queryKey: ["epoch-rewards", session.id],
          });
          setOpen(false);
          if (redirectToRecommendations) {
            router.push("/app/my-recommendations");
          }
        } else {
          toast.error(
            response.error || "Failed to request Tree Recommendation",
          );
        }
      } catch {
        toast.error("Network error. Please try again.");
      }
    });
  }

  if (!session.isLoggedIn) {
    return null;
  }

  const shortfall = Math.max(0, TREE_RECOMMENDATION_COST - points);
  const subscribeDescription =
    shortfall > 0
      ? `You need ${TREE_RECOMMENDATION_COST} Ecosystem Points for a Tree Recommendation and currently have ${points}. Subscribe with ${subscriptionConfig.fee} Pi for +${subscriptionConfig.userPointsPerPi} operational points, ${operationalPointsConfig.supporterDurationDays} days of Supporter status, and ${operationalPointsConfig.supporterFreeAiRecs} free AI Tree Recommendations.`
      : `Subscribe with ${subscriptionConfig.fee} Pi for +${subscriptionConfig.userPointsPerPi} operational points, ${operationalPointsConfig.supporterDurationDays} days of Supporter status, and ${operationalPointsConfig.supporterFreeAiRecs} free AI Tree Recommendations.`;

  return (
    <Credenza open={open} onOpenChange={handleOpenChange}>
      <CredenzaTrigger asChild>
        <Button
          type="button"
          variant={buttonVariant}
          size={buttonSize}
          className={cn("min-h-11", className)}
        >
          <Sparkles className="size-4" aria-hidden="true" />
          {buttonLabel}
        </Button>
      </CredenzaTrigger>
      <CredenzaContent>
        <CredenzaHeader>
          <CredenzaTitle>Request a Tree Recommendation</CredenzaTitle>
          <CredenzaDescription>
            Get a Tree species recommendation for a planting site based on
            your planting coordinates and regional climate.
          </CredenzaDescription>
        </CredenzaHeader>

        <CredenzaBody className="flex flex-col gap-4">
          <div
            role="group"
            aria-label="Location source"
            className="grid grid-cols-2 gap-2"
          >
            <Button
              type="button"
              variant={mode === "gps" ? "default" : "outline"}
              className="min-h-11"
              aria-pressed={mode === "gps"}
              onClick={() => setMode("gps")}
            >
              <Crosshair className="size-4" aria-hidden="true" />
              Use My GPS
            </Button>
            <Button
              type="button"
              variant={mode === "coordinates" ? "default" : "outline"}
              className="min-h-11"
              aria-pressed={mode === "coordinates"}
              onClick={() => setMode("coordinates")}
            >
              <MapPin className="size-4" aria-hidden="true" />
              Enter Coordinates
            </Button>
          </div>

          {mode === "gps" ? (
            <div className="flex flex-col gap-3 rounded-lg border border-border bg-muted/40 p-3">
              {gpsCoords ? (
                <div className="flex flex-col gap-1">
                  <p className="font-sans text-xs font-medium text-muted-foreground">
                    Current location
                  </p>
                  <p className="font-mono text-sm tabular-nums text-foreground">
                    {gpsCoords.latitude.toFixed(6)},{" "}
                    {gpsCoords.longitude.toFixed(6)}
                  </p>
                </div>
              ) : gpsStatus === "locating" ? (
                <div
                  role="status"
                  className="flex items-center gap-2 text-sm text-muted-foreground"
                >
                  <LoadingAnimation />
                  Reading your GPS location...
                </div>
              ) : (
                <div className="flex flex-col gap-3">
                  {gpsStatus === "error" ? (
                    <p
                      role="alert"
                      className="rounded-lg border border-destructive/35 bg-destructive/10 px-3 py-2 text-xs leading-relaxed text-foreground"
                    >
                      {gpsError ??
                        "Unable to read your location. Try again or enter coordinates manually."}
                    </p>
                  ) : (
                    <p className="text-sm leading-relaxed text-muted-foreground">
                      We use your device GPS to pick the planting site. You can
                      also enter coordinates manually.
                    </p>
                  )}
                  <Button
                    type="button"
                    variant="outline"
                    className="min-h-11 w-full"
                    onClick={requestGpsLocation}
                  >
                    <Crosshair className="size-4" aria-hidden="true" />
                    {gpsStatus === "error" ? "Retry GPS" : "Locate Me"}
                  </Button>
                </div>
              )}
            </div>
          ) : (
            <div className="flex flex-col gap-3 rounded-lg border border-border bg-muted/40 p-3">
              <p className="text-sm leading-relaxed text-muted-foreground">
                Request recommendations for any target planting site, even on a
                desktop without GPS.
              </p>
              <div className="grid gap-3 sm:grid-cols-2">
                <label className="flex flex-col gap-1.5 text-sm">
                  <span className="block font-medium text-foreground">
                    Latitude (-90 to 90)
                  </span>
                  <Input
                    type="number"
                    inputMode="decimal"
                    min={-90}
                    max={90}
                    step="any"
                    value={manualLatitude}
                    onChange={(event) => setManualLatitude(event.target.value)}
                    placeholder="e.g. -1.2921"
                    className="min-h-11 tabular-nums"
                  />
                </label>
                <label className="flex flex-col gap-1.5 text-sm">
                  <span className="block font-medium text-foreground">
                    Longitude (-180 to 180)
                  </span>
                  <Input
                    type="number"
                    inputMode="decimal"
                    min={-180}
                    max={180}
                    step="any"
                    value={manualLongitude}
                    onChange={(event) => setManualLongitude(event.target.value)}
                    placeholder="e.g. 36.8219"
                    className="min-h-11 tabular-nums"
                  />
                </label>
              </div>
              {manualLatitude || manualLongitude ? (
                !manualCoordinatesValid ? (
                  <p
                    role="alert"
                    className="text-xs leading-relaxed text-destructive"
                  >
                    Enter a latitude between -90 and 90 and a longitude between
                    -180 and 180.
                  </p>
                ) : null
              ) : null}
            </div>
          )}

          <dl className="grid grid-cols-2 gap-2">
            <div className="rounded-lg border border-border bg-muted/40 p-3">
              <dt className="font-sans text-xs font-medium text-muted-foreground">
                Cost
              </dt>
              <dd className="mt-1 font-sans text-base font-semibold leading-none text-foreground tabular-nums">
                {usesFreeRec
                  ? "Free (Supporter perk)"
                  : `${TREE_RECOMMENDATION_COST} Ecosystem Points`}
              </dd>
            </div>
            <div className="rounded-lg border border-border bg-muted/40 p-3">
              <dt className="font-sans text-xs font-medium text-muted-foreground">
                {usesFreeRec ? "Free AI recs left" : "Balance"}
              </dt>
              <dd
                className={`mt-1 font-sans text-base font-semibold leading-none tabular-nums ${
                  canRequest ? "text-success" : "text-destructive"
                }`}
              >
                {usesFreeRec ? `${freeRecs}` : `${points} pts`}
              </dd>
            </div>
          </dl>

          {!usesFreeRec && !isProfileLoading && !canRequest ? (
            <div className="flex flex-col gap-3">
              <p
                role="status"
                className="rounded-lg border border-warning/40 bg-warning/10 px-3 py-2 text-xs leading-relaxed text-foreground"
              >
                You need {shortfall} more Ecosystem Points to request a Tree
                Recommendation.
              </p>
              <RewardedFreeAiRecBoost />
            </div>
          ) : null}
        </CredenzaBody>

        <CredenzaFooter>
          {isProfileLoading ? (
            <Button type="button" disabled>
              <LoadingAnimation />
              Checking balance...
            </Button>
          ) : canRequest ? (
            <Button
              type="button"
              onClick={requestRecommendation}
              disabled={isPending || !selectedCoordinates}
            >
              {isPending ? (
                <>
                  <LoadingAnimation />
                  Requesting...
                </>
              ) : (
                <>
                  <Leaf className="size-4" aria-hidden="true" />
                  Request Tree Recommendation
                </>
              )}
            </Button>
          ) : (
            <Subscribe
              buttonText="Subscribe for Ecosystem Points"
              modalDescription={subscribeDescription}
            />
          )}

          <CredenzaClose asChild>
            <Button variant="outline" type="button">
              Cancel
            </Button>
          </CredenzaClose>
        </CredenzaFooter>
      </CredenzaContent>
    </Credenza>
  );
}

export default RequestTreeRecommendation;
