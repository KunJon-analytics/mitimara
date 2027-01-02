"use client";

import { useQueryClient } from "@tanstack/react-query";
import {
  CheckCircle2,
  Clock,
  ExternalLink,
  Maximize2,
  Scale,
  XCircle,
} from "lucide-react";
import { useState, useTransition } from "react";
import { toast } from "sonner";

import {
  claimDisputeCase,
  releaseDisputeCase,
  submitDisputeVote,
} from "@/actions/tree/dispute-panel";
import { InfoPopover } from "@/components/app/info-surface";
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
import { verificationV2Config } from "@/config/rules";
import type { MilestoneStage } from "@/generated/prisma/enums";
import { MILESTONE_STAGE_LABELS } from "@/lib/app/status-mappers";
import type { ProfileData } from "@/lib/validations/profile";
import { cn } from "@/lib/utils";
import TrustGate from "./trust-gate";

type DisputePanelTabProps = {
  accessToken: string;
  sessionId: string;
  profile: NonNullable<ProfileData>;
  nowIso: string;
};

type DisputeAssignment = {
  reportId: string;
  expiresAt: Date | string;
  reportDueAt: Date | string;
  treeId: string;
  reportText: string;
  milestoneStage: MilestoneStage | null;
  latitude: number;
  longitude: number;
  mediaUrls: string[];
};

function formatDeadline(value: Date | string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    return "—";
  }
  return date.toLocaleString([], {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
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
              Full-size photo for reading the tree report.
            </DialogDescription>
          </DialogHeader>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={url}
            alt={alt}
            className="mx-auto h-auto max-h-[75dvh] w-auto max-w-full rounded-lg border border-border bg-muted/40 object-contain"
          />
          <div className="flex flex-col gap-2 sm:flex-row sm:justify-end">
            <Button
              asChild
              variant="outline"
              className="min-h-11 w-full sm:w-auto"
            >
              <a href={url} target="_blank" rel="noreferrer noopener">
                <ExternalLink className="size-4" aria-hidden="true" />
                Open original
              </a>
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </figure>
  );
}

