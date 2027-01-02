"use client";

import { useTransition } from "react";
import { useRouter } from "next/navigation";
import { useQueryClient } from "@tanstack/react-query";
import { format } from "date-fns";
import { AlertCircle, Calendar, Coins, MapPin } from "lucide-react";
import { useForm, useWatch } from "react-hook-form";
import { toast } from "sonner";

import { createBounty } from "@/actions/local-bounty/create-bounty";
import { formatPiAmount } from "@/app/app/rewards/_components/rewards-format";
import { CollapsibleSection } from "@/components/app/info-surface";
import { LoadingAnimation } from "@/components/common/loading-animation";
import useCurrentSession from "@/components/providers/session-provider";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import {
  Form,
  FormField,
  FormItem,
  FormLabel,
} from "@/components/ui/form";
import { localBountyLogicConfig, survivalEscrowConfig } from "@/config/rules";
import { getCellsTotalAreaKm2 } from "@/lib/geo/h3";
import {
  getTrancheBudgetPi,
  getTrancheUnlockDate,
} from "@/lib/local-bounty/utils";
import {
  createBountySchema,
  CreateBountySchema,
  toUtcNoonCalendarDate,
} from "@/lib/validations/local-bounty/create";
import { zodFormResolver } from "@/lib/zod-form-resolver";
import { BountyModeBadge } from "../../_components/bounty-mode-badge";
import useBountyForm from "./bounty-form-context";

function formatSummaryDate(value?: Date): string {
  if (!value) return "—";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "—";
  return format(date, "PPP");
}

