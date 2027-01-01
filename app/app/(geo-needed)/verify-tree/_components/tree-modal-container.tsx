"use client";

import { useQueryClient } from "@tanstack/react-query";
import { SkipForward, Target } from "lucide-react";
import Link from "next/link";
import { useState, useTransition } from "react";
import { toast } from "sonner";

import { skipNearbyTree } from "@/actions/tree/skip-nearby-tree";
import { StatusBadge } from "@/components/app/operate-primitives";
import VideoPlayer from "@/components/common/video-player";
import useCurrentLocation from "@/components/providers/location-provider";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { treeLogicConfig, verificationV2Config } from "@/config/rules";
import {
  formatDistanceKm,
  MILESTONE_STAGE_LABELS,
} from "@/lib/app/status-mappers";
import { calculateDistance } from "@/lib/utils";
import {
  SKIP_NEARBY_TREE_REASONS,
  type NearbyTreeReturnType,
  type SkipNearbyTreeReason,
} from "@/lib/validations/tree";
import { MapModal } from "./map-modal";

type NearbyTree = NonNullable<NearbyTreeReturnType>;
type TreeEvidence = NearbyTree["mediaEvidence"][number];

type TreeModalContainerProps = {
  nearbyTree: NearbyTreeReturnType;
  accessToken: string;
};

const SKIP_REASON_OPTIONS: readonly {
  value: SkipNearbyTreeReason;
  label: string;
}[] = [
  { value: "UNREACHABLE", label: "Unreachable" },
  {
    value: "BARRIER",
    label: "Physical barrier (river, highway, etc.)",
  },
  {
    value: "PRIVATE_PROPERTY",
    label: "Private property / no access",
  },
  { value: "OTHER", label: "Other" },
];

function isSkipNearbyTreeReason(
  value: string,
): value is SkipNearbyTreeReason {
  return (SKIP_NEARBY_TREE_REASONS as readonly string[]).includes(value);
}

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
            className="max-h-[70dvh] w-full rounded-lg border border-border object-contain"
          />
        ) : (
          <VideoPlayer url={evidence.url} />
        )}
      </DialogContent>
    </Dialog>
  );
}

const TreeModalContainer = ({
  nearbyTree,
  accessToken,
}: TreeModalContainerProps) => {
  const {
    state: { latitude, longitude },
  } = useCurrentLocation();
  const queryClient = useQueryClient();
  const [skipOpen, setSkipOpen] = useState(false);
  const [skipReason, setSkipReason] =
    useState<SkipNearbyTreeReason>("UNREACHABLE");
  const [skipError, setSkipError] = useState<string | null>(null);
  const [isSkipping, startSkipping] = useTransition();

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

  const handleSkip = () => {
    setSkipError(null);
    startSkipping(async () => {
      const result = await skipNearbyTree({
        accessToken,
        treeId: nearbyTree.id,
        reason: skipReason,
      });
      if (!result.success) {
        const message = result.error ?? "Could not skip this tree.";
        setSkipError(message);
        toast.error("Tree not skipped", { description: message });
        return;
      }
      void queryClient.invalidateQueries({ queryKey: ["nearby-tree"] });
      setSkipOpen(false);
      toast.success("Tree skipped", {
        description:
          "It is hidden from your queue and your Trust Score is unchanged.",
      });
    });
  };

  return (
    <section
      aria-labelledby="tree-under-verification-heading"
      className="rounded-xl border border-border bg-card text-card-foreground"
    >
      <div className="flex flex-col gap-3 border-b border-border p-4 sm:flex-row sm:items-start sm:justify-between sm:p-5">
        <div className="flex flex-col min-w-0 gap-1">
          <h2
            id="tree-under-verification-heading"
            className="font-sans text-2xl font-extrabold leading-none tracking-[-0.015em] text-foreground tabular-nums"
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
                <Target className="size-4" aria-hidden="true" />
                <span className="max-w-[14rem] truncate">
                  Local Bounty: {localBounty.title}
                </span>
              </Link>
            </Button>
          ) : null}
        </div>
      </div>

      <div className="flex flex-col p-4 sm:p-5 gap-5">
        <div className="flex flex-col gap-2">
          <h3 className="font-sans text-xs font-bold text-muted-foreground">
            Planter Notes
          </h3>
          <p className="break-words rounded-lg border border-border bg-muted/40 p-3 text-sm leading-relaxed text-foreground">
            {nearbyTree.additionalInfo?.trim()
              ? nearbyTree.additionalInfo
              : "No additional notes provided by the planter."}
          </p>
        </div>

        <div className="flex flex-col gap-2">
          <div className="flex items-center justify-between gap-2">
            <h3 className="font-sans text-xs font-bold text-muted-foreground">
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
                  className="overflow-hidden rounded-xl border border-border bg-background"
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
            <p className="rounded-lg border border-dashed border-border bg-muted/40 p-3 text-sm text-muted-foreground">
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
          <Dialog
            open={skipOpen}
            onOpenChange={(open) => {
              setSkipOpen(open);
              if (!open) {
                setSkipError(null);
              }
            }}
          >
            <DialogTrigger asChild>
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="min-h-11"
              >
                <SkipForward className="size-4" aria-hidden="true" />
                Skip / Unreachable
              </Button>
            </DialogTrigger>
            <DialogContent className="sm:max-w-md">
              <DialogHeader>
                <DialogTitle>Skip this tree</DialogTitle>
                <DialogDescription>
                  Skipping a tree hides it from your queue and never affects
                  your Trust Score.
                </DialogDescription>
              </DialogHeader>
              <div className="flex flex-col gap-2">
                <p
                  id="skip-tree-reason-label"
                  className="text-xs font-bold text-muted-foreground"
                >
                  Why are you skipping? (Optional)
                </p>
                <RadioGroup
                  aria-labelledby="skip-tree-reason-label"
                  value={skipReason}
                  onValueChange={(value) => {
                    if (isSkipNearbyTreeReason(value)) {
                      setSkipReason(value);
                    }
                  }}
                  disabled={isSkipping}
                  className="gap-2"
                >
                  {SKIP_REASON_OPTIONS.map((option) => (
                    <Label
                      key={option.value}
                      htmlFor={`skip-reason-${option.value}`}
                      className="flex min-h-11 cursor-pointer items-center gap-2 rounded-md border border-border bg-card px-3 py-2 text-sm font-medium text-foreground hover:bg-accent"
                    >
                      <RadioGroupItem
                        id={`skip-reason-${option.value}`}
                        value={option.value}
                      />
                      <span>{option.label}</span>
                    </Label>
                  ))}
                </RadioGroup>
              </div>
              {skipError ? (
                <p role="alert" className="text-xs font-medium text-destructive">
                  {skipError}
                </p>
              ) : null}
              <DialogFooter>
                <Button
                  type="button"
                  variant="outline"
                  className="min-h-11"
                  disabled={isSkipping}
                  onClick={() => setSkipOpen(false)}
                >
                  Cancel
                </Button>
                <Button
                  type="button"
                  className="min-h-11"
                  disabled={isSkipping}
                  onClick={handleSkip}
                >
                  {isSkipping ? "Skipping..." : "Skip tree"}
                </Button>
              </DialogFooter>
            </DialogContent>
          </Dialog>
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
