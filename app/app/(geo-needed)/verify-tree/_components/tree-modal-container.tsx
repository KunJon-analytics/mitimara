"use client";

import Link from "next/link";
import { Target } from "lucide-react";

import { StatusBadge } from "@/components/app/operate-primitives";
import VideoPlayer from "@/components/common/video-player";
import useCurrentLocation from "@/components/providers/location-provider";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { treeLogicConfig, verificationV2Config } from "@/config/rules";
import {
  formatDistanceKm,
  MILESTONE_STAGE_LABELS,
} from "@/lib/app/status-mappers";
import { calculateDistance } from "@/lib/utils";
import type { NearbyTreeReturnType } from "@/lib/validations/tree";
import { MapModal } from "./map-modal";

type NearbyTree = NonNullable<NearbyTreeReturnType>;
type TreeEvidence = NearbyTree["mediaEvidence"][number];

type TreeModalContainerProps = {
  nearbyTree: NearbyTreeReturnType;
};

function EvidenceMediaDialog({
  evidence,
  index,
}: {
  evidence: TreeEvidence;
  index: number;
}) {
  return (
    <Dialog>
      <DialogTrigger asChild>
        <Button type="button" variant="outline" size="sm" className="min-h-11 w-full">
          View Full Media
        </Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>Tree Evidence Media {index + 1}</DialogTitle>
          <DialogDescription>
            Inspect the Tree Evidence at full size.
          </DialogDescription>
        </DialogHeader>
        {evidence.type === "IMAGE" ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={evidence.url}
            alt={`Tree Evidence media ${index + 1}`}
            className="max-h-[70dvh] w-full rounded-sm border border-border object-contain"
          />
        ) : (
          <VideoPlayer url={evidence.url} />
        )}
      </DialogContent>
    </Dialog>
  );
}

const TreeModalContainer = ({ nearbyTree }: TreeModalContainerProps) => {
  const {
    state: { latitude, longitude },
  } = useCurrentLocation();

  if (!nearbyTree) {
    return null;
  }

  const userFound = latitude !== null && longitude !== null;
  const distance = userFound
    ? calculateDistance(
        latitude,
        longitude,
        nearbyTree.latitude,
        nearbyTree.longitude
      )
    : null;
  const distanceLabel = formatDistanceKm(distance ?? undefined);
  const evidence = nearbyTree.mediaEvidence ?? [];
  const localBounty = nearbyTree.localBounty;
  const activeMilestone = nearbyTree.milestones[0];
  const stageLabel = activeMilestone
    ? MILESTONE_STAGE_LABELS[activeMilestone.stage]
    : null;

  return (
    <section
      aria-labelledby="tree-under-verification-heading"
      className="rounded-sm border border-border bg-card text-card-foreground"
    >
      <div className="flex flex-col gap-3 border-b border-border p-4 sm:flex-row sm:items-start sm:justify-between sm:p-5">
        <div className="min-w-0 space-y-1">
          <h2
            id="tree-under-verification-heading"
            className="font-display text-2xl font-extrabold uppercase leading-none tracking-[-0.015em] text-foreground tabular-nums"
          >
            <span className="sr-only">Tree Under Verification: </span>
            Tree #{nearbyTree.id.slice(-6)}
          </h2>
          <p className="text-sm text-muted-foreground">
            {stageLabel ? (
              <>
                <span className="font-medium text-foreground">
                  {stageLabel}
                </span>
                <span aria-hidden="true"> · </span>
              </>
            ) : null}
            Blind local verification
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {distanceLabel ? (
            <StatusBadge tone="info">
              <span className="tabular-nums">{distanceLabel}</span>
              <span aria-hidden="true">·</span>
              <span>
                Within {treeLogicConfig.maxVerifierDistance} km discovery
              </span>
            </StatusBadge>
          ) : null}
          {localBounty ? (
            <Button asChild variant="outline" size="sm" className="min-h-11">
              <Link href={`/app/local-bounty/${localBounty.id}`}>
                <Target className="h-4 w-4" aria-hidden="true" />
                <span className="max-w-[14rem] truncate">
                  Local Bounty: {localBounty.title}
                </span>
              </Link>
            </Button>
          ) : null}
        </div>
      </div>

      <div className="space-y-5 p-4 sm:p-5">
        <div className="space-y-2">
          <h3 className="font-display text-xs font-bold uppercase tracking-[0.06em] text-muted-foreground">
            Planter Notes
          </h3>
          <p className="break-words rounded-sm border border-border bg-muted/40 p-3 text-sm leading-relaxed text-foreground">
            {nearbyTree.additionalInfo?.trim()
              ? nearbyTree.additionalInfo
              : "No additional notes provided by the planter."}
          </p>
        </div>

        <div className="space-y-2">
          <div className="flex items-center justify-between gap-2">
            <h3 className="font-display text-xs font-bold uppercase tracking-[0.06em] text-muted-foreground">
              Tree Evidence
            </h3>
            <span className="text-xs tabular-nums text-muted-foreground">
              {evidence.length} {evidence.length === 1 ? "item" : "items"}
            </span>
          </div>

          {evidence.length > 0 ? (
            <div className="grid gap-3 sm:grid-cols-2">
              {evidence.map((item, index) => (
                <figure
                  key={item.id}
                  className="overflow-hidden rounded-sm border border-border bg-background"
                >
                  {item.type === "IMAGE" ? (
                    <div className="w-full overflow-hidden bg-muted/40">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={item.url}
                        alt={`Tree Evidence ${index + 1} for Tree #${nearbyTree.id.slice(-6)}`}
                        className="max-h-64 w-full bg-muted/40 object-contain"
                        loading="lazy"
                      />
                    </div>
                  ) : (
                    <VideoPlayer url={item.url} />
                  )}
                  <figcaption className="p-2">
                    <EvidenceMediaDialog evidence={item} index={index} />
                  </figcaption>
                </figure>
              ))}
            </div>
          ) : (
            <p className="rounded-sm border border-dashed border-border bg-muted/40 p-3 text-sm text-muted-foreground">
              No Tree Evidence is attached to this Tree yet.
            </p>
          )}

          <p className="text-xs leading-relaxed text-muted-foreground">
            Inspect the Tree Evidence, then capture a live verification photo
            within {verificationV2Config.maxPhysicalVerifyMeters} m using the
            form below.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 border-t border-border pt-4">
          {userFound ? (
            <MapModal
              nearbyTree={nearbyTree}
              userLocation={{ latitude, longitude }}
            />
          ) : null}
          <p className="text-xs leading-relaxed text-muted-foreground">
            Confirm this Tree is within{" "}
            {verificationV2Config.maxPhysicalVerifyMeters} m of your location
            before submitting Tree Verification.
          </p>
        </div>
      </div>
    </section>
  );
};

export default TreeModalContainer;
