"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Eye, EyeOff } from "lucide-react";
import { toast } from "sonner";

import { updateTreeLocationPrivacy } from "@/actions/tree/update-tree-location-privacy";
import { InfoPopover } from "@/components/app/info-surface";
import { DynamicTreeMap } from "@/components/map/dynamic-maps";
import useCurrentSession from "@/components/providers/session-provider";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";

export type TreeLocationCardProps = {
  treeId: string;
  planterId: string;
  latitude: number;
  longitude: number;
  h3Res9: string;
  zoneCode: string;
  isPublicExactPin: boolean;
  publicHexBoundary: [number, number][];
};

type ExactLocationData = {
  latitude: number;
  longitude: number;
  h3Res9: string | null;
  isPublicExactPin: boolean;
};

export function TreeLocationCard({
  treeId,
  planterId,
  latitude,
  longitude,
  h3Res9,
  zoneCode,
  isPublicExactPin: publicIsPublicExactPin,
  publicHexBoundary,
}: TreeLocationCardProps) {
  const router = useRouter();
  const { session, accessToken } = useCurrentSession();
  const [isPublicExactPin, setIsPublicExactPin] = useState(
    publicIsPublicExactPin,
  );
  const [isToggling, setIsToggling] = useState(false);
  const [exactState, setExactState] = useState<{
    treeId: string;
    data: ExactLocationData | null;
    failed: boolean;
  }>({ treeId: "", data: null, failed: false });
  const [exactRetryKey, setExactRetryKey] = useState(0);

  const isOwnerOrAdmin = Boolean(
    session.isLoggedIn && (session.id === planterId || session.isAdmin),
  );
  const exactLocation =
    isOwnerOrAdmin && exactState.treeId === treeId ? exactState.data : null;
  const isExactLoading = isOwnerOrAdmin && exactState.treeId !== treeId;
  const isExactError =
    isOwnerOrAdmin && exactState.treeId === treeId && exactState.failed;

  useEffect(() => {
    if (!isOwnerOrAdmin || !accessToken) return;

    let cancelled = false;
    const controller = new AbortController();

    void fetch(`/api/trees/${treeId}/exact-location`, {
      headers: { Authorization: `Bearer ${accessToken}` },
      signal: controller.signal,
    })
      .then(async (response) => {
        if (!response.ok) return null;
        return (await response.json()) as ExactLocationData;
      })
      .then((data) => {
        if (cancelled) return;
        if (
          !data ||
          !Number.isFinite(data.latitude) ||
          !Number.isFinite(data.longitude)
        ) {
          setExactState({ treeId, data: null, failed: true });
          return;
        }
        setExactState({ treeId, data, failed: false });
      })
      .catch(() => {
        if (!cancelled) {
          setExactState({ treeId, data: null, failed: true });
        }
      });

    return () => {
      cancelled = true;
      controller.abort();
    };
  }, [accessToken, exactRetryKey, isOwnerOrAdmin, treeId]);

  async function handleToggle() {
    const previous = isPublicExactPin;
    const next = !previous;
    setIsPublicExactPin(next);
    setIsToggling(true);

    try {
      const result = await updateTreeLocationPrivacy({
        accessToken,
        treeId,
        isPublicExactPin: next,
      });
      if (!result.success) {
        setIsPublicExactPin(previous);
        toast.error(result.error || "Could not update location privacy.");
        return;
      }
      const persisted = result.isPublicExactPin ?? next;
      setIsPublicExactPin(persisted);
      toast.success(
        persisted
          ? "Exact pin is now public."
          : "Location shielded to an approximate zone.",
      );
      router.refresh();
    } catch {
      setIsPublicExactPin(previous);
      toast.error("Could not update location privacy. Please try again.");
    } finally {
      setIsToggling(false);
    }
  }

  const showExactLocation = isOwnerOrAdmin && exactLocation !== null;
  const mapLatitude = showExactLocation
    ? exactLocation.latitude
    : latitude;
  const mapLongitude = showExactLocation
    ? exactLocation.longitude
    : longitude;
  const displayLatitude = mapLatitude;
  const displayLongitude = mapLongitude;
  const mapShowsExactPin = showExactLocation || isPublicExactPin;

  return (
    <Card className="flex h-full flex-col">
      <CardHeader>
        <div className="flex flex-wrap items-center gap-2">
          <CardTitle className="font-sans text-xl font-bold leading-none tracking-[-0.015em] text-card-foreground">
            Location
          </CardTitle>
          <InfoPopover
            label="How Tree location privacy works"
            title="Location privacy"
            align="start"
          >
            <p>
              Private planting locations stay shielded to an approximate ~200 m
              zone on public pages. Nearby verifiers still confirm the exact
              planting spot.
            </p>
            <p>
              If you publish the exact pin, your exact planting spot is visible
              on public maps, pages, and previews.
            </p>
          </InfoPopover>
        </div>
        <CardDescription>Where this Tree was planted.</CardDescription>
      </CardHeader>
      <CardContent className="flex flex-1 flex-col gap-4">
        <div className="flex flex-wrap items-center gap-2">
          {isPublicExactPin ? (
            <Badge variant="success">Public exact pin</Badge>
          ) : (
            <Badge variant="neutral">Approximate neighborhood zone</Badge>
          )}
          {!isPublicExactPin ? (
            <span
              className="font-mono text-xs tabular-nums text-muted-foreground"
              aria-label={`Neighborhood zone code: ${h3Res9}`}
            >
              {zoneCode}
            </span>
          ) : null}
        </div>

        <div className="h-72 w-full overflow-hidden rounded-xl border border-border sm:h-80">
          <DynamicTreeMap
            latitude={mapLatitude}
            longitude={mapLongitude}
            isPublicExactPin={mapShowsExactPin}
            hexBoundary={mapShowsExactPin ? undefined : publicHexBoundary}
          />
        </div>

        {isPublicExactPin ? (
          <dl className="rounded-lg border border-border bg-background px-3 py-2.5">
            <dt className="font-sans text-xs font-bold text-muted-foreground">
              Exact public coordinates
            </dt>
            <dd className="mt-1 font-mono text-sm tabular-nums text-foreground">
              {displayLatitude.toFixed(6)}, {displayLongitude.toFixed(6)}
            </dd>
          </dl>
        ) : showExactLocation ? (
          <dl className="rounded-lg border border-border bg-background px-3 py-2.5">
            <dt className="font-sans text-xs font-bold text-muted-foreground">
              Exact coordinates (only visible to you and Admin)
            </dt>
            <dd className="mt-1 font-mono text-sm tabular-nums text-foreground">
              {exactLocation.latitude.toFixed(6)},{" "}
              {exactLocation.longitude.toFixed(6)}
            </dd>
          </dl>
        ) : (
          <dl className="rounded-lg border border-border bg-background px-3 py-2.5">
            <dt className="font-sans text-xs font-bold text-muted-foreground">
              Approximate neighborhood zone
            </dt>
            <dd className="mt-1 font-mono text-sm tabular-nums text-foreground">
              {zoneCode}
            </dd>
          </dl>
        )}

        {isOwnerOrAdmin ? (
          <div className="flex flex-col gap-2 border-t border-border pt-4">
            <Button
              type="button"
              variant="outline"
              className="min-h-11 w-full sm:w-auto"
              onClick={() => {
                void handleToggle();
              }}
              disabled={isToggling}
            >
              {isPublicExactPin ? (
                <EyeOff aria-hidden="true" />
              ) : (
                <Eye aria-hidden="true" />
              )}
              {isPublicExactPin
                ? "Shield exact pin to ~200 m zone"
                : "Publish exact pin publicly"}
            </Button>
            {!isPublicExactPin && isExactLoading ? (
              <p role="status" className="text-xs text-muted-foreground">
                Loading exact planting spot...
              </p>
            ) : null}
            {!isPublicExactPin && isExactError ? (
              <div
                role="alert"
                className="flex flex-col gap-2 rounded-lg border border-destructive/40 bg-destructive/10 p-3"
              >
                <p className="text-xs leading-relaxed text-foreground">
                  Could not load your exact planting spot — showing the
                  approximate zone.
                </p>
                <Button
                  type="button"
                  variant="outline"
                  className="min-h-11 w-full sm:w-auto"
                  onClick={() => {
                    setExactState({ treeId: "", data: null, failed: false });
                    setExactRetryKey((key) => key + 1);
                  }}
                >
                  Retry
                </Button>
              </div>
            ) : null}
          </div>
        ) : null}
      </CardContent>
    </Card>
  );
}

export default TreeLocationCard;
