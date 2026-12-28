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
  submitDisputeVote,
} from "@/actions/tree/dispute-panel";
import { StatusBadge } from "@/components/app/operate-primitives";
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
  treeId: string;
  reportText: string;
  treeIsAuthentic: boolean;
  milestoneStage: MilestoneStage | null;
  latitude: number;
  longitude: number;
  mediaUrls: string[];
};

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
    <figure className="min-w-0 overflow-hidden rounded-sm border border-border bg-card">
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
          <Maximize2 className="h-4 w-4" aria-hidden="true" />
          View Full Photo
        </Button>
      </figcaption>
      <Dialog open={isOpen} onOpenChange={setIsOpen}>
        <DialogContent className="max-h-[92dvh] w-[calc(100vw-2rem)] max-w-2xl overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="font-display text-xl font-bold uppercase leading-none tracking-[-0.015em]">
              {title}
            </DialogTitle>
            <DialogDescription>
              Full-size uncropped photo for reviewing the Tree Report evidence.
            </DialogDescription>
          </DialogHeader>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={url}
            alt={alt}
            className="mx-auto h-auto max-h-[75dvh] w-auto max-w-full rounded-sm border border-border bg-muted/40 object-contain"
          />
          <div className="flex flex-col gap-2 sm:flex-row sm:justify-end">
            <Button
              asChild
              variant="outline"
              className="min-h-11 w-full sm:w-auto"
            >
              <a href={url} target="_blank" rel="noreferrer noopener">
                <ExternalLink className="h-4 w-4" aria-hidden="true" />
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
  const safeMediaUrls = (assignment?.mediaUrls ?? []).filter((url) =>
    url.startsWith("https://"),
  );

  if (!canJudge) {
    return (
      <TrustGate
        title="Dispute Panel"
        description="Review escalated Tree Reports on a 3-member panel. A unanimous 3-of-3 vote resolves the report automatically; split panels escalate to an Admin."
        trustTier={profile.trustTier}
        trustScore={profile.trustScore}
      />
    );
  }

  if (isSuspended) {
    return (
      <section className="rounded-sm border border-destructive/40 bg-card p-4 text-card-foreground sm:p-5">
        <div className="flex items-start gap-3">
          <span
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-sm border border-destructive/40 bg-destructive/10 text-destructive"
            aria-hidden="true"
          >
            <Clock className="h-5 w-5" />
          </span>
          <div className="space-y-1.5">
            <h2 className="font-display text-xl font-bold uppercase leading-none tracking-[-0.015em] text-foreground">
              Dispute Panel
            </h2>
            <p className="text-sm leading-relaxed text-muted-foreground">
              Your dispute panel privileges are suspended until{" "}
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
      setFormError("Vote AGREED or DECLINED.");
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
        toast.info("Dispute escalated to an Admin");
      } else {
        toast.success("Dispute panel vote recorded");
      }

      setAssignment(null);
      setVote(null);
      setNotes("");
      queryClient.invalidateQueries({ queryKey: ["profile", sessionId] });
    });
  }

  return (
    <section className="space-y-4 rounded-sm border border-border bg-card p-4 text-card-foreground sm:p-5">
      <div className="space-y-1.5">
        <h2 className="font-display text-xl font-bold uppercase leading-none tracking-[-0.015em] text-foreground">
          Dispute Panel
        </h2>
        <p className="max-w-2xl text-sm leading-relaxed text-muted-foreground">
          Arbitrate escalated Tree Reports as part of a 3-member panel. Panel
          decisions time out after {verificationV2Config.disputePanelTimeoutHours}{" "}
          hours.
        </p>
      </div>

      {!assignment ? (
        <div className="space-y-3">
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
                <Scale className="h-4 w-4" aria-hidden="true" />
                Claim Next Dispute Case
              </>
            )}
          </Button>

          {emptyMessage ? (
            <p
              role="status"
              className="rounded-sm border border-dashed border-border bg-muted/40 p-3 text-sm text-muted-foreground"
            >
              No dispute panel cases are available right now. Check back soon.
            </p>
          ) : null}

          {formError ? (
            <p role="alert" className="text-sm font-medium text-destructive">
              {formError}
            </p>
          ) : null}
        </div>
      ) : (
        <form onSubmit={handleSubmit} noValidate className="space-y-5">
          <div className="flex flex-wrap items-start justify-between gap-2 border-b border-border pb-3">
            <div className="space-y-1">
              <h3 className="font-display text-2xl font-extrabold uppercase leading-none tracking-[-0.015em] text-foreground tabular-nums">
                Dispute #{assignment.reportId.slice(-6)}
              </h3>
              <p className="text-sm text-muted-foreground">
                Review the Tree Report and return your panel vote.
              </p>
            </div>
            <p className="inline-flex items-center gap-1.5 text-xs tabular-nums text-muted-foreground">
              <Clock className="h-3.5 w-3.5" aria-hidden="true" />
              Due{" "}
              {new Date(assignment.expiresAt).toLocaleString([], {
                month: "short",
                day: "numeric",
                hour: "2-digit",
                minute: "2-digit",
              })}
            </p>
          </div>

          <section
            aria-labelledby="dispute-case-facts-heading"
            className="space-y-4 rounded-sm border border-border bg-background p-4"
          >
            <div className="space-y-1.5">
              <h3
                id="dispute-case-facts-heading"
                className="font-display text-base font-bold uppercase leading-none tracking-[-0.015em] text-foreground"
              >
                Tree Report
              </h3>
              <p className="whitespace-pre-line break-words text-sm leading-relaxed text-foreground">
                {assignment.reportText}
              </p>
            </div>

            <dl className="grid gap-2 sm:grid-cols-2">
              <div className="min-w-0 rounded-sm border border-border bg-card px-3 py-2.5">
                <dt className="text-xs text-muted-foreground">Tree</dt>
                <dd className="mt-1 flex flex-wrap items-center gap-2 text-sm font-medium text-foreground">
                  <span className="tabular-nums">
                    Tree #{assignment.treeId.slice(-6)}
                  </span>
                  <StatusBadge
                    tone={
                      assignment.treeIsAuthentic ? "success" : "destructive"
                    }
                    icon={
                      assignment.treeIsAuthentic ? (
                        <CheckCircle2 aria-hidden="true" />
                      ) : (
                        <XCircle aria-hidden="true" />
                      )
                    }
                  >
                    {assignment.treeIsAuthentic
                      ? "Authentic"
                      : "Marked Fake"}
                  </StatusBadge>
                </dd>
              </div>
              <div className="min-w-0 rounded-sm border border-border bg-card px-3 py-2.5">
                <dt className="text-xs text-muted-foreground">
                  Tree Milestone
                </dt>
                <dd className="mt-1 text-sm font-medium text-foreground">
                  {assignment.milestoneStage
                    ? MILESTONE_STAGE_LABELS[assignment.milestoneStage]
                    : "No milestone linked"}
                </dd>
              </div>
              <div className="min-w-0 rounded-sm border border-border bg-card px-3 py-2.5 sm:col-span-2">
                <dt className="text-xs text-muted-foreground">
                  Tree Coordinates
                </dt>
                <dd className="mt-1 break-words font-mono text-sm text-foreground tabular-nums">
                  {assignment.latitude.toFixed(5)},{" "}
                  {assignment.longitude.toFixed(5)}
                </dd>
              </div>
            </dl>

            {safeMediaUrls.length > 0 ? (
              <div className="space-y-2">
                <h4 className="font-display text-sm font-bold uppercase tracking-[0.04em] text-foreground">
                  Evidence Photos
                </h4>
                <div className="grid gap-3 sm:grid-cols-2">
                  {safeMediaUrls.map((url, index) => (
                    <EvidencePhoto
                      key={`${url}-${index}`}
                      url={url}
                      alt={`Dispute evidence photo ${index + 1}`}
                      title={`Dispute Evidence Photo ${index + 1}`}
                    />
                  ))}
                </div>
              </div>
            ) : (
              <p className="rounded-sm border border-dashed border-border bg-card p-3 text-sm text-muted-foreground">
                No image evidence is attached to this case.
              </p>
            )}
          </section>

          <fieldset className="space-y-2">
            <legend className="text-sm font-medium leading-none">
              Your panel vote
            </legend>
            <p className="text-xs leading-relaxed text-muted-foreground">
              Choose AGREED to uphold the Tree Report or DECLINED to dismiss it.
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
                <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                Agreed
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
                <XCircle className="h-4 w-4" aria-hidden="true" />
                Declined
              </Button>
            </div>
          </fieldset>

          <div className="space-y-2">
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
              placeholder="Explain the basis for your panel vote..."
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
                  Submitting Vote...
                </>
              ) : (
                <>
                  <Scale className="h-4 w-4" aria-hidden="true" />
                  Submit Panel Vote
                </>
              )}
            </Button>
            <Button
              type="button"
              variant="outline"
              className="min-h-11 w-full sm:w-auto"
              disabled={isSubmitting}
              onClick={() => {
                setAssignment(null);
                setFormError(null);
              }}
            >
              Close Case
            </Button>
          </div>
        </form>
      )}
    </section>
  );
};

export default DisputePanelTab;
