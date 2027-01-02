"use client";

import Link from "next/link";
import {
  Calendar,
  Coins,
  MapPin,
  Sprout,
  Timer,
  User,
} from "lucide-react";

import { StatusBadge } from "@/components/app/operate-primitives";
import { useGroveHref } from "@/components/groves/use-grove-href";
import { formatDate, formatPi } from "@/lib/app/format";
import {
  localBountyLogicConfig,
  survivalEscrowConfig,
} from "@/config/rules";
import { getBountyTrancheDisplayStatus } from "@/lib/local-bounty/tranche-status";
import {
  getTrancheBudgetPi,
  getTrancheUnlockDate,
  type SurvivalTrancheStage,
} from "@/lib/local-bounty/utils";
import { floorToStroops } from "@/lib/payments/rules/u2a";
import { GetBountyHuntDetail } from "@/lib/validations/local-bounty/service";
import { BountyModeBadge } from "../../_components/bounty-mode-badge";

type GeneralInfoProps = { localHunt: GetBountyHuntDetail };

const TRANCHE_STAGES: ReadonlyArray<{
  stage: SurvivalTrancheStage;
  label: string;
}> = [
  { stage: "PLANTING", label: "Planting" },
  { stage: "SURVIVAL_90D", label: "90-Day Survival" },
  { stage: "SURVIVAL_365D", label: "1-Year Survival" },
];

