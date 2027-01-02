"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { CheckCircle2, Hexagon, Loader2 } from "lucide-react";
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
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from "@/components/ui/sheet";
import { adoptionConfig } from "@/config/rules";
import { siteConfig } from "@/config/site";
import { usePiPayment } from "@/hooks/use-pi-payment";
import { buildAdoptionProofIdentity } from "@/lib/adoptions/share-identity";
import { formatPi } from "@/lib/app/format";
import { postJson } from "@/lib/http/post-json";
import { formatPiForMemo } from "@/lib/payments/rules/memos";
import {
  AdoptionAmountPresets,
  DedicationAndAnonymousFields,
  HEX_PI_BROWSER_NOTICE,
  PiBrowserPaymentGate,
  readAdoptionApiError,
  STEWARDSHIP_DISCLAIMER,
} from "./adoption-sheet-parts";

const HEX_BREAKDOWN_COPY =
  "100% funds MitiMara's open 70/5/5/20 Revenue Pots (supporting real planters, verifiers, and policing worldwide) and awards a persistent Hex Pi Guardian badge on this neighborhood cell.";

const DEFAULT_TRIGGER_LABEL = "Adopt this Hex";
const DEFAULT_AMOUNT_INPUT = String(
  adoptionConfig.hexPresetPi[1] ?? adoptionConfig.hexMinPi,
);

type AdoptHexSheetProps = {
  h3Res8: string;
  zoneLabel: string;
  triggerLabel?: string;
  triggerVariant?: ButtonProps["variant"];
  onAdopted?: () => void;
};

export type AdoptHexPanelProps = {
  h3Res8: string;
  zoneLabel: string;
  onAdopted?: () => void;
  onCancel?: () => void;
  onDone?: () => void;
  cancelLabel?: string;
  doneLabel?: string;
  showIntro?: boolean;
  onSettlingChange?: (isSettling: boolean) => void;
};

type HexAdoptionDraftResponse = {
  adoptionId: string;
  amountPi: number;
  metadata: {
    type: "ADOPT_HEX";
    purpose: string;
  };
};

type SubmittedHexAdoption = {
  adoptionId: string;
  amountPi: number;
  dedication: string | null;
  isAnonymous: boolean;
};

function AdoptHexIntro({ zoneLabel }: { zoneLabel: string }) {
  return (
    <div className="flex flex-col gap-1">
      <h3 className="font-serif text-2xl font-semibold tracking-tight text-foreground">
        Adopt this neighborhood Hex
      </h3>
      <p className="text-sm leading-relaxed text-muted-foreground">
        Sponsor {zoneLabel} with a one-time Pi adoption and earn a persistent
        Hex Pi Guardian badge on this neighborhood cell.
      </p>
    </div>
  );
}

