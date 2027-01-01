"use client";

import { useEffect, useState } from "react";
import { format } from "date-fns";
import {
  CalendarClock,
  CheckCircle2,
  Clock,
  Coins,
  ExternalLink,
  Loader2,
} from "lucide-react";

import { StatusBadge } from "@/components/app/operate-primitives";
import { ProofCardShareButton } from "@/components/share/proof-card-share-button";
import { Button } from "@/components/ui/button";
import { epochEconomyConfig } from "@/config/rules";
import type {
  EpochPayoutClaimData,
  EpochRewardsData,
} from "@/lib/validations/epoch-rewards";
import {
  EPOCH_POOL_META,
  formatCountdown,
  formatPiAmount,
  type EpochPoolKey,
} from "./rewards-format";

const EPOCH_POOLS: readonly EpochPoolKey[] = [
  "WORK",
  "POLICING",
  "REFERRAL",
];

type EpochPanelProps = {
  epoch: EpochRewardsData["epoch"];
  epochClaims: readonly EpochPayoutClaimData[];
  claimingClaimId: string | null;
  onClaimEpoch: (claimId: string) => void;
};

function useTickingNow(shouldTick: (nowMs: number) => boolean): number {
  const [nowMs, setNowMs] = useState(() => Date.now());
  const active = shouldTick(nowMs);

  useEffect(() => {
    if (!active) {
      return;
    }
    const tick = () => setNowMs(Date.now());
    tick();
    const interval = window.setInterval(tick, 1000);
    return () => window.clearInterval(interval);
  }, [active]);

  return nowMs;
}

function useDateReached(target: Date): boolean {
  const targetMs = target.getTime();
  const [reached, setReached] = useState(() => Date.now() >= targetMs);

  useEffect(() => {
    if (reached) {
      return;
    }
    let timer: ReturnType<typeof setTimeout>;
    const schedule = () => {
      const remaining = targetMs - Date.now();
      if (remaining <= 0) {
        setReached(true);
        return;
      }
      timer = setTimeout(schedule, Math.min(remaining, 2_147_483_647));
    };
    timer = setTimeout(schedule, 0);
    return () => clearTimeout(timer);
  }, [reached, targetMs]);

  return reached;
}

function claimStatus(claim: EpochPayoutClaimData, nowMs: number) {
  if (claim.status === "CLAIMED") {
    if (claim.paymentStatus === "COMPLETED") {
      return {
        label: "Payout sent",
        tone: "success" as const,
        icon: "check" as const,
      };
    }
    if (claim.paymentStatus === "INITIALIZED") {
      return {
        label: "Sending to Pi wallet",
        tone: "info" as const,
        icon: "clock" as const,
      };
    }
    return {
      label: "Retry pending",
      tone: "warning" as const,
      icon: "clock" as const,
    };
  }
  if (
    claim.status === "EXPIRED" ||
    claim.expiresAt.getTime() <= nowMs
  ) {
    return {
      label: "Expired",
      tone: "neutral" as const,
      icon: "clock" as const,
    };
  }
  return {
    label: "Claimable",
    tone: "info" as const,
    icon: "clock" as const,
  };
}

function EpochStatusBadge({ endsAt }: { endsAt: Date }) {
  const reached = useDateReached(endsAt);

  return reached ? (
    <StatusBadge tone="warning">Settling soon</StatusBadge>
  ) : (
    <StatusBadge tone="success">Open</StatusBadge>
  );
}

function EpochTimerBadge({ endsAt }: { endsAt: Date }) {
  const endsAtMs = endsAt.getTime();
  const nowMs = useTickingNow((now) => endsAtMs > now);
  const msRemaining = Math.max(0, endsAtMs - nowMs);

  return (
    <div className="min-w-0 max-w-full rounded-lg border border-border bg-background px-4 py-3 sm:shrink-0 sm:text-right">
      <p className="flex items-start gap-1.5 text-xs font-semibold text-muted-foreground sm:items-center sm:justify-end">
        <CalendarClock
          className="mt-0.5 size-3.5 shrink-0 sm:mt-0"
          aria-hidden="true"
        />
        <span>Cycle ends {format(endsAt, "PPP p")}</span>
      </p>
      <p
        className="mt-1 font-sans text-2xl font-extrabold leading-none tracking-[-0.015em] text-foreground tabular-nums"
        aria-live="off"
      >
        {formatCountdown(msRemaining)}
      </p>
    </div>
  );
}

