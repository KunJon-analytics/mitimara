"use client";

import { useQueryClient } from "@tanstack/react-query";
import {
  AlertTriangle,
  BrainCircuit,
  Camera,
  CheckCircle2,
  Clock,
  Crosshair,
  Maximize2,
  Mountain,
  Scale,
  ShieldCheck,
  XCircle,
} from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { toast } from "sonner";

import {
  claimJuryAssignment,
  releaseJuryAssignment,
  submitJuryVote,
} from "@/actions/tree/jury";
import {
  CollapsibleSection,
  InfoPopover,
} from "@/components/app/info-surface";
import { LoadingAnimation } from "@/components/common/loading-animation";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  getVerificationQuorum,
  verificationV2Config,
} from "@/config/rules";
import {
  HIGH_RISK_JURY_WARNINGS,
  type CaptureWarningCode,
} from "@/lib/media/types";
import { MILESTONE_STAGE_LABELS } from "@/lib/app/status-mappers";
import type { ProfileData } from "@/lib/validations/profile";
import { cn } from "@/lib/utils";
import TrustGate from "./trust-gate";

type JuryTabProps = {
  accessToken: string;
  sessionId: string;
  profile: NonNullable<ProfileData>;
  nowIso: string;
};

type JuryAssignment = {
  assignmentId: string;
  stage: keyof typeof MILESTONE_STAGE_LABELS;
  expiresAt: Date | string;
  mediaUrls: string[];
  priorMediaUrls: string[];
  latitude: number;
  longitude: number;
  exifStatus: string;
  contestReason: string | null;
  aiUnverifiedFlag?: boolean;
  captureWarnings?: string[];
  gpsAccuracyMeters?: number | null;
  matchesPriorLandmark?: boolean | null;
  hasLandmarkPhoto?: boolean;
};

type ForensicTone = "neutral" | "info" | "success" | "warning" | "destructive";

const FORENSIC_TONE_CLASSES: Readonly<Record<ForensicTone, string>> = {
  neutral: "border-border bg-muted/40 text-muted-foreground",
  info: "border-info/40 bg-info/10 text-info",
  success: "border-success/40 bg-success/10 text-success",
  warning: "border-warning/40 bg-warning/10 text-warning",
  destructive: "border-destructive/40 bg-destructive/10 text-destructive",
};

const CAPTURE_WARNING_LABELS: Readonly<Record<CaptureWarningCode, string>> = {
  PHASH_MISSING: "Photo fingerprint missing",
  EXIF_STRIPPED: "Photo metadata stripped",
  EXACT_INTEGER_COORDS: "Exact integer coordinates",
  ZERO_GPS_ACCURACY: "Zero GPS accuracy",
  IMPOSSIBLE_TRAVEL: "Impossible travel",
  IP_COUNTRY_MISMATCH: "IP country mismatch",
  AI_CONTINUITY_MISMATCH: "Continuity mismatch",
  AI_CONTINUITY_UNVERIFIED: "Continuity unverified",
};

function formatCaptureWarningLabel(code: string): string {
  const known = CAPTURE_WARNING_LABELS[code as CaptureWarningCode];
  if (known) {
    return known;
  }
  const normalized = code.replaceAll("_", " ").toLowerCase();
  return normalized.charAt(0).toUpperCase() + normalized.slice(1);
}

function ForensicBadge({
  tone,
  icon,
  children,
}: {
  tone: ForensicTone;
  icon: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-xs leading-none tabular-nums",
        FORENSIC_TONE_CLASSES[tone],
      )}
    >
      {icon}
      <span>{children}</span>
    </span>
  );
}

function EvidencePhoto({
  url,
  alt,
  title,
}: {
  url: string;
  alt: string;
  title: string;
}) {
  const [isOpen, setIsOpen] = useState(false);

  return (
    <figure className="min-w-0 overflow-hidden rounded-xl border border-border bg-card">
      <button
        type="button"
        onClick={() => setIsOpen(true)}
        aria-label={`View full photo: ${alt}`}
        className="block w-full bg-muted/40 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
      >
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={url}
          alt={alt}
          className="max-h-64 w-full bg-muted/40 object-contain"
          loading="lazy"
        />
      </button>
      <figcaption className="border-t border-border p-2">
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="min-h-11 w-full"
          onClick={() => setIsOpen(true)}
        >
          <Maximize2 className="size-4" aria-hidden="true" />
          View Full Photo
        </Button>
      </figcaption>
      <Dialog open={isOpen} onOpenChange={setIsOpen}>
        <DialogContent className="max-h-[92dvh] w-[calc(100vw-2rem)] max-w-2xl overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="font-sans text-xl font-bold leading-none tracking-[-0.015em]">
              {title}
            </DialogTitle>
            <DialogDescription>
              Full-size uncropped photo for inspecting tree codes and foliage
              details.
            </DialogDescription>
          </DialogHeader>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={url}
            alt={alt}
            className="mx-auto h-auto max-h-[75dvh] w-auto max-w-full rounded-lg border border-border bg-muted/40 object-contain"
          />
        </DialogContent>
      </Dialog>
    </figure>
  );
}

