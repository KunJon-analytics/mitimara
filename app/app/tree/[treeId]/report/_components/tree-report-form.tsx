"use client";

import { useEffect, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AlertCircle } from "lucide-react";
import { zodResolver } from "@hookform/resolvers/zod";
import { useForm, useWatch } from "react-hook-form";
import { toast } from "sonner";

import { createTreeReport } from "@/actions/tree/create-tree-report";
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
import { Textarea } from "@/components/ui/textarea";
import {
  treeReportFormSchema,
  TreeReportFormSchema,
} from "@/lib/validations/tree";

interface TreeReportFormProps {
  treeId: string;
  accessToken: string;
  isAuthentic: boolean;
  userPolicingPoints: number;
}

const MIN_REPORT_LENGTH = 20;
const MAX_REPORT_LENGTH = 1000;

export function TreeReportForm({
  treeId,
  isAuthentic,
  accessToken,
  userPolicingPoints,
}: TreeReportFormProps) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();

  const form = useForm<TreeReportFormSchema>({
    resolver: zodResolver(treeReportFormSchema),
    defaultValues: {
      report: "",
      accessToken,
      treeId,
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
        const result = await createTreeReport({
          treeId,
          report: values.report,
          accessToken,
        });

        if (result.success) {
          toast.success("Tree Report filed", {
            description:
              "Your Tree Report was submitted for Admin resolution.",
          });
          router.push(`/app/tree/${treeId}`);
        } else {
          toast.error("Tree Report not filed", {
            icon: <AlertCircle className="h-4 w-4" aria-hidden="true" />,
            description: result.error || "Something went wrong",
          });
        }
      } catch {
        toast.error("Tree Report not filed", {
          icon: <AlertCircle className="h-4 w-4" aria-hidden="true" />,
          description: "An unexpected error occurred. Please try again.",
        });
      }
    });
  }

  return (
    <div className="space-y-5">
      <section
        aria-labelledby="tree-report-guidelines"
        className="space-y-2 rounded-sm border border-border bg-background p-4 text-sm"
      >
        <h3
          id="tree-report-guidelines"
          className="font-display text-base font-bold uppercase leading-none tracking-[-0.01em] text-foreground"
        >
          Important Information
        </h3>
        <ul className="list-disc space-y-1.5 pl-5 leading-relaxed text-muted-foreground">
          <li>Filing a Tree Report uses 1 Policing Point from your balance.</li>
          <li className="tabular-nums">
            You currently have {userPolicingPoints} Policing Point
            {userPolicingPoints === 1 ? "" : "s"}.
          </li>
          <li>
            Admin resolves Tree Reports. False Tree Reports may result in
            penalties.
          </li>
          <li>
            {isAuthentic
              ? "You are reporting a Tree marked authentic that you believe is fake."
              : "You are contesting a Tree marked fake that you believe is authentic."}
          </li>
        </ul>
      </section>

      <Form {...form}>
        <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-5">
          <FormField
            control={form.control}
            name="report"
            render={({ field }) => (
              <FormItem>
                <div className="flex items-center justify-between gap-2">
                  <FormLabel>Tree Report Details</FormLabel>
                  <span className="text-xs tabular-nums text-muted-foreground">
                    {reportLength}/{MAX_REPORT_LENGTH}
                  </span>
                </div>
                <FormControl>
                  <Textarea
                    placeholder="Explain why you are filing this Tree Report. Include what you observed at the Tree location and any supporting details."
                    className="min-h-[160px]"
                    maxLength={MAX_REPORT_LENGTH}
                    {...field}
                  />
                </FormControl>
                <FormDescription>
                  Include any details or links to supporting Tree Evidence and
                  observations. Minimum {MIN_REPORT_LENGTH} characters.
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
              {isPending ? <LoadingAnimation /> : "Submit Tree Report"}
            </Button>
          </div>
        </form>
      </Form>
    </div>
  );
}
