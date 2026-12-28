import Link from "next/link";
import { format } from "date-fns";
import {
  Calendar,
  Coins,
  MapPin,
  Sprout,
  Timer,
  User,
} from "lucide-react";

import { StatusBadge } from "@/components/app/operate-primitives";
import {
  localBountyLogicConfig,
  survivalEscrowConfig,
} from "@/config/rules";
import {
  getTrancheBudgetPi,
  getTrancheUnlockDate,
  type SurvivalTrancheStage,
} from "@/lib/local-bounty/utils";
import { floorToStroops } from "@/lib/payments/rules/u2a";
import { GetBountyHuntDetail } from "@/lib/validations/local-bounty/service";

type GeneralInfoProps = { localHunt: GetBountyHuntDetail };

const TRANCHE_STAGES: ReadonlyArray<{
  stage: SurvivalTrancheStage;
  label: string;
}> = [
  { stage: "PLANTING", label: "Planting" },
  { stage: "SURVIVAL_90D", label: "90-Day Survival" },
  { stage: "SURVIVAL_365D", label: "1-Year Survival" },
];

function formatDate(value: Date | string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "—";
  return format(date, "MMM d, yyyy");
}

function formatPi(value: number): string {
  if (!Number.isFinite(value)) return "0";
  return String(Math.round(value * 1e7) / 1e7);
}

function getModeLabel(mode: string | undefined): string {
  return mode === "SURVIVAL_ESCROW"
    ? "Staged survival payouts"
    : "Quick payout";
}

function getTrancheState(
  localHunt: NonNullable<GetBountyHuntDetail>,
  stage: SurvivalTrancheStage,
  now: Date,
): { label: string; tone: "neutral" | "warning" | "success" } {
  if (!localHunt.paymentId) {
    return { label: "Draft", tone: "neutral" };
  }
  const sweptAt =
    stage === "SURVIVAL_90D"
      ? localHunt.survival90SweptAt
      : stage === "SURVIVAL_365D"
        ? localHunt.survival365SweptAt
        : null;
  if (sweptAt) {
    return { label: "Back to rewards pool", tone: "neutral" };
  }
  const unlockDate = getTrancheUnlockDate(new Date(localHunt.endDate), stage);
  if (now.getTime() >= unlockDate.getTime()) {
    return { label: "Open", tone: "success" };
  }
  return { label: "Not open yet", tone: "warning" };
}

