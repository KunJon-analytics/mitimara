"use client";

import { useEffect, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { zodResolver } from "@hookform/resolvers/zod";
import { useForm, useWatch } from "react-hook-form";
import { toast } from "sonner";

import { createTreeReport } from "@/actions/tree/create-tree-report";
import { InfoPopover } from "@/components/app/info-surface";
import { LoadingAnimation } from "@/components/common/loading-animation";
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
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import type {
  MilestoneStage,
  MilestoneStatus,
} from "@/generated/prisma/enums";
import {
  getMilestoneStatusMeta,
  MILESTONE_STAGE_LABELS,
} from "@/lib/app/status-mappers";
import {
  treeReportFormSchema,
  TreeReportFormSchema,
} from "@/lib/validations/tree";

type MilestoneOption = {
  id: string;
  stage: MilestoneStage;
  status: MilestoneStatus;
};

interface TreeReportFormProps {
  treeId: string;
  accessToken: string;
  isAuthentic: boolean;
  userPolicingPoints: number;
  targetMilestoneId?: string | null;
  milestoneOptions?: readonly MilestoneOption[];
}

const MIN_REPORT_LENGTH = 20;
const MAX_REPORT_LENGTH = 1000;

export function TreeReportForm({
  treeId,
  isAuthentic,
  accessToken,
  userPolicingPoints,
  targetMilestoneId = null,
  milestoneOptions = [],
}: TreeReportFormProps) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();

  const form = useForm<TreeReportFormSchema>({
    resolver: zodResolver(treeReportFormSchema),
    defaultValues: {
      report: "",
      accessToken,
      treeId,
      ...(targetMilestoneId ? { milestoneId: targetMilestoneId } : {}),
    },
  });

  useEffect(() => {
    if (accessToken) {
      form.setValue("accessToken", accessToken);
    }
  }, [accessToken, form]);

  const reportValue =
    useWatch({ control: form.control, name: "report" }) ?? "";
  const reportLength = reportValue.length;

  function onSubmit(values: TreeReportFormSchema) {
    startTransition(async () => {
      try {
        const milestoneId = values.milestoneId || targetMilestoneId || undefined;
        const result = await createTreeReport({
          treeId,
          report: values.report,
          accessToken,
          ...(milestoneId ? { milestoneId } : {}),
        });

        if (result.success) {
          toast.success("Report sent", {
            description: "An Admin will review your report.",
          });
          router.push(`/app/tree/${treeId}`);
        } else {
          toast.error("Report not sent", {
            description: result.error || "Something went wrong",
          });
        }
      } catch {
        toast.error("Report not sent", {
          description: "Something went wrong. Please try again.",
        });
      }
    });
  }

  return (
    <div className="flex flex-col gap-5">
      <section
        aria-labelledby="tree-report-guidelines"
        className="flex flex-col rounded-xl border border-border bg-background p-4 text-sm gap-2"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <h3
              id="tree-report-guidelines"
              className="font-sans text-base font-bold leading-none tracking-[-0.01em] text-foreground"
            >
              Before You Report
            </h3>
            <InfoPopover
              label="Tree Report rules"
              title="Before you report"
              align="start"
              docsHref="/docs/policing-and-disputes"
              docsLabel="Policing and disputes rules"
            >
              <p>
                Sending a report uses 1 Policing Point. An Admin reviews each
                report. False reports can lead to penalties.
              </p>
              <p>
                {isAuthentic
                  ? "You are reporting a tree marked real that you think is fake."
                  : "You are standing up for a tree marked fake that you think is real."}
              </p>
            </InfoPopover>
          </div>
          <p className="text-xs text-muted-foreground tabular-nums">
            You have {userPolicingPoints} Policing Point
            {userPolicingPoints === 1 ? "" : "s"} now.
          </p>
        </div>
        <p className="text-xs leading-relaxed text-muted-foreground">
          Filing costs 1 Policing Point; false reports carry penalties.
        </p>
      </section>

      <Form {...form}>
        <form onSubmit={form.handleSubmit(onSubmit)} className="flex flex-col gap-5">
          {milestoneOptions.length > 1 ? (
            <FormField
              control={form.control}
              name="milestoneId"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Which Tree Check are you reporting?</FormLabel>
                  <Select
                    onValueChange={field.onChange}
                    value={field.value ?? targetMilestoneId ?? ""}
                  >
                    <FormControl>
                      <SelectTrigger className="min-h-11 w-full">
                        <SelectValue placeholder="Select a Tree Check" />
                      </SelectTrigger>
                    </FormControl>
                    <SelectContent>
                      {milestoneOptions.map((option) => (
                        <SelectItem key={option.id} value={option.id}>
                          {MILESTONE_STAGE_LABELS[option.stage]} ·{" "}
                          {getMilestoneStatusMeta(option.status).label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  <FormMessage />
                </FormItem>
              )}
            />
          ) : milestoneOptions.length === 1 ? (
            <p className="rounded-lg border border-border bg-background px-3 py-2.5 text-sm text-muted-foreground">
              Reporting the{" "}
              <span className="font-medium text-foreground">
                {MILESTONE_STAGE_LABELS[milestoneOptions[0].stage]}
              </span>{" "}
              Tree Check.
            </p>
          ) : null}

          <FormField
            control={form.control}
            name="report"
            render={({ field }) => (
              <FormItem>
                <div className="flex items-center justify-between gap-2">
                  <FormLabel>What happened?</FormLabel>
                  <span className="text-xs tabular-nums text-muted-foreground">
                    {reportLength}/{MAX_REPORT_LENGTH}
                  </span>
                </div>
                <FormControl>
                  <Textarea
                    placeholder="Tell us why this tree looks wrong or why a fake mark is mistaken. Share what you saw at the spot and any helpful details."
                    className="min-h-[160px]"
                    maxLength={MAX_REPORT_LENGTH}
                    {...field}
                  />
                </FormControl>
                <FormDescription>
                  Add any details or links to photos that help. At least{" "}
                  {MIN_REPORT_LENGTH} characters.
                </FormDescription>
                <FormMessage />
              </FormItem>
            )}
          />

          <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <Button
              asChild
              variant="outline"
              className="min-h-11 w-full sm:w-auto"
            >
              <Link href={`/app/tree/${treeId}`}>Cancel</Link>
            </Button>
            <Button
              type="submit"
              disabled={isPending || userPolicingPoints < 1}
              className="min-h-11 w-full sm:w-auto"
            >
              {isPending ? <LoadingAnimation /> : "Send Report"}
            </Button>
          </div>
        </form>
      </Form>
    </div>
  );
}
