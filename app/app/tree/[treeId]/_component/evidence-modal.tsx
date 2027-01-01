"use client";

import { usePathname } from "next/navigation";
import { Image as ImageIcon } from "lucide-react";
import { useState } from "react";

import useCurrentSession from "@/components/providers/session-provider";
import VideoPlayer from "@/components/common/video-player";
import { Button, type ButtonProps } from "@/components/ui/button";
import {
  Credenza,
  CredenzaBody,
  CredenzaContent,
  CredenzaDescription,
  CredenzaHeader,
  CredenzaTitle,
  CredenzaTrigger,
} from "@/components/ui/credenza";
import { treeLogicConfig, verificationV2Config } from "@/config/rules";
import type * as $Enums from "@/generated/prisma/enums";
import type { TreeMilestoneSummary } from "@/lib/queries/types";
import { cn } from "@/lib/utils";
import AddEvidenceTabs from "./add-evidence-tabs";
import DeleteEvidenceForm from "./delete-evidence-form";
import MediaModal from "./media-modal";
import TreeCode from "./tree-code";

type Evidence = {
  id: string;
  type: $Enums.MediaType;
  url: string;
  milestoneId?: string | null;
};

const DELETABLE_MILESTONE_STATUSES = [
  "AWAITING_EVIDENCE",
  "AI_SCREENING",
  "OPEN_LOCAL",
] as const;

const HOUR_MS = 60 * 60 * 1000;

function canDeleteEvidence({
  evidence,
  milestones,
  isOwner,
  verificationStarted,
  treeStatus,
}: {
  evidence: Evidence;
  milestones: readonly TreeMilestoneSummary[];
  isOwner: boolean;
  verificationStarted: boolean;
  treeStatus?: $Enums.TreeStatus;
}): boolean {
  if (!isOwner || treeStatus === "FLAGGED") {
    return false;
  }
  if (milestones.length === 0) {
    return !verificationStarted;
  }
  if (evidence.milestoneId) {
    const milestone = milestones.find(
      (item) => item.id === evidence.milestoneId,
    );
    if (!milestone) {
      return false;
    }
    if (
      !(DELETABLE_MILESTONE_STATUSES as readonly string[]).includes(
        milestone.status,
      )
    ) {
      return false;
    }
    if ((milestone.verificationCount ?? 0) > 0) {
      return false;
    }
    if (
      milestone.windowClosesAt !== null &&
      new Date(milestone.windowClosesAt).getTime() < Date.now()
    ) {
      return false;
    }
    return true;
  }
  if (verificationStarted) {
    return false;
  }
  const planting = milestones.find(
    (milestone) => milestone.stage === "PLANTING",
  );
  if (!planting) {
    return true;
  }
  return (
    planting.status !== "OPEN_JURY" &&
    (planting.verificationCount ?? 0) === 0
  );
}

function EvidencePreview({
  treeId,
  evidence,
}: {
  treeId: string;
  evidence: Evidence;
}) {
  return (
    <div className="overflow-hidden rounded-xl border border-border bg-muted/40">
      {evidence.type === "IMAGE" ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={evidence.url}
          alt={`Tree Evidence for Tree #${treeId.slice(-6)}`}
          className="max-h-60 w-full bg-muted/40 object-contain"
          loading="lazy"
        />
      ) : (
        <VideoPlayer url={evidence.url} />
      )}
    </div>
  );
}

function findUploadablePlantingMilestone(
  milestones: readonly TreeMilestoneSummary[],
): TreeMilestoneSummary | null {
  const planting = milestones.find(
    (milestone) => milestone.stage === "PLANTING",
  );
  if (!planting) {
    return null;
  }
  if ((planting.verificationCount ?? 0) > 0) {
    return null;
  }
  const now = Date.now();
  const closesOk =
    planting.windowClosesAt === null ||
    new Date(planting.windowClosesAt).getTime() >= now;
  if (!closesOk) {
    return null;
  }
  if (planting.status === "AI_REJECTED") {
    if (planting.aiReuploadUsed) {
      return null;
    }
    const rejectedAt = new Date(planting.rejectedAt ?? planting.updatedAt);
    if (!Number.isFinite(rejectedAt.getTime())) {
      return null;
    }
    if (
      now - rejectedAt.getTime() >
      verificationV2Config.aiRejectGraceHours * HOUR_MS
    ) {
      return null;
    }
    return planting;
  }
  if (planting.status !== "AWAITING_EVIDENCE") {
    return null;
  }
  const opensOk =
    planting.windowOpensAt === null ||
    new Date(planting.windowOpensAt).getTime() <= now;
  return opensOk ? planting : null;
}