function EpochOverview({
  epoch,
}: {
  epoch: NonNullable<EpochRewardsData["epoch"]>;
}) {
  const releasePct = Math.round(
    epochEconomyConfig.potReleaseFraction * 100,
  );

  const budgets: Record<EpochPoolKey, number> = {
    WORK: epoch.workBudgetPi,
    POLICING: epoch.policingBudgetPi,
    REFERRAL: epoch.referralBudgetPi,
  };
  const totalBudget = budgets.WORK + budgets.POLICING + budgets.REFERRAL;

  return (
    <section
      aria-labelledby="reward-epoch-heading"
      className="flex flex-col rounded-xl border border-border bg-card p-5 text-card-foreground gap-5"
    >
      <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div className="flex flex-col gap-1.5">
          <div className="flex flex-wrap items-center gap-2">
            <h2
              id="reward-epoch-heading"
              className="font-sans text-xl font-bold leading-none tracking-[-0.015em] text-card-foreground sm:text-2xl"
            >
              Reward Cycle #{epoch.epochNumber}
            </h2>
            <EpochStatusBadge endsAt={epoch.endsAt} />
          </div>
          <p className="max-w-xl text-sm leading-relaxed text-muted-foreground">
            Each {epochEconomyConfig.epochDurationDays}-day cycle pays out up to{" "}
            {releasePct}% of each active pool. Your shares turn into claimable
            Pi when the cycle closes.
          </p>
        </div>

        <EpochTimerBadge endsAt={epoch.endsAt} />
      </div>

      <dl className="grid gap-3 sm:grid-cols-3">
        {EPOCH_POOLS.map((pool) => {
          const meta = EPOCH_POOL_META[pool];
          const userShares = epoch.user?.shares[pool] ?? 0;
          const estimatedPayout = epoch.user?.estimatedPayoutPi[pool] ?? 0;
          const rolloverShares = epoch.user?.rolloverShares?.[pool] ?? 0;
          const willRollOver = epoch.user?.willRollOver?.[pool] === true;
          return (
            <div
              key={pool}
              className="flex flex-col rounded-xl border border-border bg-background p-4 gap-3"
            >
              <div className="flex flex-col gap-0.5">
                <dt className="font-sans text-sm font-bold leading-none tracking-[-0.015em] text-foreground">
                  {meta.label}
                </dt>
                <dd className="text-xs text-muted-foreground">
                  {meta.code} pool
                </dd>
              </div>
              <div className="flex flex-col gap-2">
                <div className="flex items-baseline justify-between gap-2">
                  <span className="text-xs text-muted-foreground">
                    Cycle budget
                  </span>
                  <span className="font-sans text-lg font-extrabold text-foreground tabular-nums">
                    π {formatPiAmount(budgets[pool])}
                  </span>
                </div>
                <div className="flex items-baseline justify-between gap-2">
                  <span className="text-xs text-muted-foreground">
                    Total shares
                  </span>
                  <span className="text-sm font-semibold text-foreground tabular-nums">
                    {epoch.totalShares[pool].toLocaleString("en-US")}
                  </span>
                </div>
                <div className="border-t border-border pt-2">
                  <div className="flex items-baseline justify-between gap-2">
                    <span className="text-xs text-muted-foreground">
                      Your shares
                    </span>
                    <span className="text-sm font-semibold text-foreground tabular-nums">
                      {userShares.toLocaleString("en-US")}
                    </span>
                  </div>
                  <div className="mt-1 flex items-baseline justify-between gap-2">
                    <span className="text-xs text-muted-foreground">
                      Estimated payout
                    </span>
                    <span className="text-sm font-semibold text-foreground tabular-nums">
                      π {formatPiAmount(estimatedPayout)}
                    </span>
                  </div>
                </div>
                {rolloverShares > 0 ? (
                  <p className="text-xs leading-relaxed text-muted-foreground tabular-nums">
                    Includes {rolloverShares.toLocaleString("en-US")}{" "}
                    carried-over shares
                  </p>
                ) : null}
                {willRollOver ? (
                  <p className="text-xs leading-relaxed text-muted-foreground tabular-nums">
                    Under {formatPiAmount(epochEconomyConfig.minClaimPi)} π
                    minimum — shares carry over to the next cycle
                  </p>
                ) : null}
              </div>
            </div>
          );
        })}
      </dl>

      <p className="flex items-start gap-1.5 text-xs leading-relaxed text-muted-foreground">
        <Coins className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
        <span>
          Total available across the three pools:{" "}
          <span className="font-semibold text-foreground tabular-nums">
            π {formatPiAmount(totalBudget)}
          </span>
          . Claims below the {formatPiAmount(epochEconomyConfig.minClaimPi)} Pi
          minimum carry over to the next cycle.
        </span>
      </p>
    </section>
  );
}

