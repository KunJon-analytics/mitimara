import * as React from "react";
import { Check } from "lucide-react";

import { formSteps, formTabs, FormStep } from "@/lib/validations/local-bounty/create";
import { cn } from "@/lib/utils";

export interface StepperProps extends React.HTMLAttributes<HTMLDivElement> {
  currentStep: FormStep;
}

export const Stepper = ({ currentStep, className, ...props }: StepperProps) => {
  const currentStepIndex = formSteps.findIndex((step) => step === currentStep);

  return (
    <div className={cn("w-full", className)} {...props}>
      <ol
        aria-label="Create Local Bounty steps"
        className="grid grid-cols-3 gap-2 sm:gap-3"
      >
        {formSteps.map((step, index) => {
          const isComplete = index < currentStepIndex;
          const isCurrent = index === currentStepIndex;

          return (
            <li
              key={step}
              aria-current={isCurrent ? "step" : undefined}
              className="min-w-0 space-y-1.5"
            >
              <span
                aria-hidden="true"
                className={cn(
                  "block h-1.5 w-full rounded-sm",
                  isComplete || isCurrent ? "bg-primary" : "bg-muted",
                )}
              />
              <span className="flex items-center gap-2">
                <span
                  className={cn(
                    "flex h-7 w-7 shrink-0 items-center justify-center rounded-sm border font-display text-xs font-bold tabular-nums",
                    isComplete
                      ? "border-primary bg-primary text-primary-foreground"
                      : isCurrent
                        ? "border-primary bg-background text-primary"
                        : "border-border bg-muted text-muted-foreground",
                  )}
                >
                  {isComplete ? (
                    <Check className="h-3.5 w-3.5" aria-hidden="true" />
                  ) : (
                    index + 1
                  )}
                </span>
                <span
                  className={cn(
                    "truncate font-display text-xs font-bold uppercase tracking-[0.06em] sm:text-sm",
                    isCurrent || isComplete
                      ? "text-foreground"
                      : "text-muted-foreground",
                  )}
                >
                  {formTabs[step].title}
                </span>
              </span>
            </li>
          );
        })}
      </ol>
    </div>
  );
};