function deriveEvidenceAddState({
  evidences,
  milestones,
  isOwner,
  verificationStarted,
  treeStatus,
}: {
  evidences: readonly Evidence[];
  milestones: readonly TreeMilestoneSummary[];
  isOwner: boolean;
  verificationStarted: boolean;
  treeStatus?: $Enums.TreeStatus;
}) {
  const hasMilestones = milestones.length > 0;
  const isFlagged = treeStatus === "FLAGGED";
  const uploadablePlanting = findUploadablePlantingMilestone(milestones);
  const isAtEvidenceCap =
    evidences.length >= treeLogicConfig.maxNoOfTreeEvidences;
  const isAuthorized = isOwner && !verificationStarted;
  const canAddVideo = hasMilestones
    ? isAuthorized &&
      !isFlagged &&
      !isAtEvidenceCap &&
      uploadablePlanting?.status === "AWAITING_EVIDENCE"
    : isAuthorized && !isAtEvidenceCap;
  const showTreeCode =
    isOwner && !isFlagged && (canAddVideo || uploadablePlanting !== null);
  const requiresLandmarkPhoto = milestones.some(
    (milestone) => milestone.requiresLandmarkPhoto === true,
  );
  return {
    hasMilestones,
    canAddVideo,
    showTreeCode,
    requiresLandmarkPhoto,
  };
}

type TreeEvidenceSectionProps = {
  treeId: string;
  evidences: Evidence[];
  planterId: string;
  verificationStarted: boolean;
  milestones?: readonly TreeMilestoneSummary[];
  treeStatus?: $Enums.TreeStatus;
  className?: string;
};

export function TreeEvidenceSection({
  treeId,
  evidences,
  planterId,
  verificationStarted,
  milestones = [],
  treeStatus,
  className,
}: TreeEvidenceSectionProps) {
  const { session } = useCurrentSession();
  const isOwner = session.isLoggedIn && session.id === planterId;
  const { hasMilestones, canAddVideo, showTreeCode, requiresLandmarkPhoto } =
    deriveEvidenceAddState({
      evidences,
      milestones,
      isOwner,
      verificationStarted,
      treeStatus,
    });

  return (
    <section
      aria-labelledby="tree-evidence-heading"
      className={cn(
        "flex flex-col rounded-xl border border-border bg-card p-4 text-card-foreground sm:p-5 gap-4",
        className,
      )}
    >
      <div className="flex flex-col gap-1.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2
            id="tree-evidence-heading"
            className="font-sans text-xl font-bold leading-none tracking-[-0.015em] text-foreground"
          >
            Tree Evidence
          </h2>
          <p className="text-xs text-muted-foreground tabular-nums">
            {evidences.length > treeLogicConfig.maxNoOfTreeEvidences ||
            milestones.length > 1
              ? `${evidences.length} Tree Evidence item${evidences.length === 1 ? "" : "s"}`
              : `${evidences.length} of ${treeLogicConfig.maxNoOfTreeEvidences} Tree Evidence items`}
          </p>
        </div>
        <p className="max-w-2xl text-sm leading-relaxed text-muted-foreground">
          Photos and YouTube videos attached by the planter to show the Tree and
          its Tree Code before Tree Verification begins.
        </p>
        {hasMilestones ? (
          <p className="max-w-2xl text-sm leading-relaxed text-muted-foreground">
            Live camera photos for each check are captured in{" "}
            <span className="font-semibold text-foreground">Tree Checks</span>{" "}
            above.
          </p>
        ) : null}
      </div>

      {evidences.length > 0 ? (
        <div className="grid gap-4 sm:grid-cols-2">
          {evidences.map((evidence) => (
            <article
              key={evidence.id}
              className="flex flex-col gap-3 rounded-lg border border-border bg-background p-3"
            >
              <EvidencePreview treeId={treeId} evidence={evidence} />
              <div className="flex flex-wrap items-center gap-2">
                <MediaModal type={evidence.type} url={evidence.url} />
                {canDeleteEvidence({
                  evidence,
                  milestones,
                  isOwner,
                  verificationStarted,
                  treeStatus,
                }) ? (
                  <DeleteEvidenceForm evidenceId={evidence.id} />
                ) : null}
              </div>
            </article>
          ))}
        </div>
      ) : (
        <div className="rounded-xl border border-dashed border-border bg-muted/40 p-4 text-sm leading-relaxed text-muted-foreground">
          No Tree Evidence has been added yet. Add a photo or YouTube video
          showing the Tree, its Tree Code, and a nearby landmark.
        </div>
      )}

      {showTreeCode ? (
        <div className="flex flex-col border-t border-border pt-4 gap-4">
          <TreeCode treeId={treeId} />
          {canAddVideo ? (
            hasMilestones ? (
              <AddEvidenceTabs
                treeId={treeId}
                showPhotoTab={false}
                requiresLandmarkPhoto={requiresLandmarkPhoto}
              />
            ) : (
              <AddEvidenceTabs
                treeId={treeId}
                showPhotoTab
                requiresLandmarkPhoto={requiresLandmarkPhoto}
              />
            )
          ) : null}
        </div>
      ) : null}
    </section>
  );
}