const JuryTab = ({
  accessToken,
  sessionId,
  profile,
  nowIso,
}: JuryTabProps) => {
  const router = useRouter();
  const queryClient = useQueryClient();
  const canJudge =
    profile.trustTier === "STEWARD" || profile.trustTier === "GUARDIAN";
  const suspendedUntil = profile.stewardSuspendedUntil;
  const nowMs = new Date(nowIso).getTime();
  const isSuspended =
    suspendedUntil !== null &&
    Number.isFinite(nowMs) &&
    new Date(suspendedUntil).getTime() > nowMs;

  const [assignment, setAssignment] = useState<JuryAssignment | null>(null);
  const [isAuthentic, setIsAuthentic] = useState<boolean | null>(null);
  const [notes, setNotes] = useState("");
  const [formError, setFormError] = useState<string | null>(null);
  const [emptyMessage, setEmptyMessage] = useState(false);
  const [isClaiming, startClaim] = useTransition();
  const [isSubmitting, startSubmit] = useTransition();
  const [isReleasing, startRelease] = useTransition();
  const safeMediaUrls = (assignment?.mediaUrls ?? []).filter((url) =>
    url.startsWith("https://"),
  );
  const safePriorMediaUrls = (assignment?.priorMediaUrls ?? []).filter((url) =>
    url.startsWith("https://"),
  );
  const captureWarnings = assignment?.captureWarnings ?? [];
  const gpsAccuracyMeters =
    typeof assignment?.gpsAccuracyMeters === "number" &&
    Number.isFinite(assignment.gpsAccuracyMeters)
      ? assignment.gpsAccuracyMeters
      : null;
  const hasForensicSignals =
    assignment !== null &&
    (assignment.aiUnverifiedFlag === true ||
      assignment.hasLandmarkPhoto === true ||
      assignment.matchesPriorLandmark === true ||
      assignment.matchesPriorLandmark === false ||
      gpsAccuracyMeters !== null ||
      captureWarnings.length > 0);
  const hasPoorGpsAccuracy =
    gpsAccuracyMeters !== null &&
    gpsAccuracyMeters >
      verificationV2Config.adaptiveGpsAccuracyThresholdMeters;
  const forensicWarningCount =
    (assignment?.aiUnverifiedFlag === true ? 1 : 0) +
    (assignment?.matchesPriorLandmark === false ? 1 : 0) +
    (hasPoorGpsAccuracy ? 1 : 0) +
    captureWarnings.length;
  const hasWarnings = forensicWarningCount > 0;

  if (!canJudge) {
    return (
      <TrustGate
        title="Steward Jury"
        description="Review photos and vote on stalled tree checks."
        trustTier={profile.trustTier}
        trustScore={profile.trustScore}
        info={
          <p>
            Reviewers look at the photos on their own, then answer Real tree or
            Fake. When{" "}
            {getVerificationQuorum(
              verificationV2Config.juryQuorumMaxVerifications,
            )}{" "}
            of {verificationV2Config.juryQuorumMaxVerifications} reviewers
            agree, the case is settled.
          </p>
        }
      />
    );
  }

  if (isSuspended) {
    return (
      <section className="rounded-xl border border-destructive/40 bg-card p-4 text-card-foreground sm:p-5">
        <div className="flex items-start gap-3">
          <span
            className="flex size-10 shrink-0 items-center justify-center rounded-lg border border-destructive/40 bg-destructive/10 text-destructive"
            aria-hidden="true"
          >
            <Clock className="size-5" />
          </span>
          <div className="flex flex-col gap-1.5">
            <h2 className="font-sans text-xl font-bold leading-none tracking-[-0.015em] text-foreground">
              Steward Jury
            </h2>
            <p className="text-sm leading-relaxed text-muted-foreground">
              Your jury role is paused until{" "}
              <span className="font-medium tabular-nums text-foreground">
                {new Date(suspendedUntil).toLocaleDateString()}
              </span>
              .
            </p>
          </div>
        </div>
      </section>
    );
  }

  function handleClaim() {
    startClaim(async () => {
      setFormError(null);
      const result = await claimJuryAssignment({ accessToken });
      if (!result.success) {
        setAssignment(null);
        if ("empty" in result && result.empty) {
          setEmptyMessage(true);
          return;
        }
        setEmptyMessage(false);
        setFormError(result.error);
        return;
      }

      setEmptyMessage(false);
      setAssignment(result.assignment as JuryAssignment);
      setIsAuthentic(null);
      setNotes("");
    });
  }

  function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    if (!assignment) {
      return;
    }
    if (isAuthentic === null) {
      setFormError("Choose Real tree or Fake or wrong spot.");
      return;
    }

    setFormError(null);
    startSubmit(async () => {
      const result = await submitJuryVote({
        accessToken,
        assignmentId: assignment.assignmentId,
        isAuthentic,
        notes: notes.trim() ? notes.trim() : undefined,
      });
      if (!result.success) {
        setFormError(result.error);
        return;
      }
      toast.success("Jury answer submitted");
      if (result.suspendedUntil) {
        toast.error(
          `Jury role paused until ${new Date(
            result.suspendedUntil,
          ).toLocaleDateString()}`,
        );
      }
      setAssignment(null);
      setIsAuthentic(null);
      setNotes("");
      queryClient.invalidateQueries({ queryKey: ["profile", sessionId] });
      router.refresh();
    });
  }

  function handleRelease() {
    if (!assignment) {
      return;
    }
    const assignmentId = assignment.assignmentId;
    setFormError(null);
    startRelease(async () => {
      const result = await releaseJuryAssignment({
        accessToken,
        assignmentId,
      });
      if (!result.success) {
        if ("inactive" in result && result.inactive) {
          setAssignment(null);
          setIsAuthentic(null);
          setNotes("");
          return;
        }
        setFormError(result.error);
        return;
      }

      setAssignment(null);
      setIsAuthentic(null);
      setNotes("");
      toast.success("Case released");
      queryClient.invalidateQueries({ queryKey: ["profile", sessionId] });
    });
  }

  return (
    <section className="flex flex-col rounded-xl border border-border bg-card p-4 text-card-foreground sm:p-5 gap-4">
      <div className="flex flex-col gap-1.5">
        <div className="flex flex-wrap items-center gap-2">
          <h2 className="font-sans text-xl font-bold leading-none tracking-[-0.015em] text-foreground">
            Steward Jury
          </h2>
          <InfoPopover
            label="How Steward Jury cases work"
            title="Steward Jury rules"
            align="start"
            docsHref="/docs/policing-and-disputes"
            docsLabel="Policing and disputes rules"
          >
            <p>
              Pick up a case to check a tree on your own and help reach{" "}
              {getVerificationQuorum(
                verificationV2Config.juryQuorumMaxVerifications,
              )}{" "}
              of {verificationV2Config.juryQuorumMaxVerifications} answers.
              Each case expires after{" "}
              {verificationV2Config.juryAssignmentTtlMinutes} minutes.
            </p>
          </InfoPopover>
        </div>
        <p className="max-w-2xl text-sm leading-relaxed text-muted-foreground">
          Pick up a case and vote Real tree or Fake from the photos.
        </p>
      </div>

      {!assignment ? (
        <div className="flex flex-col gap-3">
          <Button
            type="button"
            className="min-h-11 w-full sm:w-auto"
            disabled={isClaiming}
            onClick={handleClaim}
          >
            {isClaiming ? (
              <>
                <LoadingAnimation />
                Claiming Case...
              </>
            ) : (
              <>
                <ShieldCheck className="size-4" aria-hidden="true" />
                Pick Up Next Case
              </>
            )}
          </Button>

          {emptyMessage ? (
            <p
              role="status"
              className="rounded-lg border border-dashed border-border bg-muted/40 p-3 text-sm text-muted-foreground"
            >
              No jury cases are waiting right now. Check back soon.
            </p>
          ) : null}

          {formError ? (
            <p role="alert" className="text-sm font-medium text-destructive">
              {formError}
            </p>
          ) : null}
        </div>
      ) : (
        <form onSubmit={handleSubmit} noValidate className="flex flex-col gap-5">
          <div className="flex flex-wrap items-start justify-between gap-2 border-b border-border pb-3">
            <div className="flex flex-col gap-1">
              <h3 className="font-sans text-2xl font-extrabold leading-none tracking-[-0.015em] text-foreground tabular-nums">
                Case #{assignment.assignmentId.slice(-6)}
              </h3>
              <p className="text-sm text-muted-foreground">
                {MILESTONE_STAGE_LABELS[assignment.stage]} check
              </p>
            </div>
            <p className="inline-flex items-center gap-1.5 text-xs tabular-nums text-muted-foreground">
              <Clock className="size-3.5" aria-hidden="true" />
              Expires{" "}
              {new Date(assignment.expiresAt).toLocaleTimeString([], {
                hour: "2-digit",
                minute: "2-digit",
              })}
            </p>
          </div>

          <dl className="grid gap-2 text-xs sm:grid-cols-3">
            <div className="min-w-0 rounded-lg border border-border bg-background px-3 py-2.5">
              <dt className="text-muted-foreground">Photo check</dt>
              <dd className="mt-1 font-medium text-foreground">
                {assignment.exifStatus}
              </dd>
            </div>
            <div className="min-w-0 rounded-lg border border-border bg-background px-3 py-2.5">
              <dt className="text-muted-foreground">Tree location</dt>
              <dd className="mt-1 break-words font-mono text-foreground tabular-nums">
                {assignment.latitude.toFixed(5)},{" "}
                {assignment.longitude.toFixed(5)}
              </dd>
            </div>
            <div className="min-w-0 rounded-lg border border-border bg-background px-3 py-2.5">
              <dt className="text-muted-foreground">Photos</dt>
              <dd className="mt-1 font-medium tabular-nums text-foreground">
                {safeMediaUrls.length}
              </dd>
            </div>
          </dl>

          {assignment.contestReason?.trim() ? (
            <div className="flex flex-col rounded-lg border border-border bg-muted/40 p-3 gap-1.5">
              <h3 className="font-sans text-sm font-bold text-foreground">
                Planter Contest Note
              </h3>
              <p className="break-words text-sm leading-relaxed text-muted-foreground">
                {assignment.contestReason}
              </p>
            </div>
          ) : null}

          {hasForensicSignals ? (
            <CollapsibleSection
              key={assignment.assignmentId}
              title="Inspection details"
              summary={
                hasWarnings
                  ? `${forensicWarningCount} warning${
                      forensicWarningCount === 1 ? "" : "s"
                    } flagged — review before voting`
                  : "Neutral capture metadata"
              }
              badge={
                hasWarnings ? (
                  <span className="inline-flex items-center gap-1 rounded-full border border-warning/40 bg-warning/10 px-2 py-0.5 text-xs font-medium text-warning">
                    <AlertTriangle className="size-3" aria-hidden="true" />
                    Review warnings
                  </span>
                ) : undefined
              }
              defaultOpen={hasWarnings}
            >
              <div className="flex flex-col gap-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3
                    id="jury-forensic-heading"
                    className="font-sans text-sm font-bold text-foreground"
                  >
                    Forensic signals
                  </h3>
                </div>
                <div className="flex flex-wrap items-center gap-1.5">
                {assignment.aiUnverifiedFlag ? (
                  <ForensicBadge
                    tone="warning"
                    icon={
                      <BrainCircuit className="size-3.5" aria-hidden="true" />
                    }
                  >
                    AI unverified
                  </ForensicBadge>
                ) : null}
                {assignment.hasLandmarkPhoto ? (
                  <ForensicBadge
                    tone="info"
                    icon={
                      <Mountain className="size-3.5" aria-hidden="true" />
                    }
                  >
                    Wide-angle landmark
                  </ForensicBadge>
                ) : null}
                {assignment.matchesPriorLandmark === true ? (
                  <ForensicBadge
                    tone="success"
                    icon={<Camera className="size-3.5" aria-hidden="true" />}
                  >
                    Landmark match
                  </ForensicBadge>
                ) : null}
                {assignment.matchesPriorLandmark === false ? (
                  <ForensicBadge
                    tone="destructive"
                    icon={<Camera className="size-3.5" aria-hidden="true" />}
                  >
                    Landmark mismatch
                  </ForensicBadge>
                ) : null}
                {gpsAccuracyMeters !== null ? (
                  <ForensicBadge
                    tone={
                      gpsAccuracyMeters >
                      verificationV2Config.adaptiveGpsAccuracyThresholdMeters
                        ? "warning"
                        : "info"
                    }
                    icon={
                      <Crosshair className="size-3.5" aria-hidden="true" />
                    }
                  >
                    GPS accuracy ±{Math.round(gpsAccuracyMeters)} m
                  </ForensicBadge>
                ) : null}
                {captureWarnings.map((warning) => (
                  <ForensicBadge
                    key={warning}
                    tone={
                      HIGH_RISK_JURY_WARNINGS.has(
                        warning as CaptureWarningCode,
                      )
                        ? "warning"
                        : "neutral"
                    }
                    icon={
                      <AlertTriangle className="size-3.5" aria-hidden="true" />
                    }
                  >
                    {formatCaptureWarningLabel(warning)}
                  </ForensicBadge>
                ))}
                </div>
              </div>
            </CollapsibleSection>
          ) : null}

          <div className="flex flex-col gap-2">
            <h3 className="font-sans text-sm font-bold text-foreground">
              Check Photos
            </h3>
            {safeMediaUrls.length > 0 ? (
              <div className="grid gap-3 sm:grid-cols-2">
                {safeMediaUrls.map((url, index) => (
                  <EvidencePhoto
                    key={`${url}-${index}`}
                    url={url}
                    alt={`Case photo ${index + 1}`}
                    title={`Case Photo ${index + 1}`}
                  />
                ))}
              </div>
            ) : (
              <p className="rounded-lg border border-dashed border-border bg-muted/40 p-3 text-sm text-muted-foreground">
                There are no photos attached to this case.
              </p>
            )}
          </div>

          {safePriorMediaUrls.length > 0 ? (
            <div className="flex flex-col gap-2">
              <h3 className="font-sans text-sm font-bold text-foreground">
                Earlier Photos
              </h3>
              <div className="grid gap-3 sm:grid-cols-3">
                {safePriorMediaUrls.map((url, index) => (
                  <EvidencePhoto
                    key={`${url}-${index}`}
                    url={url}
                    alt={`Earlier photo ${index + 1}`}
                    title={`Earlier Photo ${index + 1}`}
                  />
                ))}
              </div>
            </div>
          ) : null}

          <fieldset className="flex flex-col gap-2">
            <legend className="text-sm font-medium leading-none">
              Does this look like a real tree at this check?
            </legend>
            <div className="grid grid-cols-2 gap-2">
              <Button
                type="button"
                variant={isAuthentic === true ? "success" : "outline"}
                aria-pressed={isAuthentic === true}
                disabled={isSubmitting}
                className={cn(
                  "min-h-11 w-full",
                  isAuthentic === true ? "border-success" : "border-border",
                )}
                onClick={() => {
                  setIsAuthentic(true);
                  setFormError(null);
                }}
              >
                <CheckCircle2 className="size-4" aria-hidden="true" />
                Real tree
              </Button>
              <Button
                type="button"
                variant={isAuthentic === false ? "destructive" : "outline"}
                aria-pressed={isAuthentic === false}
                disabled={isSubmitting}
                className={cn(
                  "min-h-11 w-full",
                  isAuthentic === false
                    ? "border-destructive"
                    : "border-border",
                )}
                onClick={() => {
                  setIsAuthentic(false);
                  setFormError(null);
                }}
              >
                <XCircle className="size-4" aria-hidden="true" />
                Fake or wrong spot
              </Button>
            </div>
          </fieldset>

          <div className="flex flex-col gap-2">
            <Label htmlFor="jury-notes">Notes (optional)</Label>
            <Textarea
              id="jury-notes"
              value={notes}
              maxLength={500}
              disabled={isSubmitting}
              placeholder="Share what you saw in the photos..."
              onChange={(event) => setNotes(event.target.value)}
            />
          </div>

          {formError ? (
            <p role="alert" className="text-sm font-medium text-destructive">
              {formError}
            </p>
          ) : null}

          <div className="flex flex-col gap-2 sm:flex-row">
            <Button
              type="submit"
              className="min-h-11 w-full sm:flex-1"
              disabled={isSubmitting || isReleasing || isAuthentic === null}
            >
              {isSubmitting ? (
                <>
                  <LoadingAnimation />
                  Submitting answer...
                </>
              ) : (
                <>
                  <Scale className="size-4" aria-hidden="true" />
                  Submit Answer
                </>
              )}
            </Button>
            <Button
              type="button"
              variant="outline"
              className="min-h-11 w-full sm:w-auto"
              disabled={isSubmitting || isReleasing}
              onClick={handleRelease}
            >
              {isReleasing ? (
                <>
                  <LoadingAnimation />
                  Releasing Case...
                </>
              ) : (
                "Release Case"
              )}
            </Button>
          </div>
        </form>
      )}
    </section>
  );
};

export default JuryTab;