const DisputePanelTab = ({
  accessToken,
  sessionId,
  profile,
  nowIso,
}: DisputePanelTabProps) => {
  const queryClient = useQueryClient();
  const canJudge =
    profile.trustTier === "STEWARD" || profile.trustTier === "GUARDIAN";
  const suspendedUntil = profile.stewardSuspendedUntil;
  const nowMs = new Date(nowIso).getTime();
  const isSuspended =
    suspendedUntil !== null &&
    Number.isFinite(nowMs) &&
    new Date(suspendedUntil).getTime() > nowMs;

  const [assignment, setAssignment] = useState<DisputeAssignment | null>(null);
  const [vote, setVote] = useState<"AGREED" | "DECLINED" | null>(null);
  const [notes, setNotes] = useState("");
  const [formError, setFormError] = useState<string | null>(null);
  const [emptyMessage, setEmptyMessage] = useState(false);
  const [isClaiming, startClaim] = useTransition();
  const [isSubmitting, startSubmit] = useTransition();
  const [isReleasing, startRelease] = useTransition();
  const safeMediaUrls = (assignment?.mediaUrls ?? []).filter((url) =>
    url.startsWith("https://"),
  );

  if (!canJudge) {
    return (
      <TrustGate
        title="Dispute Panel"
        description="Settle escalated tree reports with two other reviewers."
        trustTier={profile.trustTier}
        trustScore={profile.trustScore}
        info={
          <p>
            If all {verificationV2Config.disputePanelSize} reviewers agree, the
            report is closed right away. If the panel splits, an Admin makes
            the final call.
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
              Dispute Panel
            </h2>
            <p className="text-sm leading-relaxed text-muted-foreground">
              Your dispute panel role is paused until{" "}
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
      const result = await claimDisputeCase({ accessToken });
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
      setAssignment(result.assignment);
      setVote(null);
      setNotes("");
    });
  }

  function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    if (!assignment) {
      return;
    }
    if (vote === null) {
      setFormError("Choose Upheld or Dismissed.");
      return;
    }
    if (notes.trim().length < 10) {
      setFormError("Notes must be at least 10 characters.");
      return;
    }

    setFormError(null);
    startSubmit(async () => {
      const result = await submitDisputeVote({
        accessToken,
        reportId: assignment.reportId,
        vote,
        notes: notes.trim(),
      });
      if (!result.success) {
        setFormError(result.error);
        return;
      }

      if (result.autoResolved) {
        toast.success(
          `Dispute resolved: ${result.resolution ?? "closed"}`,
        );
      } else if (result.escalatedToAdmin) {
        toast.info("Case sent to an Admin");
      } else {
        toast.success("Panel decision recorded");
      }

      setAssignment(null);
      setVote(null);
      setNotes("");
      queryClient.invalidateQueries({ queryKey: ["profile", sessionId] });
    });
  }

  function handleRelease() {
    if (!assignment) {
      return;
    }
    const reportId = assignment.reportId;
    setFormError(null);
    startRelease(async () => {
      const result = await releaseDisputeCase({
        accessToken,
        reportId,
      });
      if (!result.success) {
        if ("inactive" in result && result.inactive) {
          setAssignment(null);
          setVote(null);
          setNotes("");
          return;
        }
        setFormError(result.error);
        return;
      }

      setAssignment(null);
      setVote(null);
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
            Dispute Panel
          </h2>
          <InfoPopover
            label="How Dispute Panel cases work"
            title="Dispute Panel rules"
            align="start"
            docsHref="/docs/policing-and-disputes"
            docsLabel="Policing and disputes rules"
          >
            <p>
              Work with two other reviewers to settle escalated tree reports.
              Each panel has{" "}
              {verificationV2Config.disputePanelTimeoutHours} hours to decide
              before it moves to an Admin.
            </p>
          </InfoPopover>
        </div>
        <p className="max-w-2xl text-sm leading-relaxed text-muted-foreground">
          Read the tree report and vote Upheld or Dismissed.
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
                <Scale className="size-4" aria-hidden="true" />
                Pick Up Next Dispute Case
              </>
            )}
          </Button>

          {emptyMessage ? (
            <p
              role="status"
              className="rounded-lg border border-dashed border-border bg-muted/40 p-3 text-sm text-muted-foreground"
            >
              No dispute cases are waiting right now. Check back soon.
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
                Dispute #{assignment.reportId.slice(-6)}
              </h3>
              <p className="text-sm text-muted-foreground">
                Read the tree report and share your decision.
              </p>
            </div>
            <dl className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs tabular-nums text-muted-foreground">
              <div className="inline-flex items-center gap-1.5">
                <Clock className="size-3.5" aria-hidden="true" />
                <dt>Lease ends</dt>
                <dd className="font-medium text-foreground">
                  {formatDeadline(assignment.expiresAt)}
                </dd>
              </div>
              <div className="inline-flex items-center gap-1.5">
                <dt>Panel deadline</dt>
                <dd className="font-medium text-foreground">
                  {formatDeadline(assignment.reportDueAt)}
                </dd>
              </div>
            </dl>
          </div>

          <section
            aria-labelledby="dispute-case-facts-heading"
            className="flex flex-col rounded-xl border border-border bg-background p-4 gap-4"
          >
            <div className="flex flex-col gap-1.5">
              <h3
                id="dispute-case-facts-heading"
                className="font-sans text-base font-bold leading-none tracking-[-0.015em] text-foreground"
              >
                Tree Report
              </h3>
              <p className="whitespace-pre-line break-words text-sm leading-relaxed text-foreground">
                {assignment.reportText}
              </p>
            </div>

            <dl className="grid gap-2 sm:grid-cols-2">
              <div className="min-w-0 rounded-lg border border-border bg-card px-3 py-2.5">
                <dt className="text-xs text-muted-foreground">Tree</dt>
                <dd className="mt-1 text-sm font-medium text-foreground tabular-nums">
                  Tree #{assignment.treeId.slice(-6)}
                </dd>
              </div>
              <div className="min-w-0 rounded-lg border border-border bg-card px-3 py-2.5">
                <dt className="text-xs text-muted-foreground">
                  Tree Check
                </dt>
                <dd className="mt-1 text-sm font-medium text-foreground">
                  {assignment.milestoneStage
                    ? MILESTONE_STAGE_LABELS[assignment.milestoneStage]
                    : "No check linked"}
                </dd>
              </div>
              <div className="min-w-0 rounded-lg border border-border bg-card px-3 py-2.5 sm:col-span-2">
                <dt className="text-xs text-muted-foreground">
                  Tree Location
                </dt>
                <dd className="mt-1 break-words font-mono text-sm text-foreground tabular-nums">
                  {assignment.latitude.toFixed(5)},{" "}
                  {assignment.longitude.toFixed(5)}
                </dd>
              </div>
            </dl>

            {safeMediaUrls.length > 0 ? (
              <div className="flex flex-col gap-2">
                <h4 className="font-sans text-sm font-bold text-foreground">
                  Photos
                </h4>
                <div className="grid gap-3 sm:grid-cols-2">
                  {safeMediaUrls.map((url, index) => (
                    <EvidencePhoto
                      key={`${url}-${index}`}
                      url={url}
                      alt={`Dispute photo ${index + 1}`}
                      title={`Dispute Photo ${index + 1}`}
                    />
                  ))}
                </div>
              </div>
            ) : (
              <p className="rounded-xl border border-dashed border-border bg-card p-3 text-sm text-muted-foreground">
                There are no photos attached to this case.
              </p>
            )}
          </section>

          <fieldset className="flex flex-col gap-2">
            <legend className="text-sm font-medium leading-none">
              Your decision
            </legend>
            <p className="text-xs leading-relaxed text-muted-foreground">
              Choose Upheld to support the tree report, or Dismissed to close
              it.
            </p>
            <div className="grid grid-cols-2 gap-2">
              <Button
                type="button"
                variant={vote === "AGREED" ? "success" : "outline"}
                aria-pressed={vote === "AGREED"}
                disabled={isSubmitting}
                className={cn(
                  "min-h-11 w-full",
                  vote === "AGREED" ? "border-success" : "border-border",
                )}
                onClick={() => {
                  setVote("AGREED");
                  setFormError(null);
                }}
              >
                <CheckCircle2 className="size-4" aria-hidden="true" />
                Upheld
              </Button>
              <Button
                type="button"
                variant={vote === "DECLINED" ? "destructive" : "outline"}
                aria-pressed={vote === "DECLINED"}
                disabled={isSubmitting}
                className={cn(
                  "min-h-11 w-full",
                  vote === "DECLINED"
                    ? "border-destructive"
                    : "border-border",
                )}
                onClick={() => {
                  setVote("DECLINED");
                  setFormError(null);
                }}
              >
                <XCircle className="size-4" aria-hidden="true" />
                Dismissed
              </Button>
            </div>
          </fieldset>

          <div className="flex flex-col gap-2">
            <div className="flex items-center justify-between gap-2">
              <Label htmlFor="dispute-notes">Panel Notes</Label>
              <span className="text-xs tabular-nums text-muted-foreground">
                {notes.trim().length}/10 min
              </span>
            </div>
            <Textarea
              id="dispute-notes"
              value={notes}
              maxLength={500}
              required
              disabled={isSubmitting}
              placeholder="Explain why you chose Upheld or Dismissed..."
              aria-invalid={formError ? true : undefined}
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
              disabled={
                isSubmitting || vote === null || notes.trim().length < 10
              }
            >
              {isSubmitting ? (
                <>
                  <LoadingAnimation />
                  Submitting decision...
                </>
              ) : (
                <>
                  <Scale className="size-4" aria-hidden="true" />
                  Submit Decision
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

export default DisputePanelTab;