type EvidenceModalProps = ButtonProps & {
  treeId: string;
  evidences: Evidence[];
  planterId: string;
  verificationStarted: boolean;
  milestones?: readonly TreeMilestoneSummary[];
  treeStatus?: $Enums.TreeStatus;
};

export function EvidenceModal({
  treeId,
  evidences,
  planterId,
  verificationStarted,
  milestones = [],
  treeStatus,
  className,
  ...props
}: EvidenceModalProps) {
  const pathname = usePathname();
  const { session } = useCurrentSession();
  const [isOpen, setIsOpen] = useState(false);

  const isOwner = session.isLoggedIn && session.id === planterId;
  const { hasMilestones, canAddVideo, showTreeCode, requiresLandmarkPhoto } =
    deriveEvidenceAddState({
      evidences,
      milestones,
      isOwner,
      verificationStarted,
      treeStatus,
    });
  const isVerificationPage = pathname.includes("verify");

  return (
    <Credenza open={isOpen} onOpenChange={setIsOpen} modal={false}>
      <CredenzaTrigger asChild>
        <Button
          type="button"
          variant={isVerificationPage ? "ghost" : "outline"}
          size={isVerificationPage ? "icon" : undefined}
          className={cn(
            "min-h-11",
            isVerificationPage && "min-w-11",
            className,
          )}
          aria-label={isVerificationPage ? "View Tree Evidence" : undefined}
          {...props}
        >
          <ImageIcon className="size-4 text-primary" aria-hidden="true" />
          {isVerificationPage
            ? null
            : evidences.length > 0
              ? "View Tree Evidence"
              : "Add Tree Evidence"}
        </Button>
      </CredenzaTrigger>
      <CredenzaContent className="sm:max-w-lg" noInteractOutside>
        <CredenzaHeader>
          <CredenzaTitle>Tree Evidence</CredenzaTitle>
          <CredenzaDescription>
            View and manage Tree Evidence for this Tree.
            {hasMilestones
              ? " Live camera photos for each check are captured in Tree Checks above."
              : null}
          </CredenzaDescription>
        </CredenzaHeader>
        <CredenzaBody className="grid min-w-0 gap-4 py-2">
          {evidences.map((evidence) => (
            <div key={evidence.id} className="flex flex-col min-w-0 gap-3">
              <EvidencePreview treeId={treeId} evidence={evidence} />
              <div className="flex flex-wrap items-center gap-2">
                <MediaModal type={evidence.type} url={evidence.url} />
                {canDeleteEvidence({
                  evidence,
                  milestones,
                  isOwner,
                  verificationStarted,
                  treeStatus,
                }) ? (
                  <DeleteEvidenceForm evidenceId={evidence.id} />
                ) : null}
              </div>
            </div>
          ))}
          {showTreeCode ? (
            <>
              <TreeCode treeId={treeId} />
              {canAddVideo ? (
                hasMilestones ? (
                  <AddEvidenceTabs
                    treeId={treeId}
                    showPhotoTab={false}
                    requiresLandmarkPhoto={requiresLandmarkPhoto}
                  />
                ) : (
                  <AddEvidenceTabs
                    treeId={treeId}
                    showPhotoTab
                    requiresLandmarkPhoto={requiresLandmarkPhoto}
                  />
                )
              ) : null}
            </>
          ) : null}
        </CredenzaBody>
      </CredenzaContent>
    </Credenza>
  );
}
