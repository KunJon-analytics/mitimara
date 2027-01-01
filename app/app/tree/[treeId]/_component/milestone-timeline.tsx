"use client";

import { useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import {
  AlertTriangle,
  BadgeCheck,
  CheckCircle2,
  Clock,
  Leaf,
  Mountain,
  ShieldCheck,
  XCircle,
} from "lucide-react";
import { toast } from "sonner";

import { contestAiRejection } from "@/actions/tree/contest-ai-rejection";
import { submitMilestoneEvidence } from "@/actions/tree/submit-milestone-evidence";
import CameraCaptureButton from "@/components/app/camera-capture-button";
import { StatusBadge } from "@/components/app/operate-primitives";
import useCurrentSession from "@/components/providers/session-provider";
import { ProofCardShareButton } from "@/components/share/proof-card-share-button";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { treeLogicConfig, verificationV2Config } from "@/config/rules";
import type { MilestoneStage, TreeStatus } from "@/generated/prisma/enums";
import { formatDate, formatDateTime } from "@/lib/app/format";
import { getMilestoneStatusMeta } from "@/lib/app/status-mappers";
import { resolveFreeReuploadState } from "@/lib/app/tree-detail-helpers";
import { formatCaptureServerError } from "@/lib/media/upload-errors";
import type { TreeMilestoneSummary } from "@/lib/queries/types";
import useProfile from "@/hooks/queries/use-profile";

const STAGE_ORDER: readonly MilestoneStage[] = [
  "PLANTING",
  "SURVIVAL_90D",
  "SURVIVAL_365D",
];

const STAGE_LABELS: Readonly<Record<MilestoneStage, string>> = {
  PLANTING: "Planted",
  SURVIVAL_90D: "90-Day Check",
  SURVIVAL_365D: "1-Year Check",
};

const HOUR_MS = 60 * 60 * 1000;

type MilestoneTimelineProps = {
  treeId: string;
  planterId: string;
  treeStatus: TreeStatus;
  milestones: TreeMilestoneSummary[];
  nowIso: string;
  isPublicExactPin: boolean;
  h3Res9: string;
  countryCode?: string | null;
  speciesName?: string | null;
  publicLatitude?: number | null;
  publicLongitude?: number | null;
  imageUrl?: string | null;
};

function StageIcon({ status }: { status: string }) {
  if (status === "VERIFIED_AUTHENTIC") {
    return <CheckCircle2 aria-hidden="true" />;
  }
  if (status === "VERIFIED_FAKE") {
    return <XCircle aria-hidden="true" />;
  }
  if (status === "AI_REJECTED") {
    return <AlertTriangle aria-hidden="true" />;
  }
  if (status === "OPEN_JURY") {
    return <ShieldCheck aria-hidden="true" />;
  }
  if (
    status === "OPEN_LOCAL" ||
    status === "AI_SCREENING" ||
    status === "AI_PENDING_RETRY"
  ) {
    return <Clock aria-hidden="true" />;
  }
  return <Leaf aria-hidden="true" />;
}

type MilestoneCardProps = {
  stage: MilestoneStage;
  milestone: TreeMilestoneSummary | null;
  treeId: string;
  treeStatus: TreeStatus;
  isPlanter: boolean;
  accessToken: string;
  sessionId: string;
  policingPoints: number;
  nowIso: string;
  isPublicExactPin: boolean;
  h3Res9: string;
  countryCode?: string | null;
  speciesName?: string | null;
  publicLatitude?: number | null;
  publicLongitude?: number | null;
  imageUrl?: string | null;
  referrerUsername: string | null;
};

function MilestoneCard({
  stage,
  milestone,
  treeId,
  treeStatus,
  isPlanter,
  accessToken,
  sessionId,
  policingPoints,
  nowIso,
  isPublicExactPin,
  h3Res9,
  countryCode,
  speciesName,
  publicLatitude,
  publicLongitude,
  imageUrl,
  referrerUsername,
}: MilestoneCardProps) {
  const router = useRouter();
  const queryClient = useQueryClient();
  const [contestReason, setContestReason] = useState("");
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [isContesting, startContest] = useTransition();
  const stageLabel = STAGE_LABELS[stage];
  const isFlagged = treeStatus === "FLAGGED";

  if (!milestone) {
    return (
      <article className="flex flex-col gap-2 rounded-xl border border-dashed border-border bg-background p-4">
        <h3 className="font-sans text-base font-bold leading-none tracking-[-0.015em] text-foreground">
          {stageLabel}
        </h3>
        <p className="text-sm text-muted-foreground">
          {stage === "PLANTING"
            ? "Waiting for the first planting photo."
            : "Not open yet. This check starts after the earlier check is confirmed."}
        </p>
      </article>
    );
  }

  const activeMilestone = milestone;
  const statusMeta = getMilestoneStatusMeta(activeMilestone.status);
  const now = new Date(nowIso).getTime();
  const opensAt = milestone.windowOpensAt
    ? new Date(milestone.windowOpensAt)
    : null;
  const closesAt = milestone.windowClosesAt
    ? new Date(milestone.windowClosesAt)
    : null;
  const windowOpen =
    Number.isFinite(now) &&
    (opensAt === null || now >= opensAt.getTime()) &&
    (closesAt === null || now <= closesAt.getTime());
  const verifiedLabel = formatDate(milestone.verifiedAt, { locale: true });
  const opensLabel = formatDate(opensAt, { locale: true });
  const freeReuploadState = resolveFreeReuploadState({
    isPlanter,
    isFlagged,
    status: milestone.status,
    aiReuploadUsed: milestone.aiReuploadUsed,
    rejectedAt: milestone.rejectedAt,
    updatedAt: milestone.updatedAt,
    windowClosesAt: milestone.windowClosesAt,
    nowMs: now,
    aiRejectGraceHours: verificationV2Config.aiRejectGraceHours,
  });
  const { canFreeReupload, windowClosed, effectiveEndsAt } =
    freeReuploadState;
  const graceMsLeft =
    effectiveEndsAt !== null && Number.isFinite(now)
      ? Math.max(0, effectiveEndsAt.getTime() - now)
      : 0;
  const graceHoursLeft = Math.floor(graceMsLeft / HOUR_MS);
  const graceMinutesLeft = Math.floor((graceMsLeft % HOUR_MS) / 60_000);
  const graceCountdown =
    graceMsLeft <= 0
      ? null
      : graceHoursLeft < 1
        ? "< 1h left"
        : `${graceHoursLeft}h ${graceMinutesLeft}m left`;
  const graceEndLabel = formatDateTime(effectiveEndsAt, { locale: true });

  const canUploadAwaiting =
    isPlanter &&
    !isFlagged &&
    milestone.status === "AWAITING_EVIDENCE" &&
    (stage === "PLANTING" || windowOpen);
  const canUploadLandmark =
    isPlanter &&
    !isFlagged &&
    milestone.requiresLandmarkPhoto === true &&
    (milestone.status === "AI_SCREENING" ||
      milestone.status === "AI_PENDING_RETRY" ||
      milestone.status === "OPEN_LOCAL" ||
      milestone.status === "OPEN_JURY");

  async function handleEvidenceUploaded(
    photo: {
      url: string;
      handle: string;
      capturedLat: number;
      capturedLng: number;
      capturedAt: string;
      gpsAccuracyMeters?: number | null;
      gpsAltitudeMeters?: number | null;
      gpsSpeedMps?: number | null;
    },
    isLandmarkPhoto = false,
  ) {
    const result = await submitMilestoneEvidence({
      accessToken,
      milestoneId: activeMilestone.id,
      url: photo.url,
      handle: photo.handle,
      type: "IMAGE",
      capturedLat: photo.capturedLat,
      capturedLng: photo.capturedLng,
      capturedAt: photo.capturedAt,
      gpsAccuracyMeters: photo.gpsAccuracyMeters ?? null,
      gpsAltitudeMeters: photo.gpsAltitudeMeters ?? null,
      gpsSpeedMps: photo.gpsSpeedMps ?? null,
      isLandmarkPhoto: isLandmarkPhoto === true,
    });

    if (!result.success) {
      const failure = "failure" in result ? result.failure : undefined;
      const message = formatCaptureServerError({
        failure,
        message: result.error,
      });
      setUploadError(message);
      toast.error(message);
      return;
    }

    setUploadError(null);
    toast.success(
      isLandmarkPhoto
        ? "Wide-angle landmark photo added"
        : activeMilestone.status === "AI_REJECTED"
          ? "Re-uploaded photo sent for screening"
          : "Milestone evidence sent for screening",
    );
    queryClient.invalidateQueries({ queryKey: ["profile", sessionId] });
    router.refresh();
  }

  function handleContest() {
    const trimmed = contestReason.trim();
    if (trimmed.length < 10) {
      toast.error("Explain why this photo is real (at least 10 characters).");
      return;
    }

    startContest(async () => {
      const result = await contestAiRejection({
        accessToken,
        milestoneId: activeMilestone.id,
        reason: trimmed,
      });

      if (!result.success) {
        toast.error(result.error || "Unable to contest this rejection");
        return;
      }

      toast.success("Sent to the Steward Jury");
      setContestReason("");
      queryClient.invalidateQueries({ queryKey: ["profile", sessionId] });
      router.refresh();
    });
  }

  return (
    <article className="flex h-full min-w-0 flex-col gap-3 rounded-xl border border-border bg-background p-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <h3 className="font-sans text-base font-bold leading-none tracking-[-0.015em] text-foreground">
          {stageLabel}
        </h3>
        <StatusBadge
          tone={statusMeta.tone}
          icon={<StageIcon status={milestone.status} />}
        >
          {statusMeta.label}
        </StatusBadge>
      </div>

      <p className="break-words text-sm leading-relaxed text-muted-foreground">
        {statusMeta.description}
      </p>

      {verifiedLabel ? (
        <p className="text-xs tabular-nums text-muted-foreground">
          Verified {verifiedLabel}
        </p>
      ) : null}

      {milestone.status === "VERIFIED_AUTHENTIC" ? (
        <ProofCardShareButton
          kind="milestone"
          treeId={treeId}
          shortId={treeId.slice(-6)}
          speciesName={speciesName}
          stage={stage}
          verifiedAt={milestone.verifiedAt}
          isPublicExactPin={isPublicExactPin}
          latitude={publicLatitude}
          longitude={publicLongitude}
          h3Res9={h3Res9}
          countryCode={countryCode}
          imageUrl={imageUrl}
          referrerUsername={referrerUsername}
          className="w-full sm:w-auto"
        />
      ) : null}

      {milestone.status === "AWAITING_EVIDENCE" &&
      stage !== "PLANTING" &&
      opensLabel &&
      opensAt !== null &&
      Number.isFinite(now) &&
      now < opensAt.getTime() ? (
        <p className="text-xs tabular-nums text-muted-foreground">
          Check-in opens {opensLabel}.
        </p>
      ) : null}

      {milestone.status === "AI_REJECTED" && milestone.aiSummary ? (
        <p className="break-words rounded-lg border border-border bg-muted/40 p-2.5 text-xs leading-relaxed text-muted-foreground">
          Automatic check note: {milestone.aiSummary}
        </p>
      ) : null}

      {isFlagged && isPlanter ? (
        <p className="break-words rounded-lg border border-destructive/40 bg-destructive/10 p-3 text-xs leading-relaxed text-destructive">
          This tree is flagged. Uploads, free re-uploads, and AI rejection
          contests are paused while the Tree Report is under review.
        </p>
      ) : null}

      {uploadError ? (
        <div
          role="alert"
          className="break-words rounded-lg border border-destructive/40 bg-destructive/10 p-3 text-xs leading-relaxed text-destructive"
        >
          {uploadError}
        </div>
      ) : null}

      {canUploadAwaiting ? (
        <div className="flex flex-col border-t border-border pt-3 gap-1.5">
          <CameraCaptureButton
            treeId={treeId}
            purpose="evidence"
            accessToken={accessToken}
            label={
              stage === "PLANTING"
                ? "Capture Planting Photo"
                : "Capture Survival Photo"
            }
            workingLabel="Uploading Photo..."
            variant="outline"
            className="w-full"
            onError={setUploadError}
            onUploaded={(photo) => handleEvidenceUploaded(photo, false)}
          />
          {milestone.requiresLandmarkPhoto ? (
            <div className="flex items-start gap-2 rounded-lg border border-info/40 bg-info/10 p-2.5 text-xs leading-relaxed text-info">
              <Mountain className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
              <span>
                This area has few nearby checkers. Add up to{" "}
                {treeLogicConfig.maxNoOfTreeEvidences} photos: a close-up
                sapling photo and a separate wide-angle photo showing the tree
                and a nearby landmark.
              </span>
            </div>
          ) : null}
          <p className="text-xs leading-relaxed text-muted-foreground">
            Use your camera on site. Survival photos must be taken within{" "}
            {verificationV2Config.maxPhysicalVerifyMeters} m of the tree (up to{" "}
            {verificationV2Config.adaptiveMaxPhysicalVerifyMeters} m when GPS
            accuracy is &gt;{" "}
            {verificationV2Config.adaptiveGpsAccuracyThresholdMeters} m).
          </p>
        </div>
      ) : null}

      {canUploadLandmark ? (
        <div className="flex flex-col border-t border-border pt-3 gap-1.5">
          <CameraCaptureButton
            treeId={treeId}
            purpose="evidence"
            accessToken={accessToken}
            label="Capture Wide-Angle Landmark Photo"
            workingLabel="Uploading Landmark Photo..."
            variant="outline"
            className="w-full"
            onError={setUploadError}
            onUploaded={(photo) => handleEvidenceUploaded(photo, true)}
          />
          <p className="text-xs leading-relaxed text-muted-foreground">
            Separate from the close-up sapling photo. Up to{" "}
            {treeLogicConfig.maxNoOfTreeEvidences} evidence photos per check.
          </p>
        </div>
      ) : null}

      {isPlanter && milestone.status === "AI_REJECTED" && !isFlagged ? (
        <div className="flex flex-col border-t border-border pt-3 gap-4">
          <div className="flex flex-col gap-2">
            <p className="font-sans text-sm font-bold text-foreground">
              Free Re-upload
            </p>
            {canFreeReupload ? (
              <div className="flex flex-col gap-2">
                <CameraCaptureButton
                  treeId={treeId}
                  purpose="evidence"
                  accessToken={accessToken}
                  label="Re-upload Photo (Free)"
                  workingLabel="Uploading Photo..."
                  className="w-full"
                  onError={setUploadError}
                  onUploaded={(photo) => handleEvidenceUploaded(photo, false)}
                />
                {milestone.requiresLandmarkPhoto ? (
                  <div className="flex items-start gap-2 rounded-lg border border-info/40 bg-info/10 p-2.5 text-xs leading-relaxed text-info">
                    <Mountain
                      className="mt-0.5 size-4 shrink-0"
                      aria-hidden="true"
                    />
                    <span>
                      This area has few nearby checkers. Include a wide-angle
                      photo showing the tree and a nearby landmark.
                    </span>
                  </div>
                ) : null}
                <div className="flex flex-col gap-1">
                  <p className="text-xs leading-relaxed text-muted-foreground tabular-nums">
                    {graceCountdown ? (
                      <>
                        One free re-upload available{" "}
                        <span className="font-semibold text-foreground">
                          {graceCountdown}
                        </span>
                        .
                      </>
                    ) : (
                      "One free re-upload is available."
                    )}
                  </p>
                  {graceEndLabel ? (
                    <p className="text-xs leading-relaxed text-muted-foreground tabular-nums">
                      Free re-upload deadline: {graceEndLabel}
                    </p>
                  ) : null}
                </div>
              </div>
            ) : (
              <p className="text-xs leading-relaxed text-muted-foreground tabular-nums">
                {milestone.aiReuploadUsed
                  ? "Free re-upload already used."
                  : windowClosed
                    ? "Check-in window has closed."
                    : `Free re-upload window has expired${graceEndLabel ? ` (${graceEndLabel})` : ""}.`}
              </p>
            )}
          </div>

          <div className="flex flex-col border-t border-border pt-3 gap-2">
            <label
              htmlFor={`contest-${milestone.id}`}
              className="block text-sm font-medium leading-none text-foreground"
            >
              Ask for a second look (1 Policing Point)
            </label>
            <p className="break-words text-xs leading-relaxed text-muted-foreground">
              Think the automatic check got it wrong? Send this photo to a
              Steward Jury for a second look.
            </p>
            <Textarea
              id={`contest-${milestone.id}`}
              value={contestReason}
              maxLength={500}
              disabled={isContesting}
              placeholder="Explain why this photo is real..."
              onChange={(event) => setContestReason(event.target.value)}
            />
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-xs tabular-nums text-muted-foreground">
                {contestReason.trim().length}/10 min · {policingPoints}{" "}
                Policing Points
              </p>
              <Button
                type="button"
                variant="outline"
                className="min-h-11 shrink-0"
                disabled={
                  isContesting ||
                  contestReason.trim().length < 10 ||
                  policingPoints < 1
                }
                onClick={handleContest}
              >
                <ShieldCheck className="size-4" aria-hidden="true" />
                {isContesting ? "Submitting..." : "Ask for Review"}
              </Button>
            </div>
          </div>
        </div>
      ) : null}
    </article>
  );
}

export default function MilestoneTimeline({
  treeId,
  planterId,
  treeStatus,
  milestones,
  nowIso,
  isPublicExactPin,
  h3Res9,
  countryCode,
  speciesName,
  publicLatitude,
  publicLongitude,
  imageUrl,
}: MilestoneTimelineProps) {
  const { session, accessToken } = useCurrentSession();
  const { data: profile } = useProfile();
  const isPlanter = session.isLoggedIn && session.id === planterId;
  const referrerUsername = session.isLoggedIn ? session.username : null;
  const legacyMilestone = milestones.find(
    (milestone) => milestone.legacyGrandfathered,
  );
  const byStage = new Map<MilestoneStage, TreeMilestoneSummary>();
  for (const milestone of milestones) {
    byStage.set(milestone.stage, milestone);
  }

  return (
    <section
      aria-labelledby="milestone-timeline-heading"
      className="flex flex-col rounded-xl border border-border bg-card p-4 text-card-foreground sm:p-5 gap-4"
    >
      <div className="flex flex-col gap-1.5">
        <h2
          id="milestone-timeline-heading"
          className="font-sans text-xl font-bold leading-none tracking-[-0.015em] text-foreground"
        >
          Tree Checks
        </h2>
        <p className="max-w-2xl text-sm leading-relaxed text-muted-foreground">
          Each tree has three checks: planting, 90 days, and 1 year. Read{" "}
          <Link
            href="/docs/verification-and-survival"
            className="font-medium text-foreground underline underline-offset-2"
          >
            Verification and survival
          </Link>{" "}
          for the exact timing.
        </p>
      </div>

      {legacyMilestone ? (
        <div className="flex items-start gap-3 rounded-xl border border-success/40 bg-success/10 p-4">
          <BadgeCheck
            className="mt-0.5 size-5 shrink-0 text-success"
            aria-hidden="true"
          />
          <div className="flex flex-col gap-1">
            <p className="font-sans text-base font-bold leading-none tracking-[-0.015em] text-foreground">
              Legacy Verified
            </p>
            <p className="text-sm leading-relaxed text-muted-foreground">
              This tree was confirmed under the original MitiMara process, so
              it does not need the new survival checks.
            </p>
          </div>
        </div>
      ) : (
        <div className="grid gap-3 md:grid-cols-3">
          {STAGE_ORDER.map((stage) => (
            <MilestoneCard
              key={stage}
              stage={stage}
              milestone={byStage.get(stage) ?? null}
              treeId={treeId}
              treeStatus={treeStatus}
              isPlanter={isPlanter}
              accessToken={accessToken}
              sessionId={session.id}
              policingPoints={profile?.policingPoints ?? 0}
              nowIso={nowIso}
              isPublicExactPin={isPublicExactPin}
              h3Res9={h3Res9}
              countryCode={countryCode}
              speciesName={speciesName}
              publicLatitude={publicLatitude}
              publicLongitude={publicLongitude}
              imageUrl={imageUrl}
              referrerUsername={referrerUsername}
            />
          ))}
        </div>
      )}
    </section>
  );
}
