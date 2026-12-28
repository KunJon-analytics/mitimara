"use client";

import { usePathname } from "next/navigation";
import { Image as ImageIcon } from "lucide-react";
import { useState } from "react";

import useCurrentSession from "@/components/providers/session-provider";
import VideoPlayer from "@/components/common/video-player";
import { Button, type ButtonProps } from "@/components/ui/button";
import {
  Credenza,
  CredenzaContent,
  CredenzaDescription,
  CredenzaHeader,
  CredenzaTitle,
  CredenzaTrigger,
} from "@/components/ui/credenza";
import { treeLogicConfig } from "@/config/rules";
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
    if (milestone.stage === "PLANTING" && verificationStarted) {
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
  return planting?.status !== "OPEN_JURY";
}

function EvidencePreview({
  treeId,
  evidence,
}: {
  treeId: string;
  evidence: Evidence;
}) {
  return (
    <div className="overflow-hidden rounded-sm border border-border bg-muted/40">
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
  if (planting.status === "AI_REJECTED") {
    return planting.aiReuploadUsed ? null : planting;
  }
  if (planting.status !== "AWAITING_EVIDENCE") {
    return null;
  }
  const now = Date.now();
  const opensOk =
    planting.windowOpensAt === null ||
    new Date(planting.windowOpensAt).getTime() <= now;
  const closesOk =
    planting.windowClosesAt === null ||
    new Date(planting.windowClosesAt).getTime() >= now;
  return opensOk && closesOk ? planting : null;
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
  const isAuthorized = isOwner && !verificationStarted;
  const uploadablePlanting = findUploadablePlantingMilestone(milestones);
  const isAtEvidenceCap =
    evidences.length >= treeLogicConfig.maxNoOfTreeEvidences;
  const isAiRejectedReupload =
    uploadablePlanting?.status === "AI_REJECTED";
  const canAddEvidence =
    isAuthorized && (!isAtEvidenceCap || isAiRejectedReupload);
  const hasMilestones = milestones.length > 0;
  const showPhotoTab = !hasMilestones || uploadablePlanting !== null;
  const milestoneId = hasMilestones ? uploadablePlanting?.id : undefined;
  const photoOnly = isAtEvidenceCap && isAiRejectedReupload;

  return (
    <section
      aria-labelledby="tree-evidence-heading"
      className={cn(
        "space-y-4 rounded-sm border border-border bg-card p-4 text-card-foreground sm:p-5",
        className,
      )}
    >
      <div className="space-y-1.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2
            id="tree-evidence-heading"
            className="font-display text-xl font-bold uppercase leading-none tracking-[-0.015em] text-foreground"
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
      </div>

      {evidences.length > 0 ? (
        <div className="grid gap-4 sm:grid-cols-2">
          {evidences.map((evidence) => (
            <article
              key={evidence.id}
              className="flex flex-col gap-3 rounded-sm border border-border bg-background p-3"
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
        <div className="rounded-sm border border-dashed border-border bg-muted/40 p-4 text-sm leading-relaxed text-muted-foreground">
          No Tree Evidence has been added yet. Add a photo or YouTube video
          showing the Tree, its Tree Code, and a nearby landmark.
        </div>
      )}

      {canAddEvidence ? (
        <div className="space-y-4 border-t border-border pt-4">
          <TreeCode treeId={treeId} />
          <AddEvidenceTabs
            treeId={treeId}
            milestoneId={milestoneId}
            showPhotoTab={showPhotoTab}
            photoOnly={photoOnly}
          />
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
  const isAuthorized = isOwner && !verificationStarted;
  const uploadablePlanting = findUploadablePlantingMilestone(milestones);
  const isAtEvidenceCap =
    evidences.length >= treeLogicConfig.maxNoOfTreeEvidences;
  const isAiRejectedReupload =
    uploadablePlanting?.status === "AI_REJECTED";
  const canAddEvidence =
    isAuthorized && (!isAtEvidenceCap || isAiRejectedReupload);
  const hasMilestones = milestones.length > 0;
  const showPhotoTab = !hasMilestones || uploadablePlanting !== null;
  const milestoneId = hasMilestones ? uploadablePlanting?.id : undefined;
  const photoOnly = isAtEvidenceCap && isAiRejectedReupload;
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
          <ImageIcon className="h-4 w-4 text-primary" aria-hidden="true" />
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
          </CredenzaDescription>
        </CredenzaHeader>
        <div className="grid min-w-0 gap-4 py-4">
          {evidences.map((evidence) => (
            <div key={evidence.id} className="min-w-0 space-y-3">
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
          {canAddEvidence ? (
            <>
              <TreeCode treeId={treeId} />
              <AddEvidenceTabs
                treeId={treeId}
                milestoneId={milestoneId}
                showPhotoTab={showPhotoTab}
                photoOnly={photoOnly}
              />
            </>
          ) : null}
        </div>
      </CredenzaContent>
    </Credenza>
  );
}
