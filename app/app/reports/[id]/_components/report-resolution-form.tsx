"use client";

import { useTransition } from "react";
import { useRouter } from "next/navigation";
import { zodResolver } from "@hookform/resolvers/zod";
import { useForm, useWatch } from "react-hook-form";
import { AlertCircle, CheckCircle } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import {
  Form,
  FormControl,
  FormDescription,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from "@/components/ui/form";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";
import {
  resolutionFormSchema,
  ResolutionFormValues,
} from "@/lib/validations/tree";
import { LoadingAnimation } from "@/components/common/loading-animation";
import { resolveReport } from "@/actions/admin/resolve-report";
import useCurrentSession from "@/components/providers/session-provider";

export function ReportResolutionForm({ reportId }: { reportId: string }) {
  const [isPending, startTransition] = useTransition();
  const router = useRouter();
  const { accessToken } = useCurrentSession();

  const form = useForm<ResolutionFormValues>({
    resolver: zodResolver(resolutionFormSchema),
    defaultValues: {
      resolution: undefined,
      notes: "",
      reportId,
      accessToken,
    },
  });

  const notesValue = useWatch({ control: form.control, name: "notes" }) ?? "";
  const notesRemaining = Math.max(0, 10 - notesValue.length);

  function onSubmit(values: ResolutionFormValues) {
    startTransition(async () => {
      try {
        const result = await resolveReport(values);

        if (result.success) {
          toast.success("Tree Report Resolved", {
            icon: <CheckCircle className="h-4 w-4" />,
            description: `The Tree Report has been marked as ${
              values.resolution === "AGREED" ? "Agreed" : "Declined"
            }.`,
          });

          router.refresh();
        } else {
          toast.error("Error", {
            icon: <AlertCircle className="h-4 w-4" />,
            description: result.error || "Something went wrong",
          });
        }
      } catch {
        toast.error("Error", {
          icon: <AlertCircle className="h-4 w-4" />,
          description: "An unexpected error occurred",
        });
      }
    });
  }

  return (
    <Form {...form}>
      <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-6">
        <FormField
          control={form.control}
          name="resolution"
          render={({ field }) => (
            <FormItem className="space-y-3">
              <FormLabel>Resolution</FormLabel>
              <FormControl>
                <RadioGroup
                  onValueChange={field.onChange}
                  value={field.value ?? ""}
                  className="flex flex-col gap-2"
                >
                  <FormItem className="flex min-h-11 items-center gap-3 space-y-0 rounded-sm border border-border px-3 py-2">
                    <FormControl>
                      <RadioGroupItem value="AGREED" />
                    </FormControl>
                    <FormLabel className="font-normal">
                      Agree with Tree Report
                    </FormLabel>
                  </FormItem>
                  <FormItem className="flex min-h-11 items-center gap-3 space-y-0 rounded-sm border border-border px-3 py-2">
                    <FormControl>
                      <RadioGroupItem value="DECLINED" />
                    </FormControl>
                    <FormLabel className="font-normal">
                      Decline Tree Report
                    </FormLabel>
                  </FormItem>
                </RadioGroup>
              </FormControl>
              <FormMessage />
            </FormItem>
          )}
        />

        <FormField
          control={form.control}
          name="notes"
          render={({ field }) => (
            <FormItem>
              <FormLabel>Resolution Notes</FormLabel>
              <FormControl>
                <Textarea
                  placeholder="Provide notes about your decision"
                  className="min-h-24 resize-none"
                  maxLength={500}
                  {...field}
                />
              </FormControl>
              <FormDescription className="flex flex-wrap items-center justify-between gap-2">
                <span>These notes will be recorded for audit purposes.</span>
                <span
                  aria-live="polite"
                  className={cn(
                    "tabular-nums",
                    notesRemaining > 0 && "text-warning",
                  )}
                >
                  {notesValue.length}/500 ·{" "}
                  {notesRemaining > 0
                    ? `${notesRemaining} more characters needed`
                    : "minimum 10 characters met"}
                </span>
              </FormDescription>
              <FormMessage />
            </FormItem>
          )}
        />

        <div className="flex flex-col gap-2 sm:flex-row">
          <Button
            type="submit"
            disabled={isPending}
            className="min-h-11 sm:flex-1"
          >
            {isPending ? (
              <>
                <LoadingAnimation />
                <span>Submitting resolution...</span>
              </>
            ) : (
              "Submit Resolution"
            )}
          </Button>
          <Button
            type="button"
            variant="outline"
            onClick={() => form.reset()}
            className="min-h-11 sm:flex-1"
            disabled={isPending}
          >
            Reset Form
          </Button>
        </div>
      </form>
    </Form>
  );
}
