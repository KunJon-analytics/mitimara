"use client";

import { useEffect, useState } from "react";
import { Check, EyeOff, Share2 } from "lucide-react";
import { toast } from "sonner";

import useCurrentSession from "@/components/providers/session-provider";
import { Button } from "@/components/ui/button";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { useMarkOnboardingProofShared } from "@/hooks/queries/use-onboarding";
import {
  buildAdoptionProofCard,
  buildMilestoneProofCard,
  buildPayoutProofCard,
  shareViaPiOrFallback,
  type ProofAdoptionScope,
  type ProofMilestoneStage,
  type ProofPayoutKind,
} from "@/lib/share/proof-card";
import { cn } from "@/lib/utils";

type CommonProofShareButtonProps = {
  className?: string;
  referrerUsername?: string | null;
};

export type MilestoneProofShareButtonProps = CommonProofShareButtonProps & {
  kind: "milestone";
  treeId: string;
  shortId?: string;
  speciesName?: string | null;
  stage: ProofMilestoneStage;
  verifiedAt?: Date | string | null;
  isPublicExactPin: boolean;
  latitude?: number | null;
  longitude?: number | null;
  h3Res9?: string | null;
  countryCode?: string | null;
  imageUrl?: string | null;
};

export type PayoutProofShareButtonProps = CommonProofShareButtonProps & {
  kind: "payout";
  payoutKind: ProofPayoutKind;
  label: string;
  amountPi?: number | null;
  claimedAt?: Date | string | null;
  txUrl?: string | null;
};

export type AdoptionProofShareButtonProps = CommonProofShareButtonProps & {
  kind: "adoption";
  adoptionScope?: ProofAdoptionScope;
  treeId?: string;
  h3Res8?: string;
  label?: string | null;
  guardianName?: string | null;
  dedication?: string | null;
  isFirstGuardian?: boolean;
  activatedAt?: Date | string | null;
  isPublicExactPin?: boolean;
  latitude?: number | null;
  longitude?: number | null;
  zoneCode?: string | null;
  countryCode?: string | null;
};

export type ProofCardShareButtonProps =
  | MilestoneProofShareButtonProps
  | PayoutProofShareButtonProps
  | AdoptionProofShareButtonProps;

type ShareableCard = {
  title: string;
  text: string;
  shareUrl: string;
};