function ClaimExpiryCell({ claim }: { claim: EpochPayoutClaimData }) {
  const nowMs = useTickingNow(
    (now) => claim.status === "CLAIMABLE" && claim.expiresAt.getTime() > now,
  );
  const status = claimStatus(claim, nowMs);

  return (
    <StatusBadge
      tone={status.tone}
      icon={status.icon === "check" ? <CheckCircle2 /> : <Clock />}
    >
      {status.label}
    </StatusBadge>
  );
}

function ClaimActionCell({
  claim,
  claimingClaimId,
  onClaimEpoch,
}: {
  claim: EpochPayoutClaimData;
  claimingClaimId: string | null;
  onClaimEpoch: (claimId: string) => void;
}) {
  const expired = useDateReached(claim.expiresAt);
  const isClaiming = claimingClaimId === claim.id;

  if (expired) {
    return null;
  }

  return (
    <Button
      type="button"
      className="min-h-11 w-full sm:w-auto"
      disabled={claimingClaimId !== null}
      onClick={() => onClaimEpoch(claim.id)}
    >
      {isClaiming ? (
        <>
          <Loader2 className="size-4 animate-spin" aria-hidden="true" />
          Claiming payout...
        </>
      ) : (
        "Claim Payout"
      )}
    </Button>
  );
}