export function GeneralInfo({ localHunt }: GeneralInfoProps) {
  if (!localHunt) {
    return null;
  }

  const totalBounty = Number.isFinite(localHunt.totalBounty)
    ? localHunt.totalBounty
    : 0;
  const taxRate = localBountyLogicConfig.tax;
  const tax = floorToStroops(totalBounty * taxRate);
  const netEscrow = floorToStroops(totalBounty - tax);
  const taxPercent = Math.round(taxRate * 100);
  const mode = localHunt.mode ?? "QUICK_PLANTING";
  const isSurvivalEscrow = mode === "SURVIVAL_ESCROW";
  const now = new Date();

  return (
    <div className="space-y-4">
      <p className="break-words text-sm leading-relaxed text-muted-foreground">
        {localHunt.description?.trim() ||
          "No description provided for this Local Bounty."}
      </p>

      <dl className="grid gap-3 sm:grid-cols-2">
        <div className="flex items-start gap-2.5 rounded-sm border border-border bg-background p-3">
          <MapPin
            className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground"
            aria-hidden="true"
          />
          <div className="min-w-0">
            <dt className="font-display text-xs font-bold uppercase tracking-[0.06em] text-muted-foreground">
              Location
            </dt>
            <dd className="mt-1 break-words font-mono text-xs tabular-nums text-foreground">
              {localHunt.centerLatitude.toFixed(6)},{" "}
              {localHunt.centerLongitude.toFixed(6)}
            </dd>
            <dd className="mt-0.5 text-xs text-muted-foreground tabular-nums">
              Radius: {localHunt.radius} km
            </dd>
            {localHunt.location ? (
              <dd className="mt-0.5 break-words text-xs text-muted-foreground">
                {localHunt.location}
              </dd>
            ) : null}
          </div>
        </div>

        <div className="flex items-start gap-2.5 rounded-sm border border-border bg-background p-3">
          <Calendar
            className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground"
            aria-hidden="true"
          />
          <div className="min-w-0">
            <dt className="font-display text-xs font-bold uppercase tracking-[0.06em] text-muted-foreground">
              Dates
            </dt>
            <dd className="mt-1 text-xs tabular-nums text-foreground">
              {formatDate(localHunt.startDate)} –{" "}
              {formatDate(localHunt.endDate)}
            </dd>
          </div>
        </div>

        <div className="flex items-start gap-2.5 rounded-sm border border-border bg-background p-3">
          <User
            className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground"
            aria-hidden="true"
          />
          <div className="min-w-0">
            <dt className="font-display text-xs font-bold uppercase tracking-[0.06em] text-muted-foreground">
              Creator
            </dt>
            <dd className="mt-1 break-words text-sm font-medium text-foreground">
              @{localHunt.creator.username}
            </dd>
          </div>
        </div>

        <div className="flex items-start gap-2.5 rounded-sm border border-border bg-background p-3">
          {isSurvivalEscrow ? (
            <Timer
              className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground"
              aria-hidden="true"
            />
          ) : (
            <Sprout
              className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground"
              aria-hidden="true"
            />
          )}
          <div className="min-w-0">
            <dt className="font-display text-xs font-bold uppercase tracking-[0.06em] text-muted-foreground">
              Payout Style
            </dt>
            <dd className="mt-1 text-sm font-medium text-foreground">
              {getModeLabel(mode)}
            </dd>
            <dd className="mt-0.5 text-xs leading-relaxed text-muted-foreground">
              {isSurvivalEscrow
                ? "Pays in 3 stages as trees are planted and survive."
                : "One payout shared when the drive ends."}
            </dd>
          </div>
        </div>

        <div className="flex items-center gap-2.5 rounded-sm border border-border bg-background p-3 sm:col-span-2">
          <Coins
            className="h-4 w-4 shrink-0 text-muted-foreground"
            aria-hidden="true"
          />
          <div className="flex min-w-0 flex-1 flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
            <div className="min-w-0">
              <dt className="font-display text-xs font-bold uppercase tracking-[0.06em] text-muted-foreground">
                Where the Pi goes
              </dt>
              <dd className="mt-0.5 text-xs leading-relaxed text-muted-foreground tabular-nums">
                Pool π {formatPi(totalBounty)} · {taxPercent}% service fee π{" "}
                {formatPi(tax)} · For rewards π {formatPi(netEscrow)}
              </dd>
            </div>
            <dd className="shrink-0 text-right font-display text-2xl font-extrabold tabular-nums text-foreground">
              π {formatPi(netEscrow)}
            </dd>
          </div>
        </div>
      </dl>

      {isSurvivalEscrow ? (
        <section className="space-y-2.5 rounded-sm border border-border bg-background p-3">
          <div>
            <h3 className="font-display text-xs font-bold uppercase tracking-[0.06em] text-muted-foreground">
              Payout Schedule
            </h3>
            <p className="mt-0.5 text-xs leading-relaxed text-muted-foreground">
              Each stage opens from the day the drive ends. If a survival stage
              has no trees, that Pi goes back to the Planter / Verifier Rewards
              pool. Read the{" "}
              <Link
                href="/docs/local-bounties-and-escrow"
                className="font-medium text-foreground underline underline-offset-2"
              >
                Local Bounties and escrow rules
              </Link>{" "}
              for the exact schedule.
            </p>
          </div>
          <ul className="divide-y divide-border rounded-sm border border-border">
            {TRANCHE_STAGES.map(({ stage, label }) => {
              const fraction = survivalEscrowConfig.trancheFractions[stage];
              const percent = Math.round(fraction * 100);
              const budget = getTrancheBudgetPi(totalBounty, taxRate, stage);
              const unlockDate = getTrancheUnlockDate(
                new Date(localHunt.endDate),
                stage,
              );
              const state = getTrancheState(localHunt, stage, now);
              return (
                <li
                  key={stage}
                  className="flex flex-col gap-2 p-3 sm:flex-row sm:items-center sm:justify-between"
                >
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-foreground">
                      {label} {percent}%
                    </p>
                    <p className="mt-0.5 text-xs text-muted-foreground tabular-nums">
                      π {formatPi(budget)} · Opens {formatDate(unlockDate)}
                    </p>
                  </div>
                  <StatusBadge tone={state.tone} className="w-fit">
                    {state.label}
                  </StatusBadge>
                </li>
              );
            })}
          </ul>
        </section>
      ) : null}
    </div>
  );
}