export function ProofCardShareButton(props: ProofCardShareButtonProps) {
  const { session } = useCurrentSession();
  const markProofShared = useMarkOnboardingProofShared();
  const [justShared, setJustShared] = useState(false);
  const [isSharing, setIsSharing] = useState(false);
  const [hideAmount, setHideAmount] = useState(false);
  const [popoverOpen, setPopoverOpen] = useState(false);

  useEffect(() => {
    if (!justShared) return;
    const timer = window.setTimeout(() => setJustShared(false), 2000);
    return () => window.clearTimeout(timer);
  }, [justShared]);

  const resolvedReferrer =
    props.referrerUsername === undefined
      ? session.isLoggedIn
        ? session.username
        : null
      : props.referrerUsername;

  async function shareCard(card: ShareableCard): Promise<boolean> {
    setIsSharing(true);
    try {
      const result = await shareViaPiOrFallback({
        title: card.title,
        text: card.text,
        url: card.shareUrl,
      });
      if (result.cancelled) {
        return false;
      }
      toast.success(
        result.method === "clipboard" ? "Proof link copied" : "Proof shared",
      );
      if (session.isLoggedIn) {
        markProofShared.mutate();
      }
      setJustShared(true);
      return true;
    } catch {
      toast.error(
        "Could not share this proof card. Try copying the link from your browser.",
      );
      return false;
    } finally {
      setIsSharing(false);
    }
  }

  if (props.kind === "milestone") {
    const handleMilestoneShare = async () => {
      const origin =
        typeof window !== "undefined" ? window.location.origin : "";
      const card = buildMilestoneProofCard({
        origin,
        treeId: props.treeId,
        shortId: props.shortId,
        speciesName: props.speciesName,
        stage: props.stage,
        verifiedAt: props.verifiedAt,
        isPublicExactPin: props.isPublicExactPin,
        latitude: props.latitude,
        longitude: props.longitude,
        h3Res9: props.h3Res9,
        countryCode: props.countryCode,
        imageUrl: props.imageUrl,
        referrerUsername: resolvedReferrer,
      });
      await shareCard(card);
    };

    return (
      <Button
        type="button"
        variant="outline"
        className={cn("min-h-11", props.className)}
        disabled={isSharing}
        aria-label="Share botanical proof card"
        onClick={() => {
          void handleMilestoneShare();
        }}
      >
        {justShared ? (
          <Check className="size-4" aria-hidden="true" />
        ) : (
          <Share2 className="size-4" aria-hidden="true" />
        )}
        <span>{justShared ? "Shared" : "Share proof"}</span>
      </Button>
    );
  }

  if (props.kind === "adoption") {
    const handleAdoptionShare = async () => {
      const origin =
        typeof window !== "undefined" ? window.location.origin : "";
      const card = buildAdoptionProofCard({
        origin,
        scope: props.adoptionScope ?? (props.h3Res8 && !props.treeId ? "hex" : "tree"),
        treeId: props.treeId,
        h3Res8: props.h3Res8,
        label: props.label,
        guardianName: props.guardianName,
        dedication: props.dedication,
        isFirstGuardian: props.isFirstGuardian,
        activatedAt: props.activatedAt,
        isPublicExactPin: props.isPublicExactPin ?? false,
        latitude: props.latitude,
        longitude: props.longitude,
        zoneCode: props.zoneCode,
        countryCode: props.countryCode,
        referrerUsername: resolvedReferrer,
      });
      await shareCard(card);
    };

    return (
      <Button
        type="button"
        variant="outline"
        className={cn("min-h-11", props.className)}
        disabled={isSharing}
        aria-label="Share adoption proof card"
        onClick={() => {
          void handleAdoptionShare();
        }}
      >
        {justShared ? (
          <Check className="size-4" aria-hidden="true" />
        ) : (
          <Share2 className="size-4" aria-hidden="true" />
        )}
        <span>{justShared ? "Shared" : "Share proof"}</span>
      </Button>
    );
  }

  const canHideAmount =
    typeof props.amountPi === "number" && Number.isFinite(props.amountPi);
  const effectiveHideAmount = hideAmount || !canHideAmount;
  const preview = buildPayoutProofCard({
    origin: "",
    kind: props.payoutKind,
    label: props.label,
    amountPi: props.amountPi ?? null,
    hideAmount: effectiveHideAmount,
    claimedAt: props.claimedAt,
    txUrl: props.txUrl,
    referrerUsername: null,
  });

  const handlePayoutShare = async () => {
    const origin = typeof window !== "undefined" ? window.location.origin : "";
    const card = buildPayoutProofCard({
      origin,
      kind: props.payoutKind,
      label: props.label,
      amountPi: props.amountPi ?? null,
      hideAmount: effectiveHideAmount,
      claimedAt: props.claimedAt,
      txUrl: props.txUrl,
      referrerUsername: resolvedReferrer,
    });
    const shared = await shareCard(card);
    if (shared) {
      setPopoverOpen(false);
    }
  };

  return (
    <Popover open={popoverOpen} onOpenChange={setPopoverOpen}>
      <PopoverTrigger asChild>
        <Button
          type="button"
          variant="outline"
          className={cn("min-h-11", props.className)}
          aria-label="Share payout proof card"
        >
          <Share2 className="size-4" aria-hidden="true" />
          <span>Share payout</span>
        </Button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-80 max-w-[calc(100vw-1rem)]">
        <div className="flex flex-col gap-3">
          <div className="flex flex-col gap-1">
            <p className="font-sans text-sm font-bold tracking-[-0.015em] text-foreground">
              Share payout proof
            </p>
            <p className="text-xs leading-relaxed text-muted-foreground">
              Recipients see a Botanical Proof Card on MitiMara.
            </p>
          </div>

          <div className="flex flex-col gap-1 rounded-lg border border-border bg-background p-3">
            <p className="break-words font-sans text-sm font-bold leading-tight text-foreground">
              {preview.title}
            </p>
            <p className="break-words text-xs leading-relaxed text-muted-foreground tabular-nums">
              {preview.text}
            </p>
          </div>

          <button
            type="button"
            role="switch"
            aria-checked={effectiveHideAmount}
            aria-label="Hide exact Pi amount"
            disabled={!canHideAmount}
            onClick={() => setHideAmount((current) => !current)}
            className="flex min-h-11 w-full items-center justify-between gap-3 rounded-md border border-border bg-background px-3 py-2 text-left transition-colors hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background disabled:opacity-60"
          >
            <span className="flex min-w-0 items-center gap-2 text-sm font-medium text-foreground">
              <EyeOff
                className="size-4 shrink-0 text-muted-foreground"
                aria-hidden="true"
              />
              <span>Hide exact Pi amount</span>
            </span>
            <span
              aria-hidden="true"
              className={cn(
                "flex h-5 w-9 shrink-0 items-center rounded-full border border-border p-0.5 transition-colors",
                effectiveHideAmount ? "bg-primary" : "bg-muted",
              )}
            >
              <span
                className={cn(
                  "size-3.5 rounded-full border border-border bg-background transition-transform",
                  effectiveHideAmount ? "translate-x-4" : "translate-x-0",
                )}
              />
            </span>
          </button>

          <Button
            type="button"
            className="min-h-11 w-full"
            disabled={isSharing}
            onClick={() => {
              void handlePayoutShare();
            }}
          >
            {justShared ? (
              <Check className="size-4" aria-hidden="true" />
            ) : (
              <Share2 className="size-4" aria-hidden="true" />
            )}
            <span>
              {isSharing
                ? "Preparing..."
                : justShared
                  ? "Shared"
                  : "Share proof card"}
            </span>
          </Button>
        </div>
      </PopoverContent>
    </Popover>
  );
}

export default ProofCardShareButton;