function EpochClaimsSection({
  claims,
  claimingClaimId,
  onClaimEpoch,
}: {
  claims: readonly EpochPayoutClaimData[];
  claimingClaimId: string | null;
  onClaimEpoch: (claimId: string) => void;
}) {
  return (
    <section
      aria-labelledby="epoch-claims-heading"
      className="flex flex-col rounded-xl border border-border bg-card p-5 text-card-foreground gap-4"
    >
      <div className="flex flex-col gap-1">
        <h2
          id="epoch-claims-heading"
          className="font-sans text-xl font-bold leading-none tracking-[-0.015em] text-card-foreground"
        >
          Your Reward Payouts
        </h2>
        <p className="text-sm text-muted-foreground">
          After a cycle closes, you have {epochEconomyConfig.claimExpiryDays}{" "}
          days to claim your Pi. Unclaimed rewards go back to their open pool
          after that.
        </p>
      </div>

      {claims.length === 0 ? (
        <div className="rounded-xl border border-dashed border-border bg-background p-5 text-sm text-muted-foreground">
          No reward payouts yet. They appear here after a cycle closes.
        </div>
      ) : (
        <ul className="flex flex-col gap-3">
          {claims.map((claim) => {
            const isRetryPending =
              claim.status === "CLAIMED" &&
              (claim.paymentStatus === null ||
                claim.paymentStatus === undefined ||
                claim.paymentStatus === "CANCELLED");
            return (
              <li
                key={claim.id}
                className="flex flex-col gap-3 rounded-xl border border-border bg-background p-4 sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="flex flex-col min-w-0 gap-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="break-words font-sans text-base font-bold leading-none tracking-[-0.015em] text-foreground">
                      {EPOCH_POOL_META[claim.pool].label} payout
                      {claim.epochNumber > 0
                        ? ` · Cycle #${claim.epochNumber}`
                        : ""}
                    </p>
                    <ClaimExpiryCell claim={claim} />
                  </div>
                  <p className="break-words text-xs text-muted-foreground tabular-nums">
                    {claim.shares.toLocaleString("en-US")} shares · Expires{" "}
                    {format(claim.expiresAt, "PPP p")}
                    {claim.claimedAt
                      ? ` · Claimed ${format(claim.claimedAt, "PPP p")}`
                      : ""}
                  </p>
                  {isRetryPending ? (
                    <p className="max-w-md text-xs leading-relaxed text-muted-foreground tabular-nums">
                      Pi has not been sent yet. Stranded claims recover
                      automatically after a{" "}
                      {epochEconomyConfig.claimReconcileGraceMinutes}-minute
                      grace window.
                    </p>
                  ) : null}
                </div>

                <div className="flex flex-col gap-2 sm:items-end">
                  <p className="font-sans text-xl font-extrabold leading-none tracking-[-0.015em] text-foreground tabular-nums">
                    π {formatPiAmount(claim.amountPi)}
                  </p>
                  {claim.status === "CLAIMABLE" ? (
                    <ClaimActionCell
                      claim={claim}
                      claimingClaimId={claimingClaimId}
                      onClaimEpoch={onClaimEpoch}
                    />
                  ) : null}
                  {claim.status === "CLAIMED" &&
                  claim.paymentStatus === "COMPLETED" &&
                  claim.piTransactionLink ? (
                    <a
                      href={claim.piTransactionLink}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex min-h-11 items-center gap-1.5 text-sm font-medium text-primary underline underline-offset-2 hover:text-primary/80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
                    >
                      View Pi transaction
                      <ExternalLink
                        className="size-3.5 shrink-0"
                        aria-hidden="true"
                      />
                    </a>
                  ) : null}
                  {claim.status === "CLAIMED" &&
                  claim.paymentStatus === "COMPLETED" ? (
                    <ProofCardShareButton
                      kind="payout"
                      payoutKind="epoch"
                      label={`${EPOCH_POOL_META[claim.pool].label} payout${
                        claim.epochNumber > 0
                          ? ` · Cycle #${claim.epochNumber}`
                          : ""
                      }`}
                      amountPi={claim.amountPi}
                      claimedAt={claim.claimedAt}
                      txUrl={claim.piTransactionLink ?? null}
                      className="w-full sm:w-auto"
                    />
                  ) : null}
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

export function EpochPanel({
  epoch,
  epochClaims,
  claimingClaimId,
  onClaimEpoch,
}: EpochPanelProps) {
  return (
    <div className="flex flex-col gap-4">
      {epoch ? (
        <EpochOverview key={epoch.epochNumber} epoch={epoch} />
      ) : (
        <section
          aria-labelledby="reward-epoch-empty-heading"
          className="flex flex-col items-center justify-center gap-3 rounded-xl border border-dashed border-border bg-card px-6 py-10 text-center"
        >
          <div
            className="flex size-12 items-center justify-center rounded-lg border border-border bg-muted text-muted-foreground"
            aria-hidden="true"
          >
            <CalendarClock className="size-5" />
          </div>
          <div className="flex flex-col gap-1.5">
            <h2
              id="reward-epoch-empty-heading"
              className="font-sans text-xl font-bold leading-none tracking-[-0.015em] text-foreground"
            >
              The reward cycle has not opened yet
            </h2>
            <p className="mx-auto max-w-md text-sm leading-relaxed text-muted-foreground">
              Pool budgets, the countdown, and your shares will appear here as
              soon as the next {epochEconomyConfig.epochDurationDays}-day cycle
              opens.
            </p>
          </div>
        </section>
      )}
      {epoch !== null || epochClaims.length > 0 ? (
        <EpochClaimsSection
          claims={epochClaims}
          claimingClaimId={claimingClaimId}
          onClaimEpoch={onClaimEpoch}
        />
      ) : null}
    </div>
  );
}