export function FormC() {
  const { formState, setFormStep } = useBountyForm();
  const { session } = useCurrentSession();
  const {
    territoryMode,
    selectedH3Cells,
    boundaryGeoJson,
    selectedGroveId,
  } = formState;

  const [isPending, startTransition] = useTransition();
  const router = useRouter();
  const queryClient = useQueryClient();

  const form = useForm<CreateBountySchema>({
    resolver: zodFormResolver(createBountySchema),
    defaultValues: {
      ...formState,
      boundaryGeoJson: undefined,
      selectedH3Cells: undefined,
    },
  });

  const watchedTitle = useWatch({ control: form.control, name: "title" }) ?? "";
  const watchedDescription =
    useWatch({ control: form.control, name: "description" }) ?? "";
  const watchedLatitude = useWatch({
    control: form.control,
    name: "centerLatitude",
  });
  const watchedLongitude = useWatch({
    control: form.control,
    name: "centerLongitude",
  });
  const watchedRadius = useWatch({ control: form.control, name: "radius" });
  const watchedStartDate = useWatch({
    control: form.control,
    name: "startDate",
  });
  const watchedEndDate = useWatch({ control: form.control, name: "endDate" });
  const watchedTotalBounty = useWatch({
    control: form.control,
    name: "totalBounty",
  });
  const watchedMode = useWatch({ control: form.control, name: "mode" });
  const watchedSweep = useWatch({
    control: form.control,
    name: "sweepEmptyTranchesToGlobal",
  });

  const latitude = watchedLatitude ?? formState.centerLatitude;
  const longitude = watchedLongitude ?? formState.centerLongitude;
  const radius = watchedRadius ?? formState.radius;
  const totalBounty = Number.isFinite(watchedTotalBounty)
    ? watchedTotalBounty
    : formState.totalBounty;
  const mode =
    totalBounty >= survivalEscrowConfig.defaultMinPi
      ? "SURVIVAL_ESCROW"
      : (watchedMode ?? formState.mode ?? "QUICK_PLANTING");
  const isSurvivalEscrow = mode === "SURVIVAL_ESCROW";
  const sweepEmptyTranchesToGlobal =
    isSurvivalEscrow && Boolean(watchedSweep);
  const feePercent = Math.round(localBountyLogicConfig.tax * 100);
  const feeAmount = Number.isFinite(totalBounty)
    ? formatPiAmount(totalBounty * localBountyLogicConfig.tax)
    : "0.00";
  const trancheRows = isSurvivalEscrow
    ? (["PLANTING", "SURVIVAL_90D", "SURVIVAL_365D"] as const).map(
        (stage) => ({
          stage,
          label:
            stage === "PLANTING"
              ? "Planting"
              : stage === "SURVIVAL_90D"
                ? "90-day survival"
                : "1-year survival",
          budgetPi: getTrancheBudgetPi(
            Number.isFinite(totalBounty) ? totalBounty : 0,
            localBountyLogicConfig.tax,
            stage,
          ),
          unlockDate:
            watchedEndDate instanceof Date
              ? getTrancheUnlockDate(watchedEndDate, stage)
              : null,
        }),
      )
    : [];

  const isHexTerritory =
    territoryMode === "h3" && selectedH3Cells.length > 0;
  const selectedAreaKm2 = isHexTerritory
    ? getCellsTotalAreaKm2(selectedH3Cells)
    : 0;
  const rangeInvalid =
    watchedStartDate instanceof Date &&
    watchedEndDate instanceof Date &&
    watchedEndDate.getTime() < watchedStartDate.getTime();
  const validationMessage =
    form.formState.errors.title?.message ??
    form.formState.errors.description?.message ??
    form.formState.errors.totalBounty?.message ??
    form.formState.errors.startDate?.message ??
    form.formState.errors.endDate?.message ??
    form.formState.errors.root?.message ??
    (rangeInvalid ? "End date cannot be before start date." : null);

  function onSubmit(values: CreateBountySchema) {
    startTransition(async () => {
      try {
        const result = await createBounty({
          ...values,
          startDate: toUtcNoonCalendarDate(values.startDate),
          endDate: toUtcNoonCalendarDate(values.endDate),
          mode,
          sweepEmptyTranchesToGlobal,
          boundaryGeoJson: isHexTerritory ? boundaryGeoJson : null,
          selectedH3Cells: isHexTerritory ? selectedH3Cells : undefined,
          ...(selectedGroveId ? { groveId: selectedGroveId } : {}),
        });
        if (result.success) {
          toast.success("Local Bounty created");
          router.push(`/app/local-bounty/${result.localBountyId}`);
          queryClient.invalidateQueries({ queryKey: ["profile", session.id] });
          queryClient.invalidateQueries({
            queryKey: ["my-bounty-drafts", session.id],
          });
        } else {
          toast.error(result.error);
        }
      } catch {
        toast.error("Network error. Please try again.");
      }
    });
  }

  return (
    <Form {...form}>
      <form onSubmit={form.handleSubmit(onSubmit)} className="flex flex-col gap-5">
        {validationMessage ? (
          <Alert variant="destructive">
            <AlertCircle className="size-4" aria-hidden="true" />
            <AlertTitle>Check your Local Bounty details</AlertTitle>
            <AlertDescription>{validationMessage}</AlertDescription>
          </Alert>
        ) : null}

        <div className="flex flex-col rounded-xl border border-border bg-background p-4 gap-4">
          <div className="flex flex-col gap-1.5">
            <h3 className="font-sans text-xl font-bold leading-none tracking-[-0.015em] text-foreground">
              {watchedTitle || "Untitled Local Bounty"}
            </h3>
            <p className="text-sm leading-relaxed text-muted-foreground">
              {watchedDescription ||
                "No description provided for this Local Bounty."}
            </p>
          </div>

          <div className="border-t border-border" />

          <dl className="grid gap-3 sm:grid-cols-2">
            <div className="flex items-start gap-2.5 rounded-xl border border-border bg-card p-3">
              <MapPin
                className="mt-0.5 size-4 shrink-0 text-muted-foreground"
                aria-hidden="true"
              />
              <div className="min-w-0">
                <dt className="text-xs text-muted-foreground">Location</dt>
                <dd className="mt-0.5 font-mono text-xs tabular-nums text-foreground">
                  {latitude.toFixed(6)}, {longitude.toFixed(6)}
                </dd>
                <dd className="text-xs text-muted-foreground tabular-nums">
                  {isHexTerritory
                    ? `${selectedH3Cells.length} ${
                        selectedH3Cells.length === 1 ? "hex" : "hexes"
                      } · ${selectedAreaKm2.toFixed(2)} km²`
                    : `Radius: ${radius} km`}
                </dd>
              </div>
            </div>

            <div className="flex items-start gap-2.5 rounded-xl border border-border bg-card p-3">
              <Calendar
                className="mt-0.5 size-4 shrink-0 text-muted-foreground"
                aria-hidden="true"
              />
              <div className="min-w-0">
                <dt className="text-xs text-muted-foreground">Dates</dt>
                <dd className="mt-0.5 text-xs text-foreground tabular-nums">
                  {formatSummaryDate(watchedStartDate)} –{" "}
                  {formatSummaryDate(watchedEndDate)}
                </dd>
              </div>
            </div>
          </dl>

          <dl className="grid gap-3 sm:grid-cols-3">
            <div className="flex items-center justify-between gap-2 rounded-xl border border-border bg-card p-3">
              <dt className="text-sm font-medium text-foreground">
                Pi pool
              </dt>
              <dd className="font-sans text-lg font-extrabold tabular-nums text-foreground">
                π {Number.isFinite(totalBounty) ? totalBounty : 0}
              </dd>
            </div>
            <div className="flex items-center justify-between gap-2 rounded-xl border border-border bg-card p-3">
              <dt className="text-sm text-muted-foreground">
                Service fee ({feePercent}%)
              </dt>
              <dd className="text-sm font-medium tabular-nums text-foreground">
                π {feeAmount}
              </dd>
            </div>
            <div className="flex items-center justify-between gap-2 rounded-xl border border-border bg-card p-3">
              <dt className="text-sm text-muted-foreground">Payout style</dt>
              <dd className="text-sm font-semibold text-foreground">
                <BountyModeBadge mode={mode} className="w-fit" />
              </dd>
            </div>
          </dl>

          {isSurvivalEscrow ? (
            <FormField
              control={form.control}
              name="sweepEmptyTranchesToGlobal"
              render={({ field }) => (
                <FormItem className="rounded-xl border border-border bg-background p-4">
                  <div className="flex items-start gap-3">
                    <input
                      id="bounty-sweep-empty-tranches-summary"
                      type="checkbox"
                      name={field.name}
                      ref={field.ref}
                      checked={Boolean(field.value)}
                      onChange={(event) =>
                        field.onChange(event.target.checked)
                      }
                      onBlur={field.onBlur}
                      className="mt-0.5 size-4 shrink-0 cursor-pointer rounded-sm border border-input accent-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
                    />
                    <div className="flex min-w-0 flex-col gap-1">
                      <FormLabel
                        htmlFor="bounty-sweep-empty-tranches-summary"
                        className="cursor-pointer text-sm font-semibold leading-snug text-foreground"
                      >
                        Sweep unused survival funds to the global Planter / Verifier Rewards Pot
                      </FormLabel>
                      <p className="text-xs leading-relaxed text-muted-foreground">
                        Unchecked: empty survival tranches auto-roll into a tax-exempt replant bounty. Checked: sweep to the global pool.
                      </p>
                    </div>
                  </div>
                </FormItem>
              )}
            />
          ) : null}

          {isSurvivalEscrow && trancheRows.length > 0 ? (
            <CollapsibleSection
              title="How payouts & replant rollovers work"
              summary="Stages, fees, and empty-stage handling"
              defaultOpen={false}
            >
              <div className="flex flex-col gap-2">
                <p className="text-sm font-semibold text-foreground">
                  Payout schedule
                </p>
                <ul className="flex flex-col gap-2">
                  {trancheRows.map((row) => (
                    <li
                      key={row.stage}
                      className="flex flex-col gap-1 rounded-lg border border-border bg-card px-3 py-2 text-xs sm:flex-row sm:items-center sm:justify-between"
                    >
                      <span className="font-medium text-foreground">
                        {row.label}
                      </span>
                      <span className="text-muted-foreground tabular-nums">
                        π {formatPiAmount(row.budgetPi)} ·{" "}
                        {row.unlockDate
                          ? `opens ${format(row.unlockDate, "PPP")}`
                          : "opens after the Local Bounty ends"}
                      </span>
                    </li>
                  ))}
                </ul>
                <p className="text-xs leading-relaxed text-muted-foreground">
                  After the {feePercent}% fee, the pool splits{" "}
                  {Math.round(
                    survivalEscrowConfig.trancheFractions.PLANTING * 100,
                  )}
                  % for planting,{" "}
                  {Math.round(
                    survivalEscrowConfig.trancheFractions.SURVIVAL_90D * 100,
                  )}
                  % for trees alive at 90 days, and{" "}
                  {Math.round(
                    survivalEscrowConfig.trancheFractions.SURVIVAL_365D * 100,
                  )}
                  % for trees alive at 1 year. Stages open when the Local Bounty
                  ends, {survivalEscrowConfig.day90UnlockOffsetDays} days later,
                  and {survivalEscrowConfig.day365UnlockOffsetDays} days later.{" "}
                  {sweepEmptyTranchesToGlobal
                    ? "If a survival stage has no trees, that Pi sweeps to the Planter / Verifier Rewards Pot."
                    : "If a survival stage has no trees, that Pi rolls into a tax-exempt Replant Local Bounty (up to 2 replants) before returning to the Planter / Verifier Rewards Pot."}
                </p>
                <p className="text-xs leading-relaxed text-muted-foreground">
                  Leave the sweep option unchecked to automatically replant
                  empty survival tranches into a tax-exempt Replant Local
                  Bounty (up to 2 replants) before any remaining Pi returns to
                  the global Planter / Verifier Rewards Pot.
                </p>
              </div>
            </CollapsibleSection>
          ) : null}

          <p className="flex items-center gap-1.5 text-xs leading-relaxed text-muted-foreground">
            <Coins className="size-3.5 shrink-0" aria-hidden="true" />
            After you create this Local Bounty, deposit π{" "}
            {Number.isFinite(totalBounty) ? totalBounty : 0} to make it live.
          </p>
        </div>

        <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-between">
          <Button
            type="button"
            variant="outline"
            disabled={isPending}
            onClick={() => setFormStep("information")}
            className="min-h-11 w-full sm:w-auto"
          >
            Back
          </Button>
          <Button
            type="submit"
            disabled={isPending}
            className="min-h-11 w-full sm:w-auto"
          >
            {isPending ? (
              <>
                <LoadingAnimation />
                <span className="sr-only">Creating Local Bounty...</span>
              </>
            ) : (
              "Create Local Bounty"
            )}
          </Button>
        </div>
      </form>
    </Form>
  );
}