export function AdoptHexPanel({
  h3Res8,
  zoneLabel,
  onAdopted,
  onCancel,
  onDone,
  cancelLabel = "Cancel",
  doneLabel = "Done",
  showIntro = false,
  onSettlingChange,
}: AdoptHexPanelProps) {
  const router = useRouter();
  const { session, isPiBrowser, accessToken } = useCurrentSession();
  const payment = usePiPayment();
  const [amountInput, setAmountInput] = useState(DEFAULT_AMOUNT_INPUT);
  const [dedication, setDedication] = useState("");
  const [isAnonymous, setIsAnonymous] = useState(false);
  const [isPreparing, setIsPreparing] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [submitted, setSubmitted] = useState<SubmittedHexAdoption | null>(
    null,
  );

  const isPaymentInFlight =
    isPreparing ||
    payment.isSettling ||
    payment.flowState.phase === "reauthenticating" ||
    payment.flowState.phase === "starting";

  useEffect(() => {
    onSettlingChange?.(isPaymentInFlight);
  }, [isPaymentInFlight, onSettlingChange]);

  useEffect(() => {
    return () => {
      onSettlingChange?.(false);
    };
  }, [onSettlingChange]);

  const amountPi = Number(amountInput);
  const amountValid =
    amountInput.trim().length > 0 &&
    Number.isFinite(amountPi) &&
    amountPi >= adoptionConfig.hexMinPi &&
    amountPi <= adoptionConfig.hexMaxPi;
  const isSettled =
    payment.flowState.phase === "succeeded" ||
    payment.flowState.phase === "restored";
  const isSubmitting = isPaymentInFlight;
  const canSubmit = amountValid && !isSubmitting && isPiBrowser;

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
    let draft: HexAdoptionDraftResponse | null = null;
    try {
      const response = await postJson<HexAdoptionDraftResponse>(
        "/api/adoptions/hex",
        {
          h3Res8,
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
        "Could not start your Hex adoption. Please try again.",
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
        memo: `Adopt Hex ${zoneLabel} with ${formatPiForMemo(draft.amountPi)} Pi on ${siteConfig.name}`,
        metadata: {
          type: "ADOPT_HEX",
          purpose: draft.adoptionId,
        },
      }),
      {
        successMessage: `Your ${formatPi(draft.amountPi)} Pi Hex adoption is confirmed.`,
        onCompleted: handleCompleted,
        onSessionRestored: handleCompleted,
      },
    );
  };

  if (!session.isLoggedIn) {
    return (
      <div className="flex flex-col gap-4">
        {showIntro ? <AdoptHexIntro zoneLabel={zoneLabel} /> : null}
        <div className="flex flex-col gap-3 rounded-lg border border-border bg-card p-4">
          <p className="text-sm leading-relaxed text-muted-foreground">
            Sign in with Pi to adopt {zoneLabel} and claim a Hex Guardian
            badge.
          </p>
          <LoginModal
            buttonText="Sign in to Adopt this Hex"
            variant="pi"
            className="min-h-11 w-full sm:w-auto"
          />
        </div>
        <p className="text-xs leading-relaxed text-muted-foreground">
          {STEWARDSHIP_DISCLAIMER}
        </p>
      </div>
    );
  }

  if (!isPiBrowser) {
    return (
      <div className="flex flex-col gap-4">
        {showIntro ? <AdoptHexIntro zoneLabel={zoneLabel} /> : null}
        <PiBrowserPaymentGate
          message={HEX_PI_BROWSER_NOTICE}
          onClose={onCancel}
        />
        <p className="text-xs leading-relaxed text-muted-foreground">
          {STEWARDSHIP_DISCLAIMER}
        </p>
      </div>
    );
  }

  if (submitted && isSettled) {
    return (
      <div className="flex flex-col gap-4">
        {showIntro ? <AdoptHexIntro zoneLabel={zoneLabel} /> : null}
        <div className="flex items-start gap-2.5 rounded-lg border border-success/35 bg-success/10 p-3 text-sm text-foreground">
          <CheckCircle2
            className="mt-0.5 size-4 shrink-0 text-success"
            aria-hidden="true"
          />
          <div className="flex min-w-0 flex-col gap-1">
            <p className="font-medium">You are now a Hex Guardian</p>
            <p className="text-xs leading-relaxed text-muted-foreground tabular-nums">
              {formatPi(submitted.amountPi)} Pi adopted · {zoneLabel}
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
            adoptionScope="hex"
            h3Res8={h3Res8}
            label={`${zoneLabel} neighborhood hex`}
            guardianName={
              buildAdoptionProofIdentity({
                isAnonymous: submitted.isAnonymous,
                username: session.username,
              }).guardianName
            }
            dedication={submitted.dedication}
            isPublicExactPin={false}
            zoneCode={zoneLabel}
            referrerUsername={
              buildAdoptionProofIdentity({
                isAnonymous: submitted.isAnonymous,
                username: session.username,
              }).referrerUsername
            }
            className="min-h-11 flex-1"
          />
          {onDone ? (
            <Button
              type="button"
              variant="outline"
              className="min-h-11 flex-1"
              onClick={onDone}
            >
              {doneLabel}
            </Button>
          ) : null}
        </div>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-4">
      {showIntro ? <AdoptHexIntro zoneLabel={zoneLabel} /> : null}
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
          presets={adoptionConfig.hexPresetPi}
          amountInput={amountInput}
          onSelect={(value) => {
            setAmountInput(value);
            setSubmitError(null);
          }}
          disabled={isSubmitting}
          label="Hex adoption amount presets"
        />
        <Field>
          <FieldLabel
            htmlFor={`hex-adoption-amount-${h3Res8}`}
            className="tabular-nums"
          >
            Custom amount ({adoptionConfig.hexMinPi} to{" "}
            {adoptionConfig.hexMaxPi} Pi)
          </FieldLabel>
          <Input
            id={`hex-adoption-amount-${h3Res8}`}
            type="number"
            inputMode="decimal"
            min={adoptionConfig.hexMinPi}
            max={adoptionConfig.hexMaxPi}
            step={0.5}
            value={amountInput}
            disabled={isSubmitting}
            className="tabular-nums"
            onChange={(event) => {
              setAmountInput(event.target.value);
              setSubmitError(null);
            }}
          />
          <FieldDescription>
            Step 0.5 Pi. Hex adoptions run from{" "}
            {adoptionConfig.hexMinPi} to {adoptionConfig.hexMaxPi} Pi.
          </FieldDescription>
        </Field>
      </div>

      <DedicationAndAnonymousFields
        idPrefix={`hex-adoption-${h3Res8}`}
        dedication={dedication}
        onDedicationChange={setDedication}
        isAnonymous={isAnonymous}
        onAnonymousChange={setIsAnonymous}
        disabled={isSubmitting}
        description="Shown publicly on this neighborhood cell's guardian plaque."
      />

      <div className="flex flex-col gap-3 rounded-lg border border-border bg-secondary/40 p-4">
        <div className="flex items-baseline justify-between gap-3">
          <h3 className="text-sm font-semibold text-foreground">
            Where your Pi goes
          </h3>
          <span className="text-xs font-medium text-muted-foreground tabular-nums">
            {amountValid ? `${formatPi(amountPi)} Pi total` : "Enter an amount"}
          </span>
        </div>
        <div className="flex items-baseline justify-between gap-3 text-sm">
          <span className="text-muted-foreground">
            Open 70/5/5/20 Revenue Pots
          </span>
          <span className="font-medium text-foreground tabular-nums">
            {amountValid ? `${formatPi(amountPi)} Pi` : "—"}
          </span>
        </div>
        <p className="text-xs leading-relaxed text-muted-foreground">
          {HEX_BREAKDOWN_COPY}
        </p>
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

      <div className="flex flex-col gap-2 sm:flex-row">
        <Button
          type="button"
          variant="pi"
          size="lg"
          className="min-h-11 flex-1"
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
              Adopt Hex for {formatPi(amountPi)} Pi
            </span>
          ) : (
            <span>Enter an amount</span>
          )}
        </Button>
        {onCancel ? (
          <Button
            type="button"
            variant="outline"
            className="min-h-11 flex-1"
            disabled={payment.isSettling}
            onClick={onCancel}
          >
            {cancelLabel}
          </Button>
        ) : null}
      </div>
    </div>
  );
}

