"use client";

import { useEffect } from "react";
import { startOfDay } from "date-fns";
import { useForm, useWatch } from "react-hook-form";
import { z } from "zod";

import { Button } from "@/components/ui/button";
import { DatePicker } from "@/components/ui/date-picker";
import {
  Form,
  FormControl,
  FormDescription,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from "@/components/ui/form";
import { Input } from "@/components/ui/input";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Textarea } from "@/components/ui/textarea";
import {
  localBountyLogicConfig,
  MAX_LOCAL_BOUNTY_PI,
  survivalEscrowConfig,
} from "@/config/rules";
import { formBSchema } from "@/lib/validations/local-bounty/create";
import { zodFormResolver } from "@/lib/zod-form-resolver";
import { BountyModeBadge } from "../../_components/bounty-mode-badge";
import useBountyForm from "./bounty-form-context";

const TITLE_MAX_LENGTH = 60;
const DESCRIPTION_MAX_LENGTH = 200;

export function FormB() {
  const { formState, setFormState, setFormStep } = useBountyForm();
  const { description, endDate, startDate, title, totalBounty } = formState;
  const initialMode =
    formState.mode ??
    (totalBounty >= survivalEscrowConfig.defaultMinPi
      ? "SURVIVAL_ESCROW"
      : "QUICK_PLANTING");

  const form = useForm<z.infer<typeof formBSchema>>({
    resolver: zodFormResolver(formBSchema),
    defaultValues: {
      description,
      endDate,
      startDate,
      title,
      totalBounty,
      mode: initialMode,
      sweepEmptyTranchesToGlobal:
        formState.sweepEmptyTranchesToGlobal ?? false,
    },
  });

  const titleValue =
    useWatch({ control: form.control, name: "title" }) ?? "";
  const descriptionValue =
    useWatch({ control: form.control, name: "description" }) ?? "";
  const watchedTotalBounty = useWatch({
    control: form.control,
    name: "totalBounty",
  });
  const watchedMode = useWatch({ control: form.control, name: "mode" });

  const totalBountyValue = Number.isFinite(watchedTotalBounty)
    ? watchedTotalBounty
    : totalBounty;
  const requiresSurvivalEscrow =
    totalBountyValue >= survivalEscrowConfig.defaultMinPi;
  const isSurvivalMode =
    requiresSurvivalEscrow || watchedMode === "SURVIVAL_ESCROW";

  useEffect(() => {
    if (requiresSurvivalEscrow && watchedMode !== "SURVIVAL_ESCROW") {
      form.setValue("mode", "SURVIVAL_ESCROW", { shouldValidate: true });
    }
  }, [form, requiresSurvivalEscrow, watchedMode]);

  function onSubmit(values: z.infer<typeof formBSchema>) {
    const mode = requiresSurvivalEscrow
      ? "SURVIVAL_ESCROW"
      : (values.mode ?? initialMode);
    const sweepEmptyTranchesToGlobal =
      mode === "SURVIVAL_ESCROW"
        ? Boolean(values.sweepEmptyTranchesToGlobal)
        : false;
    const nextValues = { ...values, mode, sweepEmptyTranchesToGlobal };
    setFormState((prevState) => {
      return {
        ...prevState,
        ...nextValues,
        territoryMode: prevState.territoryMode,
        selectedH3Cells: prevState.selectedH3Cells,
        boundaryGeoJson: prevState.boundaryGeoJson,
        centerLatitude: prevState.centerLatitude,
        centerLongitude: prevState.centerLongitude,
        radius: prevState.radius,
      };
    });
    setFormStep("summary");
  }

  const feePercent = Math.round(localBountyLogicConfig.tax * 100);
  const plantingPct = Math.round(
    survivalEscrowConfig.trancheFractions.PLANTING * 100,
  );
  const survival90Pct = Math.round(
    survivalEscrowConfig.trancheFractions.SURVIVAL_90D * 100,
  );
  const survival365Pct = Math.round(
    survivalEscrowConfig.trancheFractions.SURVIVAL_365D * 100,
  );

  return (
    <Form {...form}>
      <form onSubmit={form.handleSubmit(onSubmit)} className="flex flex-col gap-6">
        <FormField
          control={form.control}
          name="title"
          render={({ field }) => (
            <FormItem>
              <div className="flex items-center justify-between gap-2">
                <FormLabel>Title</FormLabel>
                <span className="text-xs tabular-nums text-muted-foreground">
                  {titleValue.length}/{TITLE_MAX_LENGTH}
                </span>
              </div>
              <FormControl>
                <Input maxLength={TITLE_MAX_LENGTH} {...field} />
              </FormControl>
              <FormDescription>
                Give this Local Bounty a clear title.
              </FormDescription>
              <FormMessage />
            </FormItem>
          )}
        />

        <FormField
          control={form.control}
          name="description"
          render={({ field }) => (
            <FormItem>
              <div className="flex items-center justify-between gap-2">
                <FormLabel>Description</FormLabel>
                <span className="text-xs tabular-nums text-muted-foreground">
                  {descriptionValue.length}/{DESCRIPTION_MAX_LENGTH}
                </span>
              </div>
              <FormControl>
                <Textarea
                  maxLength={DESCRIPTION_MAX_LENGTH}
                  className="min-h-24"
                  {...field}
                />
              </FormControl>
              <FormDescription>
                Explain the goal, the rules, and how people earn a share of the
                Pi pool.
              </FormDescription>
              <FormMessage />
            </FormItem>
          )}
        />

        <div className="grid gap-6 sm:grid-cols-2">
          <FormField
            control={form.control}
            name="startDate"
            render={({ field }) => (
              <FormItem className="flex flex-col">
                <FormLabel>Start Date</FormLabel>
                <FormControl>
                  <DatePicker
                    date={field.value}
                    setDate={field.onChange}
                    disabled={{ before: startOfDay(new Date()) }}
                  />
                </FormControl>
                <FormMessage />
              </FormItem>
            )}
          />
          <FormField
            control={form.control}
            name="endDate"
            render={({ field }) => (
              <FormItem className="flex flex-col">
                <FormLabel>End Date</FormLabel>
                <FormControl>
                  <DatePicker
                    date={field.value}
                    setDate={field.onChange}
                    disabled={{ before: startOfDay(new Date()) }}
                  />
                </FormControl>
                <FormMessage />
              </FormItem>
            )}
          />
        </div>

        <FormField
          control={form.control}
          name="totalBounty"
          render={({ field }) => (
            <FormItem>
              <FormLabel>Total Bounty (π)</FormLabel>
              <FormControl>
                <Input
                  type="number"
                  min={1}
                  max={MAX_LOCAL_BOUNTY_PI}
                  step="any"
                  {...field}
                  onChange={(e) => {
                    const parsedValue = Number.parseFloat(e.target.value);
                    const value = Number.isNaN(parsedValue) ? 0 : parsedValue;

                    field.onChange(value);
                  }}
                />
              </FormControl>
              <FormDescription>
                Set the Pi pool for this local tree drive. A {feePercent}% fee
                is taken when you activate it.
              </FormDescription>
              <FormMessage />
            </FormItem>
          )}
        />

        <FormField
          control={form.control}
          name="mode"
          render={({ field }) => (
            <FormItem className="flex flex-col gap-3">
              <FormLabel>Payout Style</FormLabel>
              <FormControl>
                <RadioGroup
                  value={requiresSurvivalEscrow ? "SURVIVAL_ESCROW" : field.value}
                  onValueChange={field.onChange}
                  className="grid gap-3 sm:grid-cols-2"
                >
                  <label
                    htmlFor="bounty-mode-survival"
                    className="flex cursor-pointer items-start gap-3 rounded-xl border border-border bg-background p-4 transition-colors has-[[data-state=checked]]:border-primary"
                  >
                    <RadioGroupItem
                      id="bounty-mode-survival"
                      value="SURVIVAL_ESCROW"
                      className="mt-0.5"
                    />
                    <span className="flex flex-col min-w-0 gap-1.5">
                      <BountyModeBadge mode="SURVIVAL_ESCROW" className="w-fit" />
                      <span className="block text-xs leading-relaxed text-muted-foreground tabular-nums">
                        Pays in 3 stages: {plantingPct}% at planting,{" "}
                        {survival90Pct}% at 90 days, and {survival365Pct}% at 1
                        year. Stages open when the drive ends,{" "}
                        {survivalEscrowConfig.day90UnlockOffsetDays} days later,
                        and {survivalEscrowConfig.day365UnlockOffsetDays} days
                        later. If no trees reach a survival stage, that
                        stage&apos;s Pi rolls into a tax-exempt Replant Local
                        Bounty (up to 2 replants) unless you opt into the global
                        rewards pot sweep.
                      </span>
                    </span>
                  </label>

                  <label
                    htmlFor="bounty-mode-quick"
                    aria-disabled={requiresSurvivalEscrow}
                    className={`flex items-start gap-3 rounded-xl border border-border bg-background p-4 transition-colors has-[[data-state=checked]]:border-primary ${
 requiresSurvivalEscrow
 ? "cursor-not-allowed opacity-60"
 : "cursor-pointer"
 }`}
                  >
                    <RadioGroupItem
                      id="bounty-mode-quick"
                      value="QUICK_PLANTING"
                      disabled={requiresSurvivalEscrow}
                      className="mt-0.5"
                    />
                    <span className="flex flex-col min-w-0 gap-1.5">
                      <BountyModeBadge mode="QUICK_PLANTING" className="w-fit" />
                      <span className="block text-xs leading-relaxed text-muted-foreground tabular-nums">
                        {requiresSurvivalEscrow
                          ? `Only for drives under ${survivalEscrowConfig.defaultMinPi} Pi. Drives of ${survivalEscrowConfig.defaultMinPi} Pi or more use Survival Escrow.`
                          : "Everyone who joins claims a share of what is left when the drive ends."}
                      </span>
                    </span>
                  </label>
                </RadioGroup>
              </FormControl>
              <FormDescription className="tabular-nums">
                {requiresSurvivalEscrow
                  ? `Your pool is ${totalBountyValue} Pi, so this drive uses staged survival payouts.`
                  : "Choose staged survival payouts for long-term accountability, or a quick payout at the end."}
              </FormDescription>
              <FormMessage />
            </FormItem>
          )}
        />

        {isSurvivalMode ? (
          <FormField
            control={form.control}
            name="sweepEmptyTranchesToGlobal"
            render={({ field }) => (
              <FormItem className="rounded-xl border border-border bg-background p-4">
                <div className="flex items-start gap-3">
                  <input
                    id="bounty-sweep-empty-tranches"
                    type="checkbox"
                    name={field.name}
                    ref={field.ref}
                    checked={Boolean(field.value)}
                    onChange={(event) => field.onChange(event.target.checked)}
                    onBlur={field.onBlur}
                    className="mt-0.5 size-4 shrink-0 cursor-pointer rounded-sm border border-input accent-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
                  />
                  <div className="flex min-w-0 flex-col gap-1">
                    <FormLabel
                      htmlFor="bounty-sweep-empty-tranches"
                      className="cursor-pointer text-sm font-semibold leading-snug text-foreground"
                    >
                      Sweep unused survival funds to the global Planter / Verifier Rewards Pot
                    </FormLabel>
                    <FormDescription className="text-xs leading-relaxed text-muted-foreground">
                      Leave unchecked to automatically replant empty survival
                      tranches into a tax-exempt Replant Local Bounty (up to 2
                      replants) before any remaining Pi returns to the global
                      pot.
                    </FormDescription>
                  </div>
                </div>
              </FormItem>
            )}
          />
        ) : null}

        <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-between">
          <Button
            type="button"
            variant="outline"
            onClick={() => setFormStep("location")}
            className="min-h-11 w-full sm:w-auto"
          >
            Back
          </Button>
          <Button type="submit" className="min-h-11 w-full sm:w-auto">
            Next
          </Button>
        </div>
      </form>
    </Form>
  );
}
