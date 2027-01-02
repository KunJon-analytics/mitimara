"use client";

import { Sprout, TreeDeciduous } from "lucide-react";

import useCurrentSession from "@/components/providers/session-provider";
import { ProofCardShareButton } from "@/components/share/proof-card-share-button";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import type { SurvivalStage } from "@/lib/adoptions/types";
import { formatDate, formatPi } from "@/lib/app/format";
import type { TreePublicAdoptionSummary } from "@/lib/queries/adoptions";
import { cn } from "@/lib/utils";
import { STEWARDSHIP_DISCLAIMER } from "./adoption-sheet-parts";
import { AdoptTreeSheet } from "./adopt-tree-sheet";

export type TreeGuardianTimelapseStatus =
  | "verified"
  | "failed"
  | "missed"
  | "pending"
  | "upcoming";

export type TreeGuardianTimelapseStage = {
  stage: "PLANTING" | "SURVIVAL_90D" | "SURVIVAL_365D";
  label: string;
  status: TreeGuardianTimelapseStatus;
  statusLabel: string;
  verifiedAt: string | null;
  imageUrl: string | null;
};

type TreeGuardiansPanelProps = {
  treeId: string;
  treeName: string;
  planterId: string;
  isAdoptable: boolean;
  remainingStages: readonly SurvivalStage[];
  summary: TreePublicAdoptionSummary;
  timelapse: readonly TreeGuardianTimelapseStage[];
  zoneCode: string | null;
  countryCode: string | null;
  canVerifyStage?: boolean;
  className?: string;
};

const TIMELAPSE_BADGE_VARIANTS: Record<
  TreeGuardianTimelapseStatus,
  "success" | "destructive" | "warning" | "info" | "neutral"
> = {
  verified: "success",
  failed: "destructive",
  missed: "warning",
  pending: "info",
  upcoming: "neutral",
};