export function AdoptHexSheet(props: AdoptHexSheetProps) {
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

  return <AdoptHexSheetForm {...props} />;
}

function AdoptHexSheetForm({
  h3Res8,
  zoneLabel,
  triggerLabel,
  triggerVariant = "pi",
  onAdopted,
}: AdoptHexSheetProps) {
  const [open, setOpen] = useState(false);
  const [isSettling, setIsSettling] = useState(false);
  const settlingRef = useRef(false);

  const handleSettlingChange = useCallback((value: boolean) => {
    settlingRef.current = value;
    setIsSettling(value);
  }, []);

  const handleOpenChange = (nextOpen: boolean) => {
    if (!nextOpen && settlingRef.current) {
      return;
    }
    setOpen(nextOpen);
  };

  return (
    <Sheet open={open} onOpenChange={handleOpenChange}>
      <SheetTrigger asChild>
        <Button
          type="button"
          variant={triggerVariant}
          className="min-h-11 w-full sm:w-auto"
          disabled={isSettling}
        >
          <Hexagon className="size-4" aria-hidden="true" />
          <span>{triggerLabel ?? DEFAULT_TRIGGER_LABEL}</span>
        </Button>
      </SheetTrigger>
      <SheetContent
        side="right"
        className="flex w-full max-w-[calc(100vw-1rem)] flex-col gap-4 sm:max-w-md"
      >
        <SheetHeader className="gap-2 pr-10">
          <SheetTitle className="font-serif text-2xl font-semibold tracking-tight">
            Adopt this neighborhood Hex
          </SheetTitle>
          <SheetDescription className="text-sm leading-relaxed">
            Sponsor {zoneLabel} with a one-time Pi adoption and earn a
            persistent Hex Pi Guardian badge on this neighborhood cell.
          </SheetDescription>
        </SheetHeader>
        <AdoptHexPanel
          h3Res8={h3Res8}
          zoneLabel={zoneLabel}
          onAdopted={onAdopted}
          onCancel={() => handleOpenChange(false)}
          onDone={() => handleOpenChange(false)}
          onSettlingChange={handleSettlingChange}
        />
      </SheetContent>
    </Sheet>
  );
}
