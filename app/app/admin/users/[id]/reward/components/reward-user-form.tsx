"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { useForm, useWatch } from "react-hook-form";
import { toast } from "sonner";
import { ShieldAlert } from "lucide-react";

import {
  AuthGateCard,
} from "@/components/app/operate-primitives";
import { LoadingAnimation } from "@/components/common/loading-animation";
import useCurrentSession from "@/components/providers/session-provider";
import { Button } from "@/components/ui/button";
import {
  Credenza,
  CredenzaClose,
  CredenzaContent,
  CredenzaDescription,
  CredenzaFooter,
  CredenzaHeader,
  CredenzaTitle,
} from "@/components/ui/credenza";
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
import { Skeleton } from "@/components/ui/skeleton";
import { Textarea } from "@/components/ui/textarea";
import { rewardUser } from "@/actions/admin/reward-user";
import { cn } from "@/lib/utils";
import { zodFormResolver } from "@/lib/zod-form-resolver";
import {
  rewardUserSchema,
  RewardUserValues,
} from "@/lib/validations/admin/reward-user";

type RewardUserFormProps = {
  userId: string;
  ecosystemPoints: number;
  policingPoints: number;
};

function RewardUserFormSkeleton() {
  return (
    <div
      role="status"
      aria-label="Loading points adjustment form"
      className="space-y-4"
    >
      <Skeleton className="h-5 w-28 rounded-sm" />
      <Skeleton className="h-20 w-full rounded-sm" />
      <Skeleton className="h-5 w-24 rounded-sm" />
      <Skeleton className="h-20 w-full rounded-sm" />
      <Skeleton className="h-20 w-full rounded-sm" />
      <Skeleton className="h-11 w-44 rounded-sm" />
    </div>
  );
}

