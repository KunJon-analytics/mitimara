import type { ReactNode } from "react";
import Link from "next/link";
import { Calendar, Trees } from "lucide-react";

import { Card } from "@/components/ui/card";
import { localBountyLogicConfig, survivalEscrowConfig } from "@/config/rules";
import { formatDate, formatPi } from "@/lib/app/format";
import { getTrancheBudgetPi, type LocalBountyMode } from "@/lib/local-bounty/utils";
import type { BountyBoundaryGeoJson } from "@/lib/geo/boundary";

import { BountyModeBadge } from "./bounty-mode-badge";

export type BountyContextCardData = {
  id: string;
  title: string;
  mode?: LocalBountyMode | null;
  endDate: Date | string;
  totalBounty: number;
  bountyClaimed?: number | null;
  taxRateApplied?: number | null;
  boundaryGeoJson?: BountyBoundaryGeoJson | null;
  h3Resolution?: number | null;
  radius?: number;
  grove?: {
    id: string;
    name: string;
    slug: string;
    isPublic: boolean;
  } | null;
};

export function BountyContextCard({
  bounty,
  action,
}: {
  bounty: BountyContextCardData;
  action?: ReactNode;
}) {
  const mode: LocalBountyMode = bounty.mode ?? "QUICK_PLANTING";
  const isSurvivalEscrow = mode === "SURVIVAL_ESCROW";
  const taxRate = bounty.taxRateApplied ?? localBountyLogicConfig.tax;
  const remainingPoolPi = Math.max(
    0,
    bounty.totalBounty - (bounty.bountyClaimed ?? 0),
  );
  const plantingPercent = Math.round(
    survivalEscrowConfig.trancheFractions.PLANTING * 100,
  );
  const activeTrancheLabel = isSurvivalEscrow
    ? `Planting (${plantingPercent}%) · π ${formatPi(
        getTrancheBudgetPi(bounty.totalBounty, taxRate, "PLANTING"),
      )}`
    : "Quick Planting payout after verification";
  const territoryLabel = bounty.boundaryGeoJson
    ? "Hex territory"
    : typeof bounty.radius === "number"
      ? `Radius ${bounty.radius} km`
      : null;

  return (
    <Card className="flex flex-col gap-3 p-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="flex min-w-0 flex-col gap-1">
          <p className="text-xs font-medium text-muted-foreground">
            Planting for
          </p>
          <h2 className="font-sans text-lg font-semibold leading-tight tracking-tight text-card-foreground">
            {bounty.title}
          </h2>
        </div>
        <BountyModeBadge mode={mode} className="w-fit" />
      </div>

      <dl className="grid gap-2 text-xs sm:grid-cols-2 lg:grid-cols-4">
        {bounty.grove ? (
          <div className="flex flex-col gap-1 rounded-lg border border-border bg-background p-2.5">
            <dt className="inline-flex items-center gap-1.5 text-muted-foreground">
              <Trees className="size-3.5" aria-hidden="true" />
              Grove
            </dt>
            <dd className="font-medium leading-snug text-foreground">
              {bounty.grove.slug && bounty.grove.isPublic ? (
                <Link
                  href={`/groves/${bounty.grove.slug}`}
                  className="underline underline-offset-2 hover:text-primary"
                >
                  {bounty.grove.name}
                </Link>
              ) : (
                bounty.grove.name
              )}
            </dd>
          </div>
        ) : null}
        <div className="flex flex-col gap-1 rounded-lg border border-border bg-background p-2.5">
          <dt className="text-muted-foreground">Active tranche</dt>
          <dd className="font-medium leading-snug text-foreground tabular-nums">
            {activeTrancheLabel}
          </dd>
        </div>
        <div className="flex flex-col gap-1 rounded-lg border border-border bg-background p-2.5">
          <dt className="text-muted-foreground">Remaining Pi pool</dt>
          <dd className="font-semibold text-foreground tabular-nums">
            π {formatPi(remainingPoolPi)}
          </dd>
        </div>
        <div className="flex flex-col gap-1 rounded-lg border border-border bg-background p-2.5">
          <dt className="inline-flex items-center gap-1.5 text-muted-foreground">
            <Calendar className="size-3.5" aria-hidden="true" />
            Ends
          </dt>
          <dd className="font-medium text-foreground tabular-nums">
            {formatDate(bounty.endDate, { fallback: "—" })}
            {territoryLabel ? ` · ${territoryLabel}` : ""}
          </dd>
        </div>
      </dl>

      {action ? <div>{action}</div> : null}
    </Card>
  );
}
