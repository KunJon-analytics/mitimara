"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { CheckCircle2, Loader2, TreeDeciduous } from "lucide-react";
import { toast } from "sonner";

import LoginModal from "@/components/auth/login-modal";
import { PaymentFeedback } from "@/components/payments/payment-feedback";
import useCurrentSession from "@/components/providers/session-provider";
import { ProofCardShareButton } from "@/components/share/proof-card-share-button";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button, type ButtonProps } from "@/components/ui/button";
import { Field, FieldDescription, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import {
  Sheet,
  SheetClose,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from "@/components/ui/sheet";
import { adoptionConfig } from "@/config/rules";
import { siteConfig } from "@/config/site";
import { usePiPayment } from "@/hooks/use-pi-payment";
import { computeTreeAdoptionSplit } from "@/lib/adoptions/rules";
import { buildAdoptionProofIdentity } from "@/lib/adoptions/share-identity";
import type { SurvivalStage } from "@/lib/adoptions/types";
import { formatPi } from "@/lib/app/format";
import { postJson } from "@/lib/http/post-json";
import { formatPiForMemo } from "@/lib/payments/rules/memos";
import {
  AdoptionAmountPresets,
  DedicationAndAnonymousFields,
  PiBrowserPaymentGate,
  readAdoptionApiError,
  STEWARDSHIP_DISCLAIMER,
  TREE_PI_BROWSER_NOTICE,
} from "./adoption-sheet-parts";

const SURVIVAL_STAGE_LABELS: Record<SurvivalStage, string> = {
  SURVIVAL_90D: "Day 90 survival check",
  SURVIVAL_365D: "Day 365 survival check",
};

const MATURED_TREE_DISCLOSURE =
  "This Tree is matured, so 100% flows to MitiMara's open 70/5/5/20 Revenue Pots.";

const SELF_ADOPTION_MESSAGE = "Planters cannot adopt their own tree.";

const DEFAULT_TRIGGER_LABEL = "Adopt this Tree";
const DEFAULT_AMOUNT_INPUT = String(
  adoptionConfig.treePresetPi[1] ?? adoptionConfig.treeMinPi,
);

type AdoptTreeSheetProps = {
  treeId: string;
  treeName: string;
  planterId: string;
  remainingStages: readonly SurvivalStage[];
  isAdoptable: boolean;
  triggerLabel?: string;
  triggerVariant?: ButtonProps["variant"];
  onAdopted?: () => void;
  hideIfSelfPlanter?: boolean;
  zoneCode?: string | null;
  countryCode?: string | null;
};

type TreeAdoptionDraftResponse = {
  adoptionId: string;
  amountPi: number;
  potSharePi: number;
  escrowSharePi: number;
  metadata: {
    type: "ADOPT_TREE";
    purpose: string;
  };
};

type SubmittedTreeAdoption = {
  adoptionId: string;
  amountPi: number;
  dedication: string | null;
  isAnonymous: boolean;
};

export function AdoptTreeSheet(props: AdoptTreeSheetProps) {
  const { session } = useCurrentSession();

  if (!session.isLoggedIn) {
    return (
      <LoginModal
        buttonText={props.triggerLabel ?? DEFAULT_TRIGGER_LABEL}
        variant={props.triggerVariant ?? "pi"}
        className="min-h-11"
      />
    );
  }

  if (
    session.isLoggedIn &&
    session.id === props.planterId &&
    props.hideIfSelfPlanter
  ) {
    return null;
  }

  if (session.id === props.planterId) {
    return (
      <div className="flex flex-col gap-1.5">
        <Button
          type="button"
          variant={props.triggerVariant ?? "pi"}
          className="min-h-11 w-full sm:w-auto"
          disabled
        >
          <TreeDeciduous className="size-4" aria-hidden="true" />
          <span>{props.triggerLabel ?? DEFAULT_TRIGGER_LABEL}</span>
        </Button>
        <p className="text-xs leading-relaxed text-muted-foreground">
          {SELF_ADOPTION_MESSAGE}
        </p>
      </div>
    );
  }

  return <AdoptTreeSheetForm {...props} />;
}

function AdoptTreeSheetForm({
  treeId,
  treeName,
  planterId,
  remainingStages,
  isAdoptable,
  triggerLabel,
  triggerVariant = "pi",
  onAdopted,
  zoneCode,
  countryCode,
}: AdoptTreeSheetProps) {
  const router = useRouter();
  const { session, isPiBrowser, accessToken } = useCurrentSession();
  const payment = usePiPayment();
  const [open, setOpen] = useState(false);
  const [amountInput, setAmountInput] = useState(DEFAULT_AMOUNT_INPUT);
  const [dedication, setDedication] = useState("");
  const [isAnonymous, setIsAnonymous] = useState(false);
  const [isPreparing, setIsPreparing] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [submitted, setSubmitted] = useState<SubmittedTreeAdoption | null>(
    null,
  );

  const isSelfAdoption = session.id === planterId;
  const isMatured = remainingStages.length === 0;
  const amountPi = Number(amountInput);
  const amountValid =
    amountInput.trim().length > 0 &&
    Number.isFinite(amountPi) &&
    amountPi >= adoptionConfig.treeMinPi &&
    amountPi <= adoptionConfig.treeMaxPi;
  const split = amountValid
    ? computeTreeAdoptionSplit(amountPi, remainingStages)
    : null;
  const isSettled =
    payment.flowState.phase === "succeeded" ||
    payment.flowState.phase === "restored";
  const isSubmitting = payment.isBusy || isPreparing;
  const canSubmit =
    isAdoptable &&
    !isSelfAdoption &&
    amountValid &&
    !isSubmitting &&
    isPiBrowser;

  const handleOpenChange = (nextOpen: boolean) => {
    if (!nextOpen && payment.isSettling) {
      return;
    }
    if (!nextOpen) {
      payment.reset();
      setSubmitError(null);
      setSubmitted(null);
    }
    setOpen(nextOpen);
  };

  const handleCompleted = () => {
    router.refresh();
    onAdopted?.();
  };

  const handleAdopt = async () => {
    if (!canSubmit) return;
    setSubmitError(null);
    const trimmedDedication = dedication.trim();
    const dedicationValue =
      trimmedDedication.length > 0 ? trimmedDedication : null;
    setIsPreparing(true);
    let draft: TreeAdoptionDraftResponse | null = null;
    try {
      const response = await postJson<TreeAdoptionDraftResponse>(
        "/api/adoptions/tree",
        {
          treeId,
          amountPi,
          dedication: dedicationValue,
          isAnonymous,
        },
        {
          headers: { Authorization: `Bearer ${accessToken}` },
          credentials: "include",
        },
      );
      draft = response.data;
    } catch (error) {
      const message = readAdoptionApiError(
        error,
        "Could not start your Tree adoption. Please try again.",
      );
      setSubmitError(message);
      toast.error(message);
    } finally {
      setIsPreparing(false);
    }

    if (!draft) return;

    setSubmitted({
      adoptionId: draft.adoptionId,
      amountPi: draft.amountPi,
      dedication: dedicationValue,
      isAnonymous,
    });
    void payment.startPayment(
      () => ({
        amount: draft.amountPi,
        memo: `Adopt Tree #${treeId.slice(-6)} with ${formatPiForMemo(draft.amountPi)} Pi on ${siteConfig.name}`,
        metadata: {
          type: "ADOPT_TREE",
          purpose: draft.adoptionId,
        },
      }),
      {
        successMessage: `Your ${formatPi(draft.amountPi)} Pi Tree adoption is confirmed.`,
        onCompleted: handleCompleted,
        onSessionRestored: handleCompleted,
      },
    );
  };

  return (
    <Sheet open={open} onOpenChange={handleOpenChange}>
      <SheetTrigger asChild>
        <Button
          type="button"
          variant={triggerVariant}
          className="min-h-11 w-full sm:w-auto"
          disabled={payment.isSettling}
        >
          <TreeDeciduous className="size-4" aria-hidden="true" />
          <span>{triggerLabel ?? DEFAULT_TRIGGER_LABEL}</span>
        </Button>
      </SheetTrigger>
      <SheetContent
        side="right"
        className="flex w-full max-w-[calc(100vw-1rem)] flex-col gap-4 sm:max-w-md"
      >
        <SheetHeader className="gap-2 pr-10">
          <SheetTitle className="font-serif text-2xl font-semibold tracking-tight">
            Adopt this Tree
          </SheetTitle>
          <SheetDescription className="text-sm leading-relaxed">
            Back {treeName} with a one-time Pi sponsorship toward its survival
            checks and public care.
          </SheetDescription>
        </SheetHeader>

        {!isPiBrowser ? (
          <>
            <PiBrowserPaymentGate
              message={TREE_PI_BROWSER_NOTICE}
              onClose={() => handleOpenChange(false)}
            />
            <p className="text-xs leading-relaxed text-muted-foreground">
              {STEWARDSHIP_DISCLAIMER}
            </p>
          </>
        ) : submitted && isSettled ? (
          <div className="flex flex-col gap-4">
            <div className="flex items-start gap-2.5 rounded-lg border border-success/35 bg-success/10 p-3 text-sm text-foreground">
              <CheckCircle2
                className="mt-0.5 size-4 shrink-0 text-success"
                aria-hidden="true"
              />
              <div className="flex min-w-0 flex-col gap-1">
                <p className="font-medium">You are now a Tree Guardian</p>
                <p className="text-xs leading-relaxed text-muted-foreground tabular-nums">
                  {formatPi(submitted.amountPi)} Pi adopted · {treeName}
                </p>
                {submitted.dedication ? (
                  <p className="text-xs leading-relaxed text-muted-foreground">
                    Dedication: {submitted.dedication}
                  </p>
                ) : null}
              </div>
            </div>
            <p className="text-xs leading-relaxed text-muted-foreground">
              {STEWARDSHIP_DISCLAIMER}
            </p>
            <div className="flex flex-col gap-2 sm:flex-row">
              <ProofCardShareButton
                kind="adoption"
                adoptionScope="tree"
                treeId={treeId}
                label={treeName}
                guardianName={
                  buildAdoptionProofIdentity({
                    isAnonymous: submitted.isAnonymous,
                    username: session.username,
                  }).guardianName
                }
                dedication={submitted.dedication}
                isPublicExactPin={false}
                zoneCode={zoneCode}
                countryCode={countryCode}
                referrerUsername={
                  buildAdoptionProofIdentity({
                    isAnonymous: submitted.isAnonymous,
                    username: session.username,
                  }).referrerUsername
                }
                className="min-h-11 flex-1"
              />
              <SheetClose asChild>
                <Button
                  type="button"
                  variant="outline"
                  className="min-h-11 flex-1"
                >
                  Done
                </Button>
              </SheetClose>
            </div>
          </div>
        ) : (
          <div className="flex flex-col gap-4">
            {!isAdoptable ? (
              <Alert variant="warning">
                <AlertTitle>Not open for adoption yet</AlertTitle>
                <AlertDescription>
                  This Tree is not eligible for adoption right now.
                </AlertDescription>
              </Alert>
            ) : null}

            {isSelfAdoption ? (
              <Alert variant="warning">
                <AlertTitle>Self-adoption is not allowed</AlertTitle>
                <AlertDescription>{SELF_ADOPTION_MESSAGE}</AlertDescription>
              </Alert>
            ) : null}

            {submitError ? (
              <Alert variant="destructive">
                <AlertTitle>Could not start adoption</AlertTitle>
                <AlertDescription>{submitError}</AlertDescription>
              </Alert>
            ) : null}

            <div className="flex flex-col gap-2">
              <h3 className="text-sm font-semibold text-foreground">
                Choose an amount
              </h3>
              <AdoptionAmountPresets
                presets={adoptionConfig.treePresetPi}
                amountInput={amountInput}
                onSelect={(value) => {
                  setAmountInput(value);
                  setSubmitError(null);
                }}
                disabled={isSubmitting || isSelfAdoption || !isAdoptable}
                label="Tree adoption amount presets"
              />
              <Field>
                <FieldLabel
                  htmlFor={`tree-adoption-amount-${treeId}`}
                  className="tabular-nums"
                >
                  Custom amount ({adoptionConfig.treeMinPi} to{" "}
                  {adoptionConfig.treeMaxPi} Pi)
                </FieldLabel>
                <Input
                  id={`tree-adoption-amount-${treeId}`}
                  type="number"
                  inputMode="decimal"
                  min={adoptionConfig.treeMinPi}
                  max={adoptionConfig.treeMaxPi}
                  step={0.5}
                  value={amountInput}
                  disabled={isSubmitting || isSelfAdoption || !isAdoptable}
                  className="tabular-nums"
                  onChange={(event) => {
                    setAmountInput(event.target.value);
                    setSubmitError(null);
                  }}
                />
                <FieldDescription>
                  Step 0.5 Pi. Adoptions run from{" "}
                  {adoptionConfig.treeMinPi} to {adoptionConfig.treeMaxPi} Pi.
                </FieldDescription>
              </Field>
            </div>

            <DedicationAndAnonymousFields
              idPrefix={`tree-adoption-${treeId}`}
              dedication={dedication}
              onDedicationChange={setDedication}
              isAnonymous={isAnonymous}
              onAnonymousChange={setIsAnonymous}
              disabled={isSubmitting || isSelfAdoption || !isAdoptable}
              description="Shown publicly on this Tree's guardian plaque."
            />

            <div className="flex flex-col gap-3 rounded-lg border border-border bg-secondary/40 p-4">
              <div className="flex items-baseline justify-between gap-3">
                <h3 className="text-sm font-semibold text-foreground">
                  Where your Pi goes
                </h3>
                <span className="text-xs font-medium text-muted-foreground tabular-nums">
                  {split ? `${formatPi(split.amountPi)} Pi total` : "Enter an amount"}
                </span>
              </div>

              {split ? (
                isMatured ? (
                  <div className="flex flex-col gap-1.5">
                    <div className="flex items-baseline justify-between gap-3 text-sm">
                      <span className="text-muted-foreground">
                        Open 70/5/5/20 Revenue Pots
                      </span>
                      <span className="font-medium text-foreground tabular-nums">
                        {formatPi(split.potSharePi)} Pi
                      </span>
                    </div>
                    <p className="text-xs leading-relaxed text-muted-foreground">
                      {MATURED_TREE_DISCLOSURE}
                    </p>
                  </div>
                ) : (
                  <div className="flex flex-col gap-3">
                    <div className="flex flex-col gap-1">
                      <div className="flex items-baseline justify-between gap-3 text-sm">
                        <span className="text-muted-foreground">
                          Open 70/5/5/20 Revenue Pots
                        </span>
                        <span className="font-medium text-foreground tabular-nums">
                          {formatPi(split.potSharePi)} Pi
                        </span>
                      </div>
                      <p className="text-xs text-muted-foreground tabular-nums">
                        10% of {formatPi(split.amountPi)} Pi
                      </p>
                    </div>
                    <div className="flex flex-col gap-1 border-t border-border pt-3">
                      <div className="flex items-baseline justify-between gap-3 text-sm">
                        <span className="text-muted-foreground">
                          Planter survival bonus
                        </span>
                        <span className="font-medium text-foreground tabular-nums">
                          {formatPi(split.escrowSharePi)} Pi
                        </span>
                      </div>
                      <ul className="flex flex-col gap-1 text-xs text-muted-foreground tabular-nums">
                        {split.stageAmounts.map((stageAmount) => (
                          <li
                            key={stageAmount.stage}
                            className="flex items-baseline justify-between gap-3"
                          >
                            <span>
                              {SURVIVAL_STAGE_LABELS[stageAmount.stage]}
                            </span>
                            <span>
                              {formatPi(stageAmount.amountPi)} Pi
                            </span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  </div>
                )
              ) : (
                <p className="text-xs leading-relaxed text-muted-foreground">
                  Enter an amount between {adoptionConfig.treeMinPi} and{" "}
                  {adoptionConfig.treeMaxPi} Pi to preview the exact split.
                </p>
              )}
            </div>

            <p className="text-xs leading-relaxed text-muted-foreground">
              {STEWARDSHIP_DISCLAIMER}
            </p>

            <PaymentFeedback
              state={payment.flowState}
              onReauthenticate={() => {
                void payment.reauthenticateAndRetry();
              }}
              onRetrySdk={() => {
                void payment.retryPiSdk();
              }}
              isRetryingSdk={payment.isRetryingSdk}
            />

            <SheetFooter className="gap-2 sm:flex-col sm:items-stretch">
              <Button
                type="button"
                variant="pi"
                size="lg"
                className="min-h-11 w-full"
                disabled={!canSubmit}
                onClick={() => {
                  void handleAdopt();
                }}
              >
                {isSubmitting ? (
                  <>
                    <Loader2
                      className="size-4 motion-safe:animate-spin"
                      aria-hidden="true"
                    />
                    <span>Opening Pi Wallet...</span>
                  </>
                ) : amountValid ? (
                  <span className="tabular-nums">
                    Adopt Tree for {formatPi(amountPi)} Pi
                  </span>
                ) : (
                  <span>Enter an amount</span>
                )}
              </Button>
              <SheetClose asChild>
                <Button
                  type="button"
                  variant="outline"
                  className="min-h-11"
                  disabled={payment.isSettling}
                >
                  Cancel
                </Button>
              </SheetClose>
            </SheetFooter>
          </div>
        )}
      </SheetContent>
    </Sheet>
  );
}
