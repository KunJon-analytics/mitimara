"use client";

import { useTransition } from "react";
import { useRouter } from "next/navigation";
import { addDays, isPast } from "date-fns";
import { Info } from "lucide-react";
import { useForm } from "react-hook-form";
import { toast } from "sonner";

import { updateBountyHunt } from "@/actions/local-bounty/update-bounty";
import { LoadingAnimation } from "@/components/common/loading-animation";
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
import { Textarea } from "@/components/ui/textarea";
import {
  updateBountySchema,
  UpdateBountySchema,
} from "@/lib/validations/local-bounty/update";
import { zodFormResolver } from "@/lib/zod-form-resolver";

type EditGeneralInfoProps = {
  defaultValues: UpdateBountySchema;
  onCancel?: () => void;
  onSaved?: () => void;
};

export function EditGeneralInfo({
  defaultValues,
  onCancel,
  onSaved,
}: EditGeneralInfoProps) {
  const [isPending, startTransition] = useTransition();
  const router = useRouter();
  const addUpdateDate = isPast(addDays(defaultValues.endDate, 1));
  const totalBountyLabel = Number.isFinite(defaultValues.totalBounty)
    ? defaultValues.totalBounty
    : 0;

  const form = useForm<UpdateBountySchema>({
    resolver: zodFormResolver(updateBountySchema),
    defaultValues,
  });

  function onSubmit(values: UpdateBountySchema) {
    startTransition(async () => {
      try {
        const result = await updateBountyHunt({
          ...values,
        });
        if (result.success) {
          toast.success("Local Bounty updated");
          onSaved?.();
          router.refresh();
        } else {
          toast.error(result.error);
        }
      } catch (error) {
        toast.error("Network error. Please try again.");
        console.error("Failed to update Local Bounty:", error);
      }
    });
  }

  return (
    <Form {...form}>
      <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-5">
        <div className="flex items-start gap-2.5 rounded-sm border border-warning/40 bg-warning/10 p-3 text-sm">
          <Info
            className="mt-0.5 h-4 w-4 shrink-0 text-warning"
            aria-hidden="true"
          />
          <p className="leading-relaxed text-foreground">
            This Local Bounty is a Draft. Deposit π{" "}
            <span className="font-semibold tabular-nums">
              {totalBountyLabel}
            </span>{" "}
            to activate it and make it public.
            {addUpdateDate
              ? " Update the start and end dates so they are in the future."
              : ""}
          </p>
        </div>

        <FormField
          control={form.control}
          name="title"
          render={({ field }) => (
            <FormItem>
              <FormLabel>Title</FormLabel>
              <FormControl>
                <Input maxLength={120} {...field} />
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
              <FormLabel>Description</FormLabel>
              <FormControl>
                <Textarea
                  maxLength={300}
                  className="min-h-24"
                  {...field}
                />
              </FormControl>
              <FormDescription>
                Describe the Local Bounty, its rules, and how participants earn
                a share of the Pi pool.
              </FormDescription>
              <FormMessage />
            </FormItem>
          )}
        />

        <div className="grid gap-5 sm:grid-cols-2">
          <FormField
            control={form.control}
            name="startDate"
            render={({ field }) => (
              <FormItem className="flex flex-col">
                <FormLabel>Start Date</FormLabel>
                <FormControl>
                  <DatePicker date={field.value} setDate={field.onChange} />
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
                  <DatePicker date={field.value} setDate={field.onChange} />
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
                  step="any"
                  {...field}
                  onChange={(e) => {
                    const parsedValue = Number.parseFloat(e.target.value);
                    field.onChange(
                      Number.isNaN(parsedValue) ? 0 : parsedValue,
                    );
                  }}
                />
              </FormControl>
              <FormDescription>
                Set the Pi pool for this Local Bounty.
              </FormDescription>
              <FormMessage />
            </FormItem>
          )}
        />

        <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          {onCancel ? (
            <Button
              type="button"
              variant="outline"
              disabled={isPending}
              onClick={onCancel}
              className="min-h-11 w-full sm:w-auto"
            >
              Cancel
            </Button>
          ) : null}
          <Button
            type="submit"
            disabled={isPending}
            className="min-h-11 w-full sm:w-auto"
          >
            {isPending ? <LoadingAnimation /> : "Save Changes"}
          </Button>
        </div>
      </form>
    </Form>
  );
}