export function GeneralInfo({ localHunt }: GeneralInfoProps) {
  const groveHref = useGroveHref(localHunt?.grove);

  if (!localHunt) {
    return null;
  }

  const totalBounty = Number.isFinite(localHunt.totalBounty)
    ? localHunt.totalBounty
    : 0;
  const taxRate =
    localHunt.taxRateApplied ?? localBountyLogicConfig.tax;
  const tax = floorToStroops(totalBounty * taxRate);
  const netEscrow = floorToStroops(totalBounty - tax);
  const taxPercent = Math.round(taxRate * 100);
  const mode = localHunt.mode ?? "QUICK_PLANTING";
  const isSurvivalEscrow = mode === "SURVIVAL_ESCROW";
  const now = new Date();

  return (
    <div className="flex flex-col gap-4">
      <p className="break-words text-sm leading-relaxed text-muted-foreground">
        {localHunt.description?.trim() ||
          "No description provided for this Local Bounty."}
      </p>

      <dl className="grid gap-3 sm:grid-cols-2">
        <div className="flex items-start gap-2.5 rounded-lg border border-border bg-background p-3">
          <MapPin
            className="mt-0.5 size-4 shrink-0 text-muted-foreground"
            aria-hidden="true"
          />
          <div className="min-w-0">
            <dt className="font-sans text-xs font-bold text-muted-foreground">
              Location
            </dt>
            <dd className="mt-1 break-words font-mono text-xs tabular-nums text-foreground">
              {localHunt.centerLatitude.toFixed(6)},{" "}
              {localHunt.centerLongitude.toFixed(6)}
            </dd>
            <dd className="mt-0.5 text-xs text-muted-foreground tabular-nums">
              {localHunt.boundaryGeoJson
                ? `Hex territory${
                    localHunt.h3CoverageCount
                      ? ` · ${localHunt.h3CoverageCount} ${
                          localHunt.h3CoverageCount === 1 ? "hex" : "hexes"
                        }`
                      : ""
                  }`
                : `Radius: ${localHunt.radius} km`}
            </dd>
            {localHunt.location ? (
              <dd className="mt-0.5 break-words text-xs text-muted-foreground">
                {localHunt.location}
              </dd>
            ) : null}
            {localHunt.grove ? (
              <dd className="mt-0.5 break-words text-xs text-muted-foreground">
                Grove:{" "}
                {groveHref ? (
                  <Link
                    href={groveHref}
                    className="font-medium text-foreground underline underline-offset-2"
                  >
                    {localHunt.grove.name}
                  </Link>
                ) : (
                  <span className="font-medium text-foreground">
                    {localHunt.grove.name}
                  </span>
                )}
              </dd>
            ) : null}
          </div>
        </div>

        <div className="flex items-start gap-2.5 rounded-lg border border-border bg-background p-3">
          <Calendar
            className="mt-0.5 size-4 shrink-0 text-muted-foreground"
            aria-hidden="true"
          />
          <div className="min-w-0">
            <dt className="font-sans text-xs font-bold text-muted-foreground">
              Dates
            </dt>
            <dd className="mt-1 text-xs tabular-nums text-foreground">
              {formatDate(localHunt.startDate, { fallback: "—" })} –{" "}
              {formatDate(localHunt.endDate, { fallback: "—" })}
            </dd>
          </div>
        </div>

        <div className="flex items-start gap-2.5 rounded-lg border border-border bg-background p-3">
          <User
            className="mt-0.5 size-4 shrink-0 text-muted-foreground"
            aria-hidden="true"
          />
          <div className="min-w-0">
            <dt className="font-sans text-xs font-bold text-muted-foreground">
              Creator
            </dt>
            <dd className="mt-1 break-words text-sm font-medium text-foreground">
              @{localHunt.creator.username}
            </dd>
          </div>
        </div>

        <div className="flex items-start gap-2.5 rounded-lg border border-border bg-background p-3">
          {isSurvivalEscrow ? (
            <Timer
              className="mt-0.5 size-4 shrink-0 text-muted-foreground"
              aria-hidden="true"
            />
          ) : (
            <Sprout
              className="mt-0.5 size-4 shrink-0 text-muted-foreground"
              aria-hidden="true"
            />
          )}
          <div className="min-w-0">
            <dt className="font-sans text-xs font-bold text-muted-foreground">
              Payout Style
            </dt>
            <dd className="mt-1">
              <BountyModeBadge mode={mode} className="w-fit" />
            </dd>
            <dd className="mt-0.5 text-xs leading-relaxed text-muted-foreground">
              {isSurvivalEscrow
                ? "Pays in 3 stages as trees are planted and survive."
                : "One payout shared when the drive ends."}
            </dd>
          </div>
        </div>

        <div className="flex items-center gap-2.5 rounded-lg border border-border bg-background p-3 sm:col-span-2">
          <Coins
            className="size-4 shrink-0 text-muted-foreground"
            aria-hidden="true"
          />
          <div className="flex min-w-0 flex-1 flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
            <div className="min-w-0">
              <dt className="font-sans text-xs font-bold text-muted-foreground">
                Where the Pi goes
              </dt>
              <dd className="mt-0.5 text-xs leading-relaxed text-muted-foreground tabular-nums">
                Pool π {formatPi(totalBounty)} · {taxPercent}% service fee π{" "}
                {formatPi(tax)} · For rewards π {formatPi(netEscrow)}
              </dd>
            </div>
            <dd className="shrink-0 text-right font-sans text-2xl font-extrabold tabular-nums text-foreground">
              π {formatPi(netEscrow)}
            </dd>
          </div>
        </div>
      </dl>

      {isSurvivalEscrow ? (
        <section className="flex flex-col rounded-lg border border-border bg-background p-3 gap-2.5">
          <div>
            <h3 className="font-sans text-xs font-bold text-muted-foreground">
              Payout Schedule
            </h3>
            <p className="mt-0.5 text-xs leading-relaxed text-muted-foreground">
              Each stage opens from the day the drive ends. If a planting or
              survival stage has no eligible trees, unused survival Pi rolls
              into a tax-exempt Replant Local Bounty (up to 2 replants) before
              any remainder returns to the Planter / Verifier Rewards pool.
              Read the{" "}
              <Link
                href="/docs/local-bounties-and-escrow"
                className="font-medium text-foreground underline underline-offset-2"
              >
                Local Bounties and escrow rules
              </Link>{" "}
              for the exact schedule.
            </p>
          </div>
          <ul className="divide-y divide-border rounded-lg border border-border">
            {TRANCHE_STAGES.map(({ stage, label }) => {
              const fraction = survivalEscrowConfig.trancheFractions[stage];
              const percent = Math.round(fraction * 100);
              const budget = getTrancheBudgetPi(totalBounty, taxRate, stage);
              const unlockDate = getTrancheUnlockDate(
                new Date(localHunt.endDate),
                stage,
              );
              const state = getBountyTrancheDisplayStatus({
                paymentId: localHunt.paymentId,
                stage,
                endDate: localHunt.endDate,
                totalBounty,
                taxRate,
                taxRateApplied: localHunt.taxRateApplied,
                bountyClaimed: localHunt.bountyClaimed,
                survival90SweptAt: localHunt.survival90SweptAt,
                survival365SweptAt: localHunt.survival365SweptAt,
                trancheRewards: localHunt.trancheRewards,
                pendingStageTrees: localHunt.pendingStageTrees,
                now,
              });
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
                      π {formatPi(budget)} · Opens{" "}
                      {formatDate(unlockDate, { fallback: "—" })}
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
