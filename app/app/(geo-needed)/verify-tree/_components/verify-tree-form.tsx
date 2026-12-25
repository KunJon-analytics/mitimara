"use client";

import type { Dispatch, SetStateAction } from "react";
import { CheckCircle2, XCircle } from "lucide-react";

import { LoadingAnimation } from "@/components/common/loading-animation";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  VERIFIER_ECOSYSTEM_REWARD,
  treeLogicConfig,
} from "@/config/rules";
import {
  NearbyTreeReturnType,
  VerifyTreeFormState,
} from "@/lib/validations/tree";
import { cn } from "@/lib/utils";
import TreeModalContainer from "./tree-modal-container";

export type VerifyTreeFieldErrors = Partial<
  Record<"code" | "isAuthentic" | "url" | "additionalInfo" | "form", string>
>;

type VerifyTreeFormProps = {
  nearbyTree: NearbyTreeReturnType;
  handleSubmit: (e: React.FormEvent) => Promise<void>;
  formState: VerifyTreeFormState;
  setFormState: Dispatch<SetStateAction<VerifyTreeFormState>>;
  isLoading: boolean;
  fieldErrors?: VerifyTreeFieldErrors;
  onClearFieldError?: (field: keyof VerifyTreeFieldErrors) => void;
};

const VerifyTreeForm = ({
  nearbyTree,
  formState,
  setFormState,
  handleSubmit,
  isLoading,
  fieldErrors,
  onClearFieldError,
}: VerifyTreeFormProps) => {
  if (!nearbyTree) {
    return null;
  }

  const { additionalInfo, isAuthentic, videoUrl, code } = formState;

  function setField<K extends keyof VerifyTreeFormState>(
    field: K,
    value: VerifyTreeFormState[K],
    errorKey: keyof VerifyTreeFieldErrors
  ) {
    setFormState((prevValue) => ({ ...prevValue, [field]: value }));
    onClearFieldError?.(errorKey);
  }

  return (
    <div className="mx-auto w-full max-w-3xl space-y-4">
      <TreeModalContainer nearbyTree={nearbyTree} />

      <section
        aria-labelledby="tree-verification-form-heading"
        className="rounded-sm border border-border bg-card p-4 text-card-foreground sm:p-5"
      >
        <div className="space-y-1.5">
          <h2
            id="tree-verification-form-heading"
            className="font-display text-xl font-bold uppercase leading-none tracking-[-0.015em] text-foreground"
          >
            Submit Tree Verification
          </h2>
          <p className="text-sm leading-relaxed text-muted-foreground">
            Stake{" "}
            <span className="font-semibold tabular-nums text-foreground">
              {treeLogicConfig.minVerifierPoints} Ecosystem Points
            </span>{" "}
            · Earn{" "}
            <span className="font-semibold tabular-nums text-foreground">
              {VERIFIER_ECOSYSTEM_REWARD} Ecosystem Points
            </span>{" "}
            when your assessment contributes to the Verification Quorum.
          </p>
        </div>

        <form onSubmit={handleSubmit} noValidate className="mt-5 space-y-4">
          <div className="space-y-2">
            <Label htmlFor="code">Tree Code</Label>
            <Input
              id="code"
              placeholder="Enter the 6-character Tree Code"
              value={code}
              disabled={isLoading}
              autoCapitalize="characters"
              autoComplete="off"
              spellCheck={false}
              aria-invalid={fieldErrors?.code ? true : undefined}
              aria-describedby={fieldErrors?.code ? "code-error" : undefined}
              className="font-mono uppercase tracking-wider"
              onChange={(e) =>
                setField("code", e.target.value.toUpperCase(), "code")
              }
            />
            {fieldErrors?.code ? (
              <p
                id="code-error"
                role="alert"
                className="text-xs font-medium text-destructive"
              >
                {fieldErrors.code}
              </p>
            ) : (
              <p className="text-xs leading-relaxed text-muted-foreground">
                Find this 6-character Tree Code on the Tree Evidence media above.
              </p>
            )}
          </div>

          <fieldset className="space-y-2">
            <legend className="text-sm font-medium leading-none">
              Is this Tree authentic?
            </legend>
            <div className="grid grid-cols-2 gap-2">
              <Button
                type="button"
                variant={isAuthentic === true ? "success" : "outline"}
                aria-pressed={isAuthentic === true}
                disabled={isLoading}
                className={cn(
                  "min-h-11 w-full",
                  isAuthentic === true ? "border-success" : "border-border"
                )}
                onClick={() => setField("isAuthentic", true, "isAuthentic")}
              >
                <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                Authentic (Real)
              </Button>
              <Button
                type="button"
                variant={isAuthentic === false ? "destructive" : "outline"}
                aria-pressed={isAuthentic === false}
                disabled={isLoading}
                className={cn(
                  "min-h-11 w-full",
                  isAuthentic === false
                    ? "border-destructive"
                    : "border-border"
                )}
                onClick={() => setField("isAuthentic", false, "isAuthentic")}
              >
                <XCircle className="h-4 w-4" aria-hidden="true" />
                Fraudulent (Fake)
              </Button>
            </div>
            {fieldErrors?.isAuthentic ? (
              <p role="alert" className="text-xs font-medium text-destructive">
                {fieldErrors.isAuthentic}
              </p>
            ) : null}
          </fieldset>

          <div className="space-y-2">
            <Label htmlFor="videoUrl">YouTube Video URL (Optional)</Label>
            <Input
              id="videoUrl"
              disabled={isLoading}
              type="url"
              inputMode="url"
              placeholder="https://www.youtube.com/watch?v=..."
              value={videoUrl}
              aria-invalid={fieldErrors?.url ? true : undefined}
              aria-describedby={fieldErrors?.url ? "url-error" : undefined}
              onChange={(e) => setField("videoUrl", e.target.value, "url")}
            />
            {fieldErrors?.url ? (
              <p
                id="url-error"
                role="alert"
                className="text-xs font-medium text-destructive"
              >
                {fieldErrors.url}
              </p>
            ) : (
              <p className="text-xs leading-relaxed text-muted-foreground">
                Add a YouTube link if you recorded supporting video for this Tree
                Verification.
              </p>
            )}
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <Label htmlFor="additionalInfo">
                Additional Notes (Optional)
              </Label>
              <span className="text-xs tabular-nums text-muted-foreground">
                {additionalInfo.length}/200
              </span>
            </div>
            <Textarea
              id="additionalInfo"
              placeholder="Share any extra context about this Tree Verification..."
              value={additionalInfo}
              maxLength={200}
              disabled={isLoading}
              aria-invalid={fieldErrors?.additionalInfo ? true : undefined}
              aria-describedby={
                fieldErrors?.additionalInfo ? "additional-info-error" : undefined
              }
              onChange={(e) =>
                setField("additionalInfo", e.target.value, "additionalInfo")
              }
            />
            {fieldErrors?.additionalInfo ? (
              <p
                id="additional-info-error"
                role="alert"
                className="text-xs font-medium text-destructive"
              >
                {fieldErrors.additionalInfo}
              </p>
            ) : null}
          </div>

          {fieldErrors?.form ? (
            <p role="alert" className="text-xs font-medium text-destructive">
              {fieldErrors.form}
            </p>
          ) : null}

          <Button
            className="min-h-11 w-full"
            type="submit"
            disabled={isLoading}
          >
            {isLoading ? (
              <>
                <LoadingAnimation />
                Submitting Tree Verification...
              </>
            ) : (
              "Submit Tree Verification"
            )}
          </Button>
        </form>
      </section>
    </div>
  );
};

export default VerifyTreeForm;
