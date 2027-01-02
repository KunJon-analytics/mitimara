"use client";

import { Copy, EyeOff } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Field, FieldDescription, FieldLabel } from "@/components/ui/field";
import { Textarea } from "@/components/ui/textarea";
import { adoptionConfig } from "@/config/rules";
import { isHttpJsonError } from "@/lib/http/post-json";
import { cn } from "@/lib/utils";

export const STEWARDSHIP_DISCLAIMER =
  "Stewardship sponsorship backs survival check-ins and public tree care. It does not confer legal land or tree ownership.";

export const TREE_PI_BROWSER_NOTICE =
  "On-chain Pi Payments run inside Pi Browser for native wallet signing. Copy this page link and open it in Pi Browser to complete your Tree adoption.";

export const HEX_PI_BROWSER_NOTICE =
  "On-chain Pi Payments run inside Pi Browser for native wallet signing. Copy this page link and open it in Pi Browser to complete your Hex adoption.";

export function PiBrowserPaymentGate({
  message,
  onClose,
}: {
  message: string;
  onClose?: () => void;
}) {
  const handleCopyPageUrl = async () => {
    try {
      await navigator.clipboard.writeText(window.location.href);
      toast.success("Page link copied — open it in Pi Browser to continue.");
    } catch {
      toast.error(
        "Copy this page link from your address bar for Pi Browser.",
      );
    }
  };

  return (
    <div className="flex flex-col gap-3 rounded-lg border border-border bg-secondary/40 p-4 text-sm">
      <p className="font-medium text-foreground">
        Open MitiMara in Pi Browser to complete Pi Payments
      </p>
      <p className="text-xs leading-relaxed text-muted-foreground">{message}</p>
      <div className="flex flex-wrap gap-2">
        <Button
          type="button"
          variant="pi"
          className="min-h-11"
          onClick={() => {
            void handleCopyPageUrl();
          }}
        >
          <Copy className="size-4" aria-hidden="true" />
          <span>Copy page link</span>
        </Button>
        {onClose ? (
          <Button
            type="button"
            variant="outline"
            className="min-h-11"
            onClick={onClose}
          >
            Close
          </Button>
        ) : null}
      </div>
    </div>
  );
}

export function AdoptionAmountPresets({
  presets,
  amountInput,
  onSelect,
  disabled,
  label,
}: {
  presets: readonly number[];
  amountInput: string;
  onSelect: (value: string) => void;
  disabled: boolean;
  label: string;
}) {
  const numeric = Number(amountInput);
  return (
    <div role="group" aria-label={label} className="flex flex-wrap gap-2">
      {presets.map((preset) => {
        const selected =
          amountInput.trim().length > 0 &&
          Number.isFinite(numeric) &&
          numeric === preset;
        return (
          <Button
            key={preset}
            type="button"
            variant={selected ? "default" : "outline"}
            size="sm"
            className="min-h-10 flex-1 tabular-nums"
            aria-pressed={selected}
            disabled={disabled}
            onClick={() => onSelect(String(preset))}
          >
            {preset} Pi
          </Button>
        );
      })}
    </div>
  );
}

export function DedicationAndAnonymousFields({
  idPrefix,
  dedication,
  onDedicationChange,
  isAnonymous,
  onAnonymousChange,
  disabled,
  description,
}: {
  idPrefix: string;
  dedication: string;
  onDedicationChange: (value: string) => void;
  isAnonymous: boolean;
  onAnonymousChange: (value: boolean) => void;
  disabled: boolean;
  description: string;
}) {
  const textareaId = `${idPrefix}-dedication`;
  return (
    <div className="flex flex-col gap-4">
      <Field>
        <div className="flex items-baseline justify-between gap-3">
          <FieldLabel htmlFor={textareaId}>Dedication (optional)</FieldLabel>
          <span className="text-xs font-medium text-muted-foreground tabular-nums">
            {dedication.length} / {adoptionConfig.maxDedicationLength}
          </span>
        </div>
        <Textarea
          id={textareaId}
          value={dedication}
          maxLength={adoptionConfig.maxDedicationLength}
          disabled={disabled}
          placeholder="Add a short public message..."
          className="tabular-nums"
          onChange={(event) => onDedicationChange(event.target.value)}
        />
        <FieldDescription>{description}</FieldDescription>
      </Field>

      <button
        type="button"
        role="switch"
        aria-checked={isAnonymous}
        aria-label="Show as Anonymous Guardian"
        disabled={disabled}
        onClick={() => onAnonymousChange(!isAnonymous)}
        className="flex min-h-11 w-full items-center justify-between gap-3 rounded-md border border-border bg-background px-3 py-2 text-left transition-colors hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background disabled:opacity-60"
      >
        <span className="flex min-w-0 items-center gap-2 text-sm font-medium text-foreground">
          <EyeOff
            className="size-4 shrink-0 text-muted-foreground"
            aria-hidden="true"
          />
          <span>Show as Anonymous Guardian</span>
        </span>
        <span
          aria-hidden="true"
          className={cn(
            "flex h-5 w-9 shrink-0 items-center rounded-full border border-border p-0.5 transition-colors",
            isAnonymous ? "bg-primary" : "bg-muted",
          )}
        >
          <span
            className={cn(
              "size-3.5 rounded-full border border-border bg-background transition-transform",
              isAnonymous ? "translate-x-4" : "translate-x-0",
            )}
          />
        </span>
      </button>
    </div>
  );
}

export function readAdoptionApiError(
  error: unknown,
  fallback: string,
): string {
  if (isHttpJsonError(error)) {
    const data = error.data;
    if (data && typeof data === "object" && "error" in data) {
      const message = (data as { error?: unknown }).error;
      if (typeof message === "string" && message.trim().length > 0) {
        return message.trim();
      }
    }
  }
  if (error instanceof Error && error.message.trim().length > 0) {
    return error.message.trim();
  }
  return fallback;
}