export function TreeGuardiansPanel({
  treeId,
  treeName,
  planterId,
  isAdoptable,
  remainingStages,
  summary,
  timelapse,
  zoneCode,
  countryCode,
  canVerifyStage = false,
  className,
}: TreeGuardiansPanelProps) {
  const { session } = useCurrentSession();
  const isSelfPlanter = session.isLoggedIn && session.id === planterId;

  return (
    <Card
      className={cn(
        "flex flex-col gap-6 rounded-xl border border-border bg-card p-5 sm:p-6",
        className,
      )}
    >
      <section
        aria-label="Living Tree timelapse"
        className="flex flex-col gap-3"
      >
        <div className="flex flex-col gap-1">
          <h2 className="font-serif text-2xl font-semibold tracking-tight text-foreground sm:text-3xl">
            Living Tree timelapse
          </h2>
          <p className="text-sm leading-relaxed text-muted-foreground">
            Day 0 planting, Day 90 survival, and Day 365 maturity checks for
            this Tree.
          </p>
        </div>

        <ol className="grid gap-3 sm:grid-cols-3">
          {timelapse.map((stage) => (
            <li
              key={stage.stage}
              className="flex flex-col gap-3 rounded-lg border border-border bg-background p-3"
            >
              <div className="flex h-28 w-full items-center justify-center overflow-hidden rounded-md border border-border bg-muted">
                {stage.status === "verified" && stage.imageUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={stage.imageUrl}
                    alt={`${stage.label} verified photo`}
                    loading="lazy"
                    className="h-full w-full object-cover"
                  />
                ) : stage.stage === "PLANTING" ? (
                  <Sprout
                    className="size-8 text-primary"
                    aria-hidden="true"
                  />
                ) : (
                  <TreeDeciduous
                    className="size-8 text-muted-foreground"
                    aria-hidden="true"
                  />
                )}
              </div>
              <div className="flex flex-col gap-1.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-sm font-semibold text-foreground">
                    {stage.label}
                  </h3>
                  <Badge variant={TIMELAPSE_BADGE_VARIANTS[stage.status]}>
                    {stage.statusLabel}
                  </Badge>
                </div>
                <p className="text-xs text-muted-foreground tabular-nums">
                  {stage.verifiedAt
                    ? `Verified ${formatDate(stage.verifiedAt, { fallback: "—" })}`
                    : "Not yet verified"}
                </p>
              </div>
            </li>
          ))}
        </ol>
      </section>

      <section
        aria-label="Guardians and dedications"
        className="flex flex-col gap-4 border-t border-border pt-5"
      >
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex flex-col gap-1">
            <h2 className="font-serif text-2xl font-semibold tracking-tight text-foreground sm:text-3xl">
              Guardians and dedications
            </h2>
            <p className="text-sm leading-relaxed text-muted-foreground">
              Neighbors backing this Tree&apos;s survival checks.
            </p>
          </div>
          {summary.activeCount > 0 ? (
            <ProofCardShareButton
              kind="adoption"
              adoptionScope="tree"
              treeId={treeId}
              label={treeName}
              zoneCode={zoneCode}
              countryCode={countryCode}
              isPublicExactPin={false}
              className="min-h-11"
            />
          ) : null}
        </div>

        <dl className="grid gap-2 sm:grid-cols-3">
          <div className="flex flex-col gap-1 rounded-lg border border-border bg-background p-3">
            <dt className="text-xs font-medium text-muted-foreground">
              Guardians
            </dt>
            <dd className="font-serif text-2xl font-semibold tracking-tight text-foreground tabular-nums">
              {summary.activeCount}
            </dd>
          </div>
          <div className="flex flex-col gap-1 rounded-lg border border-border bg-background p-3">
            <dt className="text-xs font-medium text-muted-foreground">
              Pi backed
            </dt>
            <dd className="font-serif text-2xl font-semibold tracking-tight text-foreground tabular-nums">
              {formatPi(summary.totalBackedPi)}{" "}
              <span className="font-sans text-sm font-medium text-muted-foreground">
                Pi
              </span>
            </dd>
          </div>
          <div className="flex flex-col gap-1 rounded-lg border border-border bg-background p-3">
            <dt className="text-xs font-medium text-muted-foreground">
              Pi survival bonus
            </dt>
            <dd className="font-serif text-2xl font-semibold tracking-tight text-foreground tabular-nums">
              {formatPi(summary.totalSurvivalBonusPi)}{" "}
              <span className="font-sans text-sm font-medium text-muted-foreground">
                Pi
              </span>
            </dd>
          </div>
        </dl>

        {summary.guardians.length > 0 ? (
          <ul className="flex flex-col divide-y divide-border rounded-lg border border-border bg-background">
            {summary.guardians.map((guardian) => (
              <li key={guardian.id} className="flex flex-col gap-2 p-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-sm font-semibold text-foreground">
                      {guardian.displayName}
                    </span>
                    {guardian.isFirstGuardian ? (
                      <Badge variant="pi">First Guardian</Badge>
                    ) : null}
                  </div>
                  <span className="text-xs font-semibold text-pi tabular-nums">
                    {formatPi(guardian.amountPi)} Pi
                  </span>
                </div>
                {guardian.dedication ? (
                  <p className="text-xs leading-relaxed text-muted-foreground">
                    {guardian.dedication}
                  </p>
                ) : null}
                {guardian.activatedAt ? (
                  <p className="text-xs text-muted-foreground tabular-nums">
                    Adopted{" "}
                    {formatDate(guardian.activatedAt, { fallback: "—" })}
                  </p>
                ) : null}
              </li>
            ))}
          </ul>
        ) : (
          <p className="rounded-lg border border-dashed border-border bg-background p-4 text-xs leading-relaxed text-muted-foreground">
            No Guardians yet. Be the first to back this Tree&apos;s survival
            checks.
          </p>
        )}

        <div className="flex flex-col gap-2">
          {isAdoptable ? (
            isSelfPlanter ? (
              <div className="flex flex-col gap-1.5">
                <Button
                  type="button"
                  variant="outline"
                  className="min-h-11 w-full sm:w-auto"
                  disabled
                >
                  <TreeDeciduous className="size-4" aria-hidden="true" />
                  <span>
                    {summary.activeCount === 0
                      ? "Be the first Guardian"
                      : "Adopt this Tree"}
                  </span>
                </Button>
                <p className="text-xs leading-relaxed text-muted-foreground">
                  Planters cannot adopt their own tree.
                </p>
              </div>
            ) : (
              <AdoptTreeSheet
                treeId={treeId}
                treeName={treeName}
                planterId={planterId}
                remainingStages={remainingStages}
                isAdoptable={isAdoptable}
                triggerLabel={
                  summary.activeCount === 0
                    ? "Be the first Guardian"
                    : "Adopt this Tree"
                }
                triggerVariant="outline"
                zoneCode={zoneCode}
                countryCode={countryCode}
              />
            )
          ) : (
            <p className="text-xs leading-relaxed text-muted-foreground">
              {canVerifyStage
                ? "Adoption opens once 2 neighbors confirm this planting."
                : "This Tree is not open for adoption right now."}
            </p>
          )}
          <p className="text-xs leading-relaxed text-muted-foreground">
            {STEWARDSHIP_DISCLAIMER}
          </p>
        </div>
      </section>
    </Card>
  );
}
