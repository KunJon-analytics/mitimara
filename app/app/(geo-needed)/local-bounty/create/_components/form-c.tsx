"use client";

import { useTransition } from "react";
import { useRouter } from "next/navigation";
import { useQueryClient } from "@tanstack/react-query";
import { format } from "date-fns";
import { AlertCircle, Calendar, Coins, MapPin } from "lucide-react";
import { useForm, useWatch } from "react-hook-form";
import { toast } from "sonner";

import { createBounty } from "@/actions/local-bounty/create-bounty";
import { LoadingAnimation } from "@/components/common/loading-animation";
import useCurrentSession from "@/components/providers/session-provider";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Form } from "@/components/ui/form";
import { localBountyLogicConfig } from "@/config/rules";
import {
  createBountySchema,
  CreateBountySchema,
} from "@/lib/validations/local-bounty/create";
import { zodFormResolver } from "@/lib/zod-form-resolver";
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

  const [isPending, startTransition] = useTransition();
  const router = useRouter();
  const queryClient = useQueryClient();

  const form = useForm<CreateBountySchema>({
    resolver: zodFormResolver(createBountySchema),
    defaultValues: formState,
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

  const latitude = watchedLatitude ?? formState.centerLatitude;
  const longitude = watchedLongitude ?? formState.centerLongitude;
  const radius = watchedRadius ?? formState.radius;
  const totalBounty = Number.isFinite(watchedTotalBounty)
    ? watchedTotalBounty
    : formState.totalBounty;
  const feePercent = Math.round(localBountyLogicConfig.tax * 100);
  const feeAmount = Number.isFinite(totalBounty)
    ? (totalBounty * localBountyLogicConfig.tax).toFixed(2)
    : "0.00";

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
    (rangeInvalid ? "End date must be later than start date." : null);

  function onSubmit(values: CreateBountySchema) {
    startTransition(async () => {
      try {
        const result = await createBounty({
          ...values,
        });
        if (result.success) {
          toast.success("Local Bounty created successfully");
          router.push(`/app/local-bounty/${result.localBountyId}`);
          queryClient.invalidateQueries({ queryKey: ["profile", session.id] });
        } else {
          toast.error(result.error);
        }
      } catch (error) {
        toast.error("Network error. Please try again.");
        console.error("Failed to create Local Bounty:", error);
      }
    });
  }

  return (
    <Form {...form}>
      <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-5">
        {validationMessage ? (
          <Alert variant="destructive">
            <AlertCircle className="h-4 w-4" aria-hidden="true" />
            <AlertTitle>Check your Local Bounty details</AlertTitle>
            <AlertDescription>{validationMessage}</AlertDescription>
          </Alert>
        ) : null}

        <div className="space-y-4 rounded-sm border border-border bg-background p-4">
          <div className="space-y-1.5">
            <h3 className="font-display text-xl font-bold uppercase leading-none tracking-[-0.015em] text-foreground">
              {watchedTitle || "Untitled Local Bounty"}
            </h3>
            <p className="text-sm leading-relaxed text-muted-foreground">
              {watchedDescription ||
                "No description provided for this Local Bounty."}
            </p>
          </div>

          <div className="border-t border-border" />

          <dl className="grid gap-3 sm:grid-cols-2">
            <div className="flex items-start gap-2.5 rounded-sm border border-border bg-card p-3">
              <MapPin
                className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground"
                aria-hidden="true"
              />
              <div className="min-w-0">
                <dt className="text-xs text-muted-foreground">Location</dt>
                <dd className="mt-0.5 font-mono text-xs tabular-nums text-foreground">
                  {latitude.toFixed(6)}, {longitude.toFixed(6)}
                </dd>
                <dd className="text-xs text-muted-foreground tabular-nums">
                  Radius: {radius} km
                </dd>
              </div>
            </div>

            <div className="flex items-start gap-2.5 rounded-sm border border-border bg-card p-3">
              <Calendar
                className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground"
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

          <dl className="grid gap-3 sm:grid-cols-2">
            <div className="flex items-center justify-between gap-2 rounded-sm border border-border bg-card p-3">
              <dt className="text-sm font-medium text-foreground">
                Total Bounty
              </dt>
              <dd className="font-display text-lg font-extrabold tabular-nums text-foreground">
                π {Number.isFinite(totalBounty) ? totalBounty : 0}
              </dd>
            </div>
            <div className="flex items-center justify-between gap-2 rounded-sm border border-border bg-card p-3">
              <dt className="text-sm text-muted-foreground">
                Platform fee ({feePercent}%)
              </dt>
              <dd className="text-sm font-medium tabular-nums text-foreground">
                π {feeAmount}
              </dd>
            </div>
          </dl>

          <p className="flex items-center gap-1.5 text-xs leading-relaxed text-muted-foreground">
            <Coins className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            After creation, deposit π{" "}
            {Number.isFinite(totalBounty) ? totalBounty : 0} to activate this
            Local Bounty.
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
            {isPending ? <LoadingAnimation /> : "Create Local Bounty"}
          </Button>
        </div>
      </form>
    </Form>
  );
}