export function RewardUserForm({
  userId,
  ecosystemPoints,
  policingPoints,
}: RewardUserFormProps) {
  const [isPending, startTransition] = useTransition();
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [pendingPenalize, setPendingPenalize] =
    useState<RewardUserValues | null>(null);
  const router = useRouter();
  const {
    accessToken,
    session,
    isPending: isSessionPending,
  } = useCurrentSession();
  const isAdminUser = session.isAdmin;

  const form = useForm<RewardUserValues>({
    resolver: zodFormResolver(rewardUserSchema),
    defaultValues: {
      pointType: "ecosystem",
      action: "reward",
      amount: 1,
      reason: "",
    },
  });

  const watchedPointType = useWatch({
    control: form.control,
    name: "pointType",
  });
  const watchedAction = useWatch({ control: form.control, name: "action" });
  const watchedAmount = useWatch({ control: form.control, name: "amount" });
  const reasonValue =
    useWatch({ control: form.control, name: "reason" }) ?? "";

  const reasonRemaining = Math.max(0, 10 - reasonValue.length);
  const rawAmount = Number(watchedAmount);
  const isValidAmount =
    Number.isFinite(rawAmount) && rawAmount > 0 && Number.isInteger(rawAmount);
  const amountValue = isValidAmount ? rawAmount : 0;

  const currentBalance =
    watchedPointType === "ecosystem" ? ecosystemPoints : policingPoints;
  const pointTypeLabel =
    watchedPointType === "ecosystem" ? "Ecosystem Points" : "Policing Points";
  const delta = watchedAction === "reward" ? amountValue : -amountValue;
  const rawResult = currentBalance + delta;
  const resultingBalance = Math.max(0, rawResult);
  const isClamped = watchedAction === "penalize" && rawResult < 0;

  function applyAdjustment(values: RewardUserValues) {
    startTransition(async () => {
      try {
        if (!isAdminUser) {
          toast.error("You are not authorized to adjust User points.");
          return;
        }

        const result = await rewardUser({
          userId,
          pointType: values.pointType,
          action: values.action,
          amount: values.amount,
          reason: values.reason,
          accessToken,
        });

        if (result.success) {
          toast.success(
            `User has been ${
              values.action === "reward" ? "rewarded" : "penalized"
            } successfully.`,
          );
          router.refresh();
          form.reset();
        } else {
          toast.error(result.error || "Something went wrong");
        }
      } catch {
        toast.error("An unexpected error occurred");
      }
    });
  }

  function onSubmit(values: RewardUserValues) {
    if (values.action === "penalize") {
      setPendingPenalize(values);
      setConfirmOpen(true);
      return;
    }

    applyAdjustment(values);
  }

  function onConfirmPenalize() {
    if (!pendingPenalize) {
      return;
    }

    const values = pendingPenalize;
    setConfirmOpen(false);
    setPendingPenalize(null);
    applyAdjustment(values);
  }

  if (isSessionPending) {
    return <RewardUserFormSkeleton />;
  }

  if (!session.isLoggedIn) {
    return (
      <AuthGateCard
        title="Sign in to adjust User points"
        description="Sign in with an Admin Pi identity to adjust a User's Ecosystem Points or Policing Points."
        redirect={`/app/admin/users/${userId}/reward`}
      />
    );
  }

  if (!isAdminUser) {
    return (
      <div
        role="status"
        className="flex items-start gap-3 rounded-sm border border-border bg-card p-4 text-sm"
      >
        <ShieldAlert
          className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground"
          aria-hidden="true"
        />
        <div className="min-w-0 space-y-1">
          <p className="font-semibold text-foreground">Admin access required</p>
          <p className="leading-relaxed text-muted-foreground">
            You are not authorized to adjust User points. Only an Admin can
            change Ecosystem Points or Policing Points balances.
          </p>
        </div>
      </div>
    );
  }

  return (
    <>
      <Form {...form}>
        <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-6">
          <FormField
            control={form.control}
            name="pointType"
            render={({ field }) => (
              <FormItem className="space-y-3">
                <FormLabel>Point Type</FormLabel>
                <FormControl>
                  <RadioGroup
                    onValueChange={field.onChange}
                    value={field.value}
                    className="flex flex-col gap-2"
                  >
                    <FormItem className="flex min-h-11 items-center gap-3 space-y-0 rounded-sm border border-border px-3 py-2">
                      <FormControl>
                        <RadioGroupItem value="ecosystem" />
                      </FormControl>
                      <FormLabel className="font-normal">
                        Ecosystem Points
                      </FormLabel>
                    </FormItem>
                    <FormItem className="flex min-h-11 items-center gap-3 space-y-0 rounded-sm border border-border px-3 py-2">
                      <FormControl>
                        <RadioGroupItem value="policing" />
                      </FormControl>
                      <FormLabel className="font-normal">
                        Policing Points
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
            name="action"
            render={({ field }) => (
              <FormItem className="space-y-3">
                <FormLabel>Action</FormLabel>
                <FormControl>
                  <RadioGroup
                    onValueChange={field.onChange}
                    value={field.value}
                    className="flex flex-col gap-2"
                  >
                    <FormItem className="flex min-h-11 items-center gap-3 space-y-0 rounded-sm border border-border px-3 py-2">
                      <FormControl>
                        <RadioGroupItem value="reward" />
                      </FormControl>
                      <FormLabel className="font-normal">
                        Reward (Add Points)
                      </FormLabel>
                    </FormItem>
                    <FormItem className="flex min-h-11 items-center gap-3 space-y-0 rounded-sm border border-border px-3 py-2">
                      <FormControl>
                        <RadioGroupItem value="penalize" />
                      </FormControl>
                      <FormLabel className="font-normal">
                        Penalize (Remove Points)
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
            name="amount"
            render={({ field }) => (
              <FormItem>
                <FormLabel>Amount</FormLabel>
                <FormControl>
                  <Input
                    type="number"
                    min={1}
                    step={1}
                    inputMode="numeric"
                    placeholder="Enter amount"
                    {...field}
                  />
                </FormControl>
                <FormDescription className="flex flex-wrap items-center justify-between gap-2">
                  <span>
                    Enter a positive whole number of points to{" "}
                    {watchedAction === "reward" ? "add" : "remove"}.
                  </span>
                  <span
                    aria-live="polite"
                    className={cn(
                      "tabular-nums",
                      !isValidAmount && "text-warning",
                    )}
                  >
                    {isValidAmount
                      ? `Amount: ${amountValue}`
                      : "Amount must be a whole number greater than 0"}
                  </span>
                </FormDescription>
                <FormMessage />
              </FormItem>
            )}
          />

          <FormField
            control={form.control}
            name="reason"
            render={({ field }) => (
              <FormItem>
                <FormLabel>Reason</FormLabel>
                <FormControl>
                  <Textarea
                    placeholder="Explain why you are modifying this User's points"
                    className="min-h-24 resize-none"
                    {...field}
                  />
                </FormControl>
                <FormDescription className="flex flex-wrap items-center justify-between gap-2">
                  <span>This will be recorded for audit purposes.</span>
                  <span
                    aria-live="polite"
                    className={cn(
                      "tabular-nums",
                      reasonRemaining > 0 && "text-warning",
                    )}
                  >
                    {reasonValue.length} characters ·{" "}
                    {reasonRemaining > 0
                      ? `${reasonRemaining} more needed (minimum 10)`
                      : "minimum 10 met"}
                  </span>
                </FormDescription>
                <FormMessage />
              </FormItem>
            )}
          />

          <div className="space-y-2 rounded-sm border border-border bg-muted/40 p-4">
            <p className="font-display text-sm font-bold uppercase leading-none tracking-[-0.01em] text-foreground">
              Resulting Balance Preview
            </p>
            <p className="text-sm text-muted-foreground">{pointTypeLabel}</p>
            <p className="font-medium text-foreground tabular-nums">
              Current: {currentBalance} → After adjustment: {resultingBalance}
            </p>
            {isClamped ? (
              <p className="text-xs leading-relaxed text-warning">
                Penalty exceeds the current balance; the resulting balance is
                clamped at 0.
              </p>
            ) : null}
          </div>

          <Button type="submit" disabled={isPending} className="min-h-11">
            {isPending ? (
              <>
                <LoadingAnimation />
                <span>Applying...</span>
              </>
            ) : (
              "Apply Adjustment"
            )}
          </Button>
        </form>
      </Form>

      <Credenza
        open={confirmOpen}
        onOpenChange={(open) => {
          setConfirmOpen(open);
          if (!open) {
            setPendingPenalize(null);
          }
        }}
      >
        <CredenzaContent className="p-4 sm:p-6">
          <CredenzaHeader>
            <CredenzaTitle>Confirm Penalty Adjustment</CredenzaTitle>
            <CredenzaDescription>
              {pendingPenalize
                ? `You are about to remove ${pendingPenalize.amount} ${
                    pendingPenalize.pointType === "ecosystem"
                      ? "Ecosystem Points"
                      : "Policing Points"
                  } from this User. This adjustment is recorded in the audit log and cannot be undone.`
                : "Confirm this penalty adjustment."}
            </CredenzaDescription>
          </CredenzaHeader>
          <CredenzaFooter className="gap-2">
            <CredenzaClose asChild>
              <Button
                variant="outline"
                type="button"
                className="min-h-11"
                disabled={isPending}
              >
                Cancel
              </Button>
            </CredenzaClose>
            <Button
              type="button"
              variant="destructive"
              className="min-h-11"
              disabled={isPending}
              onClick={onConfirmPenalize}
            >
              {isPending ? (
                <>
                  <LoadingAnimation />
                  <span>Applying...</span>
                </>
              ) : (
                "Confirm Penalty"
              )}
            </Button>
          </CredenzaFooter>
        </CredenzaContent>
      </Credenza>
    </>
  );
}
